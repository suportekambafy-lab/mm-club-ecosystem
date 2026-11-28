-- Comissão por pessoa (SDR ou closer): percentagem ou valor fixo por venda, na moeda de cada um (EUR ou BRL).
-- A comissão fica gravada no lead quando a venda fecha, para mudanças futuras não reescreverem o passado.

CREATE TABLE IF NOT EXISTS public.commercial_commissions (
  user_id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('percent', 'fixed')),
  percent_bp integer CHECK (percent_bp BETWEEN 0 AND 10000),
  fixed_cents bigint CHECK (fixed_cents >= 0),
  currency text NOT NULL DEFAULT 'EUR' CHECK (currency IN ('EUR', 'BRL')),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'percent' AND percent_bp IS NOT NULL) OR (kind = 'fixed' AND fixed_cents IS NOT NULL))
);
ALTER TABLE public.commercial_commissions ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.commercial_commissions IS 'Commission rule per SDR/closer. percent_bp: 1000 = 10%. Server-only (service role); only admins change it.';

CREATE TABLE IF NOT EXISTS public.commercial_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  eur_brl_rate numeric(10, 4) NOT NULL DEFAULT 6.0 CHECK (eur_brl_rate > 0),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.commercial_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.commercial_settings ENABLE ROW LEVEL SECURITY;
COMMENT ON COLUMN public.commercial_settings.eur_brl_rate IS 'EUR to BRL rate used to convert percentage commissions for people paid in BRL.';

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS sale_commission_cents bigint,
  ADD COLUMN IF NOT EXISTS sale_commission_currency text,
  ADD COLUMN IF NOT EXISTS sdr_commission_cents bigint,
  ADD COLUMN IF NOT EXISTS sdr_commission_currency text;

CREATE OR REPLACE FUNCTION public.lead_commission(_user uuid, _amount bigint, OUT cents bigint, OUT currency text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.commercial_commissions; rate numeric;
BEGIN
  cents := NULL; currency := NULL;
  IF _user IS NULL OR _amount IS NULL THEN RETURN; END IF;
  SELECT * INTO s FROM public.commercial_commissions WHERE user_id = _user;
  IF NOT FOUND THEN RETURN; END IF;
  currency := s.currency;
  IF s.kind = 'fixed' THEN
    cents := s.fixed_cents;
  ELSE
    cents := round(_amount * s.percent_bp / 10000.0);
    IF s.currency = 'BRL' THEN
      SELECT eur_brl_rate INTO rate FROM public.commercial_settings WHERE id = 1;
      cents := round(cents * coalesce(rate, 1));
    END IF;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.lead_commission(uuid, bigint) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_lead_sale_commission() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'fechou' THEN
    SELECT c.cents, c.currency INTO NEW.sale_commission_cents, NEW.sale_commission_currency
      FROM public.lead_commission(NEW.sale_closed_by, NEW.sale_amount_cents) c;
    IF NEW.sale_commission_currency IS NULL THEN
      -- Regra antiga, para quem ainda não tem comissão definida.
      NEW.sale_commission_cents := CASE NEW.sale_amount_cents WHEN 99700 THEN 15000 WHEN 49700 THEN 7000 ELSE NULL END;
      NEW.sale_commission_currency := CASE WHEN NEW.sale_commission_cents IS NULL THEN NULL ELSE 'BRL' END;
    END IF;
    NEW.sale_commission_brl_cents := CASE WHEN NEW.sale_commission_currency = 'BRL' THEN NEW.sale_commission_cents END;
    IF NEW.call_scheduled_by IS NOT NULL AND NEW.call_scheduled_by IS DISTINCT FROM NEW.sale_closed_by THEN
      SELECT c.cents, c.currency INTO NEW.sdr_commission_cents, NEW.sdr_commission_currency
        FROM public.lead_commission(NEW.call_scheduled_by, NEW.sale_amount_cents) c;
    ELSE
      NEW.sdr_commission_cents := NULL;
      NEW.sdr_commission_currency := NULL;
    END IF;
  ELSE
    NEW.sale_commission_brl_cents := NULL;
    NEW.sale_commission_cents := NULL;
    NEW.sale_commission_currency := NULL;
    NEW.sdr_commission_cents := NULL;
    NEW.sdr_commission_currency := NULL;
    NEW.sale_closed_by := NULL;
    NEW.sale_closed_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lead_sale_commission_sync ON public.leads;
CREATE TRIGGER lead_sale_commission_sync BEFORE INSERT OR UPDATE OF status, sale_amount_cents, sale_closed_by ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.sync_lead_sale_commission();

-- Volta a calcular as comissões das vendas fechadas desde _from (de uma pessoa, ou de todas se _user for nulo).
CREATE OR REPLACE FUNCTION public.recompute_lead_commissions(_user uuid, _from timestamptz) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  UPDATE public.leads SET sale_amount_cents = sale_amount_cents
   WHERE status = 'fechou' AND sale_closed_at >= _from
     AND (_user IS NULL OR sale_closed_by = _user OR call_scheduled_by = _user);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.recompute_lead_commissions(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recompute_lead_commissions(uuid, timestamptz) TO service_role;

-- Grava a comissão nas vendas já fechadas (sem regras definidas, fica igual à regra antiga).
UPDATE public.leads SET sale_amount_cents = sale_amount_cents WHERE status = 'fechou';
