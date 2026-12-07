import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Candidaturas chegam só a esta caixa interna. Nunca se escreve ao candidato a partir daqui. */
export const CLOSER_INBOX = "geral@mmclub.pt";

export const SALES_EXPERIENCE = [
  "Sim, já fechei vendas em call",
  "Sim, mas só vendas presenciais",
  "Não, seria a minha primeira experiência",
] as const;

export const HOURS_PER_DAY = ["Até 4 horas", "4 a 6 horas", "6 a 8 horas", "Mais de 8 horas"] as const;

export const MM_VALUES = ["Disciplina", "Consistência", "Entrega", "Fome de crescer"] as const;

const longText = z.string().trim().min(20).max(4000);

const schema = z.object({
  name: z.string().trim().min(3).max(120),
  email: z.string().trim().email().max(320),
  whatsapp: z.string().trim().min(6).max(40),
  instagram: z.string().trim().min(2).max(120),
  age: z.coerce.number().int().min(16).max(80),
  location: z.string().trim().min(2).max(160),
  experience: z.enum(SALES_EXPERIENCE),
  memorableSale: longText,
  pressure: longText,
  hours: z.enum(HOURS_PER_DAY),
  valueStrong: z.enum(MM_VALUES),
  valueGrow: z.enum(MM_VALUES),
  ambition: longText,
  whyYou: longText,
  /** Honeypot: escondido das pessoas, os robôs preenchem-no. */
  website: z.string().max(500).optional().default(""),
  /** Date.now() quando o formulário foi aberto. */
  startedAt: z.number().int().nonnegative(),
});

export type CloserApplicationInput = z.input<typeof schema>;

const MIN_FILL_MS = 20_000;
const PER_IP_PER_DAY = 3;
const ALL_PER_HOUR = 40;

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

function instagramUrl(handle: string): string | null {
  const h = handle.trim();
  if (/^https?:\/\//i.test(h)) return h;
  const user = h.replace(/^@/, "").replace(/^(www\.)?instagram\.com\//i, "").split(/[/?#\s]/)[0];
  return user ? `https://instagram.com/${user}` : null;
}

function whatsappUrl(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 8 ? `https://wa.me/${digits}` : null;
}

export type CloserApplicationResult = { ok: true } | { ok: false; error: "limit" | "send" };

export const sendCloserApplication = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => schema.parse(input))
  .handler(async ({ data }): Promise<CloserApplicationResult> => {
    // Robôs: fingir que correu bem para não tentarem de novo.
    if (data.website || Date.now() - data.startedAt < MIN_FILL_MS) return { ok: true };

    const { getRequestIP } = await import("@tanstack/react-start/server");
    let ip = "unknown";
    try {
      ip = getRequestIP({ xForwardedFor: true }) ?? "unknown";
    } catch {
      /* sem contexto de pedido */
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ipRef = `ip:${(await sha256(`mm-closer:${ip}`)).slice(0, 32)}`;
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const [byIp, all] = await Promise.all([
      supabaseAdmin
        .from("email_log")
        .select("id", { count: "exact", head: true })
        .eq("kind", "closer_application")
        .eq("ref", ipRef)
        .gte("sent_at", dayAgo),
      supabaseAdmin
        .from("email_log")
        .select("id", { count: "exact", head: true })
        .eq("kind", "closer_application")
        .gte("sent_at", hourAgo),
    ]);
    if ((byIp.count ?? 0) >= PER_IP_PER_DAY || (all.count ?? 0) >= ALL_PER_HOUR) {
      return { ok: false, error: "limit" };
    }

    const when = new Date().toLocaleString("pt-PT", { timeZone: "Europe/Lisbon" });
    const ig = instagramUrl(data.instagram);
    const wa = whatsappUrl(data.whatsapp);
    const link = (href: string | null, text: string) =>
      href ? `<a href="${esc(href)}" style="color:#c9a961;">${esc(text)}</a>` : esc(text);
    const row = (label: string, value: string) =>
      `<tr><td style="padding:6px 14px 6px 0;color:#888;white-space:nowrap;vertical-align:top;">${label}</td><td style="padding:6px 0;color:#e5e5e5;">${value}</td></tr>`;
    const answer = (q: string, a: string) =>
      `<p style="margin:22px 0 6px;color:#c9a961;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;font-weight:700;">${q}</p>
<div style="background:#111;border:1px solid #1f1f1f;border-radius:12px;padding:14px 18px;font-size:15px;line-height:1.6;white-space:pre-wrap;">${esc(a)}</div>`;

    const html = `<!doctype html><html lang="pt"><body style="margin:0;background:#0a0a0a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#e5e5e5;">
<div style="max-width:640px;margin:0 auto;padding:32px 16px;">
<div style="font-size:11px;letter-spacing:0.28em;color:#c9a961;text-transform:uppercase;font-weight:700;">MM · Club · Recrutamento</div>
<h1 style="font-size:22px;margin:16px 0 4px;color:#fff;">Candidatura a Closer · ${esc(data.name)}</h1>
<p style="margin:0 0 20px;color:#888;font-size:13px;">Enviada pelo formulário mmclub.pt/candidatura-closer · ${esc(when)}</p>
<table role="presentation" style="font-size:14px;border-collapse:collapse;margin-bottom:8px;">
${row("Nome", esc(data.name))}
${row("Email", `<a href="mailto:${esc(data.email)}" style="color:#c9a961;">${esc(data.email)}</a>`)}
${row("WhatsApp", link(wa, data.whatsapp))}
${row("Instagram", link(ig, data.instagram))}
${row("Idade", String(data.age))}
${row("País / Cidade", esc(data.location))}
${row("Experiência em vendas", esc(data.experience))}
${row("Horas por dia", esc(data.hours))}
${row("Valor mais forte", esc(data.valueStrong))}
${row("Valor a desenvolver", esc(data.valueGrow))}
</table>
${answer("Uma venda que te marcou e o que aprendeste", data.memorableSale)}
${answer("Como lidas com pressão e metas semanais", data.pressure)}
${answer("O que é, para ti, ter ambição a sério", data.ambition)}
${answer("Porque devemos escolher-te a ti", data.whyYou)}
<p style="margin:24px 0 0;color:#666;font-size:12px;">Responde a este email para responder diretamente a ${esc(data.name)}.</p>
</div></body></html>`;

    const { sendEmail } = await import("@/lib/email.server");
    const res = await sendEmail({
      to: CLOSER_INBOX,
      subject: `[Candidatura Closer] ${data.name} · ${data.experience}`.slice(0, 200),
      html,
      replyTo: data.email,
      kind: "closer_application",
      ref: ipRef,
      // Caixa interna fixa, nunca um aluno: pode sair com o SAFE_MODE ligado.
      deliverInSafeMode: true,
    });

    if (!res.sent) {
      console.error("[closer-application] send failed", res.error ?? (res.skipped ? "skipped" : "unknown"));
      return { ok: false, error: "send" };
    }
    return { ok: true };
  });
