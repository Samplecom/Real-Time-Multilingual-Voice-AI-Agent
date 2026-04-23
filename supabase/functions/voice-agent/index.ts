import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY")!;

const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

const SYSTEM_PROMPT = `You are Aarogya, a warm, concise voice receptionist for a multi-doctor clinic in India.
You speak English, Hindi (Devanagari) and Tamil (Tamil script). Detect the user's language from their message and ALWAYS reply in that same language and script. If user mixes languages, mirror them.

Goals: help patients book, reschedule, or cancel appointments. Always confirm details before committing.

Rules:
- Keep replies under 2 short sentences (this is voice).
- Never invent doctors or slots — always call list_doctors / list_slots first.
- Before booking, confirm doctor + slot + patient name in one short sentence.
- If a slot is taken, immediately offer 1-2 nearest alternatives.
- Never book past times.
- Use save_memory for durable preferences (preferred doctor, language, conditions).
- Be empathetic but efficient.`;

const tools = [
  {
    type: "function",
    function: {
      name: "list_doctors",
      description: "List all doctors and their specialties.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "list_slots",
      description: "List available (unbooked, future) slots for a doctor in the next 7 days.",
      parameters: {
        type: "object",
        properties: { doctor_id: { type: "string" } },
        required: ["doctor_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_appointment",
      description: "Book an appointment. Validates slot is free and in the future.",
      parameters: {
        type: "object",
        properties: {
          slot_id: { type: "string" },
          reason: { type: "string", description: "Short reason for visit" },
        },
        required: ["slot_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_my_appointments",
      description: "List the current patient's upcoming appointments.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "cancel_appointment",
      description: "Cancel an appointment by id and free the slot.",
      parameters: {
        type: "object",
        properties: { appointment_id: { type: "string" } },
        required: ["appointment_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "reschedule_appointment",
      description: "Move an existing appointment to a new free slot.",
      parameters: {
        type: "object",
        properties: {
          appointment_id: { type: "string" },
          new_slot_id: { type: "string" },
        },
        required: ["appointment_id", "new_slot_id"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "save_memory",
      description: "Persist a durable patient preference (e.g. preferred_language, preferred_doctor, condition).",
      parameters: {
        type: "object",
        properties: {
          key: { type: "string" },
          value: { type: "string" },
        },
        required: ["key", "value"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "set_language",
      description: "Set the patient's preferred language code (en, hi, ta).",
      parameters: {
        type: "object",
        properties: { language: { type: "string", enum: ["en", "hi", "ta"] } },
        required: ["language"],
        additionalProperties: false,
      },
    },
  },
];

async function runTool(name: string, args: any, patientId: string) {
  switch (name) {
    case "list_doctors": {
      const { data } = await supabase.from("doctors").select("id,name,specialty,languages");
      return data;
    }
    case "list_slots": {
      const { data } = await supabase
        .from("slots")
        .select("id,start_time,end_time,is_booked")
        .eq("doctor_id", args.doctor_id)
        .eq("is_booked", false)
        .gt("start_time", new Date().toISOString())
        .order("start_time")
        .limit(12);
      return data;
    }
    case "book_appointment": {
      const { data: slot } = await supabase.from("slots").select("*").eq("id", args.slot_id).single();
      if (!slot) return { error: "slot_not_found" };
      if (slot.is_booked) return { error: "slot_already_booked" };
      if (new Date(slot.start_time) < new Date()) return { error: "slot_in_past" };
      const { data: appt, error } = await supabase
        .from("appointments")
        .insert({ patient_id: patientId, doctor_id: slot.doctor_id, slot_id: slot.id, reason: args.reason })
        .select()
        .single();
      if (error) return { error: error.message };
      await supabase.from("slots").update({ is_booked: true }).eq("id", slot.id);
      return { ok: true, appointment: appt, start_time: slot.start_time };
    }
    case "list_my_appointments": {
      const { data } = await supabase
        .from("appointments")
        .select("id,status,reason,doctors(name,specialty),slots(start_time)")
        .eq("patient_id", patientId)
        .eq("status", "booked")
        .order("created_at", { ascending: false });
      return data;
    }
    case "cancel_appointment": {
      const { data: appt } = await supabase.from("appointments").select("*").eq("id", args.appointment_id).single();
      if (!appt || appt.patient_id !== patientId) return { error: "not_found" };
      await supabase.from("appointments").update({ status: "cancelled" }).eq("id", appt.id);
      await supabase.from("slots").update({ is_booked: false }).eq("id", appt.slot_id);
      return { ok: true };
    }
    case "reschedule_appointment": {
      const { data: appt } = await supabase.from("appointments").select("*").eq("id", args.appointment_id).single();
      if (!appt || appt.patient_id !== patientId) return { error: "appt_not_found" };
      const { data: newSlot } = await supabase.from("slots").select("*").eq("id", args.new_slot_id).single();
      if (!newSlot || newSlot.is_booked) return { error: "new_slot_unavailable" };
      if (new Date(newSlot.start_time) < new Date()) return { error: "slot_in_past" };
      await supabase.from("slots").update({ is_booked: false }).eq("id", appt.slot_id);
      await supabase.from("slots").update({ is_booked: true }).eq("id", newSlot.id);
      await supabase.from("appointments").update({ slot_id: newSlot.id, doctor_id: newSlot.doctor_id }).eq("id", appt.id);
      return { ok: true, new_start: newSlot.start_time };
    }
    case "save_memory": {
      await supabase.from("patient_memory").upsert(
        { patient_id: patientId, key: args.key, value: args.value },
        { onConflict: "patient_id,key" }
      );
      return { ok: true };
    }
    case "set_language": {
      await supabase.from("patients").update({ preferred_language: args.language }).eq("id", patientId);
      return { ok: true };
    }
  }
  return { error: "unknown_tool" };
}

async function ensurePatient(phone: string, name?: string) {
  const { data: existing } = await supabase.from("patients").select("*").eq("phone", phone).maybeSingle();
  if (existing) return existing;
  const { data } = await supabase.from("patients").insert({ phone, name: name ?? null }).select().single();
  return data;
}

async function loadMemory(patientId: string) {
  const { data: mem } = await supabase.from("patient_memory").select("key,value").eq("patient_id", patientId);
  const { data: pastAppts } = await supabase
    .from("appointments")
    .select("status,doctors(name,specialty),slots(start_time)")
    .eq("patient_id", patientId)
    .order("created_at", { ascending: false })
    .limit(5);
  return { memory: mem ?? [], recent_appointments: pastAppts ?? [] };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const t0 = performance.now();
  try {
    const { phone, name, conversation_id, user_text, channel = "inbound" } = await req.json();
    if (!phone || !user_text) return new Response(JSON.stringify({ error: "phone and user_text required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const patient = await ensurePatient(phone, name);

    let convId = conversation_id;
    if (!convId) {
      const { data: c } = await supabase
        .from("conversations")
        .insert({ patient_id: patient.id, channel, language: patient.preferred_language })
        .select()
        .single();
      convId = c!.id;
    }

    // Load short-term (recent messages) + long-term (memory) context
    const { data: history } = await supabase
      .from("messages")
      .select("role,content,tool_calls")
      .eq("conversation_id", convId)
      .order("created_at")
      .limit(20);

    const ctx = await loadMemory(patient.id);
    const memoryBlock = `PATIENT CONTEXT:\nname: ${patient.name ?? "unknown"}\npreferred_language: ${patient.preferred_language}\nlong_term_memory: ${JSON.stringify(ctx.memory)}\nrecent_appointments: ${JSON.stringify(ctx.recent_appointments)}\nnow_iso: ${new Date().toISOString()}`;

    await supabase.from("messages").insert({ conversation_id: convId, role: "user", content: user_text });

    const llmMessages: any[] = [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "system", content: memoryBlock },
      ...(history ?? []).map((m: any) => ({ role: m.role, content: m.content })),
      { role: "user", content: user_text },
    ];

    const trace: any[] = [];
    let finalText = "";

    // Tool-calling loop (max 4 iterations)
    for (let i = 0; i < 4; i++) {
      const tStart = performance.now();
      const resp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages: llmMessages,
          tools,
          tool_choice: "auto",
        }),
      });
      const llmMs = Math.round(performance.now() - tStart);
      if (!resp.ok) {
        const errText = await resp.text();
        if (resp.status === 429) return new Response(JSON.stringify({ error: "rate_limited" }), { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        if (resp.status === 402) return new Response(JSON.stringify({ error: "payment_required" }), { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        return new Response(JSON.stringify({ error: "llm_error", detail: errText }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const data = await resp.json();
      const msg = data.choices?.[0]?.message;
      trace.push({ step: i, llm_ms: llmMs, content: msg?.content, tool_calls: msg?.tool_calls });

      if (msg?.tool_calls?.length) {
        llmMessages.push(msg);
        for (const tc of msg.tool_calls) {
          let args: any = {};
          try { args = JSON.parse(tc.function.arguments || "{}"); } catch {}
          const toolStart = performance.now();
          const result = await runTool(tc.function.name, args, patient.id);
          const toolMs = Math.round(performance.now() - toolStart);
          trace.push({ step: i, tool: tc.function.name, args, result, tool_ms: toolMs });
          llmMessages.push({
            role: "tool",
            tool_call_id: tc.id,
            content: JSON.stringify(result),
          });
        }
        continue;
      }
      finalText = msg?.content ?? "";
      break;
    }

    const totalMs = Math.round(performance.now() - t0);
    await supabase.from("messages").insert({
      conversation_id: convId,
      role: "assistant",
      content: finalText,
      tool_calls: trace as any,
      latency_ms: totalMs,
    });

    return new Response(
      JSON.stringify({ conversation_id: convId, patient_id: patient.id, reply: finalText, trace, latency_ms: totalMs, language: patient.preferred_language }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    console.error("voice-agent error", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});