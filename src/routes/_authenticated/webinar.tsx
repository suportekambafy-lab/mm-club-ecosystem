import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeftRight, ShoppingCart, CalendarClock, LayoutGrid, Link2, LogOut, MessageCircle, MessageSquareText, PackageCheck, PanelLeftClose, PanelLeftOpen, Radio, Receipt, Send, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { commercialSession } from "@/lib/commercial/commercial.functions";
import { SaleBroadcastListener } from "@/components/admin/sale-broadcast";
import { useNavyChrome } from "@/components/landing/navy-chrome";
import { Button } from "@/components/ui/button";
import { CommercialShellSkeleton } from "@/components/ui/page-skeleton";
import mmIconGold from "@/assets/mm-icon-gold.png";
import { WebinarPill } from "@/components/webinar/webinar-month";

/**
 * Área /webinar (pedido do victor, 10/12/2026): o mesmo aspeto e as mesmas ferramentas do Comercial,
 * mas sobre TODAS as vendas (Comercial + vendas diretas). O servidor também recusa quem não pode entrar.
 * Acesso separado do Comercial (victor, 16/12/2026): entra quem tem o cargo "Webinar" na Equipa, ou acesso
 * total ao Comercial. Quem entra pelo cargo Webinar vê esta área por inteiro, igual a toda a gente.
 */
type WebinarSession = { isAdmin?: boolean; isWebinar?: boolean; isTeam?: boolean; isSupport?: boolean; isFounder?: boolean };
// O cargo Webinar vem dentro do token da conta. Quem o recebeu há pouco e já estava com a sessão aberta ainda
// tem o token antigo: em vez de o mandar sair e voltar a entrar, renova-se o token uma vez e pergunta-se de novo.
let refreshedAt = 0;

