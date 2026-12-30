import { z } from "zod";
import { MAP_H, MAP_W } from "./map";
import { STATUS_MESSAGE_MAX, STATUSES } from "./rules";

/** Nome do canal privado; as regras de quem entra estão na base (migração 0063). */
export const OFFICE_CHANNEL = "mm-office";

/* Tudo o que chega pela rede é verificado: uma mensagem estragada é ignorada, nunca parte o ecrã. */
const x = z.number().min(0).max(MAP_W),
  y = z.number().min(0).max(MAP_H);
const id = z.string().min(1).max(64),
  zone = z
    .string()
    .max(20)
    .regex(/^[a-z0-9]+$/),
  dir = z.enum(["down", "up", "left", "right"]),
  sign = z.number().int().min(-1).max(1);
const stop = z.object({ k: z.literal("stop"), x, y, dir, sit: z.boolean() });
export const moveSchema = z.discriminatedUnion("k", [
  z.object({
    k: z.literal("path"),
    x,
    y,
    path: z.array(z.object({ x, y })).min(1).max(400),
    sit: z.boolean(),
  }),
  z.object({ k: z.literal("go"), x, y, vx: sign, vy: sign }),
  stop,
]);
export const stateSchema = z.object({
  session: id,
  since: z.number(),
  /** Sobe a cada coisa que envio: distingue o novo do atrasado. */
  n: z.number(),
  name: z.string().max(120),
  title: z.string().max(80),
  look: z.unknown(),
  status: z.enum(STATUSES),
  message: z.string().max(STATUS_MESSAGE_MAX),
  mic: z.boolean(),
  cam: z.boolean(),
  screen: z.boolean(),
  hand: z.boolean(),
  at: stop,
  walking: z.boolean(),
});
export type OfficeState = z.infer<typeof stateSchema>;

const from = id;
export const eventSchemas = {
  /** Como estou agora. Vai por mensagem porque a presença do Supabase só aguenta 5 mudanças em 30 segundos. */
  state: z.object({ from, state: stateSchema }),
  move: z.object({ from, n: z.number(), move: moveSchema }),
  react: z.object({ from, emoji: z.string().min(1).max(8) }),
  bell: z.object({ from }),
  chat: z.object({ from, id, channel: zone, text: z.string().min(1).max(400), at: z.string() }),
  /** A mesma pessoa abriu o escritório noutra janela: a anterior sai. */
  takeover: z.object({ from, session: id }),
  lock: z.object({ from, zone, locked: z.boolean() }),
  /** O Meet desta sala mudou: cada um vai buscá-lo à base, que confirma quem o pode ver. */
  meet: z.object({ from, zone }),
  knock: z.object({ from, zone }),
  answer: z.object({ from, to: id, zone, ok: z.boolean() }),
  call: z.object({ from, to: id }),
  callAnswer: z.object({ from, to: id, ok: z.boolean() }),
  /** Avisos para dois navegadores ligarem a voz um ao outro. */
  rtc: z.object({
    from,
    to: id,
    sid: id,
    kind: z.enum(["offer", "answer", "ice", "bye"]),
    sdp: z.string().max(60_000).optional(),
    ice: z.array(z.record(z.string(), z.unknown())).max(60).optional(),
  }),
  /** Houve uma venda. Sem valores: os euros nunca passam por aqui. */
  sale: z.object({ from, id: z.string().max(80) }),
} as const;
export type OfficeEvent = keyof typeof eventSchemas;
export type OfficePayload<E extends OfficeEvent> = z.infer<(typeof eventSchemas)[E]>;

/** Uma pessoa com o escritório aberto em duas janelas conta uma vez: vale a mais recente. */
export function latestState(metas: readonly unknown[]): OfficeState | null {
  let best: OfficeState | null = null;
  for (const m of metas) {
    const s = stateSchema.safeParse(m);
    if (!s.success) continue;
    const d = s.data;
    if (!best || d.since > best.since || (d.since === best.since && d.n > best.n)) best = d;
  }
  return best;
}
