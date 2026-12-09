-- Comercial: cada pessoa só lê o que é seu (pedido do victor, 09/12/2026).
-- O servidor já filtra; esta regra impede que um SDR/Closer leia tudo diretamente na base.
-- Admins continuam a ler tudo pelas políticas "admins read ..." já existentes.

-- Leads: SDR vê os livres e os seus; closer os atribuídos a ele; ambos os que fecharam ou marcaram.
DROP POLICY IF EXISTS "Commercial team reads applications" ON public.leads;
DROP POLICY IF EXISTS "Commercial team reads own leads" ON public.leads;
CREATE POLICY "Commercial team reads own leads" ON public.leads FOR SELECT TO authenticated USING (
  public.has_commercial_access(auth.uid()) AND (
    responsavel_id = auth.uid()
    OR call_scheduled_by = auth.uid()
    OR sale_closed_by = auth.uid()
    OR (responsavel_id IS NULL AND public.has_role(auth.uid(), 'sdr'))
  )
);

-- Notas: só dos leads que a pessoa consegue ver.
DROP POLICY IF EXISTS "Commercial reads lead notes" ON public.lead_notes;
CREATE POLICY "Commercial reads lead notes" ON public.lead_notes FOR SELECT TO authenticated USING (
  public.has_commercial_access(auth.uid()) AND EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_notes.lead_id)
);

-- Pagamentos, links e prestações MMpay: só admins (a equipa usa o servidor).
DROP POLICY IF EXISTS mmpay_payments_commercial_read ON public.mmpay_payments;
CREATE POLICY mmpay_payments_commercial_read ON public.mmpay_payments FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS mmpay_links_commercial_read ON public.mmpay_links;
CREATE POLICY mmpay_links_commercial_read ON public.mmpay_links FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "commercial read subscriptions" ON public.mmpay_subscriptions;
CREATE POLICY "commercial read subscriptions" ON public.mmpay_subscriptions FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "commercial read charges" ON public.mmpay_subscription_charges;
CREATE POLICY "commercial read charges" ON public.mmpay_subscription_charges FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
