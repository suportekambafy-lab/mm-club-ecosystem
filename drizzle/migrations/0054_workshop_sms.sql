-- Disparos de SMS do Workshop Marca Milionária pela IntegraX (pedido do victor, 20/12/2026).
-- Mesma ideia da 0053 (WhatsApp): uma mensagem por inscrição e tipo, escrita só pelo servidor.
-- Precisa da 0053 (colunas purchased / messages_paused em workshop_reservations).

CREATE TABLE IF NOT EXISTS public.sms_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES public.workshop_reservations(id) ON DELETE CASCADE,
  phone text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('welcome', 'grupo_lembrete', 'prep_3h', 'live', 'recovery_d0', 'recovery_d1')),
  scheduled_for timestamptz NOT NULL,
  sent_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'cancelled', 'skipped')),
  error text CHECK (error IS NULL OR char_length(error) <= 1000),
  retry_count integer NOT NULL DEFAULT 0,
  -- Texto exato que saiu e quantas partes de SMS custou.
  message text,
  segments integer,
  provider_message_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sms_messages_reservation_kind_key UNIQUE (reservation_id, kind)
);
CREATE INDEX IF NOT EXISTS sms_messages_due_idx ON public.sms_messages (status, scheduled_for);
CREATE INDEX IF NOT EXISTS sms_messages_scheduled_idx ON public.sms_messages (scheduled_for DESC);
ALTER TABLE public.sms_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admins read sms messages" ON public.sms_messages;
CREATE POLICY "admins read sms messages" ON public.sms_messages
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
COMMENT ON TABLE public.sms_messages IS 'Workshop SMS queue (IntegraX). One row per reservation and kind. Written only by the server.';

CREATE OR REPLACE FUNCTION public.claim_sms_messages(_limit integer)
RETURNS SETOF public.sms_messages LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.sms_messages m
  SET status = 'sending', locked_until = now() + interval '3 minutes', updated_at = now()
  WHERE m.id IN (
    SELECT id FROM public.sms_messages
    WHERE (status = 'pending' AND scheduled_for <= now())
       OR (status = 'sending' AND locked_until < now())
    ORDER BY scheduled_for ASC
    LIMIT greatest(1, least(_limit, 500))
    FOR UPDATE SKIP LOCKED
  )
  RETURNING m.*;
$$;
REVOKE ALL ON FUNCTION public.claim_sms_messages(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_sms_messages(integer) TO service_role;
