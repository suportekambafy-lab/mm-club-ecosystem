/**
 * Portal do atendente: a equipa entra, marca-se disponível, vê as conversas ao
 * vivo e responde aos membros. Sem ninguém disponível, a IA responde sozinha.
 */
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { formatDistanceToNow } from "date-fns";
import { pt } from "date-fns/locale";
import { toast } from "sonner";
import {
  Moon,
  Sun,
  ArrowLeft,
  ArrowUp,
  Bot,
  CheckCircle2,
  Headset,
  Inbox,
  Loader2,
  LogOut,
  MessageSquare,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  addSupportAgent,
  agentClaimThread,
  agentCloseThread,
  agentHeartbeat,
  agentReleaseThread,
  agentSendMessage,
  agentSession,
  getAgentThread,
  listAgentThreads,
  listSupportTeam,
  removeSupportAgent,
  type AgentTeamMember,
  type AgentThreadRow,
} from "@/lib/support-agent.functions";
import { MemberAvatar } from "@/components/mm/member-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import mmIcon from "@/assets/mm-icon.png.asset.json";

export const Route = createFileRoute("/_authenticated/atendimento")({
  head: () => ({
    meta: [
      { title: "Atendimento — MM Club" },
      { name: "description", content: "Portal da equipa de atendimento MM Club." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  beforeLoad: async () => {
    try {
      return { agent: await agentSession() };
    } catch {
      throw redirect({ to: "/", replace: true });
    }
  },
  component: AtendimentoPage,
});

type View = "fila" | "minhas" | "ativas" | "ia" | "fechadas";

const VIEWS: Array<{ id: View; label: string }> = [
  { id: "fila", label: "Na fila" },
  { id: "minhas", label: "As minhas" },
  { id: "ativas", label: "Em atendimento" },
  { id: "ia", label: "Com a IA" },
  { id: "fechadas", label: "Encerradas" },
];

function when(iso: string | null): string {
  if (!iso) return "";
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true, locale: pt });
  } catch {
    return "";
  }
}

function plain(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\((\/[^)]*)\)/g, "$1 ($2)")
    .replace(/\[([^\]]+)\]\(([^)]*)\)/g, "$1 ($2)");
}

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

