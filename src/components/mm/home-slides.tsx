import {
  LiveScene,
  StudioScene,
  SupportScene,
  WelcomeScene,
  type SceneLive,
} from "@/components/mm/home-scenes";
import { SceneCarousel, type CarouselSlide } from "@/components/mm/scene-carousel";
import type { NextStep } from "@/lib/next-step";

/** O primeiro fica mais tempo: é lá que está o botão para continuar a aula. */
const FIRST_SLIDE_MS = 12000;

/** Banners em slides no topo do Início: passam sozinhos, com o dedo, setas ou pontos. */
export function HomeSlides({
  name,
  isNew,
  step,
  resumeSeconds,
  nextLive,
  lastReplay,
}: {
  name: string | null;
  isNew: boolean;
  step: NextStep | null;
  resumeSeconds: number | null;
  nextLive: SceneLive | null;
  lastReplay: SceneLive | null;
}) {
  const cls = "h-full pb-16 sm:min-h-[460px]";
  const slides: CarouselSlide[] = [
    {
      key: "boas-vindas",
      label: "Boas-vindas",
      node: (
        <WelcomeScene
          name={name}
          isNew={isNew}
          step={step}
          resumeSeconds={resumeSeconds}
          nextLive={nextLive}
          className={cls}
        />
      ),
    },
    ...(nextLive
      ? [
          {
            key: "proxima",
            label: "Próxima live",
            node: <LiveScene kind="proxima" live={nextLive} className={cls} />,
          },
        ]
      : []),
    ...(lastReplay
      ? [
          {
            key: "gravada",
            label: "Última live gravada",
            node: <LiveScene kind="gravada" live={lastReplay} className={cls} />,
          },
        ]
      : []),
    { key: "studio", label: "MM Studio", node: <StudioScene className={cls} /> },
    { key: "suporte", label: "Suporte", node: <SupportScene className={cls} /> },
  ];

  return (
    <SceneCarousel label="Destaques do MM Club" slides={slides} firstSlideMs={FIRST_SLIDE_MS} />
  );
}
