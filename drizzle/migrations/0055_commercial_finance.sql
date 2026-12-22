-- Financeiro do Comercial (pedido do victor, 22/12/2026): fixos da equipa, bónus, pagamentos do mês e custos fixos.
-- Só acrescenta: não apaga nem altera nenhum registo existente. Pode correr-se mais do que uma vez.
-- Só o servidor lê e escreve (service role); sem políticas para clientes.

CREATE TABLE IF NOT EXISTS public.commercial_fixed_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.commercial_fixed_costs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_fixed_costs
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'Outros' CHECK (char_length(category) BETWEEN 1 AND 60),
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'EUR' CHECK (currency IN ('EUR', 'BRL', 'USD')),
  ADD COLUMN IF NOT EXISTS period text NOT NULL DEFAULT 'mes' CHECK (period IN ('mes', 'ano')),
  ADD COLUMN IF NOT EXISTS billing_day smallint CHECK (billing_day BETWEEN 1 AND 31),
  ADD COLUMN IF NOT EXISTS payment_method text CHECK (char_length(payment_method) <= 120),
  ADD COLUMN IF NOT EXISTS starts_on date,
  ADD COLUMN IF NOT EXISTS ended_on date;
COMMENT ON COLUMN public.commercial_fixed_costs.starts_on IS 'First month the cost counts; null = always counted (rows created before 0055).';

CREATE TABLE IF NOT EXISTS public.commercial_team_salaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  currency text NOT NULL DEFAULT 'BRL' CHECK (currency IN ('EUR', 'BRL')),
  starts_on date NOT NULL,
  ends_on date CHECK (ends_on IS NULL OR ends_on >= starts_on - 1),
  note text CHECK (char_length(note) <= 300),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, starts_on)
);
ALTER TABLE public.commercial_team_salaries ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.commercial_team_salaries IS 'Monthly fixed pay of each team member, valid from starts_on. Server-only (service role).';

CREATE TABLE IF NOT EXISTS public.commercial_team_bonuses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  month_key text NOT NULL CHECK (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  amount_cents integer NOT NULL CHECK (amount_cents <> 0),
  note text CHECK (char_length(note) <= 300),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS commercial_team_bonuses_month_idx ON public.commercial_team_bonuses (month_key);
ALTER TABLE public.commercial_team_bonuses ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.commercial_team_bonuses IS 'Bonuses (positive) and adjustments (negative) in EUR cents for one month. Server-only (service role).';

CREATE TABLE IF NOT EXISTS public.commercial_team_payments (
  month_key text NOT NULL CHECK (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  user_id uuid NOT NULL,
  total_cents integer NOT NULL,
  eur_brl_rate numeric(12, 6) NOT NULL CHECK (eur_brl_rate > 0),
  breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
  paid_by uuid NOT NULL,
  paid_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (month_key, user_id)
);
ALTER TABLE public.commercial_team_payments ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.commercial_team_payments IS 'Team members marked as paid for a month, with the amounts and EUR/BRL rate frozen at that moment. Server-only (service role).';

REVOKE ALL ON public.commercial_fixed_costs, public.commercial_team_salaries, public.commercial_team_bonuses, public.commercial_team_payments FROM anon, authenticated;
GRANT ALL ON public.commercial_fixed_costs, public.commercial_team_salaries, public.commercial_team_bonuses, public.commercial_team_payments TO service_role;
NOTIFY pgrst, 'reload schema';
