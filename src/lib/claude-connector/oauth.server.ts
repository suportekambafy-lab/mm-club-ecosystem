import { createHash, createHmac, hkdfSync, timingSafeEqual } from "node:crypto";

/**
 * Ligação do Claude ao MM Club para o widget do iPhone (pedido do Victor, 02/01/2027).
 * OAuth mínimo e sem base de dados: cada pedido, código e chave é um texto assinado pelo servidor.
 * Só dá para ler os totais do faturamento (ver revenue-summary.server.ts) e só o fundador pode autorizar.
 * Para cortar todas as ligações de uma vez: mudar CLAUDE_CONNECTOR_VERSION na Vercel.
 */
export const SCOPE = "faturamento:ler";
export const MCP_PATH = "/api/public/claude/mcp";
/** Só as apps do Claude podem receber o código; nenhum outro endereço é aceite. */
const REDIRECTS = [
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
];
const CLIENT_ID = "claude";
/** O Claude identifica-se com o registo automático ou com a sua ficha pública (CIMD); em ambos só vale o endereço de volta acima. */
const isClaude = (id: string | null) =>
  id === CLIENT_ID || /^https:\/\/claude\.(ai|com)\//.test(id ?? "");
const LIFETIME = { request: 15 * 60, code: 2 * 60, access: 60 * 60, refresh: 90 * 86_400 } as const;
type Kind = keyof typeof LIFETIME;
type Claims = { k: Kind; exp: number; sub?: string; cb?: string; cc?: string; st?: string };

function key(): Buffer {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY");
  return Buffer.from(
    hkdfSync(
      "sha256",
      secret,
      "mmclub",
      `claude-connector:${process.env.CLAUDE_CONNECTOR_VERSION ?? "1"}`,
      32,
    ),
  );
}

const signature = (body: string) => createHmac("sha256", key()).update(body).digest("base64url");
const SIG = 43;

export function seal(k: Kind, claims: Omit<Claims, "k" | "exp">, now = Date.now()): string {
  const body = Buffer.from(
    JSON.stringify({ ...claims, k, exp: Math.floor(now / 1000) + LIFETIME[k] }),
  ).toString("base64url");
  return body + signature(body);
}

/** Lê um texto assinado; null se foi alterado, expirou ou é de outro tipo. */
export function open(k: Kind, token: unknown, now = Date.now()): Claims | null {
  if (typeof token !== "string" || token.length <= SIG || token.length > 4000) return null;
  const body = token.slice(0, -SIG),
    got = Buffer.from(token.slice(-SIG)),
    want = Buffer.from(signature(body));
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const c = JSON.parse(Buffer.from(body, "base64url").toString()) as Claims;
    return c.k === k && c.exp > now / 1000 ? c : null;
  } catch {
    return null;
  }
}

const noStore = { "Cache-Control": "no-store" };
const fail = (error: string, status = 400) =>
  Response.json({ error }, { status, headers: noStore });

export function resourceMetadata(request: Request): Response {
  const { origin } = new URL(request.url);
  return Response.json({
    resource: origin + MCP_PATH,
    authorization_servers: [origin],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "MM Club",
  });
}

export function serverMetadata(request: Request): Response {
  const { origin } = new URL(request.url);
  const at = (name: string) => `${origin}/api/public/claude/${name}`;
  return Response.json({
    issuer: origin,
    authorization_endpoint: at("authorize"),
    token_endpoint: at("token"),
    registration_endpoint: at("register"),
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    scopes_supported: [SCOPE],
  });
}

export async function register(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { redirect_uris?: unknown } | null;
  const uris = body?.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || !uris.every((u) => REDIRECTS.includes(u as string)))
    return fail("invalid_redirect_uri");
  return Response.json(
    {
      client_id: CLIENT_ID,
      client_name: "Claude",
      redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201, headers: noStore },
  );
}

/** Confirma o pedido do Claude e leva à página onde o fundador autoriza. */
export function authorize(request: Request): Response {
  const url = new URL(request.url),
    q = url.searchParams;
  const cb = q.get("redirect_uri") ?? "",
    cc = q.get("code_challenge") ?? "",
    st = q.get("state") ?? "",
    resource = q.get("resource");
  if (!isClaude(q.get("client_id")) || !REDIRECTS.includes(cb)) return fail("invalid_request");
  if (
    q.get("response_type") !== "code" ||
    q.get("code_challenge_method") !== "S256" ||
    !/^[\w-]{43}$/.test(cc) ||
    st.length > 1500
  )
    return fail("invalid_request");
  if (resource && resource !== url.origin + MCP_PATH) return fail("invalid_target");
  return new Response(null, {
    status: 302,
    headers: { Location: `/ligar-claude/${seal("request", { cb, cc, st })}`, ...noStore },
  });
}

/** Depois do "Autorizar": o endereço de volta ao Claude, com um código que dura 2 minutos. */
export function approvedRedirect(pedido: string, userId: string): string | null {
  const r = open("request", pedido);
  if (!r?.cb || !r.cc) return null;
  const to = new URL(r.cb);
  to.searchParams.set("code", seal("code", { sub: userId, cb: r.cb, cc: r.cc }));
  if (r.st) to.searchParams.set("state", r.st);
  return to.toString();
}

const tokens = (sub: string) =>
  Response.json(
    {
      access_token: seal("access", { sub }),
      token_type: "Bearer",
      expires_in: LIFETIME.access,
      refresh_token: seal("refresh", { sub }),
      scope: SCOPE,
    },
    { headers: noStore },
  );

/** `isAllowed` confirma na base que a conta ainda existe e continua a ser a do fundador. */
export async function token(
  request: Request,
  isAllowed: (userId: string) => Promise<boolean>,
): Promise<Response> {
  const f = new URLSearchParams(await request.text());
  let sub: string | undefined;
  if (f.get("grant_type") === "authorization_code") {
    const c = open("code", f.get("code"));
    const verifier = f.get("code_verifier") ?? "";
    if (!c || !/^[\w.~-]{43,128}$/.test(verifier) || f.get("redirect_uri") !== c.cb)
      return fail("invalid_grant");
    if (createHash("sha256").update(verifier).digest("base64url") !== c.cc)
      return fail("invalid_grant");
    sub = c.sub;
  } else if (f.get("grant_type") === "refresh_token") {
    sub = open("refresh", f.get("refresh_token"))?.sub;
  } else return fail("unsupported_grant_type");
  if (!sub || !(await isAllowed(sub))) return fail("invalid_grant");
  return tokens(sub);
}

export function bearerUser(request: Request): string | null {
  const m = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "");
  return (m && open("access", m[1])?.sub) || null;
}

/** A conta ainda existe e é a do fundador. */
export async function isFounderAccount(userId: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { isSuperAdminClaims } = await import("@/lib/commercial/super-admin");
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (error && error.status !== 404) throw error;
  return isSuperAdminClaims({ email: data?.user?.email });
}
