import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  SAMPLE_TOKEN,
  contractTermsSchema,
  contractToken,
  signatureSchema,
  signerSchema,
  type Signature,
} from "./contract-rules";

const byToken = z.object({ token: contractToken });
const byId = z.object({ id: z.string().uuid() });
const saleRef = { kind: z.enum(["mmpay", "lead"]), saleId: z.string().uuid() };

/* Cliente, sem conta: só com o link. Vai por POST para o código do link não ficar nos registos do servidor. */

export const getContract = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token: z.string().max(80) }).parse(d))
  .handler(async ({ data }) => {
    const token = contractToken.safeParse(data.token);
    if (!token.success) return { found: false as const };
    const { openContract } = await import("./contract.server");
    return openContract(token.data);
  });

export const submitContract = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    byToken
      .extend({
        version: z.string().length(24),
        accepted: z.literal(true),
        immediateAccess: z.literal(true),
        signature: signatureSchema,
      })
      .merge(signerSchema)
      .parse(d),
  )
  .handler(async ({ data }): Promise<{ emailed: boolean }> => {
    if (data.token === SAMPLE_TOKEN) return { emailed: false };
    const { getRequest, getRequestIP } = await import("@tanstack/react-start/server");
    const { signContract } = await import("./contract.server");
    return signContract({
      ...data,
      signature: data.signature as Signature,
      ip: getRequestIP({ xForwardedFor: true }) ?? null,
      userAgent: getRequest().headers.get("user-agent"),
    });
  });

export const downloadContract = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => byToken.parse(d))
  .handler(async ({ data }) => {
    const { pdfByToken } = await import("./contract.server");
    return pdfByToken(data.token);
  });

export const downloadSampleContract = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => signerSchema.extend({ signature: signatureSchema }).parse(d))
  .handler(async ({ data }) => {
    const { samplePdf } = await import("./contract.server");
    return samplePdf({ ...data, signature: data.signature as Signature });
  });

/* Equipa do Comercial: quem vê as vendas trata do contrato delas. */

export const saleContract = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object(saleRef).parse(d))
  .handler(async ({ context, data }) => {
    const { assertSalesReader } = await import("@/lib/commercial/super-admin");
    await assertSalesReader(context, "Sem permissão para ver contratos.");
    const { contractOfSale } = await import("./contract.server");
    return contractOfSale(data.kind, data.saleId);
  });

export const saveSaleContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        ...saleRef,
        name: z.string().trim().min(3, "Escreve o nome do cliente.").max(120),
        email: signerSchema.shape.email,
        phone: z.string().trim().max(40).nullable(),
        terms: contractTermsSchema,
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { assertSalesReader } = await import("@/lib/commercial/super-admin");
    await assertSalesReader(context, "Sem permissão para criar contratos.");
    const { saveContract } = await import("./contract.server");
    return saveContract({ ...data, userId: context.userId });
  });

export const commercialContracts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { assertSalesReader } = await import("@/lib/commercial/super-admin");
    await assertSalesReader(context, "Sem permissão para ver contratos.");
    const { listContracts } = await import("./contract.server");
    return listContracts();
  });

export const staffContractPdf = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => byId.parse(d))
  .handler(async ({ context, data }) => {
    const { assertSalesReader } = await import("@/lib/commercial/super-admin");
    await assertSalesReader(context, "Sem permissão para ver contratos.");
    const { pdfById } = await import("./contract.server");
    return pdfById(data.id);
  });

export const resendSignedContract = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => byId.parse(d))
  .handler(async ({ context, data }) => {
    const { assertSalesReader } = await import("@/lib/commercial/super-admin");
    await assertSalesReader(context, "Sem permissão para enviar contratos.");
    const { resendContract } = await import("./contract.server");
    return resendContract(data.id);
  });
