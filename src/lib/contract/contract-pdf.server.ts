/** PDF do contrato assinado: identidade do MM Club, texto que a pessoa viu, as duas assinaturas e o registo da assinatura. */
import fontkit from "@pdf-lib/fontkit";
import { LineCapStyle, PDFDocument, degrees, rgb, type PDFFont } from "pdf-lib";
import { MM_ICON_PNG } from "@/lib/commercial/finance-pdf-logo";
import { JAKARTA_BOLD, JAKARTA_REGULAR, NOTO_WIDE, SERIF_ITALIC } from "./contract-fonts.server";
import {
  ACCESS_LABEL,
  deviceLabel,
  lisbonMoment,
  priceLabel,
  signatureBox,
  strokePath,
  type ContractTerms,
  type Signature,
} from "./contract-rules";
import { COMPANY, type ContractDoc, type ContractItem } from "./contract-text";
import { VICTOR_SIGNATURE } from "./victor-signature";

export type SignedContract = {
  code: string;
  terms: ContractTerms;
  doc: ContractDoc;
  name: string;
  email: string;
  signature: Signature;
  signedAt: string;
  ip: string | null;
  userAgent: string | null;
  fingerprint: string;
  sample?: boolean;
};

const W = 595.28,
  H = 841.89,
  M = 54;
const NAVY = rgb(0.027, 0.129, 0.208),
  GOLD = rgb(0.725, 0.569, 0.357),
  GREY = rgb(0.38, 0.42, 0.47),
  LINE = rgb(0.86, 0.88, 0.9),
  SOFT = rgb(0.968, 0.962, 0.95),
  WHITE = rgb(1, 1, 1);
const SIZE = 9.5,
  LEAD = 14.5,
  BOTTOM = 62;

