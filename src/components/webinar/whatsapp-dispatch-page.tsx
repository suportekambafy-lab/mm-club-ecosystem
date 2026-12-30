import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCheck, CircleAlert, CircleCheck, Loader2, Pause, Play, RotateCcw, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  whatsappDispatchOverview, whatsappMessageAction, whatsappSendTest, whatsappSetPaused, type DispatchRow,
} from "@/lib/workshop/whatsapp.functions";
import { WA_KINDS, WA_KIND_LABEL, type WaKind, type WaStatus } from "@/lib/workshop/whatsapp-rules";

type Period = "today" | "7d" | "30d" | "all";
const PERIOD_LABEL: Record<Period, string> = { today: "Hoje", "7d": "7 dias", "30d": "30 dias", all: "Tudo" };
const STATUS_LABEL: Record<WaStatus, string> = {
  pending: "Agendada", sending: "A enviar", sent: "Enviada", failed: "Falhou", cancelled: "Cancelada", skipped: "Ignorada",
};
const STATUS_CLASS: Record<WaStatus, string> = {
  pending: "bg-sky-500/15 text-sky-600 dark:text-sky-300",
  sending: "bg-sky-500/15 text-sky-600 dark:text-sky-300",
  sent: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  failed: "bg-red-500/15 text-red-700 dark:text-red-300",
  cancelled: "bg-muted text-muted-foreground",
  skipped: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
};

const fmt = (iso: string | null) => iso
  ? new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Lisbon" }).format(new Date(iso))
  : "—";

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value.toLocaleString("pt-PT")}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ConfigLine({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2">
      {ok ? <CircleCheck className="h-4 w-4 text-emerald-500" /> : <CircleAlert className="h-4 w-4 text-amber-500" />}
      <span className={ok ? "" : "text-muted-foreground"}>{label}</span>
    </li>
  );
}

