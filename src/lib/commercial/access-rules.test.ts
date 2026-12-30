import { describe, expect, it } from "vitest";
import { accessTitle, blockedForSupport, canSee, viewFlags, type AccessFlags, type NavKey } from "./access-rules";

const none: AccessFlags = { full: false, team: false, sdr: false, closer: false, support: false };
const ALL: NavKey[] = ["inicio", "visao", "leads", "agenda", "workshop", "servicos", "vendas", "transacoes", "pagamentos", "alunos", "utilizadores", "recorrentes", "escritorio", "equipa", "metas", "materiais", "meufinanceiro", "financeiro", "configuracoes", "candidaturas", "recuperacao"];
const menu = (f: AccessFlags) => ALL.filter(k => canSee(k, f));

describe("quem vê o quê no Comercial", () => {
  it("acesso total vê tudo menos Serviços (que é da equipa)", () => {
    expect(menu({ ...none, full: true, team: true, closer: true, partner: true })).toEqual(ALL.filter(k => k !== "servicos" && k !== "meufinanceiro"));
  });
  it("o gestor comercial vê tudo menos o Financeiro, que é só dos sócios", () => {
    expect(menu({ ...none, full: true, team: true })).toEqual(ALL.filter(k => k !== "servicos" && k !== "meufinanceiro" && k !== "financeiro"));
    expect(canSee("financeiro", { ...none, team: true, partner: true })).toBe(false);
  });
  it("SDR só vê o seu trabalho", () => {
    expect(menu({ ...none, team: true, sdr: true })).toEqual(["inicio", "leads", "agenda", "workshop", "servicos", "vendas", "utilizadores", "escritorio", "materiais", "meufinanceiro"]);
  });
  it("closer vê o mesmo e os Pagamentos", () => {
    expect(menu({ ...none, team: true, closer: true })).toEqual(["inicio", "leads", "agenda", "workshop", "servicos", "vendas", "pagamentos", "utilizadores", "escritorio", "materiais", "meufinanceiro"]);
  });
  it("suporte vê Início, Vendas, Alunos, Utilizadores e Recorrentes", () => {
    expect(menu({ ...none, support: true })).toEqual(["inicio", "vendas", "alunos", "utilizadores", "recorrentes", "escritorio", "meufinanceiro"]);
  });
  it("SDR que também é suporte vê a soma", () => {
    expect(menu({ ...none, team: true, sdr: true, support: true })).toEqual(["inicio", "leads", "agenda", "workshop", "servicos", "vendas", "alunos", "utilizadores", "recorrentes", "escritorio", "materiais", "meufinanceiro"]);
  });
  it("suporte sem cargo comercial não abre mais nada pelo endereço", () => {
    const f = { ...none, support: true };
    expect(blockedForSupport("/comercial/aplicacoes", f)).toBe(true);
    expect(blockedForSupport("/comercial/financeiro", f)).toBe(true);
    expect(blockedForSupport("/comercial/vendas", f)).toBe(false);
    expect(blockedForSupport("/comercial/meu-financeiro", f)).toBe(false);
    expect(blockedForSupport("/comercial/utilizadores", f)).toBe(false);
    expect(blockedForSupport("/comercial/escritorio", f)).toBe(false);
    expect(blockedForSupport("/comercial/", f)).toBe(false);
    expect(blockedForSupport("/comercial/aplicacoes", { ...f, team: true, sdr: true })).toBe(false);
  });
  it("ver como só funciona para quem tem acesso total", () => {
    const full = { ...none, full: true, team: true };
    expect(menu(viewFlags(full, "sdr"))).toEqual(["inicio", "leads", "agenda", "workshop", "servicos", "vendas", "utilizadores", "escritorio", "materiais", "meufinanceiro"]);
    expect(menu(viewFlags(full, "support"))).toEqual(["inicio", "vendas", "alunos", "utilizadores", "recorrentes", "escritorio", "meufinanceiro"]);
    expect(viewFlags(full, "real")).toBe(full);
    const sdr = { ...none, team: true, sdr: true };
    expect(viewFlags(sdr, "closer")).toBe(sdr);
  });
  it("título por baixo do nome", () => {
    const t = { founder: false, partner: false, manager: false, closer: false, sdr: false, support: false };
    expect(accessTitle({ ...t, founder: true, manager: true })).toBe("Sócio fundador");
    expect(accessTitle({ ...t, manager: true, partner: true })).toBe("Sócio");
    expect(accessTitle({ ...t, manager: true, closer: true })).toBe("Gestor comercial");
    expect(accessTitle({ ...t, sdr: true, support: true })).toBe("SDR · Suporte");
    expect(accessTitle({ ...t, support: true })).toBe("Suporte");
  });
});
