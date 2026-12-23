import { ChevronLeft, ChevronRight, ExternalLink, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WORKSHOP_SEGMENTS, resolveLinks, roomOf, type SegmentLinkRow, type WorkshopSegment } from "@/lib/workshop/segments";
import { sessionDayMonth } from "@/lib/workshop/session";

/** As salas de um dia: quantas têm grupo e quantos inscritos vão para cada uma (victor, 23/12/2026). */
export function WorkshopDayRooms({ day, dayName, investments, loading, seats, links, normalGroupUrl, onPrev, onNext, onShowList }: {
  /** AAAA-MM-DD da sessão. */
  day: string;
  dayName: string;
  /** Resposta de cada inscrito desse dia (null = não respondeu). */
  investments: (string | null | undefined)[];
  loading: boolean;
  seats: number;
  links: SegmentLinkRow[];
  /** Grupo normal desse dia, se estiver ligado. */
  normalGroupUrl: string | null;
  onPrev: () => void;
  onNext: () => void;
  onShowList: (room: WorkshopSegment) => void;
}) {
  const total = investments.length;
  const rooms = WORKSHOP_SEGMENTS.map((s) => {
    const inRoom = investments.filter((i) => roomOf(i) === s.id);
    const own = resolveLinks(links, s.id, day).groupUrl;
    // A Sala A é a normal: sem link próprio, usa o grupo normal do dia.
    return { ...s, count: inRoom.length, unanswered: inRoom.filter((i) => !i).length, group: own ?? (s.id === "c" ? normalGroupUrl : null) };
  });
  const open = rooms.filter((r) => r.group).length;

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Salas de {dayName}, {sessionDayMonth(day)}</h2>
          <p className="text-sm text-muted-foreground">
            {loading ? "A carregar…" : `${open} ${open === 1 ? "sala com grupo" : "salas com grupo"} de WhatsApp · ${total} ${total === 1 ? "inscrito" : "inscritos"} para ${seats} vagas`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Dia anterior" onClick={onPrev}><ChevronLeft /></Button>
          <Button variant="outline" size="icon" aria-label="Dia seguinte" onClick={onNext}><ChevronRight /></Button>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {rooms.map((r) => (
          <div key={r.id} className="flex flex-col rounded-xl border border-border p-4">
            <p className="text-base font-semibold">{r.label}</p>
            <p className="text-sm text-muted-foreground">{r.range}</p>
            <p className="mt-3 flex items-baseline gap-2">
              <span className="text-4xl font-bold tabular-nums leading-none">{loading ? "–" : r.count}</span>
              <span className="text-sm text-muted-foreground">{r.count === 1 ? "inscrito" : "inscritos"}</span>
            </p>
            {!loading && r.unanswered > 0 && <p className="mt-1.5 text-xs text-muted-foreground">inclui {r.unanswered} sem resposta ao orçamento</p>}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-4 text-sm">
              <button type="button" onClick={() => onShowList(r.id)} className="inline-flex items-center gap-1.5 text-primary hover:underline"><Users className="h-4 w-4" /> Ver inscritos</button>
              {r.group
                ? <a href={r.group} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-primary hover:underline">Abrir grupo <ExternalLink className="h-3.5 w-3.5" /></a>
                : !loading && <span className="text-amber-600">{r.id !== "c" && normalGroupUrl ? "Sem grupo próprio: vão para o da Sala A" : "Falta o grupo deste dia"}</span>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
