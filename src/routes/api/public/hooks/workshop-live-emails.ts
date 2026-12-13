/**
 * Emails 4, 5 e 6 do Workshop Marca Milionária para os inscritos de uma sessão
 * (pedido do victor, 13/12/2026). Disparo manual, um email de cada vez:
 *   ?k=<token>&acao=contar|teste|enviar&n=4|5|6[&sessao=AAAA-MM-DD]
 * - contar: só diz quantas pessoas recebem (nada é enviado)
 * - teste: envia só para o victor
 * - enviar: envia aos inscritos da sessão (sem duplicados; quem já recebeu esse email fica de fora)
 * Só responde no endereço *.vercel.app da deployment (protegido pela Vercel), nunca em mmclub.pt.
 */
import { createFileRoute } from "@tanstack/react-router";

const TOKEN = "7uCz0MVq45F7EYLqHHALeoO";
const TEST_TO = "victormuabi20@gmail.com";
const FROM = "Victor Muabi <geral@mmclub.pt>";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function lisbonToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());
}
function firstName(full: string | null | undefined): string {
  const f = (full ?? "").trim().split(/\s+/)[0] ?? "";
  if (!f) return "amigo(a)";
  return f.charAt(0).toUpperCase() + f.slice(1).toLowerCase();
}
function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export const Route = createFileRoute("/api/public/hooks/workshop-live-emails")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        if (!url.hostname.endsWith(".vercel.app") || url.searchParams.get("k") !== TOKEN) {
          return Response.json({ error: "not_found" }, { status: 404 });
        }
        const acao = url.searchParams.get("acao") ?? "contar";
        if (acao === "seq") {
          const { runWorkshopSeqTick } = await import("@/lib/workshop/seq-tick.server");
          return Response.json(await runWorkshopSeqTick({ dryRun: true }));
        }
        const n = Number(url.searchParams.get("n") ?? 0);
        const sessao = url.searchParams.get("sessao") ?? lisbonToday();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(sessao)) return Response.json({ error: "sessao" }, { status: 400 });

        const { WORKSHOP_LIVE_EMAILS } = await import("@/lib/workshop/live-emails");
        const tpl = WORKSHOP_LIVE_EMAILS.find((e) => e.n === n);
        if (!tpl) return Response.json({ error: "n tem de ser 4, 5 ou 6" }, { status: 400 });
        const kind = `workshop_live_${n}`;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: rows, error } = await supabaseAdmin
          .from("workshop_reservations" as never)
          .select("email, full_name, created_at")
          .eq("session_date", sessao)
          .order("created_at", { ascending: true })
          .limit(5000);
        if (error) return Response.json({ error: "reservas", detail: error.message }, { status: 500 });

        const byEmail = new Map<string, string>();
        let invalid = 0;
        for (const r of (rows ?? []) as Array<{ email: string; full_name: string }>) {
          const e = (r.email ?? "").trim().toLowerCase();
          if (!EMAIL_RE.test(e)) { invalid++; continue; }
          if (!byEmail.has(e)) byEmail.set(e, r.full_name);
        }

        const { data: logged } = await supabaseAdmin
          .from("email_log")
          .select("recipient")
          .eq("kind", kind)
          .eq("ref", sessao)
          .eq("status", "sent")
          .limit(10000);
        const already = new Set(((logged ?? []) as Array<{ recipient: string }>).map((l) => (l.recipient ?? "").toLowerCase()));
        const pending = [...byEmail.entries()].filter(([e]) => !already.has(e));

        const summary = { sessao, n, reservas: rows?.length ?? 0, unicos: byEmail.size, invalidos: invalid, ja_enviados: already.size, por_enviar: pending.length, assunto: tpl.subject };
        if (acao === "contar") return Response.json({ ok: true, ...summary });

        const resendKey = process.env.RESEND_API_KEY;
        if (!resendKey) return Response.json({ error: "missing_resend_key" }, { status: 500 });
        const build = (to: string, name: string) => {
          const nome = esc(name);
          return {
            from: FROM,
            to: [to],
            reply_to: "geral@mmclub.pt",
            subject: tpl.subject.replaceAll("{primeiro_nome}", name),
            html: tpl.html.replaceAll("{primeiro_nome}", nome),
          };
        };
        const post = (path: string, body: unknown) =>
          fetch(`https://api.resend.com${path}`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${resendKey}`,
              "x-mm-access-email": "1",
            },
            body: JSON.stringify(body),
          });

        if (acao === "teste") {
          const res = await post("/emails", build(TEST_TO, "Victor"));
          return Response.json({ ok: res.ok, teste: TEST_TO, status: res.status, body: (await res.text()).slice(0, 200), ...summary });
        }
        if (acao !== "enviar") return Response.json({ error: "acao" }, { status: 400 });

        let sent = 0;
        const errors: string[] = [];
        for (let i = 0; i < pending.length; i += 100) {
          const chunk = pending.slice(i, i + 100);
          const res = await post("/emails/batch", chunk.map(([e, name]) => build(e, firstName(name))));
          const body = await res.text();
          if (!res.ok || body.includes("safe-mode-")) {
            errors.push(`${res.status}: ${body.slice(0, 300)}`);
            continue;
          }
          sent += chunk.length;
          await supabaseAdmin.from("email_log").insert(
            chunk.map(([e]) => ({ user_id: null, recipient: e, kind, ref: sessao, status: "sent" })) as never,
          );
          await new Promise((r) => setTimeout(r, 600));
        }
        console.log(`[workshop-live-emails] n=${n} sessao=${sessao} enviados=${sent} erros=${errors.length}`);
        return Response.json({ ok: errors.length === 0, enviados: sent, erros: errors, ...summary });
      },
    },
  },
});
