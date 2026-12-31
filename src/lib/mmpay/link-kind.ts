/**
 * Tipo de um link MMpay (victor, 31/12/2026): pergunta-se ao criar o link.
 * "sinal" nunca dá acesso ao MM Club, seja qual for o valor. "comercial" e "webinar" só organizam a lista:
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

export function validateLinkKind(kind: LinkKind | null | undefined, link: { subscription: boolean; bumpLifetime: boolean }): string | null {
  if (kind !== "sinal") return null;
  if (link.subscription) return "Um sinal é um pagamento único: escolhe Pagamento único.";
  if (link.bumpLifetime) return "Um sinal nunca dá acesso ao MM Club: tira o acesso vitalício do order bump.";
  return null;
}
