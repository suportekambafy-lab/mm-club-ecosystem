import { normalizeEmail } from "./commercial-scope-rules";
import { MIN_ACCESS_SALE_CENTS } from "@/lib/mmpay/deposit-rules";
import { foldName, phoneKey } from "./register-sale-rules";

/**
 * Entregas (pedido do victor, 27/12/2026): o que falta fazer por cada cliente que comprou a Loja pronta ou a
 * Mentoria individual. As vendas aparecem sozinhas em "Por começar"; só ficam gravadas quando ele mexe nelas.
 * Uma entrega é uma lista de passos: na loja são etapas, na mentoria são sessões com dia marcado.
 */
export const DELIVERY_SERVICES = ["loja", "mentoria"] as const;
export type DeliveryService = (typeof DELIVERY_SERVICES)[number];
export const SERVICE_LABEL: Record<DeliveryService, string> = { loja: "Loja pronta", mentoria: "Mentoria individual" };

export const STORE_PHASES = ["briefing", "construcao", "revisao"] as const;
export type StorePhase = (typeof STORE_PHASES)[number];

export type DeliveryStep = {
  id: string;
  title: string;
  /** Só na loja: em que coluna está quem ainda não fez este passo. */
  phase?: StorePhase;
  /** Só na mentoria: dia e hora marcados. */
  at: string | null;
  doneAt: string | null;
  notes: string;
};

export type Delivery = {
  id: string;
  service: DeliveryService;
  /** Vendas desta entrega ("mmpay:<id>" ou "lead:<id>"). Vazio quando foi criada à mão sem venda. */
  saleKeys: string[];
  name: string;
  email: string | null;
  phone: string | null;
  boughtAt: string;
  startedAt: string | null;
  dueOn: string | null;
  deliveredAt: string | null;
  /** "Não é uma entrega": sai da página, mas fica gravado para a venda não voltar a aparecer. */
  dismissedAt: string | null;
  link: string;
  notes: string;
  steps: DeliveryStep[];
};

export type DeliverySale = {
  key: string;
  at: string;
  buyer: string | null;
  email: string | null;
  phone: string | null;
  product: string | null;
  cents: number;
  grossCents: number;
  plan: { paid: number; cycles: number | null } | null;
};

/** O que a página recebe: a entrega, a versão gravada (null = ainda não gravada) e as vendas ligadas a ela. */
export type DeliveryView = Delivery & { rev: string | null; sales: DeliverySale[] };

const STORE_TEMPLATE: { id: string; title: string; phase: StorePhase }[] = [
  { id: "contacto", title: "Falar com o cliente e explicar como funciona", phase: "briefing" },
  { id: "briefing", title: "Receber o briefing (nicho, nome, cores, exemplos)", phase: "briefing" },
  { id: "acessos", title: "Receber os acessos (Shopify, domínio, email)", phase: "briefing" },
  { id: "identidade", title: "Logótipo e cores", phase: "construcao" },
  { id: "design", title: "Design e estrutura da loja", phase: "construcao" },
  { id: "produtos", title: "Produtos, preços e páginas", phase: "construcao" },
  { id: "pagamentos", title: "Pagamentos, envios e páginas legais", phase: "construcao" },
  { id: "teste", title: "Fazer uma compra de teste", phase: "revisao" },
  { id: "revisao", title: "Mostrar ao cliente e fazer os acertos", phase: "revisao" },
  { id: "entrega", title: "Entregar a loja e explicar como se usa", phase: "revisao" },
];

const SESSION_TEMPLATE = [
  "Ponto de partida e plano",
  "Nicho e produto",
  "Marca e oferta",
  "Loja",
  "Fornecedor, preços e envios",
  "Criativos",
  "Anúncios",
  "Primeiras vendas e próximos passos",
];

export function templateSteps(service: DeliveryService): DeliveryStep[] {
  const blank = { at: null, doneAt: null, notes: "" };
  return service === "loja"
    ? STORE_TEMPLATE.map((s) => ({ ...s, ...blank }))
    : SESSION_TEMPLATE.map((title, i) => ({ id: `sessao-${i + 1}`, title, ...blank }));
}

/** Que entregas pede este produto, pelo nome. Um pacote "Loja + Mentoria" pede as duas. */
export function servicesOf(product: string | null | undefined): DeliveryService[] {
  const words = foldName(product).split(" ");
  const has = (...options: string[]) => options.some((o) => words.includes(o));
  const out: DeliveryService[] = [];
  if (has("loja", "lojas")) out.push("loja");
  if (has("mentoria", "mentorias")) out.push("mentoria");
  return out;
}

