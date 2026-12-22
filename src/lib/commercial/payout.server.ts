/** Dados para receber e comprovativos. Só para o servidor; quem chama confirma a permissão. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { notReady } from "./commission-terms.server";
import { RECEIPT_BUCKET, type Payout, type Receipt } from "./payout-rules";

const db = supabaseAdmin as any;
/** As ligações para abrir os ficheiros deixam de funcionar ao fim de uma hora. */
const LINK_SECONDS = 3600;

export type ReceiptRow = {
  month_key: string;
  user_id: string;
  path: string;
  name: string;
  uploaded_at: string;
};

async function withLinks(rows: ReceiptRow[]): Promise<(ReceiptRow & Receipt)[]> {
  if (!rows.length) return [];
  const { data } = await db.storage.from(RECEIPT_BUCKET).createSignedUrls(
    rows.map((r) => r.path),
    LINK_SECONDS,
  );
  const urls = new Map(
    ((data ?? []) as { path: string | null; signedUrl: string }[]).map((x) => [
      x.path,
      x.signedUrl,
    ]),
  );
  return rows.map((r) => ({ ...r, uploadedAt: r.uploaded_at, url: urls.get(r.path) || null }));
}

/** De toda a equipa e um mês, ou de uma só pessoa e todos os meses. */
export async function loadPayouts(filter: { monthKey: string } | { userId: string }) {
  const details = db
    .from("commercial_payout_details")
    .select("user_id, method, holder, account, bank, note, updated_at");
  const receipts = db
    .from("commercial_team_receipts")
    .select("month_key, user_id, path, name, uploaded_at");
  const [d, r] = await Promise.all(
    "userId" in filter
      ? [details.eq("user_id", filter.userId), receipts.eq("user_id", filter.userId)]
      : [details.limit(1000), receipts.eq("month_key", filter.monthKey).limit(1000)],
  );
  const failed = d.error ?? r.error;
  if (failed && !notReady(failed))
    throw new Error("Não foi possível carregar os dados para pagar.");
  if (failed) return { ready: false, payouts: {} as Record<string, Payout>, receipts: [] };
  const payouts: Record<string, Payout> = {};
  for (const { user_id, updated_at, ...p } of d.data ?? [])
    payouts[user_id] = { ...p, updatedAt: updated_at };
  return { ready: true, payouts, receipts: await withLinks(r.data ?? []) };
}

/** O Financeiro de uma pessoa: só o que é dela, sem nada da empresa nem dos colegas. */
export async function buildMyMonth(userId: string, monthKey: string) {
  const { buildMonth } = await import("./finance.server");
  const { loadSaleDetails } = await import("./sale-detail.server");
  const [month, mine, paid] = await Promise.all([
    buildMonth(monthKey, { onlyFor: userId }),
    loadPayouts({ userId }),
    db
      .from("commercial_team_payments")
      .select("month_key, total_cents, paid_at")
      .eq("user_id", userId)
      .order("month_key", { ascending: false })
      .limit(120),
  ]);
  if (paid.error && !notReady(paid.error))
    throw new Error("Não foi possível carregar os teus pagamentos.");
  const row = month.rows.find((r) => r.id === userId) ?? null;
  return {
    monthKey,
    rate: month.rate,
    row,
    bonuses: month.bonuses.filter((b) => b.user_id === userId),
    sales: row?.entries.length ? await loadSaleDetails(row.entries.map((e) => e.key)) : {},
    payoutsReady: mine.ready,
    payout: mine.payouts[userId] ?? null,
    payments: (
      (paid.data ?? []) as { month_key: string; total_cents: number; paid_at: string }[]
    ).map((p) => {
      const receipt = mine.receipts.find((r) => r.month_key === p.month_key);
      return {
        monthKey: p.month_key,
        totalCents: p.total_cents,
        paidAt: p.paid_at,
        receipt: receipt ? { name: receipt.name, url: receipt.url } : null,
      };
    }),
  };
}
