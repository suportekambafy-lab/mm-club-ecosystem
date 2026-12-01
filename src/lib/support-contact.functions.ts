import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** The only address this form ever writes to. Members never receive anything from it. */
export const SUPPORT_INBOX = "geral@mmclub.pt";

export const SUPPORT_TOPICS = [
  "Acesso à conta",
  "Pagamentos e faturas",
  "Cancelamento ou reembolso",
  "Aulas e conteúdos",
  "Ferramentas e MM Studio",
  "Outro assunto",
] as const;

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(320),
  phone: z.string().trim().max(40).optional().default(""),
  topic: z.enum(SUPPORT_TOPICS),
  message: z.string().trim().min(10).max(5000),
  /** Honeypot: hidden from people, bots fill it. */
  website: z.string().max(500).optional().default(""),
  /** Date.now() when the form was shown. */
  startedAt: z.number().int().nonnegative(),
});

const MIN_FILL_MS = 3_000;
const PER_IP_PER_HOUR = 5;
const ALL_PER_HOUR = 60;

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export type SupportContactResult = { ok: true } | { ok: false; error: "limit" | "send" };

export const sendSupportContact = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => schema.parse(input))
  .handler(async ({ data }): Promise<SupportContactResult> => {
    // Bots: pretend it worked so they don't retry.
    if (data.website || Date.now() - data.startedAt < MIN_FILL_MS) return { ok: true };

    const { getRequest, getRequestIP } = await import("@tanstack/react-start/server");
    let ip = "unknown";
    let userAgent = "";
    try {
      ip = getRequestIP({ xForwardedFor: true }) ?? "unknown";
      userAgent = getRequest()?.headers.get("user-agent") ?? "";
    } catch {
      /* no request context */
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ipRef = `ip:${(await sha256(`mm-support:${ip}`)).slice(0, 32)}`;
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const [byIp, all] = await Promise.all([
      supabaseAdmin
        .from("email_log")
        .select("id", { count: "exact", head: true })
        .eq("kind", "support_contact")
        .eq("ref", ipRef)
        .gte("sent_at", since),
      supabaseAdmin
        .from("email_log")
        .select("id", { count: "exact", head: true })
        .eq("kind", "support_contact")
        .gte("sent_at", since),
    ]);
    if ((byIp.count ?? 0) >= PER_IP_PER_HOUR || (all.count ?? 0) >= ALL_PER_HOUR) {
      return { ok: false, error: "limit" };
    }

    const when = new Date().toLocaleString("pt-PT", { timeZone: "Europe/Lisbon" });
    const row = (label: string, value: string) =>
      value
        ? `<tr><td style="padding:6px 12px 6px 0;color:#888;white-space:nowrap;vertical-align:top;">${label}</td><td style="padding:6px 0;color:#e5e5e5;">${value}</td></tr>`
        : "";
    const html = `<!doctype html><html lang="pt"><body style="margin:0;background:#0a0a0a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#e5e5e5;">
<div style="max-width:600px;margin:0 auto;padding:32px 16px;">
<div style="font-size:11px;letter-spacing:0.28em;color:#c9a961;text-transform:uppercase;font-weight:700;">MM · Club · Suporte</div>
<h1 style="font-size:20px;margin:16px 0 4px;color:#fff;">${esc(data.topic)}</h1>
<p style="margin:0 0 20px;color:#888;font-size:13px;">Mensagem enviada pelo formulário mmclub.pt/suporte · ${esc(when)}</p>
<table role="presentation" style="font-size:14px;border-collapse:collapse;margin-bottom:20px;">
${row("Nome", esc(data.name))}
${row("Email", `<a href="mailto:${esc(data.email)}" style="color:#c9a961;">${esc(data.email)}</a>`)}
${row("Telemóvel", esc(data.phone))}
</table>
<div style="background:#111;border:1px solid #1f1f1f;border-radius:12px;padding:16px 20px;font-size:15px;line-height:1.6;white-space:pre-wrap;">${esc(data.message)}</div>
<p style="margin:20px 0 0;color:#666;font-size:12px;">Responde a este email para responder diretamente a ${esc(data.name)}.</p>
</div></body></html>`;

    const { sendEmail } = await import("@/lib/email.server");
    const res = await sendEmail({
      to: SUPPORT_INBOX,
      subject: `[Suporte] ${data.topic} · ${data.name}`.slice(0, 200),
      html,
      replyTo: data.email,
      kind: "support_contact",
      ref: ipRef,
      // Fixed internal inbox only, never a member: safe to deliver while SAFE_MODE holds bulk email.
      deliverInSafeMode: true,
    });

    if (!res.sent) {
      console.error("[support-contact] send failed", res.error ?? (res.skipped ? "skipped" : "unknown"), userAgent.slice(0, 80));
      return { ok: false, error: "send" };
    }
    return { ok: true };
  });
