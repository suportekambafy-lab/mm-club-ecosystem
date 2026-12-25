/**
 * Sequência automática de emails do Workshop Marca Milionária (pedido do victor, 13/12/2026).
 * Corre de 5 em 5 minutos (Vercel Cron). Para cada inscrição vê que email está "na hora"
 * e envia-o uma única vez (email_log kind workshop_seq_N). Sessões de 13/12 ou antes ficam de fora
 * (essas tiveram envio manual); a de 13/12 recebe só os emails 7 a 10. Para desligar: WORKSHOP_SEQ_DISABLED=1 na Vercel.
 */
import { attendedLive } from "./attendance";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { WORKSHOP_SEQ_EMAILS } from "./seq-emails";
import { PRICE_TEST_CHECKOUTS } from "./price-test";
import { checkoutCode, resolveLinks, segmentOf, welcomeAt } from "./segments";
import { loadCheckoutPrices, loadInvestments, loadSegmentLinks } from "./segments.server";
import { WORKSHOP_CHECKOUT_URL, WORKSHOP_REPLAY_URL, WORKSHOP_ROOM_URL } from "./whatsapp-rules";

const FROM = "Victor Muabi <geral@mmclub.pt>";
const FIRST_SESSION = "2026-12-14";
/** Sessão de 13/12 (envio manual dos emails 4–6): entra só nos emails 7 a 10 (sim do victor, 13/12 20:54). */
const OFFER_ONLY_SESSION = "2026-12-13";
/** Links MMpay da oferta: 4q9e2a65 = 297 € (atual), 8hdsbqe6 = 497 € (antigo), m8syez5b = SMS "vagas abertas". Quem pagou qualquer um (ou o do seu orçamento) sai da oferta. */
const CHECKOUT_CODES = ["4q9e2a65", "8hdsbqe6", "m8syez5b"];
const MIN = 60_000;
const H = 60 * MIN;

type Res = { id: string; email: string; full_name: string; session_date: string; session_time: string; session_at: string; created_at: string; attended_at: string | null };

function firstName(full: string | null | undefined): string {
  const f = (full ?? "").trim().split(/\s+/)[0] ?? "";
  if (!f) return "amigo(a)";
  return f.charAt(0).toUpperCase() + f.slice(1).toLowerCase();
}
function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function dataSessao(sessionAt: Date): string {
  return new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Lisbon" }).format(sessionAt);
}

/** Que email (1–10) está na hora para esta inscrição, ou null. */
export function dueEmail(r: Res, now: number, hasGroup: boolean): string[] {
  const start = new Date(r.session_at).getTime();
  const created = new Date(r.created_at).getTime();
  const [hh, mm] = r.session_time.split(":").map(Number);
  const day08 = start - ((hh - 8) * 60 + mm) * MIN; // 08:00 de Lisboa no dia da sessão
  const due: string[] = [];
  const within = (from: number, to: number) => now >= from && now < to;
  if (within(created, start)) due.push(hasGroup ? "1" : "1b");
  if (hasGroup && within(created + 30 * MIN, created + 3 * H) && start - now >= 90 * MIN) due.push("2");
  if (created < day08 && within(day08, day08 + 4 * H) && now < start - 60 * MIN) due.push("3");
  if (within(start - 60 * MIN, start)) due.push("4");
  if (within(start, start + 10 * MIN)) due.push("5");
  if (within(start + 15 * MIN, start + 30 * MIN)) due.push("6");
  if (within(start + 2 * H, start + 12 * H)) due.push("7");
  if (within(day08 + 26 * H, day08 + 36 * H)) due.push("8");
  if (within(day08 + 50 * H, day08 + 60 * H)) due.push("9");
  if (within(day08 + 74 * H, day08 + 84 * H)) due.push("10");
  return due;
}

/** Troca a sala e a gravação normais, escritas nos emails, pelas do grupo de investimento da pessoa. */
export function ownLinks(html: string, l: { roomUrl: string; replayUrl: string }): string {
  if (l.roomUrl === WORKSHOP_ROOM_URL && l.replayUrl === WORKSHOP_REPLAY_URL) return html;
  const mark = "\u0000replay\u0000";
  return html
    .replaceAll(esc(WORKSHOP_REPLAY_URL), mark)
    .replaceAll(WORKSHOP_ROOM_URL, esc(l.roomUrl))
    .replaceAll(mark, esc(l.replayUrl));
}

/** Preço escrito nos emails da oferta: o normal riscado e o do link normal. */
const EMAIL_PRICE = '<span style="text-decoration:line-through;color:#8A8A8A;">997 €</span> <strong>297 €</strong>';
const NORMAL_CENTS = 99_700;

