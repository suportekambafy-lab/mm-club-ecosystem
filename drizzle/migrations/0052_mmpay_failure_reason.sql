-- Motivo de um pagamento que não aconteceu (Klarna): código técnico + texto em português para a equipa.
-- Só acrescenta colunas vazias; não mexe em pagamentos existentes.
ALTER TABLE public.mmpay_payments
  ADD COLUMN IF NOT EXISTS failure_code text,
  ADD COLUMN IF NOT EXISTS failure_reason text;
COMMENT ON COLUMN public.mmpay_payments.failure_reason IS 'Why the payment did not happen (Klarna load/authorize/API answer), in Portuguese, shown in Transações.';
