/**
 * Portal do atendente: a equipa entra, marca-se disponível, vê as conversas ao
 * vivo e responde aos membros. Sem ninguém disponível, a IA responde sozinha.
 * Mesmo aspeto do Comercial: menu azul-escuro, cartões, esqueletos ao carregar.
 */
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { formatDistanceToNowStrict } from "date-fns";
import { pt } from "date-fns/locale";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowUp,
  Bot,
  CheckCircle2,
  Clock,
  CreditCard,
  Headset,
  Inbox,
  LayoutGrid,
  Loader2,
  LogOut,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  UserPlus,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  addSupportAgent,
  agentClaimThread,
  agentCloseThread,
  agentDashboard,
  agentHeartbeat,
  agentReleaseThread,
  agentSendMessage,
  agentSendPaymentLink,
  agentSession,
  getAgentThread,
  listAgentThreads,
  listSupportPayLinks,
  listSupportTeam,
  removeSupportAgent,
  type AgentTeamMember,
  type AgentThreadRow,
} from "@/lib/support-agent.functions";
import { AI_FALLBACK_SECONDS } from "@/lib/support-routing";
import { formatWait } from "@/lib/support-dashboard";
import { supportLinkPrice } from "@/lib/support-payment";
import { dayWindow } from "@/lib/commercial/goal-rules";
import { MemberAvatar } from "@/components/mm/member-avatar";
import { SupportAppSetup } from "@/components/support/support-app-setup";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import mmIconGold from "@/assets/mm-icon-gold.png";
import { useNavyChrome } from "@/components/landing/navy-chrome";

type View = "fila" | "minhas" | "ativas" | "ia" | "fechadas";
type Screen = View | "painel";

const VIEWS: Array<{ id: View; label: string; icon: typeof Inbox }> = [
  { id: "fila", label: "Na fila", icon: Inbox },
  { id: "minhas", label: "As minhas", icon: Headset },
  { id: "ativas", label: "Em atendimento", icon: Users },
  { id: "ia", label: "Com a IA", icon: Bot },
  { id: "fechadas", label: "Encerradas", icon: CheckCircle2 },
];
const SCREENS: Screen[] = ["fila", "minhas", "ativas", "ia", "fechadas", "painel"];

export const Route = createFileRoute("/_authenticated/atendimento")({
  validateSearch: (s: Record<string, unknown>): { v?: Screen } => ({
    v: SCREENS.includes(s.v as Screen) ? (s.v as Screen) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Atendimento — MM Club" },
      { name: "description", content: "Portal da equipa de atendimento MM Club." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  beforeLoad: async ({ context }) => {
    try {
      // Fica em cache 5 minutos: mudar de vista não volta a perguntar ao servidor.
      const agent = await context.queryClient.ensureQueryData({
        queryKey: ["atendimento", "session"],
        queryFn: () => agentSession(),
        staleTime: 5 * 60_000,
      });
      return { agent };
    } catch {
      throw redirect({ to: "/atendimento-login", replace: true });
    }
  },
  component: AtendimentoPage,
});

function when(iso: string | null): string {
  if (!iso) return "";
  try {
    return formatDistanceToNowStrict(new Date(iso), { locale: pt });
  } catch {
    return "";
  }
}

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-PT", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Lisbon",
  });
}

function plain(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\((\/[^)]*)\)/g, "$1 ($2)")
    .replace(/\[([^\]]+)\]\(([^)]*)\)/g, "$1 ($2)");
}

const firstName = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] ?? "";

/** Pequeno aviso sonoro quando chega uma conversa nova à fila. */
function beep() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
    osc.onended = () => void ctx.close();
  } catch {
    /* sem som disponível */
  }
}

/** Segundos que passam, para as contagens ao vivo. */
function useNow(everyMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  return now;
}

