/**
 * Quem vê o quê no Comercial (pedido do Victor, 11/12/2026): cada cargo só com o que precisa.
 * - Acesso total: fundador, gestor comercial e sócio. Veem tudo.
 * - SDR: Início, Leads, Agenda, Serviços, Vendas e Materiais.
 * - Closer: o mesmo e ainda Pagamentos (os links MMpay que envia).
 * - Suporte: Início, Vendas, Alunos e Recorrentes, só para ler.
 * - Vendas (14/12/2026): enquanto a operação é pequena, toda a equipa vê a lista de vendas do Comercial e pode
 *   corrigir o closer e o SDR de qualquer venda. Transações e o dinheiro continuam com o acesso total.
 * - Transações (15/12/2026): saíram de dentro de Vendas e têm botão próprio no menu, logo abaixo de Vendas, só para o acesso total.
 * - Registar venda (16/12/2026): toda a equipa (SDR, closers e suporte) regista vendas em Vendas; o lead do Kanban fecha sozinho.
 * - Utilizadores (22/12/2026): toda a equipa (SDR, closers e suporte) vê as contas do MM Club e dá acesso quando é preciso.
 *   Alterar o email, corrigir ou eliminar contas continua com o acesso total.
 * - Financeiro (22/12/2026): só os sócios (fundador e Sócio). O gestor comercial recebe por lá, por isso não o vê.
 * - Financeiro de cada um (22/12/2026): SDR, closers e suporte têm um Financeiro só com os seus pagamentos e os dados para receber.
 * - Workshop (23/12/2026): SDR, closers e acesso total veem os inscritos do workshop, com filtros. Links e definições só em /webinar/workshop.
 * - Escritório (29/12/2026): escritório virtual, para toda a equipa e o suporte.
 * Quem acumula cargos (ex.: SDR e suporte) vê a soma. O servidor confirma cada pedido; isto decide o menu e as páginas.
 */
export type AccessFlags = { full: boolean; team: boolean; sdr: boolean; closer: boolean; support: boolean; partner?: boolean };
export type NavKey = "inicio" | "visao" | "leads" | "agenda" | "workshop" | "servicos" | "vendas" | "transacoes" | "pagamentos" | "alunos" | "utilizadores" | "recorrentes" | "escritorio" | "equipa" | "metas" | "materiais" | "financeiro" | "meufinanceiro" | "configuracoes" | "candidaturas" | "recuperacao";

export function canSee(key: NavKey, f: AccessFlags): boolean {
  switch (key) {
    case "inicio": case "vendas": case "utilizadores": case "escritorio": return f.full || f.team || f.support;
    case "leads": case "agenda": case "workshop": case "materiais": return f.full || f.team;
    case "servicos": return f.team && !f.full;
    case "pagamentos": return f.full || f.closer;
    case "alunos": case "recorrentes": return f.full || f.support;
    // Salários, comissões de todos e custos: só os sócios, nem o gestor comercial (Victor, 22/12/2026).
    case "financeiro": return f.full && Boolean(f.partner);
    case "meufinanceiro": return (f.team || f.support) && !f.full;
    default: return f.full;
  }
}

/** Páginas que o suporte (sem cargo comercial) pode abrir. Tudo o resto volta ao Início. */
export const SUPPORT_PATHS = ["/comercial", "/comercial/vendas", "/comercial/alunos", "/comercial/utilizadores", "/comercial/recorrentes", "/comercial/meu-financeiro", "/comercial/escritorio"];
export function blockedForSupport(pathname: string, f: AccessFlags): boolean {
  if (f.full || f.team || !f.support) return false;
  return !SUPPORT_PATHS.includes(pathname.replace(/\/+$/, "") || "/comercial");
}

/** "Ver como": quem tem acesso total pode ver o menu e as páginas como cada cargo as vê. */
export type ViewAs = "real" | "sdr" | "closer" | "support";
export const VIEW_AS_LABEL: Record<ViewAs, string> = { real: "O meu acesso", sdr: "Ver como SDR", closer: "Ver como Closer", support: "Ver como Suporte" };
export function viewFlags(real: AccessFlags, as: ViewAs): AccessFlags {
  if (!real.full || as === "real") return real;
  if (as === "support") return { full: false, team: false, sdr: false, closer: false, support: true };
  return { full: false, team: true, sdr: as === "sdr", closer: as === "closer", support: false };
}

export function accessTitle(input: { founder: boolean; partner: boolean; manager: boolean; closer: boolean; sdr: boolean; support: boolean }): string {
  if (input.founder) return "Sócio fundador";
  if (input.partner) return "Sócio";
  if (input.manager) return "Gestor comercial";
  const parts = [input.sdr ? "SDR" : input.closer ? "Closer" : null, input.support ? "Suporte" : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Equipa comercial";
}
