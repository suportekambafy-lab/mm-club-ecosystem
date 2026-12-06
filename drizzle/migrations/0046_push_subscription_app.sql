-- Cada aparelho registado para notificações fica marcado com a app a que pertence,
-- para que os avisos nunca se misturem: a app dos membros (MM Club), a app MM Comercial
-- e a app MM Atendimento têm cada uma o seu próprio registo e só recebem os seus avisos.
ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS app text NOT NULL DEFAULT 'member';
ALTER TABLE public.push_subscriptions
  DROP CONSTRAINT IF EXISTS push_subscriptions_app_check;
ALTER TABLE public.push_subscriptions
  ADD CONSTRAINT push_subscriptions_app_check CHECK (app IN ('member', 'comercial', 'atendimento'));
CREATE INDEX IF NOT EXISTS push_subscriptions_user_app_idx
  ON public.push_subscriptions (user_id, app) WHERE revoked_at IS NULL;
COMMENT ON COLUMN public.push_subscriptions.app IS 'Which installed app this device registration belongs to: member, comercial or atendimento. Pushes only go to registrations of their own app.';
