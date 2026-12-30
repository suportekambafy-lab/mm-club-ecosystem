import { createFileRoute, notFound } from "@tanstack/react-router";
import { ProgramPage } from "@/components/landing/program-page";
import { PROGRAMS } from "@/components/landing/programs-landing";

export const Route = createFileRoute("/programas_/$programa")({
  ssr: false,
  loader: ({ params }) => {
    const program = PROGRAMS.find((p) => p.slug === params.programa);
    if (!program) throw notFound();
    return { id: program.id, name: program.name };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${loaderData.name} | MM Club` : "Programas | MM Club" },
      { name: "description", content: "Programa online do MM Club: aulas, comunidade, lives e ferramentas de IA." },
    ],
  }),
  component: ProgramRoute,
});

function ProgramRoute() {
  const { id } = Route.useLoaderData();
  return <ProgramPage id={id} />;
}
