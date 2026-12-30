-- Portal do atendente: atendentes humanos, disponibilidade e estado de cada conversa de suporte.
-- Regra: com atendentes disponíveis a conversa vai para a fila da equipa; sem ninguém, a IA responde.
-- Se ninguém pegar na conversa em 90 segundos, a IA responde enquanto a conversa continua na fila.

CREATE TABLE IF NOT EXISTS public.support_agents (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  active boolean NOT NULL DEFAULT true,
  is_available boolean NOT NULL DEFAULT false,
  last_seen_at timestamptz,
  added_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.support_agents ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.support_agents TO service_role;
COMMENT ON TABLE public.support_agents IS 'Support portal agents. Server-only (service role). Admins and moderators are agents without a row; a row is created on their first heartbeat.';

ALTER TABLE public.support_threads
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'bot',
  ADD COLUMN IF NOT EXISTS assigned_agent_id uuid,
  ADD COLUMN IF NOT EXISTS queued_at timestamptz,
  ADD COLUMN IF NOT EXISTS ai_fallback_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_member_message_at timestamptz,
  ADD COLUMN IF NOT EXISTS agent_read_at timestamptz;

DO $$ BEGIN
  ALTER TABLE public.support_threads
    ADD CONSTRAINT support_threads_status_check CHECK (status IN ('bot', 'queued', 'active', 'closed'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

COMMENT ON COLUMN public.support_threads.status IS 'bot = IA; queued = à espera de um atendente; active = atendente a responder; closed = encerrada pela equipa.';
COMMENT ON COLUMN public.support_threads.ai_fallback_at IS 'Quando a IA passou a responder porque ninguém pegou na conversa da fila a tempo.';

CREATE INDEX IF NOT EXISTS support_threads_status_last_idx ON public.support_threads (status, last_message_at DESC);

-- Mensagens da equipa (agent) e avisos automáticos (system), com o autor.
ALTER TABLE public.support_messages DROP CONSTRAINT IF EXISTS support_messages_role_check;
ALTER TABLE public.support_messages
  ADD CONSTRAINT support_messages_role_check CHECK (role IN ('user', 'assistant', 'agent', 'system'));
ALTER TABLE public.support_messages ADD COLUMN IF NOT EXISTS sender_id uuid;

-- Conversas já passadas para humano e ainda por tratar entram na fila do portal.
UPDATE public.support_threads
   SET status = 'queued', queued_at = last_message_at
 WHERE escalated AND NOT handled AND status = 'bot';
