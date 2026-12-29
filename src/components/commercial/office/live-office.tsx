import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lastActivity, SALE_EVENT, type SaleDetail } from "@/lib/commercial/office/activity";
import type { Look } from "@/lib/commercial/office/look";
import { HELPER, helperLines, helperStop } from "@/lib/commercial/office/helper";
import { ZONES, zoneAt } from "@/lib/commercial/office/map";
import type { OfficeEvent, OfficePayload, OfficeState } from "@/lib/commercial/office/protocol";
import { callReminderStage } from "@/lib/aplicacao/call-rules";
import {
  dayScores,
  parseLook,
  type Roster,
  type RosterRow,
  rosterTitle,
  seenLabel,
  startingLook,
  startingPoint,
  todayCounts,
} from "@/lib/commercial/office/roster";
import { canBeCalled, canHearSounds, canTalk, STATUS_INFO } from "@/lib/commercial/office/rules";
import type { Move, OfficeEngine, Person } from "./engine";
import { type LinkStatus, OfficeLink } from "./link";
import type { OfficeApi } from "./office-api";
import { type Ask, OfficeView } from "./office-view";
import { type ChatMessage, clock, first, Mark } from "./panels";
import { useOfficeStage } from "./use-stage";
import { useNewVersion } from "./use-new-version";
import { type MediaKind, OfficeVoice } from "./voice";

const AWAY_AFTER_MS = 10 * 60_000;
const BEAT_MS = 45_000;
/** Quem perde a rede por instantes não desaparece logo do mapa. */
const GONE_AFTER_MS = 6000;
const ANSWER_MS = 30_000;

export type LiveOfficeProps = {
  me: { id: string; name: string; title: string };
  /** Mostra os euros da meta (o servidor só os manda a quem tem acesso total). */
  full: boolean;
  api: OfficeApi;
  client: SupabaseClient;
  /** O botão que volta ao resto do Comercial. */
  exit?: ReactNode;
};
const newId = () =>
  crypto.randomUUID?.() ??
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16),
  );

/** Carrega a equipa e só depois abre a porta. */
export function LiveOffice(props: LiveOfficeProps) {
  const { api, me } = props;
  const [session, setSession] = useState(newId);
  const [elsewhere, setElsewhere] = useState(false);
  const roster = useQuery({
    queryKey: ["office-roster", me.id],
    queryFn: api.roster,
    refetchInterval: 120_000,
    refetchOnWindowFocus: false,
    retry: 2,
  });
  if (elsewhere)
    return (
      <Notice
        title="O escritório está aberto noutra janela"
        text="Só podes estar num sítio de cada vez."
        action="Usar aqui"
        onAction={() => {
          setSession(newId());
          setElsewhere(false);
        }}
      />
    );
  if (roster.isPending) return <Notice title="A abrir o escritório" text="Um momento." />;
  if (!roster.data)
    return (
      <Notice
        title="Não consegui abrir o escritório"
        text="Vê a tua ligação à internet e tenta outra vez."
        action="Tentar outra vez"
        onAction={() => void roster.refetch()}
      />
    );
  if (!roster.data.ready)
    return (
      <Notice
        title="Falta ligar o escritório"
        text="O escritório está pronto, mas falta correr o SQL dele no Supabase. Depois disso, abre esta página outra vez."
        action="Já corri, tentar"
        onAction={() => void roster.refetch()}
      />
    );
  return (
    <Office
      key={session}
      {...props}
      session={session}
      roster={roster.data}
      rosterAt={roster.dataUpdatedAt}
      reload={() => void roster.refetch()}
      onElsewhere={() => setElsewhere(true)}
    />
  );
}

