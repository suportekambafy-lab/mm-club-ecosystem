/** Contratos com assinatura: criar o link, mostrar, assinar e enviar. Quem chama confirma a permissão da equipa. */
import { createHash, randomBytes } from "crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { SAMPLE_TOKEN, contractCode, type ContractTerms, type Signature } from "./contract-rules";
import { contractDoc, type ContractDoc } from "./contract-text";
import type { SignedContract } from "./contract-pdf.server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a tabela ainda não está nos tipos gerados
const db = supabaseAdmin as any;
const TABLE = "member_contracts";

export type ContractRow = {
  id: string;
  token: string;
  code: string;
  sale_kind: "mmpay" | "lead";
  sale_id: string;
  name: string;
  email: string;
  phone: string | null;
  terms: ContractTerms;
  created_by: string;
  created_at: string;
  opened_at: string | null;
  signed_at: string | null;
  signed_doc: ContractDoc | null;
  signature: Signature | null;
  signer_ip: string | null;
  signer_agent: string | null;
  fingerprint: string | null;
  emailed_at: string | null;
};
type DbError = { code?: string; message?: string } | null;

function check(error: DbError, message: string) {
  if (!error) return;
  if (error.code === "42P01" || error.code === "PGRST205")
    throw new Error("Os contratos ainda não estão ativos na base de dados.");
  console.error("[contrato]", error.code, error.message);
  throw new Error(message);
}
const sha = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
/** Identifica as condições e o texto que a pessoa tem à frente: se mudarem antes de assinar, tem de os ver outra vez. */
export const versionOf = (terms: ContractTerms) => sha([terms, contractDoc(terms)]).slice(0, 24);

const SAMPLE_TERMS: ContractTerms = {
  product: "MM Club E-commerce",
  totalCents: 99700,
  installments: 3,
  access: "6",
};

async function one(column: "token" | "id", value: string): Promise<ContractRow | null> {
  const { data, error } = await db.from(TABLE).select("*").eq(column, value).maybeSingle();
  check(error, "Não foi possível abrir o contrato.");
  return data;
}

/* ---------------------------------- cliente ---------------------------------- */

export async function openContract(token: string) {
  if (token === SAMPLE_TOKEN)
    return {
      found: true as const,
      signed: null,
      code: "MM-EXEMPLO",
      name: "",
      email: "",
      terms: SAMPLE_TERMS,
      doc: contractDoc(SAMPLE_TERMS),
      version: versionOf(SAMPLE_TERMS),
    };
  const row = await one("token", token);
  if (!row) return { found: false as const };
  if (!row.opened_at)
    await db
      .from(TABLE)
      .update({ opened_at: new Date().toISOString() })
      .eq("id", row.id)
      .is("signed_at", null);
  return {
    found: true as const,
    signed: row.signed_at ? { at: row.signed_at, emailed: Boolean(row.emailed_at) } : null,
    code: row.code,
    name: row.name,
    email: row.email,
    terms: row.terms,
    doc: row.signed_doc ?? contractDoc(row.terms),
    version: versionOf(row.terms),
  };
}

