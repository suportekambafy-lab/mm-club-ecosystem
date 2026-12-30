/**
 * Regras de horário do Workshop Marca Milionária (pedido do victor, 12/12/2026).
 * A sessão é todos os dias às 20:30 em Lisboa. Quem se inscreve até às 18:30 entra
 * na sessão de hoje; depois das 18:30 passa para a sessão de amanhã.
 * Puro (sem browser nem servidor), para o modal e o servidor usarem a mesma regra.
 */

export const WORKSHOP_TZ = "Europe/Lisbon";
export const WORKSHOP_SESSION_TIME = "20:30";
export const WORKSHOP_CUTOFF_TIME = "18:30";
/** Depois do início, a sessão ainda conta como "a decorrer" durante este tempo. */
export const WORKSHOP_DURATION_MIN = 120;

export type WorkshopSession = {
  /** YYYY-MM-DD (data em Lisboa). */
  date: string;
  /** HH:mm (hora de Lisboa). */
  time: string;
  /** Início em ISO UTC. */
  startsAt: string;
};

function lisbonParts(at: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: WORKSHOP_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(at);
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "0");
  return { y: g("year"), m: g("month"), d: g("day"), h: g("hour") % 24, min: g("minute") };
}

function ymd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** "YYYY-MM-DD" + "HH:mm" em hora de Lisboa → ISO UTC (trata a mudança de hora). */
export function lisbonDateTimeToUtc(date: string, time: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  // Diferença entre Lisboa e UTC nesse instante (0 no inverno, +60 no verão).
  const p = lisbonParts(new Date(guess));
  const asLisbon = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
  return new Date(guess - (asLisbon - guess)).toISOString();
}

/** Data de hoje em Lisboa (YYYY-MM-DD). */
export function lisbonToday(now: Date = new Date()): string {
  const p = lisbonParts(now);
  return ymd(p.y, p.m, p.d);
}

/** Sessão em que entra quem se inscreve neste momento. Calcular sempre no clique. */
export function workshopSessionFor(now: Date = new Date()): WorkshopSession {
  const p = lisbonParts(now);
  const today = ymd(p.y, p.m, p.d);
  const nowMin = p.h * 60 + p.min;
  const date = nowMin <= toMin(WORKSHOP_CUTOFF_TIME) ? today : addDays(today, 1);
  return { date, time: WORKSHOP_SESSION_TIME, startsAt: lisbonDateTimeToUtc(date, WORKSHOP_SESSION_TIME) };
}

/** "13/12" (formato dos Grupos VIP). */
export function sessionDayMonth(date: string): string {
  const [, m, d] = date.split("-");
  return `${d}/${m}`;
}

const WEEKDAYS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/** "Hoje às 20:30", "Amanhã às 20:30" ou "sábado, 14/12 às 20:30" (sempre em Lisboa). */
export function sessionLabel(date: string, time: string, now: Date = new Date()): string {
  const today = lisbonToday(now);
  if (date === today) return `Hoje às ${time}`;
  if (date === addDays(today, 1)) return `Amanhã às ${time}`;
  const [y, m, d] = date.split("-").map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)}, ${sessionDayMonth(date)} às ${time}`;
}

export type SessionPhase = "upcoming" | "live" | "ended";

export function sessionPhase(startsAt: string, now: Date = new Date()): SessionPhase {
  const start = new Date(startsAt).getTime();
  const t = now.getTime();
  if (t < start) return "upcoming";
  if (t < start + WORKSHOP_DURATION_MIN * 60_000) return "live";
  return "ended";
}

/** Tempo que falta, em partes, para a contagem decrescente. */
export function countdownParts(startsAt: string, now: Date = new Date()) {
  const ms = Math.max(0, new Date(startsAt).getTime() - now.getTime());
  const s = Math.floor(ms / 1000);
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}

export const WORKSHOP_GOALS = [
  { id: "rendimento_extra", label: "Criar um rendimento extra" },
  { id: "viver_internet", label: "Viver da internet" },
  { id: "primeira_loja", label: "Abrir a minha primeira loja" },
  { id: "primeira_venda", label: "Fazer a minha primeira venda online" },
] as const;

export type WorkshopGoalId = (typeof WORKSHOP_GOALS)[number]["id"];

export const WORKSHOP_STORAGE_KEY = "workshop_reservation";

export type StoredWorkshopReservation = {
  id: string | null;
  name: string;
  email: string;
  phone: string;
  sessionDate: string;
  sessionTime: string;
  sessionStartsAt: string;
  createdAt: string;
  goal?: WorkshopGoalId | null;
  /** Quanto quer investir (id de WORKSHOP_INVESTMENTS, em segments.ts). */
  investment?: string | null;
};

/** Normaliza para "+351912345678" (só "+" e algarismos). */
export function normalizePhone(international: string): string {
  const digits = international.replace(/^00/, "").replace(/\D/g, "");
  return digits ? `+${digits}` : "";
}

/** Extrai o código de convite de um link do WhatsApp; null se não for um link de grupo válido. */
export function parseWhatsappGroupUrl(input: string): string | null {
  const m = input.trim().match(/^(?:https?:\/\/)?chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{10,40})(?:[/?#].*)?$/);
  return m ? `https://chat.whatsapp.com/${m[1]}` : null;
}

/** "14/12" válido (dia/mês). */
export function isSessionTag(tag: string): boolean {
  const m = tag.match(/^(\d{2})\/(\d{2})$/);
  if (!m) return false;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  return mo >= 1 && mo <= 12 && d >= 1 && d <= 31;
}

/** Próxima data (YYYY-MM-DD) com esta tag, a contar de hoje; ontem e antes passam para o ano seguinte só se tiver passado mais de ~6 meses. */
export function dateForTag(tag: string, today: string): string {
  const [d, m] = tag.split("/").map(Number);
  const [ty] = today.split("-").map(Number);
  const candidates = [ty - 1, ty, ty + 1].map((y) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
  const t = Date.parse(`${today}T00:00:00Z`);
  // A data mais próxima de hoje (passada ou futura).
  return candidates.reduce((best, c) => (Math.abs(Date.parse(`${c}T00:00:00Z`) - t) < Math.abs(Date.parse(`${best}T00:00:00Z`) - t) ? c : best));
}
