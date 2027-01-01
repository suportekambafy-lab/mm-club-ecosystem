import { expect, it } from "vitest";
import { rankChunks, searchWords } from "./lesson-keyword-search.server";

it("keeps the meaningful words, without accents", () => {
  expect(searchWords("Como é que faço tráfego pago para a minha loja?")).toEqual(["trafego", "pago", "loja"]);
});

it("puts the excerpt with the rarest matching words first", () => {
  const chunks = [{ content: "A loja e a loja" }, { content: "Tráfego pago na loja" }, { content: "Mentalidade" }];
  expect(rankChunks(chunks, ["trafego", "loja"], 5).map((c) => c.content)).toEqual(["Tráfego pago na loja", "A loja e a loja"]);
});
