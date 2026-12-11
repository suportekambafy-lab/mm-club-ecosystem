/**
 * Fecho do dia e registo de contactos (como no CRM de referência), sem tabelas novas:
 * cada contacto registado num lead e cada "fechei o meu dia" ficam no registo de ações (admin_action_log).
 */
export const CONTACT_ACTION = "commercial.contact";
export const DAY_CLOSED_ACTION = "commercial.day_closed";

/** Resultados de contacto em que o lead atendeu ou respondeu. */
export const answeredOutcome = (outcome: unknown) => outcome === "atendeu" || outcome === "respondeu";

export type DayCalls = { calls: number; held: number; noShow: number; pending: number; upcoming: number };
/** O closer só fecha o dia quando todas as calls de hoje que já passaram têm resultado. */
export function canCloseDay(role: "sdr" | "closer", calls: DayCalls): { ok: boolean; reason: string | null } {
  if (role === "closer" && calls.pending > 0) return { ok: false, reason: `Ainda ${calls.pending === 1 ? "tens 1 call" : `tens ${calls.pending} calls`} de hoje sem resultado. Regista o que aconteceu e depois fecha o dia.` };
  return { ok: true, reason: null };
}

/** Dia de Lisboa (AAAA-MM-DD) de um instante. */
export const lisbonDayOf = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
