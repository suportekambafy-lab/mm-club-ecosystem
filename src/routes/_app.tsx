import { AccountMenu } from "@/components/mm/account-menu";
import { createFileRoute, Link, Outlet, redirect, useRouter, useRouterState } from "@tanstack/react-router";
import { SupportWidget } from "@/components/mm/support-widget";
import { useEffect, useState, useSyncExternalStore } from "react";
import { NAVY_HEX } from "@/components/landing/navy-chrome";
import { cachedAvatarUrl, resolveAvatarUrl } from "@/lib/avatar-cache";
import {
  subscribe as subscribeOverlay,
  getQuizModalOpen as getOverlayOpen,
} from "@/lib/quiz-visibility";


import {
  LayoutDashboard,
  GraduationCap,
  Bot,
  Wrench,
  Radio,
  Podcast,
  Users,
  CalendarDays,
  
  LogOut,
  LogIn,
  ShoppingBag,
  Star,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Sun,
  Moon,
  SunMoon,
  Home,
  UserRound,
  ShieldCheck,
  Clapperboard,
  Award,
  Sparkles,
  MoreHorizontal,
} from "lucide-react";
import { useTheme } from "@/lib/theme";
import { toast } from "sonner";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { clearIntendedPlan } from "@/lib/intended-plan";
import { ensureMyTeamAccess } from "@/lib/commercial/team.functions";
import { claimWelcomeStudioCredits } from "@/lib/studio-welcome.functions";
import { MMLogo } from "@/components/mm/logo";
import { NotificationsBell } from "@/components/mm/notifications";
import { NotificationsPrompt } from "@/components/mm/notifications-prompt";
import { isLockedPath } from "@/lib/member-access";
import { DebtBanner } from "@/components/mm/debt-banner";
import { CancelBanner } from "@/components/mm/cancel-banner";
import { AccessExpiryBanner, useClubAccessExpiry } from "@/components/mm/access-expiry";
import { PaymentMigrationBanner } from "@/components/mm/payment-migration-banner";
import { ViewAsBar } from "@/components/admin/view-as-bar";
import { useViewAs } from "@/hooks/use-view-as";

import { cn } from "@/lib/utils";
// Boot-time: apply admin overrides to in-memory data
import "@/data/admin-store";
import { endLocalSession, useSessionGuard } from "@/lib/security/session-guard";
import { pingLastSeen } from "@/lib/last-seen";
import { dropLocalSession, ensureLiveSession } from "@/lib/session-health";
import { reportSessionDiagnostic } from "@/lib/security.functions";
import { thumbSrc } from "@/components/mm/studio/media-thumb";



