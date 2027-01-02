/**
 * "Registar venda" (pedido do Victor, 16/12/2026): toda a equipa do Comercial regista vendas, e a venda puxa
 * sozinha o lead do Kanban para "Fechou" quando o encontra, sem a pessoa ter de o procurar nem confirmar.
 * Aqui ficam as regras de como se reconhece o lead e de quem fica como closer e SDR por omissão.
 */
export type LeadCandidate = { id: string; nome: string | null; email: string | null; whatsapp: string | null; status: string; created_at?: string | null };
export type Buyer = { name: string | null; email: string | null; phone: string | null };
export type LeadPick = { lead: LeadCandidate | null; by: "email" | "phone" | "name" | null; ambiguous: number };

const SMALL = new Set(["de", "da", "do", "das", "dos", "e"]);
export const foldName = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
/** Palavras do nome que contam para comparar (sem "de", "da", "dos"…). */
export const nameTokens = (s: string | null | undefined) => foldName(s).split(" ").filter(t => t.length > 1 && !SMALL.has(t));
const emailKey = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
/** Últimos 9 algarismos, para o mesmo número bater com ou sem indicativo. */
export const phoneKey = (s: string | null | undefined) => { const d = (s ?? "").replace(/\D/g, ""); return d.length >= 9 ? d.slice(-9) : ""; };

/** Leads ainda em aberto vêm primeiro, depois os perdidos; em cada grupo, o mais recente. */
const best = (list: LeadCandidate[]) => [...list].sort((a, b) => Number(a.status === "perdido") - Number(b.status === "perdido") || (b.created_at ?? "").localeCompare(a.created_at ?? ""))[0]!;

/**
 * O lead do Kanban a que esta venda pertence. Email e telefone identificam a pessoa; o nome só serve quando
 * tem pelo menos duas palavras e aponta para um único lead (igual, ou com o mesmo primeiro nome e um nome
 * contido no outro: "João Pedro" e "João Pedro Silva"). Com dois leads possíveis pelo nome não se mexe em nenhum.
 */
export function pickLead(buyer: Buyer, leads: LeadCandidate[]): LeadPick {
  const open = leads.filter(l => l.status !== "fechou" && l.status !== "incompleto");
  const email = emailKey(buyer.email);
  if (email) { const hit = open.filter(l => emailKey(l.email) === email); if (hit.length) return { lead: best(hit), by: "email", ambiguous: 0 }; }
  const phone = phoneKey(buyer.phone);
  if (phone) { const hit = open.filter(l => phoneKey(l.whatsapp) === phone); if (hit.length) return { lead: best(hit), by: "phone", ambiguous: 0 }; }
  const mine = nameTokens(buyer.name);
  if (mine.length < 2) return { lead: null, by: null, ambiguous: 0 };
  const key = mine.join(" ");
  const exact = open.filter(l => nameTokens(l.nome).join(" ") === key);
  const inside = (a: string[], b: string[]) => a.length >= 2 && a[0] === b[0] && a.every(t => b.includes(t));
  const hit = exact.length ? exact : open.filter(l => { const theirs = nameTokens(l.nome); return inside(mine, theirs) || inside(theirs, mine); });
  return hit.length === 1 ? { lead: hit[0]!, by: "name", ambiguous: 0 } : { lead: null, by: null, ambiguous: hit.length };
}

/**
 * Filtros para ir buscar candidatos pelo nome, com as vogais abertas para "Joao" encontrar "João": o lead tem
 * de ter o primeiro nome (first) e pelo menos uma das outras palavras (others). Null quando o nome não chega.
 */
export function nameSearchPatterns(name: string | null | undefined): { first: string; others: string[] } | null {
  const [first, ...rest] = nameTokens(name).map(t => `%${t.replace(/[aeiouc]/g, "_")}%`);
  return first && rest.length ? { first, others: rest.slice(0, 5) } : null;
}

/** Quem fica escolhido ao abrir: o closer e o suporte (recuperação) registam as suas vendas; o SDR entra como SDR. */
export function defaultPeople(me: { id: string | null; closer: boolean; sdr: boolean; support: boolean; full: boolean }): { closerId: string; sdrId: string } {
  if (!me.id || me.full) return { closerId: "", sdrId: "" };
  if (me.sdr) return { closerId: "", sdrId: me.id };
  return { closerId: me.closer || me.support ? me.id : "", sdrId: "" };
}

/** "1 234,50" ou "1234.5" → cêntimos; null quando não é um valor válido. */
export function parseEuros(text: string): number | null {
  const clean = text.replace(/[€\s]/g, "");
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(clean)) return null;
  const n = Number(clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean);
  const cents = Math.round(n * 100);
  return Number.isFinite(n) && cents > 0 && cents <= 10_000_000 ? cents : null;
}

