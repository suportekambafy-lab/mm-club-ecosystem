/**
 * PDF dos pagamentos do mês (pedido do Victor, 22/12/2026).
 * Sem `personId`: resumo, equipa, comissões venda a venda e custos fixos.
 * Com `personId`: só o que é dessa pessoa, para lhe poder ser enviado (nada da empresa nem dos colegas),
 * com a conta explicada (percentagem e porquê) e cada venda em detalhe (`sales`, por chave da comissão).
 * Corre no navegador (botão PDF) e no servidor (anexo do email de pagamento).
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { addTo, cash, cashByCurrency, dayLabel, dayOf, monthLabel } from "./finance-format";
import type { financeMonth } from "./finance.functions";
import { MM_ICON_PNG } from "./finance-pdf-logo";
import { lastDayOfMonth, monthCosts } from "./finance-rules";
import { kindLabel, saleStatusLabel, type SaleDetail } from "./sale-detail-rules";

type FinanceMonth = Awaited<ReturnType<typeof financeMonth>>;
type Entry = FinanceMonth["rows"][number]["entries"][number];

const W = 595.28,
  H = 841.89,
  M = 40;
const NAVY = rgb(0.027, 0.129, 0.208),
  GOLD = rgb(0.725, 0.569, 0.357),
  GREY = rgb(0.42, 0.45, 0.5),
  LINE = rgb(0.87, 0.89, 0.91),
  SOFT = rgb(0.955, 0.962, 0.97);

type Column = { title: string; width: number; right?: boolean };
type Cell = { text: string; sub?: string };
const cell = (text: string, sub?: string): Cell => ({ text, sub });
const percent = (bp: number) =>
  `${(bp / 100).toLocaleString("pt-PT", { maximumFractionDigits: 2 })}%`;

const fullDay = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-PT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Europe/Lisbon",
  });

type Sales = Record<string, SaleDetail>;
/** Do mês, só o que o PDF usa: o Financeiro de cada pessoa não traz o resto. */
export type PdfMonth = Pick<
  FinanceMonth,
  "monthKey" | "rate" | "rows" | "bonuses" | "team" | "costs" | "inflow"
