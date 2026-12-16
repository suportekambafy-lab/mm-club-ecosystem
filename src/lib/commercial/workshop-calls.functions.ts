import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { WorkshopCall } from "./workshop-calls-rules";

/**
 * Lista de chamadas do workshop para o suporte (pedido do Victor, 16/12/2026): quem se inscreveu numa sessão,
 * se participou e se já pagou, para ligar a quem participou e não comprou. Só leitura. Não devolve valores
 * pagos, origem da inscrição nem nada da faturação: isso continua em /webinar, só para o acesso total.
 */
export const workshopCallList = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() }).parse(input))
  .handler(async ({ context, data }): Promise<{ rows: WorkshopCall[]; hasAttendance: boolean }> => {
    const { assertWorkshopCaller } = await import("./super-admin");
    await assertWorkshopCaller(context as any);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadWorkshopReservations } = await import("@/lib/workshop/reservations.server");
    const res = await loadWorkshopReservations(supabaseAdmin as any, data.sessionDate);
    if (res.error && !res.rows.length) throw new Error("Não foi possível carregar as inscrições do workshop.");
    return {
      rows: res.rows.map(r => ({
        id: r.id, name: r.full_name, email: r.email, phone: r.phone, sessionDate: r.session_date, sessionTime: r.session_time,
        goal: r.goal, createdAt: r.created_at, attendedAt: r.attended_at ?? null, paid: Boolean(r.paid_at),
      })),
      // Sem a coluna de presenças (migração 0050) não há como saber quem participou.
      hasAttendance: res.rows.length === 0 || res.rows.some(r => "attended_at" in r),
    };
  });