/** Formas de pagamento de uma venda paga por fora do MMpay. */
export const PAY_METHODS = ["Transferência", "MB Way", "Cartão", "Klarna", "Dinheiro", "Outro"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

/**
 * Venda parcelada registada à mão: o total divide-se em prestações iguais (a última acerta os cêntimos na
 * assinatura). Ex.: Loja pronta 500 € em 2 vezes = 250 € agora, 250 € depois. `cycles` 1 é à vista.
 */
export function installmentPlan(totalCents: number, cycles: number): { perCents: number; totalCents: number } {
  if (cycles <= 1) return { perCents: totalCents, totalCents };
  const perCents = Math.round(totalCents / cycles);
  return { perCents, totalCents: perCents * cycles };
}

/**
 * Código da assinatura criada por uma venda registada à mão: liga a assinatura ao lead fechado, que é onde a
 * venda fica guardada. Começa por "manual-", por isso é tratada como assinatura manual (nunca cobra cartão).
 */
export const MANUAL_LEAD_PREFIX = "manual-lead-";
export const manualLeadCode = (leadId: string) => `${MANUAL_LEAD_PREFIX}${leadId}`;
/**
 * Venda paga por fora do MMpay registada no /webinar (Victor, 02/01/2027): fica só numa assinatura manual com este
 * código, sem lead, por isso conta no Webinar como venda direta e nunca no Comercial. À vista é um plano de 1 prestação.
 */
export const WEBINAR_SALE_PREFIX = "manual-webinar-";
export const isWebinarSaleCode = (code: string | null | undefined) => Boolean(code?.startsWith(WEBINAR_SALE_PREFIX));
export const leadOfManualCode = (code: string | null | undefined) => (code?.startsWith(MANUAL_LEAD_PREFIX) ? code.slice(MANUAL_LEAD_PREFIX.length) : null);

/**
 * Quem vende sem ser closer nem SDR é o suporte, em recuperação de vendas (Victor, 16/12/2026): a venda é
 * "Recuperação" dessa pessoa, sem dividir em closer e SDR.
 */
export type StaffKind = "closer" | "sdr" | "suporte";
export const isRecovery = (staff: { id: string; kind?: StaffKind }[], sellerId: string | null | undefined) => Boolean(sellerId && staff.find(p => p.id === sellerId)?.kind === "suporte");

/** Dia escolhido no formulário → instante ao meio-dia UTC (o dia fica o mesmo em Lisboa, no inverno e no verão). */
export function saleDateIso(day: string, now: Date = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const at = new Date(`${day}T12:00:00.000Z`);
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== day) return null;
  if (at.getTime() < Date.UTC(2024, 0, 1) || at.getTime() > now.getTime() + 36 * 3600_000) return null;
  return at.toISOString();
}

/**
 * O registo de ações (admin_action_log) é enorme e só tem índice pela data. Procurar nele por ação e venda sem
 * dizer a data obrigava a base a lê-lo todo: 3 a 8 segundos por pedido (medido a 16/12/2026), e era isto que
 * deixava Vendas, Recorrentes e o Início lentos. As ações do Comercial lidas assim (SDR escolhido à mão, registo
 * de venda, observações) só existem desde 14/12/2026, por isso todas as leituras pedem "desde esta data" e a
 * base usa o índice da data.
 */
export const SALES_LOG_SINCE = "2026-12-14T00:00:00.000Z";

/**
 * Pode esta pessoa da equipa (sem acesso total) pôr um pagamento MMpay no Comercial? (Victor, 17/12/2026)
 * Só quando falou com o cliente antes da compra: o lead do cliente no Kanban é dela (responsável ou quem marcou
 * a call), ou registou um contacto de recuperação com resposta até 30 dias antes do pagamento.
 * Sem isto a venda é direta: antes, um clique em "Pagamentos MMpay por registar" dava-a a quem clicava.
 */
export function canClaimPayment(
  people: string[],
  payment: { paid_at: string | null },
  leads: { responsavel_id: string | null; call_scheduled_by: string | null }[],
  recovery: { outcome: string | null; contacted_by: string | null; contacted_at: string | null }[],
): boolean {
  const who = new Set(people.filter(Boolean));
  if (!who.size) return false;
  if (leads.some(l => (l.responsavel_id && who.has(l.responsavel_id)) || (l.call_scheduled_by && who.has(l.call_scheduled_by)))) return true;
  const paid = payment.paid_at ? Date.parse(payment.paid_at) : NaN;
  if (!Number.isFinite(paid)) return false;
  return recovery.some(c => {
    if (!c.contacted_by || !who.has(c.contacted_by) || c.outcome === "nao_atendeu" || !c.contacted_at) return false;
    const gap = paid - Date.parse(c.contacted_at);
    return gap >= 0 && gap <= 30 * 86_400_000;
  });
}

const lisbonMonth = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" }).slice(0, 7);

/**
 * Uma venda paga pelo MMpay num mês e fechada num mês seguinte conta na data do fecho do lead (saleCountsAt).
 * Essa data de fecho pode ser acertada à mão (Victor, 17/12/2026: paga a 30/11, fica como venda de 1/12), mas só
 * para um dia de um mês DEPOIS do mês do pagamento: no mês do pagamento a regra conta sempre o dia do pagamento,
 * e a data escolhida não teria efeito. `day` é AAAA-MM-DD.
 */
export function canMoveSaleDate(paidAt: string | null | undefined, day: string): boolean {
  if (!paidAt || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(paidAt))) return false;
  return day.slice(0, 7) > lisbonMonth(paidAt);
}

