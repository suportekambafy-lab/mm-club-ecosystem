// Editor do "Anúncio que vende", tipo Canva: o vídeo limpo a tocar por baixo e as camadas por cima.
// Clicar/tocar numa camada seleciona; arrastar move (com guias de centro); o canto redimensiona.
// Ao exportar, as camadas são desenhadas num PNG por formato e o servidor põe-no por cima do vídeo.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  ArrowDown,
  ArrowUp,
  Circle,
  Copy,
  Image as ImageIcon,
  Loader2,
  RectangleHorizontal,
  Strikethrough,
  Tag,
  Trash2,
  Type,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import { adEditorInfo, exportAdEdit, prepareAdEditor, type AdEditLayout } from "@/lib/studio-ad.functions";
import { supabase } from "@/integrations/supabase/client";
import { uploadMedia } from "@/lib/media-upload";
import { cn } from "@/lib/utils";
import {
  AD_FONTS,
  AD_FONTS_HREF,
  FORMAT_SIZE,
  SWATCHES,
  drawLayers,
  layerBox,
  renderOverlayPng,
  templateLayers,
  uid,
  type AdFormatId,
  type Images,
  type Layer,
} from "./ad-layers";

type Options = Record<string, unknown> & {
  style: "price_panel" | "banner_badge" | "lookbook" | "dynamic" | "dynamic_fast";
  brandName: string;
  productName?: string;
  oldPrice?: string;
  newPrice?: string;
  priceTag?: string;
  offerTitle?: string;
  offerLine?: string;
  offerSmall?: string;
  cta?: string;
};
type Designs = Record<AdFormatId, Layer[]>;
type Exported = { assetId: string; status: string; done: number; total: number; verticalUrl: string | null; feedUrl: string | null; error: string | null; canRemix?: boolean };

const END_SECONDS = 2.5;
const SNAP = 10; // px no quadro de 720

function loadImage(url: string | null): Promise<HTMLImageElement | undefined> {
  if (!url) return Promise.resolve(undefined);
  return new Promise((ok) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => ok(im);
    im.onerror = () => ok(undefined);
    im.src = url;
  });
}

function styleTemplate(o: Options): "price_panel" | "banner_badge" | "dynamic" {
  return o.style === "price_panel" ? "price_panel" : o.style === "banner_badge" ? "banner_badge" : "dynamic";
}

