import { COMMUNITY_CHAT_ENABLED, EVENTS_ENABLED } from "@/lib/features";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { runModeration } from "@/lib/moderation-client";
import { RichText, RichTextInline } from "@/components/mm/rich-text";
import { cachedAvatarUrl, resolveAvatarUrl } from "@/lib/avatar-cache";
import { withCurrentMedia } from "@/lib/legacy-media";
import { assertUploadAllowed } from "@/lib/security/uploads";
import { SanctionBanner, useActiveSanction } from "@/components/mm/sanction-banner";
import { LinkPreview, extractFirstUrl } from "@/components/mm/link-preview";
import {
  Heart,
  MessageCircle,
  ImagePlus,
  Plus,
  Trophy,
  Send,
  Loader2,
  X,
  Trash2,
  Newspaper,
  MessagesSquare,
  Maximize2,
  Minimize2,
  SmilePlus,
  Pencil,
  Paperclip,
  FileText,
  Check,
  Pin,
  PinOff,
  Eye,
  Download,
  ExternalLink,
} from "lucide-react";

import { cn } from "@/lib/utils";
import communityCover from "@/assets/dashboard-hero.jpg";
import { toast } from "sonner";
import { VerifiedBadge } from "@/components/mm/verified-badge";
import { MMIcon } from "@/components/mm/logo";
import { RankBadge } from "@/components/mm/rank-badge";
import { memberTenureLabel } from "@/lib/club/member-tenure";
import { CommunityLeaderboard } from "@/components/mm/community-leaderboard";
import { useCommunityRanks } from "@/hooks/use-community-ranks";
import { useAdminIds } from "@/hooks/use-admin-ids";
import { useConfirm } from "@/components/mm/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { setQuizModalOpen as setOverlayOpen } from "@/lib/quiz-visibility";

import { CommunitySpotlight } from "@/components/mm/community-spotlight";
import { useCommunityPresence } from "@/lib/community-presence";
import {
  MemberProfileProvider,
  MemberNameButton,
  useMemberProfile,
} from "@/components/mm/member-profile";


export const Route = createFileRoute("/_app/comunidade")({
  head: () => ({
    meta: [
      { title: "Comunidade — MM Club" },
      {
        name: "description",
        content:
          "Feed da comunidade Marca Milionária: partilhe vitórias, dúvidas e oportunidades.",
      },
    ],
  }),
  component: CommunityPage,
});

type Category = {
  id: string;
  slug: string;
  name: string;
  color: string | null;
  sort_order: number;
};
type Profile = {
  id: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  created_at?: string | null;
};
type Reaction = { emoji: string; user_id: string };
type Post = {
  id: string;
  author_id: string;
  category_id: string | null;
  content: string;
  image_url: string | null;
  created_at: string;
  edited_at: string | null;
  pinned_at: string | null;
  author: Profile | null;
  category: Category | null;
  like_count: number;
  liked_by_me: boolean;
  comment_count: number;
  views_count: number;
  reactions: Reaction[];
};
type Comment = {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  created_at: string;
  edited_at: string | null;
  author: Profile | null;
  reactions: Reaction[];
};

const EMOJIS = ["👍", "❤️", "🔥", "🎉", "🙌", "💡", "😮", "😂"];

/* ---------------- Auth hook ---------------- */
function useUser() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "SIGNED_OUT") {
        setUser(null);
        return;
      }
      if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        const nextUser = s?.user ?? null;
        if (!nextUser) return;
        setUser((current) => {
          if (current?.id === nextUser.id && event !== "USER_UPDATED") return current;
          return nextUser;
        });
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);
  return user;
}

/* ---------------- Time formatting ---------------- */
function timeAgo(iso: string) {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "agora";
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  if (s < 604800) return `${Math.floor(s / 86400)} d`;
  return new Date(iso).toLocaleDateString("pt-PT", { day: "2-digit", month: "short" });
}

function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/* ---------------- Data ---------------- */
function useCategories(enabled: boolean) {
  return useQuery({
    queryKey: ["community", "categories"],
    enabled,
    queryFn: async (): Promise<Category[]> => {
      const { data, error } = await supabase
        .from("community_categories")
        .select("id, slug, name, color, sort_order")
        .order("sort_order");
      if (error) throw error;
      return data ?? [];
    },
  });
}

const POSTS_PAGE_SIZE = 15;