/** /webinar/disparos: mensagens de WhatsApp do workshop (API oficial da Meta), quantas saíram e o estado de cada uma. */
export function WhatsappDispatchPage() {
  const qc = useQueryClient();
  const overview = useServerFn(whatsappDispatchOverview);
  const setPaused = useServerFn(whatsappSetPaused);
  const msgAction = useServerFn(whatsappMessageAction);
  const sendTest = useServerFn(whatsappSendTest);
  const [period, setPeriod] = useState<Period>("today");
  const [status, setStatus] = useState<WaStatus | null>(null);
  const [kind, setKind] = useState<WaKind | null>(null);
  const [testPhone, setTestPhone] = useState("");
  const [testKind, setTestKind] = useState<WaKind>("live");
  const q = useQuery({
    queryKey: ["wa-dispatch", period, status, kind],
    queryFn: () => overview({ data: { period, status, kind } }),
    refetchInterval: 30_000,
  });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["wa-dispatch"] }); };
  const pause = useMutation({
    mutationFn: (v: { reservationId: string; paused: boolean }) => setPaused({ data: v }),
    onSuccess: (_d, v) => { toast.success(v.paused ? "Mensagens desta pessoa em pausa." : "Mensagens retomadas."); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const act = useMutation({
    mutationFn: (v: { id: string; action: "cancel" | "retry" }) => msgAction({ data: v }),
    onSuccess: (_d, v) => { toast.success(v.action === "cancel" ? "Mensagem cancelada." : "Volta a sair no próximo minuto."); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const test = useMutation({
    mutationFn: () => sendTest({ data: { phone: testPhone, kind: testKind, name: "Teste" } }),
    onSuccess: (r) => (r.ok ? toast.success("Template enviado. Vê o WhatsApp desse número.") : toast.error(r.error)),
    onError: (e: Error) => toast.error(e.message),
  });

  const d = q.data;
  if (d?.tablesMissing) {
    return (
      <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6">
        <h1 className="text-xl font-semibold">Disparos de WhatsApp</h1>
        <p className="mt-2 text-sm text-muted-foreground">Falta criar a tabela dos disparos na base de dados (migração 0053_workshop_whatsapp.sql). Depois disso, esta página mostra as mensagens.</p>
      </div>
    );
  }
  const s = d?.stats;
  const cfg = d?.config;
  const ready = cfg && cfg.hasToken && cfg.hasPhoneId && cfg.hasVerifyToken && cfg.hasAppSecret;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Disparos de WhatsApp</h1>
          <p className="text-sm text-muted-foreground">Mensagens automáticas aos inscritos do workshop, pela API oficial do WhatsApp.</p>
        </div>
        <div className="flex gap-1 rounded-xl border border-border bg-card p-1">
          {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
            <button key={p} type="button" onClick={() => setPeriod(p)} className={`rounded-lg px-3 py-1.5 text-sm ${period === p ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{PERIOD_LABEL[p]}</button>
          ))}
        </div>
      </div>

      {cfg && !cfg.enabled && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <p className="font-medium">Os disparos estão desligados.</p>
          <p className="mt-1 text-muted-foreground">As mensagens ficam agendadas mas nenhuma sai. Liga com WHATSAPP_DISPATCH_ENABLED=1 na Vercel{ready ? "" : ", depois de pôr as chaves da Meta"}. As que já passaram da hora não saem atrasadas.</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat label={`Enviadas (${PERIOD_LABEL[period].toLowerCase()})`} value={s?.sent ?? 0} hint={`Desde sempre: ${(d?.allTimeSent ?? 0).toLocaleString("pt-PT")}`} />
        <Stat label="Entregues" value={s?.delivered ?? 0} hint={`Lidas: ${(s?.read ?? 0).toLocaleString("pt-PT")}`} />
        <Stat label="Agendadas" value={(s?.pending ?? 0) + (s?.sending ?? 0)} />
        <Stat label="Falharam" value={s?.failed ?? 0} />
        <Stat label="Grátis (texto livre)" value={s?.freeform ?? 0} hint="janela de 24 h aberta" />
        <Stat label="Por template" value={s?.template ?? 0} hint="pagas à Meta" />
      </div>

      {(d?.senders.length ?? 0) > 1 && (
        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="font-semibold">Por número</h2>
          <p className="mt-1 text-sm text-muted-foreground">Metade das inscrições sai por cada número, para não cansar nenhum. Cada pessoa fala sempre com o mesmo número.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {d!.senders.map((x) => <Stat key={x.label} label={x.label} value={x.sent} hint={`enviadas (${PERIOD_LABEL[period].toLowerCase()})`} />)}
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-semibold">Por mensagem</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="py-2 font-medium">Mensagem</th><th className="font-medium">Enviadas</th><th className="font-medium">Entregues</th><th className="font-medium">Agendadas</th><th className="font-medium">Falharam</th><th className="font-medium">Canceladas / ignoradas</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {WA_KINDS.map((k) => {
                const c = d?.byKind[k];
                return (
                  <tr key={k} className="cursor-pointer hover:bg-muted/40" onClick={() => setKind(kind === k ? null : k)}>
                    <td className="py-2.5 font-medium">{WA_KIND_LABEL[k]}{kind === k && <span className="ml-2 text-xs text-primary">(filtro)</span>}</td>
                    <td className="tabular-nums">{c?.sent ?? 0}</td>
                    <td className="tabular-nums">{c?.delivered ?? 0}</td>
                    <td className="tabular-nums">{(c?.pending ?? 0) + (c?.sending ?? 0)}</td>
                    <td className="tabular-nums">{c?.failed ?? 0}</td>
                    <td className="tabular-nums">{(c?.cancelled ?? 0) + (c?.skipped ?? 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Disparos</h2>
          <div className="flex flex-wrap gap-2">
            <select value={status ?? ""} onChange={(e) => setStatus((e.target.value || null) as WaStatus | null)} className="h-9 rounded-lg border border-border bg-background px-2 text-sm">
              <option value="">Todos os estados</option>
              {(Object.keys(STATUS_LABEL) as WaStatus[]).map((st) => <option key={st} value={st}>{STATUS_LABEL[st]}</option>)}
            </select>
            <select value={kind ?? ""} onChange={(e) => setKind((e.target.value || null) as WaKind | null)} className="h-9 rounded-lg border border-border bg-background px-2 text-sm">
              <option value="">Todas as mensagens</option>
              {WA_KINDS.map((k) => <option key={k} value={k}>{WA_KIND_LABEL[k]}</option>)}
            </select>
          </div>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="py-2 font-medium">Inscrito</th><th className="font-medium">Mensagem</th><th className="font-medium">Hora marcada</th><th className="font-medium">Enviada</th><th className="font-medium">Estado</th><th className="font-medium">Detalhe</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(d?.list ?? []).map((r: DispatchRow) => (
                <tr key={r.id} className="align-top">
                  <td className="py-2.5 pr-3">
                    <p className="font-medium">{r.full_name}</p>
                    <p className="text-xs text-muted-foreground">{r.phone}{r.messages_paused && <span className="ml-1.5 text-amber-600">· em pausa</span>}</p>
                  </td>
                  <td className="pr-3">{WA_KIND_LABEL[r.kind]}</td>
                  <td className="pr-3 tabular-nums">{fmt(r.scheduled_for)}</td>
                  <td className="pr-3 tabular-nums">{fmt(r.sent_at)}</td>
                  <td className="pr-3">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                    {r.status === "sent" && (r.delivery_status === "read" || r.delivery_status === "delivered") && (
                      <span className={`ml-1.5 inline-flex items-center gap-0.5 text-xs ${r.delivery_status === "read" ? "text-sky-500" : "text-muted-foreground"}`}><CheckCheck className="h-3.5 w-3.5" />{r.delivery_status === "read" ? "lida" : "entregue"}</span>
                    )}
                  </td>
                  <td className="max-w-[260px] pr-3 text-xs text-muted-foreground">
                    {r.mode === "freeform" ? "Texto livre" : r.mode === "template" ? "Template" : ""}
                    {r.error && <p className="mt-0.5 line-clamp-2 text-red-600/90 dark:text-red-300/90" title={r.error}>{r.error}</p>}
                  </td>
                  <td className="whitespace-nowrap text-right">
                    {r.status === "pending" && <Button size="sm" variant="ghost" title="Cancelar esta mensagem" onClick={() => act.mutate({ id: r.id, action: "cancel" })}><X /></Button>}
                    {(r.status === "failed" || r.status === "skipped") && <Button size="sm" variant="ghost" title="Tentar de novo" onClick={() => act.mutate({ id: r.id, action: "retry" })}><RotateCcw /></Button>}
                    <Button size="sm" variant="ghost" title={r.messages_paused ? "Retomar mensagens desta pessoa" : "Pausar mensagens desta pessoa"} onClick={() => pause.mutate({ reservationId: r.reservation_id, paused: !r.messages_paused })}>{r.messages_paused ? <Play /> : <Pause />}</Button>
                  </td>
                </tr>
              ))}
              {q.isLoading && <tr><td colSpan={7} className="py-6 text-center text-muted-foreground"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></td></tr>}
              {!q.isLoading && !d?.list.length && <tr><td colSpan={7} className="py-6 text-center text-muted-foreground">Sem disparos neste período.</td></tr>}
            </tbody>
          </table>
          {(d?.list.length ?? 0) >= 500 && <p className="mt-2 text-xs text-muted-foreground">A mostrar as 500 mais recentes. Usa os filtros para ver as outras.</p>}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-semibold">Mensagens de disparo</h2>
        <p className="mt-1 text-sm text-muted-foreground">Com a janela de 24 h aberta (a pessoa escreveu-nos) vai o texto livre, sem custo. Com a janela fechada vai o template aprovado pela Meta.</p>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {(d?.messages ?? []).map((m) => (
            <div key={m.kind} className="rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium">{m.label}</p>
                <p className="text-xs text-muted-foreground">Template: <code>{m.template}</code></p>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{m.when}</p>
              <p className="mt-3 whitespace-pre-line rounded-lg bg-muted/50 p-3 text-sm">{m.freeform}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-5">
          <h2 className="font-semibold">Ligação à Meta</h2>
          {cfg && (
            <ul className="mt-3 space-y-1.5 text-sm">
              <ConfigLine ok={cfg.hasToken} label="Token de acesso (WHATSAPP_ACCESS_TOKEN)" />
              <ConfigLine ok={cfg.hasPhoneId} label="ID do número (WHATSAPP_PHONE_NUMBER_ID)" />
              <ConfigLine ok={cfg.hasVerifyToken} label="Token do webhook (WHATSAPP_VERIFY_TOKEN)" />
              <ConfigLine ok={cfg.hasAppSecret} label="Segredo da app (WHATSAPP_APP_SECRET)" />
              <ConfigLine ok={cfg.hasRecoveryImage} label="Imagem do recovery_d1_v3 (WHATSAPP_RECOVERY_D1_IMAGE_URL)" />
              <ConfigLine ok={cfg.enabled} label={cfg.enabled ? "Disparos automáticos: LIGADOS" : "Disparos automáticos: desligados"} />
            </ul>
          )}
          <p className="mt-3 text-xs text-muted-foreground">Webhook a pôr na Meta (campo "messages"): <code className="select-all">{cfg?.webhookUrl}</code> · idioma dos templates: {cfg?.lang}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5">
          <h2 className="font-semibold">Testar um template</h2>
          <p className="mt-1 text-sm text-muted-foreground">Envia o template escolhido para um número, com o nome "Teste" e a próxima sessão.</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="+351 9…" inputMode="tel" />
            <select value={testKind} onChange={(e) => setTestKind(e.target.value as WaKind)} className="h-10 rounded-lg border border-border bg-background px-2 text-sm">
              {WA_KINDS.map((k) => <option key={k} value={k}>{WA_KIND_LABEL[k]}</option>)}
            </select>
            <Button onClick={() => test.mutate()} disabled={!testPhone.trim() || test.isPending || !cfg?.hasToken}>{test.isPending ? <Loader2 className="animate-spin" /> : <Send />}Enviar</Button>
          </div>
        </div>
      </section>
    </div>
  );
}
