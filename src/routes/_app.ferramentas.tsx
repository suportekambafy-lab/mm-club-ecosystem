import { useRef, useState, type ReactNode } from "react";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Check,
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
  UserRound,
  Repeat,
  Lock,
  Youtube,
  type LucideIcon,
  Megaphone,
} from "lucide-react";
import { getStudioContext, listAssets } from "@/lib/studio.functions";
import { STUDIO_COSTS, IMAGE_BATCH_SIZE, AVATAR_COST, personSwapCost, adCreativeCost } from "@/lib/studio-config";
import { useStudioShowcase, ShowcaseMedia, type ShowcaseItem } from "@/components/mm/studio/tool-showcase";
import { useAvatars } from "@/components/mm/studio/avatar-picker";
import { LOGO_BATCH_COST } from "@/lib/studio-logo";
import { THUMB_BATCH_COST } from "@/lib/thumbnail-config";
import { CreditsTopupModal } from "@/components/mm/studio/credits-topup-modal";
import { LogoArt, StyleArt, moodOf } from "@/components/mm/studio/studio-art";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Thumb, thumbSrc } from "@/components/mm/studio/media-thumb";
import { AdPreview, AD_EXAMPLE_PHOTOS } from "@/components/mm/studio/ad-preview";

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

type AssetRow = {
  id: string;
  kind: "image" | "video";
  url: string | null;
  thumb_url: string | null;
  metadata?: { status?: string } | null;
};

