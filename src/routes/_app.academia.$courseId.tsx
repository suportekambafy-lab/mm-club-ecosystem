import { createFileRoute, notFound, Outlet } from "@tanstack/react-router";
import { coursesById } from "@/data/courses";
import { ensureCourseLoaded } from "@/data/admin-store";
import { useClubProducts } from "@/hooks/use-club-products";
import { productOfCourse } from "@/lib/club/products";
import { ClubGateLock, ProductPaywall } from "@/components/mm/product-paywall";
import { Skeleton } from "@/components/ui/skeleton";
import { useEffect } from "react";
import { useActiveProduct } from "@/hooks/use-active-product";

export const Route = createFileRoute("/_app/academia/$courseId")({
  // Os cursos criados no admin só chegam no browser (overrides): sem SSR aqui,
  // senão um link direto para um curso/aula dá "Página não encontrada".
  ssr: false,
  loader: async ({ params }) => {
    const course = coursesById[params.courseId] ?? (await ensureCourseLoaded(params.courseId));
    if (!course) throw notFound();
    return { course };
  },
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [
          { title: `${loaderData.course.title} — MM Club` },
          { name: "description", content: loaderData.course.tagline },
        ]
      : [{ title: "Curso — MM Club" }],
  }),
  component: CourseGate,
});

function CourseGate() {
  const { course } = Route.useLoaderData();
  const { ready, courseUnlocked, courseGated, gate } = useClubProducts();
  const [active, setActive] = useActiveProduct();
  const own = productOfCourse(course);
  useEffect(() => { if (ready && courseUnlocked(course) && !courseGated(course) && active !== own) setActive(own); }, [ready, course, active, own, courseUnlocked, courseGated, setActive]);
  if (!ready) return <Skeleton className="h-96 w-full rounded-3xl" />;
  if (!courseUnlocked(course)) return <ProductPaywall productId={productOfCourse(course)} courseTitle={course.title} />;
  if (courseGated(course)) return <ClubGateLock productId={own} courseTitle={course.title} lessonsDone={gate.lessonsDone} lessonsTotal={gate.lessonsTotal} />;
  return <Outlet />;
}