/**
 * Um sinal (10 €, 30 €…) não é uma compra e não abre uma entrega (victor, 27/12/2026). É a mesma fronteira do
 * acesso ao MM Club: abaixo de 197 € é sinal, e também o que tem "Sinal" no nome. Uma venda em prestações conta pelo total, não pela primeira.
 */
export function isDeposit(sale: DeliverySale): boolean {
  if (foldName(sale.product).split(" ").includes("sinal")) return true;
  if (sale.plan && !sale.plan.cycles) return false;
  return Math.max(sale.grossCents, (sale.cents / Math.max(1, sale.plan?.paid ?? 1)) * (sale.plan?.cycles ?? 1)) < MIN_ACCESS_SALE_CENTS;
}

/** O id de uma entrega que nasce de uma venda é sempre o mesmo, para não se gravar duas vezes. */
export const deliveryIdOf = (service: DeliveryService, saleKey: string) => `${service}-${saleKey.replace(":", "-")}`;

const samePerson = (a: { email: string | null; phone: string | null }, b: { email: string | null; phone: string | null }) => {
  const email = normalizeEmail(a.email);
  if (email && email === normalizeEmail(b.email)) return true;
  const phone = phoneKey(a.phone);
  return Boolean(phone && phone === phoneKey(b.phone));
};
const closedAt = (d: Delivery) => d.deliveredAt ?? d.dismissedAt;

function fromSale(service: DeliveryService, sale: DeliverySale): DeliveryView {
  return {
    id: deliveryIdOf(service, sale.key), service, saleKeys: [sale.key], rev: null, sales: [sale],
    name: sale.buyer || sale.email || "Cliente", email: sale.email, phone: sale.phone, boughtAt: sale.at,
    startedAt: null, dueOn: null, deliveredAt: null, dismissedAt: null, link: "", notes: "", steps: templateSteps(service),
  };
}

/**
 * Junta o que está gravado com as vendas. Várias compras da mesma pessoa são uma só entrega; quem volta a
 * comprar depois de a entrega estar concluída tem uma nova. Os sinais nunca abrem uma entrega: só somam ao
 * que já foi pago na entrega dessa pessoa.
 */
export function mergeDeliveries(saved: (Delivery & { rev: string })[], sales: DeliverySale[]): DeliveryView[] {
  const views: DeliveryView[] = saved.map((d) => ({ ...d, sales: [] }));
  const ordered = [...sales].sort((a, b) => a.at.localeCompare(b.at));
  for (const sale of [...ordered.filter((s) => !isDeposit(s)), ...ordered.filter(isDeposit)]) {
    const linked = views.filter((v) => v.saleKeys.includes(sale.key));
    for (const v of linked) v.sales.push(sale);
    for (const service of servicesOf(sale.product)) {
      if (linked.some((v) => v.service === service)) continue;
      const open = views.find((v) => v.service === service && samePerson(v, sale) && (!closedAt(v) || closedAt(v)! >= sale.at));
      if (open) { open.sales.push(sale); open.saleKeys = [...open.saleKeys, sale.key]; }
      else if (!isDeposit(sale)) views.push(fromSale(service, sale));
    }
  }
  // Entregas gravadas quando os sinais ainda entravam sozinhos: saem, a não ser que já haja uma compra a sério.
  const onlyDeposit = (v: DeliveryView) => v.sales.length > 0 && v.sales.every(isDeposit) && v.sales.some((s) => v.id === deliveryIdOf(v.service, s.key));
  return views.filter((v) => !v.dismissedAt && !onlyDeposit(v));
}

export type DeliveryColumn = "por_comecar" | StorePhase | "a_decorrer" | "concluida";
export const COLUMNS: Record<DeliveryService, { key: DeliveryColumn; label: string }[]> = {
  loja: [
    { key: "por_comecar", label: "Por começar" }, { key: "briefing", label: "Briefing" },
    { key: "construcao", label: "Em construção" }, { key: "revisao", label: "Revisão" }, { key: "concluida", label: "Entregue" },
  ],
  mentoria: [
    { key: "por_comecar", label: "Por começar" }, { key: "a_decorrer", label: "Em mentoria" }, { key: "concluida", label: "Concluída" },
  ],
};

