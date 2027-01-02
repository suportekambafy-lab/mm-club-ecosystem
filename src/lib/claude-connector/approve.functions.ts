import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** O fundador autoriza o Claude a ler os totais do faturamento; devolve o endereço de volta ao Claude. */
export const approveClaudeConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ pedido: z.string().min(50).max(4000) })
      .strict()
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { assertCommercialFounder } = await import("@/lib/commercial/super-admin");
    await assertCommercialFounder(context, "Só o fundador pode autorizar esta ligação.");
    const { approvedRedirect } = await import("./oauth.server");
    const url = approvedRedirect(data.pedido, context.userId);
    if (!url) throw new Error("Este pedido expirou. Volta ao Claude e carrega outra vez em Ligar.");
    return { url };
  });
