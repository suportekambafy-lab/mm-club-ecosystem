-- Workshop: link do replay por grupo de investimento (pedido do victor, 22/12/2026). Só acrescenta; pode repetir-se.
ALTER TABLE public.workshop_segment_links ADD COLUMN IF NOT EXISTS replay_url text;
ALTER TABLE public.workshop_segment_links DROP CONSTRAINT IF EXISTS workshop_segment_links_replay_check;
ALTER TABLE public.workshop_segment_links ADD CONSTRAINT workshop_segment_links_replay_check
  CHECK (replay_url IS NULL OR (replay_url ~ '^https://' AND char_length(replay_url) <= 120));
NOTIFY pgrst, 'reload schema';