export const Route = createFileRoute("/_authenticated/webinar")({
  beforeLoad: async ({ context }) => {
    const key = ["commercial-session"];
    let session: WebinarSession | null = await context.queryClient.ensureQueryData({ queryKey: key, queryFn: () => commercialSession(), staleTime: 5 * 60_000, revalidateIfStale: true }).catch(() => null);
    if (!session?.isWebinar && Date.now() - refreshedAt > 60_000) {
      refreshedAt = Date.now();
      const { error } = await supabase.auth.refreshSession();
      if (!error) session = await context.queryClient.fetchQuery({ queryKey: key, queryFn: () => commercialSession(), staleTime: 0 }).catch(() => null);
    }
    if (!session?.isWebinar) throw redirect({ to: "/", replace: true });
    // Dentro do /webinar, "isAdmin" no contexto quer dizer "gere tudo nesta área": é o que as páginas e os
    // componentes partilhados com o Comercial leem. Fora daqui, o Comercial continua a usar a sessão real.
    return session.isAdmin ? session : { ...session, isAdmin: true, webinarOnly: true };
  },
  head: () => ({ meta: [{ title: "Webinar — MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: WebinarLayout,
  pendingComponent: CommercialShellSkeleton,
});

const ITEMS = [
  { to: "/webinar", label: "Início", icon: LayoutGrid },
  { to: "/webinar/vendas", label: "Vendas", icon: Receipt },
  { to: "/webinar/utilizadores", label: "Utilizadores", icon: Users },
  { to: "/webinar/mmpay", label: "MMpay", icon: Link2 },
  { to: "/webinar/ao-vivo", label: "Live View", icon: Radio },
  { to: "/webinar/workshop", label: "Workshop", icon: CalendarClock },
  {
    to: "/webinar/disparos", label: "Disparos", icon: Send,
    // Submenu (victor, 20/12/2026): SMS é o canal principal, WhatsApp fica ao lado.
    sub: [
      { to: "/webinar/disparos/sms", label: "SMS", icon: MessageSquareText },
      { to: "/webinar/disparos/whatsapp", label: "WhatsApp", icon: MessageCircle },
    ],
  },
  { to: "/webinar/recuperacao", label: "Recuperar checkouts", icon: ShoppingCart },
] as const;
/** Só na conta do fundador (victor, 27/12/2026): entregas de Loja pronta e Mentoria individual. */
const FOUNDER_ITEM = { to: "/webinar/entregas", label: "Entregas", icon: PackageCheck } as const;
type NavItem = { to: string; label: string; icon: typeof Send; sub?: readonly NavItem[] };

function WebinarLayout() {
  useNavyChrome();
  const [collapsed, setCollapsed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: s => s.location.pathname });
  // A ligação ao Comercial só aparece a quem lá entra (equipa, suporte ou acesso total).
  const ctx = Route.useRouteContext() as { webinarOnly?: boolean; isTeam?: boolean; isSupport?: boolean; isFounder?: boolean };
  const hasComercial = !ctx.webinarOnly || Boolean(ctx.isTeam) || Boolean(ctx.isSupport);
  const items: readonly NavItem[] = ctx.isFounder ? [...ITEMS.slice(0, 2), FOUNDER_ITEM, ...ITEMS.slice(2)] : ITEMS;
  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await queryClient.cancelQueries();
      queryClient.clear();
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      await navigate({ to: "/auth", search: { redirect: "/webinar" } as never, replace: true });
    } catch {
      toast.error("Não foi possível sair. Tenta novamente.");
      setSigningOut(false);
    }
  }
  const fullBleed = pathname === "/webinar/ao-vivo";
  useEffect(() => {
    const el = document.querySelector<HTMLElement>(".commercial-nav [data-active]");
    el?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [pathname]);
  return <div className={`admin-shell commercial-shell min-h-screen bg-background text-foreground ${collapsed ? "commercial-collapsed" : ""}`}>
    <SaleBroadcastListener />
    <aside className="commercial-sidebar">
      <Link to="/webinar" className="flex items-center gap-3 px-3 py-3"><img src={mmIconGold} alt="MM Club" className="h-9 w-9 shrink-0" /><div className="commercial-nav-label"><p className="text-lg font-semibold">MM Club</p><p className="text-xs text-muted-foreground">Webinar</p></div></Link>
      <nav aria-label="Área webinar" className="commercial-nav mt-4 flex gap-1 md:flex-col">
        <p className="crm-nav-group commercial-nav-label hidden md:block">VENDAS</p>
        {items.map(({ to, label, icon: Icon, sub }) => <div key={to} className="contents">
          <Button asChild variant="ghost" className="commercial-nav-item w-full justify-start"><Link to={to} title={label} activeOptions={{ exact: !sub }} activeProps={sub ? {} : { "data-active": true }}><Icon className="shrink-0" /><span className="commercial-nav-label">{label}</span></Link></Button>
          {sub?.map(({ to: subTo, label: subLabel, icon: SubIcon }) => <Button key={subTo} asChild variant="ghost" className="commercial-nav-item w-full justify-start md:pl-8"><Link to={subTo} title={`${label} · ${subLabel}`} activeOptions={{ exact: true }} activeProps={{ "data-active": true }}><SubIcon className="shrink-0" /><span className="commercial-nav-label">{subLabel}</span></Link></Button>)}
        </div>)}
        {hasComercial && <>
          <p className="crm-nav-group commercial-nav-label hidden md:block">OUTRAS ÁREAS</p>
          <Button asChild variant="ghost" className="commercial-nav-item w-full justify-start"><Link to="/comercial" title="Comercial"><ArrowLeftRight className="shrink-0" /><span className="commercial-nav-label">Comercial</span></Link></Button>
        </>}
      </nav>
      <div className="commercial-sidebar-bottom"><Button variant="ghost" className="w-full justify-start text-muted-foreground" title="Sair da conta" aria-label="Sair da conta" disabled={signingOut} onClick={handleSignOut}><LogOut /><span className="commercial-nav-label">{signingOut ? "A sair…" : "Sair"}</span></Button></div>
    </aside>
    <div className="commercial-workspace">
      <header className="commercial-topbar flex h-16 items-center justify-between gap-3 border-b border-border px-5 md:px-9"><div className="flex items-center gap-3"><Button variant="ghost" size="icon" title={collapsed ? "Expandir menu" : "Recolher menu"} aria-label={collapsed ? "Expandir menu" : "Recolher menu"} onClick={() => setCollapsed(!collapsed)} className="hidden md:inline-flex">{collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}</Button><span className="text-sm text-muted-foreground lg:hidden">MM Club <span className="mx-2 text-border">/</span> Webinar</span><WebinarPill /></div></header>
      <main className={fullBleed ? "" : "mx-auto max-w-[1440px] px-4 py-5 sm:px-5 sm:py-6 md:px-8 md:py-8"}><Outlet /></main>
    </div>
  </div>;
}
