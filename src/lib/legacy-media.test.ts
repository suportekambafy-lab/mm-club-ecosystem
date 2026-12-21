import { beforeEach, describe, expect, it, vi } from "vitest";

const createSignedUrls = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: "u" } } } }) },
    storage: { from: (bucket: string) => ({ createSignedUrls: (p: string[]) => createSignedUrls(bucket, p) }) },
  },
}));

import { withCurrentMedia } from "./legacy-media";

const OLD = "https://yarjxrbhxaawzdizmvlh.supabase.co/storage/v1/object/sign/community-media";
const NEW = "https://cvaekcrxzodteaofzpua.supabase.co/storage/v1/object/sign/community-media";

describe("withCurrentMedia", () => {
  beforeEach(() => {
    createSignedUrls.mockReset();
    const mem = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => void mem.set(k, v),
      },
    });
  });

  it("troca links antigos, deixa os novos e os ficheiros que não existem", async () => {
    createSignedUrls.mockImplementation(async (_b: string, paths: string[]) => ({
      data: paths.map((p) =>
        p.includes("falta") ? { signedUrl: null, error: "not found" } : { signedUrl: `${NEW}/${p}?token=n`, error: null },
      ),
      error: null,
    }));
    const rows = [
      { id: 1, image_url: `${OLD}/u/a.jpeg?token=o` },
      { id: 2, image_url: `${OLD}/u/falta.jpeg?token=o` },
      { id: 3, image_url: `${NEW}/u/b.png?token=x` },
      { id: 4, image_url: null },
    ];
    const out = await withCurrentMedia(rows);
    expect(out.map((r) => r.image_url)).toEqual([
      `${NEW}/u/a.jpeg?token=n`,
      rows[1].image_url,
      rows[2].image_url,
      null,
    ]);
    expect(createSignedUrls).toHaveBeenCalledWith("community-media", ["u/a.jpeg", "u/falta.jpeg"]);
  });

  it("não pede nada quando não há links antigos", async () => {
    await withCurrentMedia([{ image_url: `${NEW}/u/b.png` }]);
    expect(createSignedUrls).not.toHaveBeenCalled();
  });
});
