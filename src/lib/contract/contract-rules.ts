/** Contrato de adesão com assinatura (pedido do Victor, 31/12/2026) — regras puras, para a página, o Comercial e o PDF. */
import { z } from "zod";
import { cash } from "@/lib/commercial/finance-format";

/** /contrato/exemplo mostra o contrato com dados inventados e não guarda nem envia nada. */
export const SAMPLE_TOKEN = "exemplo";
export const contractToken = z.union([z.literal(SAMPLE_TOKEN), z.string().regex(/^[0-9a-f]{40}$/)]);

export const ACCESS_LABEL = {
  "3": "3 meses",
  "6": "6 meses",
  "12": "12 meses",
  vitalicio: "Sem data de fim",
} as const;
export type ContractAccess = keyof typeof ACCESS_LABEL;

/** O que é acordado em cada contrato. Vem da venda e o closer confirma antes de enviar. */
export const contractTermsSchema = z.object({
  product: z.string().trim().min(2, "Escreve o programa.").max(160),
  totalCents: z.number().int().min(100, "Escreve o valor total.").max(10_000_000),
  installments: z.number().int().min(1).max(36),
  access: z.enum(["3", "6", "12", "vitalicio"]),
});
export type ContractTerms = z.infer<typeof contractTermsSchema>;

export const signerSchema = z.object({
  name: z
    .string()
    .trim()
    .max(120)
    .refine((n) => /\S{2,}\s+\S{2,}/.test(n), "Escreve o teu nome completo."),
  email: z.string().trim().toLowerCase().email("Escreve um email válido.").max(254),
});

/** Assinatura feita com o dedo ou o rato: traços de pontos, dentro da área onde foi desenhada. */
export const signatureSchema = z
  .object({
    width: z.number().min(50).max(3000),
    height: z.number().min(50).max(3000),
    strokes: z
      .array(
        z
          .array(z.tuple([z.number().finite(), z.number().finite()]))
          .min(1)
          .max(3000),
      )
      .min(1)
      .max(80),
  })
  .refine((s) => s.strokes.reduce((n, l) => n + l.length, 0) <= 8000, "Assinatura demasiado longa.")
  .refine(
    (s) => s.strokes.flat().every(([x, y]) => x >= 0 && y >= 0 && x <= s.width && y <= s.height),
    "Assina dentro do espaço.",
  )
  .refine(signatureIsReal, "Falta a tua assinatura.");
export type Signature = { width: number; height: number; strokes: [number, number][][] };

/** Um toque ou um risco minúsculo não é uma assinatura. */
export function signatureIsReal(s: { width: number; strokes: number[][][] }): boolean {
  let length = 0;
  for (const line of s.strokes)
    for (let i = 1; i < line.length; i++)
      length += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  return length >= Math.min(80, s.width * 0.2);
}

const n = (v: number) => String(Math.round(v * 10) / 10);
/** Um traço como desenho SVG, com as curvas suavizadas. */
export function strokePath(points: number[][]): string {
  const [first, ...rest] = points;
  if (!rest.length) return `M${n(first[0])} ${n(first[1])}l0.1 0`;
  let d = `M${n(first[0])} ${n(first[1])}`;
  for (let i = 0; i < rest.length - 1; i++) {
    const [x, y] = rest[i],
      [nx, ny] = rest[i + 1];
    d += `Q${n(x)} ${n(y)} ${n((x + nx) / 2)} ${n((y + ny) / 2)}`;
  }
  const last = rest[rest.length - 1];
  return `${d}L${n(last[0])} ${n(last[1])}`;
}

/** Só a parte desenhada, para a assinatura ficar sempre bem encostada à linha do PDF. */
export function signatureBox(s: Signature): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const all = s.strokes.flat();
  const xs = all.map((p) => p[0]),
    ys = all.map((p) => p[1]);
  const min = (v: number[]) => v.reduce((a, b) => Math.min(a, b));
  const max = (v: number[]) => v.reduce((a, b) => Math.max(a, b));
  const x = min(xs),
    y = min(ys);
  return { x, y, width: Math.max(1, max(xs) - x), height: Math.max(1, max(ys) - y) };
}

/** Código curto que identifica o contrato, sem letras que se confundem. */
export function contractCode(bytes: Uint8Array): string {
  const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return `MM-${Array.from(bytes.slice(0, 7), (b) => letters[b % letters.length]).join("")}`;
}

export function priceLabel(t: Pick<ContractTerms, "totalCents" | "installments">): string {
  if (t.installments <= 1) return `${cash(t.totalCents)}, num só pagamento`;
  return `${cash(t.totalCents)}, em ${t.installments} prestações`;
}

export const lisbonMoment = (iso: string) => {
  const d = new Date(iso);
  const day = d.toLocaleDateString("pt-PT", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Lisbon",
  });
  const time = d.toLocaleTimeString("pt-PT", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Europe/Lisbon",
  });
  return `${day}, às ${time} (hora de Lisboa)`;
};

/** "iPhone, Safari": de que aparelho veio a assinatura, para se ler no registo. */
export function deviceLabel(ua: string | null | undefined): string {
  if (!ua) return "Não identificado";
  const device = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Macintosh/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Linux"
              : "Outro aparelho";
  const browser = /Instagram/.test(ua)
    ? "Instagram"
    : /EdgA?\/|EdgiOS/.test(ua)
      ? "Edge"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Firefox|FxiOS/.test(ua)
          ? "Firefox"
          : /Chrome|CriOS/.test(ua)
            ? "Chrome"
            : /Safari/.test(ua)
              ? "Safari"
              : "";
  return browser ? `${device}, ${browser}` : device;
}

/** Mensagem pronta para o closer enviar por WhatsApp. */
export function contractMessage(name: string, url: string): string {
  const first = name.trim().split(/\s+/)[0];
  return `Olá${first ? `, ${first}` : ""}! Bem-vindo(a) ao MM Club. Falta só assinares o teu contrato, demora 1 minuto e dá para fazer no telemóvel:\n${url}\nDepois de assinares, recebes a cópia no teu email.`;
}
/** Só o número com indicativo abre a conversa certa; sem ele, o WhatsApp deixa escolher o contacto. */
export function whatsappLink(phone: string | null | undefined, text: string): string {
  const raw = (phone ?? "").trim();
  let digits = raw.replace(/\D/g, "").replace(/^00/, "");
  if (!raw.startsWith("+") && /^9\d{8}$/.test(digits)) digits = `351${digits}`;
  return `https://wa.me/${digits.length >= 10 ? digits : ""}?text=${encodeURIComponent(text)}`;
}
