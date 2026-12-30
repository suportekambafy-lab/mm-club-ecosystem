-- Disparos de WhatsApp do Workshop Marca Milionária (pedido do victor, 20/12/2026).
-- Fila de mensagens por inscrição (uma por tipo), controlo da janela de 24 h e pausa por pessoa.
-- Escritas só pelo servidor (service role). Leitura no cliente: só admins.

ALTER TABLE public.workshop_reservations
  ADD COLUMN IF NOT EXISTS whatsapp_window_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS purchased boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS messages_paused boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES public.workshop_reservations(id) ON DELETE CASCADE,
  phone text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('welcome', 'grupo_lembrete', 'prep_3h', 'live', 'recovery_d0', 'recovery_d1')),
  scheduled_for timestamptz NOT NULL,
  sent_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'cancelled', 'skipped')),
  error text CHECK (error IS NULL OR char_length(error) <= 1000),
  retry_count integer NOT NULL DEFAULT 0,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Como saiu: texto livre (janela aberta) ou template aprovado.
  mode text CHECK (mode IS NULL OR mode IN ('freeform', 'template')),
  provider_message_id text,
  -- Estado devolvido pela Meta depois do envio (sent / delivered / read / failed).
  delivery_status text,
  delivered_at timestamptz,
  read_at timestamptz,
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT whatsapp_messages_reservation_kind_key UNIQUE (reservation_id, kind)
);
CREATE INDEX IF NOT EXISTS whatsapp_messages_due_idx ON public.whatsapp_messages (status, scheduled_for);
CREATE INDEX IF NOT EXISTS whatsapp_messages_scheduled_idx ON public.whatsapp_messages (scheduled_for DESC);
CREATE INDEX IF NOT EXISTS whatsapp_messages_provider_idx ON public.whatsapp_messages (provider_message_id) WHERE provider_message_id IS NOT NULL;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admins read whatsapp messages" ON public.whatsapp_messages;
CREATE POLICY "admins read whatsapp messages" ON public.whatsapp_messages
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
COMMENT ON TABLE public.whatsapp_messages IS 'Workshop WhatsApp queue (Meta Cloud API). One row per reservation and kind. Written only by the server.';

-- Apanha até _limit mensagens na hora (ou presas em "sending" há mais de 3 min) sem duas execuções
-- do cron apanharem a mesma.
CREATE OR REPLACE FUNCTION public.claim_whatsapp_messages(_limit integer)
RETURNS SETOF public.whatsapp_messages LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.whatsapp_messages m
  SET status = 'sending', locked_until = now() + interval '3 minutes', updated_at = now()
  WHERE m.id IN (
    SELECT id FROM public.whatsapp_messages
    WHERE (status = 'pending' AND scheduled_for <= now())
       OR (status = 'sending' AND locked_until < now())
    ORDER BY scheduled_for ASC
    LIMIT greatest(1, least(_limit, 200))
    FOR UPDATE SKIP LOCKED
  )
  RETURNING m.*;
$$;
REVOKE ALL ON FUNCTION public.claim_whatsapp_messages(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_messages(integer) TO service_role;
