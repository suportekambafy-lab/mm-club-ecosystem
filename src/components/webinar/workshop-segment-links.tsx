import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminSaveSegmentLinks } from "@/lib/workshop/workshop.functions";
import { ALL_SESSIONS, WORKSHOP_SEGMENTS, parseRoomUrl, type SegmentLinkRow, type WorkshopSegment } from "@/lib/workshop/segments";
import { parseWhatsappGroupUrl, sessionDayMonth } from "@/lib/workshop/session";

/** Link da live e do grupo de WhatsApp para cada grupo de investimento (victor, 22/12/2026). */
export function WorkshopSegmentLinks({ links, missing, nextDate, onSaved }: { links: SegmentLinkRow[]; missing: boolean; nextDate: string; onSaved: () => void }) {
  const [scope, setScope] = useState<"all" | "day">("all");
  const [date, setDate] = useState(nextDate);
  const tag = scope === "all" ? ALL_SESSIONS : sessionDayMonth(date);

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="font-semibold">Links por investimento</h2>
          <p className="mt-1 text-sm text-muted-foreground">Depois da inscrição, a pessoa diz quanto pode investir e recebe os links do grupo dela nos emails, nos SMS e na página de confirmação. Campo vazio = link normal.</p>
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
            <SegmentCard key={`${s.id}-${tag}`} segment={s} tag={tag} row={links.find((l) => l.segment === s.id && l.session_tag === tag)} onSaved={onSaved} />
          ))}
        </div>
      )}
    </section>
  );
}

function SegmentCard({ segment, tag, row, onSaved }: { segment: { id: WorkshopSegment; label: string; range: string }; tag: string; row?: SegmentLinkRow; onSaved: () => void }) {
  const save = useServerFn(adminSaveSegmentLinks);
  const [room, setRoom] = useState(row?.room_url ?? "");
  const [group, setGroup] = useState(row?.group_url ?? "");
  useEffect(() => { setRoom(row?.room_url ?? ""); setGroup(row?.group_url ?? ""); }, [row?.room_url, row?.group_url]);
  const roomOk = !room.trim() || !!parseRoomUrl(room);
  const groupOk = !group.trim() || !!parseWhatsappGroupUrl(group);
  const changed = room.trim() !== (row?.room_url ?? "") || group.trim() !== (row?.group_url ?? "");
  const mut = useMutation({
    mutationFn: () => save({ data: { segment: segment.id, sessionTag: tag, roomUrl: room, groupUrl: group } }),
    onSuccess: () => { toast.success(`Links do grupo ${segment.label} guardados.`); onSaved(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="rounded-xl border border-border p-4">
      <p className="font-semibold">{segment.label}</p>
      <p className="text-xs text-muted-foreground">{segment.range}</p>
      <label className="mt-3 block text-sm">
        <span className="text-muted-foreground">Link da live</span>
        <Input className="mt-1" value={room} onChange={(e) => setRoom(e.target.value)} placeholder="Link normal" aria-invalid={!roomOk} />
      </label>
      {!roomOk && <p className="mt-1 text-xs text-destructive">Tem de começar por https:// e ter no máximo 100 caracteres.</p>}
      <label className="mt-3 block text-sm">
        <span className="text-muted-foreground">Grupo de WhatsApp</span>
        <Input className="mt-1" value={group} onChange={(e) => setGroup(e.target.value)} placeholder="Grupo normal da sessão" aria-invalid={!groupOk} />
      </label>
      {!groupOk && <p className="mt-1 text-xs text-destructive">Tem de começar por https://chat.whatsapp.com/</p>}
      <Button className="mt-3 w-full" variant="outline" onClick={() => mut.mutate()} disabled={!changed || !roomOk || !groupOk || mut.isPending}>
        {mut.isPending ? <Loader2 className="animate-spin" /> : "Guardar"}
      </Button>
    </div>
  );
}