function AtendimentoPage() {
  const { agent } = Route.useRouteContext();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [view, setView] = useState<View>("fila");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [teamOpen, setTeamOpen] = useState(false);
  // Modo claro/escuro: o mesmo do painel admin (fica guardado neste browser).
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  useEffect(() => {
    try {
      if (localStorage.getItem("mm-admin-theme") === "light") setTheme("light");
    } catch {
      /* sem armazenamento */
    }
  }, []);
  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      localStorage.setItem("mm-admin-theme", next);
    } catch {
      /* sem armazenamento */
    }
  }
  const shell = cn("admin-shell", theme === "light" && "admin-light");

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
  const onlineCount = team.filter((t) => t.online).length;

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

  const threads = useQuery({
    queryKey: ["atendimento", "threads", view, search],
    queryFn: () => listFn({ data: { view, search } }),
    refetchInterval: 4000,
    refetchIntervalInBackground: true,
  });
  const counts = threads.data?.counts ?? { fila: 0, minhas: 0 };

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

  async function signOut() {
    try {
      if (available) await heartbeatFn({ data: { available: false } });
    } catch {
      /* segue */
    }
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", search: { redirect: "/atendimento" } as never, replace: true });
  }

  return (
    <div className={cn(shell, "flex h-dvh flex-col bg-background text-foreground")}>
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border px-4 py-3 md:px-6">
        <Link to="/atendimento" className="flex items-center gap-3">
          <img src={mmIcon.url} alt="MM Club" className="h-8 w-8" />
          <div className="leading-tight">
            <p className="text-sm font-semibold">MM Club</p>
            <p className="text-xs text-muted-foreground">Atendimento</p>
          </div>
        </Link>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
            <Users className="h-3.5 w-3.5" />
            {onlineCount === 0
              ? "Ninguém disponível: a IA está a responder"
              : `${onlineCount} ${onlineCount === 1 ? "atendente disponível" : "atendentes disponíveis"}`}
          </span>
          <button
            type="button"
            onClick={() => toggle.mutate(!available)}
            disabled={toggle.isPending || presence.isLoading}
            className={cn(
              "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition",
              available
                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-500"
                : "border-border bg-surface-1 text-muted-foreground hover:text-foreground",
            )}
          >
            <span
              className={cn(
                "h-2.5 w-2.5 rounded-full",
                available ? "bg-emerald-500" : "bg-muted-foreground/50",
              )}
            />
            {available ? "Disponível" : "Indisponível"}
          </button>
          <Button
            variant="ghost"
            size="sm"
            onClick={toggleTheme}
            title={theme === "dark" ? "Modo claro" : "Modo escuro"}
            aria-label={theme === "dark" ? "Modo claro" : "Modo escuro"}
          >
            {theme === "dark" ? <Sun /> : <Moon />}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setTeamOpen(true)}>
            <Users />
            Equipa
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void signOut()} title="Sair">
            <LogOut />
            <span className="hidden sm:inline">Sair</span>
          </Button>
        </div>
      </header>

      {!available && (
        <div className="shrink-0 border-b border-border bg-surface-1 px-4 py-2 text-xs text-muted-foreground md:px-6">
          Estás indisponível: as conversas novas não esperam por ti. Carrega em{" "}
          <strong>Indisponível</strong> para começar a atender.
        </div>
      )}

      <div className="grid min-h-0 flex-1 md:grid-cols-[360px_minmax(0,1fr)]">
        <aside
          className={cn(
            "flex min-h-0 flex-col border-r border-border",
            selected && "hidden md:flex",
          )}
        >
          <div className="flex gap-1 overflow-x-auto border-b border-border p-2">
            {VIEWS.map((v) => {
              const n = v.id === "fila" ? counts.fila : v.id === "minhas" ? counts.minhas : 0;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setView(v.id)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition",
                    view === v.id
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-surface-2",
                  )}
                >
                  {v.label}
                  {n > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 text-[10px] font-semibold",
                        view === v.id ? "bg-primary-foreground/20" : "bg-destructive text-white",
                      )}
                    >
                      {n}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="border-b border-border p-2">
            <div className="flex items-center gap-2 rounded-lg bg-surface-1 px-3 py-2">
              <Search className="h-4 w-4 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Procurar por email"
                className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {threads.isLoading && (
              <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> A carregar…
              </p>
            )}
            {!threads.isLoading && (threads.data?.rows ?? []).length === 0 && (
              <p className="p-6 text-center text-sm text-muted-foreground">
                {view === "fila" ? "Ninguém à espera neste momento." : "Sem conversas aqui."}
              </p>
            )}
            <ul className="divide-y divide-border">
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
          </div>
        </aside>

        <section className={cn("min-h-0", !selected && "hidden md:block")}>
          {selected ? (
            <Conversation
              key={selected}
              threadId={selected}
              me={agent.userId}
              onBack={() => setSelected(null)}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center text-sm text-muted-foreground">
              <MessageSquare className="h-6 w-6" />
              Escolhe uma conversa à esquerda para responder.
            </div>
          )}
        </section>
      </div>

      <TeamDialog
        open={teamOpen}
        onOpenChange={setTeamOpen}
        isAdmin={agent.isAdmin}
        shellClass={shell}
      />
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
  const waitingSince = t.status === "queued" ? when(t.queuedAt) : null;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "flex w-full items-start gap-3 p-3 text-left transition hover:bg-surface-1",
          active && "bg-surface-1",
        )}
      >
        <MemberAvatar userId={t.userId} name={t.name} avatarUrl={t.avatarUrl} size={36} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span
              className={cn(
                "truncate text-sm",
                t.unread ? "font-semibold text-foreground" : "font-medium",
              )}
            >
              {t.name}
            </span>
            {t.unread && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />}
            <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">
              {when(t.lastMessageAt)}
            </span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {t.lastRole === "agent" ? "Equipa: " : t.lastRole === "assistant" ? "IA: " : ""}
            {t.lastMessage ? plain(t.lastMessage) : "—"}
          </span>
          <span className="mt-1 flex flex-wrap gap-1 text-[10px]">
            {t.status === "queued" && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-medium text-amber-500">
                À espera {waitingSince}
              </span>
            )}
            {t.aiCovering && (
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted-foreground">
                IA a responder
              </span>
            )}
            {t.status === "active" && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-500">
                {t.assignedAgentId === me ? "Contigo" : `Com ${t.assignedAgentName ?? "atendente"}`}
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  );
}

