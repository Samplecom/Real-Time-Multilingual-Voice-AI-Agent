# Aarogya — Real-Time Multilingual Voice AI for Clinical Appointments

Real-time, multilingual (English / Hindi / Tamil) voice agent that books, reschedules and cancels clinical appointments — with genuine LLM tool-calling, cross-session memory, conflict resolution, and outbound campaign mode.

**Stack:** React + TypeScript + Vite · Lovable Cloud (Postgres + Edge Functions, powered by Supabase) · Lovable AI Gateway (Gemini 2.5 Flash) · Web Speech API.

## Architecture

```
Browser ── Mic → SpeechRecognition (en-IN/hi-IN/ta-IN)
             │
             ▼
         React UI (orb · chat · live trace)
             │ HTTPS
             ▼
Edge Function: voice-agent
  1. Resolve patient by phone → load long-term memory
  2. Inject system prompt + memory + last 20 messages
  3. LLM (Gemini 2.5 Flash) ↔ tool-call loop:
        list_doctors · list_slots
        book_appointment · list_my_appointments
        cancel_appointment · reschedule_appointment
        save_memory · set_language
  4. Persist messages + reasoning trace
             │
             ▼
Postgres (Lovable Cloud)
  doctors · slots · patients · appointments
  patient_memory · conversations · messages
  campaigns · campaign_calls
             │
             ▼
Browser ── TTS (SpeechSynthesis) → speakers
```

## Memory design (two layers, both Postgres-backed)

- **Short-term (session)** — `conversations` + `messages`. Last 20 messages of the active conversation are replayed into LLM context every turn. `conversations.state` JSONB holds pending confirmations.
- **Long-term (cross-session)** — `patient_memory` (key/value, upserted via `save_memory` tool) + last 5 appointments. Loaded once per turn and injected as a `system` block: language preference, preferred doctor, conditions, etc.

Identity is by phone number — memory follows the patient across inbound and outbound channels.

## Multilingual handling

- STT language is set per request (`en-IN`, `hi-IN`, `ta-IN`).
- The LLM is instructed to mirror the script the user wrote in (Latin, Devanagari, Tamil). A regex-based detector picks the matching TTS voice.
- `set_language` persists the preference to `patients.preferred_language` so returning patients are greeted correctly.

## Tool-calling & conflict logic

All scheduling is in the edge function (`runTool`) — never in the prompt. Booking validates: slot exists, not booked, not in the past. Reschedule frees the old slot and atomically claims the new one. The unique constraint on `appointments.slot_id` prevents double-booking even under race.

## Outbound campaign mode

Seeded campaigns (Annual Checkup Reminder, Post-Visit Follow-up) launch from the right panel. The agent opens with the campaign script via TTS, then accepts the patient's mic response — the same tool loop handles booking / rescheduling / polite rejection.

## Latency

Measured end-to-end and shown in the trace panel.

| Stage | Typical |
|---|---|
| Browser STT (utterance end → transcript) | 100–300 ms |
| Network → edge function | 30–80 ms |
| LLM call (no tools) | 300–600 ms |
| LLM call (with 1 tool) | 700–1200 ms |
| TTS first audio | 50–150 ms |

The 450 ms target requires a streaming voice stack. This demo uses non-streaming browser APIs — see "Path to <450 ms" below.

### Path to <450 ms

1. Replace browser STT with **ElevenLabs Scribe Realtime** (WS) — partial transcripts trigger speculative LLM calls.
2. Stream LLM tokens (`stream: true`) and pipe directly into **ElevenLabs streaming TTS** chunked playback.
3. Move to a **LiveKit Agents** Python worker for VAD + true barge-in.
4. Cache `list_doctors` / `list_slots` in Redis with TTL; pre-warm next-likely tool result.

## Running locally

```bash
npm install
npm run dev
```

Lovable Cloud is already provisioned — schema, seed data, and the `voice-agent` edge function are live. To run against your own Supabase, copy `supabase/migrations/` and `supabase/functions/voice-agent/` and set `LOVABLE_API_KEY` (or swap the gateway URL for OpenAI/Gemini direct).

## Known limitations

- Web Speech API is Chrome/Edge only and not streaming — adds latency.
- Outbound calls are in-browser simulated. Twilio Media Streams is the natural next step.
- RLS is permissive for the demo (no auth). Production: add Lovable Cloud Auth, scope `patients` by `auth.uid()`, lock the edge function.
- No mid-TTS barge-in yet (the "Interrupt" button is a manual stand-in).

## Evaluation map

| Criterion | Where |
|---|---|
| Real-time architecture & latency | `supabase/functions/voice-agent/index.ts`, README latency section |
| Agentic reasoning & tool orchestration | `tools` array + `runTool` loop, visible in Trace panel |
| Memory design | `patient_memory`, `conversations`, `messages` + `loadMemory()` |
| Appointment & conflict management | `book_appointment` / `reschedule_appointment` validation + unique slot constraint |
| Multilingual | `src/lib/voice.ts`, system prompt, `set_language` tool |
| Outbound campaigns | `campaigns` table + `CampaignPanel.tsx` |
