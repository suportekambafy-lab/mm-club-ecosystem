-- Comissão sobre tudo o que é pago no Comercial, seja quem for que vendeu (pedido do victor, 22/12/2026).
-- Só acrescenta. Pode correr-se mais do que uma vez. Só o servidor lê e escreve (service role).

CREATE TABLE IF NOT EXISTS public.commercial_total_commissions (
  user_id uuid NOT NULL,
  starts_on date NOT NULL,
  percent_bp integer CHECK (percent_bp BETWEEN 0 AND 10000),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, starts_on)
);
ALTER TABLE public.commercial_total_commissions ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.commercial_total_commissions IS 'Percentage of everything paid in Comercial, from starts_on until the next row. percent_bp null = back to own sales only. Server-only (service role).';
REVOKE ALL ON public.commercial_total_commissions FROM anon, authenticated;
GRANT ALL ON public.commercial_total_commissions TO service_role;
NOTIFY pgrst, 'reload schema';
