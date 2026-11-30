import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Check, ImagePlus, Loader2, Plus, Trash2, Wand2, X } from "lucide-react";
import { deleteAsset, generateAvatarPortraits, saveAvatar } from "@/lib/studio.functions";
import { AVATAR_COST, AVATAR_PORTRAITS, AVATAR_TRAITS, DEFAULT_AVATAR_TRAITS, type AvatarTraits } from "@/lib/studio-config";
import { useStudio } from "@/lib/studio-context";
import { supabase } from "@/integrations/supabase/client";
import { uploadMedia } from "@/lib/media-upload";
import { cn } from "@/lib/utils";
import { StudioWizard } from "@/components/mm/studio/studio-wizard";
import { useAvatars } from "@/components/mm/studio/avatar-picker";
import { ProgressTile, useEstimatedProgress } from "@/components/mm/studio/studio-progress";

export const Route = createFileRoute("/_app/ferramentas/studio/avatares")({
  component: AvataresPage,
});

type TraitKey = Exclude<keyof AvatarTraits, "extra">;

const HAIR_SWATCH: Record<string, string> = {
  loira: "#e6c77a",
  castanha: "#6b4426",
  preta: "#17120f",
  ruiva: "#b5542a",
  grisalha: "#a9a9a6",
  colorida: "linear-gradient(135deg,#d65db1,#6c8cff)",
};
const SKIN_SWATCH: Record<string, string> = {
  "muito-clara": "#f3dccb",
  clara: "#e8c3a4",
  morena: "#c99a72",
  "morena-escura": "#8f5f3e",
  negra: "#5a3a26",
};

