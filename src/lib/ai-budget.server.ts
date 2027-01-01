/**
 * AI spend guard: alerts the team when an AI provider runs out of balance, and an optional
 * monthly spending cap for the MM Studio tools.
 *
 * Env (all optional):
 *   AI_ALERT_EMAIL          inbox for alerts (default geral@mmclub.pt)
 *   AI_MONTHLY_BUDGET_EUR   monthly cap in euros for MM Studio jobs; unset = no cap
 *   AI_EUR_PER_CREDIT       estimated provider cost of one Studio credit (default 0.004 €;
 *                           Kling O3 swap: 600 credits ≈ 2,40 € at fal.ai)
 *   AI_FAL_LOW_BALANCE_USD  daily check warns below this fal.ai balance (default 20)
 *
 * Alerts go only to the team's own inbox, never to members, so they are delivered even in SAFE_MODE.
 * Server-only.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { classifyOpenAiOutage } from "./ai-failure";

const ALERT_KIND = "ai_alert" as const;
const DEFAULT_EUR_PER_CREDIT = 0.004;

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : undefined;
}

function num(name: string, fallback: number | null): number | null {
  const raw = env(name);
  if (!raw) return fallback;
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function alertInbox(): string {
  return env("AI_ALERT_EMAIL") ?? "geral@mmclub.pt";
}

export function eurPerCredit(): number {
  return num("AI_EUR_PER_CREDIT", DEFAULT_EUR_PER_CREDIT) ?? DEFAULT_EUR_PER_CREDIT;
}

export function monthlyBudgetEur(): number | null {
  const n = num("AI_MONTHLY_BUDGET_EUR", null);
  return n && n > 0 ? n : null;
}

const eur = (v: number) => `${v.toLocaleString("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

function monthKey(d = new Date()): string {
  return d.toISOString().slice(0, 7);
}

/** Sends one alert to the team inbox, at most once per `ref` within `hours` (or ever, with hours = null). */
export async function sendAiAlert(ref: string, subject: string, lines: string[], hours: number | null): Promise<boolean> {
  try {
    let q = supabaseAdmin.from("email_log").select("id").eq("kind", ALERT_KIND).eq("ref", ref).eq("status", "sent");
    if (hours !== null) q = q.gte("sent_at", new Date(Date.now() - hours * 3600_000).toISOString());
    const { data: recent } = await q.limit(1);
    if (recent && recent.length > 0) return false;

    const when = new Date().toLocaleString("pt-PT", { timeZone: "Europe/Lisbon" });
    const html = `<!doctype html><html lang="pt"><body style="margin:0;background:#0a0a0a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#e5e5e5;">
<div style="max-width:600px;margin:0 auto;padding:32px 16px;">
<div style="font-size:11px;letter-spacing:0.28em;color:#c9a961;text-transform:uppercase;font-weight:700;">MM · Club · Alerta de IA</div>
<h1 style="font-size:20px;margin:16px 0 4px;color:#fff;">${subject}</h1>
<p style="margin:0 0 20px;color:#888;font-size:13px;">${when}</p>
${lines.map((l) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;">${l}</p>`).join("\n")}
</div></body></html>`;

    const { sendEmail } = await import("@/lib/email.server");
    const res = await sendEmail({
      to: alertInbox(),
      subject: `[Alerta IA] ${subject}`.slice(0, 200),
      html,
      kind: ALERT_KIND,
      ref,
      // Fixed internal inbox, never a member.
      deliverInSafeMode: true,
    });
    if (!res.sent) console.error("[ai-budget] alert not sent", ref, res.error ?? "skipped");
    return res.sent;
  } catch (e) {
    console.error("[ai-budget] alert failed", ref, e instanceof Error ? e.message : "error");
    return false;
  }
}

// ---------- provider problems (seen by the outbound shim) ----------

export type AiProvider = "fal" | "openai" | "gemini";
export type AiProblem = "no_balance" | "bad_key";

const PROVIDER_LABEL: Record<AiProvider, string> = {
  fal: "fal.ai (vídeos: trocar pessoa, vozes, legendas)",
  openai: "OpenAI (imagens, fotos, MM Inteligence)",
  gemini: "Gemini (vídeos do MM Studio)",
};

const PROVIDER_BILLING_URL: Record<AiProvider, string> = {
  fal: "https://fal.ai/dashboard/billing",
  openai: "https://platform.openai.com/settings/organization/billing/overview",
  gemini: "https://aistudio.google.com/usage",
};

/**
 * Classifies a failed AI response. Only looks at error statuses; returns null for normal errors
 * (bad input, content filter, short rate limits).
 */
export function classifyAiFailure(provider: AiProvider, status: number, body: string): AiProblem | null {
  const text = body.slice(0, 4000).toLowerCase();
  if (provider === "fal") {
    if (status === 402) return "no_balance";
    if (/exhausted balance|insufficient (balance|funds|credits)|user is locked|account is locked|top up|billing/.test(text)) return "no_balance";
    if (status === 401) return "bad_key";
    if (status === 403) return "no_balance";
    return null;
  }
  if (provider === "openai") return classifyOpenAiOutage(status, body);
  // gemini
  if (/billing|prepay|credits? (are )?depleted|insufficient (balance|credits)/.test(text)) return "no_balance";
  if (/api_key_invalid|api key not valid|api key expired/.test(text)) return "bad_key";
  return null;
}

/** Fire-and-forget: emails the team (once every 6 h per provider and problem). */
export function reportAiProblem(provider: AiProvider, problem: AiProblem, status: number): void {
  const label = PROVIDER_LABEL[provider];
  const subject =
    problem === "no_balance" ? `Sem saldo no ${provider === "fal" ? "fal.ai" : provider === "openai" ? "OpenAI" : "Gemini"}` : `Chave recusada pelo ${provider === "fal" ? "fal.ai" : provider === "openai" ? "OpenAI" : "Gemini"}`;
  const lines =
    problem === "no_balance"
      ? [
          `O fornecedor <b>${label}</b> recusou um pedido por falta de saldo ou de limite de gasto (código ${status}).`,
          provider === "openai"
            ? "As conversas (MM Inteligence, suporte) passam sozinhas para o Gemini. As imagens e a chamada de voz continuam a dar erro até carregar saldo; os créditos dos alunos são devolvidos."
            : "Enquanto não carregar saldo, os alunos veem um erro nesta ferramenta. Os créditos deles são devolvidos quando a ferramenta falha.",
          `Carregar saldo: <a href="${PROVIDER_BILLING_URL[provider]}" style="color:#c9a961;">${PROVIDER_BILLING_URL[provider]}</a>`,
        ]
      : [
          `O fornecedor <b>${label}</b> recusou a chave de API do site (código ${status}).`,
          "Normalmente acontece depois de trocar ou apagar uma chave. É preciso pôr a chave nova na Vercel.",
        ];
  void sendAiAlert(`provider:${provider}:${problem}`, subject, lines, 6);
}

// ---------- monthly cap ----------

let spendCache: { month: string; at: number; credits: number } | null = null;

/** Net Studio credits spent by everyone this calendar month (UTC): spends minus refunds. */
export async function monthSpentCredits(): Promise<number> {
  const month = monthKey();
  if (spendCache && spendCache.month === month && Date.now() - spendCache.at < 60_000) return spendCache.credits;
  const start = `${month}-01T00:00:00Z`;
  let net = 0;
  for (let page = 0; page < 200; page++) {
    const { data, error } = await supabaseAdmin
      .from("mm_studio_credit_ledger")
      .select("delta")
      .gte("created_at", start)
      .or("delta.lt.0,reason.ilike.%refund%,reason.ilike.%failed%")
      .order("created_at")
      .range(page * 1000, page * 1000 + 999);
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as { delta: number }[]) net -= Number(r.delta) || 0;
    if (!data || data.length < 1000) break;
  }
  const credits = Math.max(0, net);
  spendCache = { month, at: Date.now(), credits };
  return credits;
}

export type AiBudgetStatus = { budgetEur: number | null; spentEur: number; spentCredits: number; month: string };

export async function aiBudgetStatus(): Promise<AiBudgetStatus> {
  const credits = await monthSpentCredits();
  return { budgetEur: monthlyBudgetEur(), spentEur: credits * eurPerCredit(), spentCredits: credits, month: monthKey() };
}

export const AI_PAUSED_MESSAGE =
  "As ferramentas de IA estão em pausa por uns tempos. Tenta mais tarde (não gastaste créditos).";

/**
 * Call before charging Studio credits for a job. Throws a member-friendly error (no credits spent)
 * when the job would take this month's estimated spend over AI_MONTHLY_BUDGET_EUR, and emails the team
 * at 80 % and 100 %. With no cap configured it does nothing. If the spend can't be read, the job goes ahead.
 */
export async function assertAiBudget(costCredits: number): Promise<void> {
  const budget = monthlyBudgetEur();
  if (!budget) return;
  let spent: number;
  try {
    spent = await monthSpentCredits();
  } catch (e) {
    console.error("[ai-budget] spend not readable, letting the job run:", e instanceof Error ? e.message : "error");
    return;
  }
  const rate = eurPerCredit();
  const before = spent * rate;
  const after = (spent + Math.max(0, costCredits)) * rate;
  const month = monthKey();

  if (after > budget) {
    console.warn(`[ai-budget] cap reached: ${before.toFixed(2)} of ${budget} EUR (${month})`);
    void sendAiAlert(`budget:100:${month}`, "Limite mensal de IA atingido", [
      `Este mês as ferramentas do MM Studio já gastaram cerca de <b>${eur(before)}</b> de um limite de <b>${eur(budget)}</b>.`,
      "Os novos pedidos dos alunos (imagens, vídeos, logos, miniaturas, avatares, trocar pessoa) estão em pausa até ao dia 1 do próximo mês. Ninguém perde créditos.",
      "Para continuar já, aumente o valor AI_MONTHLY_BUDGET_EUR na Vercel.",
    ], null);
    throw new Error(AI_PAUSED_MESSAGE);
  }
  if (after >= budget * 0.8) {
    // Once per month (the email log dedupes by ref).
    void sendAiAlert(`budget:80:${month}`, "80% do limite mensal de IA", [
      `Este mês as ferramentas do MM Studio já gastaram cerca de <b>${eur(after)}</b> de um limite de <b>${eur(budget)}</b>.`,
      "Quando chegar a 100%, os novos pedidos ficam em pausa até ao dia 1 do próximo mês.",
    ], null);
  }
}

// ---------- daily balance check ----------

export type FalBalance = { ok: true; balance: number; currency: string } | { ok: false; reason: string };

export async function fetchFalBalance(): Promise<FalBalance> {
  const key = env("FAL_KEY");
  if (!key) return { ok: false, reason: "FAL_KEY em falta" };
  const res = await fetch("https://api.fal.ai/v1/account/billing?expand=credits", {
    headers: { Authorization: `Key ${key}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) return { ok: false, reason: `fal.ai respondeu ${res.status}` };
  const json = (await res.json().catch(() => null)) as { credits?: { current_balance?: number; currency?: string } } | null;
  const bal = json?.credits?.current_balance;
  if (typeof bal !== "number") return { ok: false, reason: "resposta sem saldo" };
  return { ok: true, balance: bal, currency: json?.credits?.currency ?? "USD" };
}

