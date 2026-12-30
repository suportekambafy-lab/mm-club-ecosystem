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
/**
 * O Supabase fecha o canal a quem mexer na presença mais de 5 vezes em 30 segundos.
 * Por isso a presença só diz quem cá está, de vez em quando; cada mudança segue logo numa mensagem "state".
 */
const PRESENCE_EVERY_MS = 8000;
/** O que se faz enquanto a ligação volta não se perde: segue logo que voltar, se ainda for recente. */
const HOLD_MS = 8000;
const HELD: OfficeEvent[] = [
  "rtc",
  "bell",
  "chat",
  "react",
  "call",
  "callAnswer",
  "knock",
  "answer",
];
type Handlers = {
  status: (s: LinkStatus) => void;
  /** Quem está no escritório agora, sem mim. */
  people: (all: Map<string, OfficeState>) => void;
  event: <E extends OfficeEvent>(name: E, payload: OfficePayload<E>) => void;
};

/**
 * Ligação em tempo real ao escritório (canal privado do Supabase). Volta a ligar-se sozinha.
 * A presença diz quem cá está; o estado de cada um, os movimentos e os avisos são mensagens soltas.
 */
export class OfficeLink {
  private channel: RealtimeChannel | null = null;
  private state: OfficeState | null = null;
  private closed = false;
  private tries = 0;
  private retry?: ReturnType<typeof setTimeout>;
  private trackTimer?: ReturnType<typeof setTimeout>;
  private stateTimer?: ReturnType<typeof setTimeout>;
  private lastTrack = 0;
  /** Último estado que cada colega me mandou por mensagem. */
  private heard = new Map<string, OfficeState>();
  private known = new Set<string>();
  private held: { at: number; event: OfficeEvent; payload: object }[] = [];
  joined = false;

  constructor(
    private supabase: SupabaseClient,
    private meId: string,
    private on: Handlers,
  ) {
    window.addEventListener("online", this.hurry);
    document.addEventListener("visibilitychange", this.hurry);
    void this.connect();
  }
  /** A rede voltou ou a pessoa voltou ao separador: não espera pela próxima tentativa. */
  private hurry = () => {
    if (document.hidden || !this.retry || this.channel) return;
    clearTimeout(this.retry);
    void this.connect();
  };

  private async connect() {
    this.retry = undefined;
    if (this.closed) return;
    this.on.status("a-ligar");
    // Canal privado: o servidor confirma quem sou pelo token da sessão.
    await this.supabase.realtime.setAuth().catch(() => {});
    if (this.closed) return;
    const c = this.supabase.channel(OFFICE_CHANNEL, {
      config: { private: true, broadcast: { self: false }, presence: { key: this.meId } },
    });
    this.channel = c;
    const tellPeople = () => {
      const all = new Map<string, OfficeState>();
      for (const [id, metas] of Object.entries(c.presenceState())) {
        const s = id !== this.meId && latestState([...metas, this.heard.get(id)]);
        if (s) all.set(id, s);
      }
      this.on.people(all);
      return all;
    };
    c.on("presence", { event: "sync" }, () => {
      const now = new Set([...tellPeople()].map(([id, s]) => `${id} ${s.session}`));
      // Chegou alguém: a presença pode estar atrasada, por isso digo-lhe já como estou.
      if ([...now].some((k) => !this.known.has(k))) this.tellState(100 + Math.random() * 400);
      this.known = now;
    });
    for (const name of Object.keys(eventSchemas) as OfficeEvent[])
      c.on("broadcast", { event: name }, ({ payload }) => {
        const p = eventSchemas[name].safeParse(payload);
        if (!p.success) return;
        if (name === "state") {
          const { from, state } = p.data as OfficePayload<"state">;
          const last = this.heard.get(from);
          if (from === this.meId || (last && latestState([last, state])?.n !== state.n)) return;
          this.heard.set(from, state);
          tellPeople();
        } else this.on.event(name, p.data as OfficePayload<typeof name>);
      });
    c.subscribe((status) => {
      if (this.closed || this.channel !== c) return;
      if (status === "SUBSCRIBED") {
        this.joined = true;
        this.tries = 0;
        this.on.status("ligado");
        this.flush();
        this.tellState(0);
        const fresh = Date.now() - HOLD_MS;
        for (const h of this.held.splice(0)) if (h.at > fresh) this.post(h.event, h.payload);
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
    if (this.joined) this.post(event, payload);
    else if (HELD.includes(event) && !this.closed)
      this.held.push({ at: Date.now(), event, payload });
  }
  private post(event: OfficeEvent, payload: object) {
    void this.channel?.send({
      type: "broadcast",
      event,
      payload: { from: this.meId, ...payload },
    });
  }
  /** Atualiza o meu estado; várias mudanças seguidas seguem juntas. */
  track(state: OfficeState) {
    this.state = state;
    this.tellState(60);
    clearTimeout(this.trackTimer);
    this.trackTimer = setTimeout(
      () => this.flush(),
      Math.max(60, this.lastTrack + PRESENCE_EVERY_MS - Date.now()),
    );
  }
  private tellState(wait: number) {
    this.stateTimer ??= setTimeout(() => {
      this.stateTimer = undefined;
      if (this.joined && this.state) this.post("state", { state: this.state });
    }, wait);
  }
  private flush() {
    clearTimeout(this.trackTimer);
    if (!this.joined || !this.state) return;
    this.lastTrack = Date.now();
    void this.channel?.track(this.state);
  }
  close() {
    this.closed = true;
    this.joined = false;
    window.removeEventListener("online", this.hurry);
    document.removeEventListener("visibilitychange", this.hurry);
    clearTimeout(this.retry);
    clearTimeout(this.trackTimer);
    clearTimeout(this.stateTimer);
    if (this.channel) void this.supabase.removeChannel(this.channel);
    this.channel = null;
  }
}