export const Route = createFileRoute("/_app")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getSession();

    if (!data.session) {
      throw redirect({
        to: "/auth",
        search: { redirect: location.pathname } as never,
        replace: true,
      });
    }

    const userId = data.session.user.id;

    // Sessão expirada em silêncio: as funções correm como anónimo e falham.
    // Renovamos a sessão e repetimos antes de decidir o acesso.
    let roleRes = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (roleRes.error) {
      await supabase.auth.refreshSession().catch(() => null);
      roleRes = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    }
    const isAdmin = roleRes.data;

    let hasAccess = true;

    if (!isAdmin) {
      // Access is decided by Entitlements, never by a payment status.
      let accessRes = await supabase.rpc("has_feature", {
        _user_id: userId,
        _feature: "academy.access",
      });
      if (accessRes.error) {
        await supabase.auth.refreshSession().catch(() => null);
        accessRes = await supabase.rpc("has_feature", {
          _user_id: userId,
          _feature: "academy.access",
        });
      }
      // Erro persistente ≠ sem acesso: não mandamos um membro para o checkout.
      hasAccess = accessRes.error ? true : Boolean(accessRes.data);

      // Equipa (SDR, Closer, Atendente): o acesso de aluno é dado na hora, se ainda faltar.
      if (!hasAccess) {
        const team = await ensureMyTeamAccess().catch((e) => { console.error("[team-access]", e); return null; });
        if (team?.granted) hasAccess = true;
      }

      if (!hasAccess) {
        // Quem já foi membro entra sempre — só com o conteúdo trancado.
        const { data: subs } = await supabase
          .from("billing_subscriptions")
          .select("id")
          .eq("user_id", userId)
          .limit(1);
        const { data: previousGrants } = await supabase.from("entitlement_grants").select("id").eq("user_id",userId).eq("feature_key","academy.access").limit(1);
        const wasMember = (subs ?? []).length > 0 || (previousGrants ?? []).length > 0;

        if (!wasMember) {
          // Já não vendemos assinaturas: quem não tem acesso fala com o suporte (antes ia para os Planos).
          clearIntendedPlan();
          throw redirect({ to: "/suporte", search: { sem_acesso: 1 } as never, replace: true });
        }

        if (isLockedPath(location.pathname)) {
          throw redirect({ to: "/perfil", replace: true });
        }
      } else {
        clearIntendedPlan();
      }
    }


    // Club Code gate — force acceptance on first login.
    // Uma falha de leitura NUNCA pode bloquear quem já é membro: tentamos
    // algumas vezes e, se mesmo assim falhar, deixamos passar.
    type ProfileGate = {
      club_code_accepted_at?: string | null;
      onboarding_completed_at?: string | null;
    };
    const readProfile = async () => {
      let profile: ProfileGate | null = null;
      let profileRead = false;
      for (let attempt = 0; attempt < 3; attempt++) {
        const { data: prof, error } = await supabase
          .from("profiles")
          .select("club_code_accepted_at, onboarding_completed_at")
          .eq("id", userId)
          .maybeSingle();
        if (!error) {
          profile = prof as ProfileGate | null;
          profileRead = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
      }
      return { profile, profileRead };
    };

    let { profile, profileRead } = await readProfile();

    // Todos os membros têm perfil. Se a leitura "correu bem" mas não veio
    // linha nenhuma, o pedido saiu sem sessão válida (token expirado no
    // dispositivo, refresh falhado…). Validamos a sessão com o servidor,
    // tentamos repará-la e só depois voltamos a ler.
    if (profileRead && !profile) {
      const health = await ensureLiveSession();
      if (!health.ok) {
        void reportSessionDiagnostic({
          data: {
            where: "app.gate",
            reason: health.reason,
            userId,
            skewSeconds: health.skewSeconds,
            hadSession: true,
            profileRead,
            profileFound: false,
            online: typeof navigator !== "undefined" ? navigator.onLine : undefined,
            standalone:
              typeof window !== "undefined"
                ? window.matchMedia?.("(display-mode: standalone)").matches
                : undefined,
          },
        }).catch(() => {});
        await dropLocalSession();
        throw redirect({
          to: "/auth",
          search: { redirect: location.pathname } as never,
          replace: true,
        });
      }
      ({ profile, profileRead } = await readProfile());
    }

    // Só bloqueamos quando lemos mesmo o perfil e ele diz que falta aceitar.
    const codeAccepted = !profileRead || !profile || Boolean(profile.club_code_accepted_at);
    if (!codeAccepted && location.pathname !== "/codigo") {
      throw redirect({ to: "/codigo", replace: true });
    }

    // Onboarding guiado pós-pagamento — três passos antes de usar a app.
    const onboarded = !profileRead || Boolean(profile?.onboarding_completed_at);
    if (
      codeAccepted &&
      !onboarded &&
      location.pathname !== "/bem-vindo" &&
      !location.pathname.startsWith("/academia") &&
      location.pathname !== "/comunidade"
    ) {
      throw redirect({ to: "/bem-vindo", replace: true });
    }

    // Oferta de boas-vindas do MM Studio (uma vez por conta; o servidor decide e nunca repete).
    if (hasAccess && typeof window !== "undefined" && !sessionStorage.getItem(`mm-welcome-credits:${userId}`)) {
      sessionStorage.setItem(`mm-welcome-credits:${userId}`, "1");
      void claimWelcomeStudioCredits()
        .then((r) => {
          if (r?.granted) toast.success("Bem-vindo! Recebeste créditos no MM Studio para criar 1 vídeo e 1 imagem.");
        })
        .catch((e) => console.error("[welcome-credits]", e));
    }

    return { authUser: data.session.user, codeAccepted, hasAccess };
  },

  component: AppLayout,
});

type NavTo = "/dashboard" | "/academia" | "/certificados" | "/jade" | "/ferramentas" | "/lives" | "/mmcast" | "/comunidade" | "/shorts" | "/eventos" | "/perfil" | "/codigo" | "/ajuda" | "/parceiros" | "/servicos";
type NavItem = {
  to: NavTo;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  soon?: boolean;
  isNew?: boolean;
  /** Etiqueta curta à direita (ex.: "Quarta"). */
  tag?: string;
  group: "top" | "aprender" | "criar" | "clube";
};

