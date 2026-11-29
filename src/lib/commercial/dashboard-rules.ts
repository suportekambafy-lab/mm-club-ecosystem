/** Contas do painel do CRM: receita por dia, variação face ao período anterior e funil. */

const lisbonDay = (iso: string | Date) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });

/** Lista de dias (AAAA-MM-DD, Lisboa) entre dois instantes, com o valor de cada um. */
export function bucketByDay(rows: { at: string; cents: number }[], fromIso: string, toIso: string): { day: string; cents: number; n: number }[] {
  const days: { day: string; cents: number; n: number }[] = [];
  const end = lisbonDay(new Date(Date.parse(toIso) - 1));
  for (let t = Date.parse(fromIso) + 12 * 3_600_000; ; t += 86_400_000) {
    const d = lisbonDay(new Date(t));
    if (!days.length || days[days.length - 1].day !== d) days.push({ day: d, cents: 0, n: 0 });
    if (d >= end || days.length > 400) break;
  }
  const idx = new Map(days.map((d, i) => [d.day, i]));
  for (const r of rows) {
    const i = idx.get(lisbonDay(r.at));
    if (i !== undefined) { days[i].cents += r.cents; days[i].n += 1; }
  }
  return days;
}

/** O mesmo intervalo, imediatamente antes. */
export function previousRange(r: { fromIso: string; toIso: string }): { fromIso: string; toIso: string } {
  const len = Date.parse(r.toIso) - Date.parse(r.fromIso);
  return { fromIso: new Date(Date.parse(r.fromIso) - len).toISOString(), toIso: r.fromIso };
}

/** Variação percentual arredondada; null quando não há base de comparação. */
export function deltaPercent(current: number, previous: number): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export type FunnelLead = { status: string; call_booked_at?: string | null; call_outcome?: string | null; contact_outcome?: string | null };

/** Funil: leads → contactados → call marcada → call feita → fechou. Cada etapa conta quem lá chegou. */
export function leadFunnel(leads: FunnelLead[]): { label: string; n: number }[] {
  const real = leads.filter(l => l.status !== "incompleto");
  const contacted = real.filter(l => l.status !== "novo" || l.contact_outcome);
  const booked = real.filter(l => l.call_booked_at || l.status === "call_marcada" || l.status === "fechou");
  const held = real.filter(l => l.call_outcome === "realizada" || l.status === "fechou");
  const won = real.filter(l => l.status === "fechou");
  return [
    { label: "Leads", n: real.length },
    { label: "Contactados", n: contacted.length },
    { label: "Call marcada", n: booked.length },
    { label: "Call feita", n: held.length },
    { label: "Fechou", n: won.length },
  ];
}
