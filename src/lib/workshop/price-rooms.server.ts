/**
 * Sala da NovaWebinar de cada preço do teste (victor, 25/12/2026: "todas elas têm seus links").
 * Ficheiro JSON privado no Storage ({ "149": "https://…" }), como a meta do webinar, para não precisar de migração.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { PRICE_TEST_ROOMS, TEST_PRICES, type TestPrice } from "./price-test";
import { PRICE_ROOM, parsePriceRoom, type SegmentLinkRow } from "./segments";

const BUCKET = "app-settings";
const FILE = "workshop-price-rooms.json";

export type PriceRooms = Record<TestPrice, string | null>;

/** Última leitura boa deste servidor: se o Storage falhar a meio de um envio, não se volta à sala errada. */
let last: PriceRooms | null = null;

/** failed = não se conseguiu ler; as salas devolvidas são as últimas conhecidas ou as do código. */
export async function readPriceRooms(): Promise<{ rooms: PriceRooms; failed: boolean }> {
  try {
    const files = await supabaseAdmin.storage.from(BUCKET).list("", { search: FILE });
    if (files.error) throw files.error;
    if (!files.data?.some((f) => f.name === FILE)) return { rooms: { ...PRICE_TEST_ROOMS }, failed: false };
    const { data, error } = await supabaseAdmin.storage.from(BUCKET).download(FILE);
    if (error || !data) throw error ?? new Error("vazio");
    const saved = JSON.parse(await data.text()) as Record<string, unknown>;
    const rooms = { ...PRICE_TEST_ROOMS };
    for (const p of TEST_PRICES) {
      const v = saved[p];
      if (typeof v === "string") rooms[p] = parsePriceRoom(v) ?? rooms[p];
    }
    last = rooms;
    return { rooms, failed: false };
  } catch (err) {
    console.error("[workshop] salas por preço ilegíveis", (err as Error)?.message?.slice(0, 160));
    return { rooms: last ?? { ...PRICE_TEST_ROOMS }, failed: true };
  }
}

export async function writePriceRooms(rooms: PriceRooms): Promise<void> {
  const { data: bucket } = await supabaseAdmin.storage.getBucket(BUCKET);
  if (!bucket) {
    const { error } = await supabaseAdmin.storage.createBucket(BUCKET, { public: false });
    if (error && !/already exists/i.test(error.message)) throw error;
  }
  const body = new Blob([JSON.stringify(rooms, null, 2)], { type: "application/json" });
  const { error } = await supabaseAdmin.storage.from(BUCKET).upload(FILE, body, { upsert: true, contentType: "application/json", cacheControl: "0" });
  if (error) throw error;
  last = rooms;
}

export function priceRoomRows(rooms: PriceRooms): SegmentLinkRow[] {
  return TEST_PRICES.filter((p) => rooms[p]).map((p) => ({ segment: PRICE_ROOM, session_tag: String(p), room_url: rooms[p], group_url: null }));
}
