import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, Loader2, Lock, Package, Pause, Play, Repeat, Upload, X } from "lucide-react";
import { useStudio } from "@/lib/studio-context";
import { getVoicePreview } from "@/lib/voice-preview.functions";
import { listSwapSources, pollVideoGeneration, startPersonSwap, type SwapSource } from "@/lib/studio.functions";
import { personSwapCost, SWAP_MAX_SECONDS, SWAP_MIN_SECONDS, SWAP_VOICES, type SwapVoice } from "@/lib/studio-config";
import { supabase } from "@/integrations/supabase/client";
import { uploadMedia } from "@/lib/media-upload";
import { cn } from "@/lib/utils";
import { StudioWizard } from "@/components/mm/studio/studio-wizard";
import { ProductPicker } from "@/components/mm/studio/studio-pickers";
import { AvatarStep } from "@/components/mm/studio/avatar-picker";
import { ProgressTile, useEstimatedProgress } from "@/components/mm/studio/studio-progress";
import { directDownloadUrl } from "@/lib/download-url";
import { Thumb } from "@/components/mm/studio/media-thumb";

export const Route = createFileRoute("/_app/ferramentas/studio/trocar")({
  component: SwapPage,
});

const MAX_UPLOAD_MB = 5 * 1024; // 5 GB (envio em pedaços, ver lib/tus-upload)
const MAX_SWAP_MB = 300; // limite do editor de vídeo (fal.ai) para a troca

type Source = { path: string; previewUrl: string; seconds: number };

function SwapPage() {
  const { swapUnlocked } = useStudio();
  if (!swapUnlocked) return <SwapComingSoon />;
  return <SwapTool />;
}

function SwapComingSoon() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-[24px] bg-surface-1 px-6 py-12 text-center ring-1 ring-border">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/12 text-primary">
        <Lock className="h-6 w-6" />
      </span>
      <span className="rounded-full bg-primary px-3 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-primary-foreground">Em breve</span>
      <p className="text-sm text-muted-foreground">
        Estamos a melhorar esta ferramenta. Vai ficar disponível muito em breve.
      </p>
      <Link
        to="/ferramentas"
        className="rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold text-foreground ring-1 ring-border transition hover:ring-primary/50"
      >
        Voltar às Ferramentas
      </Link>
    </div>
  );
}

