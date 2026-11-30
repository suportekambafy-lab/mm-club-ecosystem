import { useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Image as ImageIcon, Film, Library, Package, Gem, Coins, PenTool, ChevronLeft, Plus, Sparkles, UserRound, Repeat } from "lucide-react";
import { CreditsTopupModal } from "@/components/mm/studio/credits-topup-modal";
import { ToolShowcase, type ShowcaseTool } from "@/components/mm/studio/tool-showcase";

const pages: { to: string; label: string; hint: string; icon: typeof ImageIcon; wizard?: boolean; showcase?: ShowcaseTool }[] = [
  { to: "/ferramentas/studio/imagens", label: "Foto de produto", hint: "Responde a umas perguntas e recebe fotos prontas.", icon: ImageIcon, wizard: true, showcase: "photo" },
  { to: "/ferramentas/studio/videos", label: "Vídeo de anúncio", hint: "Responde a umas perguntas e recebe o vídeo pronto.", icon: Film, wizard: true, showcase: "video" },
  { to: "/ferramentas/studio/logotipos", label: "Logotipo", hint: "Diz o nome e o estilo, nós desenhamos.", icon: PenTool, wizard: true, showcase: "logo" },
  { to: "/ferramentas/studio/avatares", label: "Avatares", hint: "Pessoas criadas pela IA que mostram os teus produtos.", icon: UserRound, showcase: "avatar" },
  { to: "/ferramentas/studio/trocar", label: "Trocar pessoa", hint: "Põe um avatar e o teu produto no lugar da pessoa do teu vídeo.", icon: Repeat, showcase: "swap" },
  { to: "/ferramentas/studio/criativos", label: "Os meus criativos", hint: "Tudo o que já criaste, para ver e descarregar.", icon: Library },
  { to: "/ferramentas/studio/produtos", label: "Os meus produtos", hint: "Guarda as fotos de cada produto uma vez.", icon: Package },
  { to: "/ferramentas/studio/marca", label: "A minha marca", hint: "Nome, cores e estilo que a IA usa sempre.", icon: Gem },
];

/** Compact header for every MM Studio page: back to Ferramentas, page title, credits. */
export function StudioShell({ balance, children }: { balance: number | null; children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const current = pages.find((p) => pathname === p.to || pathname.startsWith(p.to + "/"));
  const Icon = current?.icon ?? Sparkles;

  return (
    <div className="space-y-6 md:space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex min-w-0 items-center gap-1.5 text-sm">
          <Link to="/ferramentas" className="inline-flex items-center gap-1 text-muted-foreground transition hover:text-foreground">
            <ChevronLeft className="h-4 w-4" /> Ferramentas
          </Link>
          {current && (
            <>
              <span className="text-muted-foreground/50">/</span>
              <span className="truncate font-medium text-foreground">{current.label}</span>
            </>
          )}
        </nav>
        <CreditsPill balance={balance} />
      </div>

      {!current?.wizard && (
        <header className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-primary/12 text-primary">
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl leading-tight tracking-tight text-foreground md:text-[32px]">
              {current?.label ?? "MM Studio"}
            </h1>
            {current?.hint && <p className="text-sm text-muted-foreground">{current.hint}</p>}
          </div>
        </header>
      )}

      {current?.showcase && <ToolShowcase tool={current.showcase} />}

      <div>{children}</div>
    </div>
  );
}

export function CreditsPill({ balance }: { balance: number | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="inline-flex items-center gap-2.5 self-start rounded-full bg-surface-1 py-1 pl-1 pr-1 ring-1 ring-border">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Coins className="h-4 w-4" />
        </span>
        <span className="text-sm">
          <b className="font-semibold text-foreground">{balance === null ? "—" : balance.toLocaleString("pt-PT")}</b>{" "}
          <span className="text-muted-foreground">créditos</span>
        </span>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition hover:brightness-110"
        >
          <Plus className="h-3.5 w-3.5" /> Carregar
        </button>
      </div>
      <CreditsTopupModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
