import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Instagram, Mail, MessageCircle, Search } from "lucide-react";
import {
  APPLICATION_STATUSES,
  listCloserApplications,
  setCloserApplicationStatus,
  type ApplicationStatus,
  type StoredCloserApplication,
} from "@/lib/closer-application.functions";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/comercial/candidaturas")({
  beforeLoad: ({ context }) => {
    if (!(context as { isAdmin?: boolean }).isAdmin) throw redirect({ to: "/comercial" });
  },
  head: () => ({
    meta: [
      { title: "Candidaturas a Closer — Comercial MM Club" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ApplicationsPage,
  pendingComponent: PageSkeleton,
});

const STATUS_LABEL: Record<ApplicationStatus, string> = {
  novo: "Nova",
  em_analise: "Em análise",
  entrevista: "Entrevista",
  aprovado: "Aprovado",
  recusado: "Recusado",
};

const STATUS_STYLE: Record<ApplicationStatus, string> = {
  novo: "bg-primary/15 text-primary",
  em_analise: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  entrevista: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
  aprovado: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  recusado: "bg-muted text-muted-foreground",
};

function fmtDate(iso: string) {
  return new Date(iso).toLocaleString("pt-PT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Lisbon",
  });
}

function waLink(phone: string) {
  const d = phone.replace(/\D/g, "");
  return d.length >= 8 ? `https://wa.me/${d}` : null;
}

function igLink(handle: string) {
  const h = handle.trim();
  if (/^https?:\/\//i.test(h)) return h;
  const u = h.replace(/^@/, "").replace(/^(www\.)?instagram\.com\//i, "").split(/[/?#\s]/)[0];
  return u ? `https://instagram.com/${u}` : null;
}

function StatusBadge({ status }: { status: ApplicationStatus }) {
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS_STYLE[status])}>
      {STATUS_LABEL[status]}
    </span>
  );
}

