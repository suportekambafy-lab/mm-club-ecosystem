-- Links de pagamento enviados pelo chat de suporte (por um atendente ou pela IA).
-- Uma venda paga por um destes links fica no canal "suporte": com o atendente (seller_id)
-- ou sem atendente quando foi a IA a enviar o link.

CREATE TABLE IF NOT EXISTS public.support_payment_refs (
  token text PRIMARY KEY CHECK (token ~ '^[A-Za-z0-9]{10}$'),
  link_id uuid NOT NULL REFERENCES public.mmpay_links(id) ON DELETE RESTRICT,
  thread_id uuid NOT NULL REFERENCES public.support_threads(id) ON DELETE CASCADE,
  agent_id uuid,
  sent_by_ai boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_payment_refs_thread_idx ON public.support_payment_refs (thread_id, created_at DESC);
ALTER TABLE public.support_payment_refs ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.support_payment_refs TO service_role;
COMMENT ON TABLE public.support_payment_refs IS 'Per-conversation reference appended to an MMpay link sent from support chat (?ref=token). agent_id null + sent_by_ai = sent by the support AI. Server-only (service role).';

ALTER TABLE public.mmpay_payments
  ADD COLUMN IF NOT EXISTS support_thread_id uuid REFERENCES public.support_threads(id) ON DELETE SET NULL;
ALTER TABLE public.mmpay_payments DROP CONSTRAINT IF EXISTS mmpay_payments_sale_channel_check;
ALTER TABLE public.mmpay_payments ADD CONSTRAINT mmpay_payments_sale_channel_check
  CHECK (sale_channel IN ('direta', 'closer', 'suporte'));
CREATE INDEX IF NOT EXISTS mmpay_payments_support_thread_idx ON public.mmpay_payments (support_thread_id) WHERE support_thread_id IS NOT NULL;
COMMENT ON COLUMN public.mmpay_payments.support_thread_id IS 'Support conversation whose link was paid (sale_channel = suporte). seller_id = agent, or null when the AI sent the link.';
