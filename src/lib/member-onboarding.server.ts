import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

// No look-alike characters (0/O/o, 1/l/I/i) so the password is easy to read and type from the email.
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghjkmnpqrstuvwxyz";
const DIGITS = "23456789";
const ALPHABET = UPPER + LOWER + DIGITS;

function randomChar(set: string) {
  // Rejection sampling: no modulo bias.
  const limit = 256 - (256 % set.length);
  const buf = new Uint8Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return set[buf[0] % set.length];
  }
}

/**
 * Short readable password, e.g. "Kp7m-Xr4b-Tq9z": 12 random characters (~69 bits) in three groups of four,
 * always with upper, lower, digit and a symbol (the hyphen) so any Supabase strength rule accepts it.
 */
export function randomPassword() {
  for (;;) {
    const s = Array.from({ length: 12 }, () => randomChar(ALPHABET)).join("");
    if (/[A-Z]/.test(s) && /[a-z]/.test(s) && /[2-9]/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
  }
}

/** Credentials exist only during creation and the single welcome send, never in app storage or responses. */
export async function createMemberWithPassword(db: SupabaseClient<Database>, email: string, name?: string | null) {
  const password = randomPassword();
  const result = await db.auth.admin.createUser({
    email: email.trim().toLowerCase(),
    password,
    email_confirm: true,
    user_metadata: { display_name: name || email.split("@")[0] },
  });
  if (result.error) throw result.error;
  if (!result.data.user) throw new Error("Não foi possível criar a conta.");
  return { id: result.data.user.id, password };
}

/** Gives an existing member a fresh random password (used by "Enviar acesso"). */
export async function resetMemberPassword(db: SupabaseClient<Database>, userId: string) {
  const password = randomPassword();
  const result = await db.auth.admin.updateUserById(userId, { password });
  if (result.error) throw result.error;
  return password;
}

export async function sendNewMemberAccess(input: { email: string; name?: string | null; password: string; eventId: string; accessDescription?: string }) {
  const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
  return sendTemplateEmail("club-welcome", input.email, {
    templateData: { email: input.email, name: input.name?.split(" ")[0] || "membro", password: input.password, accessDescription: input.accessDescription },
    idempotencyKey: `club-welcome-${input.eventId}`,
  });
}