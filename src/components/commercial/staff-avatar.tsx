import { useState } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { commercialStaffPhotos } from "@/lib/commercial/team.functions";
import { FEATURED_TEAM } from "@/components/commercial/team-profile";
import { initials } from "@/lib/commercial/pipeline-rules";
import { cn } from "@/lib/utils";

export const staffPhotosOptions = queryOptions({ queryKey: ["commercial-staff-photos"], queryFn: () => commercialStaffPhotos(), staleTime: 30 * 60_000, retry: 1 });

/** Foto de quem é da equipa comercial (pelo id ou pelo nome); sem foto, mostra as iniciais. */
export function StaffAvatar({ id, name, size = 28, className }: { id?: string | null; name?: string | null; size?: number; className?: string }) {
  const { data } = useQuery(staffPhotosOptions);
  const [broken, setBroken] = useState<string | null>(null);
  const lower = name?.trim().toLocaleLowerCase();
  const person = data?.find(p => (id && p.id === id)) ?? (lower ? data?.find(p => p.name?.trim().toLocaleLowerCase() === lower) : undefined);
  const photo = person?.photo ?? FEATURED_TEAM.find(p => (person?.name ?? name)?.toLocaleLowerCase().includes(p.match))?.photo ?? null;
  const style = { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) };
  if (photo && broken !== photo) return <img src={photo} alt="" loading="lazy" onError={() => setBroken(photo)} className={cn("shrink-0 rounded-full object-cover ring-1 ring-border", className)} style={style} />;
  return <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-full bg-primary/10 font-semibold text-primary", className)} style={style}>{initials(name ?? person?.name ?? "")}</span>;
}
