-- Lista de checkouts MMpay abandonados para o SDR ligar: quem já foi contactado e o resultado.
CREATE TABLE IF NOT EXISTS public.checkout_recovery (
  email text PRIMARY KEY CHECK (email = lower(trim(email)) AND char_length(email) <= 200),
  outcome text NOT NULL CHECK (outcome IN ('contactado', 'nao_atendeu', 'vai_comprar', 'sem_interesse')),
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  contacted_by uuid NOT NULL,
  contacted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.checkout_recovery ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.checkout_recovery IS 'Last recovery call per abandoned-checkout email. Server-only (service role). No messages are sent from here.';
