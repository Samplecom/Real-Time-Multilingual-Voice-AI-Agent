
-- Doctors
CREATE TABLE public.doctors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  specialty TEXT NOT NULL,
  languages TEXT[] NOT NULL DEFAULT ARRAY['en','hi','ta'],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Doctor availability slots
CREATE TABLE public.slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE CASCADE,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  is_booked BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_slots_doctor_time ON public.slots(doctor_id, start_time);

-- Patients (no auth, demo identifier by phone)
CREATE TABLE public.patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT NOT NULL UNIQUE,
  name TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Appointments
CREATE TABLE public.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  doctor_id UUID NOT NULL REFERENCES public.doctors(id) ON DELETE CASCADE,
  slot_id UUID NOT NULL REFERENCES public.slots(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'booked',
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(slot_id)
);

-- Long-term memory across sessions
CREATE TABLE public.patient_memory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(patient_id, key)
);

-- Conversation sessions (short-term)
CREATE TABLE public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES public.patients(id) ON DELETE SET NULL,
  channel TEXT NOT NULL DEFAULT 'inbound',
  language TEXT NOT NULL DEFAULT 'en',
  state JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  tool_calls JSONB,
  latency_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_messages_conv ON public.messages(conversation_id, created_at);

-- Outbound campaigns
CREATE TABLE public.campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'reminder',
  script TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE public.campaign_calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  conversation_id UUID REFERENCES public.conversations(id) ON DELETE SET NULL,
  scheduled_for TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS, allow public read/write for demo (no auth in this demo agent)
ALTER TABLE public.doctors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_calls ENABLE ROW LEVEL SECURITY;

CREATE POLICY "demo_all_doctors" ON public.doctors FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "demo_all_slots" ON public.slots FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "demo_all_patients" ON public.patients FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "demo_all_appointments" ON public.appointments FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "demo_all_memory" ON public.patient_memory FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "demo_all_conv" ON public.conversations FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "demo_all_msgs" ON public.messages FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "demo_all_camp" ON public.campaigns FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "demo_all_camp_calls" ON public.campaign_calls FOR ALL USING (true) WITH CHECK (true);

-- Seed data
INSERT INTO public.doctors (name, specialty, languages) VALUES
  ('Dr. Anjali Rao', 'General Physician', ARRAY['en','hi','ta']),
  ('Dr. Vikram Singh', 'Cardiologist', ARRAY['en','hi']),
  ('Dr. Priya Sundaram', 'Pediatrician', ARRAY['en','ta']);

-- Seed slots: next 7 days, 9-12 and 14-17 hourly per doctor
DO $$
DECLARE d RECORD; day_offset INT; hr INT; start_ts TIMESTAMPTZ;
BEGIN
  FOR d IN SELECT id FROM public.doctors LOOP
    FOR day_offset IN 0..6 LOOP
      FOR hr IN 9..11 LOOP
        start_ts := date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') + (day_offset || ' days')::interval + (hr || ' hours')::interval;
        INSERT INTO public.slots(doctor_id, start_time, end_time) VALUES (d.id, start_ts, start_ts + interval '1 hour');
      END LOOP;
      FOR hr IN 14..16 LOOP
        start_ts := date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') + (day_offset || ' days')::interval + (hr || ' hours')::interval;
        INSERT INTO public.slots(doctor_id, start_time, end_time) VALUES (d.id, start_ts, start_ts + interval '1 hour');
      END LOOP;
    END LOOP;
  END LOOP;
END $$;

INSERT INTO public.campaigns (name, kind, script) VALUES
  ('Annual Checkup Reminder', 'reminder', 'Hi {{name}}, this is a friendly reminder from the clinic. Would you like to book your annual checkup?'),
  ('Post-Visit Follow-up', 'followup', 'Hello {{name}}, calling to check how you''re feeling after your recent visit. Would you like a follow-up appointment?');
