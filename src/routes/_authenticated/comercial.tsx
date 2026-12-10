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
import { CommercialAppSetup } from "@/components/commercial/commercial-app-setup";
import mmIconGold from "@/assets/mm-icon-gold.png";
import { useNavyChrome } from "@/components/landing/navy-chrome";
import { LogOut, Users, UserPlus, LayoutGrid, BriefcaseBusiness, PanelLeftClose, PanelLeftOpen, Receipt, Link2, Flag, Radio, Store, BarChart3, ShoppingCart, Kanban, MoreHorizontal, ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { CommercialShellSkeleton } from "@/components/ui/page-skeleton";

export const Route = createFileRoute("/_authenticated/comercial")({
  // A sessão comercial fica em cache 5 minutos: antes era pedida ao servidor em cada mudança de página.
  beforeLoad: async ({ context }) => {
    try { return await context.queryClient.ensureQueryData({ queryKey: ["commercial-session"], queryFn: () => commercialSession(), staleTime: 5 * 60_000, revalidateIfStale: true }); }
    catch { throw redirect({ to: "/", replace: true }); }
  },
  component: CommercialLayout,
  pendingComponent: CommercialShellSkeleton,
});
function CommercialLayout() {
  // Nova identidade: zonas do telemóvel (barra de estado) em azul-marinho.
  useNavyChrome();
  const { isAdmin, isCloser } = Route.useRouteContext() as { isAdmin: boolean; isCloser?: boolean };
  const [collapsed, setCollapsed] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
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
  // Menu no formato do CRM de referência (Operação / Equipa), sobre os mesmos ecrãs e as mesmas permissões:
  // SDR e Closer só veem as suas coisas; receita e equipa ficam para o super admin (pedido do victor, 09/12).
  const groups = [
    { title: "OPERAÇÃO", items: [
      { to: "/comercial", label: "Início", icon: LayoutGrid },
      { to: "/comercial/aplicacoes", label: "Leads", icon: Kanban },
      ...(isAdmin ? [] : [{ to: "/comercial/servicos", label: "Serviços", icon: Store }]),
      { to: "/comercial/vendas", label: "Vendas", icon: Receipt },
      ...(isAdmin || isCloser ? [{ to: "/comercial/mmpay", label: "MMpay", icon: Link2 }] : []),
      ...(isAdmin ? [{ to: "/comercial/recuperacao", label: "Recuperar checkouts", icon: ShoppingCart }] : []),
    ] },
    ...(isAdmin ? [{ title: "EQUIPA", items: [{ to: "/comercial/equipa", label: "Equipa", icon: BriefcaseBusiness }, { to: "/comercial/metas", label: "Metas e recordes", icon: Flag }] }] : []),
  ];
  // Menu curto (pedido do victor, 10/12): o que se usa menos fica recolhido em "Mais". As transações estão dentro de Vendas.
  const more = isAdmin ? [
    { to: "/comercial/desempenho", label: "Desempenho", icon: BarChart3 },
    { to: "/comercial/servicos", label: "Serviços", icon: Store },
    { to: "/comercial/ao-vivo", label: "Live View", icon: Radio },
    { to: "/comercial/utilizadores", label: "Utilizadores", icon: Users },
    { to: "/comercial/candidaturas", label: "Candidaturas", icon: UserPlus },
  ] : [];
  const showMore = moreOpen || more.some(i => i.to === pathname);
  const fullBleed = pathname === "/comercial/ao-vivo";
  // Telemóvel: o separador ativo fica sempre à vista na barra que desliza para o lado.
  useEffect(() => {
    const el = document.querySelector<HTMLElement>(".commercial-nav [data-active]");
    el?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [pathname]);
  return <div className={`admin-shell commercial-shell min-h-screen bg-background text-foreground ${collapsed ? "commercial-collapsed" : ""}`}>
    <ApplicationNotifications commercial />
    <SaleBroadcastListener />
    <aside className="commercial-sidebar">
      <Link to="/comercial" className="flex items-center gap-3 px-3 py-3"><img src={mmIconGold} alt="MM Club" className="h-9 w-9 shrink-0" /><div className="commercial-nav-label"><p className="text-lg font-semibold">MM Club</p><p className="text-xs text-muted-foreground">Comercial</p></div></Link>
      <nav aria-label="Área comercial" className="commercial-nav mt-4 flex gap-1 md:flex-col">{groups.map(g => <div key={g.title} className="contents md:block"><p className="crm-nav-group commercial-nav-label hidden md:block">{g.title}</p>{g.items.map(({ to, label, icon: Icon }) => <Button key={to} asChild variant="ghost" className="commercial-nav-item w-full justify-start"><Link to={to} title={label} activeOptions={{ exact: true }} activeProps={{ "data-active": true }}><Icon className="shrink-0" /><span className="commercial-nav-label">{label}</span></Link></Button>)}</div>)}
        {more.length > 0 && <div className="contents md:mt-3 md:block">
          <Button variant="ghost" className="commercial-nav-item w-full justify-start" title="Mais" aria-expanded={showMore} onClick={() => setMoreOpen(!showMore)}><MoreHorizontal className="shrink-0" /><span className="commercial-nav-label flex-1 text-left">Mais</span><ChevronDown className={`commercial-nav-label h-4 w-4 shrink-0 transition-transform ${showMore ? "rotate-180" : ""}`} /></Button>
          {showMore && more.map(({ to, label, icon: Icon }) => <Button key={to} asChild variant="ghost" className="commercial-nav-item w-full justify-start"><Link to={to} title={label} activeOptions={{ exact: true }} activeProps={{ "data-active": true }}><Icon className="shrink-0" /><span className="commercial-nav-label">{label}</span></Link></Button>)}
        </div>}
      </nav>
      <div className="commercial-sidebar-bottom"><Button variant="ghost" className="w-full justify-start text-muted-foreground" title="Sair da conta" aria-label="Sair da conta" disabled={signingOut} onClick={handleSignOut}><LogOut /><span className="commercial-nav-label">{signingOut ? "A sair…" : "Sair"}</span></Button></div>
    </aside>
    <div className="commercial-workspace"><header className="commercial-topbar flex h-16 items-center justify-between gap-3 border-b border-border px-5 md:px-9"><div className="flex items-center gap-3"><Button variant="ghost" size="icon" title={collapsed ? "Expandir menu" : "Recolher menu"} aria-label={collapsed ? "Expandir menu" : "Recolher menu"} onClick={() => setCollapsed(!collapsed)} className="hidden md:inline-flex">{collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}</Button><span className="text-sm text-muted-foreground lg:hidden">MM Club <span className="mx-2 text-border">/</span> Comercial</span>{isAdmin ? <GoalPill /> : <span className="hidden text-sm text-muted-foreground lg:inline">MM Club <span className="mx-2 text-border">/</span> Comercial</span>}</div><div className="flex items-center gap-3"><CommercialAppSetup /><CallNotificationBell commercial /><AccountMenu isAdmin={isAdmin} /></div></header><main className={fullBleed ? "" : "mx-auto max-w-[1440px] px-4 py-5 sm:px-5 sm:py-6 md:px-8 md:py-8"}><Outlet /></main><CallCheckDialog /></div>
  </div>;
}