export const nextStep = (d: Delivery): DeliveryStep | null => {
  const open = d.steps.filter((s) => !s.doneAt);
  if (d.service === "loja") return open[0] ?? null;
  // Mentoria: a próxima é a que tem o dia mais cedo; sem dias marcados, a primeira por fazer.
  const dated = open.filter((s) => s.at).sort((a, b) => a.at!.localeCompare(b.at!));
  return dated[0] ?? open[0] ?? null;
};

export function columnOf(d: Delivery): DeliveryColumn {
  if (d.deliveredAt) return "concluida";
  if (!d.startedAt) return "por_comecar";
  return d.service === "loja" ? nextStep(d)?.phase ?? "revisao" : "a_decorrer";
}

export function progressOf(d: Delivery): { done: number; total: number; percent: number } {
  const total = d.steps.length;
  const done = d.steps.filter((s) => s.doneAt).length;
  return { done, total, percent: d.deliveredAt ? 100 : total ? Math.round((done / total) * 100) : 0 };
}

export const newStep = (service: DeliveryService, count: number): DeliveryStep => ({
  id: `extra-${crypto.randomUUID().slice(0, 8)}`, title: service === "loja" ? "Novo passo" : `Sessão ${count + 1}`,
  ...(service === "loja" ? { phase: "construcao" as const } : {}), at: null, doneAt: null, notes: "",
});

/** Muda os passos e acerta sozinho o início (primeiro passo feito ou marcado) e a conclusão (todos feitos). */
export function withSteps<T extends Delivery>(d: T, steps: DeliveryStep[], now: string): T {
  const touched = steps.some((s) => s.doneAt || s.at);
  const allDone = steps.length > 0 && steps.every((s) => s.doneAt);
  // Concluída à mão com passos por fazer: só reabre se um passo for desfeito ou acrescentado.
  const doneCount = (list: DeliveryStep[]) => list.filter((s) => s.doneAt).length;
  const reopened = doneCount(steps) < doneCount(d.steps) || steps.length > d.steps.length;
  return { ...d, steps, startedAt: d.startedAt ?? (touched ? now : null), deliveredAt: allDone ? d.deliveredAt ?? now : reopened ? null : d.deliveredAt };
}

export const patchStep = <T extends Delivery>(d: T, id: string, patch: Partial<DeliveryStep>, now: string): T =>
  withSteps(d, d.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)), now);

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const isLate = (d: Delivery, now: Date) => !d.deliveredAt && Boolean(d.dueOn && d.dueOn < localDay(now));

export type AgendaItem = { key: string; deliveryId: string; service: DeliveryService; name: string; what: string; at: string; allDay: boolean; late: boolean };

/** Sessões e prazos dos próximos dias, e o que já devia estar feito. */
export function agenda(list: Delivery[], now: Date, days = 7): AgendaItem[] {
  const today = localDay(now);
  const limit = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
  const out: AgendaItem[] = [];
  for (const d of list) {
    if (d.deliveredAt || d.dismissedAt) continue;
    const base = { deliveryId: d.id, service: d.service, name: d.name };
    if (d.service === "mentoria") for (const [i, s] of d.steps.entries()) {
      if (s.doneAt || !s.at || localDay(new Date(s.at)) > limit) continue;
      out.push({ ...base, key: `${d.id}:${s.id}`, what: `Sessão ${i + 1}: ${s.title}`, at: s.at, allDay: false, late: localDay(new Date(s.at)) < today });
    }
    if (d.dueOn && d.dueOn <= limit) out.push({ ...base, key: `${d.id}:prazo`, what: d.service === "loja" ? "Prazo de entrega da loja" : "Fim da mentoria", at: `${d.dueOn}T23:59:00`, allDay: true, late: d.dueOn < today });
  }
  return out.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

/** Quanto já foi pago nas vendas ligadas. `openCents` > 0 quando ainda falta receber. */
export function paidOf(sales: DeliverySale[]): { cents: number; openCents: number; plan: { paid: number; cycles: number } | null } {
  const cents = sales.reduce((t, s) => t + s.cents, 0);
  const plan = sales.find((s) => s.plan?.cycles && s.plan.paid < s.plan.cycles)?.plan ?? null;
  return { cents, openCents: sales.reduce((t, s) => t + Math.max(0, s.grossCents - s.cents), 0), plan: plan ? { paid: plan.paid, cycles: plan.cycles! } : null };
}
