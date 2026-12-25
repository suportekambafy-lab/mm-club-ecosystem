import { useEffect, useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CreditCard, Loader2, MessageCircle, PlayCircle, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminSaveSegmentLinks } from "@/lib/workshop/workshop.functions";
import { ALL_SESSIONS, REPLAY_MAX, WORKSHOP_SEGMENTS, parseCheckoutUrl, parseRoomUrl, replayUrlFor, type SegmentLinkRow, type WorkshopSegment } from "@/lib/workshop/segments";
import { testPriceFor } from "@/lib/workshop/price-test";
import { parseWhatsappGroupUrl, sessionDayMonth } from "@/lib/workshop/session";

/** Link da live, do replay, do pagamento e do grupo de WhatsApp para cada grupo de investimento (victor, 22/12/2026). */
export function WorkshopSegmentLinks({ links, missing, replayMissing, checkoutMissing, nextDate, onSaved }: { links: SegmentLinkRow[]; missing: boolean; replayMissing: boolean; checkoutMissing: boolean; nextDate: string; onSaved: () => void }) {
  const [scope, setScope] = useState<"all" | "day">("all");
  const [date, setDate] = useState(nextDate);
  const tag = scope === "all" ? ALL_SESSIONS : sessionDayMonth(date);

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="font-semibold">Links por orçamento</h2>
          <p className="mt-1 text-sm text-muted-foreground">Depois da inscrição, a pessoa diz quanto pode investir e recebe os links da sala dela nos emails, nos SMS e na página de confirmação. Campo vazio ou pessoa sem resposta = link normal.</p>
          {scope === "day" && testPriceFor(date) && <p className="mt-1 text-sm">Teste de preços: nesta sessão toda a gente recebe o link de {testPriceFor(date)} €, mesmo com outro link em Pagamento.</p>}
          {scope === "all" && <p className="mt-1 text-sm">Teste de preços até 7 de janeiro: o link de pagamento muda conforme o dia e é igual para todos.</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)} aria-label="Sessões" className="h-10 rounded-md border border-input bg-background px-3 text-sm">
            <option value="all">Todas as sessões</option>
            <option value="day">Só uma sessão</option>
          </select>
          {scope === "day" && <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-44" aria-label="Data da sessão" />}
        </div>
      </div>
      {missing ? (
        <p className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">Falta correr a migração 0059_workshop_investment.sql na base de dados. Até lá, as respostas não ficam guardadas e toda a gente recebe os links normais.</p>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          {WORKSHOP_SEGMENTS.map((s) => (
            <SegmentCard key={`${s.id}-${tag}`} segment={s} tag={tag} replayMissing={replayMissing} checkoutMissing={checkoutMissing} row={links.find((l) => l.segment === s.id && l.session_tag === tag)} onSaved={onSaved} />
          ))}
        </div>
      )}
    </section>
  );
}

function LinkField({ icon, label, when, value, onChange, placeholder, error, disabled }: {
  icon: ReactNode; label: string; when: string; value: string; onChange: (v: string) => void; placeholder: string; error: string | null; disabled?: boolean;
}) {
  return (
    <label className="block text-sm">
      <span className="flex items-center gap-2 font-medium">{icon}{label}</span>
      <span className="mt-0.5 block text-xs text-muted-foreground">{when}</span>
      <Input className="mt-1.5" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-invalid={!!error} disabled={disabled} />
      {error && <span className="mt-1 block text-xs text-destructive">{error}</span>}
    </label>
  );
}

function SegmentCard({ segment, tag, row, replayMissing, checkoutMissing, onSaved }: { segment: { id: WorkshopSegment; label: string; range: string }; tag: string; row?: SegmentLinkRow; replayMissing: boolean; checkoutMissing: boolean; onSaved: () => void }) {
  const save = useServerFn(adminSaveSegmentLinks);
  const [room, setRoom] = useState(row?.room_url ?? "");
  const [replay, setReplay] = useState(row?.replay_url ?? "");
  const [checkout, setCheckout] = useState(row?.checkout_url ?? "");
  const [group, setGroup] = useState(row?.group_url ?? "");
  useEffect(() => {
    setRoom(row?.room_url ?? ""); setReplay(row?.replay_url ?? ""); setCheckout(row?.checkout_url ?? ""); setGroup(row?.group_url ?? "");
  }, [row?.room_url, row?.replay_url, row?.checkout_url, row?.group_url]);
  const roomErr = !room.trim() || parseRoomUrl(room) ? null : "Tem de começar por https:// e ter no máximo 100 caracteres.";
  const replayErr = !replay.trim() || parseRoomUrl(replay, REPLAY_MAX) ? null : `Tem de começar por https:// e ter no máximo ${REPLAY_MAX} caracteres.`;
  const checkoutErr = !checkout.trim() || parseCheckoutUrl(checkout) ? null : "Tem de ser um link do MMpay: https://mmclub.pt/pagar/…";
  const groupErr = !group.trim() || parseWhatsappGroupUrl(group) ? null : "Tem de começar por https://chat.whatsapp.com/";
  const changed = room.trim() !== (row?.room_url ?? "") || replay.trim() !== (row?.replay_url ?? "") || checkout.trim() !== (row?.checkout_url ?? "") || group.trim() !== (row?.group_url ?? "");
  const mut = useMutation({
    mutationFn: () => save({ data: { segment: segment.id, sessionTag: tag, roomUrl: room, replayUrl: replay, checkoutUrl: checkout, groupUrl: group } }),
    onSuccess: () => { toast.success(`Links da ${segment.label} guardados.`); onSaved(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const icon = "h-4 w-4 shrink-0 text-primary";
  return (
    <div className="flex flex-col rounded-xl border border-border p-4">
      <p className="text-base font-semibold">{segment.label}</p>
      <p className="text-sm text-muted-foreground">{segment.range}</p>
      <div className="mb-4 mt-4 grid gap-4">
        <LinkField icon={<Radio className={icon} />} label="Live" when="Antes e durante o workshop" value={room} onChange={setRoom} placeholder="Link normal" error={roomErr} />
        <LinkField icon={<PlayCircle className={icon} />} label="Replay" when="Depois do workshop" value={replay} onChange={setReplay} disabled={replayMissing}
          placeholder={replayMissing ? "Falta correr o SQL" : replayUrlFor(room.trim()) ? "Gravação da live acima" : "Replay normal"} error={replayErr} />
        <LinkField icon={<CreditCard className={icon} />} label="Pagamento" when="Quando as vagas abrem" value={checkout} onChange={setCheckout} disabled={checkoutMissing}
          placeholder={checkoutMissing ? "Falta correr o SQL" : "Pagamento normal"} error={checkoutErr} />
        <LinkField icon={<MessageCircle className={icon} />} label="Grupo de WhatsApp" when="Logo depois da inscrição" value={group} onChange={setGroup} placeholder="Grupo normal da sessão" error={groupErr} />
      </div>
      <Button className="mt-auto w-full" variant={changed ? "default" : "outline"} onClick={() => mut.mutate()} disabled={!changed || !!roomErr || !!replayErr || !!checkoutErr || !!groupErr || mut.isPending}>
        {mut.isPending ? <Loader2 className="animate-spin" /> : "Guardar"}
      </Button>
    </div>
  );
}
