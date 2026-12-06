/** Produtos do MM Club. O E-commerce vem com a assinatura; os extras pagam-se à parte. */
export type ClubProductId = "ecommerce" | "infoprodutos" | "ia" | "cod";

export interface ClubProduct {
  id: ClubProductId;
  name: string;
  tagline: string;
  /** Acesso necessário; null = incluído no MM Club. */
  feature: string | null;
  priceEur: number | null;
  checkoutCode: string | null;
  /** Ainda não abriu: aparece com "Em breve" e não se pode escolher. */
  soon?: boolean;
}

export const CLUB_PRODUCTS: ClubProduct[] = [
  { id: "ecommerce", name: "MM Club E-commerce", tagline: "Marca, loja, COD, fornecedores e tráfego.", feature: null, priceEur: null, checkoutCode: null },
  { id: "infoprodutos", name: "MM Club Infoprodutos", tagline: "Lançamentos, afiliados e social media.", feature: null, priceEur: null, checkoutCode: null },
  { id: "ia", name: "MM Club IA", tagline: "Inteligência artificial e automações para negócios.", feature: null, priceEur: null, checkoutCode: null, soon: true },
  { id: "cod", name: "MM Club Cash on Delivery", tagline: "Marca Milionária: loja e vendas com pagamento na entrega.", feature: null, priceEur: null, checkoutCode: null },
];

const COURSE_PRODUCT: Record<string, ClubProductId> = {
  "start-como-afiliado": "infoprodutos",
  "lncamentos-4-em-1": "infoprodutos",
  "nova-era-do-social-media": "infoprodutos",
  "marca-milionaria": "cod",
};

export function productOfCourse(course: { id: string; product?: ClubProductId | undefined }): ClubProductId {
  if (course.product) return course.product;
  for (const [base, p] of Object.entries(COURSE_PRODUCT)) {
    if (course.id === base || course.id.endsWith(`--${base}`)) return p;
  }
  return "ecommerce";
}

export function clubProduct(id: ClubProductId): ClubProduct {
  return CLUB_PRODUCTS.find((p) => p.id === id) ?? CLUB_PRODUCTS[0]!;
}

export function isProductUnlocked(id: ClubProductId, owned: ReadonlySet<string>, isStaff: boolean): boolean {
  const p = clubProduct(id);
  return !p.feature || isStaff || owned.has(p.feature);
}

/* ---------- Ordem dos clubes ----------
 * Pedido do victor (06/12/2026): os outros clubes só abrem depois de o membro
 * concluir o MM Club E-commerce. Quem compra o Legacy ia parar ao Cash on
 * Delivery e ficava confuso. A equipa (admins) fica isenta.
 */
export const GATE_PRODUCT: ClubProductId = "ecommerce";
/** victor escolheu (06/12): bloquear para todos, mesmo quem já tinha começado outro clube. */
export const KEEP_STARTED_CLUBS = false;

type GateLesson = { id: string };
type GateCourse = {
  id: string;
  product?: ClubProductId;
  status?: string;
  releaseAt?: string;
  modules?: { lessons: GateLesson[] }[];
};

/** Curso base: as cópias "founder--x--curso" contam como o mesmo curso. */
export function baseCourseId(id: string): string {
  const i = id.lastIndexOf("--");
  return i >= 0 ? id.slice(i + 2) : id;
}

function lessonsOf(course: GateCourse): string[] {
  return (course.modules ?? []).flatMap((m) => (m.lessons ?? []).map((l) => l.id));
}

function released(course: GateCourse, now: Date): boolean {
  if (course.status === "coming-soon") return false;
  if (!course.releaseAt) return true;
  const t = new Date(course.releaseAt).getTime();
  return Number.isNaN(t) || t <= now.getTime();
}

/** Curso concluído = todas as aulas marcadas como concluídas. */
export function isCourseComplete(course: GateCourse, completed: ReadonlySet<string> | undefined): boolean {
  const ids = lessonsOf(course);
  return ids.length > 0 && ids.every((id) => completed?.has(id));
}

export interface GateStatus {
  /** O E-commerce está concluído (ou ainda não tem cursos abertos). */
  done: boolean;
  /** Aulas concluídas / aulas no total, no E-commerce. */
  lessonsDone: number;
  lessonsTotal: number;
}

/** Estado do E-commerce para este membro. */
export function gateStatus(
  courses: GateCourse[],
  completedByCourse: ReadonlyMap<string, ReadonlySet<string>>,
  now: Date = new Date(),
): GateStatus {
  const groups = new Map<string, GateCourse[]>();
  for (const c of courses) {
    if (productOfCourse(c) !== GATE_PRODUCT || !released(c, now) || lessonsOf(c).length === 0) continue;
    const base = baseCourseId(c.id);
    groups.set(base, [...(groups.get(base) ?? []), c]);
  }
  let done = true;
  let lessonsDone = 0;
  let lessonsTotal = 0;
  for (const group of groups.values()) {
    // Numa cópia do mesmo curso, conta a que vai mais adiantada.
    let best = { done: 0, total: 0, complete: false };
    for (const c of group) {
      const ids = lessonsOf(c);
      const set = completedByCourse.get(c.id);
      const n = ids.filter((id) => set?.has(id)).length;
      const complete = isCourseComplete(c, set);
      if (complete || (!best.complete && n / ids.length > (best.total ? best.done / best.total : -1))) {
        best = { done: n, total: ids.length, complete };
      }
    }
    if (!best.complete) done = false;
    lessonsDone += best.done;
    lessonsTotal += best.total;
  }
  return { done, lessonsDone, lessonsTotal };
}

/** O clube está trancado até o membro concluir o E-commerce? */
export function isProductGated(
  id: ClubProductId,
  opts: { isStaff: boolean; gateDone: boolean; startedProducts?: ReadonlySet<ClubProductId> },
): boolean {
  if (id === GATE_PRODUCT || opts.isStaff || opts.gateDone) return false;
  if (KEEP_STARTED_CLUBS && opts.startedProducts?.has(id)) return false;
  return true;
}
