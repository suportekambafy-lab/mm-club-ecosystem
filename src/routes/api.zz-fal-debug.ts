import { createFileRoute } from "@tanstack/react-router";

// TEMPORARY diagnostic route for the person-swap failure (authorized by the owner, preview link only).
// Removed right after the test.
const TOKEN = "510d64b26b2e0603611adf8efee2491e";

export const Route = createFileRoute("/api/zz-fal-debug")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (process.env.VERCEL_ENV === "production") return new Response("no", { status: 404 });
        const u = new URL(request.url);
        if (u.searchParams.get("t") !== TOKEN) return new Response("no", { status: 403 });
        const k = process.env.FAL_KEY?.trim();
        if (!k) return new Response("no key", { status: 500 });
        const h = { Authorization: `Key ${k}`, "Content-Type": "application/json" };
        const op = u.searchParams.get("op");
        const model = u.searchParams.get("model") ?? "";
        const id = u.searchParams.get("id") ?? "";
        if (op === "sdr") {
          const { toSdrIfNeeded } = await import("@/lib/video-sdr.server");
          const { falDownload } = await import("@/lib/fal.server");
          const t0 = Date.now();
          const raw = await falDownload(u.searchParams.get("url") ?? "");
          const r = await toSdrIfNeeded(raw);
          return new Response(JSON.stringify({ ms: Date.now() - t0, in: raw.byteLength, out: r.bytes.byteLength, hdr: r.hdr, converted: r.converted, note: r.note ?? null }), { headers: { "content-type": "application/json" } });
        }
        let res: Response;
        if (op === "submit") {
          res = await fetch(`https://queue.fal.run/${model}`, { method: "POST", headers: h, body: u.searchParams.get("body") ?? "{}" });
        } else if (op === "status") {
          res = await fetch(`https://queue.fal.run/${model}/requests/${id}/status?logs=1`, { headers: h });
        } else {
          res = await fetch(`https://queue.fal.run/${model}/requests/${id}`, { headers: h });
        }
        return new Response(`${res.status}\n${await res.text()}`, { headers: { "content-type": "text/plain" } });
      },
    },
  },
});