const NAV_GROUPS: Array<{ id: NavItem["group"]; label: string | null }> = [
  { id: "top", label: null },
  { id: "aprender", label: "Aprender" },
  { id: "criar", label: "Criar" },
  { id: "clube", label: "Clube" },
];

// Menu em três grupos: aprender, criar e o clube.
const navItems: NavItem[] = [
  { to: "/dashboard", label: "Início", icon: Home, exact: true, group: "top" },
  { to: "/academia", label: "Academia", icon: GraduationCap, group: "aprender" },
  { to: "/lives", label: "Ao Vivo", icon: Radio, tag: "Quarta", group: "aprender" },
  { to: "/mmcast", label: "MMCast", icon: Podcast, isNew: true, group: "aprender" },
  { to: "/shorts", label: "MM Shorts", icon: Clapperboard, group: "aprender" },
  { to: "/certificados", label: "Certificados", icon: Award, group: "aprender" },
  { to: "/jade", label: "MM Inteligence", icon: Sparkles, group: "criar" },
  { to: "/ferramentas", label: "Ferramentas", icon: Wrench, group: "criar" },
  { to: "/servicos", label: "Serviços individuais", icon: ShoppingBag, isNew: true, group: "criar" },
  { to: "/comunidade", label: "Comunidade", icon: Users, group: "clube" },
  { to: "/eventos", label: "Eventos", icon: CalendarDays, soon: true, group: "clube" },
  { to: "/codigo", label: "Código do Clube", icon: ShieldCheck, group: "clube" },
];

const flatNav = navItems;

function AppLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const router = useRouter();
  const { authUser: initialAuthUser, codeAccepted: initialCodeAccepted, hasAccess: ownAccess } = Route.useRouteContext() as { authUser: User; codeAccepted: boolean; hasAccess: boolean };
  // Modo admin "ver como cliente": o acesso passa a ser o do membro escolhido.
  const viewAs = useViewAs();
  // Em modo cliente a sessão já é do membro, logo o acesso real é o dele.
  const accessState = useClubAccessExpiry(initialAuthUser.id);
  const hasAccess = accessState?.hasAccess ?? ownAccess;
  const contentLocked = !hasAccess && (isLockedPath(pathname) || /^\/academia\/[^/]+\/(?!$)/.test(pathname));
  const { preference: themePref, toggle: toggleTheme, mounted: themeMounted } = useTheme();
  const codeAccepted = initialCodeAccepted;
  const [authUser, setAuthUser] = useState<User | null>(initialAuthUser);
  const [avatarSrc, setAvatarSrc] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useSessionGuard(authUser?.id ?? null);
  // Nova identidade (azul-marinho, branco e dourado) só na área dos alunos.
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("brand-navy");
    // Zonas do iPhone (barra de estado e indicador) com a cor das barras:
    // branco no modo claro, azul-marinho no escuro.
    const paint = () => {
      const color = html.classList.contains("dark") ? NAVY_HEX : "#ffffff";
      html.style.backgroundColor = color;
      document.body.style.backgroundColor = color;
      let metas = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
      if (metas.length === 0) {
        const m = document.createElement("meta");
        m.name = "theme-color";
        document.head.appendChild(m);
        metas = [m];
      }
      metas.forEach((m) => (m.content = color));
    };
    paint();
    const obs = new MutationObserver(paint);
    obs.observe(html, { attributes: true, attributeFilter: ["class"] });
    let link = document.getElementById("mm-accent-font") as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.id = "mm-accent-font";
      link.rel = "stylesheet";
      link.href = "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@1&display=swap";
      document.head.appendChild(link);
    }
    return () => {
      obs.disconnect();
      html.classList.remove("brand-navy");
      html.style.backgroundColor = "";
      document.body.style.backgroundColor = "";
    };
  }, []);
  useEffect(() => {
    if (authUser?.id) void pingLastSeen(authUser.id);
  }, [authUser?.id]);

  // MM Partners: liga o membro a quem o convidou (uma única vez por conta).
  useEffect(() => {
    if (!authUser?.id) return;
    let cancelled = false;
    void (async () => {
      const ref = await import("@/lib/partner-ref");
      const code = ref.pendingPartnerRef();
      if (!code || cancelled) return;
      const { claimPartnerReferral } = await import("@/lib/partners.functions");
      try {
        const res = await claimPartnerReferral({ data: { code, source: "link" } });
        // Só apaga o código quando ficou ligado; senão tenta na próxima visita
        // (ex.: parceiro ainda à espera de aprovação).
        if ((res as { ok?: boolean } | null)?.ok) ref.clearPartnerRef();
      } catch {
        /* tenta de novo numa próxima visita */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authUser?.id]);


  useEffect(() => {
    setCollapsed(window.localStorage.getItem("mm.sidebar.collapsed") === "1");
  }, []);


  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("mm.sidebar.collapsed", collapsed ? "1" : "0");
    }
  }, [collapsed]);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "SIGNED_OUT") {
        setAuthUser(null);
        return;
      }
      if (event === "USER_UPDATED" || event === "SIGNED_IN") {
        const nextUser = s?.user ?? null;
        if (!nextUser) return;
        setAuthUser((current) => {
          if (current?.id === nextUser.id && event !== "USER_UPDATED") return current;
          return nextUser;
        });
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Load user's avatar from private bucket (com cache — aparece instantâneo)
  useEffect(() => {
    let cancelled = false;
    if (!authUser) {
      setAvatarSrc(null);
      return;
    }
    const pathKey = `mm:avatar_path:${authUser.id}`;
    const knownPath =
      typeof window !== "undefined" ? window.localStorage.getItem(pathKey) : null;
    const cached = cachedAvatarUrl(knownPath);
    if (cached) setAvatarSrc(cached);
    else if (knownPath) void resolveAvatarUrl(knownPath).then((u) => {
      if (!cancelled && u) setAvatarSrc(u);
    });

    (async () => {
      const { data: prof } = await supabase
        .from("profiles")
        .select("avatar_url")
        .eq("id", authUser.id)
        .maybeSingle();
      const path = prof?.avatar_url ?? null;
      if (cancelled) return;
      if (typeof window !== "undefined") {
        if (path) window.localStorage.setItem(pathKey, path);
        else window.localStorage.removeItem(pathKey);
      }
      if (!path) {
        setAvatarSrc(null);
        return;
      }
      const url = await resolveAvatarUrl(path);
      if (!cancelled) setAvatarSrc(url);
    })();
    return () => {
      cancelled = true;
    };
  }, [authUser]);


  // Plan tier label (name only, no billing period)
  const [planLabel, setPlanLabel] = useState<string>("Membro MM Club");
  useEffect(() => {
    let cancelled = false;
    if (!authUser) return;
    (async () => {
      const { data: isAdmin } = await supabase.rpc("has_role", {
        _user_id: authUser.id,
        _role: "admin",
      });
      if (isAdmin) {
        if (!cancelled) setPlanLabel("Admin · Acesso total");
        return;
      }
      const { data: sub } = await supabase
        .from("billing_subscriptions")
        .select("status, product:catalog_products(name), price:catalog_prices!billing_subscriptions_price_id_fkey(interval, display_label, amount_cents)")
        .eq("user_id", authUser.id)
        .in("status", ["active", "trialing", "past_due", "grace_period"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (cancelled) return;
      const row = sub as unknown as {
        status?: string | null;
        product?: { name?: string } | null;
        price?: {
          interval?: string;
          display_label?: string | null;
          amount_cents?: number | null;
        } | null;
      } | null;
      const isTrial = row?.status === "trialing";
      const promo = isPromoLabel(row?.price?.display_label);
      if (isTrial && row?.price?.display_label) {
        setPlanLabel(row.price.display_label);
      } else if (row?.price?.display_label && !promo) {
        setPlanLabel(row.price.display_label);
      } else {
        setPlanLabel(
          tierFromAmount(row?.price?.amount_cents, row?.price?.interval) ||
            stripTrialSuffix(tierName(row?.product?.name, row?.price?.interval)),
        );
      }


    })();
    return () => {
      cancelled = true;
    };
  }, [authUser]);

  // Gate: require account to access any /_app route
  useEffect(() => {
    if (authUser === null) {
      const redirect = pathname && pathname !== "/auth" ? pathname : "/";
      router.navigate({ to: "/auth", search: { redirect } as never, replace: true });
    }
  }, [authUser, pathname, router]);

  // Native-app feel: lock the page itself, let only the content column scroll
  // (same approach used on the MM Inteligence chat screen).
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prev = {
      htmlOverflow: html.style.overflow,
      htmlHeight: html.style.height,
      bodyOverflow: body.style.overflow,
      bodyHeight: body.style.height,
      overscroll: body.style.overscrollBehavior,
    };
    html.style.overflow = "hidden";
    html.style.height = "100%";
    body.style.overflow = "hidden";
    body.style.height = "100%";
    body.style.overscrollBehavior = "none";
    return () => {
      html.style.overflow = prev.htmlOverflow;
      html.style.height = prev.htmlHeight;
      body.style.overflow = prev.bodyOverflow;
      body.style.height = prev.bodyHeight;
      body.style.overscrollBehavior = prev.overscroll;
    };
  }, []);

  // Route changes must reset the inner scroll container, not the window.
  useEffect(() => {
    document.querySelector("[data-app-scroll]")?.scrollTo({ top: 0 });
  }, [pathname]);

  // Never render protected content after the session is cleared.
  if (!authUser) {
    return <div className="min-h-screen bg-background" />;
  }


  const handleSignOut = async () => {
    await endLocalSession();
    await supabase.auth.signOut();
    setAuthUser(null);
  };


  const displayName =
    (authUser?.user_metadata?.display_name as string | undefined) ??
    authUser?.email?.split("@")[0] ??
    "MM";
  const initials = displayName
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const isActive = (to: string, exact?: boolean) =>
    exact ? pathname === to : pathname === to || pathname.startsWith(to + "/");

  // O botão mostra o modo atual e passa ao seguinte: Automático → Claro → Escuro.
  const ThemeIcon = themePref === "auto" ? SunMoon : themePref === "light" ? Sun : Moon;
  const themeLabel =
    themePref === "auto"
      ? "Tema automático: claro de dia, escuro à noite"
      : themePref === "light"
        ? "Tema claro"
        : "Tema escuro";

  const SidebarInner = ({ compact }: { compact: boolean }) => (
    <>
      <div className={cn("flex h-20 items-center pt-[env(safe-area-inset-top)]", compact ? "justify-center px-2" : "justify-between px-6")}>
        {compact ? (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            aria-label="Expandir sidebar"
            className="rounded-lg p-2 text-muted-foreground transition hover:bg-sidebar-accent hover:text-foreground"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        ) : (
          <>
            <MMLogo gold />
            <div className="flex items-center gap-1">
              {/* Desktop collapse */}
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                aria-label="Fechar sidebar"
                className="hidden rounded-lg p-2 text-muted-foreground transition hover:bg-sidebar-accent hover:text-foreground lg:inline-flex"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
              {/* Mobile close */}
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Fechar menu"
                className="rounded-lg p-2 text-muted-foreground transition hover:bg-sidebar-accent hover:text-foreground lg:hidden"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
      </div>

      <nav aria-label="Menu principal" className={cn("flex-1 overflow-y-auto pb-4", compact ? "px-2 pt-2" : "px-3 pt-1")}>
        {NAV_GROUPS.map((group) => {
          const items = navItems.filter((i) => i.group === group.id);
          return (
            <div key={group.id} className={cn(group.label && (compact ? "mt-3 border-t border-border pt-3" : "mt-5"))}>
              {group.label && !compact && (
                <p className="px-3 pb-1.5 text-[10.5px] font-medium uppercase tracking-[0.2em] text-muted-foreground/80">{group.label}</p>
              )}
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.to, item.exact);
                  const locked =
                    (!codeAccepted && item.to !== "/codigo") ||
                    (!hasAccess && isLockedPath(item.to));
                  if (item.soon || locked) {
                    const badge = locked ? "Bloqueado" : "Em breve";
                    return (
                      <div
                        key={item.to}
                        title={compact ? `${item.label} — ${badge}` : undefined}
                        aria-disabled="true"
                        className={cn(
                          "flex cursor-not-allowed items-center rounded-xl text-muted-foreground/60",
                          compact ? "justify-center px-2 py-3" : "gap-3 px-3 py-2.5 text-[13.5px] font-medium",
                        )}
                      >
                        <Icon className="h-[18px] w-[18px] shrink-0 text-muted-foreground/50" />
                        {!compact && (
                          <>
                            <span className="min-w-0 flex-1 truncate">{item.label}</span>
                            <span className="shrink-0 whitespace-nowrap rounded-full bg-surface-2 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                              {badge}
                            </span>
                          </>
                        )}
                      </div>
                    );
                  }
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      title={compact ? item.label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group relative flex items-center rounded-xl transition-colors duration-200",
                        compact ? "justify-center px-2 py-3" : "gap-3 px-3 py-2.5 text-[13.5px] font-medium",
                        active
                          ? "bg-foreground/[0.06] text-foreground before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-primary"
                          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-[18px] w-[18px] shrink-0 transition",
                          active ? "text-primary" : "text-muted-foreground/80 group-hover:text-foreground",
                        )}
                      />
                      {!compact && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                      {!compact && (item.isNew || item.tag) && (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-primary/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-primary">
                          {item.isNew ? "Novo" : item.tag}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className={cn(compact ? "border-t border-border p-2" : "p-3")}>
        {authUser ? (
          compact ? (
            <AccountMenu avatarSrc={avatarSrc} initials={initials} displayName={displayName} onSignOut={handleSignOut} onPicked={() => setMobileOpen(false)} />
          ) : (
            <div className="flex items-center gap-2 rounded-2xl bg-surface-1 px-2 py-2 ring-1 ring-[color:var(--hairline)]">
              <AccountMenu expanded avatarSrc={avatarSrc} initials={initials} displayName={displayName} planLabel={planLabel} onSignOut={handleSignOut} onPicked={() => setMobileOpen(false)} />
              <button
                onClick={handleSignOut}
                aria-label="Sair"
                className="shrink-0 rounded-lg p-2 text-muted-foreground transition hover:bg-sidebar-accent hover:text-foreground"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          )

        ) : authUser === null ? (
          <Link
            to="/auth"
            title={compact ? "Entrar" : undefined}
            className={cn(
              "flex items-center rounded-lg text-sm text-muted-foreground transition hover:bg-sidebar-accent hover:text-foreground",
              compact ? "justify-center px-2 py-2.5" : "gap-3 px-3 py-2.5",
            )}
          >
            <LogIn className="h-4 w-4" />
            {!compact && <span className="flex-1">Entrar</span>}
          </Link>
        ) : (
          <div className="h-9" />
        )}
      </div>
    </>
  );

  return (
    <div
      className="h-[100svh] max-h-[100svh] max-w-full overflow-hidden bg-background text-foreground lg:h-dvh lg:max-h-dvh"
      style={{ ["--mm-sidebar-w" as string]: collapsed ? "76px" : "288px" } as React.CSSProperties}
    >

      {/* Desktop Sidebar */}
      <aside
        data-brand-nav
        className={cn(
          "fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-border bg-sidebar transition-[width] duration-200 ease-out lg:flex",
          collapsed ? "w-[76px]" : "w-72",
        )}
      >
        <SidebarInner compact={collapsed} />
      </aside>

      {/* Mobile drawer */}
      <div
        className={cn(
          "fixed inset-0 z-50 lg:hidden",
          mobileOpen ? "pointer-events-auto" : "pointer-events-none",
        )}
        aria-hidden={!mobileOpen}
      >
        <div
          onClick={() => setMobileOpen(false)}
          className={cn(
            "absolute inset-0 bg-background/70 backdrop-blur-sm transition-opacity duration-200",
            mobileOpen ? "opacity-100" : "opacity-0",
          )}
        />
        <aside
          data-brand-nav
          className={cn(
            "absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-border bg-sidebar shadow-2xl transition-transform duration-200 ease-out",
            mobileOpen ? "translate-x-0" : "-translate-x-full",
          )}
        >
          <SidebarInner compact={false} />
        </aside>
      </div>

      {/* Main */}
      <div
        data-app-scroll
        key="app-scroll"
        className={cn(
          "relative h-full min-w-0 max-w-full overflow-y-auto overflow-x-clip overscroll-none transition-[padding] duration-200 ease-out [-webkit-overflow-scrolling:touch]",
          collapsed ? "lg:pl-[76px]" : "lg:pl-72",
        )}
      >
        {/* Topbar — hidden on immersive routes */}
        {pathname !== "/shorts" && (
        <header data-app-topbar className={cn("top-0 z-30 grid max-w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-3 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 sm:gap-4 sm:px-4 sm:pt-[calc(env(safe-area-inset-top)+1rem)] sm:pb-4 md:px-8 md:pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:flex", "sticky overflow-x-clip bg-background/80 backdrop-blur-xl")}>

          {/* Mobile: menu button opens the slide-in sidebar */}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Abrir menu"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-1 text-foreground ring-1 ring-border transition hover:bg-surface-2 lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          {/* Mobile logo */}
          <div className="flex min-w-0 items-center lg:hidden">
            <MMLogo gold className="min-w-0 max-[374px]:[&>span]:hidden" />
          </div>

          <div
            className={cn(
              "col-start-3 flex min-w-0 items-center justify-end gap-1.5 sm:gap-3 lg:col-start-auto lg:flex-1",
            )}
          >
            {/* Greeting moved into cinematic dashboard hero — topbar stays minimal */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = toggleTheme();
                  toast(
                    next === "auto"
                      ? "Tema automático: claro de dia, escuro à noite"
                      : next === "light"
                        ? "Tema claro"
                        : "Tema escuro",
                    { id: "mm-theme", duration: 2200 },
                  );
                }}
                aria-label={themeLabel}
                title={themeLabel}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2 text-muted-foreground transition hover:text-foreground sm:h-10 sm:w-10"
              >
                {themeMounted ? <ThemeIcon className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <NotificationsBell />
              <NotificationsPrompt />

              <AccountMenu avatarSrc={avatarSrc} initials={initials} displayName={displayName} onSignOut={handleSignOut} />
            </div>
          </div>
        </header>
        )}

        <main className={cn(
          pathname === "/shorts"
            ? "relative min-w-0 max-w-full overflow-x-clip"
            : /^\/lives\/[^/]+/.test(pathname)
              ? "relative min-w-0 max-w-full overflow-hidden lg:mx-auto lg:overflow-x-clip lg:px-8 lg:pt-8 lg:pb-12 lg:max-w-7xl xl:max-w-[1600px] 2xl:max-w-[1760px]"
              : "relative mx-auto min-w-0 max-w-7xl overflow-x-clip px-3 pb-28 pt-4 sm:px-4 sm:pt-6 md:px-8 md:pt-8 lg:pb-12 xl:max-w-[1600px] 2xl:max-w-[1760px]",
          // Início: sem caixa de pesquisa, a saudação sobe para junto do topo.
          pathname === "/dashboard" && "pt-1 sm:pt-1 md:pt-0",
        )}>
          {/* Ambient editorial glow — matches landing page atmosphere */}
          {pathname !== "/shorts" && (
          <div
            aria-hidden
            data-app-glow
            className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
            style={{
              background:
                "radial-gradient(50% 30% at 80% 0%, oklch(0.82 0.13 82 / 0.09), transparent 70%), radial-gradient(40% 25% at 10% 40%, oklch(0.55 0.22 285 / 0.06), transparent 70%)",
            }}
          />
          )}
          {viewAs ? <ViewAsBar target={viewAs} /> : null}
          {authUser && accessState?.expired && <AccessExpiryBanner expired={accessState.expired} expiresAt={accessState.expiresAt} />}
          {!hasAccess && authUser && !accessState?.expired ? (
            <DebtBanner userId={viewAs ? viewAs.userId : authUser.id} />
          ) : authUser && hasAccess ? (
            <>
              {null}
            </>
          ) : null}
          {authUser ? contentLocked ? <div className="py-12 text-center"><GraduationCap className="mx-auto mb-4 h-8 w-8 text-muted-foreground"/><h1 className="text-2xl font-semibold">O teu acesso terminou</h1><p className="mt-2 text-muted-foreground">Para renovar, entra em contacto com o suporte.</p><a href="mailto:geral@mmclub.pt" className="mt-4 inline-block text-primary underline underline-offset-4">Contactar o suporte</a></div> : <Outlet /> : <div className="min-h-[60vh]" />}
        </main>
      </div>

      {/* MM Suporte — apenas no Início e no Centro de Ajuda */}
      {(pathname === "/dashboard" || pathname === "/ajuda" || pathname.startsWith("/ajuda/")) && (
        <SupportWidget userName={displayName} />
      )}

      {/* Mobile Bottom Tab Bar */}
      <MobileTabBar
        pathname={pathname}
        initials={initials}
        avatarSrc={avatarSrc}
        onOpenMore={() => setMobileOpen(true)}
        immersive={pathname === "/shorts"}
      />
    </div>
  );
}

type TabItem = {
  to: NavTo;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
};

const mobileTabs: TabItem[] = [
  { to: "/dashboard", label: "Início", icon: Home, exact: true },
  { to: "/academia", label: "Academia", icon: GraduationCap },
  { to: "/lives", label: "Ao Vivo", icon: Radio },
  { to: "/jade", label: "IA", icon: Sparkles },
];

function MobileTabBar({
  pathname,
  initials,
  avatarSrc,
  onOpenMore,
  immersive = false,
}: {
  pathname: string;
  initials: string;
  avatarSrc: string | null;
  onOpenMore: () => void;
  immersive?: boolean;
}) {
  const overlayActive = useSyncExternalStore(
    subscribeOverlay,
    getOverlayOpen,
    () => false,
  );
  // Hide on lesson pages for a distraction-free view
  if (/^\/academia\/[^/]+\/[^/]+/.test(pathname)) return null;
  // Hide inside live rooms (immersive full-screen stage + controls)
  if (/^\/lives\/[^/]+\/sala/.test(pathname)) return null;


  const isActive = (to: string, exact?: boolean) =>
    exact ? pathname === to : pathname === to || pathname.startsWith(to + "/");

  const profileActive = pathname === "/perfil" || pathname.startsWith("/perfil/");

  return (
    <nav
      aria-label="Navegação principal"
      data-mobile-tabbar
      data-brand-nav={immersive ? undefined : ""}
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 flex justify-center lg:hidden transition-opacity",
        // Barra azul-marinho colada ao fundo; a zona do indicador do iPhone fica da mesma cor.
        immersive ? "px-3 pb-2" : "border-t border-border bg-background pb-[env(safe-area-inset-bottom)]",
        overlayActive && "pointer-events-none opacity-0",
      )}


    >

      <ul
        className={cn(
          "flex w-full max-w-md items-stretch transition-colors",
          immersive ? "rounded-[24px] bg-black/45 p-1.5 shadow-2xl ring-1 ring-white/15 backdrop-blur-2xl" : "px-1.5 pt-1",
        )}
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = isActive(tab.to, tab.exact);
          return (
            <li key={tab.to} className="flex-1">
              <Link
                to={tab.to}
                preload="intent"
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-[52px] flex-col items-center justify-center gap-1 rounded-[18px] text-[10.5px] font-semibold transition",
                  active
                    ? immersive
                      ? "text-white"
                      : "text-primary"
                    : immersive
                      ? "text-white/80 hover:text-white"
                      : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="h-[21px] w-[21px]" strokeWidth={active ? 2.3 : 1.9} />
                {tab.label}
              </Link>
            </li>
          );
        })}
        <li className="flex-1">
          <button
            type="button"
            onClick={onOpenMore}
            aria-label="Mais opções e perfil"
            className={cn(
              "flex h-[52px] w-full flex-col items-center justify-center gap-1 rounded-[18px] text-[10.5px] font-semibold transition",
              profileActive
                ? "text-primary"
                : immersive
                  ? "text-white/80 hover:text-white"
                  : "text-muted-foreground hover:text-foreground",
            )}
          >
            {avatarSrc ? (
              <span className="h-[21px] w-[21px] overflow-hidden rounded-full ring-1 ring-border">
                <img decoding="async" src={thumbSrc(avatarSrc, 128)} alt="" className="h-full w-full object-cover" />
              </span>
            ) : initials ? (
              <span className="flex h-[21px] w-[21px] items-center justify-center rounded-full bg-surface-2 text-[8.5px] font-bold">{initials}</span>
            ) : (
              <MoreHorizontal className="h-[21px] w-[21px]" />
            )}
            Mais
          </button>
        </li>
      </ul>
    </nav>
  );
}

/** Sidebar plan chip — the catalog is the source of truth for the name. */
function tierName(
  productName?: string | null,
  interval?: string | null,
): string {
  if (!productName) return "Membro MM Club";
  const clean = stripTrialSuffix(productName);
  return interval === "year" ? `${clean} Anual` : clean;
}

/** Remove sufixos promocionais de trial ("— 14 dias grátis") do nome do plano. */
/** Etiqueta promocional (trial), não serve como nome de plano pago. */
function isPromoLabel(label?: string | null): boolean {
  return !!label && /(dias|grátis|gratis|trial|teste|meses)/i.test(label);
}

/** Nome do escalão a partir do preço real do catálogo. */
function tierFromAmount(
  amountCents?: number | null,
  interval?: string | null,
): string | null {
  if (!amountCents) return null;
  if (interval === "year" || amountCents >= 24990) return "MM Club Elite";
  if (amountCents >= 14990) return "MM Club Plus";
  if (amountCents >= 2990) return "MM Club Start";
  return null;
}

function stripTrialSuffix(label: string): string {
  return (
    label
      .split(/\s*[—–-]\s*/)
      .filter((part) => !/(dias|grátis|gratis|trial|teste)/i.test(part))
      .join(" — ")
      .trim() || "Membro MM Club"
  );
}