function AtendimentoPage() {
  // Nova identidade: zonas do telemóvel (barra de estado) em azul-marinho.
  useNavyChrome();
  const { agent } = Route.useRouteContext();
  const { v } = Route.useSearch();
  const screen: Screen = v ?? "fila";
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [teamOpen, setTeamOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  // Modo claro/escuro (fica guardado neste browser).
  const [dark, setDark] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem("mm-support-theme") === "dark") setDark(true);
    } catch {
      /* sem armazenamento */
    }
  }, []);
  function toggleTheme() {
    const next = !dark;
    setDark(next);
    try {
      localStorage.setItem("mm-support-theme", next ? "dark" : "light");
    } catch {
      /* sem armazenamento */
    }
  }
  const themeClass = cn("admin-shell commercial-shell", dark && "support-dark");

  const heartbeatFn = useServerFn(agentHeartbeat);
  const listFn = useServerFn(listAgentThreads);

  // Presença: batimento a cada 30 s enquanto o portal está aberto.
  const presence = useQuery({
    queryKey: ["atendimento", "presence"],
    queryFn: () => heartbeatFn({ data: {} }),
    refetchInterval: 30_000,
    refetchIntervalInBackground: true,
  });
  const available = presence.data?.available ?? false;
  const team = presence.data?.team ?? [];
  const online = team.filter((t) => t.online);

  const toggle = useMutation({
    mutationFn: (next: boolean) => heartbeatFn({ data: { available: next } }),
    onSuccess: (res) => {
      qc.setQueryData(["atendimento", "presence"], res);
      toast.success(
        res.available
          ? "Estás disponível. As conversas novas vêm para a equipa."
          : "Estás indisponível.",
      );
    },
    onError: () => toast.error("Não foi possível mudar a disponibilidade."),
  });

  // Ao fechar o separador, deixa de contar como disponível.
  useEffect(() => {
    const off = () => {
      if (!available) return;
      void heartbeatFn({ data: { available: false } }).catch(() => undefined);
    };
    window.addEventListener("pagehide", off);
    return () => window.removeEventListener("pagehide", off);
  }, [available, heartbeatFn]);

  const view: View = screen === "painel" ? "fila" : screen;
  const threads = useQuery({
    queryKey: ["atendimento", "threads", view, search],
    queryFn: () => listFn({ data: { view, search } }),
    refetchInterval: 4000,
    refetchIntervalInBackground: true,
    placeholderData: keepPreviousData,
  });
  const counts = threads.data?.counts ?? { fila: 0, minhas: 0 };
  // Ao mudar de vista mostra o esqueleto; ao escrever na pesquisa mantém a lista anterior.
  const shownView = useRef<View | null>(null);
  if (threads.data && !threads.isPlaceholderData) shownView.current = view;
  const listReady = Boolean(threads.data) && shownView.current === view;

  // Aviso sonoro + título do separador quando a fila cresce.
  const lastQueue = useRef<number | null>(null);
  useEffect(() => {
    const n = counts.fila;
    if (lastQueue.current !== null && n > lastQueue.current && available) {
      beep();
      toast("Nova conversa na fila", { icon: <Inbox className="h-4 w-4" /> });
    }
    lastQueue.current = n;
    document.title = n > 0 ? `(${n}) Atendimento — MM Club` : "Atendimento — MM Club";
  }, [counts.fila, available]);

  function go(next: Screen) {
    setSelected(null);
    void navigate({ to: "/atendimento", search: next === "fila" ? {} : { v: next } });
  }

  async function signOut() {
    try {
      if (available) await heartbeatFn({ data: { available: false } });
    } catch {
      /* segue */
    }
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/atendimento-login", replace: true });
  }

  const screenLabel =
    screen === "painel" ? "Painel" : (VIEWS.find((x) => x.id === screen)?.label ?? "");

  return (
    <div
      className={cn(themeClass, "support-shell bg-background text-foreground", collapsed && "commercial-collapsed")}
      data-chat-open={selected ? "" : undefined}
    >
      <aside className="commercial-sidebar">
        <Link to="/atendimento" className="flex items-center gap-3 px-3 py-3">
          <img src={mmIconGold} alt="MM Club" className="h-9 w-9 shrink-0" />
          <div className="commercial-nav-label">
            <p className="text-lg font-semibold">MM Club</p>
            <p className="text-xs text-muted-foreground">Atendimento</p>
          </div>
        </Link>
        <nav aria-label="Atendimento" className="commercial-nav mt-4 flex gap-1 md:flex-col">
          <div className="contents md:block">
            <p className="crm-nav-group commercial-nav-label hidden md:block">CONVERSAS</p>
            {VIEWS.map(({ id, label, icon: Icon }) => {
              const n = id === "fila" ? counts.fila : id === "minhas" ? counts.minhas : 0;
              return (
                <Button
                  key={id}
                  variant="ghost"
                  className="commercial-nav-item w-full justify-start"
                  data-active={screen === id ? true : undefined}
                  title={label}
                  onClick={() => go(id)}
                >
                  <Icon className="shrink-0" />
                  <span className="commercial-nav-label flex-1 text-left">{label}</span>
                  {n > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-2 text-[11px] font-semibold text-white",
                        id === "fila" ? "bg-[oklch(0.62_0.19_45)]" : "bg-white/15",
                      )}
                    >
                      {n}
                    </span>
                  )}
                </Button>
              );
            })}
          </div>
          <div className="contents md:block">
            <p className="crm-nav-group commercial-nav-label hidden md:block">GESTÃO</p>
            <Button
              variant="ghost"
              className="commercial-nav-item w-full justify-start"
              data-active={screen === "painel" ? true : undefined}
              title="Painel"
              onClick={() => go("painel")}
            >
              <LayoutGrid className="shrink-0" />
              <span className="commercial-nav-label">Painel</span>
            </Button>
            <Button
              variant="ghost"
              className="commercial-nav-item w-full justify-start"
              title="Equipa"
              onClick={() => setTeamOpen(true)}
            >
              <UserRound className="shrink-0" />
              <span className="commercial-nav-label">Equipa</span>
            </Button>
          </div>
        </nav>
        <div className="commercial-sidebar-bottom space-y-3">
          <div className="commercial-nav-label px-3">
            <p className="mb-2 text-[11px] tracking-[0.06em] text-muted-foreground">
              DISPONÍVEIS AGORA
            </p>
            {presence.isLoading ? (
              <Skeleton className="h-8 w-28 bg-white/10" />
            ) : online.length ? (
              <div className="flex items-center">
                {online.slice(0, 5).map((p) => (
                  <span key={p.userId} className="relative -mr-2" title={p.name}>
                    <MemberAvatar
                      userId={p.userId}
                      name={p.name}
                      avatarUrl={p.avatarUrl}
                      size={32}
                      className="rounded-full ring-2 ring-[var(--commercial-nav-background)]"
                    />
                    <span className="sp-online-dot bg-emerald-500" />
                  </span>
                ))}
                <span className="ml-4 text-xs text-muted-foreground">{online.length} online</span>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Ninguém: a IA está a responder</p>
            )}
          </div>
          <Button
            variant="ghost"
            className="w-full justify-start text-muted-foreground"
            onClick={() => void signOut()}
            title="Sair"
          >
            <LogOut />
            <span className="commercial-nav-label">Sair</span>
          </Button>
        </div>
      </aside>

      <div className="commercial-workspace support-workspace">
        <header className="commercial-topbar flex h-16 shrink-0 items-center gap-2 border-b border-border px-3 sm:gap-3 md:px-6">
          <Button
            variant="ghost"
            size="icon"
            title={collapsed ? "Expandir menu" : "Recolher menu"}
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            onClick={() => setCollapsed(!collapsed)}
            className="hidden md:inline-flex"
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Button>
          <span className="hidden truncate text-sm text-muted-foreground lg:inline">
            MM Club <span className="mx-2 text-border">/</span> Atendimento{" "}
            <span className="mx-2 text-border">/</span>
            <span className="font-medium text-foreground">{screenLabel}</span>
          </span>
          <span className="truncate text-xs text-muted-foreground md:hidden">
            {online.length
              ? `${online.length} ${online.length === 1 ? "atendente online" : "atendentes online"}`
              : "IA a responder"}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => toggle.mutate(!available)}
              disabled={toggle.isPending || presence.isLoading}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition sm:px-4",
                available
                  ? "sp-ok border-transparent"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              <span
                className={cn(
                  "h-2.5 w-2.5 rounded-full",
                  available ? "bg-emerald-500" : "bg-muted-foreground/50",
                )}
              />
              {presence.isLoading ? "…" : available ? "Disponível" : "Indisponível"}
            </button>
            <SupportAppSetup />
            <Button
              variant="outline"
              size="icon"
              onClick={toggleTheme}
              title={dark ? "Modo claro" : "Modo escuro"}
              aria-label={dark ? "Modo claro" : "Modo escuro"}
            >
              {dark ? <Sun /> : <Moon />}
            </Button>
            <span className="hidden items-center gap-2.5 border-l border-border pl-3 sm:flex">
              <MemberAvatar userId={agent.userId} name={agent.name} avatarUrl={agent.avatarUrl} size={34} />
              <span className="hidden leading-tight xl:block">
                <span className="block text-sm font-semibold">{firstName(agent.name)}</span>
                <span className="block text-[11px] text-muted-foreground">
                  {agent.isAdmin ? "Administrador" : "Atendimento"}
                </span>
              </span>
            </span>
          </div>
        </header>

        {!available && !presence.isLoading && screen !== "painel" && (
          <div className="shrink-0 border-b border-border bg-muted px-4 py-2 text-xs text-muted-foreground md:px-6">
            Estás indisponível: as conversas novas não esperam por ti. Carrega em{" "}
            <strong className="text-foreground">Indisponível</strong> para começar a atender.
          </div>
        )}

        {screen === "painel" ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <Painel agentName={agent.name} />
          </div>
        ) : (
          <div className="flex min-h-0 flex-1">
            <section
              aria-label="Lista de conversas"
              className={cn(
                "flex min-h-0 w-full flex-col border-r border-border bg-card md:w-[340px] md:shrink-0",
                selected && "hidden md:flex",
              )}
            >
              <div className="space-y-3 border-b border-border p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h1 className="text-lg font-semibold">{screenLabel}</h1>
                  <span className="text-xs text-muted-foreground">
                    {listReady
                      ? view === "fila"
                        ? `${counts.fila} à espera`
                        : `${threads.data?.rows.length ?? 0} conversas`
                      : ""}
                  </span>
                </div>
                <label className="flex h-10 items-center gap-2 rounded-xl bg-muted px-3">
                  <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="sr-only">Procurar</span>
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Procurar por email"
                    className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                  />
                </label>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {!listReady ? (
                  <ListSkeleton />
                ) : threads.isError && !threads.data ? (
                  <p className="p-6 text-center text-sm text-destructive">
                    Não foi possível carregar as conversas.
                  </p>
                ) : (threads.data?.rows ?? []).length === 0 ? (
                  <div className="flex flex-col items-center gap-2 p-10 text-center text-sm text-muted-foreground">
                    <Inbox className="h-6 w-6" />
                    {view === "fila" ? "Ninguém à espera neste momento." : "Sem conversas aqui."}
                  </div>
                ) : (
                  <ul>
                    {(threads.data?.rows ?? []).map((t) => (
                      <ThreadItem
                        key={t.id}
                        t={t}
                        me={agent.userId}
                        active={selected === t.id}
                        onOpen={() => setSelected(t.id)}
                      />
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <section className={cn("flex min-h-0 min-w-0 flex-1", !selected && "hidden md:flex")}>
              {selected ? (
                <Conversation
                  key={selected}
                  threadId={selected}
                  me={agent.userId}
                  themeClass={themeClass}
                  onBack={() => setSelected(null)}
                />
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-sm text-muted-foreground">
                  <span className="grid h-12 w-12 place-items-center rounded-2xl bg-muted">
                    <MessageSquare className="h-5 w-5" />
                  </span>
                  Escolhe uma conversa à esquerda para responder.
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      <TeamDialog
        open={teamOpen}
        onOpenChange={setTeamOpen}
        isAdmin={agent.isAdmin}
        shellClass={themeClass}
      />
    </div>
  );
}

function ListSkeleton() {
  return (
    <div role="status" aria-label="A carregar conversas" className="motion-reduce:[&_*]:animate-none">
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="flex gap-3 border-b border-border/60 px-4 py-3.5" aria-hidden="true">
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex justify-between gap-3">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-10" />
            </div>
            <Skeleton className="h-3 w-full max-w-56" />
            <Skeleton className="h-4 w-20 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ThreadItem({
  t,
  me,
  active,
  onOpen,
}: {
  t: AgentThreadRow;
  me: string;
  active: boolean;
  onOpen: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        data-active={active ? "" : undefined}
        className="sp-thread flex w-full items-start gap-3 border-b border-border/60 px-4 py-3.5 text-left transition hover:bg-muted/60"
      >
        <MemberAvatar userId={t.userId} name={t.name} avatarUrl={t.avatarUrl} size={40} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className={cn("truncate text-sm", t.unread ? "font-semibold" : "font-medium")}>
              {t.name}
            </span>
            {t.unread && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Por ler" />}
            <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
              {when(t.lastMessageAt)}
            </span>
          </span>
          <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">
            {t.lastRole === "agent" ? "Equipa: " : t.lastRole === "assistant" ? "IA: " : ""}
            {t.lastMessage ? plain(t.lastMessage) : "—"}
          </span>
          <span className="mt-1.5 flex flex-wrap gap-1">
            {t.status === "queued" && <span className="sp-tag sp-wait">À espera {when(t.queuedAt)}</span>}
            {t.aiCovering && <span className="sp-tag sp-neutral">IA a responder</span>}
            {t.status === "active" && (
              <span className="sp-tag sp-ok">
                {t.assignedAgentId === me ? "Contigo" : `Com ${firstName(t.assignedAgentName) || "atendente"}`}
              </span>
            )}
            {t.status === "bot" && <span className="sp-tag sp-neutral">Com a IA</span>}
            {t.status === "closed" && <span className="sp-tag sp-neutral">Encerrada</span>}
          </span>
        </span>
      </button>
    </li>
  );
}

/** "0:32 para a IA" enquanto ninguém pega; depois "IA a responder". */
function AiCountdown({ queuedAt, aiCovering }: { queuedAt: string | null; aiCovering: boolean }) {
  const now = useNow();
  if (!queuedAt) return null;
  const left = Math.ceil(AI_FALLBACK_SECONDS - (now - Date.parse(queuedAt)) / 1000);
  if (aiCovering || left <= 0)
    return (
      <span className="sp-tag sp-neutral">
        <Bot className="h-3 w-3" /> IA a responder
      </span>
    );
  return (
    <span className="sp-tag sp-wait tabular-nums" title="Se ninguém assumir, a IA responde">
      <Clock className="h-3 w-3" /> {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} para a IA
    </span>
  );
}

function ConversationSkeleton() {
  return (
    <div role="status" aria-label="A abrir a conversa" className="flex flex-1 flex-col motion-reduce:[&_*]:animate-none">
      <div className="flex h-[68px] items-center gap-3 border-b border-border bg-card px-5" aria-hidden="true">
        <Skeleton className="h-10 w-10 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-48" />
        </div>
        <Skeleton className="ml-auto h-9 w-36" />
      </div>
      <div className="flex-1 space-y-4 p-6" aria-hidden="true">
        <Skeleton className="h-14 w-2/3 max-w-md rounded-2xl" />
        <Skeleton className="ml-auto h-12 w-1/2 max-w-sm rounded-2xl" />
        <Skeleton className="h-10 w-1/2 max-w-xs rounded-2xl" />
        <Skeleton className="ml-auto h-16 w-2/3 max-w-md rounded-2xl" />
      </div>
    </div>
  );
}

function Conversation({
  threadId,
  me,
  themeClass,
  onBack,
}: {
  threadId: string;
  me: string;
  themeClass: string;
  onBack: () => void;
}) {
  const qc = useQueryClient();
  const getFn = useServerFn(getAgentThread);
  const sendFn = useServerFn(agentSendMessage);
  const claimFn = useServerFn(agentClaimThread);
  const releaseFn = useServerFn(agentReleaseThread);
  const closeFn = useServerFn(agentCloseThread);
  const [text, setText] = useState("");
  const [infoOpen, setInfoOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const q = useQuery({
    queryKey: ["atendimento", "thread", threadId],
    queryFn: () => getFn({ data: { threadId } }),
    refetchInterval: 3000,
    refetchIntervalInBackground: true,
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["atendimento", "thread", threadId] });
    void qc.invalidateQueries({ queryKey: ["atendimento", "threads"] });
  };

  const send = useMutation({
    mutationFn: (body: string) =>
      sendFn({ data: { threadId, text: body, clientId: crypto.randomUUID() } }),
    onSuccess: () => {
      setText("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível enviar."),
  });
  const claim = useMutation({
    mutationFn: (force: boolean) => claimFn({ data: { threadId, force } }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message || "Não foi possível assumir."),
  });
  const release = useMutation({
    mutationFn: () => releaseFn({ data: { threadId } }),
    onSuccess: () => {
      toast.success("Conversa devolvida à fila.");
      refresh();
    },
    onError: () => toast.error("Não foi possível devolver."),
  });
  const close = useMutation({
    mutationFn: () => closeFn({ data: { threadId } }),
    onSuccess: () => {
      toast.success("Conversa encerrada.");
      refresh();
    },
    onError: () => toast.error("Não foi possível encerrar."),
  });

  const messages = q.data?.messages ?? [];
  const lastId = messages.at(-1)?.id;
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [lastId]);

  const thread = q.data?.thread;
  const member = q.data?.member;
  const mine = thread?.status === "active" && thread.assignedAgentId === me;
  const othersActive =
    thread?.status === "active" && thread.assignedAgentId && thread.assignedAgentId !== me;

  const statusLabel = useMemo(() => {
    if (!thread) return "";
    if (thread.status === "queued")
      return thread.aiCovering ? "Na fila · a IA está a responder entretanto" : `Na fila há ${when(thread.queuedAt)}`;
    if (thread.status === "active")
      return mine ? "Estás a atender" : `Com ${thread.assignedAgentName ?? "outro atendente"}`;
    if (thread.status === "closed") return "Encerrada";
    return "A IA está a responder";
  }, [thread, mine]);

  const name = firstName(member?.name);
  const quick = [
    `Olá${name ? ` ${name}` : ""}! Já estou a ver o teu caso.`,
    "Podes enviar-me o comprovativo ou uma captura de ecrã?",
    "Já está resolvido. Precisas de mais alguma coisa?",
  ];

  if (q.isLoading) return <ConversationSkeleton />;
  if (q.isError || !thread || !member) {
    return <p className="p-6 text-sm text-destructive">Não foi possível abrir esta conversa.</p>;
  }

  const panel = <MemberPanel member={member} />;

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-card px-3 py-3 md:px-5">
          <button
            type="button"
            onClick={onBack}
            className="grid h-10 w-8 place-items-center md:hidden"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <MemberAvatar userId={member.userId} name={member.name} avatarUrl={member.avatarUrl} size={40} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{member.name}</p>
            <p className={cn("truncate text-xs", mine ? "sp-ok-text font-medium" : "text-muted-foreground")}>
              {statusLabel}
            </p>
          </div>
          {thread.status === "queued" && (
            <AiCountdown queuedAt={thread.queuedAt} aiCovering={thread.aiCovering} />
          )}
          <Button
            variant="outline"
            size="icon"
            className="xl:hidden"
            onClick={() => setInfoOpen(true)}
            aria-label="Ficha do membro"
            title="Ficha do membro"
          >
            <UserRound />
          </Button>
          <div className="flex w-full gap-2 sm:w-auto">
            {!mine && !othersActive && (
              <Button className="flex-1 sm:flex-none" onClick={() => claim.mutate(false)} disabled={claim.isPending}>
                {claim.isPending ? <Loader2 className="animate-spin" /> : <Headset />}
                Assumir conversa
              </Button>
            )}
            {othersActive && (
              <Button
                variant="outline"
                className="flex-1 sm:flex-none"
                onClick={() => claim.mutate(true)}
                disabled={claim.isPending}
              >
                Assumir mesmo assim
              </Button>
            )}
            {mine && (
              <Button
                variant="outline"
                className="flex-1 sm:flex-none"
                onClick={() => release.mutate()}
                disabled={release.isPending}
              >
                Devolver à fila
              </Button>
            )}
            {thread.status !== "closed" && (
              <Button
                variant="outline"
                className="flex-1 sm:flex-none"
                onClick={() => close.mutate()}
                disabled={close.isPending}
              >
                <CheckCircle2 />
                Encerrar
              </Button>
            )}
          </div>
        </header>

        <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-5 md:px-7">
          {messages.length === 0 && <p className="text-sm text-muted-foreground">Sem mensagens.</p>}
          {messages.map((m) => {
            if (m.role === "system") {
              return (
                <p key={m.id} className="mx-auto max-w-[90%] text-center text-[11px] text-muted-foreground">
                  {m.content} · {clock(m.createdAt)}
                </p>
              );
            }
            const fromMember = m.role === "user";
            return (
              <div
                key={m.id}
                className={cn("flex items-end gap-2", fromMember ? "justify-start" : "justify-end")}
              >
                {fromMember && (
                  <MemberAvatar
                    userId={member.userId}
                    name={member.name}
                    avatarUrl={member.avatarUrl}
                    size={28}
                    className="hidden sm:block"
                  />
                )}
                <div
                  className={cn(
                    "max-w-[85%] whitespace-pre-wrap px-3.5 py-2.5 text-sm leading-relaxed sm:max-w-[70%]",
                    fromMember && "rounded-2xl rounded-bl-md border border-border bg-card",
                    m.role === "agent" && "rounded-2xl rounded-br-md bg-primary text-primary-foreground",
                    m.role === "assistant" && "sp-bubble-ai rounded-2xl rounded-br-md",
                  )}
                >
                  {!fromMember && (
                    <span
                      className={cn(
                        "mb-0.5 flex items-center gap-1 text-[11px] font-semibold",
                        m.role === "assistant" ? "text-primary" : "opacity-85",
                      )}
                    >
                      {m.role === "assistant" ? <Bot className="h-3 w-3" /> : <Headset className="h-3 w-3" />}
                      {m.role === "assistant" ? "IA" : `${firstName(m.senderName)} · Equipa MM`}
                    </span>
                  )}
                  {plain(m.content)}
                  <span className="mt-1 block text-[10.5px] opacity-60">{clock(m.createdAt)}</span>
                </div>
                {m.role === "agent" && (
                  <MemberAvatar
                    userId={m.senderId}
                    name={m.senderName}
                    avatarUrl={m.senderAvatar}
                    size={28}
                    className="hidden sm:block"
                  />
                )}
                {m.role === "assistant" && (
                  <span className="hidden h-7 w-7 shrink-0 place-items-center rounded-full bg-muted text-primary sm:grid">
                    <Bot className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <form
          className="shrink-0 space-y-2 px-3 pb-4 pt-2 md:px-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim() && !send.isPending) send.mutate(text.trim());
          }}
        >
          {othersActive ? (
            <p className="text-xs text-muted-foreground">
              Esta conversa está com {thread.assignedAgentName}. Para responder, carrega em “Assumir
              mesmo assim”.
            </p>
          ) : (
            thread.status !== "closed" && (
              <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
                <button
                  type="button"
                  onClick={() => setPayOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary transition hover:bg-primary/15"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  Links de pagamento
                </button>
                {quick.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setText((cur) => (cur.trim() ? `${cur.trim()} ${r}` : r));
                      inputRef.current?.focus();
                    }}
                    className="shrink-0 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground/80 transition hover:border-primary hover:text-foreground"
                  >
                    {r}
                  </button>
                ))}
              </div>
            )
          )}
          <div className="flex items-end gap-2 rounded-2xl border border-border bg-card py-2 pl-4 pr-2 shadow-sm focus-within:border-primary">
            <label htmlFor="sp-reply" className="sr-only">
              Resposta
            </label>
            <textarea
              id="sp-reply"
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (text.trim() && !send.isPending && !othersActive) send.mutate(text.trim());
                }
              }}
              rows={2}
              disabled={Boolean(othersActive)}
              placeholder={
                mine
                  ? "Escreve a resposta… (Enter envia, Shift+Enter muda de linha)"
                  : "Escreve a resposta (assumes a conversa ao enviar)…"
              }
              className="max-h-40 min-h-11 flex-1 resize-none bg-transparent py-1.5 text-[15px] outline-none placeholder:text-muted-foreground disabled:opacity-50 md:text-sm"
            />
            <button
              type="submit"
              disabled={!text.trim() || send.isPending || Boolean(othersActive)}
              aria-label="Enviar"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition disabled:opacity-40"
            >
              {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
            </button>
          </div>
        </form>
      </div>

      <aside
        aria-label="Ficha do membro"
        className="hidden w-[300px] shrink-0 overflow-y-auto border-l border-border bg-card p-5 xl:block"
      >
        {panel}
      </aside>
      <PayLinksDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        threadId={threadId}
        memberName={member.name}
        themeClass={themeClass}
        onSent={refresh}
      />
      <Dialog open={infoOpen} onOpenChange={setInfoOpen}>
        <DialogContent className={cn(themeClass, "max-w-sm")}>
          <DialogHeader>
            <DialogTitle>Ficha do membro</DialogTitle>
            <DialogDescription className="sr-only">Dados da conta de {member.name}</DialogDescription>
          </DialogHeader>
          {panel}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Todos os links de pagamento ativos: o atendente escolhe um e envia-o no chat. A venda fica do suporte. */
function PayLinksDialog({
  open,
  onOpenChange,
  threadId,
  memberName,
  themeClass,
  onSent,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  threadId: string;
  memberName: string;
  themeClass: string;
  onSent: () => void;
}) {
  const listFn = useServerFn(listSupportPayLinks);
  const sendFn = useServerFn(agentSendPaymentLink);
  const [search, setSearch] = useState("");
  const [note, setNote] = useState("");
  const q = useQuery({
    queryKey: ["atendimento", "pay-links", threadId],
    queryFn: () => listFn({ data: { threadId } }),
    enabled: open,
    staleTime: 15_000,
  });
  const send = useMutation({
    mutationFn: (linkId: string) =>
      sendFn({ data: { threadId, linkId, note: note.trim() || undefined } }),
    onSuccess: () => {
      toast.success("Link enviado no chat.");
      setNote("");
      onSent();
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível enviar o link."),
  });
  const term = search.trim().toLowerCase();
  const links = (q.data?.links ?? []).filter((l) => !term || l.title.toLowerCase().includes(term));
  const sent = q.data?.sent ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn(themeClass, "flex max-h-[88vh] max-w-lg flex-col gap-3")}>
        <DialogHeader>
          <DialogTitle>Enviar link de pagamento</DialogTitle>
          <DialogDescription>
            O link vai para {firstName(memberName) || "o membro"} aqui no chat. Se pagar, a venda conta para o suporte.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Procurar produto…"
            aria-label="Procurar produto"
            className="h-10 flex-1 bg-transparent text-sm outline-none"
          />
        </div>
        <ul className="-mx-1 min-h-0 flex-1 space-y-1 overflow-y-auto px-1">
          {q.isLoading &&
            [0, 1, 2, 3].map((i) => (
              <li key={i}>
                <Skeleton className="h-14 w-full rounded-xl" />
              </li>
            ))}
          {q.isError && <li className="py-3 text-sm text-destructive">Não foi possível carregar os links.</li>}
          {q.data && !links.length && (
            <li className="py-3 text-sm text-muted-foreground">
              {term ? "Nenhum link com esse nome." : "Não há links de pagamento ativos."}
            </li>
          )}
          {links.map((l) => (
            <li
              key={l.id}
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-2.5"
            >
              {l.coverUrl ? (
                <img src={l.coverUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" loading="lazy" />
              ) : (
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <CreditCard className="h-4 w-4" />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{l.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{supportLinkPrice(l)}</span>
              </span>
              <Button size="sm" onClick={() => send.mutate(l.id)} disabled={send.isPending}>
                {send.isPending && send.variables === l.id ? <Loader2 className="animate-spin" /> : null}
                Enviar
              </Button>
            </li>
          ))}
        </ul>
        <label className="block text-xs text-muted-foreground">
          Mensagem antes do link (opcional)
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="Aqui está o link para o pagamento:"
            className="mt-1 h-10 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none focus:border-primary"
          />
        </label>
        {sent.length > 0 && (
          <div className="border-t border-border pt-3">
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Já enviados nesta conversa</p>
            <ul className="space-y-1 text-xs">
              {sent.slice(0, 5).map((s) => (
                <li key={s.token} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate">
                    {s.title} · {s.byAi ? "IA" : firstName(s.agentName)} · {when(s.createdAt)}
                  </span>
                  <span className={cn("shrink-0 font-medium", s.paid ? "sp-ok-text" : "text-muted-foreground")}>
                    {s.paid ? "Pago" : "Por pagar"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

type MemberInfo = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  email: string | null;
  account: string;
  memberSince: string | null;
  messageCount: number;
  lastPayment: { amountCents: number; currency: string; paidAt: string } | null;
};

function MemberPanel({ member }: { member: MemberInfo }) {
  const since = member.memberSince
    ? new Date(member.memberSince).toLocaleDateString("pt-PT", { month: "short", year: "numeric" })
    : null;
  const money = (c: number, cur: string) =>
    new Intl.NumberFormat("pt-PT", { style: "currency", currency: cur || "EUR" }).format(c / 100);
  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center gap-2 text-center">
        <MemberAvatar userId={member.userId} name={member.name} avatarUrl={member.avatarUrl} size={72} />
        <div className="min-w-0">
          <p className="truncate font-semibold">{member.name}</p>
          {member.email && (
            <a href={`mailto:${member.email}`} className="block truncate text-xs text-muted-foreground hover:text-primary">
              {member.email}
            </a>
          )}
        </div>
        {since && <span className="sp-tag bg-primary/10 text-primary">Membro desde {since}</span>}
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <InfoBox label="Mensagens dele" value={String(member.messageCount)} />
        <InfoBox
          label="Último MMpay"
          value={member.lastPayment ? money(member.lastPayment.amountCents, member.lastPayment.currency) : "—"}
          hint={member.lastPayment ? new Date(member.lastPayment.paidAt).toLocaleDateString("pt-PT") : undefined}
        />
      </div>
      {member.account && (
        <div>
          <p className="mb-1.5 text-[11px] tracking-[0.06em] text-muted-foreground">CONTA</p>
          <p className="text-[13px] leading-relaxed text-foreground/85">{member.account}</p>
        </div>
      )}
    </div>
  );
}

function InfoBox({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="crm-numbox rounded-xl border border-border px-3 py-2.5">
      <p className="truncate text-[11px] text-muted-foreground">{label}</p>
      <p className="crm-num mt-0.5 font-semibold" style={{ fontSize: "1.05rem" }}>
        {value}
      </p>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/* ---------- Painel ---------- */

type Period = "today" | "7" | "30";
const PERIODS: Array<[Period, string]> = [
  ["today", "Hoje"],
  ["7", "7 dias"],
  ["30", "30 dias"],
];

function periodRange(p: Period): { fromIso: string; toIso: string; by: "hour" | "day" } {
  const now = new Date();
  const today = dayWindow(now);
  if (p === "today") return { fromIso: today.startIso, toIso: today.endIso, by: "hour" };
  const days = Number(p);
  const start = dayWindow(new Date(now.getTime() - (days - 1) * 864e5));
  return { fromIso: start.startIso, toIso: today.endIso, by: "day" };
}

function Painel({ agentName }: { agentName: string }) {
  const dashFn = useServerFn(agentDashboard);
  const [period, setPeriod] = useState<Period>("today");
  // A janela é recalculada uma vez por minuto (muda à meia-noite).
  const minute = Math.floor(useNow(60_000) / 60_000);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const range = useMemo(() => periodRange(period), [period, minute]);
  const q = useQuery({
    queryKey: ["atendimento", "dashboard", range.fromIso, range.toIso, range.by],
    queryFn: () => dashFn({ data: range }),
    refetchInterval: 30_000,
    placeholderData: keepPreviousData,
  });
  const d = q.data;
  const label = PERIODS.find(([k]) => k === period)?.[1].toLowerCase() ?? "";
  const hour = Number(
    new Date().toLocaleString("en-GB", { timeZone: "Europe/Lisbon", hour: "2-digit", hour12: false }),
  );
  const greeting = hour < 12 ? "Bom dia" : hour < 20 ? "Boa tarde" : "Boa noite";
  const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
  const loading = !d || (q.isPlaceholderData && q.isFetching);

  return (
    <div className="commercial-enter mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-5 md:px-8 md:py-7">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold sm:text-2xl">
            {greeting}
            {firstName(agentName) ? `, ${firstName(agentName)}` : ""}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {!d
              ? "A carregar os números…"
              : d.queueNow
                ? `${d.queueNow} ${d.queueNow === 1 ? "pessoa à espera" : "pessoas à espera"} agora.`
                : "Ninguém à espera agora."}
            {d && d.conversations ? ` A equipa respondeu a ${pct(d.answeredByTeam, d.conversations)}% das conversas (${label}).` : ""}
          </p>
        </div>
        <div className="flex gap-1.5" aria-label="Filtrar período">
          {PERIODS.map(([k, l]) => (
            <Button
              key={k}
              size="sm"
              variant={period === k ? "default" : "outline"}
              className="h-8 rounded-lg px-3 text-xs"
              onClick={() => setPeriod(k)}
            >
              {l}
            </Button>
          ))}
        </div>
      </section>

      <section aria-label="Indicadores" className="commercial-stagger grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi loading={!d} label="Na fila agora" value={String(d?.queueNow ?? 0)} hint={d ? `${d.activeNow} em atendimento` : ""} />
        <Kpi loading={loading} label={`Conversas · ${label}`} value={String(d?.conversations ?? 0)} hint={d && d.noReply ? `${d.noReply} ainda sem resposta` : "com mensagens dos membros"} />
        <Kpi loading={loading} label="Espera pela equipa" value={formatWait(d?.avgTeamReplySec ?? null)} hint="média até 1.ª resposta" />
        <Kpi loading={loading} label="Respondidas pela equipa" value={d ? `${pct(d.answeredByTeam, d.conversations)}%` : "—"} hint={d ? `${d.answeredByTeam} de ${d.conversations}` : ""} />
        <Kpi loading={loading} label="Só a IA respondeu" value={d ? `${pct(d.aiOnly, d.conversations)}%` : "—"} hint={d ? `${d.aiOnly} conversas` : ""} />
        <Kpi loading={loading} label={`Vendas pelo chat · ${label}`} value={d ? new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format((d.sales?.cents ?? 0) / 100) : "—"} hint={d ? `${d.sales?.count ?? 0} ${d.sales?.count === 1 ? "venda" : "vendas"}${d.sales?.aiCount ? ` · ${d.sales.aiCount} pela IA` : ""}` : ""} />
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <section className="crm-card p-4 sm:p-5" aria-label="Conversas por período">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold">
                Conversas por {range.by === "hour" ? "hora" : "dia"} · {label}
              </h2>
              <div className="flex gap-3 text-xs text-muted-foreground">
                <Legend className="bg-primary" label="Equipa" />
                <Legend className="bg-primary/40" label="Só IA" />
                <Legend className="bg-[oklch(0.75_0.12_65)]" label="Sem resposta" />
              </div>
            </div>
            {loading ? (
              <Skeleton className="mt-4 h-44 w-full" />
            ) : (
              <StackBars buckets={d!.buckets} by={range.by} />
            )}
          </section>

          <section className="crm-card p-4 sm:p-5" aria-label="Quem respondeu primeiro">
            <h2 className="text-[15px] font-semibold">Quem respondeu primeiro</h2>
            {loading ? (
              <Skeleton className="mt-4 h-16 w-full" />
            ) : d!.conversations === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Sem conversas neste período.</p>
            ) : (
              <FirstResponder d={d!} />
            )}
          </section>
        </div>

        <section className="crm-card p-4 sm:p-5" aria-label="Equipa">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[15px] font-semibold">Equipa · {label}</h2>
            {d && (
              <span className="text-xs text-muted-foreground">
                {d.team.filter((t) => t.online).length} de {d.team.length} disponíveis
              </span>
            )}
          </div>
          {loading ? (
            <div className="mt-3 space-y-3">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="h-10 w-10 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                  <Skeleton className="h-6 w-10" />
                </div>
              ))}
            </div>
          ) : (
            <ul className="mt-2">
              {d!.team.map((m) => (
                <li
                  key={m.userId}
                  className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 border-b border-border/60 py-2.5 last:border-0"
                >
                  <span className="relative">
                    <MemberAvatar userId={m.userId} name={m.name} avatarUrl={m.avatarUrl} size={40} />
                    <span
                      className={cn(
                        "absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-card",
                        m.online ? "bg-emerald-500" : "bg-muted-foreground/40",
                      )}
                    />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{m.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {m.online ? "Disponível agora" : "Indisponível"}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block font-semibold tabular-nums">{m.conversations}</span>
                    <span className="block text-[11px] text-muted-foreground">
                      {m.avgFirstReplySec != null ? `resp. ${formatWait(m.avgFirstReplySec)}` : "conversas"}
                    </span>
                  </span>
                </li>
              ))}
              {d!.team.length === 0 && (
                <li className="py-6 text-center text-sm text-muted-foreground">Ainda ninguém na equipa.</li>
              )}
            </ul>
          )}
        </section>
      </div>
      {d?.truncated && (
        <p className="text-xs text-muted-foreground">
          Há muitas mensagens neste período: os números contam só as primeiras 40 mil.
        </p>
      )}
    </div>
  );
}

function Kpi({ label, value, hint, loading }: { label: string; value: string; hint?: string; loading: boolean }) {
  return (
    <div className="crm-numbox crm-card p-3.5 sm:p-4">
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      {loading ? (
        <>
          <Skeleton className="mt-2.5 h-7 w-20" />
          <Skeleton className="mt-2.5 h-3 w-24" />
        </>
      ) : (
        <>
          <p className="crm-num mt-2 font-semibold">{value}</p>
          <p className="mt-1.5 truncate text-xs text-muted-foreground">{hint}</p>
        </>
      )}
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("h-2.5 w-2.5 rounded-[3px]", className)} />
      {label}
    </span>
  );
}

const WEEKDAY = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
function bucketTitle(key: string, by: "hour" | "day"): string {
  if (by === "hour") {
    const h = Number(key);
    return `${String(h).padStart(2, "0")}h às ${String((h + 1) % 24).padStart(2, "0")}h`;
  }
  const [y, m, dd] = key.split("-").map(Number);
  return `${String(dd).padStart(2, "0")}/${String(m).padStart(2, "0")} · ${WEEKDAY[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()]}`;
}

/** Barras empilhadas (equipa, só IA, sem resposta) com caixinha ao passar o rato ou tocar. */
function StackBars({
  buckets,
  by,
}: {
  buckets: Array<{ key: string; label: string; team: number; ai: number; waiting: number }>;
  by: "hour" | "day";
}) {
  const [active, setActive] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (active == null) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setActive(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [active]);
  const max = Math.max(1, ...buckets.map((b) => b.team + b.ai + b.waiting));
  const pick = (clientX: number) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box || !buckets.length) return;
    const i = Math.floor(((clientX - box.left) / box.width) * buckets.length);
    setActive(Math.min(buckets.length - 1, Math.max(0, i)));
  };
  const b = active != null ? buckets[active] : null;
  const ticks =
    by === "hour"
      ? ["00h", "06h", "12h", "18h", "23h"]
      : [buckets[0]?.key, buckets[buckets.length - 1]?.key].filter(Boolean).map((k) => {
          const [, m, d] = (k as string).split("-");
          return `${d}/${m}`;
        });
  return (
    <div className="mt-4">
      <div
        ref={ref}
        className="relative flex h-44 touch-none items-end gap-[3px] border-b border-border sm:gap-1.5"
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setActive(null);
        }}
        role="img"
        aria-label={`Conversas por ${by === "hour" ? "hora" : "dia"}: ${buckets.reduce((s, x) => s + x.team + x.ai + x.waiting, 0)} no total`}
      >
        {buckets.map((x, i) => {
          const total = x.team + x.ai + x.waiting;
          return (
            <div
              key={x.key}
              className={cn(
                "flex h-full min-w-0 flex-1 flex-col justify-end transition-opacity",
                active != null && active !== i && "opacity-55",
              )}
            >
              <div className="flex flex-col overflow-hidden rounded-t-[4px]" style={{ height: `${(total / max) * 100}%` }}>
                <span className="block bg-[oklch(0.75_0.12_65)]" style={{ flex: x.waiting }} />
                <span className="block bg-primary/40" style={{ flex: x.ai }} />
                <span className="block bg-primary" style={{ flex: x.team }} />
              </div>
            </div>
          );
        })}
        {b && (
          <div
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[var(--commercial-nav-background)] px-3 py-2 text-xs leading-relaxed text-white shadow-lg"
            style={{ left: `clamp(70px, ${((active! + 0.5) / buckets.length) * 100}%, calc(100% - 70px))` }}
          >
            <p className="font-semibold">{bucketTitle(b.key, by)}</p>
            <p>
              {b.team + b.ai + b.waiting} {b.team + b.ai + b.waiting === 1 ? "conversa" : "conversas"}
            </p>
            <p className="text-white/70">
              Equipa {b.team} · Só IA {b.ai}
              {b.waiting ? ` · Sem resposta ${b.waiting}` : ""}
            </p>
          </div>
        )}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground">
        {ticks.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
    </div>
  );
}

function FirstResponder({
  d,
}: {
  d: { conversations: number; teamFirst: number; teamFast: number; aiThenTeam: number; aiOnly: number; noReply: number };
}) {
  const parts: Array<{ n: number; label: string; cls: string }> = [
    { n: d.teamFirst, label: `Equipa (${d.teamFast} em menos de 90 s)`, cls: "bg-primary" },
    { n: d.aiThenTeam, label: "IA cobriu a espera, equipa depois", cls: "bg-primary/65" },
    { n: d.aiOnly, label: "Só a IA", cls: "bg-primary/35" },
    { n: d.noReply, label: "Ainda sem resposta", cls: "bg-[oklch(0.75_0.12_65)]" },
  ];
  const pct = (n: number) => Math.round((n / d.conversations) * 100);
  return (
    <>
      <div className="mt-4 flex h-3.5 overflow-hidden rounded-full bg-muted">
        {parts.map((p) =>
          p.n ? <span key={p.label} className={p.cls} style={{ width: `${(p.n / d.conversations) * 100}%` }} /> : null,
        )}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {parts.map((p) => (
          <div key={p.label} className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <span className={cn("h-2.5 w-2.5 rounded-[3px]", p.cls)} />
              {pct(p.n)}%
              <span className="font-normal text-muted-foreground">· {p.n}</span>
            </p>
            <p className="text-xs text-muted-foreground">{p.label}</p>
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------- Equipa ---------- */

function TeamDialog({
  open,
  onOpenChange,
  isAdmin,
  shellClass,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  isAdmin: boolean;
  shellClass: string;
}) {
  const qc = useQueryClient();
  const listFn = useServerFn(listSupportTeam);
  const addFn = useServerFn(addSupportAgent);
  const removeFn = useServerFn(removeSupportAgent);
  const [email, setEmail] = useState("");
  const list = useQuery({
    queryKey: ["atendimento", "team"],
    queryFn: () => listFn(),
    enabled: open,
    refetchInterval: open ? 15_000 : false,
  });
  const add = useMutation({
    mutationFn: () => addFn({ data: { email } }),
    onSuccess: () => {
      setEmail("");
      toast.success("Adicionado à equipa de atendimento.");
      void qc.invalidateQueries({ queryKey: ["atendimento", "team"] });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível adicionar."),
  });
  const remove = useMutation({
    mutationFn: (userId: string) => removeFn({ data: { userId } }),
    onSuccess: () => {
      toast.success("Removido da equipa.");
      void qc.invalidateQueries({ queryKey: ["atendimento", "team"] });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível remover."),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={shellClass}>
        <DialogHeader>
          <DialogTitle>Equipa de atendimento</DialogTitle>
          <DialogDescription>
            Quem pode entrar em /atendimento. Administradores e moderadores já têm acesso.
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-72 space-y-2 overflow-y-auto">
          {list.isLoading &&
            Array.from({ length: 3 }, (_, i) => (
              <li key={i} className="flex items-center gap-3 rounded-xl border border-border p-2.5">
                <Skeleton className="h-9 w-9 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-20" />
                </div>
              </li>
            ))}
          {(list.data ?? []).map((m: AgentTeamMember) => (
            <li key={m.userId} className="flex items-center gap-3 rounded-xl border border-border p-2.5">
              <span className="relative">
                <MemberAvatar userId={m.userId} name={m.name} avatarUrl={m.avatarUrl} size={36} />
                <span
                  className={cn(
                    "absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-card",
                    m.online ? "bg-emerald-500" : "bg-muted-foreground/40",
                  )}
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{m.name}</span>
                <span className="text-xs text-muted-foreground">
                  {m.online ? "Disponível agora" : "Indisponível"}
                </span>
              </span>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => remove.mutate(m.userId)}
                  disabled={remove.isPending}
                  className="rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-destructive"
                  aria-label={`Remover ${m.name}`}
                  title="Remover da equipa"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
          {list.data?.length === 0 && <li className="text-sm text-muted-foreground">Ainda ninguém na equipa.</li>}
        </ul>
        {isAdmin && (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (email.trim()) add.mutate();
            }}
          >
            <label htmlFor="sp-team-email" className="sr-only">
              Email
            </label>
            <input
              id="sp-team-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email da conta da pessoa"
              className="h-10 min-w-0 flex-1 rounded-md border border-border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-primary"
            />
            <Button type="submit" disabled={add.isPending || !email.trim()}>
              {add.isPending ? <Loader2 className="animate-spin" /> : <UserPlus />}
              Adicionar
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
