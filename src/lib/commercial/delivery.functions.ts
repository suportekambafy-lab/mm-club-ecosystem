import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DELIVERY_SERVICES, STORE_PHASES, mergeDeliveries, type Delivery, type DeliverySale, type DeliveryView } from "./delivery-rules";

/**
 * Entregas de Loja pronta e Mentoria individual: só o fundador (victor, 27/12/2026).
 * Cada entrega é um ficheiro JSON privado no Storage, para não precisar de migração. Cada gravação cria um
 * ficheiro novo ("<id>__<versão>.json") e apaga o anterior: a lista de ficheiros vem da base e está sempre
 * certa, enquanto um ficheiro reescrito com o mesmo nome podia vir desatualizado da cache do Storage.
 */
const BUCKET = "app-settings";
const FOLDER = "deliveries";
/** Vendas antes desta data não aparecem sozinhas (podem ser juntas à mão). */
const SALES_SINCE = "2026-10-01T00:00:00.000Z";

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

let bucketReady = false;
async function ensureBucket(db: Admin) {
  if (bucketReady) return;
  const { data } = await db.storage.getBucket(BUCKET);
  if (!data) {
    const { error } = await db.storage.createBucket(BUCKET, { public: false });
    if (error && !/already exists/i.test(error.message)) throw error;
  }
  bucketReady = true;
}

const iso = z.string().datetime();
const stepSchema = z.object({
  id: z.string().min(1).max(60), title: z.string().trim().min(1).max(160), phase: z.enum(STORE_PHASES).optional(),
  at: iso.nullable(), doneAt: iso.nullable(), notes: z.string().max(4000),
});
const deliverySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{3,80}$/), service: z.enum(DELIVERY_SERVICES),
  saleKeys: z.array(z.string().regex(/^(mmpay|lead):[A-Za-z0-9-]{1,60}$/)).max(30),
  name: z.string().trim().min(1).max(160), email: z.string().max(255).nullable(), phone: z.string().max(60).nullable(),
  boughtAt: z.string().datetime({ offset: true }), startedAt: iso.nullable(), dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  deliveredAt: iso.nullable(), dismissedAt: iso.nullable(),
  link: z.string().max(500), notes: z.string().max(8000), steps: z.array(stepSchema).max(60),
});

async function founderDb(context: unknown): Promise<Admin> {
  const { assertCommercialFounder } = await import("./super-admin");
  await assertCommercialFounder(context as Parameters<typeof assertCommercialFounder>[0], "Só o fundador vê as entregas.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await ensureBucket(supabaseAdmin);
  return supabaseAdmin;
}

type SavedFile = { id: string; rev: string; name: string };
async function listFiles(db: Admin, search?: string): Promise<SavedFile[]> {
  const out: SavedFile[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.storage.from(BUCKET).list(FOLDER, { limit: 1000, offset, search, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error("Não foi possível ler as entregas.");
    for (const f of data ?? []) {
      const m = /^(.+)__(\d+)\.json$/.exec(f.name);
      if (m) out.push({ id: m[1]!, rev: m[2]!, name: f.name });
    }
    if (!data || data.length < 1000) return out;
  }
}
const newest = (files: SavedFile[]) => {
  const map = new Map<string, SavedFile>();
  for (const f of files) { const cur = map.get(f.id); if (!cur || Number(f.rev) > Number(cur.rev)) map.set(f.id, f); }
  return map;
};

async function loadSaved(db: Admin): Promise<(Delivery & { rev: string })[]> {
  const files = [...newest(await listFiles(db)).values()];
  const out: (Delivery & { rev: string })[] = [];
  for (let i = 0; i < files.length; i += 20) {
    out.push(...await Promise.all(files.slice(i, i + 20).map(async (f) => {
      const { data, error } = await db.storage.from(BUCKET).download(`${FOLDER}/${f.name}`);
      // Falhar em vez de saltar: uma entrega gravada que não abre voltaria a aparecer como "Por começar".
      if (error || !data) throw new Error("Não foi possível ler as entregas. Tenta novamente.");
      return { ...(JSON.parse(await data.text()) as Delivery), rev: f.rev };
    })));
  }
  return out;
}

export const listDeliveries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ deliveries: DeliveryView[]; sales: DeliverySale[] }> => {
    const db = await founderDb(context);
    const { loadSales, loadManualSaleDetails } = await import("./commercial-sales.server");
    const [saved, rows] = await Promise.all([loadSaved(db), loadSales(SALES_SINCE, new Date(Date.now() + 60_000).toISOString(), { detail: "names" })]);
    // As prestações seguintes não são compras novas.
    const bought = rows.filter((r) => r.kind !== "charge");
    const manual = await loadManualSaleDetails(bought.filter((r) => r.kind === "lead" && !r.product).map((r) => r.id));
    const sales = bought.map((r): DeliverySale => ({
      key: `${r.kind}:${r.id}`, at: r.at, buyer: r.buyer, email: r.email, phone: r.phone ?? null,
      product: r.product ?? manual.get(r.id)?.product ?? null, cents: r.receivedCents, grossCents: r.grossCents,
      plan: r.plan ? { paid: r.plan.paid, cycles: r.plan.cycles } : null,
    })).sort((a, b) => b.at.localeCompare(a.at));
    return { deliveries: mergeDeliveries(saved, sales), sales };
  });

export const saveDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ rev: z.string().regex(/^\d+$/).nullable(), delivery: deliverySchema }).parse(i))
  .handler(async ({ context, data }): Promise<{ rev: string }> => {
    const db = await founderDb(context);
    const id = data.delivery.id;
    const old = (await listFiles(db, id)).filter((f) => f.id === id);
    const current = newest(old).get(id)?.rev ?? null;
    if (current !== data.rev) throw new Error("Esta entrega foi alterada noutro separador. Atualiza a página.");
    const rev = String(Math.max(Date.now(), Number(current ?? 0) + 1));
    const { error } = await db.storage.from(BUCKET).upload(`${FOLDER}/${id}__${rev}.json`, JSON.stringify(data.delivery), { contentType: "application/json", upsert: false });
    if (error) throw new Error("Não foi possível guardar.");
    if (old.length) await db.storage.from(BUCKET).remove(old.map((f) => `${FOLDER}/${f.name}`));
    return { rev };
  });
