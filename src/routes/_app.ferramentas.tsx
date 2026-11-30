import { useState } from "react";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  Check,
  ChevronRight,
  Coins,
  Film,
  FlaskConical,
  Gem,
  ImageIcon,
  Library,
  Link2,
  Package,
  PenTool,
  Play,
  Plus,
  Youtube,
  type LucideIcon,
} from "lucide-react";
import { getStudioContext, listAssets } from "@/lib/studio.functions";
import { STUDIO_COSTS, IMAGE_BATCH_SIZE } from "@/lib/studio-config";
import { LOGO_BATCH_COST, LOGO_VARIANTS } from "@/lib/studio-logo";
import { THUMB_BATCH_COST, THUMB_VARIANTS } from "@/lib/thumbnail-config";
import { CreditsTopupModal } from "@/components/mm/studio/credits-topup-modal";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/ferramentas")({
  head: () => ({
    meta: [
      { title: "Ferramentas — MM Club" },
      {
        name: "description",
        content:
          "Ferramentas do MM Club: fotos, vídeos e logotipos com IA, thumbnails do YouTube, mineração de produtos e links úteis.",
      },
    ],
  }),
  component: FerramentasLayout,
});

type Tool = {
  to: string;
  icon: LucideIcon;
  title: string;
  desc: string;
  price?: string;
};

const groups: { title: string; tools: Tool[] }[] = [
  {
    title: "Criar com IA",
    tools: [
      {
        to: "/ferramentas/studio/imagens",
        icon: ImageIcon,
        title: "Foto de produto",
        desc: `${IMAGE_BATCH_SIZE} fotos publicitárias do teu produto`,
        price: `${STUDIO_COSTS.imageBatch} créditos`,
      },
      {
        to: "/ferramentas/studio/videos",
        icon: Film,
        title: "Vídeo de anúncio",
        desc: "Vídeo pronto para Reels, TikTok e anúncios",
        price: `desde ${STUDIO_COSTS.video} créditos`,
      },
      {
        to: "/ferramentas/studio/logotipos",
        icon: PenTool,
        title: "Logotipo",
        desc: `${LOGO_VARIANTS} propostas de logotipo para a tua marca`,
        price: `${LOGO_BATCH_COST} créditos`,
      },
      {
        to: "/ferramentas/thumbnails",
        icon: Youtube,
        title: "Thumbnail do YouTube",
        desc: `Cola o link do vídeo e recebe ${THUMB_VARIANTS} thumbnails`,
        price: `${THUMB_BATCH_COST} créditos`,
      },
    ],
  },
  {
    title: "Vender mais",
    tools: [
      {
        to: "/ferramentas/product-lab",
        icon: FlaskConical,
        title: "Encontrar produtos",
        desc: "Procura, organiza e valida produtos com a IA",
        price: "Grátis",
      },
    ],
  },
  {
    title: "As tuas coisas",
    tools: [
      { to: "/ferramentas/studio/criativos", icon: Library, title: "Os meus criativos", desc: "Todas as fotos e vídeos que já criaste" },
      { to: "/ferramentas/studio/produtos", icon: Package, title: "Os meus produtos", desc: "Fotos e descrição de cada produto" },
      { to: "/ferramentas/studio/marca", icon: Gem, title: "A minha marca", desc: "Nome, cores e estilo usados pela IA" },
    ],
  },
  {
    title: "Recursos",
    tools: [
      {
        to: "/ferramentas/links",
        icon: Link2,
        title: "Links úteis",
        desc: "Todas as plataformas que usamos nas aulas",
        price: "Grátis",
      },
    ],
  },
];

type AssetRow = { id: string; kind: "image" | "video"; url: string | null; thumb_url: string | null; metadata?: { status?: string } | null };

function FerramentasLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isChild = pathname.replace(/\/$/, "") !== "/ferramentas";
  if (isChild) return <Outlet />;
  return <FerramentasHome />;
}

