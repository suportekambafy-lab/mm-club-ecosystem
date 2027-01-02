import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { MCP_PATH, approvedRedirect, authorize, open, register, seal, token } from "./oauth.server";
import { handleMcp } from "./mcp.server";
import { revenueSummary, summaryRange } from "./revenue-summary";

const CB = "https://claude.ai/api/mcp/auth_callback";
const verifier = "v".repeat(50);
const challenge = createHash("sha256").update(verifier).digest("base64url");
const site = "https://mmclub.pt";
const yes = async () => true;
const form = (o: Record<string, string>) =>
  new Request(`${site}/t`, { method: "POST", body: new URLSearchParams(o) });
const ask = (over: Record<string, string> = {}) =>
  authorize(
    new Request(
      `${site}/a?${new URLSearchParams({ client_id: "claude", redirect_uri: CB, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "s1", resource: site + MCP_PATH, ...over })}`,
    ),
  );
const code = () =>
  new URL(approvedRedirect(ask().headers.get("location")!.split("/").pop()!, "u1")!).searchParams;

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = "chave-de-teste";
});

describe("ligação ao Claude", () => {
  it("só aceita o endereço do Claude", async () => {
    expect(ask({ redirect_uri: "https://mau.pt/cb" }).status).toBe(400);
    expect(ask({ client_id: "https://claude.ai/oauth/ficha" }).status).toBe(302);
    expect(ask({ client_id: "https://claude.ai.mau.pt/x" }).status).toBe(400);
    expect(ask({ resource: "https://outro.pt/mcp" }).status).toBe(400);
    expect(ask({ code_challenge_method: "plain" }).status).toBe(400);
    const reg = (u: string) =>
      register(new Request(site, { method: "POST", body: JSON.stringify({ redirect_uris: [u] }) }));
    expect((await reg("https://mau.pt/cb")).status).toBe(400);
    expect((await reg(CB)).status).toBe(201);
  });

  it("troca o código por chaves e renova-as", async () => {
    const q = code();
    expect(q.get("state")).toBe("s1");
    const base = { grant_type: "authorization_code", code: q.get("code")!, redirect_uri: CB };
    expect((await token(form({ ...base, code_verifier: "x".repeat(50) }), yes)).status).toBe(400);
    expect(
      (await token(form({ ...base, code_verifier: verifier }), async () => false)).status,
    ).toBe(400);
    const t = await (await token(form({ ...base, code_verifier: verifier }), yes)).json();
    expect(open("access", t.access_token)?.sub).toBe("u1");
    expect(
      (await token(form({ grant_type: "refresh_token", refresh_token: t.refresh_token }), yes))
        .status,
    ).toBe(200);
    expect(
      (await token(form({ grant_type: "refresh_token", refresh_token: t.access_token }), yes))
        .status,
    ).toBe(400);
  });

  it("recusa textos alterados, expirados ou de outro tipo", () => {
    const t = seal("access", { sub: "u1" });
    expect(open("access", `A${t.slice(1)}`)).toBeNull();
    expect(open("refresh", t)).toBeNull();
    expect(open("access", t, Date.now() + 2 * 3_600_000)).toBeNull();
  });

  it("o MCP pede entrada e depois só lê", async () => {
    const call = (body: object, auth?: string) =>
      handleMcp(
        new Request(site + MCP_PATH, {
          method: "POST",
          headers: auth ? { authorization: `Bearer ${auth}` } : {},
          body: JSON.stringify(body),
        }),
        async () => ({ ok: 1 }),
      );
    const denied = await call({ id: 1, method: "tools/list" });
    expect(denied.status).toBe(401);
    expect(denied.headers.get("www-authenticate")).toContain(
      "/.well-known/oauth-protected-resource",
    );
    expect(
      (await call({ id: 1, method: "tools/list" }, seal("refresh", { sub: "u1" }))).status,
    ).toBe(401);
    const a = seal("access", { sub: "u1" });
    expect(
      (await (await call({ id: 1, method: "tools/list" }, a)).json()).result.tools[0].annotations
        .readOnlyHint,
    ).toBe(true);
    expect((await call({ method: "notifications/initialized" }, a)).status).toBe(202);
    expect(
      (
        await (
          await call({ id: 2, method: "tools/call", params: { name: "resumo_faturamento" } }, a)
        ).json()
      ).result.structuredContent,
    ).toEqual({ ok: 1 });
  });
});

describe("resumo do faturamento", () => {
  const now = new Date("2027-01-02T11:00:00Z");
  it("separa hoje, ontem, mês e mês anterior sem dados de clientes", () => {
    expect(summaryRange(now)).toEqual({
      fromIso: "2026-12-01T00:00:00.000Z",
      toIso: "2027-02-01T00:00:00.000Z",
    });
    const row = (at: string, grossCents: number, kind = "payment") => ({
      at,
      grossCents,
      kind,
      product: "MM Club",
      buyer: "Ana",
      email: "ana@x.pt",
    });
    const s = revenueSummary(
      {
        gross: [
          { at: "2027-01-02T09:00:00Z", cents: 99700 },
          { at: "2027-01-01T10:00:00Z", cents: 29700 },
          { at: "2026-12-31T23:59:00Z", cents: 10000 },
        ],
        net: [{ at: "2027-01-02T09:00:00Z", cents: 33234 }],
        rows: [
          row("2026-12-31T23:59:00Z", 10000),
          row("2027-01-02T09:00:00Z", 99700),
          row("2027-01-01T10:00:00Z", 29700),
          row("2027-01-02T10:00:00Z", 0, "charge"),
        ],
      },
      2_500_000,
      now,
    );
    expect(s.hoje).toEqual({ bruto: 997, liquido: 332.34, vendas: 1 });
    expect(s.ontem.bruto).toBe(297);
    expect(s.mes).toMatchObject({ chave: "2027-01", bruto: 1294, vendas: 2, meta: 25000 });
    expect(s.mes_anterior).toMatchObject({ chave: "2026-12", bruto: 100 });
    expect(s.dias).toHaveLength(14);
    expect(s.dias.at(-1)).toEqual({ dia: "2027-01-02", bruto: 997 });
    expect(s.ultimas_vendas[0].valor).toBe(997);
    expect(JSON.stringify(s)).not.toMatch(/Ana|ana@/);
  });
});
