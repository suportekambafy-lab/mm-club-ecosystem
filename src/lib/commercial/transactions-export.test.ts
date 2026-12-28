import { describe, expect, it } from "vitest";
import type { CommercialTransaction } from "./transactions.functions";
import { filterTransactions, transactionsCsv, type TransactionFilters } from "./transactions-export";

const tx = (o: Partial<CommercialTransaction>): CommercialTransaction => ({ id: "mmpay:1", source: "MMpay", amountCents: 29700, currency: "eur", status: "paid", date: "2026-12-01T00:30:00.000Z", buyer: "Ana Silva", email: "ana@exemplo.pt", method: "klarna", product: "MM Club", phone: "912345678", country: null, city: null, createdAt: "2026-12-01T00:30:00.000Z", paidAt: null, channel: null, seller: null, reference: "vvo_1", linkCode: null, installment: null, leadId: null, leadStatus: null, commercial: false, failureReason: null, failureCode: null, ...o });
const all: TransactionFilters = { q: "", status: "all", pay: "all", area: "all", onlyLeads: false };
const line = (o: Partial<CommercialTransaction>) => transactionsCsv([tx(o)]).split("\r\n")[1].split(";");

describe("exportar transações", () => {
  it("exporta só o que está filtrado", () => {
    const rows = [tx({ id: "a" }), tx({ id: "b", status: "failed" }), tx({ id: "c", commercial: true, buyer: "Rui", leadId: "l" })];
    const ids = (f: Partial<TransactionFilters>) => filterTransactions(rows, { ...all, ...f }).map(r => r.id);
    expect(ids({})).toEqual(["a", "b", "c"]);
    expect(ids({ pay: "paid" })).toEqual(["a", "c"]);
    expect(ids({ status: "failed" })).toEqual(["b"]);
    expect(ids({ area: "webinar" })).toEqual(["a", "b"]);
    expect(ids({ onlyLeads: true })).toEqual(["c"]);
    expect(ids({ q: "RUI" })).toEqual(["c"]);
  });

  it("escreve data de Lisboa, valor com vírgula e telefone legível", () => {
    const c = line({ date: "2026-07-01T23:30:00.000Z" });
    expect(c.slice(0, 6)).toEqual(["02/07/2026", "00:30", "Ana Silva", "ana@exemplo.pt", "(+351) 912 345 678", "Portugal"]);
    expect(c.slice(9, 13)).toEqual(["Klarna", "297,00", "EUR", "Pago"]);
  });

  it("não deixa o nome do cliente virar fórmula nem o Excel arredondar a referência", () => {
    expect(line({ buyer: "=HYPERLINK(1)" })[2]).toBe("'=HYPERLINK(1)");
    expect(line({ reference: "1234567890123456" })[17]).toBe("vvo_1234567890123456");
  });
});
