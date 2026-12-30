import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Ban, CalendarPlus, CircleAlert, CircleCheck, Loader2, Pause, Play, RotateCcw, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { smsCancelAllPending, smsDispatchOverview, smsManualCount, smsManualSend, smsMessageAction, smsScheduleUpcoming, smsSendTest, type SmsRow } from "@/lib/workshop/sms.functions";
import { whatsappSetPaused } from "@/lib/workshop/whatsapp.functions";
import { WA_KINDS, WA_KIND_LABEL, type WaKind, type WaStatus } from "@/lib/workshop/whatsapp-rules";
import { isOfferText } from "@/lib/workshop/attendance";
import { SMS_MANUAL_PRESETS, manualSmsText } from "@/lib/workshop/sms-rules";

type Period = "today" | "7d" | "30d" | "all";
const PERIOD_LABEL: Record<Period, string> = { today: "Hoje", "7d": "7 dias", "30d": "30 dias", all: "Tudo" };
const STATUS_LABEL: Record<WaStatus, string> = {
  pending: "Agendado", sending: "A enviar", sent: "Enviado", failed: "Falhou", cancelled: "Cancelado", skipped: "Ignorado",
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

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{typeof value === "number" ? value.toLocaleString("pt-PT") : value}</p>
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

/** /webinar/disparos/sms: SMS automáticos do workshop pela IntegraX. */
export function SmsDispatchPage() {
  const qc = useQueryClient();
  const overview = useServerFn(smsDispatchOverview);
  const setPaused = useServerFn(whatsappSetPaused);
  const msgAction = useServerFn(smsMessageAction);
  const sendTest = useServerFn(smsSendTest);
  const scheduleUpcoming = useServerFn(smsScheduleUpcoming);
  const [period, setPeriod] = useState<Period>("today");
  const [status, setStatus] = useState<WaStatus | null>(null);
  const [kind, setKind] = useState<WaKind | null>(null);
  const [testPhone, setTestPhone] = useState("");
  const [testKind, setTestKind] = useState<WaKind>("live");
  const q = useQuery({
    queryKey: ["sms-dispatch", period, status, kind],
    queryFn: () => overview({ data: { period, status, kind } }),
    refetchInterval: 30_000,
  });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["sms-dispatch"] }); };
  const pause = useMutation({
    mutationFn: (v: { reservationId: string; paused: boolean }) => setPaused({ data: v }),
    onSuccess: (_d, v) => { toast.success(v.paused ? "Mensagens desta pessoa em pausa (SMS e WhatsApp)." : "Mensagens retomadas."); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const act = useMutation({
    mutationFn: (v: { id: string; action: "cancel" | "retry" }) => msgAction({ data: v }),
    onSuccess: (_d, v) => { toast.success(v.action === "cancel" ? "SMS cancelado." : "Volta a sair no próximo minuto."); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const test = useMutation({
    mutationFn: () => sendTest({ data: { phone: testPhone, kind: testKind, name: "Teste" } }),
    onSuccess: (r) => { if (r.ok) { toast.success(`SMS enviado (${r.segments} parte${r.segments === 1 ? "" : "s"}). Vê o telemóvel.`); refresh(); } else toast.error(r.error); },
    onError: (e: Error) => toast.error(e.message),
  });
  const cancelAll = useServerFn(smsCancelAllPending);
  const clear = useMutation({
    mutationFn: () => cancelAll(),
    onSuccess: (r) => { toast.success(`${r.cancelled} SMS agendados cancelados.`); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const backfill = useMutation({
    mutationFn: () => scheduleUpcoming(),
    onSuccess: (r) => { toast.success(`SMS agendados para ${r.reservations} inscrições.`); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const manualCount = useServerFn(smsManualCount);
  const manualSend = useServerFn(smsManualSend);
  const [manualText, setManualText] = useState<string>(SMS_MANUAL_PRESETS[0].text);
  const [confirming, setConfirming] = useState(false);
  const mc = useQuery({ queryKey: ["sms-manual-count"], queryFn: () => manualCount(), refetchInterval: 60_000 });
  // Regra do victor: vagas ou link de pagamento só para quem participou na live (o servidor também garante).
  const offer = isOfferText(manualText);
  const manualTo = (offer ? mc.data?.attended : mc.data?.count) ?? 0;
  const manual = useMutation({
    mutationFn: () => manualSend({ data: { text: manualText } }),
    onSuccess: (r) => { setConfirming(false); if ("total" in r && r.ok) toast.success(`Disparo enviado: ${r.sent} de ${r.total} SMS.`); else toast.error(("error" in r && r.error) || "Falhou."); },
    onError: (e: Error) => { setConfirming(false); toast.error(e.message); },
  });

  const d = q.data;
  if (d?.tablesMissing) {
    return (
      <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6">
        <h1 className="text-xl font-semibold">Disparos de SMS</h1>
        <p className="mt-2 text-sm text-muted-foreground">Falta criar a tabela dos SMS na base de dados (migração 0054_workshop_sms.sql). Depois disso, esta página mostra os envios.</p>
      </div>
    );
  }
  const s = d?.stats;
  const cfg = d?.config;
  const credits = d?.credits;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Disparos de SMS</h1>
          <p className="text-sm text-muted-foreground">SMS automáticos aos inscritos do workshop, pela IntegraX.</p>
        </div>
        <div className="flex gap-1 rounded-xl border border-border bg-card p-1">
          {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
            <button key={p} type="button" onClick={() => setPeriod(p)} className={`rounded-lg px-3 py-1.5 text-sm ${period === p ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>{PERIOD_LABEL[p]}</button>
          ))}
        </div>
      </div>

      {cfg && !cfg.enabled && (
        <p className="text-sm text-muted-foreground">Os SMS automáticos aos inscritos estão desligados. O teste em baixo funciona na mesma.</p>
      )}

      <section className="rounded-2xl border border-primary/40 bg-card p-5">
        <h2 className="font-semibold">Disparo manual para os inscritos de hoje</h2>
        <p className="mt-1 text-sm text-muted-foreground">Envia agora um SMS {offer ? "só a quem participou na live de hoje" : "a todos os inscritos da sessão de hoje"} ({mc.data ? `${manualTo} pessoas` : "a contar…"}). {"{nome}"} é trocado pelo primeiro nome e os links normais pelos do orçamento de cada pessoa. Máximo 160 caracteres.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {SMS_MANUAL_PRESETS.map((p) => <Button key={p.id} size="sm" variant={manualText === p.text ? "default" : "outline"} onClick={() => { setManualText(p.text); setConfirming(false); }}>{p.label}</Button>)}
        </div>
        {offer && mc.data && <p className="mt-3 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm">Este texto fala das vagas: só vai para quem participou na live ({manualTo} de {mc.data.count} inscritos). Quem não participou não recebe.</p>}
        <textarea value={manualText} onChange={(e) => { setManualText(e.target.value); setConfirming(false); }} rows={3} className="mt-3 w-full rounded-lg border border-border bg-background p-3 text-sm" />
        <p className="mt-1 text-xs text-muted-foreground">Exemplo: {manualSmsText(manualText, "Ana")} ({manualSmsText(manualText, "Ana").length} caracteres)</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {!confirming
            ? <Button disabled={!manualTo || manual.isPending || !cfg?.hasToken} onClick={() => setConfirming(true)}><Send />Enviar a {manualTo} {offer ? "participantes" : "inscritos"}</Button>
            : <>
                <Button variant="destructive" disabled={manual.isPending} onClick={() => manual.mutate()}>{manual.isPending ? <Loader2 className="animate-spin" /> : <Send />}Confirmar envio a {manualTo}</Button>
                <Button variant="ghost" disabled={manual.isPending} onClick={() => setConfirming(false)}>Cancelar</Button>
              </>}
          {credits?.ok && credits.value !== null && mc.data && credits.value < manualTo * 0.1 && <span className="text-sm text-red-600">Saldo ({credits.value.toFixed(2)}) pode não chegar para {manualTo} SMS (~0,10 cada).</span>}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label={`Enviados (${PERIOD_LABEL[period].toLowerCase()})`} value={s?.sent ?? 0} hint={`Desde sempre: ${(d?.allTimeSent ?? 0).toLocaleString("pt-PT")}`} />
        <Stat label="Partes de SMS" value={s?.segments ?? 0} hint="um SMS longo conta mais de uma" />
        <Stat label="Agendados" value={(s?.pending ?? 0) + (s?.sending ?? 0)} />
        <Stat label="Falharam" value={s?.failed ?? 0} />
        <Stat label="Saldo IntegraX" value={credits?.ok ? (credits.value ?? "?") : "—"} hint={credits ? (credits.ok ? (credits.value === null ? credits.raw ?? "" : "créditos") : credits.error ?? "") : "sem token"} />
      </div>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-semibold">Por mensagem</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="py-2 font-medium">Mensagem</th><th className="font-medium">Enviados</th><th className="font-medium">Agendados</th><th className="font-medium">Falharam</th><th className="font-medium">Cancelados / ignorados</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {WA_KINDS.map((k) => {
                const c = d?.byKind[k];
                return (
                  <tr key={k} className="cursor-pointer hover:bg-muted/40" onClick={() => setKind(kind === k ? null : k)}>
                    <td className="py-2.5 font-medium">{WA_KIND_LABEL[k]}{kind === k && <span className="ml-2 text-xs text-primary">(filtro)</span>}</td>
                    <td className="tabular-nums">{c?.sent ?? 0}</td>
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
            <Button variant="outline" size="sm" className="h-9" title="Cancela todos os SMS que ainda não saíram" disabled={clear.isPending || !((s?.pending ?? 0) + (s?.sending ?? 0))} onClick={() => clear.mutate()}>
              {clear.isPending ? <Loader2 className="animate-spin" /> : <Ban />}Cancelar todos os agendados
            </Button>
            <Button variant="outline" size="sm" className="h-9" title="Agenda os SMS de quem já está inscrito nas sessões de hoje em diante" disabled={backfill.isPending} onClick={() => backfill.mutate()}>
              {backfill.isPending ? <Loader2 className="animate-spin" /> : <CalendarPlus />}Agendar inscritos atuais
            </Button>
          </div>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="py-2 font-medium">Inscrito</th><th className="font-medium">Mensagem</th><th className="font-medium">Hora marcada</th><th className="font-medium">Enviado</th><th className="font-medium">Estado</th><th className="font-medium">Detalhe</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(d?.list ?? []).map((r: SmsRow) => (
                <tr key={r.id} className="align-top">
                  <td className="py-2.5 pr-3">
                    <p className="font-medium">{r.full_name}</p>
                    <p className="text-xs text-muted-foreground">{r.phone}{r.messages_paused && <span className="ml-1.5 text-amber-600">· em pausa</span>}</p>
                  </td>
                  <td className="pr-3">{WA_KIND_LABEL[r.kind]}</td>
                  <td className="pr-3 tabular-nums">{fmt(r.scheduled_for)}</td>
                  <td className="pr-3 tabular-nums">{fmt(r.sent_at)}</td>
                  <td className="pr-3"><span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[r.status]}`}>{STATUS_LABEL[r.status]}</span></td>
                  <td className="max-w-[280px] pr-3 text-xs text-muted-foreground">
                    {r.segments ? `${r.segments} parte${r.segments === 1 ? "" : "s"}` : ""}
                    {r.message && <p className="mt-0.5 line-clamp-2" title={r.message}>{r.message}</p>}
                    {r.error && <p className="mt-0.5 line-clamp-2 text-red-600/90 dark:text-red-300/90" title={r.error}>{r.error}</p>}
                  </td>
                  <td className="whitespace-nowrap text-right">
                    {r.status === "pending" && <Button size="sm" variant="ghost" title="Cancelar este SMS" onClick={() => act.mutate({ id: r.id, action: "cancel" })}><X /></Button>}
                    {(r.status === "failed" || r.status === "skipped") && <Button size="sm" variant="ghost" title="Tentar de novo" onClick={() => act.mutate({ id: r.id, action: "retry" })}><RotateCcw /></Button>}
                    <Button size="sm" variant="ghost" title={r.messages_paused ? "Retomar mensagens desta pessoa" : "Pausar mensagens desta pessoa"} onClick={() => pause.mutate({ reservationId: r.reservation_id, paused: !r.messages_paused })}>{r.messages_paused ? <Play /> : <Pause />}</Button>
                  </td>
                </tr>
              ))}
              {q.isLoading && <tr><td colSpan={7} className="py-6 text-center text-muted-foreground"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></td></tr>}
              {!q.isLoading && !d?.list.length && <tr><td colSpan={7} className="py-6 text-center text-muted-foreground">Sem SMS neste período.</td></tr>}
            </tbody>
          </table>
          {(d?.list.length ?? 0) >= 500 && <p className="mt-2 text-xs text-muted-foreground">A mostrar os 500 mais recentes. Usa os filtros para ver os outros.</p>}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-semibold">Textos dos SMS</h2>
        <p className="mt-1 text-sm text-muted-foreground">Exemplo com o nome "Ana" e a próxima sessão. Os acentos que o SMS normal não tem (á, ã, ç…) saem sem acento, para cada mensagem gastar menos partes.</p>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {(d?.messages ?? []).map((m) => (
            <div key={m.kind} className="rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium">{m.label}</p>
                <p className="text-xs text-muted-foreground">{m.segments ? `${m.segments} parte${m.segments === 1 ? "" : "s"}` : ""}</p>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">{m.when}</p>
              <p className="mt-3 whitespace-pre-line rounded-lg bg-muted/50 p-3 text-sm">{m.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-5">
          <h2 className="font-semibold">Ligação à IntegraX</h2>
          {cfg && (
            <ul className="mt-3 space-y-1.5 text-sm">
              <ConfigLine ok={cfg.hasToken} label="Token da integração (INTEGRAX_TOKEN)" />
              <ConfigLine ok={cfg.hasFrom} label="Remetente (INTEGRAX_SMS_FROM)" />
              
            </ul>
          )}
        </div>
        <div className="rounded-2xl border border-border bg-card p-5">
          <h2 className="font-semibold">Testar um SMS</h2>
          <p className="mt-1 text-sm text-muted-foreground">Envia o texto escolhido para um número, com o nome "Teste" e a próxima sessão.</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="+351 9…" inputMode="tel" />
            <select value={testKind} onChange={(e) => setTestKind(e.target.value as WaKind)} className="h-10 rounded-lg border border-border bg-background px-2 text-sm">
              {WA_KINDS.map((k) => <option key={k} value={k}>{WA_KIND_LABEL[k]}</option>)}
            </select>
            <Button onClick={() => test.mutate()} disabled={!testPhone.trim() || test.isPending || !cfg?.hasToken || !cfg?.hasFrom}>{test.isPending ? <Loader2 className="animate-spin" /> : <Send />}Enviar</Button>
          </div>
        </div>
      </section>
    </div>
  );
}
