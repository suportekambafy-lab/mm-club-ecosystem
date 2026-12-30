/** Ajustar no /webinar se uma venda é do Comercial: o que tem de mudar entre o estado gravado e o escolhido. */
type Scope = { commercial: boolean; closerId: string; sdrId: string };
export type ScopeChange = "register" | "people" | "direct" | null;

export function scopeChange(saved: Scope, next: Scope): ScopeChange {
  if (!next.commercial) return saved.commercial ? "direct" : null;
  if (!saved.commercial) return "register";
  return saved.closerId !== next.closerId || saved.sdrId !== next.sdrId ? "people" : null;
}

/** Intervalo de um segundo que contém a venda (a base guarda microssegundos, o filtro só aceita milissegundos). */
export function saleMoment(at: string): { fromIso: string; toIso: string } {
  const t = new Date(at).getTime();
  return { fromIso: new Date(t).toISOString(), toIso: new Date(t + 1000).toISOString() };
}
