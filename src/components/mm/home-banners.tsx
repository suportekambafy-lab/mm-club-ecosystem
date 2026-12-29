import { Link } from "@tanstack/react-router";
import { ArrowRight, MessageCircle, Play, Sparkles, Users, Wrench } from "lucide-react";
import mentorPhoto from "@/assets/mentores/victor.jpg";
import { resolveLiveCoverUrl } from "@/lib/live-cover-url";
import { SUPPORT_TOPICS, hasSupportWhatsapp, whatsappLink } from "@/lib/support-config";
import { greetingFor, isNewReplay } from "@/lib/club/home-banners";
import { cn } from "@/lib/utils";

/** Banner de boas-vindas: saudação, data e atalhos do dia. */
export function WelcomeBanner({ name, isNew = false }: { name: string | null; isNew?: boolean }) {
  const now = new Date();
  const first = name?.trim().split(/\s+/)[0];
  const date = new Intl.DateTimeFormat("pt-PT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Lisbon",
  }).format(now);
  const pill =
    "tap-target inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/10 transition hover:bg-white/20";

  return (
    <header className="hero-theme mm-stage relative isolate overflow-hidden rounded-[28px] text-foreground">
      <img
        src={mentorPhoto}
        alt=""
        aria-hidden
        decoding="async"
        className="absolute inset-y-0 right-0 -z-10 h-full w-[46%] object-cover object-[50%_12%] opacity-40 [mask-image:linear-gradient(to_right,transparent,black_55%)] sm:w-[38%] sm:opacity-100"
      />
      <div className="p-6 md:p-10">
        <p className="text-sm text-muted-foreground first-letter:uppercase">{date}</p>
        <h1 className="mt-2 max-w-[70%] font-display text-[34px] leading-[1.02] tracking-[-0.04em] sm:max-w-[60%] md:text-5xl">
          {greetingFor(now)}
          {first ? (
            <>
              , <em>{first}</em>
            </>
          ) : (
            ""
          )}
          .
        </h1>
        <p className="mt-3 max-w-[75%] text-sm leading-relaxed text-white/85 sm:max-w-md md:text-base">
          {isNew
            ? "Boas-vindas ao MM Club. Começa pela primeira aula e segue passo a passo. Estamos aqui para te ajudar."
            : "Que bom ver-te de volta ao MM Club. O que vamos construir hoje?"}
        </p>
        <nav aria-label="Atalhos" className="mt-6 flex flex-wrap gap-2">
          <Link to="/comunidade" className={pill}>
            <Users className="h-4 w-4 text-primary" /> Comunidade
          </Link>
          <Link to="/jade" className={pill}>
            <Sparkles className="h-4 w-4 text-primary" /> Perguntar à IA
          </Link>
          <Link to="/ferramentas" className={pill}>
            <Wrench className="h-4 w-4 text-primary" /> Ferramentas
          </Link>
        </nav>
      </div>
    </header>
  );
}

/** Banner da última live gravada, com a capa em grande. */
export function LastReplayBanner({
  live,
  className,
}: {
  live: { id: string; title: string; starts_at: string; cover_url?: string | null };
  className?: string;
}) {
  const cover = resolveLiveCoverUrl(live.cover_url);
  const date = new Intl.DateTimeFormat("pt-PT", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Lisbon",
  }).format(new Date(live.starts_at));

  return (
    <Link
      to="/lives/$liveId"
      params={{ liveId: live.id }}
      className={cn(
        "hero-theme mm-stage group flex flex-col-reverse overflow-hidden rounded-[28px] text-foreground sm:grid sm:grid-cols-2 sm:items-center",
        className,
      )}
    >
      <div className="p-6 md:p-8">
        <p className="flex flex-wrap items-center gap-2 text-sm text-white/85">
          Última live gravada
          {isNewReplay(live.starts_at) && (
            <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-foreground">
              Nova
            </span>
          )}
        </p>
        <h2 className="mt-3 line-clamp-3 font-display text-2xl leading-tight tracking-tight md:text-[28px]">
          {live.title}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">{date}</p>
        <span className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition group-hover:opacity-90">
          <Play className="h-4 w-4 fill-current" /> Ver gravação
        </span>
      </div>
      {/* A capa fica inteira e sem texto por cima: costuma já trazer o título desenhado. */}
      {cover && (
        <div className="p-3 pb-0 sm:p-6 sm:pl-0">
          <img
            src={cover}
            alt=""
            loading="lazy"
            className="aspect-video w-full rounded-[20px] object-cover ring-1 ring-white/10 transition duration-700 group-hover:scale-[1.02] motion-reduce:transition-none"
          />
        </div>
      )}
    </Link>
  );
}

