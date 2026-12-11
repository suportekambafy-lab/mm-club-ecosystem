import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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

    // Guarda uma cópia para a página /comercial/candidaturas (bucket privado, sem tabela nova).
    const record: StoredCloserApplication = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      status: "novo",
      name: data.name,
      email: data.email,
      whatsapp: data.whatsapp,
      instagram: data.instagram,
      age: data.age,
      location: data.location,
      experience: data.experience,
      memorableSale: data.memorableSale,
      pressure: data.pressure,
      hours: data.hours,
      valueStrong: data.valueStrong,
      valueGrow: data.valueGrow,
      ambition: data.ambition,
      whyYou: data.whyYou,
    };
    let saved = false;
    try {
      await ensureBucket(supabaseAdmin);
      const { error } = await supabaseAdmin.storage
        .from(BUCKET)
        .upload(objectPath(record), JSON.stringify(record), { contentType: "application/json", upsert: false });
      if (error) throw error;
      saved = true;
    } catch (err) {
      console.error("[closer-application] save failed", err instanceof Error ? err.message : err);
    }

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
      // Se ficou guardada na página, a candidatura não se perde.
      return saved ? { ok: true } : { ok: false, error: "send" };
    }
    return { ok: true };
  });

/* ---------------------- Página de candidaturas (admins) ---------------------- */

const BUCKET = "recruitment";
const FOLDER = "closer";

export const APPLICATION_STATUSES = ["novo", "em_analise", "entrevista", "aprovado", "recusado"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export type StoredCloserApplication = {
  id: string;
  createdAt: string;
  status: ApplicationStatus;
  name: string;
  email: string;
  whatsapp: string;
  instagram: string;
  age: number;
  location: string;
  experience: string;
  memorableSale: string;
  pressure: string;
  hours: string;
  valueStrong: string;
  valueGrow: string;
  ambition: string;
  whyYou: string;
};

/** Nome ordena do mais recente para o mais antigo (prefixo invertido). */
function objectPath(r: { id: string; createdAt: string }): string {
  const inv = String(9_999_999_999_999 - new Date(r.createdAt).getTime()).padStart(13, "0");
  return `${FOLDER}/${inv}_${r.id}.json`;
}

type AdminClient = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

let bucketReady = false;
async function ensureBucket(admin: AdminClient): Promise<void> {
  if (bucketReady) return;
  const { data } = await admin.storage.getBucket(BUCKET);
  if (!data) {
    const { error } = await admin.storage.createBucket(BUCKET, { public: false });
    if (error && !/already exists/i.test(error.message)) throw error;
  }
  bucketReady = true;
}

async function assertAdmin(context: unknown): Promise<void> {
  const ctx = context as {
    supabase: { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown }> };
    userId: string;
  };
  const { data } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" });
  if (!data) throw new Error("Sem permissão.");
  // Candidaturas: só o super admin (como o resto da gestão do Comercial).
  const { hasFullAccessClaims } = await import("@/lib/commercial/super-admin");
  if (!hasFullAccessClaims((context as { claims?: unknown }).claims)) throw new Error("Sem permissão.");
}

export const listCloserApplications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<StoredCloserApplication[]> => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await ensureBucket(supabaseAdmin);
    const { data: files, error } = await supabaseAdmin.storage
      .from(BUCKET)
      .list(FOLDER, { limit: 1000, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error("Não foi possível ler as candidaturas.");
    const names = (files ?? []).filter((f) => f.name.endsWith(".json")).map((f) => f.name);
    const out: StoredCloserApplication[] = [];
    for (let i = 0; i < names.length; i += 20) {
      const batch = await Promise.all(
        names.slice(i, i + 20).map(async (n) => {
          const { data: blob } = await supabaseAdmin.storage.from(BUCKET).download(`${FOLDER}/${n}`);
          if (!blob) return null;
          try {
            return JSON.parse(await blob.text()) as StoredCloserApplication;
          } catch {
            return null;
          }
        }),
      );
      for (const r of batch) if (r) out.push(r);
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  });

export const setCloserApplicationStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ id: z.string().uuid(), createdAt: z.string().datetime(), status: z.enum(APPLICATION_STATUSES) })
      .parse(input),
  )
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = objectPath(data);
    const { data: blob } = await supabaseAdmin.storage.from(BUCKET).download(path);
    if (!blob) throw new Error("Candidatura não encontrada.");
    const record = JSON.parse(await blob.text()) as StoredCloserApplication;
    record.status = data.status;
    const { error } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(path, JSON.stringify(record), { contentType: "application/json", upsert: true });
    if (error) throw new Error("Não foi possível guardar.");
    return { ok: true };
  });
