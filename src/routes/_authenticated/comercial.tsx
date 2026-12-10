import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { commercialSession } from "@/lib/commercial/commercial.functions";
import { ApplicationNotifications } from "@/components/admin/application-notifications";
import { SaleBroadcastListener } from "@/components/admin/sale-broadcast";
import { CallNotificationBell } from "@/components/commercial/scheduled-calls";
import { AccountMenu } from "@/components/commercial/account-menu";
import { CommercialAppSetup } from "@/components/commercial/commercial-app-setup";
import mmIconGold from "@/assets/mm-icon-gold.png";
import { useNavyChrome } from "@/components/landing/navy-chrome";
import { LogOut, Users, UserPlus, LayoutGrid, BriefcaseBusiness, PanelLeftClose, PanelLeftOpen, Receipt, Link2, Flag, ArrowLeftRight, Radio, Store, BarChart3, ShoppingCart, Kanban } from "lucide-react";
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
  // O Comercial novo (modelo EDA) é outra app, servida em /comercial (ver vercel.json).
  // Nesta app ficam só o MMpay e a recuperação de checkouts, com as mesmas permissões de antes.
  const groups = [
    { title: "CRM", items: [{ to: "/comercial", label: "Voltar ao CRM", icon: LayoutGrid }] },
    { title: "RECEITA", items: [...(isAdmin || isCloser ? [{ to: "/comercial/mmpay", label: "MMpay", icon: Link2 }] : []), ...(isAdmin ? [{ to: "/comercial/recuperacao", label: "Recuperar checkouts", icon: ShoppingCart }] : [])] },
  ];
  // Qualquer navegação interna para fora desses dois ecrãs recarrega a página, para cair no CRM novo.
  // A marca de tempo evita um ciclo de recargas se o encaminhamento do vercel.json falhar.
  useEffect(() => {
    if (/^\/comercial\/(mmpay|recuperacao)(\/|$)/.test(pathname)) return;
    const chave = "crm-novo-recarga";
    const agora = Date.now();
    if (agora - Number(sessionStorage.getItem(chave) ?? 0) < 15_000) return;
    sessionStorage.setItem(chave, String(agora));
    window.location.replace("/comercial");
  }, [pathname]);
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
      <a href="/comercial" className="flex items-center gap-3 px-3 py-3"><img src={mmIconGold} alt="MM Club" className="h-9 w-9 shrink-0" /><div className="commercial-nav-label"><p className="text-lg font-semibold">MM Club</p><p className="text-xs text-muted-foreground">Comercial</p></div></a>
      <nav aria-label="Área comercial" className="commercial-nav mt-4 flex gap-1 md:flex-col">{groups.map(g => <div key={g.title} className="contents md:block"><p className="crm-nav-group commercial-nav-label hidden md:block">{g.title}</p>{g.items.map(({ to, label, icon: Icon }) => <Button key={to} asChild variant="ghost" className="commercial-nav-item w-full justify-start"><Link to={to} title={label} activeOptions={{ exact: true }} activeProps={{ "data-active": true }}><Icon className="shrink-0" /><span className="commercial-nav-label">{label}</span></Link></Button>)}</div>)}</nav>
      <div className="commercial-sidebar-bottom"><Button variant="ghost" className="w-full justify-start text-muted-foreground" title="Sair da conta" aria-label="Sair da conta" disabled={signingOut} onClick={handleSignOut}><LogOut /><span className="commercial-nav-label">{signingOut ? "A sair…" : "Sair"}</span></Button></div>
    </aside>
    <div className="commercial-workspace"><header className="commercial-topbar flex h-16 items-center justify-between gap-3 border-b border-border px-5 md:px-9"><div className="flex items-center gap-3"><Button variant="ghost" size="icon" title={collapsed ? "Expandir menu" : "Recolher menu"} aria-label={collapsed ? "Expandir menu" : "Recolher menu"} onClick={() => setCollapsed(!collapsed)} className="hidden md:inline-flex">{collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}</Button><span className="text-sm text-muted-foreground">MM Club <span className="mx-2 text-border">/</span> Comercial</span></div><div className="flex items-center gap-3"><CommercialAppSetup /><CallNotificationBell commercial /><AccountMenu isAdmin={isAdmin} /></div></header><main className={fullBleed ? "" : "mx-auto max-w-[1440px] px-4 py-5 sm:px-5 sm:py-6 md:px-8 md:py-8"}><Outlet /></main></div>
  </div>;
}