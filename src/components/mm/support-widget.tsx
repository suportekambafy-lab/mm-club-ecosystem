import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  LayoutGrid,
  Loader2,
  LogIn,
  MessageCircle,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { sendSupportContact } from "@/lib/support-contact.functions";
import { getSupportTeamOnline } from "@/lib/support-team.functions";
import mmIconGold from "@/assets/mm-icon-gold.png";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import ReactMarkdown from "react-markdown";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMySupportState, type MySupportState } from "@/lib/support-my.functions";
import { cn } from "@/lib/utils";
import { authHeaders } from "@/lib/auth-headers";
import { SUPPORT_TOPICS, whatsappLink } from "@/lib/support-config";
import { subscribe, getQuizModalOpen } from "@/lib/quiz-visibility";
import { VerifiedBadge } from "@/components/mm/verified-badge";
import { MemberAvatar } from "@/components/mm/member-avatar";

const HUMAN_MARKER = "[[HUMANO]]";

/**
 * Transforma caminhos internos escritos em texto simples ou em `code`
 * (ex: /subscricao) em links markdown clicáveis.
 */
function linkifyRoutes(text: string): string {
  return text
    .replace(/`(\/[a-z0-9\-/]{2,})`/gi, "[$1]($1)")
    .replace(
      /(^|\s)(\/[a-z0-9\-]+(?:\/[a-z0-9\-]+)*)(?=[\s.,;:!?]|$)/gi,
      (_match, pre: string, path: string) => `${pre}[${path}](${path})`,
    );
}

function messageText(m: UIMessage): string {
  return (m.parts ?? [])
    .filter((p: { type: string }) => p.type === "text")
    .map((p) => (p as { text?: string }).text ?? "")
    .join("");
}

const SUPPORT_STATE_KEY = ["support", "my-state"] as const;

type SupportMeta = {
  kind?: "member" | "ai" | "agent" | "system";
  agentName?: string | null;
  agentId?: string | null;
  agentAvatar?: string | null;
};

function toUiMessage(m: MySupportState["messages"][number]): UIMessage {
  return {
    id: m.id,
    role: m.role,
    metadata: {
      kind: m.kind,
      agentName: m.agentName,
      agentId: m.agentId,
      agentAvatar: m.agentAvatar,
    } satisfies SupportMeta,
    parts: [{ type: "text" as const, text: m.content }],
  };
}

function metaOf(m: UIMessage): SupportMeta {
  return (m.metadata ?? {}) as SupportMeta;
}

/** Cores da nova identidade (azul-marinho + dourado), iguais dentro e fora da área dos alunos. */
const BRAND_NAVY = "#072135";
const BRAND_GOLD = "#B9915B";

/** Painel claro usado nas páginas públicas (as mesmas cores da página inicial). */
const PUBLIC_TOKENS = {
  "--background": "oklch(1 0 0)",
  "--foreground": "oklch(0.24 0.05 245)",
  "--surface-1": "oklch(0.97 0.006 80)",
  "--surface-2": "oklch(0.94 0.008 80)",
  "--muted-foreground": "oklch(0.47 0.03 245)",
  "--primary": "oklch(0.68 0.08 72)",
  "--primary-foreground": "oklch(0.24 0.05 245)",
  "--border": "oklch(0.24 0.05 245 / 12%)",
  "--hairline": "oklch(0.68 0.08 72 / 40%)",
} as React.CSSProperties;

/** Sessão do Supabase no browser (nas páginas públicas a pessoa pode já ter conta). */
function useSignedIn(enabled: boolean): { signedIn: boolean; name: string } {
  const [state, setState] = useState({ signedIn: false, name: "" });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const read = (session: Session | null) => {
      if (!alive) return;
      const meta = (session?.user?.user_metadata ?? {}) as Record<string, unknown>;
      const name = String(meta.full_name ?? meta.name ?? "").trim();
      setState({ signedIn: !!session, name });
    };
    void supabase.auth.getSession().then(({ data }) => read(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => read(session));
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, [enabled]);
  return state;
}

