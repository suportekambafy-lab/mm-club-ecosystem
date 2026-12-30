-- Percentagem de comissão por período e ajuste por venda (pedido do victor, 22/12/2026).
-- Só acrescenta: não apaga nem altera nenhum registo existente. Pode correr-se mais do que uma vez.
-- Só o servidor lê e escreve (service role); sem políticas para clientes.

CREATE TABLE IF NOT EXISTS public.commercial_commission_rates (
  user_id uuid NOT NULL,
  starts_on date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('percent', 'fixed')),
  percent_bp integer CHECK (percent_bp BETWEEN 0 AND 10000),
  fixed_cents bigint CHECK (fixed_cents >= 0),
  currency text NOT NULL DEFAULT 'EUR' CHECK (currency IN ('EUR', 'BRL')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, starts_on),
  CHECK ((kind = 'percent' AND percent_bp IS NOT NULL) OR (kind = 'fixed' AND fixed_cents IS NOT NULL))
);
ALTER TABLE public.commercial_commission_rates ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.commercial_commission_rates IS 'Commission rule of each person from starts_on until the next row. Server-only (service role).';

CREATE TABLE IF NOT EXISTS public.commercial_commission_overrides (
  entry_key text PRIMARY KEY CHECK (char_length(entry_key) BETWEEN 1 AND 200),
  user_id uuid NOT NULL,
  source_month text NOT NULL CHECK (source_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  pay_month text NOT NULL CHECK (pay_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  percent_bp integer CHECK (percent_bp BETWEEN 0 AND 10000),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS commercial_commission_overrides_pay_idx ON public.commercial_commission_overrides (pay_month);
ALTER TABLE public.commercial_commission_overrides ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.commercial_commission_overrides IS 'One commission entry paid at its own percentage and/or in another month. percent_bp null = the person''s normal rate. Server-only (service role).';

REVOKE ALL ON public.commercial_commission_rates, public.commercial_commission_overrides FROM anon, authenticated;
GRANT ALL ON public.commercial_commission_rates, public.commercial_commission_overrides TO service_role;
NOTIFY pgrst, 'reload schema';
