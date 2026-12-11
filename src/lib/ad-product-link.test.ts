import { afterEach, describe, expect, it, vi } from "vitest";
import { readAdProductLink } from "./ad-product-link.server";

const shopify = {
  title: "Malha Gola Alta",
  vendor: "ICON",
  price: 3995,
  compare_at_price: 7990,
  options: [
    { name: "Size", position: 1, values: ["S", "M"] },
    { name: "Color", position: 2, values: ["Grey", "Navy", "Brown"] },
  ],
  variants: [
    { option1: "S", option2: "Grey", price: 3995, compare_at_price: 7990, featured_image: { src: "//cdn.shop.com/grey.jpg" } },
    { option1: "M", option2: "Grey", price: 3995, compare_at_price: 7990, featured_image: { src: "//cdn.shop.com/grey.jpg" } },
    { option1: "S", option2: "Navy", price: 3995, featured_image: null },
    { option1: "S", option2: "Brown", price: 3995, featured_image: { src: "https://cdn.shop.com/brown.jpg" } },
  ],
  images: ["//cdn.shop.com/grey.jpg", "//cdn.shop.com/malha-navy-front.jpg", "//cdn.shop.com/brown.jpg"],
  media: [],
};

afterEach(() => vi.unstubAllGlobals());

describe("readAdProductLink", () => {
  it("lê uma foto por cor e o preço riscado de uma loja Shopify", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).endsWith(".js")
          ? new Response(JSON.stringify(shopify), { status: 200 })
          : new Response('<meta property="og:price:currency" content="EUR">', { status: 200 }),
      ),
    );
    const r = await readAdProductLink(new URL("https://loja.pt/products/malha-gola-alta?variant=1"));
    expect(r.name).toBe("Malha Gola Alta");
    expect(r.brand).toBe("ICON");
    expect(r.colors.map((c) => c.name)).toEqual(["Grey", "Navy", "Brown"]);
    expect(r.colors[0].image).toBe("https://cdn.shop.com/grey.jpg");
    expect(r.colors[1].image).toBe("https://cdn.shop.com/malha-navy-front.jpg");
    expect(r.price).toMatch(/39,95/);
    expect(r.oldPrice).toMatch(/79,90/);
  });

  it("lê as cores do JSON-LD (ProductGroup) noutras lojas", async () => {
    const ld = {
      "@type": "ProductGroup",
      name: "T-shirt",
      hasVariant: [
        { "@type": "Product", color: "Preto", image: "/img/preto.jpg" },
        { "@type": "Product", color: "Branco", image: ["/img/branco.jpg"] },
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        String(url).includes("r.jina.ai") || String(url).endsWith(".js")
          ? new Response("", { status: 404 })
          : new Response(`<title>T-shirt</title><meta property="og:title" content="T-shirt"><script type="application/ld+json">${JSON.stringify(ld)}</script>`, { status: 200 }),
      ),
    );
    const r = await readAdProductLink(new URL("https://outra.pt/p/t-shirt"));
    expect(r.colors).toEqual([
      { name: "Preto", image: "https://outra.pt/img/preto.jpg" },
      { name: "Branco", image: "https://outra.pt/img/branco.jpg" },
    ]);
  });
});

describe("storeOf", () => {
  it("lê o nome da loja e o logo do cabeçalho (ignora SVG)", async () => {
    const { storeOf } = await import("./ad-product-link.server");
    const html = `<meta property="og:site_name" content="Loja Bonita">
      <img src="/logo.svg" class="header__logo">
      <img src="//loja.pt/cdn/shop/files/logo-preto.png?v=1&width=400" alt="Loja Bonita" class="header__heading-logo">`;
    expect(storeOf(html, new URL("https://loja.pt/products/x"))).toEqual({
      storeName: "Loja Bonita",
      logo: "https://loja.pt/cdn/shop/files/logo-preto.png?v=1&width=400",
    });
  });
});