export function SupportWidget({
  userName,
  variant = "member",
}: {
  userName?: string;
  /** "member": dentro da área dos alunos. "public": página inicial e páginas públicas. */
  variant?: "member" | "public";
}) {
  const isPublic = variant === "public";
  const session = useSignedIn(isPublic);
  // Nas páginas públicas, quem já tem sessão usa o mesmo chat dos alunos.
  const canChat = !isPublic || session.signedIn;
  const name = userName ?? (isPublic ? session.name : "");

  const [open, setOpen] = useState(false);
  const quizActive = useSyncExternalStore(subscribe, getQuizModalOpen);
  const [view, setView] = useState<"home" | "chat" | "message">("home");
  const firstName = (name ?? "").trim().split(" ")[0];

  const [pending, setPending] = useState<string | null>(null);

  const stateFn = useServerFn(getMySupportState);
  const history = useQuery({
    queryKey: SUPPORT_STATE_KEY,
    queryFn: () => stateFn(),
    enabled: open && canChat,
    staleTime: 0,
    // Com o chat aberto, procura respostas novas da equipa a cada 4 segundos.
    refetchInterval: open && view === "chat" ? 4000 : false,
  });
  const savedMessages: UIMessage[] = useMemo(
    () => (history.data?.messages ?? []).map(toUiMessage),
    [history.data],
  );
  const lastSavedRaw = (history.data?.messages ?? []).at(-1)?.content ?? null;
  const lastSaved = lastSavedRaw
    ? lastSavedRaw
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/[*_`#>]/g, "")
        .replace(/\s+/g, " ")
        .trim()
    : null;

  function openChat(prompt?: string) {
    if (!canChat) {
      setView("message");
      return;
    }
    setPending(prompt ?? null);
    setView("chat");
  }

  // Permite abrir o chat de suporte de qualquer lugar da app
  // (ex.: botão "Contactar suporte" no perfil do MM Suporte na Comunidade).
  useEffect(() => {
    const onOpen = () => {
      setOpen(true);
      setView(canChat ? "chat" : "message");
    };
    window.addEventListener("mm-support:open", onOpen);
    return () => window.removeEventListener("mm-support:open", onOpen);
  }, [canChat]);

  const teamFn = useServerFn(getSupportTeamOnline);
  const team = useQuery({
    queryKey: ["support", "team-online"],
    queryFn: () => teamFn(),
    enabled: open,
    staleTime: 30_000,
    refetchInterval: open ? 60_000 : false,
  });
  const onlineTeam = team.data?.online ?? [];
  const teamOnline = onlineTeam.length > 0 || (history.data?.teamOnline ?? false);
  const shortcuts: { title: string; sub: string; icon: typeof BookOpen; href: string }[] = canChat
    ? [
        {
          title: "Centro de Ajuda",
          sub: "Passo a passo de todas as funções",
          icon: BookOpen,
          href: "/ajuda",
        },
      ]
    : [
        {
          title: "Conhecer os programas",
          sub: "E-commerce, COD, Infoprodutos e IA",
          icon: LayoutGrid,
          href: "/#programas",
        },
        {
          title: "Já és aluno? Entrar",
          sub: "Entra na tua conta para falar no chat",
          icon: LogIn,
          href: "/auth",
        },
      ];

  return (
    <>
      {open && (
        <div
          style={isPublic ? PUBLIC_TOKENS : undefined}
          className="fixed inset-0 z-[70] flex justify-end bg-black/40 backdrop-blur-[2px] sm:inset-auto sm:right-5 sm:bottom-[5.5rem] sm:bg-transparent sm:backdrop-blur-none"
        >
          <div className={cn(
              "flex h-full w-full flex-col overflow-hidden bg-background text-foreground shadow-2xl sm:w-[400px] sm:rounded-3xl sm:border sm:border-border",
              view === "home"
                ? "sm:h-auto sm:max-h-[min(680px,calc(100dvh-7.5rem))]"
                : "sm:h-[min(640px,calc(100dvh-7.5rem))]",
            )}>
            {view === "home" ? (
              <div className="flex min-h-0 flex-1 flex-col">
                <div
                  className="relative shrink-0 px-6 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-6 text-white sm:pt-6"
                  style={{ background: BRAND_NAVY }}
                >
                  <div className="flex items-start justify-between">
                    <span
                      className="inline-flex h-12 w-12 items-center justify-center rounded-full ring-1"
                      style={{ background: "rgba(255,255,255,0.06)", borderColor: BRAND_GOLD, boxShadow: `inset 0 0 0 1px ${BRAND_GOLD}55` }}
                    >
                      <img src={mmIconGold} alt="MM Club" className="h-7 w-7 object-contain" />
                    </span>
                    <button
                      onClick={() => setOpen(false)}
                      aria-label="Fechar"
                      className="rounded-full p-1.5 text-white/70 transition hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                  <h2 className="mt-5 font-display text-[26px] leading-tight">
                    Olá{firstName ? `, ${firstName}` : ""}! 👋
                  </h2>
                  <p className="mt-2 text-[15px] leading-relaxed text-white/75">
                    {canChat
                      ? "Estamos aqui para ajudar. Escreve-nos e respondemos por aqui, no chat."
                      : "Tens dúvidas sobre o MM Club? Deixa a tua mensagem e respondemos para o teu email."}
                  </p>
                </div>

                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-surface-1 px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                  <div className="rounded-2xl border border-border bg-background p-5 shadow-sm">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold text-foreground">Estamos conectados</p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
                          {teamOnline ? (
                            <>
                              <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                              {onlineTeam.length > 0
                                ? `${joinNames(onlineTeam.map((m) => m.name))} ${onlineTeam.length === 1 ? "está" : "estão"} online agora`
                                : "Equipa online agora"}
                            </>
                          ) : canChat ? (
                            "A IA do MM Club responde já e a equipa continua por aqui"
                          ) : (
                            "Normalmente respondemos em algumas horas"
                          )}
                        </p>
                      </div>
                      {onlineTeam.length > 0 ? (
                        <span className="flex shrink-0 -space-x-3">
                          {onlineTeam.slice(0, 3).map((m) => (
                            <span
                              key={m.id}
                              className="inline-flex h-11 w-11 items-center justify-center overflow-hidden rounded-full text-sm font-semibold text-white ring-2 ring-background"
                              style={{ background: BRAND_NAVY }}
                              title={m.name}
                            >
                              {m.avatarUrl ? (
                                <img src={m.avatarUrl} alt={m.name} className="h-full w-full object-cover" />
                              ) : (
                                m.name.slice(0, 1).toUpperCase()
                              )}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span
                          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                          style={{ background: BRAND_NAVY }}
                        >
                          <img src={mmIconGold} alt="" className="h-5 w-5 object-contain" />
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => openChat()}
                      className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-[15px] font-semibold text-white transition hover:opacity-90"
                      style={{ background: BRAND_NAVY }}
                    >
                      <MessageCircle className="h-4 w-4" style={{ color: BRAND_GOLD }} />
                      {canChat ? "Iniciar conversa" : "Enviar mensagem"}
                    </button>
                  </div>

                  {canChat && savedMessages.length > 0 && (
                    <button
                      onClick={() => openChat()}
                      className="flex w-full items-center gap-3 rounded-2xl border border-[color:var(--hairline)] bg-background p-4 text-left shadow-sm transition hover:shadow-md"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold text-foreground">
                          Continuar conversa
                        </span>
                        <span className="line-clamp-2 text-xs text-muted-foreground">{lastSaved}</span>
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0" style={{ color: BRAND_GOLD }} />
                    </button>
                  )}

                  {shortcuts.map((s) => {
                    const Icon = s.icon;
                    return (
                      <a
                        key={s.title}
                        href={s.href}
                        onClick={() => setOpen(false)}
                        className="flex items-center gap-4 rounded-2xl border border-border bg-background p-4 shadow-sm transition hover:shadow-md"
                      >
                        <span
                          className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
                          style={{ background: `${BRAND_GOLD}1f`, color: BRAND_GOLD }}
                        >
                          <Icon className="h-5 w-5" strokeWidth={1.8} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-semibold text-foreground">{s.title}</span>
                          <span className="block text-[13px] text-muted-foreground">{s.sub}</span>
                        </span>
                        <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                      </a>
                    );
                  })}

                  {canChat && (
                    <div className="rounded-2xl border border-border bg-background p-2 shadow-sm">
                      <p className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                        Perguntas frequentes
                      </p>
                      <ul>
                        {SUPPORT_TOPICS.slice(0, 3).map((t) => (
                          <li key={t.id}>
                            <button
                              onClick={() => openChat(t.prompt)}
                              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] text-foreground transition hover:bg-surface-1"
                            >
                              <span className="flex-1">{t.title}</span>
                              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            ) : view === "message" ? (
              <GuestMessage onBack={() => setView("home")} onClose={() => setOpen(false)} />
            ) : (
              <SupportChat
                savedMessages={savedMessages}
                state={history.data ?? null}
                initialPrompt={pending}
                onConsumePrompt={() => setPending(null)}
                onBack={() => setView("home")}
                onClose={() => setOpen(false)}
              />
            )}
          </div>
        </div>
      )}

      <div
        className={cn(
          "fixed right-3 z-[70] flex items-center gap-2.5 transition-opacity sm:right-5 sm:bottom-5",
          isPublic
            ? "bottom-[calc(5.75rem+env(safe-area-inset-bottom))]"
            : "bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-5",
          quizActive && "pointer-events-none opacity-0",
          open && "max-sm:pointer-events-none max-sm:opacity-0",
        )}
      >
        {!open && (
          <button
            onClick={() => setOpen(true)}
            className="rounded-full border border-black/5 bg-white px-4 py-2.5 text-[13px] font-medium shadow-[0_8px_30px_rgba(7,33,53,0.18)] transition hover:-translate-y-0.5 sm:text-sm"
            style={{ color: BRAND_NAVY }}
          >
            Olá, como posso ajudar?
          </button>
        )}
        <button
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? "Fechar ajuda" : "Abrir ajuda"}
          className="inline-flex h-14 w-14 items-center justify-center rounded-full shadow-[0_10px_30px_rgba(7,33,53,0.35)] ring-2 transition hover:scale-105"
          style={{ background: BRAND_NAVY, color: BRAND_GOLD, ["--tw-ring-color" as string]: `${BRAND_GOLD}66` }}
        >
          {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" strokeWidth={2} />}
        </button>
      </div>
    </>
  );
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} e ${names[1]}`;
  return `${names.slice(0, 2).join(", ")} e mais ${names.length - 2}`;
}

/** Visitantes sem conta: a mensagem segue por email para a equipa (geral@mmclub.pt). */
function GuestMessage({ onBack, onClose }: { onBack: () => void; onClose: () => void }) {
  const send = useServerFn(sendSupportContact);
  const startedAt = useRef(Date.now());
  const [form, setForm] = useState({ name: "", email: "", message: "", website: "" });
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error" | "limit">("idle");

  const valid =
    form.name.trim().length >= 2 &&
    /^\S+@\S+\.\S+$/.test(form.email.trim()) &&
    form.message.trim().length >= 10;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || state === "sending") return;
    setState("sending");
    try {
      const res = await send({
        data: {
          name: form.name.trim(),
          email: form.email.trim(),
          phone: "",
          topic: "Outro assunto",
          message: form.message.trim(),
          website: form.website,
          startedAt: startedAt.current,
        },
      });
      setState(res.ok ? "sent" : res.error === "limit" ? "limit" : "error");
    } catch {
      setState("error");
    }
  }

  const field =
    "w-full rounded-xl border border-border bg-background px-3.5 py-3 text-[15px] text-foreground outline-none transition placeholder:text-muted-foreground focus:border-[color:var(--hairline)] focus:ring-2 focus:ring-[color:var(--hairline)]";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header
        className="flex items-center gap-3 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 text-white sm:pt-3"
        style={{ background: BRAND_NAVY }}
      >
        <button onClick={onBack} aria-label="Voltar" className="rounded-full p-1 text-white/70 hover:text-white">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <p className="flex-1 text-center font-display text-sm">Fala connosco</p>
        <button onClick={onClose} aria-label="Fechar" className="rounded-full p-1 text-white/70 hover:text-white">
          <X className="h-5 w-5" />
        </button>
      </header>

      {state === "sent" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
          <CheckCircle2 className="h-12 w-12" style={{ color: BRAND_GOLD }} />
          <p className="font-display text-xl text-foreground">Mensagem enviada!</p>
          <p className="text-sm text-muted-foreground">
            Obrigado, {form.name.trim().split(" ")[0]}. Vamos responder para {form.email.trim()}.
          </p>
          <button
            onClick={onClose}
            className="mt-2 rounded-xl px-6 py-2.5 text-sm font-semibold text-white"
            style={{ background: BRAND_NAVY }}
          >
            Fechar
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-surface-1 p-4">
          <p className="text-sm text-muted-foreground">
            Deixa a tua mensagem. A nossa equipa responde para o teu email.
          </p>
          <input
            className={field}
            placeholder="O teu nome"
            autoComplete="name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <input
            className={field}
            type="email"
            placeholder="O teu email"
            autoComplete="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <textarea
            className={cn(field, "min-h-32 resize-none")}
            placeholder="Como podemos ajudar?"
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
          />
          {/* Campo escondido contra spam (as pessoas não o veem). */}
          <input
            tabIndex={-1}
            autoComplete="off"
            aria-hidden
            className="hidden"
            value={form.website}
            onChange={(e) => setForm({ ...form, website: e.target.value })}
          />
          {(state === "error" || state === "limit") && (
            <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {state === "limit"
                ? "Recebemos muitas mensagens agora. Tenta daqui a pouco."
                : "Não foi possível enviar. Tenta novamente."}
            </p>
          )}
          <button
            type="submit"
            disabled={!valid || state === "sending"}
            className="mt-auto flex items-center justify-center gap-2 rounded-xl py-3 text-[15px] font-semibold text-white transition disabled:opacity-40"
            style={{ background: BRAND_NAVY }}
          >
            {state === "sending" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" style={{ color: BRAND_GOLD }} />
            )}
            Enviar mensagem
          </button>
        </form>
      )}
    </div>
  );
}

