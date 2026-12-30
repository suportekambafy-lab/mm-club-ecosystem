-- Cada venda MMpay passa a ter canal (direta ou closer) e vendedor.
-- Um link MMpay gerado a partir de um lead fecha esse lead sozinho com o valor realmente pago.

CREATE TABLE IF NOT EXISTS public.mmpay_lead_refs (
  token text PRIMARY KEY CHECK (token ~ '^[A-Za-z0-9]{10}$'),
  link_id uuid NOT NULL REFERENCES public.mmpay_links(id) ON DELETE RESTRICT,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  seller_id uuid,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mmpay_lead_refs_lead_idx ON public.mmpay_lead_refs (lead_id, created_at DESC);
ALTER TABLE public.mmpay_lead_refs ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.mmpay_lead_refs IS 'Per-lead reference appended to an MMpay link (?ref=token). Server-only (service role); no client policies.';

ALTER TABLE public.mmpay_payments
  ADD COLUMN IF NOT EXISTS lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS seller_id uuid,
  ADD COLUMN IF NOT EXISTS sale_channel text NOT NULL DEFAULT 'direta';
ALTER TABLE public.mmpay_payments DROP CONSTRAINT IF EXISTS mmpay_payments_sale_channel_check;
ALTER TABLE public.mmpay_payments ADD CONSTRAINT mmpay_payments_sale_channel_check CHECK (sale_channel IN ('direta', 'closer'));
CREATE INDEX IF NOT EXISTS mmpay_payments_lead_idx ON public.mmpay_payments (lead_id) WHERE lead_id IS NOT NULL;

ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS sale_payment_id uuid REFERENCES public.mmpay_payments(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS leads_sale_payment_unique ON public.leads (sale_payment_id) WHERE sale_payment_id IS NOT NULL;
COMMENT ON COLUMN public.leads.sale_payment_id IS 'MMpay payment that closed this lead. When set, the sale is counted from the payment, never again from the lead.';

CREATE OR REPLACE FUNCTION public.close_lead_from_mmpay_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'paid' AND NEW.lead_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'paid') THEN
    UPDATE public.leads SET
      status = 'fechou',
      sale_amount_cents = NEW.amount_cents,
      sale_closed_at = coalesce(NEW.paid_at, now()),
      sale_closed_by = coalesce(NEW.seller_id, sale_closed_by, responsavel_id),
      sale_payment_id = NEW.id,
      updated_at = now()
    WHERE id = NEW.lead_id AND sale_payment_id IS NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.close_lead_from_mmpay_payment() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS mmpay_payment_closes_lead ON public.mmpay_payments;
CREATE TRIGGER mmpay_payment_closes_lead
  AFTER INSERT OR UPDATE OF status ON public.mmpay_payments
  FOR EACH ROW EXECUTE FUNCTION public.close_lead_from_mmpay_payment();
