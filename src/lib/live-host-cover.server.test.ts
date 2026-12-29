import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import ffmpegStatic from "ffmpeg-static";
import { composeHostCover, HOST_COVER_COUNT } from "./live-host-cover.server";

const hasFfmpeg = Boolean(ffmpegStatic && existsSync(String(ffmpegStatic)));

describe("capa das lives do Victor", () => {
  it("tem 4 fotos x 5 fundos", () => expect(HOST_COVER_COUNT).toBe(20));

  it.skipIf(!hasFfmpeg)("junta a foto ao fundo e cada número dá uma capa diferente", async () => {
    const sizes = new Set<number>();
    for (const v of [0, 5, 10, 19]) {
      const out = await composeHostCover(v);
      expect([out[0], out[1]]).toEqual([0xff, 0xd8]);
      expect(out.length).toBeGreaterThan(100_000);
      sizes.add(out.length);
      if (process.env.COVER_OUT) (await import("node:fs")).writeFileSync(`${process.env.COVER_OUT}/v${v}.jpg`, out);
    }
    expect(sizes.size).toBe(4);
  });
});
