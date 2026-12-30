-- Comercial no formato do CRM de referência (pedido do victor, 10/12/2026):
-- Materiais (biblioteca e provas sociais) e custos fixos do Financeiro.
-- Só o servidor lê e escreve (service role); sem políticas para clientes.

CREATE TABLE IF NOT EXISTS public.commercial_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'biblioteca' CHECK (kind IN ('biblioteca', 'prova_social')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  url text CHECK (url IS NULL OR char_length(url) <= 1000),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.commercial_materials ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.commercial_materials IS 'Sales materials for the commercial team (library and social proof). Server-only (service role).';

CREATE TABLE IF NOT EXISTS public.commercial_fixed_costs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.commercial_fixed_costs ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.commercial_fixed_costs IS 'Monthly fixed costs of the commercial operation, in EUR cents. Server-only (service role).';
