import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Download, Link2, Loader2, Lock, Upload, X } from "lucide-react";
import { useStudio } from "@/lib/studio-context";
import { startAdCreative, pollAdCreative, readAdLink } from "@/lib/studio-ad.functions";
import { supabase } from "@/integrations/supabase/client";
import { uploadMedia } from "@/lib/media-upload";
import { directDownloadUrl } from "@/lib/download-url";
import { cn } from "@/lib/utils";

// "Anúncio que vende" (teste, 11/12/2026): página sem atalho no menu, só para a conta do victor.
export const Route = createFileRoute("/_app/ferramentas/studio/anuncio")({
  component: AdPage,
});

type Style = "price_panel" | "banner_badge" | "lookbook";
const STYLES: { id: Style; label: string; hint: string }[] = [
  { id: "price_panel", label: "Painel de preço", hint: "Foto, nome e preço riscado à esquerda" },
  { id: "banner_badge", label: "Faixa + selo", hint: "Promoção em cima, selo com o preço em baixo" },
  { id: "lookbook", label: "Sem texto", hint: "Só os cortes e o fecho" },
];

/** Reduz a foto para no máximo 1080 px (JPEG) antes de enviar. */
async function shrink(file: File): Promise<File> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1080 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Foto inválida"))), "image/jpeg", 0.9));
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
}

function AdPage() {
  const { swapUnlocked } = useStudio();
  if (!swapUnlocked) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-[24px] bg-surface-1 px-6 py-12 text-center ring-1 ring-border">
        <Lock className="h-6 w-6 text-primary" />
        <p className="text-sm text-muted-foreground">Esta ferramenta ainda não está disponível.</p>
        <Link to="/ferramentas" className="rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold ring-1 ring-border">
          Voltar às Ferramentas
        </Link>
      </div>
    );
  }
  return <AdTool />;
}

function Field(props: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
      {props.label}
      <input
        value={props.value}
        placeholder={props.placeholder}
        onChange={(e) => props.onChange(e.target.value)}
        className="rounded-xl bg-surface-2 px-3 py-2 text-sm font-normal text-foreground ring-1 ring-border outline-none focus:ring-primary/60"
      />
    </label>
  );
}

