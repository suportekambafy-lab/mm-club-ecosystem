import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { commercialSession } from "@/lib/commercial/commercial.functions";
import { ApplicationNotifications } from "@/components/admin/application-notifications";
import { SaleBroadcastListener } from "@/components/admin/sale-broadcast";
import { CallNotificationBell } from "@/components/commercial/scheduled-calls";
import { CallCheckDialog } from "@/components/commercial/call-check-dialog";
import { AccountMenu } from "@/components/commercial/account-menu";
import { GoalPill } from "@/components/commercial/goal-pill";
import { StaffAvatar } from "@/components/commercial/staff-avatar";
import { CommercialAppSetup } from "@/components/commercial/commercial-app-setup";
import mmIconGold from "@/assets/mm-icon-gold.png";
import { useNavyChrome } from "@/components/landing/navy-chrome";
import { ArrowLeftRight, Building2, LogOut, Users, UsersRound, UserPlus, LayoutGrid, PanelLeftClose, PanelLeftOpen, Receipt, Store, KeyRound, BarChart3, ShoppingCart, CalendarDays, CreditCard, GraduationCap, Repeat, Trophy, BookOpen, Landmark, Settings2, Presentation } from "lucide-react";
import { useEffect, useState } from "react";
import { blockedForSupport, canSee, VIEW_AS_LABEL, type NavKey, type ViewAs } from "@/lib/commercial/access-rules";
import { sessionFlags, setViewAs, useAccess, useViewAs } from "@/lib/commercial/use-access";
import { useOfficeActivity } from "@/lib/commercial/office/activity";
import { Button } from "@/components/ui/button";
import { CommercialShellSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/comercial")({
  // A sessão comercial fica em cache 5 minutos: antes era pedida ao servidor em cada mudança de página.
  beforeLoad: async ({ context, location }) => {
    let session: Awaited<ReturnType<typeof commercialSession>>;
    try { session = await context.queryClient.ensureQueryData({ queryKey: ["commercial-session"], queryFn: () => commercialSession(), staleTime: 5 * 60_000, revalidateIfStale: true }); }
    catch { throw redirect({ to: "/", replace: true }); }
    // Quem só tem o cargo Webinar (sem cargo no Comercial nem suporte) não entra aqui: vai para o seu CRM.
    if (!session.isTeam && !session.isSupport && !session.isAdmin) throw redirect({ to: session.isWebinar ? "/webinar" : "/", replace: true });
    // O suporte só abre Início, Vendas, Alunos, Utilizadores e Recorrentes, mesmo que escreva outro endereço.
    if (blockedForSupport(location.pathname, sessionFlags(session))) throw redirect({ to: "/comercial", replace: true });
    return session;
  },
  component: CommercialLayout,
  pendingComponent: CommercialShellSkeleton,
});
function CommercialLayout() {
  // Nova identidade: zonas do telemóvel (barra de estado) em azul-marinho.
  useNavyChrome();
  useOfficeActivity();
  const session = Route.useRouteContext() as { isAdmin: boolean; isFounder?: boolean; isTeam?: boolean; isSdr?: boolean; isCloser?: boolean; isSupport?: boolean; isPartner?: boolean; title?: string; userId?: string; displayName?: string | null };
  const { userId, displayName } = session;
  // Cargos com que o menu é desenhado: os da sessão, ou os do "Ver como" de quem tem acesso total.
  const access = useAccess(session);
  const viewAs = useViewAs();
  const isAdmin = access.full;
  const team = sessionFlags(session).team;
  const [collapsed, setCollapsed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: s => s.location.pathname });
  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await queryClient.cancelQueries();
      queryClient.clear();
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      await navigate({ to: "/comercial-login", search: { redirect: "/comercial" }, replace: true });
    } catch {
      toast.error("Não foi possível sair. Tenta novamente.");
      setSigningOut(false);
    }
  }
  // Menu igual ao do CRM de referência (Operação / Equipa / Fundadores), sobre os dados do MM Club.
  // Pedido do Victor (10/12 19:08) e reconfirmado às 20:18, depois de outra conversa o ter encurtado
  // para "Ver mais": a barra lateral fica nesta ordem. Não encurtar nem reagrupar sem falar com ele.
  // A equipa só vê o que é seu; faturação, alunos e financeiro ficam para o super admin (pedido do victor, 09/12).
  // Quem vê cada botão está em access-rules (canSee): cada cargo só com o que precisa (Victor, 11/12/2026).
  const item = (key: NavKey, to: string, label: string, icon: typeof LayoutGrid) => (canSee(key, access) ? [{ to, label, icon }] : []);
  const groups = [
    { title: "OPERAÇÃO", items: [
      ...item("inicio", "/comercial", "Início", LayoutGrid),
      ...item("visao", "/comercial/desempenho", "Visão geral", BarChart3),
      ...item("leads", "/comercial/aplicacoes", "Leads", Users),
      ...item("agenda", "/comercial/agenda", "Agenda", CalendarDays),
      ...item("workshop", "/comercial/workshop", "Workshop", Presentation),
      ...item("servicos", "/comercial/servicos", "Serviços", Store),
      ...item("vendas", "/comercial/vendas", "Vendas", Receipt),
      ...item("transacoes", "/comercial/transacoes", "Transações", ArrowLeftRight),
      ...item("pagamentos", "/comercial/mmpay", "Pagamentos", CreditCard),
      ...item("alunos", "/comercial/alunos", "Alunos", GraduationCap),
      ...item("utilizadores", "/comercial/utilizadores", "Utilizadores", KeyRound),
      ...item("recorrentes", "/comercial/recorrentes", "Recorrentes", Repeat),
    ] },
    { title: "EQUIPA", items: [
      ...item("escritorio", "/comercial/escritorio", "Escritório", Building2),
      ...item("equipa", "/comercial/equipa", "Equipa", UsersRound),
      ...item("metas", "/comercial/metas", "Metas e recordes", Trophy),
      ...item("materiais", "/comercial/materiais", "Materiais", BookOpen),
      ...item("meufinanceiro", "/comercial/meu-financeiro", "Financeiro", Landmark),
    ] },
    { title: "FUNDADORES", items: [...item("financeiro", "/comercial/financeiro", "Financeiro", Landmark), ...item("configuracoes", "/comercial/configuracoes", "Configurações", Settings2)] },
    { title: "MM CLUB", items: [...item("candidaturas", "/comercial/candidaturas", "Candidaturas", UserPlus), ...item("recuperacao", "/comercial/recuperacao", "Recuperar checkouts", ShoppingCart)] },
  ].filter(g => g.items.length > 0);
  const fullBleed = pathname === "/comercial/ao-vivo";
  // No computador o escritório abre num separador próprio, para continuarem lá enquanto trabalham no Comercial.
  const newTab = (to: string) => to === "/comercial/escritorio" && window.matchMedia("(min-width: 768px)").matches ? "_blank" : undefined;
  // Telemóvel: o separador ativo fica sempre à vista na barra que desliza para o lado.
  useEffect(() => {
    const el = document.querySelector<HTMLElement>(".commercial-nav [data-active]");
    el?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [pathname]);
  // O escritório virtual ocupa o ecrã todo, sem menu nem cabeçalho. Os avisos e o sino das vendas continuam.
  if (pathname === "/comercial/escritorio") return <>
    {team && <ApplicationNotifications commercial />}
    {team && <SaleBroadcastListener />}
    <Outlet />
  </>;
  return <div className={`admin-shell commercial-shell min-h-screen bg-background text-foreground ${collapsed ? "commercial-collapsed" : ""}`}>
    {team && <ApplicationNotifications commercial />}
    {team && <SaleBroadcastListener />}
    <aside className="commercial-sidebar">
      <Link to="/comercial" className="flex items-center gap-3 px-3 py-3"><img src={mmIconGold} alt="MM Club" className="h-9 w-9 shrink-0" /><div className="commercial-nav-label"><p className="text-lg font-semibold">MM Club</p><p className="text-xs text-muted-foreground">Comercial</p></div></Link>
      <nav aria-label="Área comercial" className="commercial-nav mt-4 flex gap-1 md:flex-col">{groups.map(g => <div key={g.title} className="contents md:block"><p className="crm-nav-group commercial-nav-label hidden md:block">{g.title}</p>{g.items.map(({ to, label, icon: Icon }) => <Button key={to} asChild variant="ghost" className="commercial-nav-item w-full justify-start"><Link to={to} target={newTab(to)} title={label} activeOptions={{ exact: true }} activeProps={{ "data-active": true }}><Icon className="shrink-0" /><span className="commercial-nav-label">{label}</span></Link></Button>)}</div>)}</nav>
      <div className="commercial-sidebar-bottom">
        <Button variant="ghost" className="hidden w-full justify-start text-muted-foreground md:inline-flex" title={collapsed ? "Expandir menu" : "Recolher menu"} onClick={() => setCollapsed(!collapsed)}>{collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}<span className="commercial-nav-label">Recolher</span></Button>
        {session.isAdmin && <label className="commercial-nav-label block px-2 pb-1 text-[11px] text-muted-foreground">Acesso
          <select aria-label="Ver o Comercial como outro cargo" value={viewAs} onChange={e => setViewAs(e.target.value as ViewAs)} className="mt-1 h-8 w-full rounded-lg border border-border bg-transparent px-2 text-xs text-foreground">
            {(Object.keys(VIEW_AS_LABEL) as ViewAs[]).map(k => <option key={k} value={k} className="text-black">{VIEW_AS_LABEL[k]}</option>)}
          </select></label>}
        <div className="flex items-center gap-2.5 px-2 py-2">
          <StaffAvatar id={userId} name={displayName} size={34} />
          <div className="commercial-nav-label min-w-0 flex-1"><p className="truncate text-sm font-semibold">{displayName || "A minha conta"}</p><p className="truncate text-xs text-muted-foreground">{session.title ?? "Equipa comercial"}</p></div>
          <Button variant="ghost" size="icon" className="commercial-nav-label h-8 w-8 shrink-0 text-muted-foreground" title="Sair da conta" aria-label="Sair da conta" disabled={signingOut} onClick={handleSignOut}><LogOut className="h-4 w-4" /></Button>
        </div>
      </div>
    </aside>
    <div className="commercial-workspace"><header className="commercial-topbar flex h-16 items-center justify-between gap-3 border-b border-border px-5 md:px-9"><div className="flex items-center gap-3"><span className="text-sm text-muted-foreground lg:hidden">MM Club <span className="mx-2 text-border">/</span> Comercial</span>{isAdmin ? <GoalPill /> : <span className="hidden text-sm text-muted-foreground lg:inline">MM Club <span className="mx-2 text-border">/</span> Comercial</span>}</div><div className="flex items-center gap-3">{team && <CommercialAppSetup />}{team && <CallNotificationBell commercial />}<AccountMenu isAdmin={isAdmin} /></div></header>{access.previewing && <div role="status" className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-primary/10 px-5 py-2 text-xs md:px-9"><span>Estás a ver o menu e as páginas como {viewAs === "sdr" ? "um SDR" : viewAs === "closer" ? "um closer" : "o suporte"} os vê. Os dados continuam a ser os da tua conta.</span><button type="button" className="font-semibold underline" onClick={() => setViewAs("real")}>Voltar ao meu acesso</button></div>}<main className={fullBleed ? "" : "mx-auto max-w-[1440px] px-4 py-5 sm:px-5 sm:py-6 md:px-8 md:py-8"}><Outlet /></main>{team && <CallCheckDialog />}</div>
  </div>;
}