import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PRICE_TEST_DAYS, TEST_PRICES, type TestPrice } from "@/lib/workshop/price-test";
import { parsePriceRoom, priceReplayUrl } from "@/lib/workshop/segments";
import { sessionDayMonth } from "@/lib/workshop/session";
import { adminSavePriceRooms } from "@/lib/workshop/workshop.functions";

type Rooms = Record<TestPrice, string>;

/** Onde o victor cola o link da sala de cada preço do teste (25/12/2026). */
export function WorkshopPriceRooms({ rooms, failed, today }: { rooms: Rooms; failed: boolean; today: string }) {
  const qc = useQueryClient();
  const save = useServerFn(adminSavePriceRooms);
  const [edits, setEdits] = useState<Partial<Record<TestPrice, string>>>({});
  const value = (p: TestPrice) => edits[p] ?? rooms[p];
  const bad = (p: TestPrice) => !parsePriceRoom(value(p));
  const changed = TEST_PRICES.some((p) => value(p).trim() !== rooms[p]);
  const mut = useMutation({
    mutationFn: () => save({ data: { 149: value(149), 197: value(197), 297: value(297), 497: value(497) } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["workshop-admin"] });
      setEdits({});
      toast.success("Salas guardadas");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <section className="rounded-2xl border border-border bg-card p-5">
      <h2 className="font-semibold">Sala de cada preço</h2>
      <p className="mt-1 text-sm text-muted-foreground">Para mudar uma sala, cola aqui o link novo. Em cada dia, os emails, o SMS e a gravação levam a sala do preço desse dia.</p>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {TEST_PRICES.map((p) => {
          const next = Object.keys(PRICE_TEST_DAYS).filter((d) => PRICE_TEST_DAYS[d] === p && d >= today).sort()[0];
          const url = parsePriceRoom(value(p));
          return (
            <div key={p} className="min-w-0">
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor={`ws-room-${p}`} className="text-sm font-medium">{p} €{next && <span className="ml-2 font-normal text-muted-foreground">{next === today ? "hoje" : `próximo: ${sessionDayMonth(next)}`}</span>}</label>
                {url && (
                  <span className="flex shrink-0 items-center gap-4 text-sm">
                    <a href={url} target="_blank" rel="noreferrer" aria-label={`Abrir a sala de ${p} €`} className="inline-flex items-center gap-1.5 text-primary hover:underline">Sala <ExternalLink className="h-3.5 w-3.5" /></a>
                    <a href={priceReplayUrl(url)} target="_blank" rel="noreferrer" aria-label={`Abrir a gravação de ${p} €`} className="inline-flex items-center gap-1.5 text-primary hover:underline">Gravação <ExternalLink className="h-3.5 w-3.5" /></a>
                  </span>
                )}
              </div>
              <Input id={`ws-room-${p}`} className="mt-1.5" inputMode="url" value={value(p)} onChange={(e) => setEdits((v) => ({ ...v, [p]: e.target.value }))} placeholder="https://www.globalstream.live/w/…" aria-invalid={bad(p)} />
              {bad(p) && <p className="mt-1 text-xs text-destructive">O link tem de ser assim: https://www.globalstream.live/w/nome-da-sala</p>}
            </div>
          );
        })}
      </div>
      {failed && <p className="mt-3 text-sm text-amber-600">Não consegui ler as salas guardadas. Atualiza a página antes de mudar.</p>}
      <Button className="mt-4" onClick={() => mut.mutate()} disabled={!changed || failed || mut.isPending || TEST_PRICES.some(bad)}>{mut.isPending ? <Loader2 className="animate-spin" /> : "Guardar salas"}</Button>
    </section>
  );
}
