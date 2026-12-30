import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";


const schema = z.object({
  eventName: z.string().min(1).max(64),
  eventId: z.string().min(1).max(128),
  eventSourceUrl: z.string().url().max(2048),
  custom: z
    .object({
      value: z.number().nonnegative().max(1_000_000).optional(),
      currency: z.string().length(3).optional(),
      content_name: z.string().max(200).optional(),
      content_ids: z.array(z.string().max(120)).max(20).optional(),
      content_type: z.string().max(40).optional(),
      predicted_ltv: z.number().nonnegative().max(1_000_000).optional(),
    })
    .default({}),
  user: z
    .object({
      email: z.string().max(320).nullable().optional(),
      phone: z.string().max(40).nullable().optional(),
      firstName: z.string().max(120).nullable().optional(),
      lastName: z.string().max(120).nullable().optional(),
      externalId: z.string().max(120).nullable().optional(),
      fbp: z.string().max(200).nullable().optional(),
      fbc: z.string().max(400).nullable().optional(),
    })
    .default({}),
});

/**
 * Meta Conversions API — envio servidor-a-servidor, deduplicado com o pixel
 * pelo mesmo `event_id`. Best-effort: nunca quebra o fluxo do utilizador.
 */
export const sendMetaConversion = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => schema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequest().headers;
    const ip =
      headers.get("cf-connecting-ip") ??
      headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      headers.get("x-real-ip") ??
      null;
    const { sendMetaServerEvent } = await import("./capi.server");
    return sendMetaServerEvent({
      eventName: data.eventName,
      eventId: data.eventId,
      eventSourceUrl: data.eventSourceUrl,
      actionSource: "website",
      custom: data.custom,
      user: {
        ...data.user,
        country: headers.get("x-vercel-ip-country"),
        ip,
        userAgent: headers.get("user-agent"),
      },
    });
  });