function SwapTool() {
  const { products, balance, refresh } = useStudio();
  const start = useServerFn(startPersonSwap);
  const poll = useServerFn(pollVideoGeneration);
  const qc = useQueryClient();

  const [source, setSource] = useState<Source | null>(null);
  const [uploading, setUploading] = useState(false);
  const [upPct, setUpPct] = useState(0);
  const [avatarId, setAvatarId] = useState<string | null>(null);
  const [keepProduct, setKeepProduct] = useState(false);
  const firstProductId = (products[0] as { id?: string } | undefined)?.id ?? null;
  const [productId, setProductId] = useState<string | null>(firstProductId);
  const [voice, setVoice] = useState<SwapVoice>("keep");

  const [busy, setBusy] = useState(false);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const fetchSources = useServerFn(listSwapSources);
  const sources = useQuery({
    queryKey: ["studio", "swap-sources"],
    queryFn: () => fetchSources({ data: undefined as never }),
    staleTime: 60_000,
  });
  const [picking, setPicking] = useState<string | null>(null);

  function readDuration(url: string) {
    return new Promise<number>((resolve) => {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => resolve(v.duration);
      v.onerror = () => resolve(0);
      v.src = url;
    });
  }

  async function onPickSaved(s: SwapSource) {
    setError(null);
    setPicking(s.path);
    const duration = await readDuration(s.url);
    setPicking(null);
    if (!duration || !Number.isFinite(duration)) {
      setError("Não consegui abrir este vídeo. Envia-o outra vez.");
      return;
    }
    if (duration < SWAP_MIN_SECONDS || duration > SWAP_MAX_SECONDS + 0.05) {
      setError(`O vídeo tem de ter entre ${SWAP_MIN_SECONDS} e ${SWAP_MAX_SECONDS} segundos (este tem ${Math.round(duration)} s).`);
      return;
    }
    if (s.size && s.size > MAX_SWAP_MB * 1024 * 1024) {
      setError(`Para trocar a pessoa, o vídeo pode ter no máximo ${MAX_SWAP_MB} MB.`);
      return;
    }
    setSource({ path: s.path, previewUrl: s.url, seconds: duration });
  }

  useEffect(() => () => {
    if (pollTimer.current) clearTimeout(pollTimer.current);
  }, []);

  const seconds = source?.seconds ?? 0;
  const cost = personSwapCost(Math.floor(seconds || SWAP_MIN_SECONDS));
  const product = keepProduct ? null : productId;
  const somethingToSwap = Boolean(avatarId || product);
  const canPay = balance >= cost;
  const pct = useEstimatedProgress(busy && !resultUrl, seconds > 20 ? 360 : 240);

  async function onPickFile(file: File) {
    setError(null);
    setSource(null);
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setError("O vídeo é demasiado grande (máximo 5 GB).");
      return;
    }
    if (file.size > MAX_SWAP_MB * 1024 * 1024) {
      setError(`Para trocar a pessoa, o vídeo pode ter no máximo ${MAX_SWAP_MB} MB (o teu tem ${Math.round(file.size / 1024 / 1024)} MB). Exporta-o em 1080p e tenta outra vez.`);
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    const duration = await new Promise<number>((resolve) => {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => resolve(v.duration);
      v.onerror = () => resolve(0);
      v.src = previewUrl;
    });
    if (!duration || !Number.isFinite(duration)) {
      setError("Não consegui ler este vídeo. Tenta um ficheiro MP4 ou MOV.");
      return;
    }
    if (duration < SWAP_MIN_SECONDS || duration > SWAP_MAX_SECONDS + 0.05) {
      setError(`O vídeo tem de ter entre ${SWAP_MIN_SECONDS} e ${SWAP_MAX_SECONDS} segundos (o teu tem ${Math.round(duration)} s). Corta-o no telemóvel e tenta outra vez.`);
      return;
    }
    setUploading(true);
    setUpPct(0);
    try {
      const { data: u } = await supabase.auth.getUser();
      const { path } = await uploadMedia(
        "studio-media",
        file,
        `${u.user?.id ?? "anon"}/swap-sources`,
        "video",
        (f) => setUpPct(Math.round(f * 100)),
      );
      setSource({ path, previewUrl, seconds: duration });
      void sources.refetch();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao enviar o vídeo.");
    } finally {
      setUploading(false);
    }
  }

  async function loopPoll(assetId: string) {
    if (pollTimer.current) clearTimeout(pollTimer.current);
    try {
      const r = (await poll({ data: { assetId } })) as { status: string; url?: string; error?: string };
      if (r.status === "ready" && r.url) {
        setResultUrl(r.url);
        setBusy(false);
        refresh();
        qc.invalidateQueries({ queryKey: ["studio", "assets", "video"] });
        return;
      }
      if (r.status === "failed") {
        setError(r.error ?? "A troca falhou.");
        setBusy(false);
        refresh();
        return;
      }
    } catch {
      /* rede: tenta de novo */
    }
    pollTimer.current = setTimeout(() => loopPoll(assetId), 8000);
  }

  async function onSwap() {
    if (!source) return;
    setError(null);
    setResultUrl(null);
    setNote(null);
    setBusy(true);
    try {
      const r = await start({
        data: { videoPath: source.path, seconds: source.seconds, avatarId, productId: product, voice },
      });
      refresh();
      setNote("A trocar… costuma demorar 3 a 6 minutos. Podes sair desta página: o vídeo fica guardado nos teus criativos.");
      loopPoll(r.assetId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao iniciar.");
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <StudioWizard
        steps={[
          {
            label: "Vídeo",
            title: "Envia o teu vídeo",
            hint: `Um vídeo teu a falar ou a mostrar um produto, de ${SWAP_MIN_SECONDS} a ${SWAP_MAX_SECONDS} segundos.`,
            ready: Boolean(source) && !uploading,
            content: (
              <div className="mx-auto max-w-md space-y-4 text-center">
                <input
                  ref={fileInput}
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,video/x-m4v"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onPickFile(f);
                    e.target.value = "";
                  }}
                />
                {source ? (
                  <div className="relative mx-auto w-full max-w-[260px] overflow-hidden rounded-2xl bg-background/60 ring-1 ring-border">
                    <video src={source.previewUrl} controls playsInline className="w-full" />
                    <button
                      type="button"
                      onClick={() => setSource(null)}
                      className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-background/80 text-foreground"
                      aria-label="Trocar de vídeo"
                    >
                      <X className="h-4 w-4" />
                    </button>
                    <p className="py-2 text-xs text-muted-foreground">{Math.round(source.seconds)} segundos</p>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInput.current?.click()}
                    className="flex aspect-[9/12] w-full max-w-[260px] mx-auto flex-col items-center justify-center gap-3 rounded-2xl border-[1.5px] border-dashed border-border text-muted-foreground transition hover:border-primary/50 hover:text-primary"
                  >
                    {uploading ? <Loader2 className="h-7 w-7 animate-spin" /> : <Upload className="h-7 w-7" />}
                    <span className="px-6 text-sm font-medium">{uploading ? `A enviar o vídeo… ${upPct}%` : "Escolher vídeo"}</span>
                    {uploading ? (
                      <span className="mx-auto block h-1.5 w-40 overflow-hidden rounded-full bg-border">
                        <span className="block h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${upPct}%` }} />
                      </span>
                    ) : (
                      <span className="px-6 text-[11px]">MP4 ou MOV, até {MAX_SWAP_MB} MB</span>
                    )}
                  </button>
                )}
                {!source && !uploading && (sources.data?.length ?? 0) > 0 && (
                  <div className="mx-auto mt-6 w-full max-w-3xl">
                    <p className="mb-3 text-sm font-semibold text-foreground">Ou usa um vídeo que já enviaste</p>
                    <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {sources.data!.map((s) => (
                        <button
                          key={s.path}
                          type="button"
                          disabled={picking !== null}
                          onClick={() => void onPickSaved(s)}
                          className="relative aspect-[9/16] w-24 shrink-0 overflow-hidden rounded-xl bg-black ring-1 ring-border transition hover:ring-2 hover:ring-primary sm:w-28"
                        >
                          <Thumb src={s.url} />
                          {picking === s.path && (
                            <span className="absolute inset-0 flex items-center justify-center bg-black/50">
                              <Loader2 className="h-5 w-5 animate-spin text-white" />
                            </span>
                          )}
                          {s.created_at && (
                            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-1.5 pb-1 pt-4 text-[10px] font-medium text-white">
                              {new Date(s.created_at).toLocaleDateString("pt-PT", { day: "numeric", month: "short" })}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ),
          },
          {
            label: "Pessoa",
            title: "Quem aparece no vídeo?",
            hint: "Escolhe um avatar para ficar no teu lugar, ou mantém a pessoa do vídeo.",
            content: (
              <AvatarStep value={avatarId} onChange={setAvatarId} noneTitle="Manter a pessoa" noneLabel="Sem troca" showActions={false} />
            ),
          },
          {
            label: "Produto",
            title: "Que produto aparece na mão?",
            hint: "A IA troca o que tens na mão pelo produto que escolheres.",
            ready: somethingToSwap,
            content: (
              <div className="space-y-4">
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => setKeepProduct((v) => !v)}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition",
                      keepProduct ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface-1 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Package className="h-3.5 w-3.5" /> Manter o produto do vídeo
                  </button>
                </div>
                {!keepProduct && <ProductPicker products={products} value={productId} onChange={setProductId} />}
                {!somethingToSwap && (
                  <p className="text-center text-xs text-destructive">Escolhe um avatar ou um produto: senão não há nada para trocar.</p>
                )}
              </div>
            ),
          },
          {
            label: "Voz",
            title: "Queres mudar a voz?",
            hint: "As palavras e o ritmo ficam iguais. Só muda o som da voz.",
            content: (
              <VoicePicker value={voice} onChange={setVoice} />
            ),
          },
        ]}
        finish={
          <button
            onClick={onSwap}
            disabled={busy || !source || !somethingToSwap || !canPay}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-7 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Repeat className="h-4 w-4" />}
            {busy ? "A trocar…" : canPay ? `Trocar · ${cost} créditos` : `Precisas de ${cost} créditos`}
          </button>
        }
      />

      {error && <p className="mx-auto max-w-xl rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">{error}</p>}
      {note && !error && busy && <p className="text-center text-xs text-muted-foreground">{note}</p>}

      {(busy || resultUrl) && (
        <div className="mx-auto grid w-full max-w-2xl grid-cols-2 gap-4 rounded-[28px] bg-surface-1 p-4 ring-1 ring-border">
          <div>
            <p className="mb-2 text-center text-xs font-semibold text-muted-foreground">Antes</p>
            {source && <video src={source.previewUrl} controls playsInline className="w-full rounded-2xl" />}
          </div>
          <div>
            <p className="mb-2 text-center text-xs font-semibold text-foreground">Depois</p>
            {resultUrl ? (
              <>
                <video src={resultUrl} controls playsInline className="w-full rounded-2xl" />
                <a
                  href={directDownloadUrl(resultUrl, `mm-troca-${Date.now()}.mp4`)}
                  download
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                >
                  <Download className="h-3.5 w-3.5" /> Descarregar vídeo (MP4)
                </a>
              </>
            ) : (
              <div className="relative aspect-[9/16] overflow-hidden rounded-2xl">
                <ProgressTile pct={pct} className="absolute inset-0 rounded-2xl" />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function VoicePicker({ value, onChange }: { value: SwapVoice; onChange: (v: SwapVoice) => void }) {
  const fetchPreview = useServerFn(getVoicePreview);
  const audio = useRef<HTMLAudioElement | null>(null);
  const cache = useRef<Record<string, string>>({});
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => () => audio.current?.pause(), []);

  async function toggle(id: string) {
    setErr(null);
    if (playing === id) {
      audio.current?.pause();
      setPlaying(null);
      return;
    }
    audio.current?.pause();
    setPlaying(null);
    let url = cache.current[id];
    if (!url) {
      setLoading(id);
      try {
        url = (await fetchPreview({ data: { id } })).url;
        cache.current[id] = url;
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Não consegui tocar esta voz.");
        setLoading(null);
        return;
      }
      setLoading(null);
    }
    const a = new Audio(url);
    audio.current = a;
    a.onended = () => setPlaying(null);
    a.play().then(() => setPlaying(id)).catch(() => setErr("Não consegui tocar esta voz."));
  }

  const keep = SWAP_VOICES.find((v) => v.id === "keep")!;
  const groups: { title: string; items: typeof SWAP_VOICES }[] = [
    { title: "Vozes de mulher", items: SWAP_VOICES.filter((v) => v.gender === "f") },
    { title: "Vozes de homem", items: SWAP_VOICES.filter((v) => v.gender === "m") },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <button
        type="button"
        onClick={() => onChange("keep")}
        className={cn(
          "mx-auto flex w-full max-w-md items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left ring-1 transition",
          value === "keep" ? "bg-primary/10 ring-2 ring-primary" : "bg-surface-1 ring-border hover:ring-primary/50",
        )}
      >
        <span>
          <span className="block text-sm font-semibold text-foreground">{keep.label}</span>
          <span className="block text-xs text-muted-foreground">{keep.desc}</span>
        </span>
        {value === "keep" && <Check className="h-4 w-4 text-primary" />}
      </button>

      {groups.map((g) => (
        <div key={g.title}>
          <p className="mb-3 text-center text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{g.title}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {g.items.map((v) => {
              const active = value === v.id;
              return (
                <div
                  key={v.id}
                  className={cn(
                    "flex items-center gap-3 rounded-2xl p-2 pr-3 ring-1 transition",
                    active ? "bg-primary/10 ring-2 ring-primary" : "bg-surface-1 ring-border hover:ring-primary/50",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => void toggle(v.id)}
                    aria-label={playing === v.id ? `Parar ${v.label}` : `Ouvir ${v.label}`}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition hover:brightness-110"
                  >
                    {loading === v.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : playing === v.id ? (
                      <Pause className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="ml-0.5 h-4 w-4 fill-current" />
                    )}
                  </button>
                  <button type="button" onClick={() => onChange(v.id)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-sm font-semibold text-foreground">{v.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">{v.desc}</span>
                  </button>
                  {active && <Check className="h-4 w-4 shrink-0 text-primary" />}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <p className="text-center text-xs text-muted-foreground">Carrega no ▶ para ouvir a voz em português. A primeira vez demora uns segundos.</p>
      {err && <p className="text-center text-xs text-destructive">{err}</p>}
    </div>
  );
}
