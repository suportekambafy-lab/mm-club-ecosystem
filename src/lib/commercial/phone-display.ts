import { countryFromPhone } from "@/lib/mmpay/countries";

/**
 * Telefone para mostrar nas Vendas e Utilizadores (pedido do victor, 13/12/2026: o agente de voz liga aos compradores).
 * - e164: "+351912345678" (o que se copia); null quando o número não tem indicativo e não dá para adivinhar.
 * - label: "+351 912 345 678" para ler.
 * - guessed: o indicativo foi deduzido (número guardado sem "+").
 */
export type PhoneDisplay = { e164: string | null; label: string; guessed: boolean };

function group(rest: string): string {
  return rest.replace(/(\d{3})(?=\d{2,})/g, "$1 ").trim();
}

function fromE164(e164: string, guessed: boolean): PhoneDisplay {
  const digits = e164.slice(1);
  const country = countryFromPhone(e164);
  const dial = country && digits.startsWith(country.dial) ? country.dial : null;
  return {
    e164,
    label: dial ? `+${dial} ${group(digits.slice(dial.length))}` : `+${group(digits)}`,
    guessed,
  };
}

export function toInternationalPhone(stored: string | null | undefined): PhoneDisplay | null {
  const raw = (stored ?? "").trim();
  if (!raw) return null;
  if (/^(\+|00)/.test(raw)) {
    const digits = raw.replace(/^00/, "").replace(/\D/g, "");
    return digits.length >= 7 ? fromE164(`+${digits}`, false) : null;
  }
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 7) return null;
  // Portugal: 9 algarismos a começar por 9 (telemóvel) ou 2 (fixo).
  if (digits.length === 9 && /^[29]/.test(digits)) return fromE164(`+351${digits}`, true);
  // Brasil: DDD + 9 + 8 algarismos (11 algarismos, o terceiro é 9).
  if (digits.length === 11 && /^[1-9][1-9]9/.test(digits)) return fromE164(`+55${digits}`, true);
  // Já vem com o indicativo, só sem o "+" (ex.: 351912345678, 5511912345678).
  if (digits.length >= 11 && countryFromPhone(`+${digits}`)) return fromE164(`+${digits}`, true);
  return { e164: null, label: group(digits), guessed: true };
}
