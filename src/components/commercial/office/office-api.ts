import type { SupabaseClient } from "@supabase/supabase-js";
import type { Look } from "@/lib/commercial/office/look";
import { officeGoal } from "@/lib/commercial/office/office.functions";
import type { Roster } from "@/lib/commercial/office/roster";
import type { GoalView } from "@/lib/commercial/office/rules";
import { commercialStaffPhotos } from "@/lib/commercial/team.functions";

export type SavedMessage = {
  id: string;
  channel: string;
  user_id: string;
  body: string;
  created_at: string;
};
/** Tudo o que o escritório pede ao servidor, num só sítio (e trocável nos testes). */
export type OfficeApi = {
  roster: () => Promise<Roster>;
  goal: () => Promise<GoalView>;
  photos: () => Promise<{ id: string; photo: string | null }[]>;
  messages: () => Promise<SavedMessage[]>;
  sendMessage: (m: { id: string; channel: string; body: string }) => Promise<boolean>;
  saveLook: (userId: string, look: Look) => Promise<boolean>;
  beat: (x: number, y: number, zone: string) => void;
  lock: (zone: string, inside: string[]) => Promise<boolean>;
  unlock: (zone: string) => Promise<boolean>;
  admit: (zone: string, guest: string) => Promise<boolean>;
  setMeet: (zone: string, url: string) => Promise<boolean>;
};

/** As tabelas e funções do escritório (migração 0063) só respondem à equipa: quem decide é a base. */
export function officeApi(client: SupabaseClient): OfficeApi {
  const yes = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await client.rpc(fn, args);
    return !error && data === true;
  };
  return {
    roster: async () => {
      const { data, error } = await client.rpc("office_roster");
      if (error) {
        // A função ainda não existe: o SQL não correu.
        if (error.code === "PGRST202" || error.code === "42883")
          return { ready: false, people: [], locked: [], admitted: [], meets: {} };
        throw new Error("Não foi possível carregar a equipa.");
      }
      return { ready: true, ...(data as Omit<Roster, "ready">) };
    },
    goal: () => officeGoal(),
    photos: () => commercialStaffPhotos(),
    messages: async () => {
      const { data } = await client
        .from("commercial_office_messages")
        .select("id, channel, user_id, body, created_at")
        .order("created_at", { ascending: false })
        .limit(200);
      return ((data ?? []) as SavedMessage[]).reverse();
    },
    sendMessage: async (m) => {
      const { error } = await client.from("commercial_office_messages").insert(m);
      return !error;
    },
    saveLook: async (user_id, look) => {
      const { error } = await client.from("commercial_office_people").upsert({ user_id, look });
      return !error;
    },
    beat: (x, y, zone) =>
      void client.rpc("office_beat", { _x: x, _y: y, _zone: zone }).then(() => null),
    lock: (zone, inside) => yes("office_lock", { _zone: zone, _inside: inside }),
    unlock: (zone) => yes("office_unlock", { _zone: zone }),
    admit: (zone, guest) => yes("office_admit", { _zone: zone, _guest: guest }),
    setMeet: (zone, url) => yes("office_set_meet", { _zone: zone, _url: url }),
  };
}
