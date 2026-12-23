import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { matchPayments, type PaidRow, type WorkshopListRow } from "./list-rules";

const PAGE = 1000; // o Supabase nunca devolve mais de 1000 linhas por pedido
const dateOrNull = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();

async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message?: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message ?? "erro");
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

/**
 * Inscritos do workshop para a equipa do Comercial (SDR, closers e acesso total): só leitura.
 * Os links das salas, as definições e o valor pago ficam em /webinar/workshop.
 */
export const commercialWorkshopList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ from: dateOrNull, to: dateOrNull }).parse(input))
  .handler(async ({ context, data }): Promise<WorkshopListRow[]> => {
    const ctx = context as unknown as { supabase: any; userId: string };
    const { data: allowed, error } = await ctx.supabase.rpc("has_commercial_access", { _user_id: ctx.userId });
    if (error || allowed !== true) throw new Error("Sem permissão para ver isto.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    try {
      const rows = await readAll<Omit<WorkshopListRow, "paid_at">>((a, b) => {
        let q = db.from("workshop_reservations")
          .select("id, full_name, email, phone, session_date, session_time, goal, utm_source, utm_campaign, created_at, attended_at, investment");
        if (data.from) q = q.gte("session_date", data.from);
        if (data.to) q = q.lte("session_date", data.to);
        return q.order("created_at", { ascending: false }).order("id").range(a, b);
      });
      if (!rows.length) return [];
      const since = rows[rows.length - 1]!.created_at;
      const pays = await readAll<PaidRow>((a, b) => db.from("mmpay_payments").select("email, phone, paid_at, created_at")
        .or("status.eq.paid,paid_at.not.is.null").gte("created_at", since).order("created_at").order("id").range(a, b));
      const paid = matchPayments(rows, pays);
      return rows.map((r) => ({ ...r, paid_at: paid.get(r.id) ?? null }));
    } catch (err) {
      console.error("[workshop] lista do Comercial ilegível", (err as Error).message?.slice(0, 160));
      throw new Error("Não foi possível carregar os inscritos do workshop.");
    }
  });