/** Run once a day: warns when fal.ai is low, and reports this month's Studio spend. */
export async function dailyAiCheck(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  const low = num("AI_FAL_LOW_BALANCE_USD", 20) ?? 20;
  const fal = await fetchFalBalance().catch((e) => ({ ok: false as const, reason: e instanceof Error ? e.message : "erro" }));
  out.fal = fal;
  if (fal.ok && fal.balance < low) {
    out.falAlert = await sendAiAlert("fal:low", `Saldo baixo no fal.ai: ${fal.balance.toFixed(2)} ${fal.currency}`, [
      `O saldo no fal.ai está em <b>${fal.balance.toFixed(2)} ${fal.currency}</b> (aviso abaixo de ${low} ${fal.currency}).`,
      "Quando acabar, a troca de pessoa, as vozes e as legendas dos vídeos deixam de funcionar.",
      `Carregar saldo: <a href="${PROVIDER_BILLING_URL.fal}" style="color:#c9a961;">${PROVIDER_BILLING_URL.fal}</a>`,
    ], 20);
  }
  try {
    const status = await aiBudgetStatus();
    out.budget = status;
    if (status.budgetEur && status.spentEur >= status.budgetEur * 0.8) await assertAiBudget(0).catch(() => undefined);
  } catch (e) {
    out.budget = { error: e instanceof Error ? e.message : "erro" };
  }
  return out;
}
