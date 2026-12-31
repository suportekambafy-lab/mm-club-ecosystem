import { describe, expect, it } from "vitest";
import { linkInArea, linkKindOf, validateLinkKind } from "./link-kind";
import { createMmpayLinkSchema, updateMmpayLinkSchema } from "./rules";

const link = { title: "Sinal", amountCents: 5000 };

describe("tipo do link", () => {
  it("é obrigatório ao criar e opcional ao editar um link antigo", () => {
    expect(createMmpayLinkSchema.safeParse(link).success).toBe(false);
    expect(createMmpayLinkSchema.safeParse({ ...link, kind: "outro" }).success).toBe(false);
    expect(createMmpayLinkSchema.safeParse({ ...link, kind: "sinal" }).success).toBe(true);
    expect(updateMmpayLinkSchema.safeParse({ ...link, id: crypto.randomUUID() }).success).toBe(true);
  });
  it("um sinal é um pagamento único e não vende acesso vitalício", () => {
    expect(validateLinkKind("sinal", { subscription: true, bumpLifetime: false })).toMatch(/pagamento único/);
    expect(validateLinkKind("sinal", { subscription: false, bumpLifetime: true })).toMatch(/nunca dá acesso/);
    expect(validateLinkKind("sinal", { subscription: false, bumpLifetime: false })).toBeNull();
    expect(validateLinkKind("webinar", { subscription: true, bumpLifetime: true })).toBeNull();
  });
  it("cada secção vê os seus links e os sinais", () => {
    const seen = (area: "comercial" | "webinar") => (["comercial", "webinar", "sinal", null] as const).filter((k) => linkInArea(k, area));
    expect(seen("comercial")).toEqual(["comercial", "sinal", null]);
    expect(seen("webinar")).toEqual(["webinar", "sinal"]);
  });
  it("links antigos não têm tipo", () => {
    expect(linkKindOf({})).toBeNull();
    expect(linkKindOf({ link_kind: "sinal" })).toBe("sinal");
  });
});
