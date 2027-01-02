import { MCP_PATH, SCOPE, bearerUser } from "./oauth.server";
import { revenueSummary, summaryRange } from "./revenue-summary";

/** Servidor MCP mínimo (HTTP, sem sessão): uma só ferramenta, que só lê. */
const TOOL = {
  name: "resumo_faturamento",
  title: "Faturamento do MM Club",
  description:
    "Faturamento do MM Club (todas as vendas, em euros): hoje, ontem, mês atual com a meta, mês anterior, últimos 14 dias e as últimas 5 vendas (produto e valor, sem dados de clientes). Só leitura.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  annotations: {
    title: "Faturamento do MM Club",
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
};

async function summary() {
  const now = new Date();
  const range = summaryRange(now);
  const { loadAllSales } = await import("@/lib/commercial/commercial-month.server");
  const { readGoals } = await import("@/lib/commercial/webinar-goal.functions");
  const { monthlyWindow } = await import("@/lib/commercial/goal-rules");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [all, goals] = await Promise.all([
    loadAllSales(range.fromIso, range.toIso, "names"),
    readGoals(supabaseAdmin),
  ]);
  return revenueSummary(all, goals[monthlyWindow(now).monthKey] ?? 0, now);
}

export async function handleMcp(
  request: Request,
  load: () => Promise<unknown> = summary,
): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  if (!bearerUser(request)) {
    const { origin } = new URL(request.url);
    return Response.json(
      { error: "invalid_token" },
      {
        status: 401,
        headers: {
          ...headers,
          "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource${MCP_PATH}", scope="${SCOPE}"`,
        },
      },
    );
  }
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { ...headers, Allow: "POST" } });
  const msg = (await request.json().catch(() => null)) as {
    id?: string | number;
    method?: string;
    params?: { name?: string; protocolVersion?: string };
  } | null;
  const reply = (body: object) =>
    Response.json({ jsonrpc: "2.0", id: msg?.id ?? null, ...body }, { headers });
  if (!msg || Array.isArray(msg) || typeof msg.method !== "string")
    return reply({ error: { code: -32600, message: "Invalid Request" } });
  if (msg.id === undefined) return new Response(null, { status: 202, headers });
  switch (msg.method) {
    case "initialize":
      return reply({
        result: {
          protocolVersion: msg.params?.protocolVersion ?? "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "MM Club", version: "1.0.0" },
        },
      });
    case "ping":
      return reply({ result: {} });
    case "tools/list":
      return reply({ result: { tools: [TOOL] } });
    case "tools/call": {
      if (msg.params?.name !== TOOL.name)
        return reply({ error: { code: -32602, message: "Unknown tool" } });
      try {
        const data = await load();
        return reply({
          result: {
            content: [{ type: "text", text: JSON.stringify(data) }],
            structuredContent: data,
          },
        });
      } catch (e) {
        console.error("[claude-connector]", e instanceof Error ? e.message : "error");
        return reply({
          result: {
            isError: true,
            content: [{ type: "text", text: "Não foi possível ler o faturamento agora." }],
          },
        });
      }
    }
    default:
      return reply({ error: { code: -32601, message: "Method not found" } });
  }
}
