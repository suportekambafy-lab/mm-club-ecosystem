import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

// Confirmar a conta no servidor em cada mudança de página tornava a navegação lenta.
// A sessão local é lida sempre; a confirmação no servidor repete-se no máximo a cada 5 minutos.
let verified: { userId: string; at: number } | null = null;
const VERIFY_EVERY_MS = 5 * 60_000;

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const toAuth = () => redirect({ to: "/auth", search: { redirect: location.pathname } as never });
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) { verified = null; throw toAuth(); }
    if (verified?.userId === session.user.id && Date.now() - verified.at < VERIFY_EVERY_MS) return;
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) { verified = null; throw toAuth(); }
    verified = { userId: data.user.id, at: Date.now() };
  },
  component: Outlet,
});
