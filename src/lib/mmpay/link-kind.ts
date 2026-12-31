/**
 * Tipo de um link MMpay (victor, 31/12/2026). Ao criar só se pergunta "Pagamento ou Sinal"; num pagamento,
 * é a secção onde se cria (Comercial ou Webinar) que decide o tipo. Cada secção mostra os seus links e os sinais.
 * "sinal" nunca dá acesso ao MM Club, seja qual for o valor. "comercial" e "webinar" só separam as listas:
 * não mudam a quem conta a venda (isso continua a vir do link do lead ou do registo da venda).
 * Módulo puro: seguro para importar no cliente e no servidor.
 */
export const LINK_KINDS = ["comercial", "webinar", "sinal"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

export const LINK_KIND_LABEL: Record<LinkKind, string> = { comercial: "Comercial", webinar: "Webinar", sinal: "Sinal" };

/** Links antigos (ou a base sem a migração 0065) não têm tipo: null. */
export function linkKindOf(row: { link_kind?: string | null }): LinkKind | null {
  return LINK_KINDS.find((k) => k === row.link_kind) ?? null;
}

/** Secção do site onde o link vive. */
export type LinkArea = Exclude<LinkKind, "sinal">;

/** Cada secção vê os seus links; um sinal aparece nas duas. Links antigos sem tipo ficam no Comercial. */
export function linkInArea(kind: LinkKind | null, area: LinkArea): boolean {
  return kind === "sinal" || (kind ?? "comercial") === area;
}

export function validateLinkKind(kind: LinkKind | null | undefined, link: { subscription: boolean; bumpLifetime: boolean }): string | null {
  if (kind !== "sinal") return null;
  if (link.subscription) return "Um sinal é um pagamento único: escolhe Pagamento único.";
  if (link.bumpLifetime) return "Um sinal nunca dá acesso ao MM Club: tira o acesso vitalício do order bump.";
  return null;
}