export async function signContract(input: {
  token: string;
  version: string;
  name: string;
  email: string;
  signature: Signature;
  ip: string | null;
  userAgent: string | null;
}): Promise<{ emailed: boolean }> {
  const row = await one("token", input.token);
  if (!row) throw new Error("Este link já não é válido. Pede um novo à equipa.");
  if (row.signed_at) throw new Error("Este contrato já está assinado.");
  if (versionOf(row.terms) !== input.version)
    throw new Error("O contrato foi atualizado. Recarrega a página para veres a nova versão.");
  const signedAt = new Date().toISOString();
  const doc = contractDoc(row.terms);
  const signed = {
    name: input.name,
    email: input.email,
    signed_at: signedAt,
    signed_doc: doc,
    signature: input.signature,
    signer_ip: input.ip,
    signer_agent: input.userAgent?.slice(0, 400) ?? null,
    fingerprint: sha([
      row.code,
      row.terms,
      doc,
      input.name,
      input.email,
      input.signature,
      signedAt,
    ]),
  };
  // Só assina uma vez, e só com as condições que a pessoa viu, mesmo que o closer as mude neste instante.
  const { data, error } = await db
    .from(TABLE)
    .update(signed)
    .eq("id", row.id)
    .is("signed_at", null)
    .eq("terms", JSON.stringify(row.terms))
    .select("*")
    .maybeSingle();
  check(error, "Não foi possível guardar a assinatura. Tenta outra vez.");
  if (!data) throw new Error("O contrato mudou entretanto. Recarrega a página.");
  // A assinatura já está guardada: se o email falhar, a pessoa descarrega aqui e a equipa pode reenviar.
  const emailed = await emailContract(data).catch((e) => {
    console.error("[contrato] email", row.code, e instanceof Error ? e.message : e);
    return false;
  });
  return { emailed };
}

/* ---------------------------------- PDF e email ---------------------------------- */

function signedOf(row: ContractRow): SignedContract {
  if (!row.signed_at || !row.signed_doc || !row.signature || !row.fingerprint)
    throw new Error("Este contrato ainda não está assinado.");
  return {
    code: row.code,
    terms: row.terms,
    doc: row.signed_doc,
    name: row.name,
    email: row.email,
    signature: row.signature,
    signedAt: row.signed_at,
    ip: row.signer_ip,
    userAgent: row.signer_agent,
    fingerprint: row.fingerprint,
  };
}

async function pdfFile(c: SignedContract) {
  const { contractPdf, contractPdfName } = await import("./contract-pdf.server");
  return {
    filename: contractPdfName(c),
    base64: Buffer.from(await contractPdf(c)).toString("base64"),
  };
}

export async function pdfByToken(token: string) {
  const row = await one("token", token);
  if (!row) throw new Error("Contrato não encontrado.");
  return pdfFile(signedOf(row));
}
export async function pdfById(id: string) {
  const row = await one("id", id);
  if (!row) throw new Error("Contrato não encontrado.");
  return pdfFile(signedOf(row));
}

/** Exemplo: o PDF sai marcado "sem valor" e nada fica guardado. */
export async function samplePdf(input: { name: string; email: string; signature: Signature }) {
  const signedAt = new Date().toISOString();
  const doc = contractDoc(SAMPLE_TERMS);
  return pdfFile({
    ...input,
    code: "MM-EXEMPLO",
    terms: SAMPLE_TERMS,
    doc,
    signedAt,
    ip: null,
    userAgent: null,
    fingerprint: sha([doc, input, signedAt]),
    sample: true,
  });
}

async function emailContract(row: ContractRow): Promise<boolean> {
  const c = signedOf(row);
  const [{ sendEmail }, { contractEmail }, pdf] = await Promise.all([
    import("@/lib/email.server"),
    import("./contract-email"),
    pdfFile(c),
  ]);
  const result = await sendEmail({
    to: c.email,
    ...contractEmail(c),
    kind: "member_contract",
    // Único por envio: a equipa pode reenviar o mesmo contrato.
    ref: `${c.code}|${randomBytes(4).toString("hex")}`,
    attachments: [{ filename: pdf.filename, content: pdf.base64, content_type: "application/pdf" }],
    // Só sai depois de a pessoa assinar, ou quando a equipa carrega em reenviar, e só para quem assinou.
    deliverInSafeMode: true,
  });
  if (!result.sent) return false;
  await db.from(TABLE).update({ emailed_at: new Date().toISOString() }).eq("id", row.id);
  return true;
}

