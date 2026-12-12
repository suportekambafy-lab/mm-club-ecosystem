// Tipo de produto a partir da foto (quando o aluno junta fotos ou a loja não diz o que é).
// Modelo de visão via gateway → OpenAI. Se falhar, devolve null e fica a escolha do aluno (ou roupa).
import type { AdProductKind } from "./ad-product-kind";

const MODEL = "google/gemini-3.1-flash-lite";
const KINDS: AdProductKind[] = ["clothing", "bottoms", "footwear", "bag", "accessory"];

export function parseKind(raw: string): AdProductKind | null {
  const txt = raw.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  try {
    const k = String((JSON.parse(txt) as { kind?: unknown }).kind ?? "").toLowerCase();
    return (KINDS as string[]).includes(k) ? (k as AdProductKind) : null;
  } catch {
    const m = txt.toLowerCase().match(/clothing|bottoms|footwear|bag|accessory/);
    return m ? (m[0] as AdProductKind) : null;
  }
}

export async function classifyProductPhoto(img: { bytes: Uint8Array; mime: string }): Promise<AdProductKind | null> {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) return null;
  try {
    const question =
      'What product is this shop photo selling? Answer JSON only: {"kind":"..."} with one of: ' +
      '"footwear" (any shoes, sneakers, boots, loafers, sandals, slippers), "bottoms" (trousers, jeans, shorts, skirts), ' +
      '"bag" (handbags, backpacks, wallets), "accessory" (watches, jewellery, hats, caps, belts, glasses, scarves), ' +
      '"clothing" (tops, shirts, sweaters, jackets, coats, suits, dresses, tracksuits). If a person wears a full outfit, pick the item the photo is clearly about.';
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(25_000),
      headers: { "Content-Type": "application/json", "Lovable-API-Key": key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: question },
              { type: "image_url", image_url: { url: `data:${img.mime};base64,${Buffer.from(img.bytes).toString("base64")}` } },
            ],
          },
        ],
        response_format: { type: "json_object" },
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return parseKind(json.choices?.[0]?.message?.content ?? "");
  } catch (e) {
    console.warn("[ad-kind] falhou:", e instanceof Error ? e.message : e);
    return null;
  }
}
