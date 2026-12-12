// Camadas do editor do "Anúncio que vende" (tipo Canva). O mesmo código desenha a pré-visualização
// no ecrã e o PNG final (720 px de largura) que o servidor põe por cima do vídeo: o que se vê é o que sai.
// Unidades: x e tamanhos em frações da LARGURA do quadro; y e alturas de retângulo em frações da ALTURA.

export type AdFormatId = "9:16" | "4:5";
export const FORMAT_SIZE: Record<AdFormatId, { W: number; H: number }> = { "9:16": { W: 720, H: 1280 }, "4:5": { W: 720, H: 900 } };

export type LayerKind = "text" | "image" | "rect" | "circle";
export type Layer = {
  id: string;
  kind: LayerKind;
  /** Centro: x em frações da largura, y em frações da altura. */
  x: number;
  y: number;
  /** Imagem/retângulo/círculo: largura em frações da largura. */
  w?: number;
  /** Retângulo: altura em frações da altura. */
  h?: number;
  // texto
  text?: string;
  font?: string;
  /** Tamanho da letra em frações da largura. */
  size?: number;
  weight?: number;
  color?: string;
  bg?: string | null;
  strike?: boolean;
  /** Espaço entre letras em frações do tamanho. */
  tracking?: number;
  // imagem
  src?: "logo" | "product";
  // formas
  fill?: string;
  radius?: number;
  opacity?: number;
};

export const AD_FONTS: { id: string; label: string; css: string }[] = [
  { id: "Montserrat", label: "Montserrat", css: "Montserrat:wght@500;700;800" },
  { id: "Inter", label: "Inter", css: "Inter:wght@400;600;800" },
  { id: "Poppins", label: "Poppins", css: "Poppins:wght@500;700;800" },
  { id: "Oswald", label: "Oswald", css: "Oswald:wght@500;700" },
  { id: "Bebas Neue", label: "Bebas Neue", css: "Bebas+Neue" },
  { id: "Anton", label: "Anton", css: "Anton" },
  { id: "Playfair Display", label: "Playfair", css: "Playfair+Display:wght@500;700;800" },
  { id: "DM Serif Display", label: "DM Serif", css: "DM+Serif+Display" },
];
export const AD_FONTS_HREF = `https://fonts.googleapis.com/css2?${AD_FONTS.map((f) => `family=${f.css}`).join("&")}&display=swap`;

export const SWATCHES = ["#FFFFFF", "#111111", "#8B1A1E", "#E11D48", "#F59E0B", "#16A34A", "#2563EB", "#8A8A8A", "#F5F0E8"];

export type Images = Partial<Record<"logo" | "product", HTMLImageElement>>;
export type Box = { cx: number; cy: number; w: number; h: number };

export function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function fontOf(l: Layer, W: number) {
  return `${l.weight ?? 700} ${Math.max(1, (l.size ?? 0.05) * W)}px "${l.font ?? "Montserrat"}", sans-serif`;
}
const LINE = 1.15;

function setTracking(ctx: CanvasRenderingContext2D, l: Layer, W: number) {
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ("letterSpacing" in c) c.letterSpacing = `${((l.tracking ?? 0) * (l.size ?? 0.05) * W).toFixed(2)}px`;
}

