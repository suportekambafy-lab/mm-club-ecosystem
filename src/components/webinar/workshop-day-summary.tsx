import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { testPriceFor } from "@/lib/workshop/price-test";
import { WORKSHOP_SEGMENTS, resolveLinks, testRoomFor, type SegmentLinkRow } from "@/lib/workshop/segments";
import { sessionDayMonth } from "@/lib/workshop/session";

const linkClass = "inline-flex items-center gap-1.5 text-primary hover:underline";

/** O workshop de um dia: uma só sala para todos os inscritos, a do preço desse dia (victor, 25/12/2026). */
export function WorkshopDaySummary({ day, dayName, total, attended, paid, loading, seats, links, groupUrl, onPrev, onNext }: {
  /** AAAA-MM-DD da sessão. */
  day: string;
  dayName: string;
  total: number;
  attended: number;
  paid: number;
  loading: boolean;
  seats: number;
  links: SegmentLinkRow[];
  /** Grupo de WhatsApp desse dia, se estiver ligado. */
  groupUrl: string | null;
  onPrev: () => void;
  onNext: () => void;
}) {
  const price = testPriceFor(day);
  // A sala que recebe quem não respondeu ao orçamento: a do preço do dia ou, sem ela, a normal.
  const room = resolveLinks(links, null, day).roomUrl;
  const missingRoom = !!price && !testRoomFor(links, day);
  // Links antigos por orçamento que ainda valem neste dia: enquanto existirem, têm de se ver aqui.
  const own = WORKSHOP_SEGMENTS.map((s) => ({ ...s, ...resolveLinks(links, s.id, day) }));
  const otherGroups = own.filter((s) => s.groupUrl && s.groupUrl !== groupUrl);
  const otherRooms = own.filter((s) => s.roomUrl !== room);
  const stats = [
    { label: `inscritos para ${seats} vagas`, value: total },
    { label: "participaram", value: attended },
    { label: "pagaram", value: paid },
  ];

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Workshop de {dayName}, {sessionDayMonth(day)}</h2>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Dia anterior" onClick={onPrev}><ChevronLeft /></Button>
          <Button variant="outline" size="icon" aria-label="Dia seguinte" onClick={onNext}><ChevronRight /></Button>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col-reverse justify-end">
            <dt className="mt-1 text-sm text-muted-foreground">{s.label}</dt>
            <dd className="text-3xl font-bold tabular-nums leading-none sm:text-4xl">{loading ? "–" : s.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border pt-4 text-sm">
        {price && <span>Preço deste dia: <strong>{price} €</strong></span>}
        <a href={room} target="_blank" rel="noreferrer" className={linkClass}>Abrir sala <ExternalLink className="h-3.5 w-3.5" /></a>
        {groupUrl
          ? <a href={groupUrl} target="_blank" rel="noreferrer" className={linkClass}>Abrir grupo de WhatsApp <ExternalLink className="h-3.5 w-3.5" /></a>
          : !loading && <span className="text-amber-600">Falta o grupo de WhatsApp deste dia</span>}
      </div>
      {missingRoom && !loading && <p className="mt-3 text-sm text-amber-600">Falta a sala de {price} €. Sem ela, os inscritos deste dia recebem a sala normal.</p>}
      {otherGroups.length > 0 && (
        <p className="mt-3 text-sm text-muted-foreground">
          Neste dia ainda há grupos separados por orçamento:{" "}
          {otherGroups.map((g, i) => <span key={g.id}>{i > 0 && ", "}<a href={g.groupUrl!} target="_blank" rel="noreferrer" className="text-primary hover:underline">{g.range.charAt(0).toLowerCase() + g.range.slice(1)}</a></span>)}.
        </p>
      )}
      {otherRooms.length > 0 && <p className="mt-3 text-sm text-amber-600">Atenção: parte dos inscritos deste dia ainda recebe o link de outra sala.</p>}
    </section>
  );
}
