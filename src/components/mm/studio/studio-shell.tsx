import { Link, useRouterState } from "@tanstack/react-router";
import { Compass, Image as ImageIcon, Film, Library, Package, Gem, Coins, PenTool, ChevronLeft, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

type StudioNav = {
  to:
    | "/ferramentas/studio"
    | "/ferramentas/studio/imagens"
    | "/ferramentas/studio/videos"
    | "/ferramentas/studio/logotipos"
    | "/ferramentas/studio/criativos"
    | "/ferramentas/studio/produtos"
    | "/ferramentas/studio/marca";
  label: string;
  icon: typeof Compass;
  exact?: boolean;
};

const nav: StudioNav[] = [
  { to: "/ferramentas/studio", label: "Descobrir", icon: Compass, exact: true },
  { to: "/ferramentas/studio/imagens", label: "IA de Imagens", icon: ImageIcon },
  { to: "/ferramentas/studio/videos", label: "IA de Vídeos", icon: Film },
  { to: "/ferramentas/studio/logotipos", label: "Logotipos", icon: PenTool },
  { to: "/ferramentas/studio/criativos", label: "Os meus criativos", icon: Library },
  { to: "/ferramentas/studio/produtos", label: "Produtos", icon: Package },
  { to: "/ferramentas/studio/marca", label: "Brand DNA", icon: Gem },
];


export function StudioShell({
  balance,
  children,
}: {
  balance: number | null;
  children: ReactNode;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isHome = pathname.replace(/\/$/, "") === "/ferramentas/studio";
  const current = nav.find((item) =>
    item.exact ? pathname.replace(/\/$/, "") === item.to : pathname === item.to || pathname.startsWith(item.to + "/"),
  );
  const CurrentIcon = current?.icon ?? Compass;

  return (
    <div className="space-y-6 md:space-y-8">
      {isHome ? (
        <header className="hero-theme mm-stage relative isolate overflow-hidden rounded-[28px] p-6 text-foreground ring-1 ring-border md:p-10">
          <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl space-y-3">
              <p className="type-eyebrow flex items-center gap-2 !text-primary">
                <Sparkles className="h-3.5 w-3.5" /> MM Studio
              </p>
              <h1 className="font-display text-[34px] leading-[1.02] tracking-[-0.04em] md:text-5xl">
                Criativos profissionais.
                <br />
                <span className="text-primary">Sem escrever prompts.</span>
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground md:text-base">
                Imagens e vídeos publicitários gerados por IA, alinhados com o teu Brand DNA. Escolhe o estilo e o
                formato, nós tratamos do resto.
              </p>
            </div>
            <CreditsPill balance={balance} />
          </div>
        </header>
      ) : (
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to="/ferramentas/studio"
              aria-label="Voltar ao MM Studio"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-1 text-muted-foreground ring-1 ring-border transition hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" />
            </Link>
            <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary sm:flex">
              <CurrentIcon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="type-eyebrow">MM Studio</p>
              <h1 className="truncate font-display text-2xl leading-tight tracking-tight text-foreground md:text-[32px]">
                {current?.label ?? "MM Studio"}
              </h1>
            </div>
          </div>
          <CreditsPill balance={balance} />
        </header>
      )}

      <nav className="sticky top-16 z-20 -mx-3 bg-background/85 px-3 py-2 backdrop-blur-xl sm:-mx-4 sm:px-4 md:static md:mx-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
        <div className="flex gap-1 overflow-x-auto rounded-full bg-surface-1 p-1 ring-1 ring-border [scrollbar-width:none] md:w-fit [&::-webkit-scrollbar]:hidden">
          {nav.map((item) => {
            const active = item === current;
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition",
                  active
                    ? "bg-primary text-primary-foreground shadow-[0_10px_30px_-15px_oklch(0.82_0.13_82/0.7)]"
                    : "text-muted-foreground hover:bg-surface-2 hover:text-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>

      <div>{children}</div>
    </div>
  );
}

export function CreditsPill({ balance }: { balance: number | null }) {
  return (
    <Link
      to="/ferramentas/studio"
      className="group inline-flex items-center gap-3 self-start rounded-full bg-surface-1/80 py-1.5 pl-1.5 pr-5 ring-1 ring-border backdrop-blur-xl transition hover:ring-primary/40"
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <Coins className="h-4 w-4" />
      </span>
      <div className="flex flex-col">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Créditos</span>
        <span className="font-display text-lg leading-none text-foreground">
          {balance === null ? "—" : balance.toLocaleString("pt-PT")}
        </span>
      </div>
    </Link>
  );
}
