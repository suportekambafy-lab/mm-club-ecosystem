import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { DayCloseTeam } from "@/components/commercial/day-close";
import { TeamOverview } from "@/components/commercial/team-overview";

export const Route = createFileRoute("/_authenticated/comercial/desempenho")({
  beforeLoad: ({ context }) => { if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" }); },
  head: () => ({ meta: [{ title: "Comercial MM Club" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: Performance,
});

/** Visão geral no formato do CRM de referência (Victor, 22/12/2026): os números estão em TeamOverview. */
function Performance() {
  const [view, setView] = useState<"numeros" | "fecho">("numeros");
  return <div className="commercial-enter space-y-6">
    <div role="tablist" aria-label="Vista" className="flex w-fit items-center gap-0.5 rounded-xl border border-border bg-card p-1">{([["numeros", "Números da equipa"], ["fecho", "Fecho do dia"]] as const).map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`rounded-lg px-3 py-1.5 text-[13px] font-medium ${view === k ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}>{l}</button>)}</div>
    <header>
      <h1 className="commercial-page-heading">Visão geral</h1>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">Os números da equipa no período escolhido, calculados a partir do Kanban, da agenda, do fecho do dia e das vendas.</p>
    </header>
    {view === "fecho" ? <DayCloseTeam /> : <TeamOverview />}
  </div>;
}
