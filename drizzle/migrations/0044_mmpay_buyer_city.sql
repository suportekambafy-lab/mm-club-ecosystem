-- Cidade aproximada de quem paga um link MMpay (cabeçalhos de geolocalização da Vercel), para o globo do Live View.
-- Só cidade e país, com coordenadas da cidade. O IP nunca é guardado.
ALTER TABLE public.mmpay_payments
  ADD COLUMN IF NOT EXISTS buyer_country text CHECK (buyer_country IS NULL OR char_length(buyer_country) <= 120),
  ADD COLUMN IF NOT EXISTS buyer_city text CHECK (buyer_city IS NULL OR char_length(buyer_city) <= 120),
  ADD COLUMN IF NOT EXISTS buyer_lat double precision CHECK (buyer_lat IS NULL OR buyer_lat BETWEEN -90 AND 90),
  ADD COLUMN IF NOT EXISTS buyer_lng double precision CHECK (buyer_lng IS NULL OR buyer_lng BETWEEN -180 AND 180);
COMMENT ON COLUMN public.mmpay_payments.buyer_city IS 'Approximate city of the buyer at checkout (Vercel geo headers). No IP stored.';
