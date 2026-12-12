-- Workshop Marca Milionária (pedido do victor, 12/12/2026): reservas de /workshop,
-- links dos Grupos VIP do WhatsApp por sessão (DD/MM) e definições da página.
-- Escritas só pelo servidor (service role). Leitura no cliente: só admins.

CREATE TABLE IF NOT EXISTS public.workshop_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 120),
  email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 320),
  phone text NOT NULL CHECK (phone ~ '^\+[0-9]{6,16}$'),
  phone_country text CHECK (phone_country IS NULL OR phone_country ~ '^[A-Z]{2}$'),
  session_date date NOT NULL,
  session_time text NOT NULL DEFAULT '20:30' CHECK (session_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  session_at timestamptz NOT NULL,
  consent_whatsapp boolean NOT NULL CHECK (consent_whatsapp),
  consent_at timestamptz NOT NULL DEFAULT now(),
  goal text CHECK (goal IS NULL OR goal IN ('rendimento_extra', 'viver_internet', 'primeira_loja', 'primeira_venda')),
  utm_source text CHECK (utm_source IS NULL OR char_length(utm_source) <= 200),
  utm_medium text CHECK (utm_medium IS NULL OR char_length(utm_medium) <= 200),
  utm_campaign text CHECK (utm_campaign IS NULL OR char_length(utm_campaign) <= 200),
  utm_content text CHECK (utm_content IS NULL OR char_length(utm_content) <= 200),
  utm_term text CHECK (utm_term IS NULL OR char_length(utm_term) <= 200),
  ref text CHECK (ref IS NULL OR char_length(ref) <= 120),
  fbclid text CHECK (fbclid IS NULL OR char_length(fbclid) <= 500),
  ttclid text CHECK (ttclid IS NULL OR char_length(ttclid) <= 500),
  fbc text CHECK (fbc IS NULL OR char_length(fbc) <= 500),
  fbp text CHECK (fbp IS NULL OR char_length(fbp) <= 200),
  referrer text CHECK (referrer IS NULL OR char_length(referrer) <= 1000),
  landing_url text CHECK (landing_url IS NULL OR char_length(landing_url) <= 1000),
  ip_hash text CHECK (ip_hash IS NULL OR char_length(ip_hash) <= 64),
  user_agent text CHECK (user_agent IS NULL OR char_length(user_agent) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS workshop_reservations_session_idx ON public.workshop_reservations (session_date, created_at DESC);
CREATE INDEX IF NOT EXISTS workshop_reservations_email_idx ON public.workshop_reservations (lower(email));
CREATE INDEX IF NOT EXISTS workshop_reservations_ip_idx ON public.workshop_reservations (ip_hash, created_at DESC);
ALTER TABLE public.workshop_reservations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admins read workshop reservations" ON public.workshop_reservations;
CREATE POLICY "admins read workshop reservations" ON public.workshop_reservations
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
COMMENT ON TABLE public.workshop_reservations IS 'Workshop Marca Milionária sign-ups from /workshop. Inserted only by the server (service role).';

-- Links dos Grupos VIP do WhatsApp por sessão (tag DD/MM), pedido do victor a 12/12/2026.
CREATE TABLE IF NOT EXISTS public.workshop_group_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_tag text NOT NULL UNIQUE CHECK (session_tag ~ '^[0-3][0-9]/[01][0-9]$'),
  invite_url text NOT NULL CHECK (invite_url ~ '^https://chat\.whatsapp\.com/[A-Za-z0-9]{10,40}$'),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 300),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.workshop_group_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admins read workshop group links" ON public.workshop_group_links;
CREATE POLICY "admins read workshop group links" ON public.workshop_group_links
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
COMMENT ON TABLE public.workshop_group_links IS 'WhatsApp VIP group invite link per workshop session (tag DD/MM). Written only by the server.';

-- Só devolve o link ativo de uma sessão; a tabela continua fechada ao público.
CREATE OR REPLACE FUNCTION public.get_session_group_link(_session_tag text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT invite_url
  FROM public.workshop_group_links
  WHERE session_tag = _session_tag AND active = true
  ORDER BY updated_at DESC LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_session_group_link(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_session_group_link(text) TO anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.workshop_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  whatsapp_number text CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^[0-9]{8,15}$'),
  seats_per_session integer NOT NULL DEFAULT 100 CHECK (seats_per_session BETWEEN 1 AND 100000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.workshop_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.workshop_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admins read workshop settings" ON public.workshop_settings;
CREATE POLICY "admins read workshop settings" ON public.workshop_settings
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
COMMENT ON TABLE public.workshop_settings IS 'Single row: private WhatsApp number for the confirmation fallback and seats per session. Written only by the server.';
