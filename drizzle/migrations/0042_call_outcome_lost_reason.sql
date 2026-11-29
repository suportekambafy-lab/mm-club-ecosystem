-- Resultado de cada call (realizada / cliente faltou / remarcada) e motivo quando o lead se perde.
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS call_outcome text,
  ADD COLUMN IF NOT EXISTS call_outcome_at timestamptz,
  ADD COLUMN IF NOT EXISTS call_outcome_by uuid,
  ADD COLUMN IF NOT EXISTS lost_reason text;
ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_call_outcome_check;
ALTER TABLE public.leads ADD CONSTRAINT leads_call_outcome_check CHECK (call_outcome IS NULL OR call_outcome IN ('realizada', 'faltou', 'remarcada'));
ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_lost_reason_length;
ALTER TABLE public.leads ADD CONSTRAINT leads_lost_reason_length CHECK (lost_reason IS NULL OR char_length(lost_reason) <= 300);
CREATE INDEX IF NOT EXISTS leads_call_booked_idx ON public.leads (call_booked_at) WHERE call_booked_at IS NOT NULL;
