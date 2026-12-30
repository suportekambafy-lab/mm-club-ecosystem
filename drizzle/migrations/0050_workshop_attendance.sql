-- Presenças do Workshop Marca Milionária vindas da NovaWebinar (pedido do victor, 13/12/2026).
-- A NovaWebinar chama /api/public/hooks/novawebinar-presencas quando um inscrito entra na live.
-- Só atualiza reservas que já existem (por email ou telefone): nunca cria registos novos.

ALTER TABLE public.workshop_reservations
  ADD COLUMN IF NOT EXISTS attended_at timestamptz,
  ADD COLUMN IF NOT EXISTS attended_source text CHECK (attended_source IS NULL OR char_length(attended_source) <= 60);
CREATE INDEX IF NOT EXISTS workshop_reservations_phone_idx ON public.workshop_reservations (phone);

-- Registo de cada aviso recebido (para ver o formato que a NovaWebinar envia e o que foi marcado).
CREATE TABLE IF NOT EXISTS public.webinar_attendance_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  received_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'novawebinar' CHECK (char_length(source) <= 60),
  event text CHECK (event IS NULL OR char_length(event) <= 120),
  email text CHECK (email IS NULL OR char_length(email) <= 320),
  phone text CHECK (phone IS NULL OR char_length(phone) <= 40),
  counted_as_attendance boolean NOT NULL DEFAULT false,
  matched_reservation_ids uuid[] NOT NULL DEFAULT '{}',
  payload jsonb
);
CREATE INDEX IF NOT EXISTS webinar_attendance_events_received_idx ON public.webinar_attendance_events (received_at DESC);
ALTER TABLE public.webinar_attendance_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admins read webinar attendance events" ON public.webinar_attendance_events;
CREATE POLICY "admins read webinar attendance events" ON public.webinar_attendance_events
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
COMMENT ON TABLE public.webinar_attendance_events IS 'Raw attendance webhooks from NovaWebinar (GlobalStream). Written only by the server.';
