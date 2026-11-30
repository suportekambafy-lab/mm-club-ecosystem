import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Loader2, Wand2, Download, RefreshCcw } from "lucide-react";
import { generateImages } from "@/lib/studio.functions";
import { IMAGE_STYLES, IMAGE_FORMATS, PEOPLE_OPTIONS, SCENE_MODES, CONVERSION_HOOKS, type ImageStyle, type ImageFormat, type PeoplePreset, type SceneMode, type ConversionHook, STUDIO_COSTS, IMAGE_BATCH_SIZE } from "@/lib/studio-config";
import { useStudio } from "@/lib/studio-context";
import { cn } from "@/lib/utils";
import { StudioWizard } from "@/components/mm/studio/studio-wizard";
import { ProductPicker, OptionCard, ChoiceRow } from "@/components/mm/studio/studio-pickers";

export const Route = createFileRoute("/_app/ferramentas/studio/imagens")({
  component: ImagensPage,
});

type Asset = { id: string; url: string };

function ImagensPage() {
  const { products, balance, refresh } = useStudio();
  const [productId, setProductId] = useState<string | null>(null);
  const [style, setStyle] = useState<ImageStyle | null>(null);
  const [format, setFormat] = useState<ImageFormat | null>(null);
  const [scene, setScene] = useState<SceneMode>("ecommerce_white");
  const [people, setPeople] = useState<PeoplePreset>("none");
  const [hook, setHook] = useState<ConversionHook>("none");
  const [notes, setNotes] = useState("");
  const [assets, setAssets] = useState<Asset[]>([]);
  const [error, setError] = useState<string | null>(null);

  const fn = useServerFn(generateImages);
  const mutation = useMutation({
    mutationFn: (input: { style: ImageStyle; format: ImageFormat; productId: string | null; notes: string; scene: SceneMode; people: PeoplePreset; hook: ConversionHook }) =>
      fn({
        data: {
          style: input.style,
          format: input.format,
          scene: input.scene,
          people: input.people,
          hook: input.hook,
          productId: input.productId,
          notes: input.notes || undefined,
          count: 2,
        },
      }),
    onSuccess: (data) => {
      setAssets(data.assets);
      setError(null);
      refresh();
    },
    onError: (e) => setError((e as Error).message),
  });

  const canGenerate = Boolean(style && format) && !mutation.isPending;
  const cost = STUDIO_COSTS.imageBatch;
  const insufficient = balance < cost;

  const handleGenerate = () => {
    if (!style || !format) return;
    setAssets([]);
    setError(null);
    mutation.mutate({ style, format, productId, notes, scene, people, hook });
  };

  return (
    <div className="space-y-8">
      <StudioWizard
        steps={[
          {
            label: "Produto",
            title: "Qual é o produto?",
            hint: "A IA usa as fotos do produto para o mostrar tal como é.",
            content: (
              <ProductPicker products={products} value={productId} onChange={setProductId} />
            ),
          },
          {
            label: "Estilo",
            title: "Que estilo queres?",
            hint: "Escolhe o ambiente das fotos.",
            ready: Boolean(style),
            content: (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                {IMAGE_STYLES.map((s) => (
                  <OptionCard key={s.id} active={style === s.id} onClick={() => setStyle(s.id)} title={s.label} hint={s.hint} />
                ))}
              </div>
            ),
          },
          {
            label: "Formato",
            title: "Onde vais usar as fotos?",
            hint: "Cada rede social tem o seu tamanho.",
            ready: Boolean(format),
            content: (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                {IMAGE_FORMATS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFormat(f.id)}
                    className={cn(
                      "flex flex-col items-center gap-3 rounded-2xl border p-4 text-center transition",
                      format === f.id ? "border-primary bg-primary/10" : "border-border bg-background/40 hover:border-primary/40",
                    )}
                  >
                    <FormatIcon aspect={f.aspect} active={format === f.id} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">{f.label}</p>
                      <p className="text-[11px] text-muted-foreground">{f.aspect}</p>
                    </div>
                  </button>
                ))}
              </div>
            ),
          },
          {
            label: "Detalhes",
            title: "Últimos detalhes",
            hint: "Tudo opcional. Se não mudares nada, a IA escolhe por ti.",
            content: (
              <div className="space-y-6">
                <ChoiceRow label="Fundo">
                  {SCENE_MODES.map((s) => (
                    <Chip key={s.id} active={scene === s.id} onClick={() => setScene(s.id)} label={s.label} />
                  ))}
                </ChoiceRow>
                <ChoiceRow label="Pessoas na foto">
                  {PEOPLE_OPTIONS.map((p) => (
                    <Chip key={p.id} active={people === p.id} onClick={() => setPeople(p.id)} label={p.label} />
                  ))}
                </ChoiceRow>
                <ChoiceRow label="Para vender mais">
                  {CONVERSION_HOOKS.map((h) => (
                    <Chip key={h.id} active={hook === h.id} onClick={() => setHook(h.id)} label={h.label} />
                  ))}
                </ChoiceRow>
                <div>
                  <p className="mb-2 text-sm font-semibold text-foreground">Queres pedir mais alguma coisa?</p>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder='Ex.: "fundo preto com luz dourada"'
                    rows={2}
                    className="w-full resize-none rounded-[20px] bg-background/40 px-4 py-3 text-sm text-foreground outline-none ring-1 ring-border transition focus:ring-2 focus:ring-primary/30"
                  />
                </div>
              </div>
            ),
          },
        ]}
        finish={
          <button
            type="button"
            disabled={!canGenerate || insufficient}
            onClick={handleGenerate}
            className={cn(
              "inline-flex items-center justify-center gap-2 rounded-full bg-primary px-7 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-110",
              (!canGenerate || insufficient) && "cursor-not-allowed opacity-50",
            )}
          >
            {mutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> A criar…
              </>
            ) : insufficient ? (
              `Precisas de ${cost} créditos`
            ) : (
              <>
                <Wand2 className="h-4 w-4" /> Criar {IMAGE_BATCH_SIZE} fotos · {cost} créditos
              </>
            )}
          </button>
        }
      />

      {error && <p className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">{error}</p>}

      {/* RESULTS */}
      {(mutation.isPending || assets.length > 0) && (
        <section>
          <h3 className="mb-3 font-display text-xl text-foreground">As tuas fotos</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {mutation.isPending && assets.length === 0
              ? Array.from({ length: 2 }).map((_, i) => (
                  <div key={i} className="aspect-square animate-pulse rounded-[20px] ring-1 ring-border bg-surface-2" />
                ))
              : assets.map((a) => (
                  <div key={a.id} className="group relative overflow-hidden rounded-[20px] ring-1 ring-border bg-black">
                    <img loading="lazy" decoding="async" src={a.url} alt="" className="h-full w-full object-cover" />
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/80 to-transparent p-3 opacity-0 transition group-hover:opacity-100">
                      <a
                        href={a.url}
                        target="_blank"
                        rel="noreferrer"
                        download
                        className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-[11px] text-white backdrop-blur hover:bg-white/20"
                      >
                        <Download className="h-3 w-3" /> Download
                      </a>
                      <button
                        type="button"
                        onClick={handleGenerate}
                        className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-[11px] text-white backdrop-blur hover:bg-white/20"
                      >
                        <RefreshCcw className="h-3 w-3" /> Gerar
                      </button>
                    </div>
                  </div>
                ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Chip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-4 py-2 text-xs font-medium transition",
        active ? "border-primary bg-primary text-primary-foreground shadow-[0_10px_30px_-15px_oklch(0.82_0.13_82/0.7)]" : "border-border bg-surface-1 text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </button>
  );
}

function FormatIcon({ aspect, active }: { aspect: string; active: boolean }) {
  const dim =
    aspect === "9:16" ? { w: 14, h: 24 } : aspect === "16:9" ? { w: 24, h: 14 } : { w: 20, h: 20 };
  return (
    <div
      style={{ width: dim.w, height: dim.h }}
      className={cn("shrink-0 rounded", active ? "bg-primary" : "bg-muted-foreground/40")}
    />
  );
}