export async function contractPdf(c: SignedContract): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`Contrato de adesão ao MM Club · ${c.name}`);
  doc.setSubject(c.code);
  doc.setAuthor("MM Club");
  doc.setLanguage("pt-PT");
  const font = (b64: string) => doc.embedFont(Buffer.from(b64, "base64"));
  const [regular, bold, serif, wide] = await Promise.all([
    font(JAKARTA_REGULAR),
    font(JAKARTA_BOLD),
    font(SERIF_ITALIC),
    font(NOTO_WIDE),
  ]);
  const known = new Set(regular.getCharacterSet());
  const wideKnown = new Set(wide.getCharacterSet());
  /** Um nome em cirílico ou grego sai com a letra de reserva, em vez de perder caracteres no contrato. */
  const pick = (t: string, f: PDFFont): { t: string; f: PDFFont } => {
    const chars = [...t.normalize("NFC").replace(/\s/g, " ")];
    const has = (set: Set<number>) => (ch: string) => set.has(ch.codePointAt(0)!);
    if (chars.every(has(known))) return { t: chars.join(""), f };
    return { t: chars.filter(has(wideKnown)).join(""), f: wide };
  };
  const wrap = (raw: string, face: PDFFont, size: number, max: number, first = 0): string[] => {
    const { t, f } = pick(raw, face);
    const lines: string[] = [""];
    const room = () => max - (lines.length === 1 ? first : 0);
    for (let word of t.split(" ")) {
      const last = lines[lines.length - 1];
      const joined = last ? `${last} ${word}` : word;
      if (f.widthOfTextAtSize(joined, size) <= room()) {
        lines[lines.length - 1] = joined;
        continue;
      }
      if (last) lines.push("");
      // Uma palavra mais larga do que a linha (um email comprido) parte-se.
      while (f.widthOfTextAtSize(word, size) > max) {
        let cut = word.length;
        while (cut > 1 && f.widthOfTextAtSize(word.slice(0, cut), size) > max) cut--;
        lines[lines.length - 1] = word.slice(0, cut);
        lines.push("");
        word = word.slice(cut);
      }
      lines[lines.length - 1] = word;
    }
    return lines;
  };

  let page = doc.addPage([W, H]);
  let y = H;
  const newPage = () => {
    page = doc.addPage([W, H]);
    y = H - M;
  };
  const need = (h: number) => {
    if (y - h < BOTTOM) newPage();
  };
  const text = (raw: string, x: number, top: number, face = regular, size = SIZE, color = NAVY) => {
    const { t, f } = pick(raw, face);
    page.drawText(t, { x, y: top, size, font: f, color });
  };
  const rule = (x1: number, x2: number, at: number, color = LINE) =>
    page.drawLine({ start: { x: x1, y: at }, end: { x: x2, y: at }, thickness: 0.7, color });

  /* ---------- topo ---------- */
  page.drawRectangle({ x: 0, y: H - 148, width: W, height: 148, color: NAVY });
  page.drawRectangle({ x: 0, y: H - 151, width: W, height: 3, color: GOLD });
  const icon = await doc.embedPng(MM_ICON_PNG);
  page.drawImage(icon, { x: M - 6, y: H - 74, width: 46, height: 46 });
  text("MM Club", M + 48, H - 55, bold, 12, WHITE);
  const codeW = bold.widthOfTextAtSize(c.code, 9.5);
  text(c.code, W - M - codeW, H - 55, bold, 9.5, GOLD);
  text("Contrato de", M, H - 118, bold, 25, WHITE);
  text("adesão", M + bold.widthOfTextAtSize("Contrato de ", 25), H - 118, serif, 32, GOLD);
  y = H - 151 - 26;

  for (const l of wrap(c.doc.intro, regular, SIZE, W - 2 * M)) {
    text(l, M, y);
    y -= LEAD;
  }
  y -= 10;

  /* ---------- partes e condições ---------- */
  const rows: [string, string][] = [
    ["Aluno", `${c.name}, ${c.email}`],
    [
      "MM Club",
      `${COMPANY.name}, ${COMPANY.detail}, que opera o MM Club, representada por ${COMPANY.representative}. Contacto: ${COMPANY.email}`,
    ],
    ["Oferta", c.terms.product],
    ["Valor total", priceLabel(c.terms)],
    ["Acesso", ACCESS_LABEL[c.terms.access]],
    ["Assinado a", lisbonMoment(c.signedAt)],
  ];
  const labelW = 78,
    boxPad = 16;
  const laid = rows.map(
    ([k, v]) => [k, wrap(v, regular, SIZE, W - 2 * M - 2 * boxPad - labelW)] as const,
  );
  const boxH = laid.reduce((h, [, l]) => h + l.length * 13.5 + 8, 0) + 2 * boxPad - 8;
  page.drawRectangle({ x: M, y: y - boxH, width: W - 2 * M, height: boxH, color: SOFT });
  page.drawRectangle({ x: M, y: y - boxH, width: 2.5, height: boxH, color: GOLD });
  let by = y - boxPad - 8;
  for (const [k, lines] of laid) {
    text(k, M + boxPad, by, bold);
    for (const l of lines) {
      text(l, M + boxPad + labelW, by);
      by -= 13.5;
    }
    by -= 8;
  }
  y -= boxH + 12;

  /* ---------- texto ---------- */
  const item = (it: ContractItem) => {
    const indent = it.n || it.bullet ? 24 : 0;
    const x = M + indent,
      max = W - M - x;
    const lead = it.lead ? `${it.lead} ` : "";
    const leadW = lead ? bold.widthOfTextAtSize(lead, SIZE) : 0;
    const lines = wrap(it.text, regular, SIZE, max, leadW);
    // Nunca deixar uma só linha do parágrafo no fundo da página.
    need(Math.min(lines.length, 2) * LEAD);
    lines.forEach((l, i) => {
      need(LEAD);
      y -= LEAD;
      if (!i) {
        if (it.n) text(it.n, M, y, bold, SIZE, GOLD);
        if (it.bullet) page.drawCircle({ x: M + 14, y: y + 3.2, size: 1.7, color: GOLD });
        if (lead) text(lead, x, y, bold);
      }
      text(l, x + (i ? 0 : leadW), y);
    });
    y -= 4.5;
  };
  for (const s of c.doc.sections) {
    need(74);
    y -= 30;
    text(s.title, M, y, bold, 12.5);
    y -= 5;
    s.items.forEach(item);
  }

  /* ---------- assinaturas (sempre juntas na mesma página) ---------- */
  need(330);
  y -= 32;
  text("Assinaturas", M, y, bold, 12.5);
  const colW = (W - 2 * M - 30) / 2,
    x2 = M + colW + 30;
  const lineY = y - 112;
  const place = (box: { width: number; height: number }) => {
    const s = Math.min((colW - 24) / box.width, 66 / box.height);
    return { s, top: lineY + 6 + box.height * s };
  };
  const mm = place(VICTOR_SIGNATURE);
  page.drawSvgPath(VICTOR_SIGNATURE.path, { x: M + 6, y: mm.top, scale: mm.s, color: NAVY });
  const box = signatureBox(c.signature);
  const own = place(box);
  for (const st of c.signature.strokes) {
    const pts = st.map(([px, py]) => [(px - box.x) * own.s, (py - box.y) * own.s]);
    page.drawSvgPath(strokePath(pts), {
      x: x2 + 6,
      y: own.top,
      borderColor: NAVY,
      borderWidth: 1.4,
      borderLineCap: LineCapStyle.Round,
    });
  }
  const sign = (x: number, name: string, sub: string) => {
    rule(x, x + colW, lineY, NAVY);
    let at = lineY - 16;
    for (const l of wrap(name, bold, 10, colW)) {
      text(l, x, at, bold, 10);
      at -= 13;
    }
    for (const l of wrap(sub, regular, 8.5, colW)) {
      text(l, x, at, regular, 8.5, GREY);
      at -= 12;
    }
    return at;
  };
  y = Math.min(
    sign(M, COMPANY.representative, `Pelo MM Club (${COMPANY.name})`),
    sign(x2, c.name, "Aluno"),
  );
  y -= 14;

  /* ---------- registo da assinatura ---------- */
  const log: [string, string][] = [
    ["Data e hora", lisbonMoment(c.signedAt)],
    ["Email", c.email],
    ["Endereço IP", c.ip ?? "Não identificado"],
    ["Aparelho", deviceLabel(c.userAgent)],
    ["Código", c.code],
    ["Impressão digital", c.fingerprint],
  ];
  const logLines = log.map(([k, v]) => [k, wrap(v, regular, 8, W - 2 * M - 32 - 92)] as const);
  const logH = 44 + logLines.reduce((h, [, l]) => h + l.length * 12 + 2, 0);
  need(logH);
  page.drawRectangle({
    x: M,
    y: y - logH,
    width: W - 2 * M,
    height: logH,
    borderColor: LINE,
    borderWidth: 0.8,
  });
  text("Registo da assinatura do Aluno", M + 16, y - 20, bold, 9);
  let ly = y - 38;
  for (const [k, lines] of logLines) {
    text(k, M + 16, ly, regular, 8, GREY);
    for (const l of lines) {
      text(l, M + 16 + 92, ly, regular, 8);
      ly -= 12;
    }
    ly -= 2;
  }

  /* ---------- rodapé ---------- */
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: 44 }, end: { x: W - M, y: 44 }, thickness: 0.6, color: LINE });
    const foot = (t: string, right = false) =>
      p.drawText(t, {
        x: right ? W - M - regular.widthOfTextAtSize(t, 7.5) : M,
        y: 30,
        size: 7.5,
        font: regular,
        color: GREY,
      });
    foot(`MM Club · Contrato ${c.code}`);
    foot(`Página ${i + 1} de ${pages.length}`, true);
    if (c.sample)
      p.drawText("EXEMPLO SEM VALOR", {
        x: 105,
        y: 230,
        size: 52,
        font: bold,
        color: GOLD,
        opacity: 0.16,
        rotate: degrees(45),
      });
  });
  return doc.save();
}

export const contractPdfName = (c: { code: string }) => `contrato-mm-club-${c.code}.pdf`;
