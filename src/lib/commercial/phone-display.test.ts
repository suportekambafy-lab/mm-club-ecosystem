import { describe, expect, it } from "vitest";
import { toInternationalPhone } from "./phone-display";

describe("toInternationalPhone", () => {
  it("vazio", () => {
    expect(toInternationalPhone(null)).toBeNull();
    expect(toInternationalPhone("  ")).toBeNull();
  });
  it("com indicativo e espaço (checkout)", () =>
    expect(toInternationalPhone("+351 912345678")).toEqual({
      e164: "+351912345678",
      label: "+351 912 345 678",
      guessed: false,
    }));
  it("com 00", () => expect(toInternationalPhone("00351 912 345 678")?.e164).toBe("+351912345678"));
  it("Brasil com +", () =>
    expect(toInternationalPhone("+55 11 91234-5678")?.e164).toBe("+5511912345678"));
  it("Portugal sem indicativo", () =>
    expect(toInternationalPhone("912 345 678")).toMatchObject({
      e164: "+351912345678",
      guessed: true,
    }));
  it("Brasil sem indicativo", () =>
    expect(toInternationalPhone("(11) 91234-5678")?.e164).toBe("+5511912345678"));
  it("indicativo sem +", () =>
    expect(toInternationalPhone("351912345678")?.e164).toBe("+351912345678"));
  it("não adivinha o que não sabe", () =>
    expect(toInternationalPhone("612345678")).toMatchObject({ e164: null }));
  it("curto demais", () => expect(toInternationalPhone("12345")).toBeNull());
});