function Conversation({
  threadId,
  me,
  onBack,
}: {
  threadId: string;
  me: string;
  onBack: () => void;
}) {
  const qc = useQueryClient();
  const getFn = useServerFn(getAgentThread);
  const sendFn = useServerFn(agentSendMessage);
  const claimFn = useServerFn(agentClaimThread);
  const releaseFn = useServerFn(agentReleaseThread);
  const closeFn = useServerFn(agentCloseThread);
  const [text, setText] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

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
      return thread.aiCovering
        ? "Na fila · a IA está a responder entretanto"
        : `Na fila desde ${when(thread.queuedAt)}`;
    if (thread.status === "active")
      return mine ? "Estás a atender" : `Com ${thread.assignedAgentName ?? "outro atendente"}`;
    if (thread.status === "closed") return "Encerrada";
    return "A IA está a responder";
  }, [thread, mine]);

  if (q.isLoading) {
    return (
      <p className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> A abrir a conversa…
      </p>
    );
  }
  if (q.isError || !thread || !member) {
    return <p className="p-6 text-sm text-destructive">Não foi possível abrir esta conversa.</p>;
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <button type="button" onClick={onBack} className="md:hidden" aria-label="Voltar">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <MemberAvatar
          userId={member.userId}
          name={member.name}
          avatarUrl={member.avatarUrl}
          size={40}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{member.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {member.email ?? ""} · {statusLabel}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!mine && !othersActive && (
            <Button size="sm" onClick={() => claim.mutate(false)} disabled={claim.isPending}>
              <Headset />
              Assumir conversa
            </Button>
          )}
          {othersActive && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => claim.mutate(true)}
              disabled={claim.isPending}
            >
              Assumir mesmo assim
            </Button>
          )}
          {mine && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => release.mutate()}
              disabled={release.isPending}
            >
              Devolver à fila
            </Button>
          )}
          {thread.status !== "closed" && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => close.mutate()}
              disabled={close.isPending}
            >
              <CheckCircle2 />
              Encerrar
            </Button>
          )}
        </div>
      </header>

      {member.account && (
        <div className="shrink-0 border-b border-border bg-surface-1 px-4 py-2 text-xs text-muted-foreground">
          <strong className="text-foreground">Conta:</strong> {member.account}
        </div>
      )}

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 && <p className="text-sm text-muted-foreground">Sem mensagens.</p>}
        {messages.map((m) => {
          if (m.role === "system") {
            return (
              <p
                key={m.id}
                className="mx-auto max-w-[90%] text-center text-[11px] text-muted-foreground"
              >
                {m.content} · {when(m.createdAt)}
              </p>
            );
          }
          const fromMember = m.role === "user";
          return (
            <div
              key={m.id}
              className={cn("flex gap-2", fromMember ? "justify-start" : "justify-end")}
            >
              <div
                className={cn(
                  "max-w-[80%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm",
                  fromMember && "bg-surface-2 text-foreground",
                  m.role === "agent" && "bg-primary text-primary-foreground",
                  m.role === "assistant" && "border border-border bg-background text-foreground",
                )}
              >
                {!fromMember && (
                  <span className="mb-0.5 flex items-center gap-1 text-[10px] font-medium opacity-80">
                    {m.role === "assistant" ? (
                      <Bot className="h-3 w-3" />
                    ) : (
                      <Headset className="h-3 w-3" />
                    )}
                    {m.role === "assistant" ? "IA" : m.senderName}
                  </span>
                )}
                {plain(m.content)}
                <span className="mt-1 block text-[10px] opacity-60">{when(m.createdAt)}</span>
              </div>
              {m.role === "agent" && (
                <MemberAvatar
                  userId={m.senderId}
                  name={m.senderName}
                  avatarUrl={m.senderAvatar}
                  size={28}
                  className="mt-0.5"
                />
              )}
            </div>
          );
        })}
      </div>

      <form
        className="shrink-0 border-t border-border p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && !send.isPending) send.mutate(text.trim());
        }}
      >
        {othersActive && (
          <p className="mb-2 text-xs text-muted-foreground">
            Esta conversa está com {thread.assignedAgentName}. Para responder, carrega em “Assumir
            mesmo assim”.
          </p>
        )}
        <div className="flex items-end gap-2 rounded-2xl border border-border bg-surface-1 px-3 py-2">
          <textarea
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
              mine ? "Escreve a resposta…" : "Escreve a resposta (assumes a conversa ao enviar)…"
            }
            className="max-h-40 min-h-10 flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!text.trim() || send.isPending || Boolean(othersActive)}
            aria-label="Enviar"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition disabled:opacity-40"
          >
            {send.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowUp className="h-4 w-4" />
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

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
          {(list.data ?? []).map((m: AgentTeamMember) => (
            <li
              key={m.userId}
              className="flex items-center gap-3 rounded-lg border border-border p-2"
            >
              <MemberAvatar userId={m.userId} name={m.name} avatarUrl={m.avatarUrl} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{m.name}</span>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      m.online ? "bg-emerald-500" : "bg-muted-foreground/40",
                    )}
                  />
                  {m.online ? "Disponível agora" : "Indisponível"}
                </span>
              </span>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => remove.mutate(m.userId)}
                  disabled={remove.isPending}
                  className="rounded-full p-1.5 text-muted-foreground hover:bg-surface-2 hover:text-destructive"
                  aria-label={`Remover ${m.name}`}
                  title="Remover da equipa"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
          {list.data?.length === 0 && (
            <li className="text-sm text-muted-foreground">Ainda ninguém na equipa.</li>
          )}
        </ul>
        {isAdmin && (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (email.trim()) add.mutate();
            }}
          >
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email da conta da pessoa"
              className="h-10 flex-1 rounded-md border border-border bg-card px-3 text-sm outline-none focus:ring-2 focus:ring-primary"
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
