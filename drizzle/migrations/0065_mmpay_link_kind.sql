-- Tipo de cada link MMpay (pedido do victor, 31/12/2026): comercial, webinar ou sinal. Um sinal nunca dá acesso ao clube.
-- Só acrescenta uma coluna; preços, vendas e acessos ficam iguais. Pode repetir-se.
ALTER TABLE public.mmpay_links ADD COLUMN IF NOT EXISTS link_kind text;
ALTER TABLE public.mmpay_links DROP CONSTRAINT IF EXISTS mmpay_links_link_kind_check;
ALTER TABLE public.mmpay_links ADD CONSTRAINT mmpay_links_link_kind_check
  CHECK (link_kind IS NULL OR link_kind IN ('comercial', 'webinar', 'sinal'));

-- Links que já existem: os que têm "Sinal" no nome (todos abaixo de 197 €, já sem acesso) e os do workshop. Os outros ficam por definir.
UPDATE public.mmpay_links SET link_kind = 'sinal'
 WHERE link_kind IS NULL AND title ~* '\msinal\M' AND billing_type = 'one_time' AND custom_amount_cents < 19700;
UPDATE public.mmpay_links SET link_kind = 'webinar'
 WHERE link_kind IS NULL AND code IN ('wk149mm7', 'wk197mm7', '4q9e2a65', '8hdsbqe6', 'm8syez5b');
NOTIFY pgrst, 'reload schema';
