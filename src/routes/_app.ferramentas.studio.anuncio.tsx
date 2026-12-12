import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Coins, Download, ImagePlus, Link2, Loader2, Music2, Pause, PencilLine, Play, RefreshCw, VolumeX, Sparkles, Store, Upload, X } from "lucide-react";
import { useStudio } from "@/lib/studio-context";
import { adFeatures, startAdCreative, pollAdCreative, readAdLink, remixAdCreative, listAdCreatives, type AdHistoryItem } from "@/lib/studio-ad.functions";
import { supabase } from "@/integrations/supabase/client";
import { uploadMedia } from "@/lib/media-upload";
import { directDownloadUrl } from "@/lib/download-url";
import { cn } from "@/lib/utils";
import { adCreativeCost } from "@/lib/studio-config";
import { listAdMusic, buildAdMusicLibrary, type AdMusicItem } from "@/lib/ad-music.functions";
import { StudioWizard } from "@/components/mm/studio/studio-wizard";
import { ProgressTile, useEstimatedProgress } from "@/components/mm/studio/studio-progress";
import { AvatarStep } from "@/components/mm/studio/avatar-picker";
import { AD_PRODUCT_KINDS, type AdProductKind } from "@/lib/ad-product-kind";
import { AdPreview, AD_EXAMPLE_PHOTOS, type AdStyleId } from "@/components/mm/studio/ad-preview";

// "Anúncio que vende": aberto a todos os alunos desde 12/12/2026, pago em créditos (devolvidos se falhar).
export const Route = createFileRoute("/_app/ferramentas/studio/anuncio")({
  component: AdPage,
});

const STYLES: { id: AdStyleId; label: string; hint: string; badge?: string }[] = [
  { id: "dynamic", label: "Só dinâmico", hint: "Troca de cor no mesmo gesto, sem texto por cima. Fecho com a marca.", badge: "Sem texto" },
  { id: "dynamic_fast", label: "Dinâmico rápido", hint: "Cortes ainda mais rápidos, ao ritmo de música. Sem texto.", badge: "Sem texto" },
  { id: "price_panel", label: "Painel de preço", hint: "Logo, foto, nome e preço riscado à esquerda. O mais usado." },
  { id: "banner_badge", label: "Faixa + selo", hint: "Promoção em cima e selo redondo com o preço." },
];
const hasText = (s: AdStyleId) => s === "price_panel" || s === "banner_badge";

type AdState = { status: string; done: number; total: number; verticalUrl: string | null; feedUrl: string | null; error: string | null; canRemix?: boolean };
type Color = { name: string; image: string };

/** Reduz a imagem (JPEG para fotos, PNG para logos, para manter o fundo transparente). */
async function shrink(file: File, max: number, png = false): Promise<File> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const type = png ? "image/png" : "image/jpeg";
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Imagem inválida"))), type, 0.9));
  return new File([blob], file.name.replace(/\.\w+$/, "") + (png ? ".png" : ".jpg"), { type });
}

function AdPage() {
  return <AdTool />;
}

function Field(props: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1.5 text-xs font-semibold text-muted-foreground", props.className)}>
      {props.label}
      <input
        value={props.value}
        placeholder={props.placeholder}
        onChange={(e) => props.onChange(e.target.value)}
        className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm font-normal text-foreground ring-1 ring-border outline-none transition focus:ring-primary/60"
      />
    </label>
  );
}