function ApplicationsPage() {
  const list = useServerFn(listCloserApplications);
  const setStatus = useServerFn(setCloserApplicationStatus);
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["closer-applications"],
    queryFn: () => list(),
    refetchInterval: 60_000,
  });
  const [filter, setFilter] = useState<ApplicationStatus | "todas">("todas");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const rows = data ?? [];
  const counts = useMemo(() => {
    const c: Record<string, number> = { todas: rows.length };
    for (const s of APPLICATION_STATUSES) c[s] = 0;
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [rows]);
  const shown = rows.filter((r) => {
    if (filter !== "todas" && r.status !== filter) return false;
    const t = q.trim().toLowerCase();
    if (!t) return true;
    return [r.name, r.email, r.whatsapp, r.instagram, r.location].some((v) => v.toLowerCase().includes(t));
  });
  const open = rows.find((r) => r.id === openId) ?? null;

  async function changeStatus(r: StoredCloserApplication, status: ApplicationStatus) {
    setSaving(true);
    try {
      await setStatus({ data: { id: r.id, createdAt: r.createdAt, status } });
      qc.setQueryData<StoredCloserApplication[]>(["closer-applications"], (old) =>
        (old ?? []).map((x) => (x.id === r.id ? { ...x, status } : x)),
      );
      toast.success(`Marcada como ${STATUS_LABEL[status].toLowerCase()}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao guardar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold">Candidaturas a Closer</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Respostas do formulário{" "}
          <a href="/candidatura-closer" target="_blank" rel="noreferrer" className="underline underline-offset-2">
            mmclub.pt/candidatura-closer
          </a>
          . Também chegam por email a geral@mmclub.pt.
        </p>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap gap-2">
          {(["todas", ...APPLICATION_STATUSES] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-sm transition-colors",
                filter === s
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {s === "todas" ? "Todas" : STATUS_LABEL[s]} <span className="opacity-70">{counts[s] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="relative md:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Pesquisar nome, email, WhatsApp…"
            className="w-full rounded-full border border-border bg-background py-2 pl-9 pr-4 text-sm outline-none focus:border-primary"
          />
        </div>
      </div>

      {isLoading ? (
        <PageSkeleton />
      ) : error ? (
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          Não foi possível carregar as candidaturas.
        </p>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
          {rows.length === 0 ? "Ainda não há candidaturas." : "Nenhuma candidatura com este filtro."}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border">
          <table className="w-full text-sm">
            <thead className="hidden bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground md:table-header-group">
              <tr>
                <th className="px-4 py-3 font-semibold">Candidato</th>
                <th className="px-4 py-3 font-semibold">Experiência</th>
                <th className="px-4 py-3 font-semibold">Horas/dia</th>
                <th className="px-4 py-3 font-semibold">Recebida</th>
                <th className="px-4 py-3 font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => setOpenId(r.id)}
                  className="cursor-pointer border-t border-border first:border-t-0 hover:bg-muted/30 md:first:border-t"
                >
                  <td className="px-4 py-3">
                    <div className="font-semibold">{r.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {r.age} anos · {r.location}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground md:hidden">
                      <StatusBadge status={r.status} /> {fmtDate(r.createdAt)}
                    </div>
                  </td>
                  <td className="hidden px-4 py-3 text-muted-foreground md:table-cell">{r.experience}</td>
                  <td className="hidden px-4 py-3 text-muted-foreground md:table-cell">{r.hours}</td>
                  <td className="hidden whitespace-nowrap px-4 py-3 text-muted-foreground md:table-cell">
                    {fmtDate(r.createdAt)}
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">
                    <StatusBadge status={r.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={!!open} onOpenChange={(v) => !v && setOpenId(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle className="text-xl">{open.name}</DialogTitle>
                <p className="text-sm text-muted-foreground">
                  {open.age} anos · {open.location} · recebida a {fmtDate(open.createdAt)}
                </p>
              </DialogHeader>

              <div className="flex flex-wrap gap-2">
                {waLink(open.whatsapp) && (
                  <a href={waLink(open.whatsapp)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm hover:border-primary">
                    <MessageCircle className="h-4 w-4" /> {open.whatsapp}
                  </a>
                )}
                {igLink(open.instagram) && (
                  <a href={igLink(open.instagram)!} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm hover:border-primary">
                    <Instagram className="h-4 w-4" /> {open.instagram}
                  </a>
                )}
                <a href={`mailto:${open.email}`} className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm hover:border-primary">
                  <Mail className="h-4 w-4" /> {open.email}
                </a>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Estado</p>
                <div className="flex flex-wrap gap-2">
                  {APPLICATION_STATUSES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={saving || open.status === s}
                      onClick={() => changeStatus(open, s)}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-sm transition-colors disabled:cursor-default",
                        open.status === s
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:text-foreground disabled:opacity-50",
                      )}
                    >
                      {STATUS_LABEL[s]}
                    </button>
                  ))}
                </div>
              </div>

              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-xl bg-muted/30 p-4 text-sm sm:grid-cols-2">
                <div><dt className="text-xs text-muted-foreground">Experiência em vendas</dt><dd className="font-medium">{open.experience}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Horas por dia</dt><dd className="font-medium">{open.hours}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Valor mais forte</dt><dd className="font-medium">{open.valueStrong}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Valor a desenvolver</dt><dd className="font-medium">{open.valueGrow}</dd></div>
              </dl>

              {[
                ["Uma venda que o marcou e o que aprendeu", open.memorableSale],
                ["Como lida com pressão e metas semanais", open.pressure],
                ["O que é ter ambição a sério", open.ambition],
                ["Porque devemos escolhê-lo", open.whyYou],
              ].map(([qn, a]) => (
                <div key={qn}>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-primary">{qn}</p>
                  <p className="whitespace-pre-wrap rounded-xl border border-border p-4 text-[15px] leading-relaxed">{a}</p>
                </div>
              ))}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
