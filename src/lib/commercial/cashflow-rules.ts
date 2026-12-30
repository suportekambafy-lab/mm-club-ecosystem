/**
 * Caixa dos recorrentes num período (pedido do Victor, 11/12/2026): o que entrou e o que é suposto entrar
 * de prestações, separando as vendas do próprio período das vendas de meses anteriores.
 * Conta-se pela data de início do plano (o primeiro pagamento): "anterior" = começou antes do período.
 */
export type CashSub = { id: string; startedAt: string | null; status: string; nextChargeAt: string | null; amountCents: number; totalCycles: number | null; chargesCount: number };
export type CashCharge = { subscriptionId: string; at: string; cents: number; cycle: number };
/** `older`: a venda é de antes do período (recorrente antigo). */
export type CashItem = { subscriptionId: string; kind: "recebida" | "prevista" | "atraso"; at: string | null; cents: number; cycle: number; older: boolean };

export function recurringCashflow(subs: CashSub[], charges: CashCharge[], fromIso: string, toIso: string) {
  const byId = new Map(subs.map(s => [s.id, s]));
  const older = (s: CashSub) => Boolean(s.startedAt && s.startedAt < fromIso);
  const t = { receivedOlderCents: 0, receivedSameCents: 0, pendingOlderCents: 0, pendingSameCents: 0, overdueOlderCents: 0 };
  const items: CashItem[] = [];
  // Prestações (da segunda em diante) que entraram no período.
  for (const c of charges) {
    const s = byId.get(c.subscriptionId);
    if (!s || c.cycle <= 1 || c.at < fromIso || c.at >= toIso) continue;
    if (older(s)) t.receivedOlderCents += c.cents; else t.receivedSameCents += c.cents;
    items.push({ subscriptionId: s.id, kind: "recebida", at: c.at, cents: c.cents, cycle: c.cycle, older: older(s) });
  }
  for (const s of subs) {
    const left = s.totalCycles == null || s.chargesCount < s.totalCycles;
    if (!left) continue;
    // Cobrança marcada para dentro do período e ainda por entrar.
    if (s.status === "active" && s.nextChargeAt && s.nextChargeAt >= fromIso && s.nextChargeAt < toIso) {
      if (older(s)) t.pendingOlderCents += s.amountCents; else t.pendingSameCents += s.amountCents;
      items.push({ subscriptionId: s.id, kind: "prevista", at: s.nextChargeAt, cents: s.amountCents, cycle: s.chargesCount + 1, older: older(s) });
    }
    // Em atraso: devia ter entrado e não entrou. Conta como previsto enquanto não for resolvida.
    if (s.status === "past_due" && older(s)) { t.overdueOlderCents += s.amountCents; items.push({ subscriptionId: s.id, kind: "atraso", at: s.nextChargeAt, cents: s.amountCents, cycle: s.chargesCount + 1, older: true }); }
  }
  items.sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""));
  return { ...t, expectedOlderCents: t.receivedOlderCents + t.pendingOlderCents + t.overdueOlderCents, items };
}
