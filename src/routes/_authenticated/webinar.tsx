import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { commercialSession } from "@/lib/commercial/commercial.functions";
import { WebinarDashboard } from "@/components/webinar/webinar-dashboard";
import { useNavyChrome } from "@/components/landing/navy-chrome";
import { Button } from "@/components/ui/button";
import mmIconGold from "@/assets/mm-icon-gold.png";

/**
 * Área própria /webinar (pedido do victor, 10/12/2026): separada do /comercial, sem o menu da equipa.
 * Só o super admin; o servidor também recusa os dados a qualquer outra pessoa.
 */
export const Route = createFileRoute("/_authenticated/webinar")({
  beforeLoad: async ({ context }) => {
    let session: { isAdmin?: boolean } | null = null;
    try { session = await context.queryClient.ensureQueryData({ queryKey: ["commercial-session"], queryFn: () => commercialSession(), staleTime: 5 * 60_000, revalidateIfStale: true }); }
    catch { throw redirect({ to: "/", replace: true }); }
    if (!session?.isAdmin) throw redirect({ to: "/", replace: true });
  },
  head: () => ({ meta: [{ title: "Webinar — MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: WebinarLayout,
});

function WebinarLayout() {
  useNavyChrome();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await queryClient.cancelQueries();
      queryClient.clear();
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      await navigate({ to: "/auth", search: { redirect: "/webinar" } as never, replace: true });
    } catch {
      toast.error("Não foi possível sair. Tenta novamente.");
      setSigningOut(false);
    }
  }
  return <div className="admin-shell commercial-shell min-h-screen bg-background text-foreground">
    <header className="flex h-16 items-center justify-between gap-3 px-4 sm:px-8" style={{ background: "var(--commercial-nav-background)", color: "var(--commercial-nav-foreground)" }}>
      <div className="flex items-center gap-3"><img src={mmIconGold} alt="MM Club" className="h-9 w-9" /><div><p className="text-base font-semibold leading-tight">MM Club</p><p className="text-xs leading-tight" style={{ color: "var(--commercial-nav-muted)" }}>Webinar</p></div></div>
      <Button variant="ghost" size="sm" className="hover:bg-white/10" style={{ color: "var(--commercial-nav-muted)" }} disabled={signingOut} onClick={signOut}><LogOut className="mr-1.5 h-4 w-4" />{signingOut ? "A sair…" : "Sair"}</Button>
    </header>
    <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-5 sm:py-6 md:px-8 md:py-8"><WebinarDashboard /></main>
  </div>;
}
