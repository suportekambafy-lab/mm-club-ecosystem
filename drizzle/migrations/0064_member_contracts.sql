-- Contratos com assinatura (pedido do victor, 31/12/2026): o closer cria o link na venda, o cliente assina e recebe o PDF por email.
-- Só acrescenta: não apaga nem altera nenhum registo existente. Pode correr-se mais do que uma vez.
-- Só o servidor lê e escreve (service role); sem políticas para clientes.
CREATE TABLE IF NOT EXISTS public.member_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE CHECK (token ~ '^[0-9a-f]{40}$'),
  code text NOT NULL UNIQUE,
  sale_kind text NOT NULL CHECK (sale_kind IN ('mmpay', 'lead')),
  sale_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  email text NOT NULL CHECK (char_length(email) <= 254),
  phone text CHECK (char_length(phone) <= 40),
  terms jsonb NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  opened_at timestamptz,
  signed_at timestamptz,
  signed_doc jsonb,
  signature jsonb,
  signer_ip text,
  signer_agent text,
  fingerprint text,
  emailed_at timestamptz,
  UNIQUE (sale_kind, sale_id),
  CHECK (signed_at IS NULL OR (signed_doc IS NOT NULL AND signature IS NOT NULL AND fingerprint IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS member_contracts_created_idx ON public.member_contracts (created_at DESC);
ALTER TABLE public.member_contracts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_contracts FROM anon, authenticated;
GRANT ALL ON public.member_contracts TO service_role;
COMMENT ON TABLE public.member_contracts IS 'Membership contracts signed online by buyers. Signed rows are frozen. Server-only (service role).';

-- Um contrato assinado não se altera nem se apaga: só pode mudar a data em que o email saiu.
CREATE OR REPLACE FUNCTION public.member_contracts_freeze() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF OLD.signed_at IS NULL THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'DELETE' OR (to_jsonb(NEW) - 'emailed_at') IS DISTINCT FROM (to_jsonb(OLD) - 'emailed_at') THEN
    RAISE EXCEPTION 'signed contracts cannot be changed';
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS member_contracts_freeze ON public.member_contracts;
CREATE TRIGGER member_contracts_freeze BEFORE UPDATE OR DELETE ON public.member_contracts
  FOR EACH ROW EXECUTE FUNCTION public.member_contracts_freeze();
NOTIFY pgrst, 'reload schema';