function FerramentasHome() {
  const [topupOpen, setTopupOpen] = useState(false);
  const fetchCtx = useServerFn(getStudioContext);
  const fetchAssets = useServerFn(listAssets);
  const ctx = useQuery({
    queryKey: ["studio", "context"],
    queryFn: () => fetchCtx({ data: undefined as never }),
    staleTime: 30_000,
  });
  const assets = useQuery({
    queryKey: ["studio", "assets", "all"],
    queryFn: () => fetchAssets({ data: { kind: "all" } }),
    staleTime: 30_000,
  });

  const balance = ctx.data?.credits.balance ?? null;
  const hasBrand = Boolean((ctx.data?.brand as { brand_name?: string } | null)?.brand_name);
  const hasProduct = (ctx.data?.products?.length ?? 0) > 0;
  const recent = ((assets.data ?? []) as AssetRow[])
    .filter((a) => a.url || a.thumb_url)
    .filter((a) => a.metadata?.status !== "pending" && a.metadata?.status !== "failed")
    .slice(0, 6);

  return (
    <div className="space-y-10">
      <header>
        <h1 className="font-display text-[34px] leading-tight tracking-tight text-foreground md:text-[44px]">Ferramentas</h1>
        <p className="mt-1.5 text-sm text-muted-foreground md:text-base">Tudo o que precisas para criar e vender, num só lugar.</p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Credits first on phones */}
        <aside className="space-y-4 lg:order-2">
          <div className="rounded-[24px] bg-surface-1 p-5 ring-1 ring-border md:p-6">
            <div className="flex items-center justify-between gap-4 lg:block">
              <div>
                <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
                  <Coins className="h-3.5 w-3.5" /> Os teus créditos
                </p>
                {balance === null ? (
                  <Skeleton className="mt-2 h-10 w-28 rounded-xl" />
                ) : (
                  <p className="mt-1 font-display text-4xl text-foreground lg:text-5xl">{balance.toLocaleString("pt-PT")}</p>
                )}
                {balance !== null && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Chega para {Math.floor(balance / STUDIO_COSTS.imageBatch)} criações de fotos.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setTopupOpen(true)}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:brightness-110 lg:mt-5 lg:w-full"
              >
                <Plus className="h-4 w-4" /> Carregar<span className="hidden lg:inline"> créditos</span>
              </button>
            </div>
          </div>

          {ctx.data && (!hasBrand || !hasProduct) && (
            <div className="rounded-[24px] bg-surface-1 p-5 ring-1 ring-border md:p-6">
              <p className="font-semibold text-foreground">Prepara o teu Studio</p>
              <p className="mt-1 text-xs text-muted-foreground">Faz isto uma vez e os criativos saem com a cara da tua marca.</p>
              <SetupItem done={hasBrand} to="/ferramentas/studio/marca" title="A tua marca" desc="Nome, cores e estilo" />
              <SetupItem done={hasProduct} to="/ferramentas/studio/produtos" title="O teu primeiro produto" desc="Foto e descrição" />
            </div>
          )}
        </aside>

        <div className="space-y-7 lg:order-1">
          {groups.map((g) => (
            <section key={g.title}>
              <p className="mb-2.5 ml-1 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{g.title}</p>
              <div className="overflow-hidden rounded-[22px] bg-surface-1 ring-1 ring-border">
                {g.tools.map((t, i) => (
                  <Link
                    key={t.to}
                    to={t.to}
                    className={cn(
                      "group flex items-center gap-4 px-4 py-3.5 transition hover:bg-surface-2 md:px-5 md:py-4",
                      i > 0 && "border-t border-border",
                    )}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-primary/12 text-primary md:h-11 md:w-11">
                      <t.icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold text-foreground md:text-base">{t.title}</span>
                      <span className="block text-xs text-muted-foreground md:text-sm">{t.desc}</span>
                    </span>
                    {t.price && (
                      <span
                        className={cn(
                          "hidden shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold sm:inline",
                          t.price === "Grátis" ? "bg-primary/12 text-primary" : "bg-surface-2 text-muted-foreground",
                        )}
                      >
                        {t.price}
                      </span>
                    )}
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>

      {recent.length > 0 && (
        <section>
          <div className="mb-4 flex items-end justify-between gap-4">
            <h2 className="font-display text-2xl tracking-tight text-foreground">Os teus criativos</h2>
            <Link to="/ferramentas/studio/criativos" className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
              Ver todos <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-3 gap-2 md:grid-cols-6 md:gap-3">
            {recent.map((a) => (
              <Link
                key={a.id}
                to="/ferramentas/studio/criativos"
                className="group relative aspect-square overflow-hidden rounded-2xl bg-surface-1 ring-1 ring-border"
              >
                {a.kind === "video" && !a.thumb_url ? (
                  <video src={a.url ?? undefined} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                ) : (
                  <img
                    src={(a.thumb_url ?? a.url) as string}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
                  />
                )}
                {a.kind === "video" && (
                  <span className="absolute bottom-2 left-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white">
                    <Play className="h-3 w-3" />
                  </span>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      <CreditsTopupModal open={topupOpen} onClose={() => setTopupOpen(false)} />
    </div>
  );
}

function SetupItem({ done, to, title, desc }: { done: boolean; to: string; title: string; desc: string }) {
  return (
    <Link to={to} className="mt-4 flex items-center gap-3">
      <span
        className={cn(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
          done ? "bg-primary text-primary-foreground" : "ring-[1.5px] ring-border",
        )}
      >
        {done && <Check className="h-3.5 w-3.5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm font-semibold", done ? "text-muted-foreground line-through" : "text-foreground")}>{title}</span>
        <span className="block text-xs text-muted-foreground">{desc}</span>
      </span>
      {!done && <span className="text-xs font-semibold text-primary">Fazer</span>}
    </Link>
  );
}
