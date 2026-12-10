const inteiro = new Intl.NumberFormat("pt-PT", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
  useGrouping: "always",
});

const comCentimos = new Intl.NumberFormat("pt-PT", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: "always",
});

/** 4 935 € */
export const euros = (v: number) => inteiro.format(Math.round(v));

/** 3 135,00 € */
export const eurosCentimos = (v: number) => comCentimos.format(v);

/** 11,9% */
export const percentagem = (v: number, casas = 1) =>
  `${new Intl.NumberFormat("pt-PT", {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  }).format(v)}%`;

/** 2,9 */
export const decimal = (v: number, casas = 1) =>
  new Intl.NumberFormat("pt-PT", {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  }).format(v);

export const nomeDoMes = (d: Date) =>
  new Intl.DateTimeFormat("pt-PT", { month: "long" }).format(d);

/** yyyy-mm-dd no fuso local */
export const iso = (d: Date) => {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${dia}`;
};

/** 10/12 */
export const diaMes = (d: string | Date) =>
  new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "2-digit" }).format(typeof d === "string" ? new Date(d.length === 10 ? `${d}T00:00:00` : d) : d);

/** 10/12/2026 */
export const dataCompleta = (d: string | Date) =>
  new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "2-digit", year: "numeric" }).format(typeof d === "string" ? new Date(d.length === 10 ? `${d}T00:00:00` : d) : d);

/** 10/12, 20:00 */
export const diaHora = (d: string | Date) =>
  new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(d));

export const hora = (d: string | Date) =>
  new Intl.DateTimeFormat("pt-PT", { hour: "2-digit", minute: "2-digit" }).format(new Date(d));

/** há 17 min · há 3 h · há 5 dias */
export function haQuanto(d: string | Date) {
  const min = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const dias = Math.round(h / 24);
  return dias === 1 ? "ontem" : `há ${dias} dias`;
}

/** Converte "1 234,50" ou "1234.5" em número. */
export const paraNumero = (s: string) => Number(String(s).replace(/\s/g, "").replace(",", "."));

export const mesPorExtenso = (d: Date) =>
  new Intl.DateTimeFormat("pt-PT", { month: "long", year: "numeric" }).format(d);
