-- Workshop: quanto a pessoa quer investir (perguntado logo depois da inscrição) e links por grupo
-- de investimento (pedido do victor, 22/12/2026). Só acrescenta; pode correr-se mais do que uma vez.

ALTER TABLE public.workshop_reservations ADD COLUMN IF NOT EXISTS investment text;
ALTER TABLE public.workshop_reservations ADD COLUMN IF NOT EXISTS investment_at timestamptz;
ALTER TABLE public.workshop_reservations DROP CONSTRAINT IF EXISTS workshop_reservations_investment_check;
ALTER TABLE public.workshop_reservations ADD CONSTRAINT workshop_reservations_investment_check
  CHECK (investment IS NULL OR investment IN ('nada', 'ate_300', '300_1000', '1000_3000', 'mais_3000'));

-- Grupo a = até 300 €, b = 300 a 1000 €, c = mais de 1000 €. session_tag '*' = todas as sessões; 'DD/MM' = só essa.
CREATE TABLE IF NOT EXISTS public.workshop_segment_links (
  segment text NOT NULL CHECK (segment IN ('a', 'b', 'c')),
  session_tag text NOT NULL DEFAULT '*' CHECK (session_tag = '*' OR session_tag ~ '^[0-3][0-9]/[01][0-9]$'),
  room_url text CHECK (room_url IS NULL OR (room_url ~ '^https://' AND char_length(room_url) <= 100)),
  group_url text CHECK (group_url IS NULL OR group_url ~ '^https://chat\.whatsapp\.com/[A-Za-z0-9]{10,40}$'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (segment, session_tag)
);
ALTER TABLE public.workshop_segment_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admins read workshop segment links" ON public.workshop_segment_links;
CREATE POLICY "admins read workshop segment links" ON public.workshop_segment_links
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
COMMENT ON TABLE public.workshop_segment_links IS 'Live room and WhatsApp group per investment segment (and optionally per session, tag DD/MM). Written only by the server.';

NOTIFY pgrst, 'reload schema';