/** Troca o link de pagamento normal pelo do orçamento da pessoa e acerta o preço com o desse link. */
export function ownCheckout(html: string, checkoutUrl: string | null, cents: number | undefined): string {
  if (!checkoutUrl || checkoutUrl === WORKSHOP_CHECKOUT_URL) return html;
  let price = "<strong>um valor especial</strong>";
  if (cents) {
    const euros = new Intl.NumberFormat("pt-PT", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(cents / 100);
    price = cents < NORMAL_CENTS ? EMAIL_PRICE.replace("297 €", `${euros} €`) : `<strong>${euros} €</strong>`;
  }
  return html.replaceAll(WORKSHOP_CHECKOUT_URL, esc(checkoutUrl)).replaceAll(EMAIL_PRICE, price);
}

const OFFER = new Set(["7", "8", "9", "10"]);
/** Emails com as vagas e o link de pagamento: só para quem participou na live. O 7 (gravação) vai para todos. */
const SALES = new Set(["8", "9", "10"]);

export async function runWorkshopSeqTick(opts: { dryRun?: boolean } = {}) {
  if (process.env.WORKSHOP_SEQ_DISABLED === "1") return { ok: true, disabled: true };
  const now = Date.now();
  const { data: rows, error } = await supabaseAdmin
    .from("workshop_reservations" as never)
    .select("id, email, full_name, session_date, session_time, session_at, created_at, attended_at")
    .gte("session_date", OFFER_ONLY_SESSION)
    .gte("session_at", new Date(now - 5 * 24 * H).toISOString())
    .lte("created_at", new Date(now).toISOString())
    .order("created_at", { ascending: true })
    .limit(10000);
  if (error) return { ok: false, error: error.message };
  const list = (rows ?? []) as unknown as Res[];

  // Grupo VIP por sessão (DD/MM)
  const groups = new Map<string, string | null>();
  for (const d of new Set(list.map((r) => r.session_date))) {
    const tag = `${d.slice(8, 10)}/${d.slice(5, 7)}`;
    const { data } = await supabaseAdmin.rpc("get_session_group_link" as never, { _session_tag: tag } as never);
    groups.set(d, typeof data === "string" && data ? data : null);
  }

  // Links próprios de cada grupo de investimento (sem respostas ou sem links, tudo fica como antes)
  const segLinks = await loadSegmentLinks();
  const investments = segLinks.length ? await loadInvestments(list.map((r) => r.id)) : new Map<string, string>();

  const ownCodes = [...new Set([...segLinks.map((l) => l.checkout_url), ...Object.values(PRICE_TEST_CHECKOUTS)].map(checkoutCode).filter((c): c is string => !!c))];
  const prices = await loadCheckoutPrices(ownCodes);

  // Quem já comprou (links MMpay da oferta, incluindo os de cada orçamento)
  const buyers = new Set<string>();
  const { data: links } = await supabaseAdmin.from("mmpay_links").select("id").in("code", [...CHECKOUT_CODES, ...ownCodes]);
  const linkIds = ((links ?? []) as Array<{ id: string }>).map((l) => l.id);
  if (linkIds.length) {
    for (let from = 0; ; from += 1000) {
      const { data: paid } = await supabaseAdmin.from("mmpay_payments").select("id, email").in("link_id", linkIds).eq("status", "paid").order("id").range(from, from + 999);
      for (const p of (paid ?? []) as Array<{ email: string | null }>) if (p.email) buyers.add(p.email.trim().toLowerCase());
      if ((paid ?? []).length < 1000) break;
    }
  }

  // Candidatos (uma vez por email + tipo)
  type Job = { key: string; to: string; ref: string; kind: string; vars: Record<string, string>; roomUrl: string; replayUrl: string; checkoutUrl: string | null };
  const jobs = new Map<string, Job>();
  for (const r of list) {
    const to = (r.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) continue;
    const own = resolveLinks(segLinks, segmentOf(investments.get(r.id)), r.session_date);
    const group = own.groupUrl ?? groups.get(r.session_date) ?? null;
    // O email 1 leva o link do grupo: espera 5 min pela resposta, como o SMS.
    const waiting = now < welcomeAt(r.created_at, investments.has(r.id));
    for (const n of dueEmail(r, now, !!group)) {
      if (waiting && (n === "1" || n === "1b")) continue;
      if (r.session_date < FIRST_SESSION && !OFFER.has(n)) continue;
      if (OFFER.has(n) && buyers.has(to)) continue;
      if (SALES.has(n) && !attendedLive(r.attended_at, r.session_at)) continue;
      const kind = `workshop_seq_${n === "1b" ? "1" : n}`;
      const ref = ["8", "9", "10"].includes(n) ? "oferta" : r.session_date;
      const key = `${kind}|${ref}|${to}`;
      if (jobs.has(key)) continue;
      jobs.set(key, {
        key, to, ref, kind, roomUrl: own.roomUrl, replayUrl: own.replayUrl, checkoutUrl: own.checkoutUrl,
        vars: {
          n,
          primeiro_nome: firstName(r.full_name),
          data_sessao: dataSessao(new Date(r.session_at)),
          horario_sessao: `${r.session_time.replace(":", "h")} (hora de Lisboa)`,
          link_grupo_vip: group ?? "",
        },
      });
    }
  }
  if (jobs.size === 0) return { ok: true, due: 0, sent: 0 };

  // Tirar quem já recebeu
  const kinds = [...new Set([...jobs.values()].map((j) => j.kind))];
  // O Supabase devolve no máximo 1000 linhas por pedido (o .limit maior é ignorado). Antes lia-se só
  // a primeira página e quase toda a gente voltava a receber o mesmo email de 5 em 5 minutos (18/12/2026).
  // Agora lê-se tudo em páginas e, se a leitura falhar, não se envia nada.
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data: logged, error: logErr } = await supabaseAdmin
      .from("email_log")
      .select("id, recipient, kind, ref")
      .in("kind", kinds)
      .eq("status", "sent")
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (logErr) {
      console.error(`[workshop-seq] email_log ilegível, nada enviado: ${logErr.message}`);
      return { ok: false, error: `email_log: ${logErr.message}` };
    }
    const page = (logged ?? []) as Array<{ recipient: string; kind: string; ref: string }>;
    for (const l of page) jobs.delete(`${l.kind}|${l.ref}|${(l.recipient ?? "").toLowerCase()}`);
    if (page.length < PAGE) break;
  }
  const pending = [...jobs.values()];
  const byType: Record<string, number> = {};
  for (const j of pending) byType[j.vars.n] = (byType[j.vars.n] ?? 0) + 1;
  // Travão: numa volta normal saem poucas dezenas. Se aparecerem centenas, algo está errado: não envia nada.
  const MAX_PER_TICK = Number(process.env.WORKSHOP_SEQ_MAX_PER_TICK) || 300;
  if (!opts.dryRun && pending.length > MAX_PER_TICK) {
    console.error(`[workshop-seq] travão: ${pending.length} por enviar (máx. ${MAX_PER_TICK}), nada enviado ${JSON.stringify(byType)}`);
    return { ok: false, error: "too_many_pending", due: pending.length, byType, sent: 0 };
  }
  if (opts.dryRun || pending.length === 0) return { ok: true, due: pending.length, byType, sent: 0, dryRun: !!opts.dryRun };

  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) return { ok: false, error: "missing_resend_key" };
  let sent = 0;
  const errors: string[] = [];
  for (let i = 0; i < pending.length; i += 100) {
    const chunk = pending.slice(i, i + 100);
    const payload = chunk.map((j) => {
      const t = WORKSHOP_SEQ_EMAILS[j.vars.n];
      const fill = (s: string, html: boolean) =>
        s.replace(/\{(primeiro_nome|data_sessao|horario_sessao|link_grupo_vip)\}/g, (_, k: string) => (html ? esc(j.vars[k]) : j.vars[k]));
      return { from: FROM, to: [j.to], reply_to: "geral@mmclub.pt", subject: fill(t.subject, false), html: fill(ownCheckout(ownLinks(t.html, j), j.checkoutUrl, prices.get(checkoutCode(j.checkoutUrl) ?? "")), true) };
    });
    const res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${resendKey}`, "x-mm-access-email": "1" },
      body: JSON.stringify(payload),
    });
    const body = await res.text();
    if (!res.ok || body.includes("safe-mode-")) {
      errors.push(`${res.status}: ${body.slice(0, 300)}`);
      continue;
    }
    sent += chunk.length;
    await supabaseAdmin.from("email_log").insert(
      chunk.map((j) => ({ user_id: null, recipient: j.to, kind: j.kind, ref: j.ref, status: "sent" })) as never,
    );
  }
  console.log(`[workshop-seq] enviados=${sent} ${JSON.stringify(byType)} erros=${errors.length}`);
  return { ok: errors.length === 0, due: pending.length, byType, sent, errors };
}
