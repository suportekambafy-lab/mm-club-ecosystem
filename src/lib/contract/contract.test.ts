// @vitest-environment node
import { mkdirSync, writeFileSync } from "fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import {
  contractCode,
  contractTermsSchema,
  contractToken,
  deviceLabel,
  priceLabel,
  signatureSchema,
  signerSchema,
  strokePath,
  whatsappLink,
  type ContractTerms,
  type Signature,
} from "./contract-rules";
import { contractDoc } from "./contract-text";
import { contractPdf } from "./contract-pdf.server";
import { contractEmail } from "./contract-email";

const terms: ContractTerms = {
  product: "MM Club E-commerce",
  totalCents: 99700,
  installments: 3,
  access: "6",
};
const signature: Signature = {
  width: 340,
  height: 190,
  strokes: [
    Array.from(
      { length: 60 },
      (_, i) => [40 + i * 4, 100 + Math.sin(i / 3) * 45 * Math.cos(i / 20)] as [number, number],
    ),
    [
      [60, 140],
      [260, 120],
    ],
  ],
};
const all = (t: ContractTerms) => JSON.stringify(contractDoc(t));

describe("contrato", () => {
  it("aceita só links com o formato certo", () => {
    expect(contractToken.safeParse("exemplo").success).toBe(true);
    expect(contractToken.safeParse("a".repeat(40)).success).toBe(true);
    expect(contractToken.safeParse("a".repeat(39)).success).toBe(false);
  });
  it("pede nome completo e email", () => {
    expect(signerSchema.safeParse({ name: "Ana", email: "ana@x.pt" }).success).toBe(false);
    expect(signerSchema.parse({ name: " Ana Sá ", email: "ANA@x.pt" })).toEqual({
      name: "Ana Sá",
      email: "ana@x.pt",
    });
  });
  it("recusa uma assinatura vazia, um toque ou pontos fora da área", () => {
    expect(signatureSchema.safeParse(signature).success).toBe(true);
    expect(signatureSchema.safeParse({ ...signature, strokes: [] }).success).toBe(false);
    expect(
      signatureSchema.safeParse({
        ...signature,
        strokes: [
          [
            [10, 10],
            [12, 12],
          ],
        ],
      }).success,
    ).toBe(false);
    expect(
      signatureSchema.safeParse({
        ...signature,
        strokes: [
          [
            [10, 10],
            [900, 12],
          ],
        ],
      }).success,
    ).toBe(false);
  });
  it("põe a oferta, o valor e a duração no texto", () => {
    expect(all(terms)).toContain("O acesso dura 6 meses");
    expect(priceLabel(terms).replace(/\s/g, " ")).toBe("997,00 €, em 3 prestações");
    const life = all({ ...terms, installments: 1, access: "vitalicio" });
    expect(life).toContain("não tem data de fim");
    expect(life).not.toContain("As prestações são apenas uma facilidade");
    expect(contractTermsSchema.safeParse({ ...terms, installments: 0 }).success).toBe(false);
  });
  it("cria código, desenho e link de WhatsApp", () => {
    expect(contractCode(new Uint8Array([0, 1, 2, 3, 4, 5, 6]))).toBe("MM-ABCDEFG");
    expect(strokePath([[1, 2]])).toBe("M1 2l0.1 0");
    expect(whatsappLink("912 345 678", "a b")).toBe("https://wa.me/351912345678?text=a%20b");
    expect(whatsappLink("+55 11 91234-5678", "a")).toBe("https://wa.me/5511912345678?text=a");
    expect(whatsappLink(null, "a")).toBe("https://wa.me/?text=a");
    expect(
      deviceLabel(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1) AppleWebKit Version/26.1 Mobile Safari/604.1",
      ),
    ).toBe("iPhone, Safari");
  });
  it("faz o PDF, mesmo com nomes compridos ou noutro alfabeto", async () => {
    const base = {
      code: "MM-ABCDEFG",
      terms,
      doc: contractDoc(terms),
      signature,
      signedAt: "2026-12-31T15:02:50Z",
      ip: "203.0.113.7",
      userAgent: null,
      fingerprint: "ab".repeat(32),
    };
    const pdf = await contractPdf({
      ...base,
      name: "Олена Шевченко da Conceição Gonçalves de Albuquerque e Castro",
      email: `${"comprido".repeat(9)}@exemplo.pt`,
    });
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeLessThanOrEqual(6);
    const plain = await contractPdf({
      ...base,
      name: "Ana Exemplo",
      email: "ana@exemplo.pt",
      sample: true,
    });
    if (process.env.PDF_OUT) {
      mkdirSync(process.env.PDF_OUT, { recursive: true });
      writeFileSync(`${process.env.PDF_OUT}/a.pdf`, plain);
      writeFileSync(`${process.env.PDF_OUT}/b.pdf`, pdf);
    }
  });
  it("escapa o que a pessoa escreve no email", () => {
    const { html } = contractEmail({
      name: "<b>Ana",
      code: "MM-ABCDEFG",
      terms: { ...terms, product: "A & B" },
      signedAt: "2026-12-31T15:02:50Z",
    });
    expect(html).not.toContain("<b>Ana");
    expect(html).toContain("A &amp; B");
  });
});