export async function resendContract(id: string): Promise<{ email: string }> {
  const row = await one("id", id);
  if (!row) throw new Error("Contrato não encontrado.");
  if (row.emailed_at && Date.now() - Date.parse(row.emailed_at) < 60_000)
    throw new Error("O email acabou de sair. Espera um minuto antes de reenviar.");
  if (!(await emailContract(row))) throw new Error("O email não saiu. Tenta outra vez.");
  return { email: row.email };
}

/* ---------------------------------- Comercial ---------------------------------- */

/** O que a equipa vê: nunca a assinatura, o IP nem o texto guardado. */
const STAFF_COLS =
  "id, token, code, sale_kind, sale_id, name, email, phone, terms, created_by, created_at, opened_at, signed_at, emailed_at";
export type StaffContract = Pick<
  ContractRow,
  | "id"
  | "token"
  | "code"
  | "sale_kind"
  | "sale_id"
  | "name"
  | "email"
  | "phone"
  | "terms"
  | "created_by"
  | "created_at"
  | "opened_at"
  | "signed_at"
  | "emailed_at"
>;

export async function contractOfSale(kind: string, id: string): Promise<StaffContract | null> {
  const { data, error } = await db
    .from(TABLE)
    .select(STAFF_COLS)
    .eq("sale_kind", kind)
    .eq("sale_id", id)
    .maybeSingle();
  check(error, "Não foi possível ver o contrato desta venda.");
  return data;
}

export async function saveContract(input: {
  userId: string;
  kind: "mmpay" | "lead";
  saleId: string;
  name: string;
  email: string;
  phone: string | null;
  terms: ContractTerms;
}): Promise<StaffContract> {
  const { kind, saleId, userId } = input;
  const { data: sale } =
    kind === "mmpay"
      ? await db
          .from("mmpay_payments")
          .select("id")
          .eq("id", saleId)
          .eq("status", "paid")
          .maybeSingle()
      : await db.from("leads").select("id").eq("id", saleId).eq("status", "fechou").maybeSingle();
  if (!sale) throw new Error("Esta venda ainda não está paga ou fechada.");
  const fields = { name: input.name, email: input.email, phone: input.phone, terms: input.terms };
  const current = await contractOfSale(kind, saleId);
  if (!current) {
    const { data, error } = await db
      .from(TABLE)
      .insert({
        ...fields,
        sale_kind: kind,
        sale_id: saleId,
        created_by: userId,
        token: randomBytes(20).toString("hex"),
        code: contractCode(randomBytes(7)),
      })
      .select(STAFF_COLS)
      .single();
    if (error?.code === "23505")
      throw new Error(
        "Outra pessoa acabou de criar este contrato. Fecha e abre a venda outra vez.",
      );
    check(error, "Não foi possível criar o contrato.");
    return data;
  }
  // Por assinar: corrige-se no mesmo link. Assinado: fica como está.
  const { data, error } = await db
    .from(TABLE)
    .update(fields)
    .eq("id", current.id)
    .is("signed_at", null)
    .select(STAFF_COLS)
    .maybeSingle();
  check(error, "Não foi possível corrigir o contrato.");
  if (!data) throw new Error("Este contrato já está assinado e não se pode alterar.");
  return data;
}

export async function listContracts(): Promise<(StaffContract & { creator: string })[]> {
  const rows: StaffContract[] = [];
  const PAGE = 1000;
  for (let from = 0; from < 20_000; from += PAGE) {
    const { data, error } = await db
      .from(TABLE)
      .select(STAFF_COLS)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1);
    check(error, "Não foi possível carregar os contratos.");
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  const ids = [...new Set(rows.map((r) => r.created_by))];
  const { data: people } = ids.length
    ? await db.from("profiles").select("id, display_name").in("id", ids)
    : { data: [] };
  const names = new Map(
    ((people ?? []) as { id: string; display_name: string | null }[]).map((p) => [
      p.id,
      p.display_name,
    ]),
  );
  return rows.map((r) => ({ ...r, creator: names.get(r.created_by) ?? "Equipa" }));
}