function usePosts(categoryId: string | null, userId: string | null, enabled: boolean) {
  const qc = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: ["community", "posts", categoryId ?? "all", userId ?? "anon"],
    enabled,
    initialPageParam: 0,
    getNextPageParam: (lastPage: Post[], allPages) =>
      lastPage.length < POSTS_PAGE_SIZE ? undefined : allPages.length,
    queryFn: async ({ pageParam }): Promise<Post[]> => {
      const from = (pageParam as number) * POSTS_PAGE_SIZE;
      let q = supabase
        .from("community_posts")
        .select(
          `id, author_id, category_id, content, image_url, created_at, edited_at, pinned_at, views_count,
           author:profiles!community_posts_author_id_fkey (id, display_name, avatar_url, bio, created_at),
           category:community_categories (id, slug, name, color, sort_order),
           likes:community_likes (user_id),
           comments:community_comments (id),
           reactions:community_reactions (emoji, user_id)`,
        )
        .order("pinned_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .range(from, from + POSTS_PAGE_SIZE - 1);
      if (categoryId) q = q.eq("category_id", categoryId);
      const { data, error } = await q;
      if (error) throw error;
      const rows = await withCurrentMedia(data ?? []);
      return rows.map((p: any) => ({
        id: p.id,
        author_id: p.author_id,
        category_id: p.category_id,
        content: p.content,
        image_url: p.image_url,
        created_at: p.created_at,
        edited_at: p.edited_at ?? null,
        pinned_at: p.pinned_at ?? null,
        author: Array.isArray(p.author) ? p.author[0] : p.author,
        category: Array.isArray(p.category) ? p.category[0] : p.category,
        like_count: p.likes?.length ?? 0,
        liked_by_me: userId ? p.likes?.some((l: any) => l.user_id === userId) : false,
        comment_count: p.comments?.length ?? 0,
        views_count: p.views_count ?? 0,
        reactions: (p.reactions ?? []) as Reaction[],
      }));
    },
  });

  useEffect(() => {
    if (!enabled) return;
    const channel = supabase
      .channel("community-feed")
      .on("postgres_changes", { event: "*", schema: "public", table: "community_posts" }, () => {
        qc.invalidateQueries({ queryKey: ["community", "posts"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "community_likes" }, () => {
        qc.invalidateQueries({ queryKey: ["community", "posts"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "community_reactions" }, (payload) => {
        qc.invalidateQueries({ queryKey: ["community", "posts"] });
        const postId = (payload.new as any)?.post_id ?? (payload.old as any)?.post_id;
        if (postId) qc.invalidateQueries({ queryKey: ["community", "comments", postId] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "community_comments" }, (payload) => {
        qc.invalidateQueries({ queryKey: ["community", "posts"] });
        const postId = (payload.new as any)?.post_id ?? (payload.old as any)?.post_id;
        if (postId) qc.invalidateQueries({ queryKey: ["community", "comments", postId] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [enabled, qc]);

  return query;
}

/* ---------------- My profile (for presence + composer) ---------------- */
function useMyProfile(userId: string | null) {
  return useQuery({
    queryKey: ["community", "me-profile", userId ?? "anon"],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("display_name, avatar_url")
        .eq("id", userId!)
        .maybeSingle();
      return data ?? null;
    },
  });
}

/* ---------------- Page ---------------- */
function CommunityPage() {
  return (
    <MemberProfileProvider>
      <CommunityPageInner />
    </MemberProfileProvider>
  );
}

function CommunityPageInner() {
  const user = useUser();
  const { open: openMember } = useMemberProfile();
  const [tab, setTab] = useState<"feed" | "chat">("feed");
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const catQ = useCategories(user != null);
  const postsQ = usePosts(activeCategory, user?.id ?? null, user != null && tab === "feed");
  const posts = useMemo(
    () => (postsQ.data?.pages ?? []).flat() as Post[],
    [postsQ.data],
  );

  // Sentinela: carrega a próxima página antes de o membro chegar ao fim.
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || !postsQ.hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !postsQ.isFetchingNextPage) {
          void postsQ.fetchNextPage();
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [postsQ.hasNextPage, postsQ.isFetchingNextPage, postsQ.fetchNextPage, posts.length]);
  const myProfileQ = useMyProfile(user?.id ?? null);
  const sanctionQ = useActiveSanction();
  const sanction = sanctionQ.data ?? null;
  const onlineMembers = useCommunityPresence(
    user
      ? {
          id: user.id,
          display_name:
            myProfileQ.data?.display_name ??
            (user.user_metadata?.display_name as string | undefined) ??
            user.email?.split("@")[0] ??
            "Membro",
          avatar_url:
            myProfileQ.data?.avatar_url ??
            ((user.user_metadata?.avatar_url as string | undefined) ?? null),
        }
      : null,
  );

  const totalPosts = posts.length;
  const todayCount = posts.filter(
    (p) => Date.now() - new Date(p.created_at).getTime() < 86_400_000,
  ).length;

  const activeCategoryName =
    activeCategory && catQ.data
      ? catQ.data.find((c) => c.id === activeCategory)?.name ?? null
      : null;

  // Header oculta ao fazer scroll para baixo, reaparece ao subir
  const [headerHidden, setHeaderHidden] = useState(false);
  useEffect(() => {
    let lastY = typeof window !== "undefined" ? window.scrollY : 0;
    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - lastY;
      if (y < 40) {
        setHeaderHidden(false);
      } else if (dy > 6) {
        setHeaderHidden(true);
      } else if (dy < -6) {
        setHeaderHidden(false);
      }
      lastY = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="mx-auto w-full max-w-[1600px] 2xl:max-w-[1760px]">
      {/* Capa do grupo + separadores (estilo grupo do Facebook) */}
      <header className="-mx-3 mb-5 sm:-mx-4 md:mx-0">
        <div className="relative h-[150px] overflow-hidden md:h-[220px] md:rounded-[28px]">
          <img src={communityCover} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover object-[center_30%]" />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-background via-background/30 to-background/5" />
        </div>
        <div className="relative -mt-14 flex items-end gap-3 px-4 md:-mt-[72px] md:gap-5 md:px-8">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#072135] shadow-[0_0_0_4px_var(--color-background)] md:h-[104px] md:w-[104px] md:rounded-[28px] md:shadow-[0_0_0_6px_var(--color-background)]">
            <MMIcon gold size={76} className="h-10 w-10 md:h-[76px] md:w-[76px]" />
          </span>
          <div className="min-w-0 flex-1 pb-1 md:pb-2">
            <h1 className="truncate font-display text-[19px] font-bold leading-tight tracking-tight text-foreground md:text-[34px]">
              Comunidade MM Club
            </h1>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground md:text-sm">
              Grupo privado
              {onlineMembers.length > 0 && (
                <>
                  <span>·</span>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  <span className="text-emerald-500">{onlineMembers.length} online</span>
                </>
              )}
            </p>
          </div>
          {user && !sanction && (
            <button
              type="button"
              onClick={() => {
                setTab("feed");
                requestAnimationFrame(() => {
                  const el = document.querySelector<HTMLElement>("[data-community-composer-open]");
                  el?.click();
                  el?.scrollIntoView({ behavior: "smooth", block: "center" });
                });
              }}
              className="mb-1 inline-flex shrink-0 items-center gap-2 rounded-full bg-primary px-3.5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 md:mb-3 md:px-5"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Publicar</span>
            </button>
          )}
        </div>
        <nav
          className={cn(
            "sticky top-16 z-20 mt-3 flex gap-2 overflow-x-auto bg-background/90 px-3 py-2 backdrop-blur-xl [scrollbar-width:none] md:static md:mt-4 md:gap-7 md:border-b md:border-border md:bg-transparent md:px-8 md:py-0 md:backdrop-blur-none",
            headerHidden && "max-md:pointer-events-none max-md:opacity-0",
          )}
        >
          <GroupTab active={tab === "feed" && activeCategory === null} onClick={() => { setTab("feed"); setActiveCategory(null); }} label="Feed" />
          {catQ.data?.map((c) => (
            <GroupTab
              key={c.id}
              active={tab === "feed" && activeCategory === c.id}
              onClick={() => { setTab("feed"); setActiveCategory(c.id); }}
              label={c.name}
            />
          ))}
          {COMMUNITY_CHAT_ENABLED && (
            <GroupTab active={tab === "chat"} onClick={() => setTab("chat")} label="Chat" />
          )}
        </nav>
      </header>



      <div className="grid items-start gap-8 md:px-8 xl:grid-cols-[minmax(0,1fr)_330px] 2xl:gap-10">

        {/* CENTER — feed ou chat */}
        <section className="mx-auto w-full min-w-0 max-w-[860px] space-y-4">
          {tab === "feed" ? (
            <>
              {/* Destaque contextual: live a decorrer ou próximo evento */}
              {user != null && (
                <div className="xl:hidden">
                  <CommunitySpotlight enabled={user != null} />
                </div>
              )}




              {/* Composer or sign-in gate */}
              {user === undefined ? (
                <div className="h-14 rounded-[24px] bg-surface-1 ring-1 ring-border" />
              ) : user === null ? (
                <SignInGate />
              ) : sanction ? (
                <SanctionBanner sanction={sanction} />
              ) : (
                <Composer
                  user={user}
                  categories={catQ.data ?? []}
                  defaultCategoryId={activeCategory}
                />
              )}


              {/* Feed */}
              <div className="space-y-3 sm:space-y-4">
                {postsQ.isLoading &&
                  Array.from({ length: 3 }).map((_, i) => (
                    <div
                      key={i}
                      className="rounded-[24px] bg-surface-1 ring-1 ring-border p-5"
                    >
                      <div className="flex items-center gap-3">
                        <Skeleton className="h-10 w-10 rounded-full" />
                        <div className="space-y-2">
                          <Skeleton className="h-3 w-32" />
                          <Skeleton className="h-3 w-20" />
                        </div>
                      </div>
                      <div className="mt-4 space-y-2">
                        <Skeleton className="h-4 w-full" />
                        <Skeleton className="h-4 w-11/12" />
                        <Skeleton className="h-4 w-3/4" />
                      </div>
                      <Skeleton className="mt-4 h-48 w-full rounded-xl" />
                    </div>
                  ))}
                {postsQ.isError && (
                  <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
                    Não foi possível carregar o feed.
                  </div>
                )}
                {!postsQ.isLoading && posts.length === 0 && (
                  <div className="rounded-[24px] border border-dashed border-border bg-surface-1/60 p-10 text-center">
                    <p className="text-sm text-muted-foreground">
                      Ainda não há publicações
                      {activeCategoryName ? ` em ${activeCategoryName}` : ""}.
                    </p>
                    {user && (
                      <>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Ainda não há publicações — cria a primeira.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            const el = document.querySelector<HTMLTextAreaElement>(
                              "[data-community-composer-textarea]",
                            );
                            el?.scrollIntoView({ behavior: "smooth", block: "center" });
                            el?.focus();
                          }}
                          className="mt-3 inline-flex items-center justify-center rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition hover:opacity-90"
                        >
                          Criar a primeira publicação
                        </button>
                      </>
                    )}
                  </div>
                )}
                {posts.map((p) => (
                  <PostCard key={p.id} post={p} currentUserId={user?.id ?? null} />
                ))}
                <div ref={loadMoreRef} className="h-1 w-full" aria-hidden />
                {!postsQ.isLoading && postsQ.hasNextPage && !postsQ.isFetchingNextPage && (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      onClick={() => void postsQ.fetchNextPage()}
                      className="rounded-full border border-border bg-surface-1 px-4 py-2 text-xs font-medium text-foreground transition hover:bg-surface-2"
                    >
                      Carregar mais
                    </button>
                  </div>
                )}
                {postsQ.isFetchingNextPage && (
                  <div className="rounded-[24px] bg-surface-1 ring-1 ring-border p-5">
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-10 w-10 rounded-full" />
                      <div className="space-y-2">
                        <Skeleton className="h-3 w-32" />
                        <Skeleton className="h-3 w-20" />
                      </div>
                    </div>
                    <div className="mt-4 space-y-2">
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-3/4" />
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : user === undefined ? (
            <div className="h-96 rounded-[24px] bg-surface-1 ring-1 ring-border" />
          ) : user === null ? (
            <SignInGate />
          ) : (
            <ChatRoom user={user} />
          )}

        </section>

        {/* RIGHT SIDEBAR — ranking + últimas atualizações + atalhos */}
        <aside className="hidden space-y-4 xl:sticky xl:top-24 xl:block xl:max-h-[calc(100vh-7rem)] xl:overflow-y-auto xl:pr-1 [scrollbar-width:thin]">
          <div className="rounded-[24px] bg-surface-1 p-5 ring-1 ring-border">
            <h3 className="font-display text-lg tracking-tight text-foreground">Sobre o grupo</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              O espaço dos alunos do MM Club para partilhar vitórias, tirar dúvidas e crescer juntos.
            </p>
            <div className="my-4 h-px bg-border" />
            <p className="text-sm font-semibold text-foreground">Regras</p>
            <ol className="mt-2 space-y-2 text-sm text-foreground">
              {["Respeito acima de tudo", "Partilha resultados reais", "Sem spam nem vendas diretas"].map((r, i) => (
                <li key={r} className="flex gap-3">
                  <span className="font-display font-bold text-primary">{i + 1}</span>
                  {r}
                </li>
              ))}
            </ol>
            <Link to="/codigo" className="mt-4 inline-flex text-sm font-semibold text-primary hover:underline">
              Ler o Código do Clube
            </Link>
          </div>
          {user != null && <CommunitySpotlight enabled={user != null} />}
          <CommunityLeaderboard />
        </aside>
      </div>
    </div>
  );
}

/* ---------------- Separador do grupo ---------------- */
function GroupTab({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-semibold transition md:rounded-none md:px-1 md:py-3.5 md:text-[14.5px]",
        active
          ? "bg-primary text-primary-foreground md:bg-transparent md:text-primary md:shadow-[inset_0_-3px_0_var(--color-primary)]"
          : "bg-surface-1 text-muted-foreground hover:text-foreground md:bg-transparent",
      )}
    >
      {label}
    </button>
  );
}

/* ---------------- Histórias (mobile) ---------------- */
function MemberStories({
  members,
  onOpen,
}: {
  members: Array<{ id: string; display_name: string | null; avatar_url: string | null }>;
  onOpen: (id: string) => void;
}) {
  if (members.length === 0) return null;
  return (
    <div className="-mx-3 flex gap-3.5 overflow-x-auto px-3 pb-1 pt-1 [scrollbar-width:none] sm:mx-0 sm:gap-4 sm:px-0">
      {members.slice(0, 24).map((m) => {
        const name = m.display_name ?? "Membro";
        return (
          <button
            type="button"
            key={m.id}
            onClick={() => onOpen(m.id)}
            className="flex w-[66px] shrink-0 flex-col items-center gap-1.5"
          >
            <span className="rounded-full bg-[conic-gradient(from_200deg,var(--color-primary),oklch(0.65_0.16_50),var(--color-primary))] p-[2px]">
              <span className="block rounded-full bg-background p-[2px]">
                <Avatar name={name} url={m.avatar_url} size={56} />
              </span>
            </span>
            <span className="w-full truncate text-center text-[11px] text-muted-foreground">{name.split(" ")[0]}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- Sidebar primitives ---------------- */
function SidebarCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-[24px] bg-surface-1 ring-1 ring-border p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="type-eyebrow">{title}</h3>
        {subtitle && (
          <span className="text-[10px] text-muted-foreground">{subtitle}</span>
        )}
      </div>
      {children}
    </div>
  );
}

function CategoryNavItem({
  active,
  onClick,
  label,
  color,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  color: string | null;
  count?: number;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition",
        active
          ? "bg-primary/12 text-foreground"
          : "text-muted-foreground hover:bg-surface-2 hover:text-foreground",
      )}
    >
      <span
        className={cn(
          "h-2 w-2 shrink-0 rounded-full",
          active && !color && "bg-primary",
        )}
        style={color ? { background: color } : undefined}
      />
      <span className="flex-1 truncate">{label}</span>
      {typeof count === "number" && count > 0 && (
        <span className="text-[10px] text-muted-foreground">{count}</span>
      )}
    </button>
  );
}

function LatestUpdatesCard({ posts }: { posts: Post[] }) {
  const latest = posts.slice(0, 5);
  const adminIds = useAdminIds();
  const ranks = useCommunityRanks();
  return (
    <SidebarCard title="Últimas atualizações">
      {latest.length === 0 ? (
        <p className="text-xs text-muted-foreground">Sem atividade recente.</p>
      ) : (
        <ul className="space-y-3">
          {latest.map((p) => (
            <li key={p.id} className="flex gap-2.5">
              <Avatar
                name={p.author?.display_name ?? "?"}
                url={p.author?.avatar_url ?? null}
                size={28}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-foreground flex items-center gap-1">
                  <MemberNameButton userId={p.author_id}>{p.author?.display_name ?? "Membro"}</MemberNameButton>
                  {adminIds.has(p.author_id) && <VerifiedBadge size={12} />}
                  <RankBadge rank={ranks.get(p.author_id)} userId={p.author_id} name={p.author?.display_name ?? null} maxRank={3} compact />
                </p>
                <p className="line-clamp-2 text-[11px] text-muted-foreground">
                  {p.content}
                </p>
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                  {timeAgo(p.created_at)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </SidebarCard>
  );
}

function QuickLinksCard() {
  const links = [
    { to: "/lives" as const, label: "Próximas lives" },
    ...(EVENTS_ENABLED ? [{ to: "/eventos" as const, label: "Eventos MM" }] : []),
    { to: "/academia" as const, label: "Academia" },
    { to: "/ferramentas" as const, label: "Ferramentas" },
  ];
  return (
    <SidebarCard title="Atalhos">
      <ul className="space-y-0.5">
        {links.map((l) => (
          <li key={l.to}>
            <Link
              to={l.to}
              className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground transition hover:bg-surface-2 hover:text-foreground"
            >
              <span>{l.label}</span>
              <span>→</span>
            </Link>
          </li>
        ))}
      </ul>
    </SidebarCard>
  );
}



function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition",
        active
          ? "bg-primary text-primary-foreground shadow-sm"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {icon}
      {label}
    </button>
  );
}

/* ---------------- Category pill ---------------- */
function CategoryPill({
  active,
  onClick,
  label,
  color,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  color?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs transition",
        active
          ? "border-primary/40 bg-primary/15 text-foreground"
          : "border-border bg-surface-1 text-muted-foreground hover:text-foreground",
      )}
    >
      {color && <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />}
      {label}
    </button>
  );
}

/* ---------------- Sign-in gate ---------------- */
function SignInGate() {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[24px] bg-surface-1 ring-1 ring-border p-6 text-center">
      <p className="text-sm text-foreground">
        Entre para publicar, comentar e curtir.
      </p>
      <Link
        to="/auth"
        search={{ redirect: "/comunidade" }}
        className="rounded-full bg-primary px-5 py-2 text-xs font-medium text-primary-foreground transition hover:bg-gold-soft"
      >
        Entrar ou criar conta
      </Link>
    </div>
  );
}

/* ---------------- Composer ---------------- */
function Composer({
  user,
  categories,
  defaultCategoryId,
}: {
  user: User;
  categories: Category[];
  defaultCategoryId: string | null;
}) {
  const qc = useQueryClient();
  const [content, setContent] = useState("");
  const [linkDismissed, setLinkDismissed] = useState<string | null>(null);
  const detectedLink = useMemo(() => extractFirstUrl(content), [content]);
  const composerLink = detectedLink && detectedLink !== linkDismissed ? detectedLink : null;
  const [imageUrl, setImageUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [categoryId, setCategoryId] = useState<string>(
    defaultCategoryId ?? categories.find((c) => c.slug === "geral")?.id ?? "",
  );
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [expanded, setExpanded] = useState(false);


  useEffect(() => {
    if (defaultCategoryId) setCategoryId(defaultCategoryId);
  }, [defaultCategoryId]);

  useEffect(() => {
    if (!categoryId && categories.length) {
      setCategoryId(categories.find((c) => c.slug === "geral")?.id ?? categories[0].id);
    }
  }, [categories, categoryId]);

  const meQ = useQuery({
    queryKey: ["community", "me-profile", user.id],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("display_name, avatar_url")
        .eq("id", user.id)
        .maybeSingle();
      return data ?? null;
    },
  });

  const displayName =
    meQ.data?.display_name ??
    (user.user_metadata?.display_name as string | undefined) ??
    user.email?.split("@")[0] ??
    "Membro";
  const myAvatar =
    meQ.data?.avatar_url ?? ((user.user_metadata?.avatar_url as string | undefined) ?? null);


  const handleFile = async (file: File) => {
    const maxMb = file.type === "application/pdf" ? 25 : 10;
    if (file.size > maxMb * 1024 * 1024) {
      toast.error(`Ficheiro demasiado grande (máx. ${maxMb} MB).`);
      return;
    }
    setUploading(true);
    try {
      assertUploadAllowed(file, file.type === "application/pdf" ? "document" : "media");
      const ext = file.name.split(".").pop() || "bin";
      const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("community-media")
        .upload(path, file, { contentType: file.type || undefined, upsert: false });
      if (upErr) throw upErr;
      const { data, error } = await supabase.storage
        .from("community-media")
        .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
      if (error || !data) throw error ?? new Error("Falha ao gerar URL");
      setImageUrl(data.signedUrl);
      toast.success("Ficheiro carregado.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro no upload");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const create = useMutation({
    mutationFn: async () => {
      const { data: row, error } = await supabase
        .from("community_posts")
        .insert({
          author_id: user.id,
          category_id: categoryId || null,
          content: content.trim(),
          image_url: imageUrl.trim() || null,
        })
        .select("id")
        .single();
      if (error) throw error;
      // O agente valida primeiro; só depois é que o email é enviado (server-side).
      if (row?.id) {
        runModeration({ kind: "community_post", id: row.id }, () =>
          qc.invalidateQueries({ queryKey: ["community", "posts"] }),
        );
        // MM Suporte responde mais tarde (sweep a cada 3 min), nunca no instante
        // da publicação — evita a sensação de resposta automática imediata.
      }
    },
    onSuccess: () => {
      setContent("");
      setLinkDismissed(null);
      setImageUrl("");
      if (taRef.current) taRef.current.style.height = "auto";
      setExpanded(false);
      qc.invalidateQueries({ queryKey: ["community", "posts"] });
      toast.success("Publicado.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao publicar"),
  });

  if (!expanded) {
    return (
      <div className="rounded-[22px] bg-surface-1 p-3 ring-1 ring-border sm:rounded-[24px] sm:px-4">
        <div className="flex items-center gap-3">
          <Avatar name={displayName} url={myAvatar} size={42} />
          <button
            type="button"
            data-community-composer-open
            onClick={() => {
              setExpanded(true);
              requestAnimationFrame(() => taRef.current?.focus());
            }}
            className="min-w-0 flex-1 truncate rounded-full bg-surface-2 px-4 py-3 text-left text-[14.5px] text-muted-foreground transition hover:bg-surface-3 hover:text-foreground"
          >
            Escreve algo para o grupo…
          </button>
          <button
            type="button"
            aria-label="Adicionar foto ou vídeo"
            onClick={() => {
              setExpanded(true);
              requestAnimationFrame(() => fileRef.current?.click());
            }}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-primary transition hover:bg-surface-2"
          >
            <ImagePlus className="h-5 w-5" />
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*,video/*,application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
        />
      </div>
    );
  }

  return (
    <div className="rounded-[24px] bg-surface-1 p-4 ring-1 ring-primary/40">
      <div className="flex gap-3">
        <Avatar name={displayName} url={myAvatar} size={40} />

        <div className="flex-1">
          <textarea
            ref={taRef}
            data-community-composer-textarea
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = e.target.scrollHeight + "px";
            }}
            placeholder="Partilhe uma vitória, dúvida ou resultado com o clube…"
            rows={2}
            className="w-full resize-none bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          {imageUrl && (
            <div className="relative mt-2 flex justify-center overflow-hidden rounded-xl border border-border bg-surface-2">
              {isPdfUrl(imageUrl) ? (
                <div className="flex w-full items-center gap-3 px-4 py-3">
                  <FileText className="h-5 w-5 shrink-0 text-primary" />
                  <span className="truncate text-sm text-foreground">Documento PDF anexado</span>
                </div>
              ) : (
                isVideoUrl(imageUrl) ? (
                  <video src={imageUrl} controls playsInline preload="metadata" className="max-h-72 w-auto max-w-full sm:max-w-[520px]" />
                ) : (
                  <img loading="lazy" decoding="async" src={imageUrl} alt="Pré-visualização" className="max-h-72 w-auto max-w-full object-contain sm:max-w-[520px]" />
                )
              )}
              <button
                onClick={() => setImageUrl("")}
                className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-background/80 text-foreground backdrop-blur transition hover:bg-background"
                aria-label="Remover imagem"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {composerLink && !imageUrl && (
            <LinkPreview url={composerLink} onRemove={() => setLinkDismissed(composerLink)} />
          )}
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*,video/*,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
        }}
      />

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <div className="flex items-center gap-2">
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="rounded-full border border-border bg-surface-2 px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary/50"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground transition hover:text-foreground disabled:opacity-50"
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Paperclip className="h-3.5 w-3.5" />
            )}
            {uploading ? "A carregar…" : "Anexar"}
          </button>
        </div>
        <button
          onClick={() => create.mutate()}
          disabled={!content.trim() || create.isPending || uploading}
          className="flex items-center gap-2 rounded-full bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground transition hover:bg-gold-soft disabled:opacity-40"
        >
          {create.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          Publicar
        </button>
      </div>
    </div>
  );
}

/** Deteta anexos PDF (o URL assinado traz query string depois da extensão). */
function isVideoUrl(url: string) {
  return /\.(mp4|mov|webm|m4v)(\?|$)/i.test(url);
}

function isPdfUrl(url: string) {
  return /\.pdf(\?|$)/i.test(url);
}

function PdfAttachment({ url }: { url: string }) {
  return (
    <div className="mt-3 flex max-w-sm items-center gap-2.5 rounded-lg border border-border bg-surface-2 px-3 py-2.5">
      <FileText className="h-5 w-5 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
        Documento PDF
      </span>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        aria-label="Abrir PDF"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-background hover:text-foreground"
      >
        <ExternalLink className="h-3.5 w-3.5" />
      </a>
      <a
        href={url}
        download
        aria-label="Descarregar PDF"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition hover:bg-gold-soft"
      >
        <Download className="h-3.5 w-3.5" />
      </a>
    </div>
  );
}

/* ---------------- Reaction bar ---------------- */
/** Gosto simples (coração), como num grupo do Facebook. Usa a reação ❤️. */
function HeartButton({
  target,
  targetId,
  reactions,
  currentUserId,
}: {
  target: "post" | "comment";
  targetId: string;
  reactions: Reaction[];
  currentUserId: string | null;
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const mine = reactions.some((r) => r.emoji === "❤️" && r.user_id === currentUserId);
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const liked = optimistic ?? mine;
  const total = reactions.length + (optimistic === null ? 0 : optimistic === mine ? 0 : optimistic ? 1 : -1);

  const toggle = async () => {
    if (!currentUserId) {
      toast.error("Entre para gostar.");
      return;
    }
    if (busy) return;
    setBusy(true);
    setOptimistic(!liked);
    try {
      if (liked) {
        const q: any = supabase.from("community_reactions").delete().eq("user_id", currentUserId).eq("emoji", "❤️");
        const { error } = await (target === "post" ? q.eq("post_id", targetId) : q.eq("comment_id", targetId));
        if (error) throw error;
      } else {
        const row: any = { user_id: currentUserId, emoji: "❤️" };
        if (target === "post") row.post_id = targetId;
        else row.comment_id = targetId;
        const { error } = await (supabase.from("community_reactions") as any).insert(row);
        if (error) throw error;
      }
      await qc.invalidateQueries({ queryKey: ["community", "posts"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro");
    } finally {
      setOptimistic(null);
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={liked}
      className={cn(
        "flex items-center gap-2 text-sm font-semibold transition",
        liked ? "text-primary" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <Heart className={cn("h-[19px] w-[19px]", liked && "fill-current")} />
      <span className="tabular-nums">{Math.max(0, total)}</span>
    </button>
  );
}

function ReactionBar({
  target,
  targetId,
  reactions,
  currentUserId,
}: {
  target: "post" | "comment";
  targetId: string;
  reactions: Reaction[];
  currentUserId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const qc = useQueryClient();

  // Group by emoji
  const grouped = new Map<string, { count: number; mine: boolean }>();
  for (const r of reactions) {
    const g = grouped.get(r.emoji) ?? { count: 0, mine: false };
    g.count += 1;
    if (r.user_id === currentUserId) g.mine = true;
    grouped.set(r.emoji, g);
  }

  const toggle = async (emoji: string) => {
    if (!currentUserId) {
      toast.error("Entre para reagir.");
      return;
    }
    setBusy(emoji);
    const existing = reactions.find(
      (r) => r.emoji === emoji && r.user_id === currentUserId,
    );
    try {
      if (existing) {
        const q: any = supabase
          .from("community_reactions")
          .delete()
          .eq("user_id", currentUserId)
          .eq("emoji", emoji);
        const { error } = await (target === "post"
          ? q.eq("post_id", targetId)
          : q.eq("comment_id", targetId));
        if (error) throw error;
      } else {
        const row: any = { user_id: currentUserId, emoji };
        if (target === "post") row.post_id = targetId;
        else row.comment_id = targetId;
        const { error } = await (supabase.from("community_reactions") as any).insert(row);
        if (error) throw error;
      }
      qc.invalidateQueries({ queryKey: ["community", "posts"] });
      qc.invalidateQueries({ queryKey: ["community", "comments"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro");
    } finally {
      setBusy(null);
      setOpen(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {[...grouped.entries()].map(([emoji, g]) => (
        <button
          key={emoji}
          onClick={() => toggle(emoji)}
          disabled={busy === emoji}
          className={cn(
            "flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition",
            g.mine
              ? "border-primary/40 bg-primary/10 text-foreground"
              : "border-border bg-surface-2 text-muted-foreground hover:text-foreground",
          )}
        >
          <span>{emoji}</span>
          <span className="tabular-nums">{g.count}</span>
        </button>
      ))}
      <div className="relative">
        <button
          onClick={() => setOpen((o) => !o)}
          className="flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface-2 text-muted-foreground transition hover:text-foreground"
          aria-label="Adicionar reação"
        >
          <SmilePlus className="h-3.5 w-3.5" />
        </button>
        {open && (
          <>
            <div
              className="fixed inset-0 z-10"
              onClick={() => setOpen(false)}
            />
            <div className="absolute bottom-full left-0 z-20 mb-1 flex gap-1 rounded-full border border-border bg-surface-1 p-1.5 shadow-lg">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  onClick={() => toggle(e)}
                  disabled={busy === e}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-base transition hover:scale-125 hover:bg-surface-2"
                >
                  {e}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------------- Avatar ---------------- */
function useAvatarSrc(url: string | null) {
  const data = useQuery({
    queryKey: ["avatar-signed", url],
    enabled: !!url,
    staleTime: 55 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    // URL já em cache → a foto aparece sem espera.
    initialData: () => cachedAvatarUrl(url) ?? undefined,
    queryFn: () => resolveAvatarUrl(url),
  }).data;
  return data ?? cachedAvatarUrl(url);
}


function Avatar({
  name,
  url,
  size = 40,
}: {
  name: string;
  url: string | null;
  size?: number;
}) {
  const src = useAvatarSrc(url);
  if (src) {
    return (
      <img
        loading="lazy"
        decoding="async"
        src={src}
        alt={name}
        style={{ width: size, height: size }}
        className="rounded-full object-cover shrink-0"
      />
    );
  }
  return (
    <div
      style={{ width: size, height: size }}
      className="flex shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
    >
      {initials(name || "?")}
    </div>
  );
}

/* ---------------- Post card ---------------- */
/** Imagem do post; se o ficheiro já não existir, mostra um aviso discreto. */
function PostImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="w-full bg-surface-2 px-4 py-6 text-center text-sm text-muted-foreground">
        Esta imagem já não está disponível.
      </div>
    );
  }
  return (
    <img
      loading="lazy"
      decoding="async"
      src={src}
      alt=""
      onError={() => setFailed(true)}
      className="max-h-[520px] w-full object-cover"
    />
  );
}

/** Renderiza texto com URLs clicáveis. */
function PostText({ text }: { text: string }) {
  return <RichTextInline text={text} />;
}

function PostCard({ post, currentUserId }: { post: Post; currentUserId: string | null }) {
  const qc = useQueryClient();
  const [showComments, setShowComments] = useState(false);
  const [liked, setLiked] = useState(post.liked_by_me);
  const [likeCount, setLikeCount] = useState(post.like_count);
  const [commentCount, setCommentCount] = useState(post.comment_count);
  const [viewCount, setViewCount] = useState(post.views_count);
  const [showViewers, setShowViewers] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);

  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState(post.content);
  const postLinkUrl = useMemo(() => extractFirstUrl(post.content), [post.content]);
  const isOwner = currentUserId === post.author_id;
  const { confirm: askConfirm, dialog: confirmDialog } = useConfirm();
  const adminIds = useAdminIds();
  const ranks = useCommunityRanks();
  const authorIsAdmin = adminIds.has(post.author_id);
  const viewerIsAdmin = currentUserId ? adminIds.has(currentUserId) : false;
  const isPinned = Boolean(post.pinned_at);

  const pin = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase.from("community_posts") as any)
        .update(
          isPinned
            ? { pinned_at: null, pinned_by: null }
            : { pinned_at: new Date().toISOString(), pinned_by: currentUserId },
        )
        .eq("id", post.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["community", "posts"] });
      toast.success(isPinned ? "Publicação desafixada." : "Publicação afixada no topo.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  useEffect(() => {
    setLiked(post.liked_by_me);
    setLikeCount(post.like_count);
    setCommentCount(post.comment_count);
    setViewCount(post.views_count);
    setEditContent(post.content);
  }, [post.liked_by_me, post.like_count, post.comment_count, post.views_count, post.content]);

  // Regista a visualização (única por membro) quando a publicação fica visível.
  useEffect(() => {
    if (!currentUserId) return;
    const el = cardRef.current;
    const storageKey = `mm-post-view-${post.id}-${currentUserId}`;
    if (sessionStorage.getItem(storageKey)) return;

    let done = false;
    const record = () => {
      if (done) return;
      done = true;
      sessionStorage.setItem(storageKey, "1");
      void (supabase as any)
        .rpc("community_post_record_view", { _post_id: post.id })
        .then(({ data, error }: { data: number | null; error: unknown }) => {
          if (error) {
            sessionStorage.removeItem(storageKey);
            return;
          }
          if (typeof data === "number") setViewCount(data);
        });
    };

    if (!el || typeof IntersectionObserver === "undefined") {
      record();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer.disconnect();
          record();
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(el);
    // Fallback: se o observer não disparar (layout/animações), regista após 3s visível.
    const fallback = window.setTimeout(() => {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) {
        observer.disconnect();
        record();
      }
    }, 3000);
    return () => {
      observer.disconnect();
      window.clearTimeout(fallback);
    };
  }, [post.id, currentUserId]);


  const toggleLike = async () => {
    if (!currentUserId) {
      toast.error("Entre para curtir.");
      return;
    }
    const next = !liked;
    setLiked(next);
    setLikeCount((c) => c + (next ? 1 : -1));
    const { error } = next
      ? await supabase
          .from("community_likes")
          .insert({ post_id: post.id, user_id: currentUserId })
      : await supabase
          .from("community_likes")
          .delete()
          .eq("post_id", post.id)
          .eq("user_id", currentUserId);
    if (error) {
      setLiked(!next);
      setLikeCount((c) => c + (next ? -1 : 1));
      toast.error(error.message);
    }
  };

  const del = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("community_posts").delete().eq("id", post.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["community", "posts"] });
      toast.success("Post removido.");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const update = useMutation({
    mutationFn: async () => {
      const trimmed = editContent.trim();
      if (!trimmed) throw new Error("Conteúdo vazio");
      const { error } = await (supabase.from("community_posts") as any)
        .update({ content: trimmed, edited_at: new Date().toISOString() })
        .eq("id", post.id);
      if (error) throw error;
    },
    onSuccess: () => {
      setEditing(false);
      qc.invalidateQueries({ queryKey: ["community", "posts"] });
      toast.success("Post atualizado.");
      // Reavaliar pelo agente de moderação: editar não pode servir de atalho.
      runModeration({ kind: "community_post", id: post.id }, () =>
        qc.invalidateQueries({ queryKey: ["community", "posts"] }),
      );
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const authorName = post.author?.display_name ?? "Membro";

  return (
    <article
      ref={cardRef}
      className={cn(
        "relative rounded-[22px] bg-surface-1 px-4 py-4 ring-1 ring-border sm:rounded-[24px] sm:px-6 sm:py-5",
        
      )}

    >
      {isPinned && (
        <div className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
          <Pin className="h-3.5 w-3.5" />
          Afixado
        </div>
      )}
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Avatar name={authorName} url={post.author?.avatar_url ?? null} />
          <div>
            <p className="flex items-center gap-1.5 text-[15px] font-bold text-foreground">
              <MemberNameButton userId={post.author_id}>{authorName}</MemberNameButton>
              {authorIsAdmin && <VerifiedBadge size={14} />}
            </p>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
              <span>{timeAgo(post.created_at)}</span>
              {post.edited_at && <span className="italic">· editado</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
        {post.category && (
          <span className="mr-1 rounded-full bg-primary/[0.14] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.08em] text-primary">
            {post.category.name}
          </span>
        )}
        {viewerIsAdmin && !editing && (
          <button
            onClick={() => pin.mutate()}
            disabled={pin.isPending}
            title={isPinned ? "Desafixar publicação" : "Afixar publicação"}
            aria-label={isPinned ? "Desafixar publicação" : "Afixar publicação"}
            className={cn(
              "rounded-full p-2 transition hover:bg-surface-2",
              isPinned ? "text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {isPinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
          </button>
        )}
        {(isOwner || viewerIsAdmin) && !editing && (
          <div className="flex items-center gap-1">
            {isOwner && (
            <button
              onClick={() => setEditing(true)}
              className="rounded-full p-2 text-muted-foreground transition hover:bg-surface-2 hover:text-foreground"
              aria-label="Editar"
            >
              <Pencil className="h-4 w-4" />
            </button>
            )}
            <button
              onClick={async () => {
                const ok = await askConfirm({
                  title: "Eliminar esta publicação?",
                  description: "A publicação e os respetivos comentários desaparecem da comunidade. Esta ação não pode ser desfeita.",
                  confirmLabel: "Eliminar",
                  surface: "comunidade",
                  action: "delete_post",
                });
                if (ok) del.mutate();
              }}
              className="rounded-full p-2 text-muted-foreground transition hover:bg-surface-2 hover:text-destructive"
              aria-label="Eliminar publicação"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            {confirmDialog}
          </div>
        )}
        </div>
      </header>

      {editing ? (
        <div className="mt-3 space-y-2">
          <textarea
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            rows={3}
            className="w-full resize-y rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary/50"
          />
          <div className="flex justify-end gap-2">
            <button
              onClick={() => {
                setEditing(false);
                setEditContent(post.content);
              }}
              className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:text-foreground"
            >
              Cancelar
            </button>
            <button
              onClick={() => update.mutate()}
              disabled={update.isPending || !editContent.trim()}
              className="flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground hover:bg-gold-soft disabled:opacity-40"
            >
              {update.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
              Guardar
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed text-foreground">
            <PostText text={post.content} />
          </div>
          {postLinkUrl && <LinkPreview url={postLinkUrl} />}
        </>
      )}

      {post.image_url && !editing && (
        isPdfUrl(post.image_url) ? (
          <PdfAttachment url={post.image_url} />
        ) : (
          <div className="mt-3.5 flex justify-center overflow-hidden rounded-2xl bg-black">
            {isVideoUrl(post.image_url) ? (
              <video
                src={post.image_url}
                controls
                playsInline
                preload="metadata"
                className="max-h-[680px] w-full"
              />
            ) : (
              <PostImage key={post.image_url} src={post.image_url} />
            )}
          </div>
        )
      )}

      <div className="mt-3.5 flex items-center gap-5">
        <HeartButton
          target="post"
          targetId={post.id}
          reactions={post.reactions}
          currentUserId={currentUserId}
        />
        <button
          onClick={() => setShowComments((s) => !s)}
          className="flex items-center gap-2 text-sm font-semibold text-muted-foreground transition hover:text-foreground"
        >
          <MessageCircle className="h-[19px] w-[19px]" />
          <span className="tabular-nums">{commentCount}</span>
        </button>
        <button
          type="button"
          onClick={() => setShowViewers(true)}
          className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground transition hover:text-foreground"
          title="Ver quem visualizou"
        >
          <Eye className="h-4 w-4" />
          <span className="tabular-nums">{viewCount.toLocaleString("pt-PT")}</span>
        </button>
      </div>

      {showViewers && (
        <PostViewersDialog postId={post.id} onClose={() => setShowViewers(false)} />
      )}


      {showComments && (
        <CommentsSection
          postId={post.id}
          currentUserId={currentUserId}
          onCountChange={setCommentCount}
        />
      )}
    </article>
  );
}

/* ---------------- Comments ---------------- */
function CommentsSection({
  postId,
  currentUserId,
  onCountChange,
}: {
  postId: string;
  currentUserId: string | null;
  onCountChange: (n: number) => void;
}) {
  const qc = useQueryClient();
  const [text, setText] = useState("");

  const q = useQuery({
    queryKey: ["community", "comments", postId],
    queryFn: async (): Promise<Comment[]> => {
      const { data, error } = await supabase
        .from("community_comments")
        .select(
          "id, post_id, author_id, content, created_at, edited_at, author:profiles!community_comments_author_id_fkey (id, display_name, avatar_url, bio), reactions:community_reactions (emoji, user_id)",
        )
        .eq("post_id", postId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      const mapped = (data ?? []).map((c: any) => ({
        ...c,
        edited_at: c.edited_at ?? null,
        author: Array.isArray(c.author) ? c.author[0] : c.author,
        reactions: (c.reactions ?? []) as Reaction[],
      })) as Comment[];
      return mapped;
    },
  });

  useEffect(() => {
    if (q.data) onCountChange(q.data.length);
  }, [q.data, onCountChange]);

  const add = useMutation({
    mutationFn: async () => {
      if (!currentUserId) throw new Error("Entre para comentar.");
      const { data: created, error } = await supabase
        .from("community_comments")
        .insert({
          post_id: postId,
          author_id: currentUserId,
          content: text.trim(),
        })
        .select("id")
        .single();
      if (error) throw error;
      if (created?.id) {
        runModeration({ kind: "community_comment", id: created.id }, () =>
          qc.invalidateQueries({ queryKey: ["community", "comments", postId] }),
        );
      }
    },
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["community", "comments", postId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  const removeComment = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("community_comments").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["community", "comments", postId] }),
  });

  return (
    <div className="mt-3 space-y-3 border-t border-border pt-3">
      {q.isLoading &&
        Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="flex gap-2">
            <Skeleton className="h-7 w-7 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-full" />
            </div>
          </div>
        ))}
      {q.data?.map((c) => (
        <CommentItem
          key={c.id}
          comment={c}
          postId={postId}
          currentUserId={currentUserId}
          onDelete={() => removeComment.mutate(c.id)}
        />
      ))}

      {currentUserId ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) add.mutate();
          }}
          className="flex items-center gap-2"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Escreva um comentário…"
            className="flex-1 rounded-full border border-border bg-background px-4 py-2 text-xs text-foreground outline-none focus:border-primary/50"
          />
          <button
            type="submit"
            disabled={!text.trim() || add.isPending}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground transition hover:bg-gold-soft disabled:opacity-40"
            aria-label="Enviar"
          >
            {add.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
          </button>
        </form>
      ) : (
        <p className="text-center text-xs text-muted-foreground">
          <Link to="/auth" search={{ redirect: "/comunidade" }} className="text-primary hover:underline">
            Entre
          </Link>{" "}
          para comentar.
        </p>
      )}
    </div>
  );
}

function CommentItem({
  comment,
  postId,
  currentUserId,
  onDelete,
}: {
  comment: Comment;
  postId: string;
  currentUserId: string | null;
  onDelete: () => void;
}) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState(comment.content);
  const isOwner = currentUserId === comment.author_id;
  const adminIds = useAdminIds();
  const canDelete = isOwner || (currentUserId ? adminIds.has(currentUserId) : false);
  const ranks = useCommunityRanks();
  const authorIsAdmin = adminIds.has(comment.author_id);

  useEffect(() => {
    setEditContent(comment.content);
  }, [comment.content]);

  const update = useMutation({
    mutationFn: async () => {
      const trimmed = editContent.trim();
      if (!trimmed) throw new Error("Vazio");
      const { error } = await (supabase.from("community_comments") as any)
        .update({ content: trimmed, edited_at: new Date().toISOString() })
        .eq("id", comment.id);
      if (error) throw error;
    },
    onSuccess: () => {
      setEditing(false);
      qc.invalidateQueries({ queryKey: ["community", "comments", postId] });
      runModeration({ kind: "community_comment", id: comment.id }, () =>
        qc.invalidateQueries({ queryKey: ["community", "comments", postId] }),
      );
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro"),
  });

  return (
    <div className="flex gap-2.5">
      <Avatar
        name={comment.author?.display_name ?? "?"}
        url={comment.author?.avatar_url ?? null}
        size={32}
      />
      <div className="flex-1 min-w-0">
        <div className="rounded-2xl bg-surface-2 px-3.5 py-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-foreground flex items-center gap-1">
              <MemberNameButton userId={comment.author_id}>{comment.author?.display_name ?? "Membro"}</MemberNameButton>
              {authorIsAdmin && <VerifiedBadge size={12} />}
              <RankBadge rank={ranks.get(comment.author_id)} userId={comment.author_id} name={comment.author?.display_name ?? null} maxRank={3} compact />
            </p>
            {canDelete && !editing && (
              <div className="flex items-center gap-1">
                {isOwner && (
                <button
                  onClick={() => setEditing(true)}
                  className="text-muted-foreground hover:text-foreground"
                  aria-label="Editar comentário"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                )}
                <button
                  onClick={onDelete}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label="Apagar comentário"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
          {editing ? (
            <div className="mt-1 space-y-2">
              <textarea
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                rows={2}
                className="w-full resize-y rounded-lg border border-border bg-background px-2 py-1 text-sm text-foreground outline-none focus:border-primary/50"
              />
              <div className="flex justify-end gap-2">
                <button
                  onClick={() => {
                    setEditing(false);
                    setEditContent(comment.content);
                  }}
                  className="text-[11px] text-muted-foreground hover:text-foreground"
                >
                  Cancelar
                </button>
                <button
                  onClick={() => update.mutate()}
                  disabled={update.isPending || !editContent.trim()}
                  className="flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground hover:bg-gold-soft disabled:opacity-40"
                >
                  {update.isPending ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : <Check className="h-2.5 w-2.5" />}
                  Guardar
                </button>
              </div>
            </div>
          ) : (
            <RichText
              text={comment.content}
              className="mt-0.5 whitespace-pre-wrap text-sm text-foreground"
            />
          )}
        </div>
        <div className="mt-1 flex items-center gap-2 pl-3">
          <p className="text-[10px] text-muted-foreground">
            {timeAgo(comment.created_at)}
            {comment.edited_at && <span className="italic"> · editado</span>}
          </p>
          <ReactionBar
            target="comment"
            targetId={comment.id}
            reactions={comment.reactions}
            currentUserId={currentUserId}
          />
        </div>
      </div>
    </div>
  );
}


/* ---------------- Chat room ---------------- */
type ChatMessage = {
  id: string;
  author_id: string;
  content: string;
  created_at: string;
  author: Profile | null;
};

function ChatRoom({ user }: { user: User }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [expanded, setExpanded] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const adminIds = useAdminIds();
  const ranks = useCommunityRanks();

  // Lock body scroll when expanded
  useEffect(() => {
    if (!expanded) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onEsc);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onEsc);
    };
  }, [expanded]);


  const q = useQuery({
    queryKey: ["community", "chat"],
    queryFn: async (): Promise<ChatMessage[]> => {
      const { data, error } = await supabase
        .from("community_chat_messages")
        .select(
          "id, author_id, content, created_at, author:profiles!community_chat_messages_author_id_fkey (id, display_name, avatar_url, bio)",
        )
        .order("created_at", { ascending: true })
        .limit(200);
      if (error) throw error;
      return (data ?? []).map((m: any) => ({
        ...m,
        author: Array.isArray(m.author) ? m.author[0] : m.author,
      }));
    },
  });

  // Realtime — nova mensagem entra imediatamente
  useEffect(() => {
    const channel = supabase
      .channel("community-chat")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "community_chat_messages" },
        () => qc.invalidateQueries({ queryKey: ["community", "chat"] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [qc]);

  // Auto-scroll para o fundo quando chegam mensagens
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [q.data?.length]);

  const send = useMutation({
    mutationFn: async () => {
      const trimmed = text.trim();
      if (!trimmed) return;
      if (trimmed.length > 1000) throw new Error("Mensagem demasiado longa (máx. 1000).");
      const { data: created, error } = await supabase
        .from("community_chat_messages")
        .insert({
          author_id: user.id,
          content: trimmed,
        })
        .select("id")
        .single();
      if (error) throw error;
      if (created?.id) runModeration({ kind: "community_chat", id: created.id });
    },
    onSuccess: () => setText(""),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erro ao enviar"),
  });

  const removeMsg = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("community_chat_messages").delete().eq("id", id);
      if (error) throw error;
    },
  });

  return (
    <>
      {expanded && (
        <div
          className="fixed inset-0 z-40 bg-background/80 backdrop-blur-sm"
          onClick={() => setExpanded(false)}
        />
      )}
      <div
        className={cn(
          "flex flex-col rounded-[24px] bg-surface-1 ring-1 ring-border",
          expanded
            ? "fixed inset-3 z-50 md:inset-8 shadow-2xl"
            : "h-[calc(100vh-20rem)] min-h-[420px]",
        )}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
            </span>
            <p className="text-sm font-medium text-foreground">Chat ao vivo</p>
            <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
              · {q.data?.length ?? 0} msg
            </span>
          </div>
          <button
            onClick={() => setExpanded((v) => !v)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition hover:bg-surface-2 hover:text-foreground"
            aria-label={expanded ? "Reduzir chat" : "Expandir chat"}
            title={expanded ? "Reduzir (Esc)" : "Expandir"}
          >
            {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>


      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
        {q.isLoading &&
          Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className={cn("flex gap-2.5", i % 2 === 1 && "flex-row-reverse")}
            >
              <Skeleton className="h-8 w-8 rounded-full" />
              <div className={cn("flex max-w-[75%] flex-col gap-1", i % 2 === 1 && "items-end")}>
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-8 w-40 rounded-2xl" />
              </div>
            </div>
          ))}
        {q.data?.length === 0 && (
          <div className="flex h-full items-center justify-center">
            <p className="text-center text-xs text-muted-foreground">
              Seja o primeiro a dizer olá 👋
            </p>
          </div>
        )}
        {q.data?.map((m) => {
          const mine = m.author_id === user.id;
          const name = m.author?.display_name ?? "Membro";
          return (
            <div key={m.id} className={cn("flex gap-2.5", mine && "flex-row-reverse")}>
              <Avatar name={name} url={m.author?.avatar_url ?? null} size={32} />
              <div className={cn("flex max-w-[75%] flex-col", mine && "items-end")}>
                <div className="flex items-baseline gap-1.5">
                  <p className="text-[11px] font-medium text-foreground flex items-center gap-1">
                    {mine ? <span>Você</span> : <MemberNameButton userId={m.author_id}>{name}</MemberNameButton>}
                    {adminIds.has(m.author_id) && <VerifiedBadge size={11} />}
                    <RankBadge rank={ranks.get(m.author_id)} userId={m.author_id} name={name} maxRank={3} compact />
                  </p>
                  <p className="text-[10px] text-muted-foreground">{timeAgo(m.created_at)}</p>
                </div>
                <div
                  className={cn(
                    "group mt-1 flex items-center gap-1 rounded-2xl px-3.5 py-2 text-sm",
                    mine
                      ? "bg-primary text-primary-foreground"
                      : "bg-surface-2 text-foreground",
                  )}
                >
                  <span className="whitespace-pre-wrap"><RichTextInline text={m.content} /></span>
                  {mine && (
                    <button
                      onClick={() => removeMsg.mutate(m.id)}
                      className="opacity-0 transition group-hover:opacity-100"
                      aria-label="Apagar mensagem"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send.mutate();
        }}
        className="flex items-center gap-2 border-t border-border p-3"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1000}
          placeholder="Escreva uma mensagem…"
          className="flex-1 rounded-full border border-border bg-background px-4 py-2 text-sm text-foreground outline-none focus:border-primary/50"
        />
        <button
          type="submit"
          disabled={!text.trim() || send.isPending}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground transition hover:bg-gold-soft disabled:opacity-40"
          aria-label="Enviar"
        >
          {send.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </button>
      </form>
      </div>
    </>
  );

}

/** Drawer (de baixo para cima) com a lista de membros que visualizaram a publicação. */
function PostViewersDialog({ postId, onClose }: { postId: string; onClose: () => void }) {
  const adminIds = useAdminIds();
  const { data, isLoading } = useQuery({
    queryKey: ["community", "post-viewers", postId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("community_post_viewers", {
        _post_id: postId,
        _limit: 200,
      });
      if (error) throw error;
      return (data ?? []) as {
        user_id: string;
        display_name: string | null;
        avatar_url: string | null;
        viewed_at: string;
      }[];
    },
  });

  // Esconde a tabbar e o widget de suporte enquanto o drawer está aberto.
  useEffect(() => {
    setOverlayOpen(true);
    return () => setOverlayOpen(false);
  }, []);

  return (
    <Drawer open onOpenChange={(o) => !o && onClose()}>
      <DrawerContent className="z-[60]">
        <DrawerHeader className="pb-2 text-left">
          <DrawerTitle className="flex items-center gap-2 text-base">
            <Eye className="h-4 w-4" /> Visualizações
            {data ? <span className="text-muted-foreground">({data.length})</span> : null}
          </DrawerTitle>
        </DrawerHeader>
        <div className="max-h-[65vh] space-y-1 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          {isLoading && (
            <div className="flex justify-center py-6">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          )}
          {!isLoading && (data?.length ?? 0) === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Ainda ninguém visualizou esta publicação.
            </p>
          )}
          {data?.map((v) => (
            <div key={v.user_id} className="flex items-center gap-3 rounded-xl px-1 py-1.5">
              <Avatar name={v.display_name ?? "Membro"} url={v.avatar_url} size={32} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1 truncate text-sm font-medium">
                  <span className="truncate">{v.display_name ?? "Membro"}</span>
                  {adminIds.has(v.user_id) && <VerifiedBadge size={13} />}
                </p>
              </div>
              <span className="shrink-0 text-[11px] text-muted-foreground">
                {new Date(v.viewed_at).toLocaleDateString("pt-PT", {
                  day: "2-digit",
                  month: "2-digit",
                })}
              </span>
            </div>
          ))}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

