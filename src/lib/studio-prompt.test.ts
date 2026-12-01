import { describe, expect, it } from "vitest";
import { buildImagePrompt, buildVideoPrompt, IMAGE_VARIATIONS } from "./studio-prompt";

// Palavras de publicidade que empurram os modelos para o aspeto "IA" (brilho, pele de plástico).
const AI_LOOK_WORDS =
  /high-conversion|thumb-stop|aspirational|flawless|4k|retouched skin|vogue|AIDA|speed-ramp/i;

describe("studio prompts (realismo)", () => {
  it("image prompt uses photographic language, not ad jargon", () => {
    const p = buildImagePrompt({
      style: "luxo",
      format: "ig_story",
      scene: "lifestyle",
      people: "woman",
      hook: "aspiration",
      brand: { brand_name: "X", colors: ["#000"] },
      product: { name: "Sérum" },
    });
    expect(p).not.toMatch(AI_LOOK_WORDS);
    expect(p).toMatch(/real, unretouched photograph/);
    expect(p).toMatch(/pores/);
  });

  it("each photo of a batch gets a different framing", () => {
    expect(new Set(IMAGE_VARIATIONS).size).toBe(IMAGE_VARIATIONS.length);
    expect(IMAGE_VARIATIONS.length).toBeGreaterThanOrEqual(4);
  });

  it("video prompt asks for one continuous shot with the product from the first frame", () => {
    const p = buildVideoPrompt({
      style: "ugc",
      format: "reels",
      duration: 8,
      objective: "show the product",
      people: "woman",
      brand: null,
      product: { name: "Sérum" },
    });
    expect(p).not.toMatch(AI_LOOK_WORDS);
    expect(p).toMatch(/ONE continuous shot/);
    expect(p).toMatch(/very first frame/);
    expect(p).not.toMatch(/motivated cuts|Storyboard/);
  });
});