function PlaceRow(props: { label: string; value: string; options: { id: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <div className="mt-4">
      <div className="mb-2 text-xs font-semibold text-muted-foreground">{props.label}</div>
      <div className="flex flex-wrap gap-2">
        {props.options.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => props.onChange(o.id)}
            className={cn(
              "rounded-full px-3.5 py-2 text-xs font-semibold ring-1 transition",
              props.value === o.id ? "bg-primary text-primary-foreground ring-primary" : "bg-surface-2 ring-border hover:ring-primary/60",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function AdTool() {
  const { brand, balance, refresh } = useStudio();
  const start = useServerFn(startAdCreative);
  const poll = useServerFn(pollAdCreative);
  const readLink = useServerFn(readAdLink);
  const getFeatures = useServerFn(adFeatures);
  const [kindsOn, setKindsOn] = useState(false);
  useEffect(() => {
    getFeatures()
      .then((r) => setKindsOn(r.kinds))
      .catch(() => undefined);
  }, [getFeatures]);
  const remix = useServerFn(remixAdCreative);
  const listAds = useServerFn(listAdCreatives);
  const listMusic = useServerFn(listAdMusic);
  const buildMusic = useServerFn(buildAdMusicLibrary);
  const [music, setMusic] = useState<{ tracks: AdMusicItem[]; canBuild: boolean; missing: number } | null>(null);
  const [musicId, setMusicId] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [buildingMusic, setBuildingMusic] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [mode, setMode] = useState<"link" | "photos">("link");
  const [url, setUrl] = useState("");
  const [reading, setReading] = useState(false);
  const [found, setFound] = useState<{ name: string; source: string; colors: Color[] } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [modelShots, setModelShots] = useState(true);
  const [photos, setPhotos] = useState<{ file: File; preview: string }[]>([]);
  const [style, setStyle] = useState<AdStyleId>("dynamic");
  const [avatarId, setAvatarId] = useState<string | null>(null);
  /** Tipo de produto: vem do link (o aluno corrige); null nas fotos = detetar pela foto no servidor. */
  const [kind, setKind] = useState<AdProductKind | null>(null);
  const showsPerson = mode === "link" && modelShots && (!kindsOn || kind === "clothing" || kind === "bag" || kind === null);
  const [logo, setLogo] = useState<{ preview: string; url?: string; path?: string } | null>(() => {
    const u = (brand as { logo_url?: string } | null)?.logo_url;
    return u ? { preview: u, url: u } : null;
  });
  const [logoBusy, setLogoBusy] = useState(false);
  const [f, setF] = useState({
    brandName: String((brand as { brand_name?: string } | null)?.brand_name ?? ""),
    productName: "",
    oldPrice: "",
    newPrice: "",
    priceTag: "Black Friday",
    offerTitle: "Black Friday",
    offerLine: "Até 50% de desconto",
    offerSmall: "Stock limitado",
    cta: "Comprar agora",
  });
  /** Editor: posições escolhidas à mão (vazio = automático). */
  const [layout, setLayout] = useState<{ bandPos?: "top" | "bottom"; badgeCorner?: "tl" | "tr" | "bl" | "br"; panelSide?: "left" | "right" }>({});
  const [editStyle, setEditStyle] = useState<AdStyleId>("dynamic");
  const [busy, setBusy] = useState(false);
  const [assetId, setAssetId] = useState<string | null>(null);
  const [state, setState] = useState<AdState | null>(null);
  const [remixing, setRemixing] = useState<AdStyleId | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [history, setHistory] = useState<AdHistoryItem[]>([]);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const loadHistory = useCallback(() => {
    listAds()
      .then(setHistory)
      .catch(() => undefined);
  }, [listAds]);
  useEffect(loadHistory, [loadHistory]);

  const loadMusic = useCallback(() => {
    listMusic()
      .then((m) => {
        setMusic(m);
        setMusicId((cur) => cur ?? m.tracks[0]?.id ?? null);
      })
      .catch(() => setMusic({ tracks: [], canBuild: false, missing: 0 }));
  }, [listMusic]);
  useEffect(loadMusic, [loadMusic]);
  useEffect(() => () => audioRef.current?.pause(), []);

  const togglePlay = (t: AdMusicItem) => {
    if (playing === t.id) {
      audioRef.current?.pause();
      setPlaying(null);
      return;
    }
    audioRef.current?.pause();
    const a = new Audio(t.url);
    a.loop = true;
    a.currentTime = t.firstBeat;
    void a.play().catch(() => undefined);
    audioRef.current = a;
    setPlaying(t.id);
    setMusicId(t.id);
  };

  const createMusic = async () => {
    setBuildingMusic(true);
    setErr(null);
    try {
      const r = await buildMusic({ data: {} });
      if (r.errors.length) setErr(`Algumas faixas falharam: ${r.errors.join("; ")}`);
      loadMusic();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBuildingMusic(false);
    }
  };

  useEffect(() => {
    if (!assetId || state?.status !== "pending") return;
    let stop = false;
    const tick = async () => {
      try {
        const s = await poll({ data: { assetId } });
        if (stop) return;
        setState(s);
        if (s.status === "pending") setTimeout(tick, 8000);
        else {
          loadHistory();
          refresh();
        }
      } catch (e) {
        if (!stop) setTimeout(tick, 12000);
        console.warn(e);
      }
    };
    const first = setTimeout(tick, 4000);
    return () => {
      stop = true;
      clearTimeout(first);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId, state?.status === "pending", poll, loadHistory]);

  const chosenColors = useMemo(() => (found?.colors ?? []).filter((c) => picked.includes(c.image)), [found, picked]);
  const previewPhotos = mode === "link" ? chosenColors.map((c) => c.image) : photos.map((p) => p.preview);
  const shownPhotos = previewPhotos.length >= 2 ? previewPhotos : AD_EXAMPLE_PHOTOS;
  const colorCount = mode === "link" ? chosenColors.length : photos.length;
  const cost = adCreativeCost(colorCount || 3);
  const short = balance < cost;
  const pending = state?.status === "pending" || busy;
  const pct = useEstimatedProgress(Boolean(assetId) && pending, mode === "link" && modelShots ? 330 : 240);

  const chosenTrack = music?.tracks.find((t) => t.id === musicId) ?? null;
  const beatMs = chosenTrack ? chosenTrack.beat * 1000 : undefined;
  const previewText = {
    brandName: f.brandName,
    logo: logo?.preview ?? null,
    productName: f.productName,
    oldPrice: f.oldPrice,
    newPrice: f.newPrice,
    priceTag: f.priceTag,
    offerTitle: f.offerTitle,
    offerLine: f.offerLine,
    offerSmall: f.offerSmall,
    cta: f.cta,
  };

  const fetchLink = async () => {
    setErr(null);
    if (!url.trim()) return setErr("Cola o link da página do produto.");
    setReading(true);
    try {
      const r = await readLink({ data: { url: url.trim() } });
      const colors = r.colors.length >= 2 ? r.colors : r.images.map((image, i) => ({ name: `Foto ${i + 1}`, image }));
      if (colors.length < 2) throw new Error("Não encontrei fotos suficientes neste link. Usa \"As minhas fotos\".");
      setFound({ name: r.name, source: r.source, colors });
      setKind(r.kind);
      setPicked(colors.slice(0, 3).map((c) => c.image));
      setF((p) => ({
        ...p,
        productName: r.name.slice(0, 60),
        newPrice: r.price ?? p.newPrice,
        oldPrice: r.oldPrice ?? p.oldPrice,
        brandName: (r.storeName || r.brand || p.brandName || "").slice(0, 40),
      }));
      if (r.logo) setLogo({ preview: r.logo, url: r.logo });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setReading(false);
    }
  };

  const togglePick = (image: string) =>
    setPicked((p) => (p.includes(image) ? p.filter((x) => x !== image) : p.length >= 4 ? p : [...p, image]));

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const next = [...photos];
    for (const file of Array.from(list)) {
      if (next.length >= 4) break;
      if (file.type.startsWith("image/")) next.push({ file, preview: URL.createObjectURL(file) });
    }
    setPhotos(next);
  };

  const uploadLogo = async (file: File | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    setLogoBusy(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const small = await shrink(file, 800, true);
      const { path } = await uploadMedia("studio-media", small, `${u.user?.id ?? "anon"}/ad-logos`, "media");
      setLogo({ preview: URL.createObjectURL(small), path });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLogoBusy(false);
    }
  };

  const options = (s: AdStyleId = style) => {
    const clean = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || undefined])) as Record<string, string | undefined>;
    return {
      ...clean,
      style: s,
      brandName: f.brandName.trim(),
      logoPath: logo?.path,
      logoUrl: logo?.path ? undefined : logo?.url,
      avatarId: showsPerson && avatarId ? avatarId : undefined,
      musicId: musicId ?? undefined,
      ...(s === "banner_badge" ? { bandPos: layout.bandPos, badgeCorner: layout.badgeCorner } : {}),
      ...(s === "price_panel" ? { panelSide: layout.panelSide } : {}),
    };
  };

  const submit = async () => {
    setErr(null);
    if (!f.brandName.trim()) return setErr("Escreve o nome da loja.");
    setEditStyle(style);
    setBusy(true);
    try {
      let res: { assetId: string };
      if (mode === "link") {
        if (chosenColors.length < 2) throw new Error("Escolhe pelo menos 2 cores.");
        setAssetId("starting");
        res = await start({ data: { linkColors: chosenColors.map((c) => ({ name: c.name.slice(0, 40), image: c.image })), modelShots, kind: kind ?? undefined, options: options() } });
      } else {
        if (photos.length < 2) throw new Error("Junta pelo menos 2 fotos (uma por cor).");
        setAssetId("starting");
        const { data: u } = await supabase.auth.getUser();
        const paths: string[] = [];
        for (const p of photos) {
          const small = await shrink(p.file, 1080);
          paths.push((await uploadMedia("studio-media", small, `${u.user?.id ?? "anon"}/ad-photos`, "media")).path);
        }
        res = await start({ data: { photoPaths: paths, kind: kind ?? undefined, options: options() } });
      }
      setState({ status: "pending", done: 0, total: colorCount + 1, verticalUrl: null, feedUrl: null, error: null });
      setAssetId(res.assetId);
      refresh();
    } catch (e) {
      setAssetId(null);
      refresh();
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const doRemix = async (s: AdStyleId, fromId = assetId) => {
    if (!fromId) return;
    setErr(null);
    setRemixing(s);
    try {
      const r = await remix({ data: { assetId: fromId, options: options(s) } });
      setStyle(s);
      setEditStyle(s);
      setAssetId(r.assetId);
      setState(r);
      loadHistory();
      if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setRemixing(null);
    }
  };

  const productStep = (
    <div className="mx-auto max-w-3xl">
      <div className="mx-auto mb-5 flex w-fit gap-1 rounded-full bg-surface-1 p-1 ring-1 ring-border">
        {(
          [
            { id: "link", label: "Link do produto", icon: Link2 },
            { id: "photos", label: "As minhas fotos", icon: Upload },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            className={cn(
              "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition",
              mode === m.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <m.icon className="h-4 w-4" /> {m.label}
          </button>
        ))}
      </div>

      {mode === "link" ? (
        <div className="flex flex-col gap-5">
          <div className="flex gap-2 rounded-[22px] bg-surface-1 p-2 ring-1 ring-border focus-within:ring-primary/60">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void fetchLink()}
              placeholder="Cola aqui o link da página do produto"
              className="min-w-0 flex-1 bg-transparent px-3 text-[15px] outline-none"
            />
            <button
              type="button"
              onClick={fetchLink}
              disabled={reading}
              className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
            >
              {reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Importar
            </button>
          </div>
          {!found && !reading && (
            <p className="text-center text-xs text-muted-foreground">
              Vamos buscar o nome, o preço, o preço riscado, as cores, o nome da loja e o logo. Funciona com lojas Shopify e a maioria das lojas de roupa.
            </p>
          )}
          {found && (
            <div className="rounded-[22px] bg-surface-1 p-4 ring-1 ring-border">
              <div className="flex items-center gap-3">
                {logo?.preview ? (
                  <img src={logo.preview} alt="" referrerPolicy="no-referrer" className="h-10 w-16 rounded-lg bg-white object-contain p-1" />
                ) : (
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-2">
                    <Store className="h-4 w-4 text-muted-foreground" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{found.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {f.brandName || found.source}
                    {f.newPrice ? ` · ${f.newPrice}` : ""}
                    {f.oldPrice ? ` (antes ${f.oldPrice})` : ""}
                  </div>
                </div>
                <span className="rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary">{picked.length} de 4 cores</span>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-5">
                {found.colors.map((c) => {
                  const on = picked.includes(c.image);
                  return (
                    <button
                      key={c.image}
                      type="button"
                      onClick={() => togglePick(c.image)}
                      className={cn("group relative overflow-hidden rounded-2xl text-left ring-2 transition", on ? "ring-primary" : "ring-transparent opacity-60 hover:opacity-100")}
                    >
                      <img src={c.image} alt={c.name} referrerPolicy="no-referrer" className="aspect-[3/4] w-full bg-white object-cover" />
                      <div className="truncate bg-surface-2 px-2.5 py-1.5 text-xs font-semibold">{c.name}</div>
                      {on && (
                        <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow">
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-2 p-3 ring-1 ring-border">
                <input type="checkbox" checked={modelShots} onChange={(e) => setModelShots(e.target.checked)} className="mt-1 accent-[oklch(0.82_0.13_82)]" />
                <span className="text-xs leading-relaxed text-muted-foreground">
                  <span className="block text-sm font-semibold text-foreground">Mesma pessoa em todas as cores (recomendado)</span>
                  As fotos das lojas mudam de pose entre cores. Criamos primeiro uma foto de cada cor com a mesma pessoa e o mesmo cenário, para o corte entre cores ficar perfeito.
                </span>
              </label>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-[22px] bg-surface-1 p-4 ring-1 ring-border">
          <p className="mb-3 text-xs text-muted-foreground">Uma foto por cor, com a mesma pessoa, a mesma pose e o mesmo cenário.</p>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {photos.map((p, i) => (
              <div key={p.preview} className="relative overflow-hidden rounded-2xl ring-1 ring-border">
                <img src={p.preview} alt="" className="aspect-[3/4] w-full object-cover" />
                <button
                  type="button"
                  onClick={() => setPhotos(photos.filter((_, j) => j !== i))}
                  className="absolute right-2 top-2 rounded-full bg-black/60 p-1 text-white"
                  aria-label="Tirar foto"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {photos.length < 4 && (
              <label className="flex aspect-[3/4] cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl bg-surface-2 text-xs font-semibold text-muted-foreground ring-1 ring-dashed ring-border transition hover:ring-primary/60">
                <ImagePlus className="h-6 w-6" />
                Juntar foto
                <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />
              </label>
            )}
          </div>
        </div>
      )}
      {kindsOn && (found || mode === "photos") && (
        <div className="mt-4 rounded-[22px] bg-surface-1 p-4 ring-1 ring-border">
          <div className="mb-1 text-sm font-semibold">Que tipo de produto é?</div>
          <p className="mb-3 text-xs text-muted-foreground">
            {mode === "link" && found ? "Detetámos pelo link; corrige se estiver errado. " : "Escolhe ou deixa detetar pela foto. "}
            Cada tipo tem planos próprios: o calçado é filmado à altura dos pés, as calças da cintura para baixo.
          </p>
          <div className="flex flex-wrap gap-2">
            {mode === "photos" && (
              <button
                type="button"
                onClick={() => setKind(null)}
                className={cn("rounded-full px-3.5 py-2 text-xs font-semibold ring-1 transition", kind === null ? "bg-primary text-primary-foreground ring-primary" : "bg-surface-2 ring-border hover:ring-primary/60")}
              >
                Detetar pela foto
              </button>
            )}
            {AD_PRODUCT_KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                title={k.hint}
                onClick={() => setKind(k.id)}
                className={cn("rounded-full px-3.5 py-2 text-xs font-semibold ring-1 transition", kind === k.id ? "bg-primary text-primary-foreground ring-primary" : "bg-surface-2 ring-border hover:ring-primary/60")}
              >
                {k.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const personStep = (
    <div>
      <AvatarStep
        value={avatarId}
        onChange={setAvatarId}
        showActions={false}
        noneTitle="Sem rosto"
        noneLabel="Do pescoço para baixo"
      />
      <p className="mx-auto mt-5 max-w-xl text-center text-xs text-muted-foreground">
        "Sem rosto" é como nos anúncios validados e fica mais real. Com um avatar, a mesma pessoa aparece em todas as cores, com o rosto pequeno no plano.
      </p>
    </div>
  );

  const musicPicker = (
    <div className="mt-8 rounded-[22px] bg-surface-1 p-4 ring-1 ring-border">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Music2 className="h-4 w-4 text-primary" /> Música
        </h3>
        <span className="text-[11px] text-muted-foreground">Os cortes entre cores seguem as batidas da música. Faixas nossas, livres para anúncios.</span>
      </div>
      {!music ? (
        <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> A carregar músicas…
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
          <button
            type="button"
            onClick={() => {
              audioRef.current?.pause();
              setPlaying(null);
              setMusicId(null);
            }}
            className={cn(
              "flex items-center gap-2 rounded-xl px-3 py-2.5 text-left ring-1 transition",
              musicId === null ? "bg-primary/15 ring-primary" : "bg-surface-2 ring-border hover:ring-primary/40",
            )}
          >
            <VolumeX className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">Sem música</span>
              <span className="block truncate text-[11px] text-muted-foreground">Som ambiente</span>
            </span>
          </button>
          {music.tracks.map((t) => (
            <div
              key={t.id}
              className={cn(
                "flex items-center gap-2 rounded-xl px-2 py-2 ring-1 transition",
                musicId === t.id ? "bg-primary/15 ring-primary" : "bg-surface-2 ring-border hover:ring-primary/40",
              )}
            >
              <button
                type="button"
                onClick={() => togglePlay(t)}
                aria-label={playing === t.id ? "Pausar" : "Ouvir"}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
              >
                {playing === t.id ? <Pause className="h-3.5 w-3.5" /> : <Play className="ml-0.5 h-3.5 w-3.5" />}
              </button>
              <button type="button" onClick={() => setMusicId(t.id)} className="min-w-0 flex-1 text-left">
                <span className="block truncate text-sm font-semibold">{t.title}</span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {t.mood} · {Math.round(t.bpm)} BPM
                </span>
              </button>
            </div>
          ))}
        </div>
      )}
      {music && music.canBuild && music.missing > 0 && (
        <button
          type="button"
          onClick={createMusic}
          disabled={buildingMusic}
          className="mt-3 inline-flex items-center gap-2 rounded-full bg-surface-2 px-4 py-2 text-xs font-semibold ring-1 ring-border disabled:opacity-60"
        >
          {buildingMusic ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Music2 className="h-3.5 w-3.5" />}
          {buildingMusic ? "A criar as músicas (1 a 3 minutos)…" : `Criar ${music.missing} músicas (só tu vês este botão · ~${(music.missing * 0.2).toFixed(1).replace(".", ",")} $)`}
        </button>
      )}
      {music && !music.canBuild && music.tracks.length === 0 && <p className="mt-2 text-[11px] text-muted-foreground">Músicas a chegar em breve.</p>}
    </div>
  );

  const editStep = (
    <div>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
      {STYLES.map((s) => (
        <button
          key={s.id}
          type="button"
          onClick={() => setStyle(s.id)}
          className={cn(
            "group relative flex flex-col rounded-[20px] bg-surface-1 p-2 text-left ring-1 transition",
            style === s.id ? "ring-2 ring-primary" : "ring-border hover:ring-primary/40",
          )}
        >
          <AdPreview photos={shownPhotos} style={s.id} text={previewText} beatMs={beatMs} className="rounded-[14px]" />
          {style === s.id && (
            <span className="absolute right-4 top-4 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow">
              <Check className="h-3.5 w-3.5" />
            </span>
          )}
          {s.badge && (
            <span className="absolute left-4 top-4 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">{s.badge}</span>
          )}
          <span className="mt-3 px-1.5 text-[15px] font-semibold">{s.label}</span>
          <span className="mt-0.5 px-1.5 pb-1.5 text-xs leading-snug text-muted-foreground">{s.hint}</span>
        </button>
      ))}
    </div>
    {musicPicker}
    </div>
  );

  const offerStep = (
    <div className="grid gap-6 md:grid-cols-[1fr_260px]">
      <div className="flex flex-col gap-4">
        <div className="rounded-[22px] bg-surface-1 p-4 ring-1 ring-border">
          <h3 className="mb-3 text-sm font-semibold">A tua loja</h3>
          <div className="flex items-center gap-4">
            <label className="relative flex h-20 w-28 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-2xl bg-white ring-1 ring-border">
              {logoBusy ? (
                <Loader2 className="h-5 w-5 animate-spin text-neutral-500" />
              ) : logo?.preview ? (
                <img src={logo.preview} alt="Logo" referrerPolicy="no-referrer" className="h-full w-full object-contain p-2" />
              ) : (
                <span className="flex flex-col items-center gap-1 text-[11px] font-semibold text-neutral-500">
                  <ImagePlus className="h-5 w-5" /> Logo
                </span>
              )}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => uploadLogo(e.target.files?.[0])} />
            </label>
            <div className="flex flex-1 flex-col gap-2">
              <Field label="Nome da loja" value={f.brandName} onChange={set("brandName")} placeholder="Ex.: MM Club" />
              <div className="flex gap-3 text-xs">
                <label className="cursor-pointer font-semibold text-primary">
                  {logo ? "Trocar logo" : "Enviar logo"}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => uploadLogo(e.target.files?.[0])} />
                </label>
                {logo && (
                  <button type="button" onClick={() => setLogo(null)} className="font-semibold text-muted-foreground">
                    Tirar logo
                  </button>
                )}
              </div>
            </div>
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground">Sem logo, escrevemos o nome da loja. Um PNG com fundo transparente fica melhor.</p>
        </div>

        {hasText(style) && (
          <div className="grid gap-3 rounded-[22px] bg-surface-1 p-4 ring-1 ring-border sm:grid-cols-2">
            <h3 className="text-sm font-semibold sm:col-span-2">Produto e preço</h3>
            <Field label="Nome do produto" value={f.productName} onChange={set("productName")} className="sm:col-span-2" />
            <Field label="Preço antigo (riscado)" value={f.oldPrice} onChange={set("oldPrice")} placeholder="Ex.: 69 €" />
            <Field label="Preço novo" value={f.newPrice} onChange={set("newPrice")} placeholder="Ex.: 39 €" />
            {style === "price_panel" ? (
              <Field label="Etiqueta do preço" value={f.priceTag} onChange={set("priceTag")} className="sm:col-span-2" />
            ) : (
              <>
                <Field label="Faixa (linha 1)" value={f.offerTitle} onChange={set("offerTitle")} />
                <Field label="Faixa (linha 2)" value={f.offerLine} onChange={set("offerLine")} />
              </>
            )}
          </div>
        )}

        <div className="grid gap-3 rounded-[22px] bg-surface-1 p-4 ring-1 ring-border sm:grid-cols-2">
          <h3 className="text-sm font-semibold sm:col-span-2">Fecho do anúncio</h3>
          {style === "price_panel" && <Field label="Oferta" value={f.offerTitle} onChange={set("offerTitle")} />}
          <Field label="Linha da oferta" value={f.offerLine} onChange={set("offerLine")} />
          <Field label="Linha pequena" value={f.offerSmall} onChange={set("offerSmall")} />
          <Field label="Botão" value={f.cta} onChange={set("cta")} />
        </div>
      </div>
      <div className="md:sticky md:top-24 md:self-start">
        <p className="mb-2 text-center text-xs font-semibold text-muted-foreground">Pré-visualização</p>
        <AdPreview photos={shownPhotos} style={style} text={previewText} beatMs={beatMs} className="mx-auto max-w-[260px] rounded-[22px] ring-1 ring-border" />
        <p className="mt-2 text-center text-[11px] text-muted-foreground">O vídeo final tem a pessoa em movimento e sai em 9:16 e 4:5.</p>
      </div>
    </div>
  );

  const finish = short ? (
    <Link
      to="/ferramentas"
      className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-7 py-3 text-sm font-semibold text-primary-foreground"
    >
      <Coins className="h-4 w-4" /> Faltam {(cost - balance).toLocaleString("pt-PT")} créditos · Carregar
    </Link>
  ) : (
    <button
      type="button"
      disabled={busy || colorCount < 2}
      onClick={submit}
      className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-7 py-3 text-sm font-semibold text-primary-foreground shadow-[0_12px_40px_-14px_oklch(0.82_0.13_82/0.7)] transition hover:brightness-110 disabled:opacity-50"
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
      Gerar anúncio · {cost.toLocaleString("pt-PT")} créditos
    </button>
  );

  const working = Boolean(assetId) && (pending || state?.status === "pending");

  return (
    <div className="flex flex-col gap-10 pb-16">
      <header className="mx-auto max-w-3xl text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-primary">
          <Sparkles className="h-3 w-3" /> MM Studio · Anúncio que vende
        </span>
        <h1 className="mt-3 font-display text-[34px] leading-[1.05] tracking-tight md:text-[52px]">Anúncios que vendem</h1>
        <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground md:text-[15px]">
          A mesma pessoa, o mesmo gesto, a cor muda a cada corte. Feito como os anúncios validados, em 9:16 e 4:5.
        </p>
      </header>

      {!assetId && (
        <>
          <StudioWizard
            steps={[
              { label: "Produto", title: "Qual é o produto?", hint: "Cola o link da loja ou junta uma foto por cor.", content: productStep, ready: colorCount >= 2 },
              ...(showsPerson
                ? [{ label: "Pessoa", title: kind === "bag" ? "Quem mostra a mala?" : "Quem veste a roupa?", hint: "Escolhe um dos teus avatares ou fica sem rosto.", content: personStep }]
                : []),
              { label: "Edição", title: "Escolhe a edição e a música", hint: "Exemplos com as tuas cores. Todos cortam entre as cores no mesmo gesto, ao ritmo da música.", content: editStep },
              { label: "Loja e oferta", title: "Loja e oferta", hint: hasText(style) ? "O que aparece por cima do vídeo e no fecho." : "Este estilo não leva texto por cima: só o fecho com a tua marca.", content: offerStep },
            ]}
            finish={finish}
          />
          {err && <p className="text-center text-sm text-destructive">{err}</p>}
        </>
      )}

      {assetId && (
        <section className="mx-auto w-full max-w-4xl">
          {working && (
            <div className="mx-auto max-w-sm">
              <div className="relative aspect-[9/16] overflow-hidden rounded-[24px] ring-1 ring-border">
                <AdPreview photos={shownPhotos} style={style} text={previewText} className="opacity-40 blur-[2px]" />
                <ProgressTile pct={pct} className="absolute inset-0 rounded-[24px]" />
              </div>
              <p className="mt-4 text-center text-sm text-muted-foreground">
                {state && state.done > 0
                  ? `A filmar as cores: ${state.done} de ${state.total} planos prontos.`
                  : mode === "link" && modelShots
                    ? "A criar a foto de cada cor com a mesma pessoa, depois filmamos."
                    : "A filmar as cores."}{" "}
                Demora 3 a 6 minutos; podes deixar esta página aberta.
              </p>
            </div>
          )}
          {!working && state?.status === "failed" && (
            <div className="mx-auto max-w-md rounded-[22px] bg-surface-1 p-5 text-center ring-1 ring-border">
              <p className="text-sm text-destructive">{state.error}</p>
            </div>
          )}
          {!working && state?.status === "ready" && (
            <div className="flex flex-col gap-8">
              <div className="grid gap-6 sm:grid-cols-2">
                {[
                  { label: "Stories e Reels · 9:16", url: state.verticalUrl, file: "anuncio-9x16.mp4" },
                  { label: "Feed · 4:5", url: state.feedUrl, file: "anuncio-4x5.mp4" },
                ].map((v) =>
                  v.url ? (
                    <div key={v.label} className="flex flex-col gap-3">
                      <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{v.label}</div>
                      <video src={v.url} controls playsInline autoPlay muted loop className="w-full rounded-[20px] bg-black ring-1 ring-border" />
                      <a
                        href={directDownloadUrl(v.url, v.file)}
                        className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
                      >
                        <Download className="h-4 w-4" /> Descarregar
                      </a>
                    </div>
                  ) : null,
                )}
              </div>
              {state.canRemix && (
                <div className="rounded-[22px] bg-surface-1 p-4 ring-1 ring-border sm:p-5">
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <PencilLine className="h-4 w-4 text-primary" /> Editar o anúncio (grátis, com as mesmas filmagens)
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">Muda a edição, o texto, os preços e onde ficam a faixa, o selo ou o painel. Depois carrega em "Atualizar vídeo".</p>
                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {STYLES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setEditStyle(s.id)}
                        className={cn(
                          "rounded-xl px-3 py-2.5 text-sm font-semibold ring-1 transition",
                          editStyle === s.id ? "bg-primary/15 ring-primary" : "bg-surface-2 ring-border hover:ring-primary/50",
                        )}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {editStyle === "price_panel" && (
                      <>
                        <Field label="Nome do produto" value={f.productName} onChange={set("productName")} />
                        <Field label="Etiqueta" value={f.priceTag} onChange={set("priceTag")} placeholder="Black Friday" />
                        <Field label="Preço antigo (riscado)" value={f.oldPrice} onChange={set("oldPrice")} placeholder="129,00 €" />
                        <Field label="Preço novo" value={f.newPrice} onChange={set("newPrice")} placeholder="89,00 €" />
                      </>
                    )}
                    {editStyle === "banner_badge" && (
                      <>
                        <Field label="Faixa · linha 1" value={f.offerTitle} onChange={set("offerTitle")} placeholder="Black Friday" />
                        <Field label="Faixa · linha 2" value={f.offerLine} onChange={set("offerLine")} placeholder="Até 50% de desconto" />
                        <Field label="Selo · por cima do preço" value={f.priceTag} onChange={set("priceTag")} placeholder="Pack 2" />
                        <Field label="Selo · preço antigo" value={f.oldPrice} onChange={set("oldPrice")} placeholder="129,00 €" />
                        <Field label="Selo · preço novo" value={f.newPrice} onChange={set("newPrice")} placeholder="89,00 €" />
                      </>
                    )}
                    <Field label="Fecho · título" value={f.offerTitle} onChange={set("offerTitle")} placeholder="Black Friday" className={editStyle === "banner_badge" ? "hidden" : ""} />
                    <Field label="Fecho · oferta" value={f.offerLine} onChange={set("offerLine")} placeholder="Até 50% de desconto" className={editStyle === "banner_badge" ? "hidden" : ""} />
                    <Field label="Fecho · letra pequena" value={f.offerSmall} onChange={set("offerSmall")} placeholder="Stock limitado" />
                    <Field label="Fecho · botão" value={f.cta} onChange={set("cta")} placeholder="Comprar agora" />
                  </div>
                  {editStyle === "price_panel" && (
                    <PlaceRow
                      label="Painel"
                      value={layout.panelSide ?? "left"}
                      options={[
                        { id: "left", label: "À esquerda" },
                        { id: "right", label: "À direita" },
                      ]}
                      onChange={(v) => setLayout((l) => ({ ...l, panelSide: v as "left" | "right" }))}
                    />
                  )}
                  {editStyle === "banner_badge" && (
                    <>
                      <PlaceRow
                        label="Faixa"
                        value={layout.bandPos ?? "auto"}
                        options={[
                          { id: "auto", label: "Automático" },
                          { id: "top", label: "Em cima" },
                          { id: "bottom", label: "Em baixo" },
                        ]}
                        onChange={(v) => setLayout((l) => ({ ...l, bandPos: v === "auto" ? undefined : (v as "top" | "bottom") }))}
                      />
                      <PlaceRow
                        label="Selo"
                        value={layout.badgeCorner ?? "auto"}
                        options={[
                          { id: "auto", label: "Automático" },
                          { id: "tl", label: "↖ Em cima à esq." },
                          { id: "tr", label: "↗ Em cima à dir." },
                          { id: "bl", label: "↙ Em baixo à esq." },
                          { id: "br", label: "↘ Em baixo à dir." },
                        ]}
                        onChange={(v) => setLayout((l) => ({ ...l, badgeCorner: v === "auto" ? undefined : (v as "tl" | "tr" | "bl" | "br") }))}
                      />
                      <p className="mt-2 text-[11px] text-muted-foreground">Automático põe a faixa e o selo onde não tapam o rosto.</p>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={Boolean(remixing)}
                    onClick={() => doRemix(editStyle)}
                    className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60 sm:w-auto"
                  >
                    {remixing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    {remixing ? "A atualizar… (uns 20 s)" : "Atualizar vídeo · grátis"}
                  </button>
                </div>
              )}
            </div>
          )}
          {err && <p className="mt-4 text-center text-sm text-destructive">{err}</p>}
          {!working && (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setAssetId(null);
                  setState(null);
                }}
                className="rounded-full bg-surface-2 px-5 py-2.5 text-sm font-semibold ring-1 ring-border"
              >
                {state?.status === "ready" ? "Mudar texto ou fazer outro" : "Voltar"}
              </button>
            </div>
          )}
        </section>
      )}

      {history.length > 0 && (
        <section className="mx-auto w-full max-w-5xl">
          <h2 className="mb-3 text-sm font-semibold">Os teus anúncios</h2>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
            {history.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  setAssetId(h.id);
                  setState({ status: "ready", done: 0, total: 0, verticalUrl: h.verticalUrl, feedUrl: h.feedUrl, error: null, canRemix: h.canRemix });
                  if (STYLES.some((s) => s.id === h.style)) setStyle(h.style as AdStyleId);
                  const o = h.options;
                  setEditStyle((STYLES.some((s) => s.id === h.style) ? h.style : "dynamic") as AdStyleId);
                  setF((p) => ({
                    ...p,
                    brandName: o.brandName ?? p.brandName,
                    productName: o.productName ?? "",
                    oldPrice: o.oldPrice ?? "",
                    newPrice: o.newPrice ?? "",
                    priceTag: o.priceTag ?? "",
                    offerTitle: o.offerTitle ?? "",
                    offerLine: o.offerLine ?? "",
                    offerSmall: o.offerSmall ?? "",
                    cta: o.cta ?? "",
                  }));
                  setLayout({ bandPos: o.bandPos, badgeCorner: o.badgeCorner, panelSide: o.panelSide });
                  if (o.musicId) setMusicId(o.musicId);
                  if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="group overflow-hidden rounded-2xl bg-black text-left ring-1 ring-border hover:ring-primary/50"
              >
                <video src={`${h.verticalUrl}#t=1`} muted playsInline preload="metadata" className="aspect-[9/16] w-full object-cover" />
                <div className="truncate bg-surface-1 px-2 py-1.5 text-[11px] font-semibold">
                  {STYLES.find((s) => s.id === h.style)?.label ?? (h.style === "lookbook" ? "Só dinâmico" : "Anúncio")}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
