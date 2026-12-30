import { beforeEach, describe, expect, it, vi } from "vitest";

const files = new Map<string, Blob>();
let down = false;
const bucket = {
  list: async () => (down ? { data: null, error: { message: "rede" } } : { data: [...files.keys()].map((name) => ({ name })), error: null }),
  download: async (name: string) => ({ data: files.get(name) ?? null, error: null }),
  upload: async (name: string, body: Blob) => { files.set(name, body); return { error: null }; },
};
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { storage: { getBucket: async () => ({ data: {} }), from: () => bucket } },
}));

import { priceRoomRows, readPriceRooms, writePriceRooms } from "./price-rooms.server";
import { PRICE_TEST_ROOMS } from "./price-test";
import { resolveLinks } from "./segments";

const room = "https://www.globalstream.live/w/sala-149";

describe("salas por preço guardadas", () => {
  beforeEach(() => { down = false; });
  it("sem ficheiro usa as do código; depois de guardar, o dia leva a sala guardada", async () => {
    expect(await readPriceRooms()).toEqual({ rooms: PRICE_TEST_ROOMS, failed: false });
    await writePriceRooms({ ...PRICE_TEST_ROOMS, 149: room });
    const { rooms, failed } = await readPriceRooms();
    expect(failed).toBe(false);
    expect(resolveLinks(priceRoomRows(rooms), null, "2026-12-25").roomUrl).toBe(room);
  });
  it("se o Storage falhar, ficam as últimas salas lidas e avisa", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    down = true;
    expect(await readPriceRooms()).toMatchObject({ failed: true, rooms: { 149: room } });
  });
});
