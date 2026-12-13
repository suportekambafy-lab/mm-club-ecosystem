/**
 * Webhook de saída da NovaWebinar (GlobalStream) → presenças do Workshop Marca Milionária
 * (pedido do victor, 13/12/2026). Marca "Participou" nas reservas por email ou telefone.
 *
 * Auth: NOVAWEBINAR_HOOK_SECRET (Vercel), em ?k=, Authorization: Bearer, x-webhook-secret ou x-secret.
 *   GET  → só confirma que o endereço e o segredo estão certos (para o botão "testar").
 *   POST → JSON (um participante, ou uma lista em participants/attendees/leads/data).
 */
import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";

function authorized(request: Request): boolean {
  const expected = process.env["NOVAWEBINAR_HOOK_SECRET"];
  if (!expected) return false;
  const url = new URL(request.url);
  const provided =
    url.searchParams.get("k") ??
    request.headers.get("x-webhook-secret") ??
    request.headers.get("x-secret") ??
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
    "";
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readBody(request: Request): Promise<unknown> {
  const text = (await request.text()).slice(0, 2_000_000);
  if (!text) return {};
  try { return JSON.parse(text); } catch { /* form-urlencoded */ }
  return Object.fromEntries(new URLSearchParams(text));
}

export const Route = createFileRoute("/api/public/hooks/novawebinar-presencas")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!authorized(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
        return Response.json({ ok: true });
      },
      POST: async ({ request }) => {
        if (!authorized(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
        try {
          const body = await readBody(request);
          const { recordAttendance } = await import("@/lib/workshop/attendance.server");
          const r = await recordAttendance(body);
          console.log(`[novawebinar-presencas] evento=${r.event ?? "-"} pessoas=${r.people} conta=${r.counted} marcadas=${r.marked}`);
          return Response.json({ ok: true, ...r });
        } catch (e) {
          console.error("[novawebinar-presencas]", e instanceof Error ? e.message : "error");
          // 500 para a NovaWebinar tentar outra vez; repetir não duplica nada.
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
