import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import {
  eventSchemas,
  latestState,
  OFFICE_CHANNEL,
  type OfficeEvent,
  type OfficePayload,
  type OfficeState,
} from "@/lib/commercial/office/protocol";

export type LinkStatus = "a-ligar" | "ligado" | "sem-ligacao";
type Handlers = {
  status: (s: LinkStatus) => void;
  /** Quem está no escritório agora, sem mim. */
  people: (all: Map<string, OfficeState>) => void;
  event: <E extends OfficeEvent>(name: E, payload: OfficePayload<E>) => void;
};

/**
 * Ligação em tempo real ao escritório (canal privado do Supabase). Volta a ligar-se sozinha.
 * O estado (onde estou, disponível, no Meet) vai na presença; os movimentos e avisos são mensagens soltas.
 */
export class OfficeLink {
  private channel: RealtimeChannel | null = null;
  private state: OfficeState | null = null;
  private closed = false;
  private tries = 0;
  private retry?: ReturnType<typeof setTimeout>;
  private trackTimer?: ReturnType<typeof setTimeout>;
  private lastTrack = 0;
  joined = false;

  constructor(
    private supabase: SupabaseClient,
    private meId: string,
    private on: Handlers,
  ) {
    void this.connect();
  }

  private async connect() {
    if (this.closed) return;
    this.on.status("a-ligar");
    // Canal privado: o servidor confirma quem sou pelo token da sessão.
    await this.supabase.realtime.setAuth().catch(() => {});
    if (this.closed) return;
    const c = this.supabase.channel(OFFICE_CHANNEL, {
      config: { private: true, broadcast: { self: false }, presence: { key: this.meId } },
    });
    this.channel = c;
    c.on("presence", { event: "sync" }, () => {
      const all = new Map<string, OfficeState>();
      for (const [id, metas] of Object.entries(c.presenceState())) {
        const s = id !== this.meId && latestState(metas);
        if (s) all.set(id, s);
      }
      this.on.people(all);
    });
    for (const name of Object.keys(eventSchemas) as OfficeEvent[])
      c.on("broadcast", { event: name }, ({ payload }) => {
        const p = eventSchemas[name].safeParse(payload);
        if (p.success) this.on.event(name, p.data as OfficePayload<typeof name>);
      });
    c.subscribe((status) => {
      if (this.closed || this.channel !== c) return;
      if (status === "SUBSCRIBED") {
        this.joined = true;
        this.tries = 0;
        this.on.status("ligado");
        this.flush();
      } else {
        this.joined = false;
        this.on.status("sem-ligacao");
        this.channel = null;
        void this.supabase.removeChannel(c);
        clearTimeout(this.retry);
        this.retry = setTimeout(
          () => void this.connect(),
          Math.min(30_000, 1500 * 2 ** this.tries++),
        );
      }
    });
  }

  send<E extends OfficeEvent>(event: E, payload: Omit<OfficePayload<E>, "from">) {
    if (this.joined)
      void this.channel?.send({
        type: "broadcast",
        event,
        payload: { from: this.meId, ...payload },
      });
  }
  /** Atualiza o meu estado; várias mudanças seguidas seguem juntas. */
  track(state: OfficeState) {
    this.state = state;
    clearTimeout(this.trackTimer);
    this.trackTimer = setTimeout(
      () => this.flush(),
      Math.max(60, this.lastTrack + 900 - Date.now()),
    );
  }
  private flush() {
    if (!this.joined || !this.state) return;
    this.lastTrack = Date.now();
    void this.channel?.track(this.state);
  }
  close() {
    this.closed = true;
    this.joined = false;
    clearTimeout(this.retry);
    clearTimeout(this.trackTimer);
    if (this.channel) void this.supabase.removeChannel(this.channel);
    this.channel = null;
  }
}