function AvataresPage() {
  const { balance, refresh } = useStudio();
  const qc = useQueryClient();
  const { data: avatars = [], isLoading } = useAvatars();
  const [creating, setCreating] = useState(false);
  const del = useServerFn(deleteAsset);

  useEffect(() => {
    if (!isLoading && avatars.length === 0) setCreating(true);
  }, [isLoading, avatars.length]);

  const onDelete = async (id: string) => {
    await del({ data: { id } });
    qc.invalidateQueries({ queryKey: ["studio", "avatars"] });
  };

  if (creating) {
    return (
      <CreateAvatar
        balance={balance}
        onDone={() => {
          setCreating(false);
          refresh();
          qc.invalidateQueries({ queryKey: ["studio", "avatars"] });
        }}
        onCancel={avatars.length > 0 ? () => setCreating(false) : undefined}
      />
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Os teus avatares aparecem no passo "Quem mostra o produto?" quando crias fotos e vídeos.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-[20px] border-[1.5px] border-dashed border-primary/50 text-primary transition hover:bg-primary/5"
        >
          <Plus className="h-6 w-6" />
          <span className="text-sm font-semibold">Criar avatar</span>
        </button>
        {isLoading
          ? Array.from({ length: 3 }).map((_, i) => <div key={i} className="aspect-[3/4] animate-pulse rounded-[20px] bg-surface-2 ring-1 ring-border" />)
          : avatars.map((a) => (
              <div key={a.id} className="group relative overflow-hidden rounded-[20px] bg-surface-1 ring-1 ring-border">
                <img src={a.url} alt="" loading="lazy" decoding="async" className="aspect-[3/4] w-full object-cover" />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/80 to-transparent p-3 pt-10">
                  <span className="truncate text-sm font-semibold text-white">{a.name}</span>
                  <button
                    type="button"
                    onClick={() => onDelete(a.id)}
                    title="Apagar avatar"
                    className="rounded-full bg-white/10 p-1.5 text-white opacity-0 backdrop-blur transition hover:bg-white/20 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
      </div>
    </div>
  );
}

function CreateAvatar({ balance, onDone, onCancel }: { balance: number; onDone: () => void; onCancel?: () => void }) {
  const [traits, setTraits] = useState<AvatarTraits>(DEFAULT_AVATAR_TRAITS);
  const [refPhoto, setRefPhoto] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [portraits, setPortraits] = useState<{ id: string; url: string }[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const gen = useServerFn(generateAvatarPortraits);
  const save = useServerFn(saveAvatar);
  const mutation = useMutation({
    mutationFn: () => gen({ data: { traits, refPhotoUrl: refPhoto } }),
    onSuccess: (r) => {
      setPortraits(r.portraits);
      setPicked(r.portraits[0]?.id ?? null);
      setError(null);
    },
    onError: (e) => setError((e as Error).message),
  });
  const saveMut = useMutation({
    mutationFn: () => save({ data: { id: picked as string, name: name.trim() } }),
    onSuccess: onDone,
    onError: (e) => setError((e as Error).message),
  });
  const pct = useEstimatedProgress(mutation.isPending, 50);

  const set = (k: keyof AvatarTraits, v: string) => setTraits((t) => ({ ...t, [k]: v }));
  const insufficient = balance < AVATAR_COST;

  const onFile = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    setUploading(true);
    setError(null);
    try {
      const { data: u } = await supabase.auth.getUser();
      const { url } = await uploadMedia("studio-media", f, `${u.user?.id ?? "anon"}/avatar-refs`);
      setRefPhoto(url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  // Results: pick one portrait and give it a name.
  if (mutation.isPending || portraits.length > 0) {
    return (
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="text-center">
          <h2 className="font-display text-[28px] leading-tight tracking-tight text-foreground md:text-[40px]">
            {mutation.isPending ? "A criar o teu avatar" : "Escolhe o teu avatar"}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {mutation.isPending ? "Demora cerca de um minuto." : "Toca no retrato que preferes e dá-lhe um nome."}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {mutation.isPending
            ? Array.from({ length: AVATAR_PORTRAITS }).map((_, i) => <ProgressTile key={i} pct={pct} className="aspect-[3/4]" />)
            : portraits.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPicked(p.id)}
                  className={cn(
                    "relative overflow-hidden rounded-[20px] ring-1 transition",
                    picked === p.id ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : "ring-border hover:ring-primary/40",
                  )}
                >
                  <img src={p.url} alt="" className="aspect-[3/4] w-full object-cover" />
                  {picked === p.id && (
                    <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  )}
                </button>
              ))}
        </div>
        {!mutation.isPending && (
          <div className="mx-auto flex max-w-xl flex-col gap-3 sm:flex-row">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              placeholder="Nome do avatar (ex.: Sofia)"
              className="flex-1 rounded-full bg-surface-1 px-5 py-3 text-sm text-foreground outline-none ring-1 ring-border focus:ring-2 focus:ring-primary/30"
            />
            <button
              type="button"
              disabled={!picked || !name.trim() || saveMut.isPending}
              onClick={() => saveMut.mutate()}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-7 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-40"
            >
              {saveMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Guardar avatar
            </button>
          </div>
        )}
        {!mutation.isPending && (
          <p className="text-center text-xs text-muted-foreground">
            Não gostaste?{" "}
            <button type="button" onClick={() => setPortraits([])} className="font-semibold text-primary hover:underline">
              Mudar características
            </button>
          </p>
        )}
        {error && <p className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {onCancel && (
        <button type="button" onClick={onCancel} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" /> Cancelar
        </button>
      )}
      <StudioWizard
        steps={[
          {
            label: "Pessoa",
            title: "Quem é o teu avatar?",
            hint: "Uma pessoa criada pela IA para mostrar os teus produtos.",
            content: (
              <TraitCard>
                <TraitRow k="gender" traits={traits} set={set} big />
                <TraitRow k="age" traits={traits} set={set} />
              </TraitCard>
            ),
          },
          {
            label: "Cabelo",
            title: "Como é o cabelo?",
            content: (
              <TraitCard>
                <TraitRow k="hairColor" traits={traits} set={set} swatches={HAIR_SWATCH} />
                <TraitRow k="hairStyle" traits={traits} set={set} />
              </TraitCard>
            ),
          },
          {
            label: "Corpo",
            title: "Pele e corpo",
            content: (
              <TraitCard>
                <TraitRow k="skin" traits={traits} set={set} swatches={SKIN_SWATCH} />
                <TraitRow k="body" traits={traits} set={set} />
              </TraitCard>
            ),
          },
          {
            label: "Estilo",
            title: "Estilo e detalhes",
            hint: "Podes anexar a foto de uma pessoa para a IA copiar o visual (cabelo, corpo, estilo).",
            content: (
              <TraitCard>
                <TraitRow k="outfit" traits={traits} set={set} />
                <div>
                  <p className="mb-2 text-sm font-semibold text-foreground">Foto de referência (opcional)</p>
                  <div className="flex items-center gap-3">
                    {refPhoto ? (
                      <div className="relative h-24 w-20 overflow-hidden rounded-xl ring-1 ring-border">
                        <img src={refPhoto} alt="" className="h-full w-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setRefPhoto(null)}
                          className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"
                          title="Tirar foto"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <label className="flex h-24 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed border-border text-muted-foreground transition hover:border-primary/50 hover:text-primary">
                        {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                        <span className="text-[10px]">Anexar</span>
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files)} />
                      </label>
                    )}
                    <p className="flex-1 text-left text-xs text-muted-foreground">
                      A IA copia as características, mas cria uma pessoa nova. Usa apenas fotos tuas ou de quem te deu autorização.
                    </p>
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-sm font-semibold text-foreground">Mais algum detalhe?</p>
                  <textarea
                    value={traits.extra ?? ""}
                    onChange={(e) => set("extra", e.target.value)}
                    maxLength={400}
                    rows={2}
                    placeholder='Ex.: "olhos verdes, sardas, barba curta, tatuagem no braço"'
                    className="w-full resize-none rounded-[20px] bg-background/40 px-4 py-3 text-sm text-foreground outline-none ring-1 ring-border transition focus:ring-2 focus:ring-primary/30"
                  />
                </div>
              </TraitCard>
            ),
          },
        ]}
        finish={
          <button
            type="button"
            disabled={insufficient || uploading}
            onClick={() => {
              setError(null);
              mutation.mutate();
            }}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-7 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-40"
          >
            <Wand2 className="h-4 w-4" />
            {insufficient ? `Precisas de ${AVATAR_COST} créditos` : `Criar ${AVATAR_PORTRAITS} retratos · ${AVATAR_COST} créditos`}
          </button>
        }
      />
      {error && <p className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">{error}</p>}
    </div>
  );
}

function TraitCard({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-3xl space-y-7 rounded-[24px] bg-surface-1 p-5 ring-1 ring-border md:p-7">{children}</div>;
}

function TraitRow({
  k,
  traits,
  set,
  swatches,
  big,
}: {
  k: TraitKey;
  traits: AvatarTraits;
  set: (k: keyof AvatarTraits, v: string) => void;
  swatches?: Record<string, string>;
  big?: boolean;
}) {
  const def = AVATAR_TRAITS[k];
  return (
    <div>
      <p className="mb-3 text-sm font-semibold text-foreground">{def.label}</p>
      <div className="flex flex-wrap gap-2">
        {def.options.map((o) => {
          const active = traits[k] === o.id;
          return (
            <button
              key={o.id}
              type="button"
              onClick={() => set(k, o.id)}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border font-medium transition",
                big ? "px-6 py-3 text-sm" : "px-4 py-2 text-xs",
                active
                  ? "border-primary bg-primary text-primary-foreground shadow-[0_10px_30px_-15px_oklch(0.82_0.13_82/0.7)]"
                  : "border-border bg-background/40 text-muted-foreground hover:text-foreground",
              )}
            >
              {swatches?.[o.id] && (
                <span className="h-4 w-4 rounded-full ring-1 ring-black/20" style={{ background: swatches[o.id] }} />
              )}
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