const QUICK_TOPICS = [
  { id: "aulas", label: "Problema numa aula" },
  { id: "lives", label: "Lives e gravações" },
  { id: "ferramentas", label: "Ferramentas e créditos" },
];

/**
 * Banner de suporte. Com número configurado abre o WhatsApp já com a mensagem
 * escrita; sem número, abre o chat de ajuda do site.
 */
export function SupportBanner({ className }: { className?: string }) {
  const openChat = () => window.dispatchEvent(new CustomEvent("mm-support:open"));
  const row =
    "tap-target flex w-full items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-left text-sm font-medium text-foreground transition hover:bg-surface-3";
  const cta =
    "tap-target mt-auto inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition hover:opacity-90";

  return (
    <section
      className={cn(
        "flex flex-col gap-4 rounded-[28px] bg-surface-1 p-6 ring-1 ring-border md:p-7",
        className,
      )}
    >
      <div>
        <h2 className="font-display text-2xl leading-tight tracking-tight text-foreground">
          Precisas de ajuda?
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {hasSupportWhatsapp
            ? "Fala com a nossa equipa no WhatsApp."
            : "Fala com a nossa equipa no chat."}
        </p>
      </div>
      {hasSupportWhatsapp && (
        <ul className="space-y-2">
          {QUICK_TOPICS.map((t) => (
            <li key={t.id}>
              <a
                href={whatsappLink(SUPPORT_TOPICS.find((s) => s.id === t.id)?.prompt ?? t.label)}
                target="_blank"
                rel="noreferrer"
                className={row}
              >
                {t.label} <ArrowRight className="h-4 w-4 shrink-0 text-primary" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {hasSupportWhatsapp ? (
        <a
          href={whatsappLink("Olá! Estou no MM Club e preciso de ajuda.")}
          target="_blank"
          rel="noreferrer"
          className={cn(cta, "bg-[#25D366] text-[#072135]")}
        >
          <WhatsappIcon className="h-5 w-5" /> Falar no WhatsApp
        </a>
      ) : (
        <button
          type="button"
          onClick={openChat}
          className={cn(cta, "bg-primary text-primary-foreground")}
        >
          <MessageCircle className="h-4 w-4" /> Falar com a equipa
        </button>
      )}
    </section>
  );
}

export function WhatsappIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.08-.3-.15-1.26-.46-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.53.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.91-2.21-.24-.58-.49-.5-.67-.51l-.57-.01c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.42-.07-.12-.27-.2-.57-.34M12.05 21.8h-.01a9.8 9.8 0 0 1-5-1.37l-.36-.21-3.72.98 1-3.63-.24-.37a9.79 9.79 0 0 1-1.5-5.24c0-5.42 4.42-9.83 9.84-9.83 2.63 0 5.1 1.03 6.95 2.89a9.77 9.77 0 0 1 2.88 6.95c0 5.42-4.42 9.83-9.84 9.83M20.4 3.6A11.75 11.75 0 0 0 12.05.13C5.54.13.24 5.43.24 11.94c0 2.08.54 4.11 1.58 5.9L.14 24l6.3-1.65a11.8 11.8 0 0 0 5.6 1.43h.01c6.5 0 11.8-5.3 11.81-11.82 0-3.15-1.23-6.12-3.46-8.35" />
    </svg>
  );
}