const shortcuts: { to: string; icon: LucideIcon; title: string; desc: string; tag?: string }[] = [
  { to: "/ferramentas/product-lab", icon: FlaskConical, title: "Encontrar produtos", desc: "Procura e valida produtos", tag: "Grátis" },
  { to: "/ferramentas/studio/criativos", icon: Library, title: "Os meus criativos", desc: "Tudo o que já criaste" },
  { to: "/ferramentas/studio/produtos", icon: Package, title: "Os meus produtos", desc: "Fotos de cada produto" },
  { to: "/ferramentas/studio/marca", icon: Gem, title: "A minha marca", desc: "Nome, cores e estilo" },
  { to: "/ferramentas/links", icon: Link2, title: "Links úteis", desc: "Plataformas das aulas", tag: "Grátis" },
];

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
  const brand = ctx.data?.brand as { brand_name?: string } | null | undefined;
  const brandName = brand?.brand_name ?? "";
  const products = (ctx.data?.products ?? []) as Array<{ photos?: string[] }>;
  const productPhoto = products.find((p) => p.photos?.length)?.photos?.[0] ?? null;
  const hasBrand = Boolean(brandName);
  const hasProduct = products.length > 0;
  // Trocar pessoa: "Em breve" até o servidor dizer o contrário (só a conta do victor).
  const swapUnlocked = Boolean(ctx.data?.swapUnlocked);

  const ready = ((assets.data ?? []) as AssetRow[]).filter(
    (a) => (a.url || a.thumb_url) && a.metadata?.status !== "pending" && a.metadata?.status !== "failed",
  );
  const lastImage = ready.find((a) => a.kind === "image");
  const lastVideo = ready.find((a) => a.kind === "video");
  const recent = ready.slice(0, 6);
  const avatars = useAvatars();
  const showcase = useStudioShowcase().data;
  const avatarUrls = ((avatars.data ?? []) as Array<{ url?: string | null }>).map((a) => a.url).filter(Boolean) as string[];

  return (
    <div className="space-y-10 md:space-y-12">
      {/* Top */}
      <header className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-primary">MM Studio · Ferramentas</p>
          <h1 className="mt-2 font-display text-[34px] font-bold leading-[0.95] tracking-[-0.03em] text-foreground md:text-[56px]">
            Cria com IA
            <br />
            <em>em poucos cliques.</em>
          </h1>
          <p className="mt-3 max-w-md text-sm text-muted-foreground md:text-[15px]">
            Escolhe o que queres fazer. Sem escrever prompts, sem fotógrafo.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start rounded-full bg-surface-1 py-1.5 pl-1.5 pr-1.5 ring-1 ring-border md:self-auto">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Coins className="h-4 w-4" />
          </span>
          <div className="pr-2 leading-tight">
            {balance === null ? (
              <Skeleton className="h-5 w-14 rounded" />
            ) : (
              <p className="font-display text-lg font-semibold text-foreground">{balance.toLocaleString("pt-PT")}</p>
            )}
            <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">créditos</p>
          </div>
          <button
            type="button"
            onClick={() => setTopupOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:brightness-110"
          >
            <Plus className="h-3.5 w-3.5" /> Carregar
          </button>
        </div>
      </header>

      {/* Big tools: carousel */}
      <ToolCarousel>
        <ToolCard
          to="/ferramentas/studio/anuncio"
          icon={Megaphone}
          title="Anúncio que vende"
          desc="Cola o link da roupa: a cor muda a cada corte."
          price={`desde ${adCreativeCost(2)} créditos`}
          tag="Novo"
          preview={<AdToolPreview />}
        />
        <ToolCard
          to="/ferramentas/studio/imagens"
          icon={ImageIcon}
          title="Foto de produto"
          desc={`${IMAGE_BATCH_SIZE} fotos publicitárias prontas a usar.`}
          price={`${STUDIO_COSTS.imageBatch} créditos`}
          preview={<PhotoPreview photo={productPhoto} last={showcase?.photo[0]?.thumb ?? showcase?.photo[0]?.url ?? lastImage?.thumb_url ?? lastImage?.url ?? null} />}
        />
        <ToolCard
          to="/ferramentas/studio/videos"
          icon={Film}
          title="Vídeo de anúncio"
          desc="Para Reels, TikTok e anúncios."
          price={`desde ${STUDIO_COSTS.video} créditos`}
          preview={<VideoPreview photo={productPhoto} last={lastVideo ?? null} example={showcase?.video[0] ?? null} />}
        />
        <ToolCard
          to="/ferramentas/studio/logotipos"
          icon={PenTool}
          title="Logotipo"
          desc="3 propostas para a tua marca."
          price={`${LOGO_BATCH_COST} créditos`}
          preview={<LogoPreview name={brandName} examples={showcase?.logo ?? []} />}
        />
        <ToolCard
          to="/ferramentas/thumbnails"
          icon={Youtube}
          title="Thumbnail"
          desc="Cola o link do YouTube e recebe 2."
          price={`${THUMB_BATCH_COST} créditos`}
          preview={<ThumbPreview example={showcase?.thumbnail[0] ?? null} />}
        />
        <ToolCard
          to="/ferramentas/studio/trocar"
          icon={Repeat}
          title="Trocar pessoa"
          desc="Um avatar e o teu produto no teu vídeo."
          price={`desde ${personSwapCost(1)} créditos`}
          tag={swapUnlocked ? "Novo" : undefined}
          locked={!swapUnlocked}
          preview={<SwapPreview avatar={avatarUrls[0] ?? null} example={showcase?.swap[0] ?? null} />}
        />
        <ToolCard
          to="/ferramentas/studio/avatares"
          icon={UserRound}
          title="Avatar"
          desc="Pessoas IA a mostrar o teu produto."
          price={`${AVATAR_COST} créditos`}
          tag="Novo"
          preview={<AvatarPreview avatars={[...(showcase?.avatar ?? []).map((a) => a.url), ...avatarUrls]} />}
        />
      </ToolCarousel>

      {/* Setup, only while missing */}
      {ctx.data && (!hasBrand || !hasProduct) && (
        <section className="flex flex-col gap-4 rounded-[22px] bg-surface-1 p-5 ring-1 ring-border md:flex-row md:items-center md:justify-between md:px-6">
          <div>
            <p className="font-semibold text-foreground">Prepara o teu Studio uma vez</p>
            <p className="text-sm text-muted-foreground">Assim as fotos e vídeos saem com a cara da tua marca.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <SetupPill done={hasBrand} to="/ferramentas/studio/marca" label="A tua marca" />
            <SetupPill done={hasProduct} to="/ferramentas/studio/produtos" label="O teu primeiro produto" />
          </div>
        </section>
      )}

      {/* Shortcuts */}
      <section>
        <h2 className="mb-3 text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Mais ferramentas</h2>
        <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
          {shortcuts.map((s) => (
            <Link
              key={s.to}
              to={s.to}
              className="group flex items-center gap-3 rounded-[18px] bg-surface-1 p-3.5 ring-1 ring-border transition hover:-translate-y-0.5 hover:ring-primary/40"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-primary/12 text-primary">
                <s.icon className="h-[18px] w-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-foreground">{s.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{s.tag ?? s.desc}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Creations */}
      {recent.length > 0 && (
        <section>
          <div className="mb-4 flex items-end justify-between gap-4">
            <h2 className="font-display text-2xl font-bold uppercase tracking-[-0.02em] text-foreground">Os teus criativos</h2>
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
                <AssetThumb asset={a} className="transition duration-500 group-hover:scale-[1.04]" />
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

function ToolCarousel({ children }: { children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const onScroll = () => {
    const el = track.current;
    if (!el) return;
    setAtStart(el.scrollLeft < 8);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 8);
  };
  const go = (dir: 1 | -1) => {
    const el = track.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };
  const arrow = "absolute top-[38%] z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-background/90 text-foreground shadow-lg ring-1 ring-border backdrop-blur transition hover:text-primary md:flex";
  return (
    <section className="relative -mx-4 md:mx-0">
      <div
        ref={track}
        onScroll={onScroll}
        className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-px-4 px-4 pb-2 pt-1 [scrollbar-width:none] md:gap-3 md:scroll-px-1 md:px-1 [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      {!atStart && (
        <button type="button" onClick={() => go(-1)} className={cn(arrow, "-left-4")} aria-label="Anterior">
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}
      {!atEnd && (
        <button type="button" onClick={() => go(1)} className={cn(arrow, "-right-4")} aria-label="Seguinte">
          <ChevronRight className="h-5 w-5" />
        </button>
      )}
    </section>
  );
}

/** Cartão do "Anúncio que vende": telemóvel com a troca de cor animada sobre o fundo desfocado. */
function AdToolPreview() {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#0b0a09]">
      <img src={AD_EXAMPLE_PHOTOS[1]} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-xl" />
      <div className="relative h-[86%] overflow-hidden rounded-[18px] shadow-[0_20px_50px_-15px_rgba(0,0,0,0.8)] ring-1 ring-white/15" style={{ aspectRatio: "9 / 16" }}>
        <AdPreview photos={AD_EXAMPLE_PHOTOS} style="price_panel" text={{ brandName: "A tua marca", productName: "Camisola de malha", oldPrice: "69 €", newPrice: "39 €", priceTag: "Black Friday", offerLine: "Até 50% de desconto", cta: "Comprar agora" }} className="h-full" />
      </div>
    </div>
  );
}

function ToolCard({
  to,
  icon: Icon,
  title,
  desc,
  price,
  preview,
  tag,
  locked = false,
}: {
  to: string;
  icon: LucideIcon;
  title: string;
  desc: string;
  price: string;
  preview: ReactNode;
  tag?: string;
  locked?: boolean;
}) {
  if (locked) {
    return (
      <div
        aria-disabled="true"
        className="flex w-[72%] shrink-0 snap-start cursor-not-allowed select-none flex-col overflow-hidden rounded-[24px] bg-surface-1 sm:w-[44%] lg:w-[31%] ring-1 ring-border"
      >
        <div className="relative aspect-square overflow-hidden bg-[#072135] sm:aspect-[4/3]">
          <div className="absolute inset-0 opacity-40 grayscale">{preview}</div>
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/35">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-white ring-1 ring-white/20 backdrop-blur">
              <Lock className="h-5 w-5" />
            </span>
            <span className="rounded-full bg-primary px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-primary-foreground shadow">
              Em breve
            </span>
          </div>
        </div>
        <div className="flex items-start gap-3 p-3 md:p-5">
          <span className="mt-0.5 hidden h-9 w-9 shrink-0 items-center sm:flex justify-center rounded-[12px] bg-primary/12 text-primary">
            <Icon className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-[15px] font-bold uppercase leading-tight tracking-[-0.01em] text-foreground md:text-lg">{title}</p>
            <p className="mt-0.5 hidden text-sm text-muted-foreground sm:block">{desc}</p>
          </div>
        </div>
      </div>
    );
  }
  return (
    <Link
      to={to}
      className="group flex w-[72%] shrink-0 snap-start flex-col overflow-hidden rounded-[24px] bg-surface-1 sm:w-[44%] lg:w-[31%] ring-1 ring-border transition hover:-translate-y-0.5 hover:ring-primary/50"
    >
      <div className="relative aspect-square overflow-hidden bg-[#072135] sm:aspect-[4/3]">
        <div className="absolute inset-0 transition duration-700 group-hover:scale-[1.04]">{preview}</div>
        <span className="absolute right-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur md:right-3 md:top-3 md:px-2.5 md:py-1">
          {price}
        </span>
        {tag && (
          <span className="absolute bottom-2 left-2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-primary-foreground shadow md:bottom-auto md:left-3 md:top-3 md:px-2.5 md:py-1">
            {tag}
          </span>
        )}
      </div>
      <div className="flex items-start gap-3 p-3 md:p-5">
        <span className="mt-0.5 hidden h-9 w-9 shrink-0 items-center sm:flex justify-center rounded-[12px] bg-primary/12 text-primary">
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[15px] font-bold uppercase leading-tight tracking-[-0.01em] text-foreground md:text-lg">{title}</p>
          <p className="mt-0.5 hidden text-sm text-muted-foreground sm:block">{desc}</p>
        </div>
        <ArrowUpRight className="mt-0.5 hidden h-5 w-5 shrink-0 sm:block text-muted-foreground transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
      </div>
    </Link>
  );
}

/* ---------- previews (no stock photos: the member's own product/creations, or drawn art) ---------- */

function PhotoPreview({ photo, last }: { photo: string | null; last: string | null }) {
  if (last) return <Thumb src={last} className="object-[center_25%]" />;
  return (
    <div className="relative h-full w-full" style={{ background: "radial-gradient(90% 80% at 50% 10%, #3d3a33, #072135 70%)" }}>
      {(["beleza", "luxo", "tecnologia"] as const).map((id, i) => (
        <div
          key={id}
          className="absolute top-1/2 w-[38%] overflow-hidden rounded-xl shadow-[0_20px_40px_-12px_rgba(0,0,0,0.8)] ring-1 ring-white/10"
          style={{
            left: `${8 + i * 27}%`,
            transform: `translateY(-50%) rotate(${(i - 1) * 7}deg) ${i === 1 ? "scale(1.12)" : ""}`,
            zIndex: i === 1 ? 2 : 1,
          }}
        >
          <StyleArt id={id} photo={photo} className="aspect-[4/5]" />
        </div>
      ))}
    </div>
  );
}

function VideoPreview({ photo, last, example }: { photo: string | null; last: AssetRow | null; example: ShowcaseItem | null }) {
  const m = moodOf("cinematografico");
  return (
    <div className="relative flex h-full w-full items-center justify-center" style={{ background: `radial-gradient(90% 80% at 50% 0%, ${m.glow}55, #072135 70%)` }}>
      <div className="relative h-[82%] overflow-hidden rounded-xl shadow-[0_20px_40px_-12px_rgba(0,0,0,0.8)] ring-1 ring-white/15" style={{ aspectRatio: "9 / 16" }}>
        {example ? (
          <ShowcaseMedia item={example} />
        ) : last?.url ? (
          <Thumb src={last.url} />
        ) : (
          <StyleArt id="cinematografico" photo={photo} className="h-full w-full" />
        )}
        {!example && <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-black">
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          </span>
        </span>}
        <span className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-white/25">
          <span className="block h-full w-2/5 rounded-full bg-primary" />
        </span>
      </div>
      <span className="absolute left-3 top-3 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white">9:16</span>
    </div>
  );
}

function LogoPreview({ name, examples }: { name: string; examples: ShowcaseItem[] }) {
  if (examples.length >= 4) {
    return (
      <div className="grid h-full w-full grid-cols-2 gap-2 bg-[#072135] p-3">
        {examples.slice(0, 4).map((it) => (
          <div key={it.id} className="overflow-hidden rounded-lg bg-white">
            <ShowcaseMedia item={it} />
          </div>
        ))}
      </div>
    );
  }
  if (examples.length > 0) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#072135] p-3">
        <div className="aspect-square h-full overflow-hidden rounded-xl">
          <ShowcaseMedia item={examples[0]} />
        </div>
      </div>
    );
  }
  return (
    <div className="grid h-full w-full grid-cols-2 gap-2 bg-[#072135] p-3">
      {(["monograma", "luxo", "emblema", "tech"] as const).map((id) => (
        <div key={id} className="overflow-hidden rounded-lg [&>div]:h-full [&>div]:aspect-auto">
          <LogoArt id={id} name={name || "Marca"} />
        </div>
      ))}
    </div>
  );
}

function ThumbPreview({ example }: { example: ShowcaseItem | null }) {
  if (example) {
    return (
      <div className="flex h-full w-full items-center justify-center" style={{ background: "radial-gradient(90% 80% at 50% 0%, #5a1d1d, #072135 70%)" }}>
        <div className="aspect-video w-[84%] overflow-hidden rounded-xl shadow-[0_20px_40px_-12px_rgba(0,0,0,0.8)] ring-1 ring-white/10">
          <ShowcaseMedia item={example} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex h-full w-full items-center justify-center" style={{ background: "radial-gradient(90% 80% at 50% 0%, #5a1d1d, #072135 70%)" }}>
      <svg viewBox="0 0 160 90" className="w-[84%] overflow-hidden rounded-xl shadow-[0_20px_40px_-12px_rgba(0,0,0,0.8)]" aria-hidden>
        <defs>
          <linearGradient id="thumb-g" x1="0" x2="1">
            <stop offset="0" stopColor="#e2b866" />
            <stop offset="1" stopColor="#b8862f" />
          </linearGradient>
        </defs>
        <rect width="160" height="90" fill="#1a1410" />
        <path d="M0 0h104L84 90H0z" fill="url(#thumb-g)" />
        <text x="9" y="28" fontFamily="Syne, sans-serif" fontWeight="800" fontSize="10" fill="#16130f">COMO</text>
        <text x="9" y="42" fontFamily="Syne, sans-serif" fontWeight="800" fontSize="10" fill="#16130f">VENDER</text>
        <text x="9" y="56" fontFamily="Syne, sans-serif" fontWeight="800" fontSize="10" fill="#16130f">+10 MIL €</text>
        <rect x="9" y="72" width="22" height="9" rx="2" fill="#d63b3b" />
        <text x="12" y="79" fontFamily="sans-serif" fontWeight="700" fontSize="6" fill="#fff">NOVO</text>
        <path d="M110 90V50a20 20 0 0 1 40 0v40z" fill="#2c221b" stroke="#e2b866" strokeOpacity=".6" strokeWidth="1.2" />
        <circle cx="130" cy="42" r="10" fill="#3a2c22" />
      </svg>
    </div>
  );
}

function PersonArt({ tone, className }: { tone: string; className?: string }) {
  return (
    <svg viewBox="0 0 90 160" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden>
      <rect width="90" height="160" fill={tone} />
      <circle cx="45" cy="58" r="17" fill="#e9c9a8" />
      <path d="M28 52c0-14 8-22 17-22s17 8 17 22c-4-7-10-10-17-10s-13 3-17 10z" fill="#2b1d14" />
      <path d="M12 160v-38c0-16 15-26 33-26s33 10 33 26v38z" fill="#16130f" />
      <rect x="54" y="112" width="14" height="26" rx="3" fill="#e2b866" />
    </svg>
  );
}

function SwapPreview({ avatar, example }: { avatar: string | null; example: ShowcaseItem | null }) {
  return (
    <div className="relative flex h-full w-full items-center justify-center gap-1.5 pt-4 md:gap-3 md:pt-0" style={{ background: "radial-gradient(90% 80% at 50% 0%, #2a3a55, #072135 70%)" }}>
      <div className="relative h-[56%] overflow-hidden rounded-xl opacity-70 md:h-[74%] ring-1 ring-white/10" style={{ aspectRatio: "9 / 16" }}>
        <PersonArt tone="#3b4a5c" className="h-full w-full" />
        <span className="absolute inset-x-0 bottom-1 text-center text-[9px] font-semibold text-white/80">Antes</span>
      </div>
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg md:h-8 md:w-8">
        <Repeat className="h-4 w-4" />
      </span>
      <div className="relative h-[66%] overflow-hidden rounded-xl shadow md:h-[84%]-[0_20px_40px_-12px_rgba(0,0,0,0.8)] ring-1 ring-primary/60" style={{ aspectRatio: "9 / 16" }}>
        {example ? <ShowcaseMedia item={example} /> : avatar ? <Thumb src={avatar} /> : <PersonArt tone="#5a3d24" className="h-full w-full" />}
        <span className="absolute inset-x-0 bottom-1 text-center text-[9px] font-semibold text-white">Depois</span>
      </div>
    </div>
  );
}

function AvatarPreview({ avatars }: { avatars: string[] }) {
  const tones = ["#5a3d24", "#3b4a5c", "#4a2f45"];
  return (
    <div className="relative h-full w-full" style={{ background: "radial-gradient(90% 80% at 50% 10%, #3d3a33, #072135 70%)" }}>
      {tones.map((tone, i) => (
        <div
          key={tone}
          className="absolute top-1/2 w-[34%] overflow-hidden rounded-xl shadow-[0_20px_40px_-12px_rgba(0,0,0,0.8)] ring-1 ring-white/10"
          style={{
            left: `${10 + i * 28}%`,
            aspectRatio: "3 / 4",
            transform: `translateY(-50%) rotate(${(i - 1) * 7}deg) ${i === 1 ? "scale(1.12)" : ""}`,
            zIndex: i === 1 ? 2 : 1,
          }}
        >
          {avatars[i] ? (
            <Thumb src={avatars[i]} />
          ) : (
            <PersonArt tone={tone} className="h-full w-full" />
          )}
        </div>
      ))}
    </div>
  );
}

function AssetThumb({ asset, className }: { asset: AssetRow; className?: string }) {
  if (asset.kind === "video") {
    return <video src={asset.url ?? undefined} poster={thumbSrc(asset.url)} muted playsInline preload="none" className={cn("h-full w-full object-cover", className)} />;
  }
  return <Thumb src={asset.url} className={className} />;
}

function SetupPill({ done, to, label }: { done: boolean; to: string; label: string }) {
  return (
    <Link
      to={to}
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition",
        done ? "bg-primary/12 text-primary" : "bg-primary text-primary-foreground hover:brightness-110",
      )}
    >
      {done ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
      {label}
    </Link>
  );
}