export function AdEditor(props: { assetId: string; options: Options; onClose: () => void; onExported: (r: Exported) => void }) {
  const prepare = useServerFn(prepareAdEditor);
  const info = useServerFn(adEditorInfo);
  const doExport = useServerFn(exportAdEdit);
  const [fmt, setFmt] = useState<AdFormatId>("9:16");
  const [layout, setLayout] = useState<AdEditLayout>(props.options.style === "price_panel" ? "panel_left" : "full");
  const [bases, setBases] = useState<Record<string, string>>({});
  const [loadingBase, setLoadingBase] = useState(true);
  /** Texto, música e logo do próprio anúncio (vêm do servidor). */
  const [adOpts, setAdOpts] = useState<Options>(props.options);
  /** Logo trocado no editor (caminho na pasta do aluno). */
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [images, setImages] = useState<Images>({});
  const [designs, setDesigns] = useState<Designs | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [guides, setGuides] = useState<{ v: number | null; h: number | null }>({ v: null, h: null });
  const [end, setEnd] = useState({
    offerTitle: String(adOpts.offerTitle ?? ""),
    offerLine: String(props.options.offerLine ?? ""),
    offerSmall: String(props.options.offerSmall ?? ""),
    cta: String(props.options.cta ?? ""),
  });
  const [exporting, setExporting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fontsReady, setFontsReady] = useState(0);
  const undo = useRef<Designs[]>([]);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const [disp, setDisp] = useState({ w: 0, h: 0 });
  const [inEnd, setInEnd] = useState(false);

  // Fontes do editor (Google Fonts, como o resto do site).
  useEffect(() => {
    if (!document.querySelector(`link[data-ad-fonts]`)) {
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = AD_FONTS_HREF;
      l.dataset.adFonts = "1";
      document.head.appendChild(l);
    }
    const t = setInterval(() => setFontsReady((n) => n + 1), 700);
    const stop = setTimeout(() => clearInterval(t), 6000);
    document.fonts?.ready.then(() => setFontsReady((n) => n + 1));
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
  }, []);

  // 1) Na hora: texto, logo e foto do próprio anúncio e o desenho inicial.
  useEffect(() => {
    let alive = true;
    info({ data: { assetId: props.assetId } })
      .then(async (r) => {
        if (!alive) return;
        const o = { ...(r.options as Options), style: props.options.style };
        setAdOpts(o);
        setLogoPath(null);
        setEnd({ offerTitle: String(o.offerTitle ?? ""), offerLine: String(o.offerLine ?? ""), offerSmall: String(o.offerSmall ?? ""), cta: String(o.cta ?? "") });
        const [logo, product] = await Promise.all([loadImage(r.logoUrl), loadImage(r.productUrl)]);
        if (!alive) return;
        const imgs: Images = { logo, product };
        setImages(imgs);
        const saved = r.layers as Designs | null;
        if (saved && Array.isArray(saved["9:16"]) && Array.isArray(saved["4:5"])) {
          setDesigns(saved);
          if (r.layout) setLayout(r.layout);
        } else {
          const st = styleTemplate(o);
          setLayout(st === "price_panel" ? "panel_left" : "full");
          setDesigns({ "9:16": templateLayers(st, o, "9:16", imgs, "left"), "4:5": templateLayers(st, o, "4:5", imgs, "left") });
        }
      })
      .catch((e) => alive && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.assetId]);

  // 2) O vídeo limpo por baixo: versão leve, só do formato e layout que se estão a ver (fica guardada).
  const baseKey = `${layout}|${fmt}`;
  const infoReady = designs !== null;
  useEffect(() => {
    if (!infoReady || bases[baseKey]) return;
    let alive = true;
    setLoadingBase(true);
    prepare({ data: { assetId: props.assetId, layout, format: fmt, pace: props.options.style === "dynamic_fast" ? "fast" : "normal" } })
      .then((r) => alive && setBases((b) => ({ ...b, [baseKey]: r.url })))
      .catch((e) => alive && setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoadingBase(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseKey, props.assetId, infoReady]);

  // Trocar o logo (fica também no fecho).
  const swapLogo = async (file: File | undefined) => {
    if (!file) return;
    setErr(null);
    try {
      const im = await loadImage(URL.createObjectURL(file));
      if (!im) throw new Error("Não consegui abrir essa imagem.");
      const { data: u } = await supabase.auth.getUser();
      const up = await uploadMedia("studio-media", file, `${u.user?.id ?? "anon"}/ad-logos`, "media");
      setLogoPath(up.path);
      setImages((cur) => ({ ...cur, logo: im }));
      if (designs && !designs[fmt].some((l) => l.kind === "image" && l.src === "logo")) {
        add({ id: uid(), kind: "image", src: "logo", x: layout === "panel_left" ? 0.18 : layout === "panel_right" ? 0.82 : 0.5, y: 0.12, w: 0.24 });
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  // Tamanho do palco no ecrã.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setDisp({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [fmt, designs === null]);

  const { W, H } = FORMAT_SIZE[fmt];
  const layers = designs?.[fmt] ?? [];
  const selected = layers.find((l) => l.id === sel) ?? null;
  const scale = disp.w ? disp.w / W : 1;
  const measureCtx = useMemo(() => (typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null), []);

  // Desenho ao vivo.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !disp.w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(disp.w * dpr);
    c.height = Math.round(disp.h * dpr);
    const ctx = c.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform((disp.w * dpr) / W, 0, 0, (disp.h * dpr) / H, 0, 0);
    drawLayers(ctx, layers, W, H, images);
  }, [layers, disp, W, H, images, fontsReady]);

  const commit = useCallback((next: Designs) => {
    setDesigns((cur) => {
      if (cur) undo.current = [...undo.current.slice(-29), cur];
      return next;
    });
  }, []);
  const update = (id: string, patch: Partial<Layer>, record = true) => {
    if (!designs) return;
    const next = { ...designs, [fmt]: designs[fmt].map((l) => (l.id === id ? { ...l, ...patch } : l)) };
    if (record) commit(next);
    else setDesigns(next);
  };
  const add = (l: Layer) => {
    if (!designs) return;
    commit({ ...designs, [fmt]: [...designs[fmt], l] });
    setSel(l.id);
  };
  const remove = (id: string) => {
    if (!designs) return;
    commit({ ...designs, [fmt]: designs[fmt].filter((l) => l.id !== id) });
    setSel(null);
  };
  const move = (id: string, dir: 1 | -1) => {
    if (!designs) return;
    const list = [...designs[fmt]];
    const i = list.findIndex((l) => l.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    commit({ ...designs, [fmt]: list });
  };
  const doUndo = () => {
    const prev = undo.current.pop();
    if (prev) setDesigns(prev);
  };

  // ---------- arrastar e redimensionar ----------
  const drag = useRef<
    | { mode: "move"; id: string; sx: number; sy: number; ox: number; oy: number; before: Designs }
    | { mode: "resize"; id: string; cx: number; cy: number; d0: number; orig: Layer; before: Designs }
    | null
  >(null);
  const toFrame = (e: React.PointerEvent) => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const snapTargetsX = useMemo(() => {
    const t = [W / 2];
    // centro do painel e centro da parte do vídeo
    if (layout === "panel_left") t.push(W * 0.18, W * 0.68);
    if (layout === "panel_right") t.push(W * 0.82, W * 0.32);
    return t;
  }, [W, layout]);

  const onStageDown = (e: React.PointerEvent) => {
    if (!designs || !measureCtx) return;
    const p = toFrame(e);
    const hit = [...layers].reverse().find((l) => {
      const b = layerBox(measureCtx, l, W, H, images);
      return Math.abs(p.x - b.cx) <= b.w / 2 + 6 && Math.abs(p.y - b.cy) <= b.h / 2 + 6;
    });
    if (!hit) {
      setSel(null);
      return;
    }
    setSel(hit.id);
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { mode: "move", id: hit.id, sx: p.x, sy: p.y, ox: hit.x * W, oy: hit.y * H, before: designs };
  };
  const onResizeDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (!selected || !designs || !measureCtx) return;
    const b = layerBox(measureCtx, selected, W, H, images);
    const p = toFrame(e);
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { mode: "resize", id: selected.id, cx: b.cx, cy: b.cy, d0: Math.max(4, Math.hypot(p.x - b.cx, p.y - b.cy)), orig: selected, before: designs };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toFrame(e);
    if (d.mode === "move") {
      let nx = d.ox + (p.x - d.sx);
      let ny = d.oy + (p.y - d.sy);
      let gv: number | null = null;
      let gh: number | null = null;
      for (const t of snapTargetsX)
        if (Math.abs(nx - t) < SNAP) {
          nx = t;
          gv = t;
        }
      if (Math.abs(ny - H / 2) < SNAP) {
        ny = H / 2;
        gh = H / 2;
      }
      setGuides({ v: gv, h: gh });
      update(d.id, { x: nx / W, y: ny / H }, false);
    } else {
      const o = d.orig;
      if (o.kind === "rect") {
        update(d.id, { w: Math.max(0.03, (2 * Math.abs(p.x - d.cx)) / W), h: Math.max(0.01, (2 * Math.abs(p.y - d.cy)) / H) }, false);
      } else {
        const k = Math.max(0.1, Math.hypot(p.x - d.cx, p.y - d.cy) / d.d0);
        if (o.kind === "text") update(d.id, { size: Math.min(0.3, Math.max(0.01, (o.size ?? 0.05) * k)) }, false);
        else update(d.id, { w: Math.min(1.5, Math.max(0.03, (o.w ?? 0.3) * k)) }, false);
      }
    }
  };
  const onUp = () => {
    const d = drag.current;
    if (d) undo.current = [...undo.current.slice(-29), d.before];
    drag.current = null;
    setGuides({ v: null, h: null });
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        doUndo();
      } else if (sel && (e.key === "Delete" || e.key === "Backspace")) {
        e.preventDefault();
        remove(sel);
      } else if (sel && selected && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 2;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        update(sel, { x: selected.x + dx / W, y: selected.y + dy / H });
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  // ---------- adicionar ----------
  const accent = "#8B1A1E";
  const addText = () => add({ id: uid(), kind: "text", text: "O teu texto", font: "Montserrat", weight: 800, size: 0.06, color: "#FFFFFF", x: 0.5, y: 0.5 });
  const addPrice = () => add({ id: uid(), kind: "text", text: String(adOpts.newPrice || "49,90 €"), font: "Montserrat", weight: 800, size: 0.08, color: accent, x: 0.5, y: 0.5 });
  const addOld = () =>
    add({ id: uid(), kind: "text", text: String(adOpts.oldPrice || "79,90 €"), font: "Montserrat", weight: 700, size: 0.045, color: "#8A8A8A", strike: true, x: 0.5, y: 0.45 });
  const addBand = () => {
    if (!designs) return;
    const r: Layer = { id: uid(), kind: "rect", x: 0.5, y: 0.15, w: 1, h: 0.1, fill: accent };
    const t: Layer = { id: uid(), kind: "text", text: String(adOpts.offerTitle || "BLACK FRIDAY").toUpperCase(), font: "Montserrat", weight: 800, size: 0.055, color: "#FFFFFF", x: 0.5, y: 0.15 };
    commit({ ...designs, [fmt]: [...designs[fmt], r, t] });
    setSel(t.id);
  };
  const addBadge = () => {
    if (!designs) return;
    const c: Layer = { id: uid(), kind: "circle", x: 0.75, y: 0.17, w: 0.34, fill: "#FFFFFF" };
    const t: Layer = { id: uid(), kind: "text", text: String(adOpts.newPrice || "49,90 €"), font: "Montserrat", weight: 800, size: 0.06, color: accent, x: 0.75, y: 0.17 };
    commit({ ...designs, [fmt]: [...designs[fmt], c, t] });
    setSel(t.id);
  };

  const resetTo = (st: "price_panel" | "banner_badge" | "dynamic") => {
    const side = layout === "panel_right" ? "right" : "left";
    if (st === "price_panel" && layout === "full") setLayout("panel_left");
    if (st !== "price_panel" && layout !== "full") setLayout("full");
    commit({
      "9:16": templateLayers(st, adOpts, "9:16", images, st === "price_panel" ? side : "left"),
      "4:5": templateLayers(st, adOpts, "4:5", images, st === "price_panel" ? side : "left"),
    });
    setSel(null);
  };
  const copyFrom916 = () => {
    if (!designs) return;
    commit({ ...designs, "4:5": designs["9:16"].map((l) => ({ ...l, id: uid() })) });
  };
  const switchLayout = (next: AdEditLayout) => {
    if (next === layout || !designs) return;
    // As camadas do painel passam para o outro lado.
    if ((layout === "panel_left" && next === "panel_right") || (layout === "panel_right" && next === "panel_left")) {
      const flip = (ls: Layer[]) => ls.map((l) => (Math.abs(l.x - (layout === "panel_left" ? 0.18 : 0.82)) < 0.17 ? { ...l, x: 1 - l.x } : l));
      commit({ "9:16": flip(designs["9:16"]), "4:5": flip(designs["4:5"]) });
    }
    setLayout(next);
  };

  // ---------- exportar ----------
  const exportNow = async () => {
    if (!designs) return;
    setErr(null);
    setExporting(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const folder = `${u.user?.id ?? "anon"}/ad-edit`;
      const paths: Record<AdFormatId, string> = { "9:16": "", "4:5": "" };
      for (const f of ["9:16", "4:5"] as AdFormatId[]) {
        const blob = await renderOverlayPng(designs[f], f, images);
        const file = new File([blob], `camadas-${f === "9:16" ? "9x16" : "4x5"}.png`, { type: "image/png" });
        paths[f] = (await uploadMedia("studio-media", file, folder, "media")).path;
      }
      const options = {
        ...adOpts,
        ...Object.fromEntries(Object.entries(end).map(([k, v]) => [k, v.trim() || undefined])),
        ...(logoPath ? { logoPath, logoUrl: undefined } : {}),
      };
      const r = await doExport({
        data: { assetId: props.assetId, layout, options: options as never, overlayVertical: paths["9:16"], overlayFeed: paths["4:5"], layers: designs },
      });
      props.onExported(r);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setExporting(false);
    }
  };

  // Caixa da seleção, no ecrã.
  const selBox = selected && measureCtx ? layerBox(measureCtx, selected, W, H, images) : null;
  const videoUrl = bases[baseKey] ?? null;

  return (
    <div className="rounded-[22px] bg-surface-1 p-3 ring-1 ring-border sm:p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h3 className="mr-auto hidden text-sm font-semibold sm:block">Editor do anúncio</h3>
        <Seg value={fmt} onChange={(v) => setFmt(v as AdFormatId)} options={[{ id: "9:16", label: "9:16 Reels" }, { id: "4:5", label: "4:5 Feed" }]} />
        <button type="button" onClick={doUndo} className="rounded-full bg-surface-2 p-2 ring-1 ring-border" aria-label="Desfazer" title="Desfazer">
          <Undo2 className="h-4 w-4" />
        </button>
        <button type="button" onClick={props.onClose} className="rounded-full bg-surface-2 p-2 ring-1 ring-border" aria-label="Fechar editor" title="Fechar">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,420px)_1fr]">
        {/* palco */}
        <div className="mx-auto w-full" style={{ maxWidth: fmt === "9:16" ? "min(420px, calc((100svh - 220px) * 0.5625))" : "min(420px, calc((100svh - 220px) * 0.8))" }}>
          <div
            ref={stageRef}
            className="relative w-full touch-none select-none rounded-[18px] bg-black ring-1 ring-border"
            style={{ aspectRatio: `${W} / ${H}` }}
            onPointerDown={onStageDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onDoubleClick={() => selected?.kind === "text" && textRef.current?.focus()}
          >
            {videoUrl && (
              <video
                key={videoUrl}
                ref={videoRef}
                src={videoUrl}
                autoPlay
                muted
                loop
                playsInline
                onTimeUpdate={(e) => {
                  const v = e.currentTarget;
                  setInEnd(Boolean(v.duration) && v.currentTime > v.duration - END_SECONDS);
                }}
                className="absolute inset-0 h-full w-full rounded-[18px] object-cover"
              />
            )}
            <canvas ref={canvasRef} className={cn("absolute inset-0 h-full w-full rounded-[18px] transition-opacity", inEnd && !sel ? "opacity-0" : "opacity-100")} />
            {guides.v !== null && <div className="pointer-events-none absolute inset-y-0 w-px bg-fuchsia-500" style={{ left: guides.v * scale }} />}
            {guides.h !== null && <div className="pointer-events-none absolute inset-x-0 h-px bg-fuchsia-500" style={{ top: guides.h * scale }} />}
            {selBox && (
              <div
                className="pointer-events-none absolute border-2 border-sky-400"
                style={{ left: (selBox.cx - selBox.w / 2) * scale - 3, top: (selBox.cy - selBox.h / 2) * scale - 3, width: selBox.w * scale + 6, height: selBox.h * scale + 6 }}
              >
                <span
                  onPointerDown={onResizeDown}
                  onPointerMove={onMove}
                  onPointerUp={onUp}
                  className="pointer-events-auto absolute -bottom-3 -right-3 h-6 w-6 cursor-nwse-resize rounded-full border-2 border-white bg-sky-500 shadow"
                />
              </div>
            )}
            {!videoUrl && images.product && (
              <img src={images.product.src} alt="" className="absolute inset-0 h-full w-full rounded-[18px] object-cover opacity-40 blur-sm" />
            )}
            {((loadingBase && !videoUrl) || !designs) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-[18px] bg-black/60 px-6 text-center text-xs text-white">
                <Loader2 className="h-5 w-5 animate-spin" /> A preparar o vídeo…
              </div>
            )}
          </div>
          <p className="mt-2 text-center text-[11px] text-muted-foreground">Toca num elemento para o escolher, arrasta para mover e usa a bolinha azul para mudar o tamanho.</p>
        </div>

        {/* painel */}
        <div className="flex min-w-0 flex-col gap-4">
          <Section title="Vídeo por baixo">
            <Seg
              value={layout}
              onChange={(v) => switchLayout(v as AdEditLayout)}
              options={[
                { id: "full", label: "Vídeo inteiro" },
                { id: "panel_left", label: "Painel à esquerda" },
                { id: "panel_right", label: "Painel à direita" },
              ]}
            />
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <span className="self-center text-muted-foreground">Começar de:</span>
              <Chip onClick={() => resetTo("price_panel")}>Painel de preço</Chip>
              <Chip onClick={() => resetTo("banner_badge")}>Faixa + selo</Chip>
              <Chip onClick={() => resetTo("dynamic")}>Sem texto</Chip>
              {fmt === "4:5" && <Chip onClick={copyFrom916}>Copiar do 9:16</Chip>}
            </div>
          </Section>

          <Section title="Adicionar">
            <div className="flex flex-wrap gap-2">
              <Chip onClick={addText} icon={<Type className="h-3.5 w-3.5" />}>Texto</Chip>
              <Chip onClick={addPrice} icon={<Tag className="h-3.5 w-3.5" />}>Preço</Chip>
              <Chip onClick={addOld} icon={<Strikethrough className="h-3.5 w-3.5" />}>Preço riscado</Chip>
              <Chip onClick={addBand} icon={<RectangleHorizontal className="h-3.5 w-3.5" />}>Faixa</Chip>
              <Chip onClick={addBadge} icon={<Circle className="h-3.5 w-3.5" />}>Selo</Chip>
              {images.logo && <Chip onClick={() => add({ id: uid(), kind: "image", src: "logo", x: 0.5, y: 0.12, w: 0.3 })} icon={<ImageIcon className="h-3.5 w-3.5" />}>Logo</Chip>}
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1.5 text-xs font-semibold ring-1 ring-border transition hover:ring-primary/60">
                <Upload className="h-3.5 w-3.5" /> {images.logo ? "Trocar logo" : "Juntar logo"}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => swapLogo(e.target.files?.[0])} />
              </label>
              {images.product && <Chip onClick={() => add({ id: uid(), kind: "image", src: "product", x: 0.5, y: 0.5, w: 0.4 })} icon={<ImageIcon className="h-3.5 w-3.5" />}>Foto do produto</Chip>}
            </div>
          </Section>

          {selected ? (
            <Section title={selected.kind === "text" ? "Texto escolhido" : selected.kind === "image" ? "Imagem escolhida" : "Forma escolhida"}>
              {selected.kind === "text" && (
                <div className="flex flex-col gap-3">
                  <textarea
                    ref={textRef}
                    value={selected.text ?? ""}
                    onChange={(e) => update(selected.id, { text: e.target.value }, false)}
                    onBlur={() => designs && commit(designs)}
                    rows={2}
                    className="w-full rounded-xl bg-surface-2 px-3 py-2 text-sm ring-1 ring-border focus:outline-none focus:ring-primary"
                  />
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={selected.font ?? "Montserrat"}
                      onChange={(e) => update(selected.id, { font: e.target.value })}
                      className="rounded-xl bg-surface-2 px-3 py-2 text-sm ring-1 ring-border"
                      style={{ fontFamily: `"${selected.font ?? "Montserrat"}"` }}
                    >
                      {AD_FONTS.map((f) => (
                        <option key={f.id} value={f.id} style={{ fontFamily: `"${f.id}"` }}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                    <Seg
                      value={String(selected.weight ?? 700)}
                      onChange={(v) => update(selected.id, { weight: Number(v) })}
                      options={[
                        { id: "500", label: "Normal" },
                        { id: "700", label: "Negrito" },
                        { id: "800", label: "Extra" },
                      ]}
                    />
                    <Chip active={Boolean(selected.strike)} onClick={() => update(selected.id, { strike: !selected.strike })} icon={<Strikethrough className="h-3.5 w-3.5" />}>
                      Riscado
                    </Chip>
                  </div>
                  <Slider label="Tamanho" min={0.012} max={0.2} step={0.001} value={selected.size ?? 0.05} onChange={(v) => update(selected.id, { size: v }, false)} onDone={() => designs && commit(designs)} />
                  <Slider label="Espaço entre letras" min={0} max={0.4} step={0.01} value={selected.tracking ?? 0} onChange={(v) => update(selected.id, { tracking: v }, false)} onDone={() => designs && commit(designs)} />
                  <Colors label="Cor do texto" value={selected.color ?? "#111111"} onChange={(c) => update(selected.id, { color: c ?? "#111111" })} />
                  <Colors label="Fundo" value={selected.bg ?? null} allowNone onChange={(c) => update(selected.id, { bg: c })} />
                </div>
              )}
              {selected.kind === "image" && (
                <Slider label="Tamanho" min={0.05} max={1.2} step={0.005} value={selected.w ?? 0.3} onChange={(v) => update(selected.id, { w: v }, false)} onDone={() => designs && commit(designs)} />
              )}
              {(selected.kind === "rect" || selected.kind === "circle") && (
                <div className="flex flex-col gap-3">
                  <Colors label="Cor" value={selected.fill ?? "#FFFFFF"} onChange={(c) => update(selected.id, { fill: c ?? "#FFFFFF" })} />
                  {selected.kind === "rect" && (
                    <Slider label="Cantos redondos" min={0} max={0.1} step={0.002} value={selected.radius ?? 0} onChange={(v) => update(selected.id, { radius: v }, false)} onDone={() => designs && commit(designs)} />
                  )}
                </div>
              )}
              <div className="mt-3">
                <Slider label="Transparência" min={0.1} max={1} step={0.01} value={selected.opacity ?? 1} onChange={(v) => update(selected.id, { opacity: v }, false)} onDone={() => designs && commit(designs)} />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Chip onClick={() => update(selected.id, { x: layout === "panel_left" && selected.x < 0.36 ? 0.18 : layout === "panel_right" && selected.x > 0.64 ? 0.82 : 0.5 })} icon={<AlignCenterVertical className="h-3.5 w-3.5" />}>
                  Centrar ↔
                </Chip>
                <Chip onClick={() => update(selected.id, { y: 0.5 })} icon={<AlignCenterHorizontal className="h-3.5 w-3.5" />}>Centrar ↕</Chip>
                <Chip onClick={() => move(selected.id, 1)} icon={<ArrowUp className="h-3.5 w-3.5" />}>Para a frente</Chip>
                <Chip onClick={() => move(selected.id, -1)} icon={<ArrowDown className="h-3.5 w-3.5" />}>Para trás</Chip>
                <Chip onClick={() => add({ ...selected, id: uid(), x: Math.min(0.95, selected.x + 0.03), y: Math.min(0.95, selected.y + 0.03) })} icon={<Copy className="h-3.5 w-3.5" />}>
                  Duplicar
                </Chip>
                <Chip onClick={() => remove(selected.id)} icon={<Trash2 className="h-3.5 w-3.5" />} danger>
                  Apagar
                </Chip>
              </div>
            </Section>
          ) : (
            <p className="rounded-2xl bg-surface-2 p-3 text-xs text-muted-foreground ring-1 ring-border">Toca num texto, preço, selo ou faixa no vídeo para o editar.</p>
          )}

          <Section title="Fecho (últimos 2,5 s)">
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  ["offerTitle", "Título"],
                  ["offerLine", "Oferta"],
                  ["offerSmall", "Letra pequena"],
                  ["cta", "Botão"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
                  {label}
                  <input
                    value={end[k]}
                    onChange={(e) => setEnd((p) => ({ ...p, [k]: e.target.value }))}
                    className="rounded-xl bg-surface-2 px-3 py-2 text-sm font-normal text-foreground ring-1 ring-border focus:outline-none focus:ring-primary"
                  />
                </label>
              ))}
            </div>
          </Section>

          {err && <p className="text-sm text-destructive">{err}</p>}
          <button
            type="button"
            disabled={exporting || !designs || loadingBase}
            onClick={exportNow}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60"
          >
            {exporting && <Loader2 className="h-4 w-4 animate-spin" />}
            {exporting ? "A exportar os 2 formatos… (uns 30 s)" : "Exportar vídeo · grátis"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Section(props: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{props.title}</div>
      {props.children}
    </div>
  );
}

function Seg(props: { value: string; options: { id: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-full bg-surface-2 p-1 ring-1 ring-border">
      {props.options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => props.onChange(o.id)}
          className={cn("rounded-full px-3 py-1.5 text-xs font-semibold transition", props.value === o.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Chip(props: { onClick: () => void; children: React.ReactNode; icon?: React.ReactNode; active?: boolean; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition",
        props.active ? "bg-primary text-primary-foreground ring-primary" : "bg-surface-2 ring-border hover:ring-primary/60",
        props.danger && "text-destructive",
      )}
    >
      {props.icon}
      {props.children}
    </button>
  );
}

function Slider(props: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; onDone: () => void }) {
  return (
    <label className="flex items-center gap-3 text-xs text-muted-foreground">
      <span className="w-28 shrink-0">{props.label}</span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
        onPointerUp={props.onDone}
        onKeyUp={props.onDone}
        className="w-full accent-[oklch(0.82_0.13_82)]"
      />
    </label>
  );
}

function Colors(props: { label: string; value: string | null; onChange: (c: string | null) => void; allowNone?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span className="w-28 shrink-0">{props.label}</span>
      {props.allowNone && (
        <button
          type="button"
          onClick={() => props.onChange(null)}
          className={cn("h-7 rounded-full px-2.5 text-[11px] font-semibold ring-1", props.value === null ? "ring-2 ring-primary" : "ring-border")}
        >
          Sem
        </button>
      )}
      {SWATCHES.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => props.onChange(c)}
          aria-label={c}
          className={cn("h-7 w-7 rounded-full ring-1", props.value?.toLowerCase() === c.toLowerCase() ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : "ring-border")}
          style={{ background: c }}
        />
      ))}
      <input type="color" value={props.value ?? "#ffffff"} onChange={(e) => props.onChange(e.target.value)} className="h-7 w-9 cursor-pointer rounded bg-transparent" aria-label="Outra cor" />
    </div>
  );
}
