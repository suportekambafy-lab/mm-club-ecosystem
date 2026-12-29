-- Escritório virtual do Comercial (pedido do victor, 29/12/2026).
-- Só acrescenta: não apaga nem altera nenhum registo existente. Pode correr-se mais do que uma vez.
-- Só entra a equipa (admin, SDR, closer e atendentes ativos). Os alunos não leem nem escrevem nada disto.

-- Quem pode entrar.
CREATE OR REPLACE FUNCTION public.office_member(_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _user IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user AND role::text IN ('admin', 'sdr', 'closer'))
    OR EXISTS (SELECT 1 FROM public.support_agents WHERE user_id = _user AND active)
  );
$$;

-- O boneco de cada pessoa e onde ficou.
CREATE TABLE IF NOT EXISTS public.commercial_office_people (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  look jsonb CHECK (look IS NULL OR (jsonb_typeof(look) = 'object' AND pg_column_size(look) < 1000)),
  x real CHECK (x BETWEEN 0 AND 200),
  y real CHECK (y BETWEEN 0 AND 200),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.commercial_office_people ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS office_people_read ON public.commercial_office_people;
CREATE POLICY office_people_read ON public.commercial_office_people FOR SELECT TO authenticated
  USING (public.office_member(auth.uid()));
DROP POLICY IF EXISTS office_people_insert ON public.commercial_office_people;
CREATE POLICY office_people_insert ON public.commercial_office_people FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.office_member(auth.uid()));
DROP POLICY IF EXISTS office_people_update ON public.commercial_office_people;
CREATE POLICY office_people_update ON public.commercial_office_people FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND public.office_member(auth.uid()))
  WITH CHECK (user_id = auth.uid());

-- Chat (geral e por sala), guardado 30 dias.
CREATE TABLE IF NOT EXISTS public.commercial_office_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL CHECK (channel ~ '^[a-z0-9]{1,20}$'),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 400),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS commercial_office_messages_created_idx ON public.commercial_office_messages (created_at DESC);
ALTER TABLE public.commercial_office_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS office_messages_read ON public.commercial_office_messages;
CREATE POLICY office_messages_read ON public.commercial_office_messages FOR SELECT TO authenticated
  USING (public.office_member(auth.uid()) AND created_at > now() - interval '30 days');
DROP POLICY IF EXISTS office_messages_insert ON public.commercial_office_messages;
CREATE POLICY office_messages_insert ON public.commercial_office_messages FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.office_member(auth.uid()));

-- A data é sempre a do servidor e, a cada mensagem nova, saem as que têm mais de 30 dias.
CREATE OR REPLACE FUNCTION public.office_message_housekeeping() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.created_at := now();
  DELETE FROM public.commercial_office_messages WHERE created_at < now() - interval '30 days';
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS office_message_housekeeping ON public.commercial_office_messages;
CREATE TRIGGER office_message_housekeeping BEFORE INSERT ON public.commercial_office_messages
  FOR EACH ROW EXECUTE FUNCTION public.office_message_housekeeping();

