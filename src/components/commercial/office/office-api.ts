import type { ScheduledCall } from "@/lib/aplicacao/call-rules";
import { listMyCalls } from "@/lib/aplicacao/aplicacao.functions";
import type { VoiceReport } from "./voice";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Look } from "@/lib/commercial/office/look";
import type { Talk } from "@/lib/commercial/office/helper";
import {
  officeAskHelper,
  officeGoal,
  officeIce,
  officeVoiceReport,
} from "@/lib/commercial/office/office.functions";
import type { Roster } from "@/lib/commercial/office/roster";
import type { GoalView } from "@/lib/commercial/office/rules";
import { resolveAvatarUrl } from "@/lib/avatar-cache";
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
  /** As minhas próximas calls. */
  calls: () => Promise<ScheduledCall[]>;
  photos: (ids: string[]) => Promise<{ id: string; photo: string | null }[]>;
  messages: () => Promise<SavedMessage[]>;
  sendMessage: (m: { id: string; channel: string; body: string }) => Promise<boolean>;
  saveLook: (userId: string, look: Look) => Promise<boolean>;
  beat: (x: number, y: number, zone: string) => void;
  lock: (zone: string, inside: string[]) => Promise<boolean>;
  unlock: (zone: string) => Promise<boolean>;
  admit: (zone: string, guest: string) => Promise<boolean>;
  setMeet: (zone: string, url: string) => Promise<boolean>;
  iceServers: () => Promise<RTCIceServer[]>;
  askHelper: (messages: Talk) => Promise<{ text: string } | { error: string }>;
  voiceReport?: (r: VoiceReport) => Promise<unknown>;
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
          return { ready: false, people: [], locked: [], admitted: [] };
        throw new Error("Não foi possível carregar a equipa.");
      }
      return { ready: true, ...(data as Omit<Roster, "ready">) };
    },
    goal: () => officeGoal(),
    calls: async () => (await listMyCalls()).calls,
    photos: async (ids) => {
      const fromServer = await commercialStaffPhotos().catch(() => null);
      if (fromServer) return fromServer;
      // Nos links de teste o servidor não tem a chave: lê-se com a conta de quem está a ver.
      const { data } = await client.from("profiles").select("id, avatar_url").in("id", ids);
      return Promise.all(
        ((data ?? []) as { id: string; avatar_url: string | null }[]).map(async (p) => ({
          id: p.id,
          photo: await resolveAvatarUrl(p.avatar_url),
        })),
      );
    },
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
    iceServers: async () => (await officeIce()).iceServers,
    askHelper: (messages) => officeAskHelper({ data: { messages } }),
    voiceReport: (r) => officeVoiceReport({ data: r }),
  };
}
