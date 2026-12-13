/**
 * Marca "Participou" nas reservas do workshop a partir de um aviso da NovaWebinar.
 * Só faz UPDATE em reservas que já existem; nunca cria reservas.
 */
import { isAttendanceEvent, normalizeEmail, parseAttendancePayload, phoneDigits, samePhone } from "./attendance";

type Res = { id: string; email: string; phone: string; session_date: string; attended_at: string | null };

function lisbonDate(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(at);
}

/** Escolhe a reserva da sessão desse dia; senão a mais recente até esse dia; senão a mais antiga futura. */
function pickReservation(list: Res[], day: string): Res | null {
  if (!list.length) return null;
  const same = list.find((r) => r.session_date === day);
  if (same) return same;
  const past = list.filter((r) => r.session_date < day).sort((a, b) => b.session_date.localeCompare(a.session_date));
  if (past[0]) return past[0];
  return [...list].sort((a, b) => a.session_date.localeCompare(b.session_date))[0] ?? null;
}

export async function recordAttendance(body: unknown, source = "novawebinar") {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const parsed = parseAttendancePayload(body);
  const counts = isAttendanceEvent(parsed.event);
  const at = parsed.at ? new Date(parsed.at) : new Date();
  // Um aviso com data muito diferente de agora usa agora (evita datas de inscrição antigas).
  const when = Math.abs(at.getTime() - Date.now()) > 3 * 24 * 3600 * 1000 ? new Date() : at;
  const day = lisbonDate(when);
  const marked: string[] = [];

  if (counts) {
    for (const p of parsed.people.slice(0, 2000)) {
      const found: Res[] = [];
      const email = normalizeEmail(p.email);
      if (email) {
        const { data } = await db.from("workshop_reservations")
          .select("id, email, phone, session_date, attended_at").ilike("email", email).limit(20);
        found.push(...((data ?? []) as Res[]));
      }
      const digits = phoneDigits(p.phone);
      if (digits) {
        const tail = digits.slice(-9);
        const { data } = await db.from("workshop_reservations")
          .select("id, email, phone, session_date, attended_at").like("phone", `%${tail}`).limit(20);
        for (const r of (data ?? []) as Res[]) if (samePhone(r.phone, digits) && !found.some((f) => f.id === r.id)) found.push(r);
      }
      const target = pickReservation(found, day);
      if (!target) continue;
      marked.push(target.id);
      if (!target.attended_at) {
        await db.from("workshop_reservations")
          .update({ attended_at: when.toISOString(), attended_source: source })
          .eq("id", target.id).is("attended_at", null);
      }
    }
  }

  const first = parsed.people[0];
  let payload: unknown = body;
  try { if (JSON.stringify(body).length > 20000) payload = { truncated: true, people: parsed.people.length, event: parsed.event }; } catch { payload = null; }
  await db.from("webinar_attendance_events").insert({
    source, event: parsed.event, email: first?.email ?? null, phone: first?.phone ?? null,
    counted_as_attendance: counts, matched_reservation_ids: marked, payload,
  }).then(() => undefined, () => undefined);

  return { event: parsed.event, people: parsed.people.length, counted: counts, marked: marked.length };
}