-- Salas trancadas e quem pode estar nelas. Só as funções abaixo mexem nesta tabela.
-- Uma tranca sem ninguém lá dentro há 3 minutos deixa de valer.
CREATE TABLE IF NOT EXISTS public.commercial_office_locks (
  zone text PRIMARY KEY CHECK (zone ~ '^[a-z0-9]{1,20}$'),
  allowed uuid[] NOT NULL,
  seen_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.commercial_office_locks ENABLE ROW LEVEL SECURITY;

-- O Google Meet de cada sala.
CREATE TABLE IF NOT EXISTS public.commercial_office_meets (
  zone text PRIMARY KEY CHECK (zone ~ '^[a-z0-9]{1,20}$'),
  url text NOT NULL CHECK (url ~ '^https://meet\.google\.com/[a-z]{3}-[a-z]{4}-[a-z]{3}$'),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.commercial_office_meets ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.office_can_enter(_zone text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.office_member(auth.uid()) AND NOT EXISTS (
    SELECT 1 FROM public.commercial_office_locks
    WHERE zone = _zone AND seen_at > now() - interval '3 minutes' AND NOT (auth.uid() = ANY (allowed))
  );
$$;

-- Trancar: ficam autorizados quem tranca e quem já lá está.
CREATE OR REPLACE FUNCTION public.office_lock(_zone text, _inside uuid[]) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.office_can_enter(_zone) THEN RETURN false; END IF;
  INSERT INTO public.commercial_office_locks AS l (zone, allowed, seen_at)
  VALUES (_zone, array_append((coalesce(_inside, '{}'))[1:30], auth.uid()), now())
  ON CONFLICT (zone) DO UPDATE SET allowed = excluded.allowed, seen_at = now()
    WHERE l.seen_at <= now() - interval '3 minutes' OR auth.uid() = ANY (l.allowed);
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION public.office_unlock(_zone text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.office_can_enter(_zone) THEN RETURN false; END IF;
  DELETE FROM public.commercial_office_locks WHERE zone = _zone;
  RETURN true;
END $$;

-- Deixar entrar quem bateu à porta: só quem já está autorizado.
CREATE OR REPLACE FUNCTION public.office_admit(_zone text, _guest uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.office_member(auth.uid()) OR NOT public.office_member(_guest) THEN RETURN false; END IF;
  UPDATE public.commercial_office_locks SET allowed = array_append(array_remove(allowed, _guest), _guest)
    WHERE zone = _zone AND auth.uid() = ANY (allowed);
  RETURN FOUND;
END $$;

-- Guardar o Meet de uma sala: qualquer pessoa da equipa, menos numa sala trancada onde não está.
CREATE OR REPLACE FUNCTION public.office_set_meet(_zone text, _url text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.office_can_enter(_zone) THEN RETURN false; END IF;
  INSERT INTO public.commercial_office_meets AS m (zone, url, updated_by) VALUES (_zone, _url, auth.uid())
  ON CONFLICT (zone) DO UPDATE SET url = excluded.url, updated_by = excluded.updated_by, updated_at = now();
  RETURN true;
END $$;

-- Sinal de vida: onde a pessoa está, e mantém a tranca da sala onde está.
CREATE OR REPLACE FUNCTION public.office_beat(_x real, _y real, _zone text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.office_member(auth.uid()) THEN RETURN; END IF;
  INSERT INTO public.commercial_office_people AS p (user_id, x, y, last_seen_at) VALUES (auth.uid(), _x, _y, now())
  ON CONFLICT (user_id) DO UPDATE SET x = excluded.x, y = excluded.y, last_seen_at = now();
  UPDATE public.commercial_office_locks SET seen_at = now() WHERE zone = _zone AND auth.uid() = ANY (allowed);
END $$;

-- A equipa, com o cargo e as quantidades de hoje (nunca euros nem emails), e as salas trancadas.
CREATE OR REPLACE FUNCTION public.office_roster() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_from timestamptz := date_trunc('day', now() AT TIME ZONE 'Europe/Lisbon') AT TIME ZONE 'Europe/Lisbon';
BEGIN
  IF NOT public.office_member(auth.uid()) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'people', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', p.display_name,
        'admin', t.admin, 'sdr', t.sdr, 'closer', t.closer, 'support', t.support,
        'manager', coalesce(u.raw_app_meta_data->>'commercial_manager' = 'true', false),
        'partner', coalesce(u.raw_app_meta_data->>'commercial_partner' = 'true', false),
        'look', o.look, 'x', o.x, 'y', o.y, 'seen', o.last_seen_at,
        'calls', (SELECT count(*) FROM public.leads l WHERE l.call_scheduled_by = t.id AND l.call_booked_at >= v_from),
        'closes', (SELECT count(*) FROM public.leads l WHERE l.sale_closed_by = t.id AND l.status = 'fechou' AND l.sale_closed_at >= v_from)
      ) ORDER BY p.display_name), '[]'::jsonb)
      FROM (
        SELECT id, bool_or(r = 'admin') AS admin, bool_or(r = 'sdr') AS sdr, bool_or(r = 'closer') AS closer, bool_or(r = 'support') AS support
        FROM (
          SELECT user_id AS id, role::text AS r FROM public.user_roles WHERE role::text IN ('admin', 'sdr', 'closer')
          UNION ALL SELECT user_id, 'support' FROM public.support_agents WHERE active
        ) k GROUP BY id
      ) t
      JOIN auth.users u ON u.id = t.id
      LEFT JOIN public.profiles p ON p.id = t.id
      LEFT JOIN public.commercial_office_people o ON o.user_id = t.id
    ),
    'locked', (SELECT coalesce(jsonb_agg(zone), '[]'::jsonb) FROM public.commercial_office_locks WHERE seen_at > now() - interval '3 minutes'),
    'admitted', (SELECT coalesce(jsonb_agg(zone), '[]'::jsonb) FROM public.commercial_office_locks WHERE seen_at > now() - interval '3 minutes' AND auth.uid() = ANY (allowed)),
    'meets', (SELECT coalesce(jsonb_object_agg(zone, url), '{}'::jsonb) FROM public.commercial_office_meets WHERE public.office_can_enter(zone))
  );
END $$;

REVOKE ALL ON public.commercial_office_people, public.commercial_office_messages, public.commercial_office_locks, public.commercial_office_meets FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.commercial_office_people TO authenticated;
GRANT SELECT, INSERT ON public.commercial_office_messages TO authenticated;
GRANT ALL ON public.commercial_office_people, public.commercial_office_messages, public.commercial_office_locks, public.commercial_office_meets TO service_role;

REVOKE ALL ON FUNCTION public.office_member(uuid), public.office_message_housekeeping(), public.office_can_enter(text), public.office_lock(text, uuid[]),
  public.office_unlock(text), public.office_admit(text, uuid), public.office_set_meet(text, text), public.office_beat(real, real, text), public.office_roster() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.office_member(uuid), public.office_can_enter(text), public.office_lock(text, uuid[]),
  public.office_unlock(text), public.office_admit(text, uuid), public.office_set_meet(text, text), public.office_beat(real, real, text), public.office_roster() TO authenticated, service_role;

-- Canal em tempo real privado: só a equipa recebe e envia.
DROP POLICY IF EXISTS mm_office_receive ON realtime.messages;
CREATE POLICY mm_office_receive ON realtime.messages FOR SELECT TO authenticated
  USING (realtime.topic() = 'mm-office' AND extension IN ('broadcast', 'presence') AND public.office_member((SELECT auth.uid())));
DROP POLICY IF EXISTS mm_office_send ON realtime.messages;
CREATE POLICY mm_office_send ON realtime.messages FOR INSERT TO authenticated
  WITH CHECK (realtime.topic() = 'mm-office' AND extension IN ('broadcast', 'presence') AND public.office_member((SELECT auth.uid())));

COMMENT ON TABLE public.commercial_office_people IS 'Virtual office: avatar look and last position of each team member. Team only.';
COMMENT ON TABLE public.commercial_office_messages IS 'Virtual office chat, kept for 30 days. Team only.';
COMMENT ON TABLE public.commercial_office_locks IS 'Virtual office locked rooms and who may be inside. Written only by office_* functions.';
COMMENT ON TABLE public.commercial_office_meets IS 'Google Meet link of each virtual office room. Written only by office_set_meet.';
NOTIFY pgrst, 'reload schema';
SELECT 'Escritório pronto. Pessoas da equipa que podem entrar: ' ||
  (SELECT count(*) FROM (SELECT user_id FROM public.user_roles WHERE role::text IN ('admin', 'sdr', 'closer') UNION SELECT user_id FROM public.support_agents WHERE active) t) AS resultado;
