-- Workshop: link de pagamento ("vagas abertas") por grupo de investimento (pedido do victor, 22/12/2026). Só acrescenta; pode repetir-se.
ALTER TABLE public.workshop_segment_links ADD COLUMN IF NOT EXISTS checkout_url text;
ALTER TABLE public.workshop_segment_links DROP CONSTRAINT IF EXISTS workshop_segment_links_checkout_check;
ALTER TABLE public.workshop_segment_links ADD CONSTRAINT workshop_segment_links_checkout_check
  CHECK (checkout_url IS NULL OR checkout_url ~ '^https://mmclub\.pt/pagar/[a-z0-9]{4,20}$');
NOTIFY pgrst, 'reload schema';
