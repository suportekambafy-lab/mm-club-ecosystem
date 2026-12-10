export type ChavePeriodo =
  | "hoje"
  | "esta-semana"
  | "semana-passada"
  | "este-mes"
  | "mes-passado"
  | "ultimos-30"
  | "personalizado"
  | "mes";

export const PERIODOS: { chave: ChavePeriodo; nome: string }[] = [
  { chave: "hoje", nome: "Hoje" },
  { chave: "esta-semana", nome: "Esta semana" },
  { chave: "semana-passada", nome: "Semana passada" },
  { chave: "este-mes", nome: "Este mês" },
  { chave: "mes-passado", nome: "Mês passado" },
  { chave: "ultimos-30", nome: "Últimos 30 dias" },
  { chave: "personalizado", nome: "Personalizado" },
];

export type Intervalo = { inicio: Date; fim: Date };

const inicioDoDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const somaDias = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Intervalo com os dois extremos incluídos, em dias inteiros. A semana começa à segunda. */
export function intervaloDe(
  chave: ChavePeriodo,
  hoje: Date,
  extra?: { de?: string; ate?: string; mes?: string },
): Intervalo {
  const h = inicioDoDia(hoje);
  const segunda = somaDias(h, -((h.getDay() + 6) % 7));
  switch (chave) {
    case "hoje":
      return { inicio: h, fim: h };
    case "esta-semana":
      return { inicio: segunda, fim: h };
    case "semana-passada":
      return { inicio: somaDias(segunda, -7), fim: somaDias(segunda, -1) };
    case "mes-passado":
      return {
        inicio: new Date(h.getFullYear(), h.getMonth() - 1, 1),
        fim: new Date(h.getFullYear(), h.getMonth(), 0),
      };
    case "ultimos-30":
      return { inicio: somaDias(h, -29), fim: h };
    case "personalizado": {
      const de = extra?.de ? new Date(`${extra.de}T00:00:00`) : h;
      const ate = extra?.ate ? new Date(`${extra.ate}T00:00:00`) : h;
      return de <= ate ? { inicio: de, fim: ate } : { inicio: ate, fim: de };
    }
    case "mes": {
      const [ano, mes] = (extra?.mes ?? "").split("-").map(Number);
      if (!ano || !mes) return { inicio: new Date(h.getFullYear(), h.getMonth(), 1), fim: h };
      const fimDoMes = new Date(ano, mes, 0);
      return { inicio: new Date(ano, mes - 1, 1), fim: fimDoMes > h ? h : fimDoMes };
    }
    case "este-mes":
    default:
      return { inicio: new Date(h.getFullYear(), h.getMonth(), 1), fim: h };
  }
}

/** Dias de segunda a sábado dentro do intervalo. */
export function diasUteis({ inicio, fim }: Intervalo): number {
  let n = 0;
  for (let d = new Date(inicio); d <= fim; d = somaDias(d, 1)) {
    if (d.getDay() !== 0) n += 1;
  }
  return n;
}

export const diaSeguinte = (d: Date) => somaDias(d, 1);