function Notice(p: { title: string; text: string; action?: string; onAction?: () => void }) {
  return (
    <div className="mm-office">
      <div className="of-notice">
        <div className="of-card" role="status">
          <Mark />
          <h2>{p.title}</h2>
          <p>{p.text}</p>
          {p.action && (
            <button type="button" className="of-main" onClick={p.onAction}>
              {p.action}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const FIELD = { microphone: "mic", camera: "cam", screen: "screen" } as const;
type Waiting = { n: number; person: string } & ({ kind: "knock"; zone: string } | { kind: "call" });

/** O estado que escolhi sobrevive a recarregar a página: quem está em call continua em call. */
const STATUS_KEY = "mm-escritorio-estado";
const STATUS_KEPT_MS = 2 * 3600_000;
function keptStatus(id: string): Partial<Pick<Person, "status" | "message">> {
  try {
    const k = JSON.parse(sessionStorage.getItem(STATUS_KEY) ?? "null");
    if (k?.id !== id || Date.now() - k.at > STATUS_KEPT_MS || !(k.status in STATUS_INFO)) return {};
    return { status: k.status, message: String(k.message ?? "") };
  } catch {
    return {};
  }
}
function keepStatus({ id, status, message }: Person) {
  try {
    sessionStorage.setItem(STATUS_KEY, JSON.stringify({ id, status, message, at: Date.now() }));
  } catch {
    /* sem memória no navegador, o estado volta a "Disponível" */
  }
}

function Office({
  me,
  full,
  api,
  client,
  session,
  roster,
  rosterAt,
  reload,
  onElsewhere,
  exit,
}: LiveOfficeProps & {
  session: string;
  roster: Roster;
  /** Quando a lista chegou: serve para voltar a acertar as portas mesmo que venha igual. */
  rosterAt: number;
  reload: () => void;
  onElsewhere: () => void;
}) {
  const rows = useMemo(() => new Map(roster.people.map((r) => [r.id, r])), [roster]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const [status, setStatus] = useState<LinkStatus>("a-ligar");
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [sale, setSale] = useState<{ cents?: number; text: string } | null>(null);
  const link = useRef<OfficeLink | null>(null);
  const voice = useRef<OfficeVoice | null>(null);
  /** A janela de cada colega: muda quando ele volta a abrir o escritório. */
  const sessions = useRef(new Map<string, string>());
  const since = useRef(Date.now()),
    // Começa na hora atual, para uma janela nova contar sempre mais do que a antiga.
    count = useRef(Date.now());
  /** Último movimento que recebi de cada colega. */
  const lastMove = useRef(new Map<string, number>());
  const knocking = useRef<string | null>(null);
  /** Quem chamei e ainda não respondeu. */
  const calling = useRef<string | null>(null);
  /** Já sei quem cá está. Antes disso, uma sala cheia parece vazia. */
  const met = useRef(false);
  const turn = useRef(0),
    knockTurn = useRef(0);
  const autoAway = useRef(false);
  const celebrated = useRef(new Set<string>());
  const firstTime = useRef(!parseLook(rows.get(me.id)?.look));

  const makePerson = useCallback(
    (id: string, r: RosterRow | undefined, s?: OfficeState): Person => ({
      id,
      name: (id === me.id ? me.name : r?.name) || s?.name || "Colega",
      title: (id === me.id ? me.title : s?.title) || (r ? rosterTitle(r) : ""),
      look: parseLook(s?.look) ?? parseLook(r?.look) ?? startingLook(id),
      status: s?.status ?? "disponivel",
      message: s?.message ?? "",
      mic: s?.mic ?? false,
      cam: s?.cam ?? false,
      screen: s?.screen ?? false,
      hand: s?.hand ?? false,
      x: s?.at.x ?? 0,
      y: s?.at.y ?? 0,
      dir: s?.at.dir ?? "down",
      seat: null,
      today: r ? todayCounts(r) : [],
    }),
    [me],
  );

  const stage = useOfficeStage(me.id, {
    onStart: (e) => {
      roster.locked.forEach((z) => e.locked.add(z));
      roster.admitted.forEach((z) => e.admitted.add(z));
      const mine = rows.get(me.id);
      const at = startingPoint(mine, (p) => {
        const z = zoneAt(p.x, p.y).id;
        return e.locked.has(z) && !e.admitted.has(z);
      });
      e.add({ ...makePerson(me.id, mine), ...keptStatus(me.id), ...at, dir: "up" });
      const { id, name, title, look } = HELPER,
        { to } = helperStop(Date.now());
      e.add({ ...makePerson(id, undefined), name, title, look, ...to });
    },
    onMove: (move) => {
      link.current?.send("move", { move, n: ++count.current });
      if (move.k === "stop") share();
    },
    onLockedDoor: (z) => knockAt(z),
    onRing: () => {
      stage.ring(bellVolume());
      link.current?.send("bell", {});
      notify("Tocaste o sino. Todo o escritório ouviu.");
    },
  });
  const { engineRef, ready, notify, later } = stage;
  const hears = () => {
    const e = engineRef.current;
    return Boolean(e?.me && canHearSounds(e.me.status, e.zoneOf(me.id).id));
  };

  /** O sino ouve-se sempre; baixinho para quem não quer ser incomodado. */
  const bellVolume = () => (hears() ? 1 : 0.3);

  /** Diz a todos como estou agora. */
  const share = useCallback(() => {
    const e = engineRef.current;
    if (!e) return;
    const { name, title, look, status, message, mic, cam, screen, hand } = e.me,
      at = e.spot as OfficeState["at"];
    link.current?.track({
      session,
      since: since.current,
      n: ++count.current,
      name,
      title,
      look,
      status,
      message,
      mic,
      cam,
      screen,
      hand,
      at,
      walking: e.isMoving(me.id),
    });
  }, [engineRef, session, me.id]);
  const inside = (e: OfficeEngine, zone: string) =>
    [...e.people.keys()].filter((id) => id !== HELPER.id && e.zoneOf(id).id === zone);
  const nameOf = (id: string) =>
    first(engineRef.current?.people.get(id)?.name ?? rowsRef.current.get(id)?.name ?? "Colega");
  const setLocked = (zone: string, locked: boolean) => {
    const e = engineRef.current;
    if (!e) return;
    if (locked) e.locked.add(zone);
    else {
      e.locked.delete(zone);
      e.admitted.delete(zone);
      if (knocking.current === zone) {
        knocking.current = null;
        notify("A sala abriu. Podes entrar.");
      }
      setWaiting((w) => w.filter((k) => k.kind !== "knock" || k.zone !== zone));
    }
    stage.refresh();
  };
  /** Cada venda festeja-se uma vez por pessoa, venha o aviso de onde vier. */
  const celebrate = (id: string, info?: { cents: number; text?: string }) => {
    const e = engineRef.current;
    if (!e || celebrated.current.has(id)) return false;
    celebrated.current.add(id);
    const shown = { cents: info?.cents, text: info?.text ?? "Parabéns, equipa!" };
    setSale(shown);
    later(7000, () => setSale((s) => (s === shown ? null : s)));
    e.celebrate();
    stage.ring(bellVolume());
    void goal.refetch();
    reload();
    return true;
  };
  const addMessage = (m: ChatMessage) =>
    setChat((c) => (c.some((k) => k.id === m.id) ? c : [...c.slice(-299), m]));
  const showBubble = (id: string, channel: string, text: string) => {
    const e = engineRef.current;
    if (!e?.people.has(id)) return;
    if (channel === "geral" || e.zoneOf(me.id).id === channel)
      e.say(id, text.length > 38 ? `${text.slice(0, 36)}…` : text);
  };

  /* ---------- o que chega dos colegas ---------- */
  const gone = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const onPeople = (all: Map<string, OfficeState>) => {
    const e = engineRef.current;
    if (!e) return;
    met.current = true;
    for (const [id, s] of all) {
      sessions.current.set(id, s.session);
      clearTimeout(gone.current.get(id));
      gone.current.delete(id);
      const known = e.people.get(id);
      if (!known) {
        const p = makePerson(id, rowsRef.current.get(id), s);
        e.add(p);
        e.follow(id, s.at);
        // Alguém que ainda não estava na lista (entrou hoje para a equipa).
        if (!rowsRef.current.has(id)) reload();
        continue;
      }
      const look = parseLook(s.look);
      e.update(id, {
        status: s.status,
        message: s.message,
        mic: s.mic,
        cam: s.cam,
        screen: s.screen,
        hand: s.hand,
        ...(look && JSON.stringify(look) !== JSON.stringify(known.look) ? { look } : {}),
      });
      // A presença só corrige a posição se me escapou o último movimento; se vier atrasada, não conta.
      if (
        !s.walking &&
        s.n > (lastMove.current.get(id) ?? 0) &&
        Math.hypot(known.x - s.at.x, known.y - s.at.y) > 0.3
      )
        e.follow(id, s.at);
    }
    for (const id of e.people.keys())
      if (id !== me.id && id !== HELPER.id && !all.has(id) && !gone.current.has(id))
        gone.current.set(
          id,
          setTimeout(() => {
            gone.current.delete(id);
            lastMove.current.delete(id);
            engineRef.current?.remove(id);
            setWaiting((w) => w.filter((k) => k.person !== id));
            reload();
          }, GONE_AFTER_MS),
        );
  };
  const onEvent = <E extends OfficeEvent>(name: E, payload: OfficePayload<E>) => {
    const e = engineRef.current;
    if (!e) return;
    const from = payload.from,
      on = {
        // O estado já chega tratado por onPeople.
        state: () => {},
        move: (p: OfficePayload<"move">) => {
          e.catchUp();
          lastMove.current.set(from, p.n);
          e.follow(from, p.move as Move);
        },
        react: (p: OfficePayload<"react">) => e.people.has(from) && e.react(from, p.emoji),
        bell: () => {
          stage.ring(bellVolume());
          notify(`${nameOf(from)} tocou o sino!`);
        },
        chat: (p: OfficePayload<"chat">) => {
          addMessage({
            id: p.id,
            channel: p.channel,
            from,
            text: p.text,
            at: clock(new Date(p.at)),
            fresh: true,
          });
          showBubble(from, p.channel, p.text);
        },
        takeover: (p: OfficePayload<"takeover">) => {
          if (from === me.id && p.session !== session) onElsewhere();
        },
        lock: (p: OfficePayload<"lock">) => {
          setLocked(p.zone, p.locked);
          reload();
          if (p.locked && e.zoneOf(me.id).id === p.zone) e.admitted.add(p.zone);
        },
        meet: () => reload(),
        knock: (p: OfficePayload<"knock">) => {
          if (!e.locked.has(p.zone) || e.zoneOf(me.id).id !== p.zone) return;
          showAsk({ kind: "knock", person: from, zone: p.zone });
        },
        answer: (p: OfficePayload<"answer">) => {
          dismiss(p.to);
          if (p.to !== me.id || knocking.current !== p.zone) return;
          knocking.current = null;
          if (!p.ok) return notify(`${nameOf(from)} está ocupado agora. Tenta mais tarde.`);
          e.admitted.add(p.zone);
          reload();
          notify(`${nameOf(from)} deixou-te entrar.`);
          stage.goDoor(p.zone, "dentro");
        },
        call: (p: OfficePayload<"call">) => {
          if (p.to !== me.id) return;
          if (!canBeCalled(e.me.status, e.zoneOf(me.id).id)) {
            link.current?.send("callAnswer", { to: from, ok: false });
            return;
          }
          showAsk({ kind: "call", person: from });
        },
        callAnswer: (p: OfficePayload<"callAnswer">) => {
          if (p.to !== me.id) return;
          if (calling.current === from) calling.current = null;
          notify(p.ok ? `${nameOf(from)} vem aí.` : `${nameOf(from)} não pode agora.`);
        },
        rtc: (p: OfficePayload<"rtc">) => {
          if (p.to === me.id) void voice.current?.receiveSignal(from, p);
        },
        sale: (p: OfficePayload<"sale">) => void celebrate(p.id),
      };
    (on[name] as (p: OfficePayload<E>) => void)(payload);
  };
  /** Mostra o pedido de alguém até eu responder, ou até passar tempo a mais. */
  const showAsk = (
    w: { person: string } & ({ kind: "knock"; zone: string } | { kind: "call" }),
  ) => {
    const n = ++turn.current;
    setWaiting((all) => [...all.filter((k) => k.person !== w.person), { ...w, n }]);
    if (hears()) stage.knockSound();
    later(ANSWER_MS, () => setWaiting((all) => all.filter((k) => k.n !== n)));
  };
  const dismiss = (person: string) => setWaiting((w) => w.filter((k) => k.person !== person));
  const live = useRef({ onPeople, onEvent, share });
  live.current = { onPeople, onEvent, share };

  /* ---------- ligação ---------- */
  useEffect(() => {
    if (!ready) return;
    const pending = gone.current;
    const l = new OfficeLink(client, me.id, {
      status: (s) => {
        setStatus(s);
        if (s === "ligado") l.send("takeover", { session });
      },
      people: (all) => live.current.onPeople(all),
      event: (n, p) => live.current.onEvent(n, p),
    });
    link.current = l;
    live.current.share();
    const v = new OfficeVoice(me.id, {
      send: (to, signal) => l.send("rtc", { to, ...signal }),
      ice: () => api.iceServers(),
      change: () => stage.refresh(),
      error: (text) => notify(text),
      ended: (kind) => {
        engineRef.current?.update(me.id, { [FIELD[kind]]: false });
        live.current.share();
      },
      report: (r) => void api.voiceReport?.(r).catch(() => {}),
    });
    voice.current = v;
    // Quem está ao alcance, com que volume, e quem está a falar.
    const tick = setInterval(() => {
      const e = engineRef.current;
      if (!e?.me) return;
      e.catchUp();
      v.update(
        e.hearing().flatMap(({ person, volume }) => {
          const s = sessions.current.get(person.id);
          return s ? [{ id: person.id, session: s, volume }] : [];
        }),
      );
      for (const id of v.speaking()) if (e.people.has(id)) e.speak(id, 500);
    }, 200);
    return () => {
      clearInterval(tick);
      v.close();
      voice.current = null;
      l.close();
      link.current = null;
      pending.forEach(clearTimeout);
      pending.clear();
    };
    // Uma ligação por sessão: o resto lê-se por referência.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, session]);

  useEffect(() => {
    void api.messages().then((list) =>
      setChat((now) => {
        const old = list.map((m) => ({
          id: m.id,
          channel: m.channel,
          from: m.user_id,
          text: m.body,
          at: messageTime(m.created_at),
        }));
        const had = new Map(now.map((m) => [m.id, m])),
          saved = new Set(old.map((m) => m.id));
        return [...old.map((m) => had.get(m.id) ?? m), ...now.filter((m) => !saved.has(m.id))];
      }),
    );
  }, [api, status === "ligado"]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Durante um corte perdem-se avisos: ao voltar, pergunta-se à base como estão as portas. */
  const wasOn = useRef(false);
  useEffect(() => {
    if (status !== "ligado") return;
    if (wasOn.current) reload();
    wasOn.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);
  useEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    roster.admitted.forEach((z) => e.admitted.add(z));
    for (const z of roster.locked) if (!e.locked.has(z) && inside(e, z).length) setLocked(z, true);
    for (const z of [...e.locked]) if (!roster.locked.includes(z)) setLocked(z, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rosterAt]);

  /* ---------- sinal de vida, portas esquecidas e ausência automática ---------- */
  useEffect(() => {
    if (!ready) return;
    const beat = () => {
      const e = engineRef.current;
      if (e) api.beat(e.me.x, e.me.y, e.zoneOf(me.id).id);
    };
    beat();
    const a = setInterval(beat, BEAT_MS);
    const opened = Date.now();
    const b = setInterval(() => {
      const e = engineRef.current;
      if (!e) return;
      // Uma sala trancada sem ninguém lá dentro abre-se.
      if (link.current?.joined && Date.now() - opened > 15_000)
        for (const z of [...e.locked]) if (!inside(e, z).length) setLocked(z, false);
      const idle = Date.now() - Math.max(lastActivity(), opened) > AWAY_AFTER_MS;
      if (idle && e.me.status === "disponivel" && !(e.me.mic || e.me.cam || e.me.screen)) {
        autoAway.current = true;
        e.update(me.id, { status: "ausente" });
        share();
      } else if (!idle && autoAway.current) {
        autoAway.current = false;
        if (e.me.status === "ausente") e.update(me.id, { status: "disponivel" });
        share();
      }
    }, 5000);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, api]);

  /** Ao mudar de sala: se fui o último a sair, destranco-a. */
  const myZone = engineRef.current?.me && engineRef.current.zoneOf(me.id).id;
  const lastZone = useRef(myZone);
  useEffect(() => {
    const e = engineRef.current,
      before = lastZone.current;
    lastZone.current = myZone;
    if (e && before && before !== myZone && e.locked.has(before) && !inside(e, before).length) {
      setLocked(before, false);
      void api.unlock(before);
      link.current?.send("lock", { zone: before, locked: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myZone]);

  /* ---------- vendas e meta ---------- */
  const goal = useQuery({
    queryKey: ["office-goal", me.id],
    queryFn: api.goal,
    refetchInterval: 60_000,
    retry: 1,
  });
  const photos = useQuery({
    queryKey: ["office-photos", me.id, roster.people.length],
    queryFn: () => api.photos(roster.people.map((p) => p.id)),
    enabled: roster.people.length > 0,
    staleTime: 30 * 60_000,
    retry: false,
  });
  const calls = useQuery({
    queryKey: ["office-calls", me.id],
    queryFn: api.calls,
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
    retry: 1,
  });
  /** À hora da call pergunta se quero ficar "Em call", uma vez por call. */
  const asked = useRef(new Set<string>());
  const [callNow, setCallNow] = useState<string | null>(null);
  useEffect(() => {
    const check = () => {
      for (const c of calls.data ?? []) {
        const stage = callReminderStage(c.call_scheduled_at, Date.now()),
          key = `${c.id}${c.call_scheduled_at}${stage}`;
        if (!stage || asked.current.has(key)) continue;
        asked.current.add(key);
        const name = c.nome || "um contacto";
        if (stage === "soon")
          notify(`Tens call com ${name} às ${clock(new Date(c.call_scheduled_at))}.`);
        else if (engineRef.current?.me.status !== "call") {
          setCallNow(name);
          later(3 * 60_000, () => setCallNow(null));
        }
      }
    };
    check();
    const t = setInterval(check, 15_000);
    return () => clearInterval(t);
  }, [calls.data, notify, later, engineRef]);
  const celebrateRef = useRef(celebrate);
  celebrateRef.current = celebrate;
  useEffect(() => {
    const f = (ev: Event) => {
      const d = (ev as CustomEvent<SaleDetail>).detail;
      ev.preventDefault();
      celebrateRef.current(d.id, d);
      // O suporte não recebe o aviso das vendas: chega-lhe por aqui, sem valores.
      // Os fechos à mão ("lead:") já chegam a cada um com um número diferente: não se repetem.
      if (!d.id.startsWith("lead:")) link.current?.send("sale", { id: d.id });
    };
    window.addEventListener(SALE_EVENT, f);
    return () => window.removeEventListener(SALE_EVENT, f);
  }, []);
  const view = useMemo(() => {
    const g = goal.data;
    if (!g || full) return g ?? null;
    return { ...g, money: undefined, steps: g.steps.map(({ cents: _, ...s }) => s) };
  }, [goal.data, full]);
  const month = new Date().toLocaleDateString("pt-PT", { month: "long" });
  useEffect(() => {
    const e = engineRef.current;
    if (e)
      e.goalText = view
        ? {
            big: `${view.percent}% da ${view.tier}.ª meta`,
            small: month.toUpperCase(),
            percent: view.percent,
          }
        : { big: "Meta do mês", small: month.toUpperCase(), percent: 0 };
  }, [view, month, ready, engineRef]);
  useEffect(() => {
    const e = engineRef.current;
    if (e)
      for (const [id, r] of rows)
        if (e.people.has(id)) Object.assign(e.people.get(id)!, { today: todayCounts(r) });
  }, [rows, engineRef]);

  // O assistente vai dizendo os números do dia; a próxima call só aparece a quem a tem.
  useEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    e.helperSays = (turn) => {
      const next = calls.data
          ?.map((c) => new Date(c.call_scheduled_at))
          .find((d) => d.getTime() > Date.now()),
        lines = helperLines({
          goal: view,
          people: [...rows.values()],
          nextCall: next?.toDateString() === new Date().toDateString() ? next : undefined,
        });
      return lines[turn % lines.length];
    };
  }, [view, rows, calls.data, ready, engineRef]);

  /* ---------- o que eu faço ---------- */
  const set = (patch: Partial<Person>) => {
    const e = engineRef.current;
    if (!e) return;
    if (patch.status) autoAway.current = false;
    // Ao telefone com um cliente, o escritório deixa de me ouvir e de me ver.
    if (patch.status === "call") patch = { ...patch, mic: false, cam: false, screen: false };
    else if ((patch.mic || patch.cam || patch.screen) && !canTalk(e.me.status))
      return notify('Estás "Em call". Muda o teu estado para falares com a equipa.');
    const { mic, cam, screen, ...rest } = patch;
    for (const [kind, on] of [
      ["microphone", mic],
      ["camera", cam],
      ["screen", screen],
    ] as [MediaKind, boolean | undefined][]) {
      if (on === undefined || on === e.me[FIELD[kind]]) continue;
      if (!on) e.update(me.id, { [FIELD[kind]]: false });
      void voice.current?.setMine(kind, on).then((ok) => {
        if (!on || !ok) return;
        // Entretanto posso ter passado a "Em call".
        if (!canTalk(engineRef.current?.me.status ?? "call"))
          return void voice.current?.setMine(kind, false);
        engineRef.current?.update(me.id, { [FIELD[kind]]: true });
        share();
        stage.refresh();
      });
    }
    e.update(me.id, rest);
    if (rest.status || rest.message !== undefined) keepStatus(e.me);
    share();
  };
  const toggleLock = () => {
    const e = engineRef.current;
    if (!e) return;
    const zone = e.zoneOf(me.id).id,
      now = !e.locked.has(zone);
    const others = inside(e, zone);
    void (now ? api.lock(zone, others) : api.unlock(zone)).then((ok) => {
      if (!ok) return notify("Não consegui mudar a porta. Tenta outra vez.");
      e.admitted.add(zone);
      setLocked(zone, now);
      link.current?.send("lock", { zone, locked: now });
      reload();
      notify(
        now ? "Sala trancada. Quem quiser entrar tem de bater à porta." : "Sala aberta outra vez.",
      );
    });
  };
  const knockAt = (zone: string) => {
    const e = engineRef.current;
    if (!e) return;
    const name = ZONES.find((k) => k.id === zone)!.name;
    if (!link.current?.joined || !met.current)
      return notify("Ainda estou a ligar ao escritório. Tenta daqui a uns segundos.");
    if (!inside(e, zone).length) {
      setLocked(zone, false);
      stage.goZone(zone);
      return;
    }
    stage.goDoor(zone, "fora");
    if (knocking.current === zone) return;
    knocking.current = zone;
    const n = (knockTurn.current = ++turn.current);
    link.current?.send("knock", { zone });
    notify(`Bateste à porta: ${name}. À espera de resposta.`);
    later(ANSWER_MS, () => {
      if (knocking.current !== zone || knockTurn.current !== n) return;
      knocking.current = null;
      notify("Ninguém abriu a porta. Tenta mais tarde.");
    });
  };
  const call = (p: Person) => {
    const e = engineRef.current;
    if (!e?.people.has(p.id)) return;
    if (!canBeCalled(p.status, e.zoneOf(p.id).id)) {
      const why = p.status !== "disponivel" ? STATUS_INFO[p.status].label : "Foco";
      return notify(`${first(p.name)} está em "${why}" e não recebe chamadas agora.`);
    }
    link.current?.send("call", { to: p.id });
    notify(`Chamaste ${first(p.name)}. À espera de resposta.`);
    if (calling.current === p.id) return;
    calling.current = p.id;
    later(ANSWER_MS, () => {
      if (calling.current !== p.id) return;
      calling.current = null;
      notify(`${first(p.name)} não respondeu. Tenta mais tarde.`);
    });
  };
  const onSend = (channel: string, text: string) => {
    const m = { id: newId(), channel, body: text },
      at = new Date();
    addMessage({ id: m.id, channel, from: me.id, text, at: clock(at) });
    showBubble(me.id, channel, text);
    void api.sendMessage(m).then((ok) => {
      if (ok) link.current?.send("chat", { id: m.id, channel, text, at: at.toISOString() });
      else {
        setChat((c) => c.filter((k) => k.id !== m.id));
        notify("A mensagem não foi enviada. Tenta outra vez.");
      }
    });
  };
  const saveLook = (look: Look) => {
    set({ look });
    void api
      .saveLook(me.id, look)
      .then((ok) => !ok && notify("Não consegui guardar o teu boneco. Tenta outra vez."));
  };

  const update = useNewVersion();
  const e = engineRef.current;
  const w = waiting.find((k) => e?.people.has(k.person)),
    from = w && e?.people.get(w.person);
  const ask: Ask | null =
    w && from
      ? w.kind === "knock"
        ? {
            title: `${first(from.name)} está a bater à porta`,
            sub: ZONES.find((z) => z.id === w.zone)!.name,
            from,
            yes: "Deixar entrar",
            no: "Agora não",
            answer: (ok) => {
              dismiss(w.person);
              void (ok ? api.admit(w.zone, w.person) : Promise.resolve(true)).then((done) =>
                done
                  ? link.current?.send("answer", { to: w.person, zone: w.zone, ok })
                  : notify("Não consegui abrir a porta. Tenta outra vez."),
              );
            },
          }
        : {
            title: `${first(from.name)} está a chamar-te`,
            sub: `Está aqui: ${e!.zoneOf(from.id).name}`,
            from,
            yes: `Ir ter com ${first(from.name)}`,
            no: "Agora não",
            answer: (ok) => {
              dismiss(w.person);
              link.current?.send("callAnswer", { to: w.person, ok });
              if (ok) stage.goTo(from);
            },
          }
      : callNow
        ? {
            title: `Está na hora da tua call com ${callNow}`,
            sub: "Em call, ninguém do escritório te ouve nem te chama.",
            yes: 'Ficar "Em call"',
            no: "Agora não",
            answer: (ok) => {
              setCallNow(null);
              if (ok) set({ status: "call" });
            },
          }
        : update.ready
          ? {
              title: "Há uma versão nova do escritório",
              sub: "Demora uns segundos e voltas ao mesmo sítio.",
              yes: "Atualizar",
              no: "Mais tarde",
              answer: (ok) => {
                if (!ok) return update.snooze();
                if (e) api.beat(e.me.x, e.me.y, e.zoneOf(me.id).id);
                setTimeout(() => location.reload(), 500);
              },
            }
          : null;
  const online = e?.people;
  return (
    <OfficeView
      stage={stage}
      model={{
        note:
          status === "ligado"
            ? undefined
            : status === "a-ligar"
              ? "A ligar…"
              : "Sem ligação, a tentar de novo",
        offline: roster.people
          .filter((r) => r.id !== me.id && !online?.has(r.id))
          .map((r) => ({
            id: r.id,
            name: r.name || "Colega",
            title: rosterTitle(r),
            look: parseLook(r.look) ?? startingLook(r.id),
            seen: seenLabel(r.seen),
          })),
        who: (id) => {
          const p = online?.get(id),
            r = rows.get(id);
          return (
            p ?? (r && { name: r.name || "Colega", look: parseLook(r.look) ?? startingLook(id) })
          );
        },
        photo: (id) => photos.data?.find((p) => p.id === id)?.photo,
        chat,
        onSend,
        goal: view,
        goalNote: goal.isError ? "A meta do mês não está disponível agora" : undefined,
        month,
        media: (id, kind) => voice.current?.media(id, kind),
        linked: (id) => voice.current?.connected(id) ?? false,
        exit,
        scores: dayScores(roster.people),
        calls: calls.data
          ? calls.data.map((c) => ({
              id: c.id,
              name: c.nome || "Contacto",
              at: callTime(c.call_scheduled_at),
              soon: callReminderStage(c.call_scheduled_at, Date.now()) !== null,
            }))
          : null,
        ask,
        sale,
        askHelper: api.askHelper,
        toggleLock,
        meets: roster.meets ?? {},
        saveMeet: async (zone, url) => {
          const ok = await api.setMeet(zone, url);
          if (ok) {
            reload();
            link.current?.send("meet", { zone });
          }
          return ok;
        },
        call,
        react: (emoji) => {
          e?.react(me.id, emoji);
          link.current?.send("react", { emoji });
        },
        set,
        saveLook,
        firstTime: firstTime.current,
      }}
    />
  );
}

function callTime(iso: string) {
  const d = new Date(iso),
    days = Math.round(
      (new Date(iso).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5,
    );
  const day =
    days === 0
      ? "Hoje"
      : days === 1
        ? "Amanhã"
        : d.toLocaleDateString("pt-PT", { weekday: "short", day: "numeric", month: "short" });
  return `${day}, ${clock(d)}`;
}
function messageTime(iso: string) {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? clock(d)
    : `${d.toLocaleDateString("pt-PT", { day: "numeric", month: "short" })}, ${clock(d)}`;
}
