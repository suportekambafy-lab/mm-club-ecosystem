import { useCallback, useEffect, useState } from "react";
import { supabase, type Call } from "./db";
import { iso } from "./formato";

export type Faixa = [string, string];
export type Disp = { closer_id: string; semanal: Record<string, Faixa[]>; duracao: number; margem: number };
export type Excecao = { id: string; closer_id: string; tipo: "bloqueio" | "extra"; dia: string; de: string; ate: string; motivo: string | null };

/** Sem horário definido: seg. a sex., 14h às 22h. */
export const SEMANA_PADRAO: Record<string, Faixa[]> = { "1": [["14:00", "22:00"]], "2": [["14:00", "22:00"]], "3": [["14:00", "22:00"]], "4": [["14:00", "22:00"]], "5": [["14:00", "22:00"]] };

const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function useDisponibilidade() {
  const [disp, setDisp] = useState<Disp[]>([]);
  const [excecoes, setExcecoes] = useState<Excecao[]>([]);
  const recarregar = useCallback(async () => {
    const [a, b] = await Promise.all([supabase.from("disponibilidade").select("*"), supabase.from("disponibilidade_excecoes").select("*")]);
    setDisp((a.data ?? []) as Disp[]);
    setExcecoes((b.data ?? []) as Excecao[]);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    recarregar();
  }, [recarregar]);
  return { disp, excecoes, recarregar };
}

/** Horários de início livres de um closer num dia (de 30 em 30 min, dentro das faixas e fora das calls). */
export function horariosLivres(closerId: string, dia: string, calls: Call[], disp: Disp[], excecoes: Excecao[], ignorarCall?: string) {
  const d = disp.find((x) => x.closer_id === closerId);
  const duracao = d?.duracao ?? 45;
  const margem = d?.margem ?? 15;
  const diaSemana = String(new Date(`${dia}T00:00:00`).getDay());
  const doDia = excecoes.filter((e) => e.closer_id === closerId && e.dia === dia);
  const faixas: Faixa[] = [...((d ? d.semanal : SEMANA_PADRAO)[diaSemana] ?? []), ...doDia.filter((e) => e.tipo === "extra").map((e) => [e.de.slice(0, 5), e.ate.slice(0, 5)] as Faixa)];
  const ocupado: [number, number][] = [
    ...doDia.filter((e) => e.tipo === "bloqueio").map((e) => [min(e.de), min(e.ate)] as [number, number]),
    ...calls.filter((c) => c.closer_id === closerId && c.estado !== "cancelada" && c.id !== ignorarCall && iso(new Date(c.inicio)) === dia).map((c) => {
      const ini = new Date(c.inicio);
      const m = ini.getHours() * 60 + ini.getMinutes();
      return [m - margem, m + c.duracao_min + margem] as [number, number];
    }),
  ];
  const agora = new Date();
  const limite = iso(agora) === dia ? agora.getHours() * 60 + agora.getMinutes() : dia < iso(agora) ? 24 * 60 : -1;
  const livres: string[] = [];
  for (const [de, ate] of faixas) {
    for (let m = min(de); m + duracao <= min(ate); m += 30) {
      if (m <= limite) continue;
      if (ocupado.some(([a, z]) => m < z && m + duracao > a)) continue;
      livres.push(hhmm(m));
    }
  }
  return { livres: [...new Set(livres)].sort(), duracao };
}
