-- Financeiro de cada colaborador (pedido do victor, 22/12/2026): dados para receber e comprovativos de pagamento.
-- Só acrescenta: não apaga nem altera nenhum registo existente. Pode correr-se mais do que uma vez.
-- Só o servidor lê e escreve (service role); sem políticas para clientes.

CREATE TABLE IF NOT EXISTS public.commercial_payout_details (
  user_id uuid PRIMARY KEY,
  method text NOT NULL CHECK (method IN ('iban', 'mbway', 'pix', 'paypal', 'wise', 'outro')),
  holder text NOT NULL CHECK (char_length(holder) BETWEEN 2 AND 120),
  account text NOT NULL CHECK (char_length(account) BETWEEN 1 AND 200),
  bank text CHECK (char_length(bank) <= 120),
  note text CHECK (char_length(note) <= 300),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.commercial_payout_details ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.commercial_payout_details IS 'How each team member wants to be paid, filled in by themselves. Server-only (service role).';

CREATE TABLE IF NOT EXISTS public.commercial_team_receipts (
  month_key text NOT NULL CHECK (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  user_id uuid NOT NULL,
  path text NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  uploaded_by uuid NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (month_key, user_id)
);
ALTER TABLE public.commercial_team_receipts ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.commercial_team_receipts IS 'Transfer receipt of each monthly team payment (file in the private bucket commercial-receipts). Server-only (service role).';

REVOKE ALL ON public.commercial_payout_details, public.commercial_team_receipts FROM anon, authenticated;
GRANT ALL ON public.commercial_payout_details, public.commercial_team_receipts TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('commercial-receipts', 'commercial-receipts', false, 10485760, ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;
NOTIFY pgrst, 'reload schema';
