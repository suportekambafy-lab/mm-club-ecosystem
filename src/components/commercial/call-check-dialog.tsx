import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PhoneCall } from "lucide-react";
import { toast } from "sonner";
import { pendingCallChecksOptions } from "@/lib/commercial/queries";
import { setCallOutcome } from "@/lib/aplicacao/aplicacao.functions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const SNOOZE_MS = 30 * 60_000;
const snoozeKey = (me: string, id: string) => `mm.callcheck.later:${me}:${id}`;
function snoozed(me: string, id: string, now: number) {
  try { const until = Number(localStorage.getItem(snoozeKey(me, id)) ?? 0); return until > now; } catch { return false; }
}

/**
 * 2 horas depois da hora da call, pergunta ao closer "Fez a call com X?" (Sim / Não).
 * Sim = call realizada; Não = o lead faltou. Depois de responder não volta a aparecer.
 * "Responder mais tarde" esconde a pergunta durante 30 minutos.
 */
export function CallCheckDialog() {
  const qc = useQueryClient();
  const { data } = useQuery(pendingCallChecksOptions);
  const [, rerender] = useState(0);
  useEffect(() => { const t = setInterval(() => rerender(n => n + 1), 60_000); return () => clearInterval(t); }, []);
  const me = data?.me ?? "";
  const call = data?.calls.find(c => !snoozed(me, c.id, Date.now()));
  const answer = useMutation({
    mutationFn: (v: { id: string; outcome: "realizada" | "faltou" }) => setCallOutcome({ data: v }),
    onSuccess: (_r, v) => {
      toast.success(v.outcome === "realizada" ? "Call registada como feita." : "Registado: a call não aconteceu.");
      qc.setQueryData(pendingCallChecksOptions.queryKey, old => old ? { ...old, calls: old.calls.filter(c => c.id !== v.id) } : old);
      void qc.invalidateQueries({ queryKey: ["aplicacao-leads"] });
      void qc.invalidateQueries({ queryKey: ["commercial-home-applications"] });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível guardar a resposta."),
  });
  if (!call) return null;
  const later = () => { try { localStorage.setItem(snoozeKey(me, call.id), String(Date.now() + SNOOZE_MS)); } catch { /* ignore */ } rerender(n => n + 1); };
  const when = new Date(call.call_scheduled_at).toLocaleString("pt-PT", { timeZone: "Europe/Lisbon", weekday: "long", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  const name = call.nome || "este contacto";
  return <Dialog open onOpenChange={open => { if (!open) later(); }}>
    <DialogContent className="admin-shell commercial-shell max-w-sm bg-background text-foreground">
      <DialogHeader>
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary"><PhoneCall className="h-6 w-6" /></div>
        <DialogTitle className="text-center text-xl">Fez a call com {name}?</DialogTitle>
        <DialogDescription className="text-center">Estava marcada para {when} (Lisboa).</DialogDescription>
      </DialogHeader>
      <DialogFooter className="grid grid-cols-2 gap-3 sm:space-x-0">
        <Button size="lg" variant="outline" disabled={answer.isPending} onClick={() => answer.mutate({ id: call.id, outcome: "faltou" })}>Não</Button>
        <Button size="lg" disabled={answer.isPending} onClick={() => answer.mutate({ id: call.id, outcome: "realizada" })}>Sim</Button>
      </DialogFooter>
      <button type="button" onClick={later} className="mx-auto text-xs text-muted-foreground underline-offset-4 hover:underline">Responder mais tarde</button>
    </DialogContent>
  </Dialog>;
}
