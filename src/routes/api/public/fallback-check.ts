import { createFileRoute } from "@tanstack/react-router";
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";

async function small(b64: string): Promise<{ bytes: number; head: string; thumb: string; info: string }> {
  const { default: ffmpeg } = await import("ffmpeg-static");
  const buf = Buffer.from(b64, "base64");
  await fs.writeFile("/tmp/in.img", buf);
  const info = await new Promise<string>((ok, no) =>
    execFile(String(ffmpeg), ["-y", "-i", "/tmp/in.img", "-vf", "scale=256:-1", "-q:v", "7", "/tmp/out.jpg"], (e, _o, err) => (e ? no(e) : ok(/Video:.*/.exec(err)?.[0] ?? ""))),
  );
  return { bytes: buf.length, head: buf.subarray(0, 4).toString("hex"), info, thumb: (await fs.readFile("/tmp/out.jpg")).toString("base64") };
}

/** TEMPORARY, preview only: two fixed images through the real OpenAI -> Gemini path. */
export const Route = createFileRoute("/api/public/fallback-check")({
  server: {
    handlers: {
      GET: async () => {
        if (process.env.VERCEL_ENV !== "preview") return new Response("Not found", { status: 404 });
        const base = "https://ai.gateway.lovable.dev/v1/images";
        const out: Record<string, unknown> = {};
        try {
          const t0 = Date.now();
          const a = await fetch(`${base}/generations`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: "openai/gpt-image-2", prompt: "Studio product photo of a pair of green suede sneakers with a white sole and an orange heel tab, plain beige background", size: "1024x1536", quality: "high", n: 1 }) });
          const aj: any = await a.json();
          const b64 = aj.data?.[0]?.b64_json;
          if (!b64) return Response.json({ step: 1, status: a.status, aj });
          out.first = { ms: Date.now() - t0, ...(await small(b64)) };
          const t1 = Date.now();
          const form = new FormData();
          form.append("model", "openai/gpt-image-2");
          form.append("prompt", "Lifestyle advertising photo of this exact product worn on a beach boardwalk at sunset. Preserve shape and colours.");
          form.append("size", "1536x1024");
          form.append("image[]", new Blob([Buffer.from(b64, "base64")], { type: "image/png" }), "ref-0.png");
          const b = await fetch(`${base}/edits`, { method: "POST", body: form });
          const bj: any = await b.json();
          out.second = bj.data?.[0]?.b64_json ? { ms: Date.now() - t1, ...(await small(bj.data[0].b64_json)) } : { status: b.status, bj };
        } catch (e) { out.error = String(e).slice(0, 400); }
        return Response.json(out);
      },
    },
  },
});
