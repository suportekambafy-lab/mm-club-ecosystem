-- Order bump nos links MMpay (pedido do victor, 25/12/2026): um extra opcional no checkout, com nome e preço próprios.
-- Só acrescenta colunas; links e pagamentos existentes ficam iguais. Pode repetir-se.
ALTER TABLE public.mmpay_links
  ADD COLUMN IF NOT EXISTS bump_title text,
  ADD COLUMN IF NOT EXISTS bump_description text,
  ADD COLUMN IF NOT EXISTS bump_amount_cents integer,
  ADD COLUMN IF NOT EXISTS bump_lifetime boolean NOT NULL DEFAULT false;
ALTER TABLE public.mmpay_links DROP CONSTRAINT IF EXISTS mmpay_links_bump_check;
ALTER TABLE public.mmpay_links ADD CONSTRAINT mmpay_links_bump_check
  CHECK ((bump_title IS NULL) = (bump_amount_cents IS NULL) AND (bump_amount_cents IS NULL OR bump_amount_cents >= 100));

-- O extra comprado fica copiado no pagamento: mudar ou desligar o extra no link não altera vendas antigas.
ALTER TABLE public.mmpay_payments
  ADD COLUMN IF NOT EXISTS bump_title text,
  ADD COLUMN IF NOT EXISTS bump_amount_cents integer,
  ADD COLUMN IF NOT EXISTS bump_lifetime boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.mmpay_payments.bump_amount_cents IS 'Order bump price, already included in amount_cents.';

-- Igual à versão 0035, mais: sem data de fim quando o pagamento traz o extra de acesso vitalício,
-- e não repete o acesso quando o pagamento é confirmado duas vezes (vitalício não tem data para comparar).
CREATE OR REPLACE FUNCTION public.grant_mmpay_club_access(_user_id uuid, _payment_id uuid)
 RETURNS timestamp with time zone LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE v_expiry timestamptz := now() + make_interval(months=>6); v_existing timestamptz; v_feat text; v_lifetime boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(_payment_id::text, 0));
 SELECT l.unlocks_feature, p.bump_lifetime INTO v_feat, v_lifetime FROM public.mmpay_payments p JOIN public.mmpay_links l ON l.id=p.link_id WHERE p.id=_payment_id;
 IF v_feat IS NOT NULL THEN
   IF NOT EXISTS(SELECT 1 FROM public.entitlement_grants WHERE source='purchase' AND source_id=_payment_id) THEN
     INSERT INTO public.entitlement_grants(user_id,feature_key,source,source_id,expires_at,metadata)
     VALUES(_user_id,v_feat,'purchase',_payment_id,NULL,jsonb_build_object('origin','mmpay','payment_id',_payment_id,'addon',true));
   END IF;
   RETURN NULL;
 END IF;
 IF EXISTS(SELECT 1 FROM public.entitlement_grants WHERE source='purchase' AND source_id=_payment_id) THEN
   SELECT max(expires_at) INTO v_existing FROM public.entitlement_grants WHERE source='purchase' AND source_id=_payment_id;
   RETURN v_existing;
 END IF;
 IF v_lifetime THEN v_expiry := NULL; END IF;
 INSERT INTO public.entitlement_grants(user_id,feature_key,source,source_id,quota,expires_at,metadata)
 SELECT _user_id,f.feature_key,'purchase',_payment_id,max(f.quota),v_expiry,
   CASE WHEN v_lifetime THEN jsonb_build_object('origin','mmpay','lifetime',true,'payment_id',_payment_id)
        ELSE jsonb_build_object('origin','mmpay','months',6,'payment_id',_payment_id) END
 FROM public.catalog_product_features f JOIN public.catalog_products p ON p.id=f.product_id
 WHERE p.kind='subscription' AND EXISTS(SELECT 1 FROM public.catalog_product_features base WHERE base.product_id=p.id AND base.feature_key='academy.access') GROUP BY f.feature_key;
 RETURN v_expiry;
END; $function$;
REVOKE ALL ON FUNCTION public.grant_mmpay_club_access(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_mmpay_club_access(uuid,uuid) TO service_role;
NOTIFY pgrst, 'reload schema';