/** Caixa (em px) de uma camada num quadro W×H. */
export function layerBox(ctx: CanvasRenderingContext2D, l: Layer, W: number, H: number, img: Images): Box {
  const cx = l.x * W;
  const cy = l.y * H;
  if (l.kind === "text") {
    ctx.font = fontOf(l, W);
    setTracking(ctx, l, W);
    const lines = (l.text ?? "").split("\n");
    const fs = (l.size ?? 0.05) * W;
    const tw = Math.max(fs * 0.5, ...lines.map((t) => ctx.measureText(t || " ").width));
    const th = lines.length * fs * LINE;
    const pad = l.bg ? fs * 0.35 : 0;
    return { cx, cy, w: tw + pad * 2, h: th + pad * 1.2 };
  }
  if (l.kind === "image") {
    const im = l.src ? img[l.src] : undefined;
    const w = (l.w ?? 0.3) * W;
    const ar = im && im.naturalWidth ? im.naturalHeight / im.naturalWidth : 1;
    return { cx, cy, w, h: w * ar };
  }
  if (l.kind === "circle") {
    const d = (l.w ?? 0.3) * W;
    return { cx, cy, w: d, h: d };
  }
  return { cx, cy, w: (l.w ?? 1) * W, h: (l.h ?? 0.1) * H };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Desenha as camadas (a primeira fica atrás). */
export function drawLayers(ctx: CanvasRenderingContext2D, layers: Layer[], W: number, H: number, img: Images) {
  for (const l of layers) {
    ctx.save();
    ctx.globalAlpha = l.opacity ?? 1;
    const b = layerBox(ctx, l, W, H, img);
    const x0 = b.cx - b.w / 2;
    const y0 = b.cy - b.h / 2;
    if (l.kind === "rect") {
      ctx.fillStyle = l.fill ?? "#8B1A1E";
      roundRect(ctx, x0, y0, b.w, b.h, (l.radius ?? 0) * W);
      ctx.fill();
    } else if (l.kind === "circle") {
      ctx.fillStyle = l.fill ?? "#FFFFFF";
      ctx.beginPath();
      ctx.arc(b.cx, b.cy, b.w / 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (l.kind === "image") {
      const im = l.src ? img[l.src] : undefined;
      if (im && im.complete && im.naturalWidth) ctx.drawImage(im, x0, y0, b.w, b.h);
    } else {
      const fs = (l.size ?? 0.05) * W;
      if (l.bg) {
        ctx.fillStyle = l.bg;
        roundRect(ctx, x0, y0, b.w, b.h, fs * 0.12);
        ctx.fill();
      }
      ctx.font = fontOf(l, W);
      setTracking(ctx, l, W);
      ctx.fillStyle = l.color ?? "#111111";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const lines = (l.text ?? "").split("\n");
      const top = b.cy - (lines.length * fs * LINE) / 2;
      lines.forEach((t, i) => {
        const y = top + fs * LINE * (i + 0.5);
        ctx.fillText(t, b.cx, y);
        if (l.strike && t) {
          const tw = ctx.measureText(t).width;
          ctx.fillRect(b.cx - tw / 2 - fs * 0.04, y - fs * 0.04, tw + fs * 0.08, Math.max(2, fs * 0.08));
        }
      });
    }
    ctx.restore();
  }
}

/** Mede o texto e reduz o tamanho até caber em maxW px. */
function fit(ctx: CanvasRenderingContext2D, l: Layer, W: number, maxW: number): Layer {
  ctx.font = fontOf(l, W);
  setTracking(ctx, l, W);
  const lines = (l.text ?? "").split("\n");
  const tw = Math.max(1, ...lines.map((t) => ctx.measureText(t).width));
  const pad = l.bg ? (l.size ?? 0.05) * W * 0.7 : 0;
  if (tw + pad <= maxW) return l;
  return { ...l, size: ((l.size ?? 0.05) * (maxW - pad)) / tw };
}

/** Empilha camadas de cima para baixo à volta de um centro vertical, com o mesmo espaço entre elas. */
function stack(ctx: CanvasRenderingContext2D, items: Layer[], W: number, H: number, img: Images, centerY: number, gap: number): Layer[] {
  const boxes = items.map((l) => layerBox(ctx, l, W, H, img));
  const total = boxes.reduce((a, b) => a + b.h, 0) + gap * (items.length - 1);
  let y = centerY * H - total / 2;
  return items.map((l, i) => {
    const out = { ...l, y: (y + boxes[i].h / 2) / H };
    y += boxes[i].h + gap;
    return out;
  });
}

export type TemplateText = {
  brandName: string;
  productName?: string;
  oldPrice?: string;
  newPrice?: string;
  priceTag?: string;
  offerTitle?: string;
  offerLine?: string;
};

/** Desenho inicial a partir do estilo escolhido (o aluno depois mexe em tudo). */
export function templateLayers(
  style: "price_panel" | "banner_badge" | "dynamic",
  t: TemplateText,
  fmt: AdFormatId,
  img: Images,
  panelSide: "left" | "right" = "left",
): Layer[] {
  const { W, H } = FORMAT_SIZE[fmt];
  const ctx = document.createElement("canvas").getContext("2d")!;
  const accent = "#8B1A1E";
  const small = fmt === "4:5" ? 0.85 : 1;
  if (style === "price_panel") {
    const pcx = panelSide === "left" ? 0.18 : 0.82;
    const maxW = 0.31 * W;
    const items: Layer[] = [];
    if (img.logo) items.push({ id: uid(), kind: "image", src: "logo", x: pcx, y: 0, w: 0.22 });
    else items.push(fit(ctx, { id: uid(), kind: "text", text: t.brandName.toUpperCase(), font: "Montserrat", weight: 800, size: 0.045 * small, color: "#111111", x: pcx, y: 0 }, W, maxW));
    if (img.product) items.push({ id: uid(), kind: "image", src: "product", x: pcx, y: 0, w: 0.32 });
    if (t.productName) items.push(fit(ctx, { id: uid(), kind: "text", text: t.productName, font: "Montserrat", weight: 700, size: 0.032 * small, color: "#111111", x: pcx, y: 0 }, W, maxW));
    if (t.priceTag)
      items.push(fit(ctx, { id: uid(), kind: "text", text: t.priceTag.toUpperCase(), font: "Montserrat", weight: 800, size: 0.025 * small, color: "#FFFFFF", bg: accent, x: pcx, y: 0 }, W, maxW));
    if (t.oldPrice) items.push(fit(ctx, { id: uid(), kind: "text", text: t.oldPrice, font: "Montserrat", weight: 700, size: 0.04 * small, color: "#8A8A8A", strike: true, x: pcx, y: 0 }, W, maxW));
    if (t.newPrice) items.push(fit(ctx, { id: uid(), kind: "text", text: t.newPrice, font: "Montserrat", weight: 800, size: 0.075 * small, color: accent, x: pcx, y: 0 }, W, maxW));
    return stack(ctx, items, W, H, img, 0.5, H * 0.03);
  }
  if (style === "banner_badge") {
    const out: Layer[] = [];
    const bandText = [t.offerTitle, t.offerLine].filter(Boolean).join("\n").toUpperCase();
    if (bandText) {
      out.push({ id: uid(), kind: "rect", x: 0.5, y: 0.8, w: 1, h: 0.115, fill: accent });
      out.push(fit(ctx, { id: uid(), kind: "text", text: bandText, font: "Montserrat", weight: 800, size: 0.045 * small, color: "#FFFFFF", x: 0.5, y: 0.8 }, W, W * 0.9));
    }
    if (t.newPrice) {
      const d = Math.min(0.36, (H * 0.21) / W);
      const cy = 0.06 + (d * W) / H / 2;
      const cx = 1 - 0.04 - d / 2;
      out.push({ id: uid(), kind: "circle", x: cx, y: cy, w: d, fill: "#FFFFFF" });
      const inner: Layer[] = [];
      const maxW = d * W * 0.7;
      if (t.priceTag) inner.push(fit(ctx, { id: uid(), kind: "text", text: t.priceTag.toUpperCase(), font: "Montserrat", weight: 800, size: 0.026, color: accent, x: cx, y: 0 }, W, maxW));
      if (t.oldPrice) inner.push(fit(ctx, { id: uid(), kind: "text", text: t.oldPrice, font: "Montserrat", weight: 700, size: 0.034, color: accent, strike: true, x: cx, y: 0 }, W, maxW));
      inner.push(fit(ctx, { id: uid(), kind: "text", text: t.newPrice, font: "Montserrat", weight: 800, size: 0.06, color: accent, x: cx, y: 0 }, W, maxW * 1.1));
      out.push(...stack(ctx, inner, W, H, img, cy, H * 0.006));
    }
    return out;
  }
  return [];
}

/** Desenha o PNG final do tamanho do formato. */
export async function renderOverlayPng(layers: Layer[], fmt: AdFormatId, img: Images): Promise<Blob> {
  const { W, H } = FORMAT_SIZE[fmt];
  await Promise.all(
    [...new Set(layers.filter((l) => l.kind === "text").map((l) => `${l.weight ?? 700} 40px "${l.font ?? "Montserrat"}"`))].map((f) =>
      document.fonts.load(f).catch(() => undefined),
    ),
  );
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  drawLayers(ctx, layers, W, H, img);
  return new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("Não consegui desenhar o texto."))), "image/png"));
}