function AdTool() {
  const start = useServerFn(startAdCreative);
  const poll = useServerFn(pollAdCreative);
  const readLink = useServerFn(readAdLink);
  const [mode, setMode] = useState<"link" | "photos">("link");
  const [url, setUrl] = useState("");
  const [reading, setReading] = useState(false);
  const [found, setFound] = useState<{ name: string; source: string; colors: { name: string; image: string }[] } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [modelShots, setModelShots] = useState(true);
  const [photos, setPhotos] = useState<{ file: File; preview: string }[]>([]);
  const [style, setStyle] = useState<Style>("price_panel");
  const [f, setF] = useState({
    brandName: "",
    productName: "",
    oldPrice: "",
    newPrice: "",
    priceTag: "Black Friday",
    offerTitle: "Black Friday",
    offerLine: "Até 50% de desconto",
    offerSmall: "Stock limitado",
    cta: "Comprar agora",
  });
  const [busy, setBusy] = useState(false);
  const [assetId, setAssetId] = useState<string | null>(null);
  const [state, setState] = useState<{ status: string; done: number; total: number; verticalUrl: string | null; feedUrl: string | null; error: string | null } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    if (!assetId) return;
    let stop = false;
    const tick = async () => {
      try {
        const s = await poll({ data: { assetId } });
        if (stop) return;
        setState(s);
        if (s.status === "pending") setTimeout(tick, 8000);
      } catch (e) {
        if (!stop) setTimeout(tick, 12000);
        console.warn(e);
      }
    };
    void tick();
    return () => {
      stop = true;
    };
  }, [assetId, poll]);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const next = [...photos];
    for (const file of Array.from(list)) {
      if (next.length >= 4) break;
      if (!file.type.startsWith("image/")) continue;
      next.push({ file, preview: URL.createObjectURL(file) });
    }
    setPhotos(next);
  };

  const fetchLink = async () => {
    setErr(null);
    if (!url.trim()) return setErr("Cola o link da página do produto.");
    setReading(true);
    try {
      const r = await readLink({ data: { url: url.trim() } });
      // Sem cores na loja: cada foto conta como uma cor (escolhes tu quais).
      const colors = r.colors.length >= 2 ? r.colors : r.images.map((image, i) => ({ name: `Foto ${i + 1}`, image }));
      if (colors.length < 2) throw new Error("Não encontrei fotos suficientes neste link. Junta as fotos à mão.");
      setFound({ name: r.name, source: r.source, colors });
      setPicked(colors.slice(0, 3).map((c) => c.image));
      setF((p) => ({
        ...p,
        productName: p.productName || r.name.slice(0, 60),
        newPrice: p.newPrice || (r.price ?? ""),
        oldPrice: p.oldPrice || (r.oldPrice ?? ""),
        brandName: p.brandName || (r.brand ?? "").slice(0, 40),
      }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setReading(false);
    }
  };

  const togglePick = (image: string) =>
    setPicked((p) => (p.includes(image) ? p.filter((x) => x !== image) : p.length >= 4 ? p : [...p, image]));

  const submit = async () => {
    setErr(null);
    if (mode === "link") {
      const chosen = (found?.colors ?? []).filter((c) => picked.includes(c.image));
      if (chosen.length < 2) return setErr("Escolhe pelo menos 2 cores.");
      if (!f.brandName.trim()) return setErr("Escreve o nome da marca.");
      setBusy(true);
      try {
        const clean = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || undefined])) as Record<string, string | undefined>;
        const res = await start({
          data: { linkColors: chosen.map((c) => ({ name: c.name.slice(0, 40), image: c.image })), modelShots, options: { style, ...clean, brandName: f.brandName.trim() } },
        });
        setState({ status: "pending", done: 0, total: chosen.length + 1, verticalUrl: null, feedUrl: null, error: null });
        setAssetId(res.assetId);
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (photos.length < 2) return setErr("Escolhe pelo menos 2 fotos (uma por cor).");
    if (!f.brandName.trim()) return setErr("Escreve o nome da marca.");
    setBusy(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const paths: string[] = [];
      for (const p of photos) {
        const small = await shrink(p.file);
        const { path } = await uploadMedia("studio-media", small, `${u.user?.id ?? "anon"}/ad-photos`, "media");
        paths.push(path);
      }
      const clean = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || undefined])) as Record<string, string | undefined>;
      const res = await start({ data: { photoPaths: paths, options: { style, ...clean, brandName: f.brandName.trim() } } });
      setState({ status: "pending", done: 0, total: photos.length + 1, verticalUrl: null, feedUrl: null, error: null });
      setAssetId(res.assetId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 pb-16">
      <div>
        <h1 className="text-2xl font-bold">Anúncio que vende</h1>
        <p className="text-sm text-muted-foreground">
          Cola o link do produto (ou junta uma foto por cor). O Studio filma o mesmo gesto em cada cor e corta entre elas, como nos anúncios validados. Teste: só tu vês esta página.
        </p>
      </div>

      {!assetId && (
        <>
          <div className="flex gap-2">
            {(
              [
                { id: "link", label: "Link do produto" },
                { id: "photos", label: "As minhas fotos" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={cn(
                  "rounded-full px-4 py-2 text-sm font-semibold ring-1",
                  mode === m.id ? "bg-primary text-primary-foreground ring-primary" : "bg-surface-2 ring-border",
                )}
              >
                {m.label}
              </button>
            ))}
          </div>

          {mode === "link" && (
            <section className="flex flex-col gap-3 rounded-[20px] bg-surface-1 p-4 ring-1 ring-border">
              <h2 className="text-sm font-bold">1. Link da página do produto</h2>
              <div className="flex gap-2">
                <input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void fetchLink()}
                  placeholder="https://aloja.com/products/camisola"
                  className="min-w-0 flex-1 rounded-xl bg-surface-2 px-3 py-2 text-sm ring-1 ring-border outline-none focus:ring-primary/60"
                />
                <button
                  type="button"
                  onClick={fetchLink}
                  disabled={reading}
                  className="flex items-center gap-2 rounded-xl bg-surface-2 px-4 py-2 text-sm font-semibold ring-1 ring-border disabled:opacity-60"
                >
                  {reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
                  Buscar
                </button>
              </div>
              {found && (
                <>
                  <p className="text-xs text-muted-foreground">
                    {found.name} · {found.source}. Escolhe 2 a 4 cores ({picked.length} escolhidas).
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {found.colors.map((c) => {
                      const on = picked.includes(c.image);
                      return (
                        <button
                          key={c.image}
                          type="button"
                          onClick={() => togglePick(c.image)}
                          className={cn("relative w-24 overflow-hidden rounded-xl text-left ring-2 transition", on ? "ring-primary" : "ring-transparent opacity-70")}
                        >
                          <img src={c.image} alt={c.name} referrerPolicy="no-referrer" className="h-32 w-24 bg-white object-cover" />
                          <div className="truncate bg-surface-2 px-2 py-1 text-[11px] font-semibold">{c.name}</div>
                          {on && (
                            <span className="absolute right-1 top-1 rounded-full bg-primary p-0.5 text-primary-foreground">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <label className="flex items-start gap-2 text-xs text-muted-foreground">
                    <input type="checkbox" checked={modelShots} onChange={(e) => setModelShots(e.target.checked)} className="mt-0.5" />
                    <span>
                      Criar primeiro uma foto com a mesma pessoa e o mesmo cenário em cada cor (recomendado: as fotos das lojas costumam ser diferentes entre cores, e o
                      corte entre cores só fica bem com a mesma pose).
                    </span>
                  </label>
                </>
              )}
            </section>
          )}

          {mode === "photos" && (
          <section className="flex flex-col gap-3 rounded-[20px] bg-surface-1 p-4 ring-1 ring-border">
            <h2 className="text-sm font-bold">1. Fotos (2 a 4, uma por cor)</h2>
            <div className="flex flex-wrap gap-3">
              {photos.map((p, i) => (
                <div key={p.preview} className="relative h-40 w-24 overflow-hidden rounded-xl ring-1 ring-border">
                  <img src={p.preview} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setPhotos(photos.filter((_, j) => j !== i))}
                    className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"
                    aria-label="Tirar foto"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {photos.length < 4 && (
                <label className="flex h-40 w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl bg-surface-2 text-xs text-muted-foreground ring-1 ring-dashed ring-border hover:ring-primary/60">
                  <Upload className="h-5 w-5" />
                  Juntar
                  <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => addFiles(e.target.files)} />
                </label>
              )}
            </div>
          </section>
          )}

          <section className="flex flex-col gap-3 rounded-[20px] bg-surface-1 p-4 ring-1 ring-border">
            <h2 className="text-sm font-bold">2. Estilo do texto</h2>
            <div className="grid gap-2 sm:grid-cols-3">
              {STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStyle(s.id)}
                  className={cn(
                    "rounded-xl px-3 py-2 text-left ring-1 transition",
                    style === s.id ? "bg-primary/10 ring-primary" : "bg-surface-2 ring-border hover:ring-primary/50",
                  )}
                >
                  <div className="text-sm font-semibold">{s.label}</div>
                  <div className="text-xs text-muted-foreground">{s.hint}</div>
                </button>
              ))}
            </div>
          </section>

          <section className="grid gap-3 rounded-[20px] bg-surface-1 p-4 ring-1 ring-border sm:grid-cols-2">
            <h2 className="text-sm font-bold sm:col-span-2">3. Texto da oferta</h2>
            <Field label="Marca" value={f.brandName} onChange={set("brandName")} placeholder="Ex.: MM Club" />
            <Field label="Nome do produto" value={f.productName} onChange={set("productName")} placeholder="Ex.: Camisola de malha" />
            <Field label="Preço antigo" value={f.oldPrice} onChange={set("oldPrice")} placeholder="Ex.: 69 €" />
            <Field label="Preço novo" value={f.newPrice} onChange={set("newPrice")} placeholder="Ex.: 39 €" />
            <Field label="Etiqueta do preço" value={f.priceTag} onChange={set("priceTag")} />
            <Field label="Oferta (linha 1)" value={f.offerTitle} onChange={set("offerTitle")} />
            <Field label="Oferta (linha 2)" value={f.offerLine} onChange={set("offerLine")} />
            <Field label="Linha pequena do fecho" value={f.offerSmall} onChange={set("offerSmall")} />
            <Field label="Botão" value={f.cta} onChange={set("cta")} />
          </section>

          {err && <p className="text-sm text-destructive">{err}</p>}
          {busy && mode === "link" && modelShots && (
            <p className="text-xs text-muted-foreground">A criar a foto de cada cor com a mesma pessoa (1 a 2 minutos). Não feches a página.</p>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={submit}
            className="flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-bold text-primary-foreground disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Gerar anúncio ({(mode === "link" ? picked.length : photos.length) || 2} cores + detalhe)
          </button>
        </>
      )}

      {assetId && state && (
        <section className="flex flex-col gap-4 rounded-[20px] bg-surface-1 p-4 ring-1 ring-border">
          {state.status === "pending" && (
            <div className="flex items-center gap-3 text-sm">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              A preparar as fotos e a filmar as cores: {state.done} de {state.total} planos prontos. Demora uns minutos; podes deixar esta página aberta.
            </div>
          )}
          {state.status === "failed" && <p className="text-sm text-destructive">{state.error}</p>}
          {state.status === "ready" && (
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                { label: "Stories / Reels (9:16)", url: state.verticalUrl },
                { label: "Feed (4:5)", url: state.feedUrl },
              ].map((v) =>
                v.url ? (
                  <div key={v.label} className="flex flex-col gap-2">
                    <div className="text-xs font-semibold text-muted-foreground">{v.label}</div>
                    <video src={v.url} controls playsInline className="w-full rounded-xl bg-black" />
                    <a
                      href={directDownloadUrl(v.url, `anuncio-${v.label.includes("9:16") ? "9x16" : "4x5"}.mp4`)}
                      className="flex items-center justify-center gap-2 rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold ring-1 ring-border"
                    >
                      <Download className="h-4 w-4" /> Descarregar
                    </a>
                  </div>
                ) : null,
              )}
            </div>
          )}
          {state.status !== "pending" && (
            <button
              type="button"
              onClick={() => {
                setAssetId(null);
                setState(null);
              }}
              className="self-start rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold ring-1 ring-border"
            >
              Fazer outro
            </button>
          )}
        </section>
      )}
    </div>
  );
}
