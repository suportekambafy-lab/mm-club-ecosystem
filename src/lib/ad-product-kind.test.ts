import { describe, expect, it } from "vitest";
import { adChoreography, adDetailPrompt, adModelShotPrompt, guessProductKind } from "./ad-product-kind";
import { parseKind } from "./ad-kind-vision.server";

describe("tipo de produto do anúncio", () => {
  it("adivinha pelo nome e tipo da loja", () => {
    expect(guessProductKind("Mocassins em camurça Pinolli")).toBe("footwear");
    expect(guessProductKind("Classic Suede Trainers")).toBe("footwear");
    expect(guessProductKind("Ténis brancos", null)).toBe("footwear");
    expect(guessProductKind("Mid", "Shoes")).toBe("footwear");
    expect(guessProductKind("Calças Tech Stretch")).toBe("bottoms");
    expect(guessProductKind("Slim Jeans")).toBe("bottoms");
    expect(guessProductKind("Mala de couro")).toBe("bag");
    expect(guessProductKind("Relógio Prata")).toBe("accessory");
    expect(guessProductKind("Camisola de malha", "Knitwear")).toBe("clothing");
    expect(guessProductKind("Blazer de linho")).toBe("clothing");
    expect(guessProductKind("Produto", "", "/products/chelsea-boot-black")).toBe("footwear");
  });

  it("calçado é filmado à altura dos pés, sem rosto", () => {
    const p = adChoreography("footwear", "no_face", 42);
    expect(p).toMatch(/ankle height/);
    expect(p).toMatch(/No upper body, no face/);
    expect(adModelShotPrompt("footwear", "Preto", false, 42)).toMatch(/lower legs and feet/);
    expect(adDetailPrompt("footwear", 42)).toMatch(/shoe/);
  });

  it("a mesma semente dá a mesma coreografia; sementes diferentes variam", () => {
    expect(adChoreography("clothing", "no_face", 7)).toBe(adChoreography("clothing", "no_face", 7));
    const all = new Set(Array.from({ length: 30 }, (_, i) => adChoreography("clothing", "no_face", i + 1)));
    expect(all.size).toBeGreaterThan(20);
  });

  it("lê a resposta do modelo de visão", () => {
    expect(parseKind('{"kind":"footwear"}')).toBe("footwear");
    expect(parseKind("```json\n{\"kind\":\"bag\"}\n```")).toBe("bag");
    expect(parseKind('{"kind":"car"}')).toBeNull();
  });
});