function SupportChat({
  savedMessages,
  state,
  initialPrompt,
  onConsumePrompt,
  onBack,
  onClose,
}: {
  savedMessages: UIMessage[];
  state: MySupportState | null;
  initialPrompt: string | null;
  onConsumePrompt: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const [input, setInput] = useState("");
  const navigate = useNavigate();
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/support",
        headers: () => authHeaders(),
        // O servidor lê o histórico da base: só precisa da última mensagem.
        prepareSendMessagesRequest: ({ messages: all, body }) => ({
          body: { ...body, messages: all.slice(-1) },
        }),
      }),
    [],
  );
  const { messages, sendMessage, status, error, regenerate, setMessages } = useChat({
    id: "mm-suporte",
    messages: savedMessages,
    transport,
  });
  const isBusy = status === "submitted" || status === "streaming";

  // Junta as mensagens novas da base (respostas da equipa, avisos, IA da fila)
  // sem perder o que ainda só existe neste browser.
  useEffect(() => {
    if (isBusy || savedMessages.length === 0) return;
    setMessages((prev) => {
      const known = new Set(prev.map((m) => m.id));
      if (savedMessages.every((m) => known.has(m.id))) return prev;
      const serverIds = new Set(savedMessages.map((m) => m.id));
      const localOnly = prev.filter((m) => !serverIds.has(m.id) && messageText(m).trim());
      return [...savedMessages, ...localOnly];
    });
  }, [savedMessages, isBusy, setMessages]);

  const teamOnline = state?.teamOnline ?? false;
  const waitingForAgent = state?.status === "queued";
  const agentName = state?.status === "active" ? state.agentName : null;

  const sent = useRef(false);
  useEffect(() => {
    if (sent.current || !initialPrompt) return;
    sent.current = true;
    void sendMessage({ text: initialPrompt });
    onConsumePrompt();
  }, [initialPrompt, onConsumePrompt, sendMessage]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, status]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  const needsHuman =
    !teamOnline && !agentName && lastAssistant
      ? messageText(lastAssistant).includes(HUMAN_MARKER)
      : false;
  const lastUserMessage = [...messages].reverse().find((m) => m.role === "user");
  const lastUserText = lastUserMessage;
  const lastIsUser = messages.length > 0 && messages[messages.length - 1]?.role === "user";

  /**
   * Re-tentativa idempotente: só quando o envio falhou (erro de rede ou do
   * servidor). Com a equipa a atender, a resposta não vem no mesmo pedido —
   * chega depois pela atualização automática — por isso não se re-envia.
   * `regenerate()` reenvia o mesmo histórico e o servidor grava com ids estáveis,
   * portanto nada é duplicado. Máximo 2 tentativas automáticas por pergunta.
   */
  const retries = useRef<Record<string, number>>({});
  useEffect(() => {
    if (isBusy || !error || !lastIsUser || !lastUserMessage) return;
    const id = lastUserMessage.id;
    const count = retries.current[id] ?? 0;
    if (count >= 2) return;
    retries.current[id] = count + 1;
    const delay = 1500 * 2 ** count;
    const timer = setTimeout(() => void regenerate(), delay);
    return () => clearTimeout(timer);
  }, [isBusy, lastIsUser, lastUserMessage, error, regenerate]);

  const autoRetrying =
    !isBusy && !!error && lastIsUser && (retries.current[lastUserMessage?.id ?? ""] ?? 0) < 2;

  /** Estado de entrega da última mensagem enviada pelo utilizador. */
  const deliveryState: "sending" | "sent" | "failed" | null = !lastUserMessage
    ? null
    : error && !autoRetrying
      ? "failed"
      : status === "submitted" || status === "streaming" || autoRetrying
        ? "sending"
        : "sent";

  function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || isBusy) return;
    setInput("");
    void sendMessage({ text: trimmed });
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header
        className="flex items-center gap-3 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 text-white sm:pt-3"
        style={{ background: BRAND_NAVY }}
      >
        <button
          onClick={onBack}
          className="text-xs opacity-70 transition hover:opacity-100"
          aria-label="Voltar"
        >
          Voltar
        </button>
        <div className="flex min-w-0 flex-1 flex-col items-center text-center">
          {agentName ? (
            <p className="inline-flex items-center justify-center gap-2 font-display text-sm">
              <MemberAvatar
                userId={state?.agentId ?? null}
                name={agentName}
                avatarUrl={state?.agentAvatar ?? null}
                size={24}
              />
              {agentName}
              <VerifiedBadge size={13} className="align-[-2px]" />
            </p>
          ) : (
            <p className="font-display text-sm inline-flex items-center justify-center gap-1">
              MM Suporte
              <VerifiedBadge size={13} className="align-[-2px]" />
            </p>
          )}
          <p className="text-[11px] opacity-60">
            {agentName
              ? `A falar com ${agentName} · Equipa MM Club`
              : waitingForAgent && teamOnline
                ? "À espera de um atendente"
                : "Chat individual e privado"}
          </p>
        </div>
        <button onClick={onClose} aria-label="Fechar" className="opacity-70 hover:opacity-100">
          <X className="h-4 w-4" />
        </button>
      </header>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-4 sm:px-5 sm:py-5"
      >
        {messages.length === 0 && !isBusy && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {teamOnline
              ? "Diz-nos o que se passa. A equipa está online e responde aqui."
              : "Diz-nos o que se passa. Se a IA não conseguir resolver, passamos para a equipa."}
          </p>
        )}
        {messages.map((m) => {
          const text = messageText(m).replace(HUMAN_MARKER, "").trim();
          if (!text) return null;
          const meta = metaOf(m);
          if (m.role === "assistant" && meta.kind === "system") {
            return (
              <p
                key={m.id}
                className="mx-auto flex w-fit max-w-[90%] items-center gap-2 rounded-full bg-surface-2 px-3 py-1.5 text-center text-xs text-muted-foreground"
              >
                {meta.agentName && (
                  <MemberAvatar
                    userId={meta.agentId ?? null}
                    name={meta.agentName}
                    avatarUrl={meta.agentAvatar ?? null}
                    size={20}
                  />
                )}
                {text}
              </p>
            );
          }
          const fromAgent = m.role === "assistant" && meta.kind === "agent";
          return (
            <div
              key={m.id}
              className={cn("flex gap-2", m.role === "user" ? "justify-end" : "justify-start")}
            >
              {fromAgent && (
                <MemberAvatar
                  userId={meta.agentId ?? null}
                  name={meta.agentName ?? "Equipa"}
                  avatarUrl={meta.agentAvatar ?? null}
                  size={28}
                  className="mt-0.5 shrink-0"
                />
              )}
              <div
                className={cn(
                  "max-w-[88%] text-sm leading-relaxed sm:max-w-[85%]",
                  m.role === "user"
                    ? "rounded-2xl bg-primary px-3 py-2 text-primary-foreground"
                    : "text-foreground",
                )}
              >
                {m.role === "user" ? (
                  <>
                    {text}
                    {m.id === lastUserMessage?.id && deliveryState && (
                      <span className="mt-1 flex items-center justify-end gap-1 text-[11px] opacity-80">
                        {deliveryState === "sending" && (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin" />A enviar…
                          </>
                        )}
                        {deliveryState === "sent" && (
                          <>
                            <Check className="h-3 w-3" />
                            Enviado
                          </>
                        )}
                        {deliveryState === "failed" && (
                          <>
                            <AlertCircle className="h-3 w-3" />
                            Falhou
                          </>
                        )}
                      </span>
                    )}
                  </>
                ) : (
                  <div className="prose prose-sm max-w-none dark:prose-invert [&_p]:my-1">
                    {fromAgent && (
                      <p className="!mb-1 !mt-0 flex items-center gap-1 text-[11px] font-medium text-primary not-prose">
                        {meta.agentName ?? "Equipa"}
                        <span className="font-normal text-muted-foreground">· Equipa MM Club</span>
                      </p>
                    )}
                    <ReactMarkdown
                      components={{
                        a: ({ href, children }) => {
                          const to = typeof href === "string" ? href : "";
                          if (to.startsWith("/")) {
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  void navigate({ to: to as never });
                                }}
                                className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 font-medium text-primary no-underline transition hover:bg-primary/25"
                              >
                                {children}
                                <ChevronRight className="h-3 w-3" />
                              </button>
                            );
                          }
                          return (
                            <a href={to} target="_blank" rel="noreferrer">
                              {children}
                            </a>
                          );
                        },
                      }}
                    >
                      {linkifyRoutes(text)}
                    </ReactMarkdown>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {status === "submitted" && !agentName && !(waitingForAgent && teamOnline) && (
          <p className="text-sm text-muted-foreground">A escrever…</p>
        )}
        {waitingForAgent && teamOnline && !isBusy && (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" />
            Um atendente vai responder aqui. Podes continuar a escrever.
          </p>
        )}
        {error && (
          <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <p>Não foi possível contactar o suporte. A tua mensagem não foi entregue.</p>
            <button
              type="button"
              onClick={() => void regenerate()}
              className="inline-flex items-center gap-1.5 rounded-full border border-destructive/40 px-3 py-1.5 text-xs font-medium transition hover:bg-destructive/15"
            >
              <RotateCcw className="h-3 w-3" />
              Tentar novamente
            </button>
          </div>
        )}
        {(needsHuman || error) && (
          <a
            href={whatsappLink(
              `Olá! Preciso de ajuda no MM Club.${
                lastUserText ? `\n\nO meu pedido: ${messageText(lastUserText)}` : ""
              }`,
            )}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-center gap-2 rounded-full bg-foreground px-4 py-3 text-sm font-medium text-background transition hover:opacity-90"
          >
            Falar com a equipa no WhatsApp
          </a>
        )}
      </div>

      <div className="border-t border-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:p-4 sm:pb-4">
        <div className="flex items-end gap-2 rounded-2xl border border-border bg-surface-1 px-3 py-2 sm:px-4 sm:py-3">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={1}
            placeholder="Escreve a tua mensagem…"
            className="max-h-32 min-h-7 flex-1 resize-none bg-transparent text-[15px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
          />
          <button
            onClick={() => send(input)}
            disabled={!input.trim() || isBusy}
            aria-label="Enviar"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition disabled:opacity-40"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </div>
        <button
          onClick={() => window.open(whatsappLink("Olá! Preciso de ajuda no MM Club."), "_blank")}
          className="mt-2 w-full text-center text-xs text-muted-foreground transition hover:text-foreground"
        >
          Prefiro falar com uma pessoa no WhatsApp
        </button>
      </div>
    </div>
  );
}
