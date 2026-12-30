import { createFileRoute } from "@tanstack/react-router";
import { ProgramsLanding } from "@/components/landing/programs-landing";

export const Route = createFileRoute("/programas")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Programas MM Club — E-commerce, Cash on Delivery, Infoprodutos e IA" },
      {
        name: "description",
        content:
          "Encontra o programa MM Club certo para a fase do teu negócio: E-commerce, Cash on Delivery, Infoprodutos e IA. Aulas, comunidade, lives e ferramentas de IA.",
      },
      { property: "og:title", content: "Programas MM Club" },
      { property: "og:description", content: "E-commerce, Cash on Delivery, Infoprodutos e IA num só clube." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: ProgramsLanding,
});
