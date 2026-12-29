import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import ffmpegStatic from "ffmpeg-static";
import { buildHostBackgroundPrompt, composeHostCover, dataUrlBytes, HOST_PORTRAIT } from "./live-host-cover.server";

const hasFfmpeg = Boolean(ffmpegStatic && existsSync(String(ffmpegStatic)));

describe("capa das lives do Victor", () => {
  it("o fundo leva o tema da live e nunca pede pessoas nem texto", () => {
    const p = buildHostBackgroundPrompt('Live "Shopify"\n+ Lovable');
    expect(p).toContain("Shopify");
    expect(p).not.toContain('"Shopify"');
    expect(p).toContain("NO people");
  });

  it.skipIf(!hasFfmpeg)("junta a foto real a um fundo da IA e ao fundo de reserva", async () => {
    for (const bg of [null, new Uint8Array(dataUrlBytes(HOST_PORTRAIT))]) {
      for (const pose of bg ? [1] : [0, 1, 2, 3]) {
        const out = await composeHostCover(bg, pose);
        expect([out[0], out[1]]).toEqual([0xff, 0xd8]);
        expect(out.length).toBeGreaterThan(100_000);
        if (process.env.COVER_OUT) (await import("node:fs")).writeFileSync(`${process.env.COVER_OUT}/test-${bg ? "ia" : "res"}-${pose}.jpg`, out);
      }
    }
  });
});
