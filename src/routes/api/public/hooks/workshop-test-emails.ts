/**
 * Envio único dos 10 emails de teste do Workshop Marca Milionária,
 * só para o endereço do victor, para ver como chegam.
 * Só funciona em Preview (nunca em produção) e só com ?enviar=1.
 * O destinatário é fixo: não há maneira de enviar para outra pessoa.
 */
import { createFileRoute } from "@tanstack/react-router";
import { SAFE_MODE_EMAIL_HEADER } from "@/lib/outbound-shim.server";

const TO = "victormuabi20@gmail.com";
const FROM = "Victor Muabi <geral@mmclub.pt>";

export const Route = createFileRoute("/api/public/hooks/workshop-test-emails")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (process.env.VERCEL_ENV !== "preview") {
          return Response.json({ error: "not_found" }, { status: 404 });
        }
        const url = new URL(request.url);
        if (url.searchParams.get("enviar") !== "1") {
          return Response.json({ ok: true, ready: true, to: TO });
        }
        const resendKey = process.env.RESEND_API_KEY;
        const lovableKey = process.env.LOVABLE_API_KEY;
        if (!resendKey) return Response.json({ error: "missing_resend_key" }, { status: 500 });

        const only = Number(url.searchParams.get("n") ?? 0);
        const { WORKSHOP_TEST_EMAILS } = await import("@/lib/workshop/test-emails");
        const results: Array<{ n: number; status: number; body: string }> = [];

        for (let i = 0; i < WORKSHOP_TEST_EMAILS.length; i++) {
          if (only && only !== i + 1) continue;
          const e = WORKSHOP_TEST_EMAILS[i];
          const payload = JSON.stringify({
            from: FROM,
            to: [TO],
            reply_to: "geral@mmclub.pt",
            subject: e.subject,
            html: e.html,
          });
          let res = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${resendKey}`,
              // Destinatário fixo (só o victor): passa o SAFE_MODE como os emails de acesso individuais.
              [SAFE_MODE_EMAIL_HEADER]: "1",
            },
            body: payload,
          });
          if (!res.ok && lovableKey && (res.status === 401 || res.status === 403)) {
            res = await fetch("https://connector-gateway.lovable.dev/resend/emails", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${lovableKey}`,
                "X-Connection-Api-Key": resendKey,
              },
              body: payload,
            });
          }
          results.push({ n: i + 1, status: res.status, body: (await res.text()).slice(0, 200) });
          await new Promise((r) => setTimeout(r, 700));
        }
        return Response.json({ ok: results.every((r) => r.status < 300), to: TO, results });
      },
    },
  },
});
