-- 0051: índices para as consultas de vendas (painéis /webinar e /comercial), 15/12/2026.
-- Só acelera leituras: não muda dados. CONCURRENTLY não bloqueia a tabela enquanto cria o índice
-- (correr fora de uma transação, ex.: psql -f, uma instrução de cada vez).
CREATE INDEX CONCURRENTLY IF NOT EXISTS admin_action_log_action_entity_idx ON public.admin_action_log (action, entity_id, created_at);
CREATE INDEX CONCURRENTLY IF NOT EXISTS mmpay_payments_paid_at_idx ON public.mmpay_payments (paid_at) WHERE status = 'paid';
CREATE INDEX CONCURRENTLY IF NOT EXISTS mmpay_payments_stripe_session_idx ON public.mmpay_payments (stripe_session_id) WHERE stripe_session_id IS NOT NULL;
CREATE INDEX CONCURRENTLY IF NOT EXISTS leads_closed_at_idx ON public.leads (sale_closed_at) WHERE status = 'fechou';
CREATE INDEX CONCURRENTLY IF NOT EXISTS mmpay_subscription_charges_paid_finished_idx ON public.mmpay_subscription_charges (finished_at) WHERE status = 'paid';
CREATE INDEX CONCURRENTLY IF NOT EXISTS mmpay_subscriptions_initial_order_idx ON public.mmpay_subscriptions (viva_initial_order_code);
CREATE INDEX CONCURRENTLY IF NOT EXISTS checkout_recovery_email_idx ON public.checkout_recovery (email);