>;
export async function financePdf(
  d: PdfMonth,
  personId?: string,
  sales: Sales = {},
): Promise<Uint8Array> {
  const person = personId ? d.rows.find((r) => r.id === personId) : undefined;
  if (personId && !person) throw new Error("Essa pessoa não tem pagamentos neste mês.");
  const rows = person ? [person] : d.rows;
  const bonuses = person ? d.bonuses.filter((b) => b.user_id === person.id) : d.bonuses;
  const doc = await PDFDocument.create();
  const month = monthLabel(d.monthKey);
  const title = person
    ? `Pagamento de ${person.name}`
    : `Pagamentos de ${month.toLocaleLowerCase("pt")}`;
  doc.setTitle(person ? `${title} · ${month}` : title);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  // As letras do PDF não têm emojis nem alguns espaços especiais: o que não existir sai do texto.
  const known = new Set(regular.getCharacterSet());
  const clean = (t: string) =>
    [...t.normalize("NFC").replace(/\s/g, " ")]
      .filter((c) => known.has(c.codePointAt(0)!))
      .join("")
      .trim();
  const fit = (t: string, font: PDFFont, size: number, max: number) => {
    let s = clean(t);
    if (font.widthOfTextAtSize(s, size) <= max) return s;
    while (s && font.widthOfTextAtSize(`${s}…`, size) > max) s = s.slice(0, -1);
    return `${s.trimEnd()}…`;
  };

  let page = doc.addPage([W, H]);
  let y = H - M;
  const newPage = () => {
    page = doc.addPage([W, H]);
    y = H - M;
  };
  const need = (h: number) => {
    if (y - h < M + 20) newPage();
  };
  const text = (
    t: string,
    x: number,
    top: number,
    o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; right?: number } = {},
  ) => {
    const { size = 9, font = regular, color = NAVY } = o;
    const s = clean(t);
    const left = o.right === undefined ? x : o.right - font.widthOfTextAtSize(s, size);
    page.drawText(s, { x: left, y: top, size, font, color });
  };
  const heading = (t: string, keep = 60) => {
    need(keep);
    y -= 14;
    text(t, M, y, { size: 12, font: bold });
    y -= 10;
  };
  const table = (columns: Column[], rows: Cell[][], total?: Cell[]) => {
    const header = () => {
      page.drawRectangle({ x: M, y: y - 18, width: W - 2 * M, height: 18, color: SOFT });
      let x = M;
      for (const c of columns) {
        text(c.title, x + 5, y - 12, {
          size: 8,
          font: bold,
          color: GREY,
          right: c.right ? x + c.width - 5 : undefined,
        });
        x += c.width;
      }
      y -= 18;
    };
    const line = (cells: Cell[], font: PDFFont) => {
      const h = cells.some((c) => c.sub) ? 28 : 19;
      if (y - h < M + 20) {
        newPage();
        header();
      }
      let x = M;
      cells.forEach((c, i) => {
        const { width, right } = columns[i];
        const end = right ? x + width - 5 : undefined;
        text(fit(c.text, font, 9, width - 10), x + 5, y - 13, { font, right: end });
        if (c.sub)
          text(fit(c.sub, regular, 7.5, width - 10), x + 5, y - 23, {
            size: 7.5,
            color: GREY,
            right: end,
          });
        x += width;
      });
      y -= h;
      page.drawLine({
        start: { x: M, y },
        end: { x: W - M, y },
        thickness: 0.5,
        color: LINE,
      });
    };
    need(50);
    header();
    for (const r of rows) line(r, regular);
    if (total) line(total, bold);
    y -= 10;
  };

  /** Texto corrido, partido em linhas à largura da página. */
  const paragraph = (t: string, o: { bullet?: boolean } = {}) => {
    const size = 9.5,
      x = M + (o.bullet ? 12 : 0);
    const lines: string[] = [];
    for (const word of clean(t).split(" ")) {
      const joined = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
      if (lines.length && regular.widthOfTextAtSize(joined, size) <= W - M - x)
        lines[lines.length - 1] = joined;
      else lines.push(word);
    }
    need(lines.length * 14);
    lines.forEach((l, i) => {
      y -= 14;
      if (o.bullet && !i) page.drawCircle({ x: M + 4, y: y + 3.2, size: 1.8, color: GOLD });
      text(l, x, y, { size });
    });
  };

  /* ---------- topo ---------- */
  page.drawRectangle({ x: 0, y: H - 86, width: W, height: 86, color: NAVY });
  page.drawRectangle({ x: 0, y: H - 89, width: W, height: 3, color: GOLD });
  const white = rgb(1, 1, 1);
  page.drawImage(await doc.embedPng(MM_ICON_PNG), { x: M, y: H - 70, width: 52, height: 52 });
  const T = M + 66;
  text("MM Club · Comercial", T, H - 32, { size: 9, color: GOLD, font: bold });
  text(fit(title, bold, 18, 290), T, H - 54, {
    size: 18,
    font: bold,
    color: white,
  });
  const made = new Date().toLocaleString("pt-PT", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Lisbon",
  });
  text(`Emitido a ${made}`, M, H - 32, { size: 8, color: white, right: W - M });
  text(`Dia de pagamento: ${dayLabel(lastDayOfMonth(d.monthKey))}`, M, H - 54, {
    size: 9,
    color: white,
    right: W - M,
  });
  if (person) text(`${month} · ${person.role}`, T, H - 70, { size: 9, color: white });
  y = H - 100;

  /* ---------- totais ---------- */
  const costs = monthCosts(d);
  const fixed: Record<string, number> = {},
    commissions: Record<string, number> = {};
  for (const r of rows) {
    if (r.fixed) addTo(fixed, r.fixed.currency, r.fixed.cents);
    for (const [c, v] of Object.entries(r.commissions)) addTo(commissions, c, v);
  }
  const count = (n: number) => (n ? `${n} ${n === 1 ? "pagamento" : "pagamentos"}` : undefined);
  const personSummary = (p: FinanceMonth["rows"][number]) => {
    /* O valor em destaque. */
    y -= 14;
    page.drawRectangle({ x: M, y: y - 64, width: W - 2 * M, height: 64, color: SOFT });
    page.drawRectangle({ x: M, y: y - 64, width: 3, height: 64, color: GOLD });
    text(p.paidAt ? "Total pago" : "Total a pagar", M + 16, y - 20, { size: 9, color: GREY });
    text(cash(p.totalCents), M + 16, y - 48, { size: 25, font: bold });
    text(p.paidAt ? `Pago a ${fullDay(p.paidAt)}` : "Por pagar", 0, y - 20, {
      size: 9,
      font: bold,
      right: W - M - 16,
    });
    text(`Referente a ${month.toLocaleLowerCase("pt")}`, 0, y - 48, {
      size: 9,
      color: GREY,
      right: W - M - 16,
    });
    y -= 72;
    paragraph(
      `Olá, ${p.name.split(" ")[0]}. Este documento explica o teu pagamento de ${month.toLocaleLowerCase("pt")}: de onde vem cada valor${p.entries.length ? ", que percentagem se aplicou e que vendas contaram" : ""}.`,
    );
    y -= 10;

    /* De que partes é feito o total, sempre em euros. */
    const inReais = (cents: number) =>
      `${cash(cents, "BRL")} a 1 € = R$ ${p.rate.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
    heading("Como chegámos a este valor", 110);
    table(
      [
        { title: "Parcela", width: 130 },
        { title: "De onde vem", width: 275 },
        { title: "Valor", width: 110.28, right: true },
      ],
      [
        ...(p.fixed
          ? [
              [
                cell("Fixo"),
                cell(
                  "Valor fixo do mês",
                  p.fixed.currency === "BRL" ? inReais(p.fixed.cents) : undefined,
                ),
                cell(cash(p.fixedEurCents)),
              ],
            ]
          : []),
        ...(p.commissionCount
          ? [
              [
                cell("Comissões"),
                cell(
                  `A tua percentagem sobre ${count(p.commissionCount)} de clientes`,
                  p.commissions.BRL ? inReais(p.commissions.BRL) : undefined,
                ),
                cell(cash(p.commissionsEurCents)),
              ],
            ]
          : []),
        ...(p.scaleCents
          ? [
              [
                cell("Escala"),
                cell("Prémio do gestor sobre o caixa da equipa"),
                cell(cash(p.scaleCents)),
              ],
            ]
          : []),
        ...(p.bonusCents
          ? [
              [
                cell("Bónus e ajustes"),
                cell("O motivo de cada um está no fim deste documento"),
                cell(cash(p.bonusCents)),
              ],
            ]
          : []),
      ],
      [cell(p.paidAt ? "Total pago" : "Total a pagar"), cell(""), cell(cash(p.totalCents))],
    );
    if (p.changedCents)
      paragraph(
        `Nota: depois de este pagamento ficar marcado, as contas do mês mudaram ${p.changedCents > 0 ? "+" : ""}${cash(p.changedCents)}. As tabelas abaixo mostram as vendas como estão hoje, por isso podem não somar exatamente o valor pago.`,
      );
    if (!p.entries.length) return;

    /* A percentagem e o porquê. */
    const isWeekend = (e: Entry) => e.detail.includes("fim de semana");
    const byRate = new Map<string, Entry[]>();
    for (const e of p.entries) {
      const k = [e.role, e.percentBp, isWeekend(e), e.currency].join("|");
      byRate.set(k, [...(byRate.get(k) ?? []), e]);
    }
    const why = {
      closer: "Vendas em que foste closer",
      sdr: "Vendas em que foste SDR",
      total: "Tudo o que os clientes pagaram no Comercial",
    };
    const sumOf = (list: Entry[], pick: (e: Entry) => number) =>
      list.reduce((t, e) => t + pick(e), 0);
    heading("A tua percentagem", 110);
    table(
      [
        { title: "Porquê", width: 225 },
        { title: "Os clientes pagaram", width: 105, right: true },
        { title: "Percentagem", width: 80, right: true },
        { title: "Ganhaste", width: 105.28, right: true },
      ],
      [...byRate.values()]
        .sort((a, b) => sumOf(b, (e) => e.cents) - sumOf(a, (e) => e.cents))
        .map((list) => [
          cell(
            why[list[0].role],
            `${count(list.length)}${isWeekend(list[0]) ? " · venda ao fim de semana" : ""}`,
          ),
          cell(cash(sumOf(list, (e) => e.baseCents))),
          cell(list[0].percentBp === null ? "Valor fixo" : percent(list[0].percentBp)),
          cell(
            cash(
              sumOf(list, (e) => e.cents),
              list[0].currency,
            ),
          ),
        ]),
      [
        cell("Total"),
        cell(cash(sumOf(p.entries, (e) => e.baseCents))),
        cell(""),
        cell(cashByCurrency(p.entries.reduce((t, e) => addTo(t, e.currency, e.cents), {}))),
      ],
    );
    y += 6;
    if (p.entries.some((e) => e.percentBp !== null))
      paragraph(
        "A conta é sempre a mesma: valor que o cliente pagou × a tua percentagem = a tua comissão. Faz-se venda a venda, arredondada ao cêntimo.",
        { bullet: true },
      );
    if (p.entries.some((e) => e.percentBp === null))
      paragraph("Onde diz “Valor fixo”, ganhas uma quantia certa por venda.", { bullet: true });
    if (p.entries.some(isWeekend))
      paragraph("Nas vendas de fim de semana, a tua percentagem é mais alta.", {
        bullet: true,
      });
    if (p.entries.some((e) => (sales[e.key]?.cycle ?? 1) > 1))
      paragraph(
        `Nas vendas a prestações, ganhas em cada prestação, no mês em que o cliente a paga.${p.entries.some((e) => e.role !== "total") ? " Conta a percentagem do dia em que a venda foi feita." : ""}`,
        { bullet: true },
      );
    y -= 14;
  };
  if (person) {
    personSummary(person);
  } else {
    const sum = (pick: (r: FinanceMonth["rows"][number]) => number) =>
      d.rows.reduce((t, r) => t + pick(r), 0);
    const scale = sum((r) => r.scaleCents);
    const total = sum((r) => r.totalCents);
    const paid = d.rows.reduce((t, r) => t + (r.paidAt ? r.totalCents : 0), 0);
    const cashIn = d.inflow.netCents + d.inflow.recurringCents;
    heading("Resumo");
    table(
      [
        { title: "Descrição", width: 375 },
        { title: "Valor", width: 140.28, right: true },
      ],
      [
        [
          cell("Faturamento bruto (valor total das vendas do mês)"),
          cell(cash(d.inflow.grossCents)),
        ],
        [cell("Faturamento líquido (o que entrou no mês)"), cell(cash(cashIn))],
        [cell("Destes, parcelas pagas (Recorrentes)"), cell(cash(d.inflow.recurringCents))],
        [
          cell(
            scale ? "Fixos, comissões, escala e bónus" : "Fixos, comissões e bónus",
            `Já pago: ${cash(paid)}`,
          ),
          cell(cash(total), `Por pagar: ${cash(total - paid)}`),
        ],
        [cell("Custos fixos"), cell(cash(costs.total))],
      ],
      [cell("Resultado"), cell(cash(cashIn - total - costs.total))],
    );

    const some = (cents: number) => (cents ? cash(cents) : "–");
    heading("Fixos e comissões", 90);
    table(
      [
        { title: "Pessoa", width: scale ? 115 : 168 },
        { title: "Fixo", width: 68, right: true },
        { title: "Comissões", width: 98, right: true },
        ...(scale ? [{ title: "Escala", width: 53, right: true }] : []),
        { title: "Bónus", width: 53, right: true },
        { title: "Total a pagar", width: 70, right: true },
        { title: "Estado", width: 58.28, right: true },
      ],
      d.rows.map((r) => [
        cell(r.name, r.role),
        cell(r.fixed ? cash(r.fixed.cents, r.fixed.currency) : "–"),
        cell(r.commissionCount ? cashByCurrency(r.commissions) : "–", count(r.commissionCount)),
        ...(scale ? [cell(some(r.scaleCents))] : []),
        cell(some(r.bonusCents)),
        cell(cash(r.totalCents)),
        cell(r.paidAt ? "Pago" : "Por pagar", r.paidAt ? dayOf(r.paidAt) : undefined),
      ]),
      [
        cell("Total"),
        cell(cashByCurrency(fixed)),
        cell(cashByCurrency(commissions)),
        ...(scale ? [cell(some(scale))] : []),
        cell(some(sum((r) => r.bonusCents))),
        cell(cash(total)),
        cell(""),
      ],
    );
  }
  if (!person && (fixed.BRL || commissions.BRL)) {
    need(14);
    text(
      `Valores em reais convertidos a 1 € = ${cash(Math.round(d.rate.rates.BRL * 100), "BRL")}; os já pagos usam a cotação do dia do pagamento.`,
      M,
      y - 2,
      { size: 7.5, color: GREY },
    );
    y -= 14;
  }

  /* ---------- cada venda em detalhe (só no PDF de uma pessoa) ---------- */
  const wrap = (parts: string[], size: number, max: number) => {
    const lines: string[] = [];
    for (const part of parts.map(clean)) {
      const joined = lines.length ? `${lines[lines.length - 1]}  ·  ${part}` : part;
      if (lines.length && regular.widthOfTextAtSize(joined, size) <= max)
        lines[lines.length - 1] = joined;
      else lines.push(fit(part, regular, size, max));
    }
    return lines;
  };
  const saleBlock = (e: Entry, s: SaleDetail | undefined) => {
    const inner = W - 2 * M - 20;
    const left =
      s && s.contractCents !== null && s.receivedCents !== null
        ? Math.max(0, s.contractCents - s.receivedCents)
        : null;
    const some = (cents: number | null | undefined) =>
      cents === null || cents === undefined ? "–" : cash(cents);
    const fields: [string, string][] = [
      ["Produto", s?.product ?? (s ? "–" : e.detail)],
      ["Tipo", s ? kindLabel(s) : "–"],
      ["Forma de pagamento", s?.method ?? "–"],
      ["Valor da venda", s?.kind === "assinatura" ? "Sem total definido" : some(s?.contractCents)],
      ["Cliente já pagou", some(s?.receivedCents)],
      ["Falta pagar", s?.status === "cancelled" ? "Cancelada" : some(left)],
    ];
    const ordinal = (n: number) => (s?.kind === "unico" ? "Pagamento" : `${n}.ª`);
    const history = wrap(
      [
        ...(s?.payments ?? []).map(
          (p) => `${ordinal(p.cycle)} ${p.at ? dayOf(p.at) : ""} ${cash(p.cents)}`,
        ),
        ...(s?.nextAt ? [`Próxima cobrança ${dayOf(s.nextAt)}`] : []),
      ],
      8.5,
      inner - 75,
    );
    const which = !s
      ? e.detail
      : s.kind === "unico"
        ? "Pagamento único"
        : `Prestação ${s.cycle}${s.cycles ? ` de ${s.cycles}` : ""}`;
    const notes = [
      e.detail.includes("fim de semana") ? "taxa de fim de semana" : "",
      e.sourceMonth !== d.monthKey
        ? `venda de ${monthLabel(e.sourceMonth).toLocaleLowerCase("pt")}`
        : "",
    ].filter(Boolean);
    const inEuros =
      e.currency === "EUR" || e.percentBp === null
        ? ""
        : `${cash(Math.round((e.baseCents * e.percentBp) / 10000))} = `;
    const sum = `${which}: ${cash(e.baseCents)}${
      e.percentBp === null ? ", valor fixo por venda" : ` × ${percent(e.percentBp)}`
    } = ${inEuros}${cash(e.cents, e.currency)}${notes.length ? ` (${notes.join(", ")})` : ""}`;
    const h = 104 + Math.max(0, history.length - 1) * 11;
    need(h + 8);
    const top = y;
    page.drawRectangle({
      x: M,
      y: top - h,
      width: W - 2 * M,
      height: h,
      borderColor: LINE,
      borderWidth: 0.75,
    });
    page.drawRectangle({ x: M, y: top - 22, width: W - 2 * M, height: 22, color: SOFT });
    const x = M + 10;
    text(dayOf(e.at), x, top - 15, { size: 8.5, color: GREY });
    text(fit(e.label, bold, 10, 265), x + 40, top - 15, { size: 10, font: bold });
    if (s) text(saleStatusLabel(s), 0, top - 15, { size: 8.5, color: GREY, right: W - M - 95 });
    text(cash(e.cents, e.currency), 0, top - 15, { size: 10, font: bold, right: W - M - 10 });
    const col = inner / 3;
    fields.forEach(([name, value], i) => {
      const fx = x + (i % 3) * col,
        fy = top - 34 - Math.floor(i / 3) * 24;
      text(name, fx, fy, { size: 7, color: GREY });
      text(fit(value, regular, 9, col - 10), fx, fy - 11);
    });
    text("Pagamentos", x, top - 83, { size: 8.5, color: GREY });
    (history.length ? history : ["–"]).forEach((l, i) =>
      text(l, x + 75, top - 83 - i * 11, { size: 8.5 }),
    );
    text("A tua comissão", x, top - h + 8, { size: 8.5, color: GREY });
    text(fit(sum, bold, 8.5, inner - 75), x + 75, top - h + 8, { size: 8.5, font: bold });
    y = top - h - 8;
  };
  if (person?.entries.length) {
    const groups: [string, Entry[]][] = (
      [
        ["Pagamento único", (s) => s?.kind === "unico"],
        ["Assinatura em prestações", (s) => s?.kind === "prestacoes"],
        ["Assinatura sem fim definido", (s) => s?.kind === "assinatura"],
        ["Sem detalhe", (s) => !s],
      ] as [string, (s: SaleDetail | undefined) => boolean][]
    ).map(([name, is]) => [name, person.entries.filter((e) => is(sales[e.key]))]);
    const summed = (list: Entry[]) => {
      const t: Record<string, number> = {};
      for (const e of list) addTo(t, e.currency, e.cents);
      return cashByCurrency(t);
    };
    const base = (list: Entry[]) => cash(list.reduce((t, e) => t + e.baseCents, 0));
    heading("Comissões por tipo de venda", 90);
    table(
      [
        { title: "Tipo", width: 215 },
        { title: "Pagamentos", width: 90, right: true },
        { title: "Valor pago pelos clientes", width: 120, right: true },
        { title: "Comissão", width: 90.28, right: true },
      ],
      groups
        .filter(([, list]) => list.length)
        .map(([name, list]) => [
          cell(name),
          cell(String(list.length)),
          cell(base(list)),
          cell(summed(list)),
        ]),
      [
        cell("Total"),
        cell(String(person.entries.length)),
        cell(base(person.entries)),
        cell(summed(person.entries)),
      ],
    );
    heading("Cada venda em detalhe", 150);
    for (const e of person.entries) saleBlock(e, sales[e.key]);
  }

  /* ---------- comissões venda a venda ---------- */
  for (const r of rows) {
    if (person || !r.entries.length) continue;
    heading(`Comissões de ${r.name}`, 90);
    const totals: Record<string, number> = {};
    for (const e of r.entries) addTo(totals, e.currency, e.cents);
    table(
      [
        { title: "Data", width: 45 },
        { title: "Cliente", width: 165 },
        { title: "Descrição", width: 135 },
        { title: "Base", width: 65, right: true },
        { title: "Taxa", width: 40, right: true },
        { title: "Comissão", width: 65.28, right: true },
      ],
      r.entries.map((e) => [
        cell(dayOf(e.at)),
        cell(e.label),
        cell(
          e.detail,
          e.sourceMonth !== d.monthKey
            ? `Venda de ${monthLabel(e.sourceMonth).toLocaleLowerCase("pt")}`
            : undefined,
        ),
        cell(cash(e.baseCents)),
        cell(e.percentBp === null ? "–" : percent(e.percentBp)),
        cell(cash(e.cents, e.currency)),
      ]),
      [cell("Total"), cell(""), cell(""), cell(""), cell(""), cell(cashByCurrency(totals))],
    );
  }

  /* ---------- bónus e custos ---------- */
  if (bonuses.length) {
    const name = (id: string) =>
      d.rows.find((r) => r.id === id)?.name ?? d.team.find((p) => p.id === id)?.name ?? "Membro";
    heading("Bónus e ajustes");
    table(
      [
        { title: "Pessoa", width: 150 },
        { title: "Motivo", width: 275 },
        { title: "Valor", width: 90.28, right: true },
      ],
      bonuses.map((b) => [
        cell(name(b.user_id)),
        cell(b.note || (b.amount_cents > 0 ? "Bónus" : "Desconto")),
        cell(cash(b.amount_cents)),
      ]),
    );
  }
  if (!person && costs.active.length) {
    heading("Custos fixos");
    table(
      [
        { title: "Custo", width: 175 },
        { title: "Categoria", width: 160 },
        { title: "Valor", width: 100, right: true },
        { title: "Por mês (€)", width: 80.28, right: true },
      ],
      costs.active.map((c) => [
        cell(c.name),
        cell(c.category),
        cell(`${cash(c.amount_cents, c.currency)}/${c.period === "ano" ? "ano" : "mês"}`),
        cell(c.eur === null ? "Sem cotação" : cash(c.eur)),
      ]),
      [cell("Total"), cell(""), cell(""), cell(cash(costs.total))],
    );
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    page = p;
    text(`${person ? `${title} · ${month}` : title} · Confidencial`, M, 24, {
      size: 7.5,
      color: GREY,
    });
    text(`Página ${i + 1} de ${pages.length}`, M, 24, { size: 7.5, color: GREY, right: W - M });
  });
  return doc.save();
}

/** "pagamento-luna-barboza-2026-12.pdf" */
export function financePdfName(monthKey: string, person?: string): string {
  if (person === undefined) return `pagamentos-${monthKey}.pdf`;
  const who = person
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `pagamento-${who || "pessoa"}-${monthKey}.pdf`;
}

export async function downloadFinancePdf(d: PdfMonth, personId?: string, sales?: Sales) {
  const bytes = await financePdf(d, personId, sales);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = financePdfName(
    d.monthKey,
    personId && (d.rows.find((r) => r.id === personId)?.name ?? ""),
  );
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
