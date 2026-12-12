import { Link, useRouterState } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

// Junta as 3 páginas do MM Partners numa só entrada do menu do admin.
const TABS = [
  { to: "/admin/parcerias", label: "Parcerias & Créditos" },
  { to: "/admin/partners-leads", label: "Leads" },
  { to: "/admin/partners-pedidos", label: "Pedidos" },
] as const;

export function PartnersTabs() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <div className="flex gap-1 overflow-x-auto px-4 pt-4 md:px-6 md:pt-6">
      {TABS.map((t) => (
        <Link
          key={t.to}
          to={t.to}
          className={cn(
            "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] transition",
            pathname === t.to
              ? "bg-admin-hover text-admin-fg"
              : "text-admin-muted hover:bg-admin-panel hover:text-admin-fg",
          )}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}
