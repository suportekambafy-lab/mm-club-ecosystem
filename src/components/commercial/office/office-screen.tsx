import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  ChevronDown,
  ChevronUp,
  DoorOpen,
  Hand,
  LayoutGrid,
  Lock,
  LocateFixed,
  LockOpen,
  MessageCircle,
  Mic,
  MicOff,
  Minus,
  MonitorUp,
  PanelLeft,
  Plus,
  Send,
  Shirt,
  Smile,
  Users,
  Video,
  VideoOff,
  Volume2,
  X,
} from "lucide-react";
import {
  EXTRAS,
  HAIR_COLORS,
  HAIR_STYLES,
  type Look,
  OUTFITS,
  SHIRTS,
  SKINS,
} from "@/lib/commercial/office/look";
import { BELL, ZONES } from "@/lib/commercial/office/map";
import {
  canBeCalled,
  type GoalView,
  type Status,
  STATUS_INFO,
  STATUS_MESSAGE_MAX,
  STATUSES,
} from "@/lib/commercial/office/rules";
import {
  DEMO_CHAT,
  DEMO_GOAL,
  DEMO_LINES,
  DEMO_ME,
  DEMO_REPLIES,
  type DemoGoal,
  demoGoalView,
  demoPeople,
  OFFLINE,
  type ChatMessage,
} from "./demo";
import { OfficeEngine, type Person } from "./engine";
import { playBell } from "./bell";
import { BellIcon, Portrait } from "./portrait";
import "./office.css";

const REACTIONS = ["👋", "👍", "😂", "❤️", "🎉", "☕"];
const euro = (cents: number) =>
  new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
    useGrouping: true,
  })
    .format(cents / 100)
    .replace(/\u00a0/g, " ");
const first = (name: string) => name.split(" ")[0];
const time = () => new Date().toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });
type Tab = "pessoas" | "salas" | "chat";
type Knock = { zone: string; person: string };
const small = () => window.innerWidth < 760;

/** Ecrã do Escritório MM Club, para já com pessoas e números de exemplo. */
export function OfficeScreen() {
  const canvas = useRef<HTMLCanvasElement>(null),
    engineRef = useRef<OfficeEngine | null>(null),
    audio = useRef<AudioContext | null>(null);
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const [ready, setReady] = useState(false);
  const [panel, setPanel] = useState(() => !small());
  const [tab, setTab] = useState<Tab>("pessoas");
  const [selected, setSelected] = useState<string | null>(null);
  const [menu, setMenu] = useState<"estado" | "reacoes" | null>(null);
  const [grid, setGrid] = useState(false);
  const [editor, setEditor] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [knock, setKnock] = useState<Knock | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [sale, setSale] = useState<{ who: string; cents: number } | null>(null);
  const [full, setFull] = useState(true);
  const [goal, setGoal] = useState<DemoGoal>(DEMO_GOAL);
  const [chat, setChat] = useState<ChatMessage[]>(DEMO_CHAT);
  const [help, setHelp] = useState(true);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = useCallback((ms: number, f: () => void) => {
    timers.current.push(setTimeout(f, ms));
  }, []);
  const notify = useCallback(
    (t: string) => {
      setToast(t);
      later(4200, () => setToast((c) => (c === t ? null : c)));
    },
    [later],
  );

  /** Quem está a vir ter comigo ou a bater à porta não vai passear a meio. */
  const busy = useRef(new Set<string>());
  const whenStill = useCallback(
    (id: string, f: () => void, tries = 60) => {
      later(250, () => {
        const en = engineRef.current;
        if (!en) return;
        if (en.isMoving(id) && tries > 0) whenStill(id, f, tries - 1);
        else f();
      });
    },
    [later],
  );
  const simulated = useRef(false);
  const warnSimulated = () => {
    if (simulated.current) return;
    simulated.current = true;
    notify("Nesta demonstração, a voz e a câmara são só simuladas.");
  };

  const bellClick = useRef<() => void>(() => {});
  const lastRing = useRef(0);
  const askEntry = useRef<(zone: string) => void>(() => {});
  useEffect(() => {
    if (!canvas.current) return;
    const e = new OfficeEngine(canvas.current, DEMO_ME, {
      onChange: refresh,
      onPerson: (id) => {
        setSelected(id);
        setMenu(null);
        if (small()) setPanel(false);
      },
      onLockedDoor: (z) => askEntry.current(z),
      onBell: () => bellClick.current(),
    });
    demoPeople().forEach((p) => e.add(p));
    e.locked.add("gestor");
    engineRef.current = e;
    if (import.meta.env?.DEV) (window as unknown as { __office?: OfficeEngine }).__office = e;
    setReady(true);
    const list = timers.current;
    return () => {
      e.destroy();
      list.forEach(clearTimeout);
      engineRef.current = null;
    };
  }, []);

  /* ---------- vida de exemplo: conversas, passeios e reações ---------- */
  useEffect(() => {
    if (!ready) return;
    const wander = ["marta", "tiago", "bruno", "sofia", "lara"],
      homes = new Map(demoPeople().map((p) => [p.id, { x: p.x, y: p.y }]));
    const spots = [
      { x: 39, y: 40.4 },
      { x: 28, y: 33.5 },
      { x: 45, y: 40 },
      { x: 33.5, y: 33.6 },
      { x: 22, y: 26 },
    ];
    let turn = 0;
    const talk = setInterval(() => {
      const e = engineRef.current;
      if (!e || document.hidden) return;
      const near = e.hearing().filter((h) => h.person.mic && h.person.status !== "ausente"),
        other = [...e.people.values()].filter((p) => p.mic && p.id !== DEMO_ME);
      const p =
        near.length && turn % 3 ? near[turn % near.length].person : other[turn % other.length];
      turn++;
      if (p) {
        if (near.some((n) => n.person.id === p.id) && turn % 4 === 0)
          e.say(p.id, DEMO_LINES[turn % DEMO_LINES.length], 3000);
        else e.speak(p.id, 1500 + (turn % 3) * 700);
      }
    }, 2100);
    const walk = setInterval(() => {
      const e = engineRef.current;
      if (!e || document.hidden) return;
      const id = wander[turn % wander.length],
        p = e.people.get(id)!;
      if (e.isMoving(id) || busy.current.has(id)) return;
      e.walkTo(id, p.seat ? spots[turn % spots.length] : homes.get(id)!);
    }, 7000);
    return () => {
      clearInterval(talk);
      clearInterval(walk);
    };
  }, [ready]);

  const e = engineRef.current;
  const view: GoalView = useMemo(() => demoGoalView(goal, full), [goal, full]);
  useEffect(() => {
    const en = engineRef.current;
    if (!en) return;
    en.goalText = {
      big: `${view.percent}% da ${view.tier}.ª meta`,
      small: "DEZEMBRO",
      percent: view.percent,
    };
  }, [view, ready]);
  useEffect(() => {
    const set = () =>
      engineRef.current?.setInsets(
        small()
          ? { left: 0, top: 110, bottom: 96 }
          : { left: panel ? 320 : 0, top: 84, bottom: 96 },
      );
    set();
    window.addEventListener("resize", set);
    return () => window.removeEventListener("resize", set);
  }, [panel, ready]);

  const me = e?.me,
    zone = e?.zoneOf(DEMO_ME),
    hearing = e?.hearing() ?? [];
  const lockable = zone && ZONES.find((z) => z.id === zone.id)?.door;
  const locked = Boolean(zone && e?.locked.has(zone.id));
  const people = e ? [...e.people.values()] : [];
  const person = selected ? e?.people.get(selected) : undefined;

  askEntry.current = (z) => {
    const en = engineRef.current;
    if (!en) return;
    const name = ZONES.find((k) => k.id === z)!.name,
      inside = [...en.people.values()].find((p) => en.zoneOf(p.id).id === z);
    if (!inside) {
      notify(`${name} está trancada e não está lá ninguém.`);
      return;
    }
    notify(`Bateste à porta: ${name}. À espera de resposta.`);
    const door = ZONES.find((k) => k.id === z)!.door!;
    en.walkTo(DEMO_ME, { x: door.x + 1, y: door.y + door.h + 0.5 }, { sit: false });
    later(2600, () => {
      en.say(inside.id, "Entra!");
      en.admitted.add(z);
      notify(`${first(inside.name)} deixou-te entrar.`);
      en.walkTo(DEMO_ME, { x: door.x + 1, y: door.y - 1.5 }, { sit: false });
    });
  };
  const toggleLock = () => {
    if (!e || !zone) return;
    const id = zone.id,
      now = !e.locked.has(id);
    if (now) e.locked.add(id);
    else {
      e.locked.delete(id);
      if (knock) busy.current.delete(knock.person);
      setKnock(null);
    }
    refresh();
    if (!now) return;
    notify("Sala trancada. Quem quiser entrar tem de bater à porta.");
    later(5000, () => {
      const en = engineRef.current;
      if (!en || !en.locked.has(id) || en.zoneOf(DEMO_ME).id !== id) return;
      const visitor = ["marta", "sofia", "bruno"]
        .map((v) => en.people.get(v)!)
        .find((v) => en.zoneOf(v.id).id !== id && !en.isMoving(v.id));
      const door = ZONES.find((z) => z.id === id)!.door!;
      if (
        !visitor ||
        !en.walkTo(visitor.id, { x: door.x + 1, y: door.y + door.h + 0.5 }, { sit: false })
      )
        return;
      busy.current.add(visitor.id);
      whenStill(visitor.id, () => {
        if (en.locked.has(id) && en.zoneOf(DEMO_ME).id === id)
          setKnock({ zone: id, person: visitor.id });
        else busy.current.delete(visitor.id);
      });
    });
  };
  const answerKnock = (ok: boolean) => {
    if (!e || !knock) return;
    const { person: id, zone: z } = knock,
      door = ZONES.find((k) => k.id === z)!.door!;
    setKnock(null);
    if (!ok) {
      e.say(id, "Volto mais tarde.");
      busy.current.delete(id);
      return;
    }
    e.locked.delete(z);
    e.walkTo(id, { x: door.x + 1, y: door.y - 1.5 }, { sit: false });
    whenStill(id, () => {
      const en = engineRef.current;
      if (!en) return;
      if (en.zoneOf(DEMO_ME).id === z) en.locked.add(z);
      en.face(id, DEMO_ME);
      en.say(id, "Olá! Tens um minuto?");
      refresh();
      later(20000, () => busy.current.delete(id));
    });
  };
  const goTo = (p: Person) => {
    if (!e) return;
    const z = e.zoneOf(p.id);
    setSelected(null);
    if (small()) setPanel(false);
    if (e.locked.has(z.id) && !e.admitted.has(z.id) && z.id !== zone?.id) {
      askEntry.current(z.id);
      return;
    }
    if (!e.walkToPerson(DEMO_ME, p.id)) notify("Não há caminho até lá.");
  };
  const goZone = (id: string) => {
    if (!e) return;
    if (small()) setPanel(false);
    if (e.locked.has(id) && !e.admitted.has(id) && id !== zone?.id) {
      askEntry.current(id);
      return;
    }
    const z = ZONES.find((k) => k.id === id)!;
    e.walkTo(DEMO_ME, { x: z.x + z.w / 2, y: z.y + z.h - (z.w < 5 ? 1.4 : 1.6) }, { sit: z.w < 5 });
  };
  const call = (p: Person) => {
    if (!e) return;
    setSelected(null);
    if (!canBeCalled(p.status, e.zoneOf(p.id).id)) {
      notify(
        `${first(p.name)} está em modo "${STATUS_INFO[p.status].label}" e não recebe chamadas agora.`,
      );
      return;
    }
    notify(`Chamaste ${first(p.name)}.`);
    e.react(p.id, "👋");
    busy.current.add(p.id);
    later(900, () => {
      const en = engineRef.current;
      if (!en) return;
      const free = () => later(12000, () => busy.current.delete(p.id));
      if (en.locked.has(en.zoneOf(DEMO_ME).id) || !en.walkToPerson(p.id, DEMO_ME)) {
        en.say(p.id, "Já vou ter contigo.");
        free();
        return;
      }
      whenStill(p.id, () => {
        en.update(p.id, { mic: true });
        en.face(p.id, DEMO_ME);
        en.say(p.id, `Olá, ${me ? first(me.name) : ""}! Diz.`);
        free();
      });
    });
  };
  /** Os navegadores só deixam tocar som depois de um clique: abre-se aqui, toca-se quando for preciso. */
  const openAudio = () => {
    try {
      audio.current ??= new AudioContext();
      void audio.current.resume();
    } catch {
      /* sem som neste navegador */
    }
  };
  const soundBell = (strikes: number) => {
    openAudio();
    if (audio.current) playBell(audio.current, strikes);
    engineRef.current?.ringBell(strikes);
  };
  const ringMyself = () => {
    const en = engineRef.current;
    if (!en || Date.now() - lastRing.current < 1500) return;
    lastRing.current = Date.now();
    soundBell(2);
    en.me.dir = "up";
    en.hearing().forEach((h, i) => later(500 + i * 200, () => en.react(h.person.id, "👏")));
    notify("Tocaste o sino. Todo o escritório ouviu.");
  };
  const goToBell = () => {
    openAudio();
    if (small()) setPanel(false);
    e?.walkTo(DEMO_ME, BELL.spot, { sit: false });
  };
  /** Ao lado do sino, toca. Longe, vai até lá e toca ao chegar. */
  bellClick.current = () => {
    const en = engineRef.current;
    if (!en) return;
    if (en.atBell) return ringMyself();
    goToBell();
    whenStill(DEMO_ME, () => {
      if (en.atBell) ringMyself();
    });
  };
  const newSale = () => {
    if (!e) return;
    const cents = 497_00,
      who = e.people.get("sofia")!;
    setGoal((g) => ({ ...g, revenueCents: g.revenueCents + cents, sales: g.sales + 1 }));
    e.update("sofia", {
      today: who.today.map((t) => (t.label === "Fechos" ? { ...t, value: t.value + 1 } : t)),
    });
    setSale({ who: who.name, cents });
    later(5200, () => setSale(null));
    e.celebrate();
    soundBell(3);
    // Quem fechou vai ao sino tocar também.
    busy.current.add("sofia");
    later(2600, () => {
      const en = engineRef.current;
      if (!en?.walkTo("sofia", { x: BELL.spot.x + 1.5, y: BELL.spot.y - 0.5 }, { sit: false }))
        return busy.current.delete("sofia");
      whenStill("sofia", () => {
        en.people.get("sofia")!.dir = "up";
        en.say("sofia", "Mais uma fechada!");
        soundBell(2);
        later(9000, () => busy.current.delete("sofia"));
      });
    });
  };
  const setMe = (patch: Partial<Person>) => e?.update(DEMO_ME, patch);

  return (
    <div className={`mm-office${panel ? " has-panel" : ""}`}>
      <canvas
        ref={canvas}
        className="of-map"
        tabIndex={0}
        aria-label="Mapa do escritório. Usa as setas para andar, ou o painel Pessoas e Salas para ir ter com alguém."
      />
      {me && zone && (
        <>
          <header className={`of-brand of-card${panel ? " is-open" : ""}`}>
            <Mark />
            <div>
              <strong>Escritório MM Club</strong>
              <span>
                {people.length} online · {zone.name}
              </span>
            </div>
            <button
              type="button"
              className="of-icon"
              aria-label={panel ? "Esconder painel" : "Mostrar painel"}
              aria-expanded={panel}
              onClick={() => setPanel((p) => !p)}
            >
              {panel && small() ? <X /> : <PanelLeft />}
            </button>
          </header>
          {panel && (
            <aside className="of-panel of-card" aria-label="Painel do escritório">
              <div className="of-tabs" role="tablist">
                {(
                  [
                    ["pessoas", "Pessoas", <Users key="u" />],
                    ["salas", "Salas", <DoorOpen key="d" />],
                    ["chat", "Chat", <MessageCircle key="m" />],
                  ] as [Tab, string, ReactNode][]
                ).map(([k, l, i]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={tab === k}
                    onClick={() => setTab(k)}
                  >
                    {i}
                    {l}
                  </button>
                ))}
              </div>
              {tab === "pessoas" && (
                <PeopleList
                  e={e!}
                  people={people}
                  onPick={(id) => {
                    setSelected(id);
                    if (small()) setPanel(false);
                  }}
                  onGo={goTo}
                />
              )}
              {tab === "salas" && (
                <RoomList e={e!} current={zone.id} onGo={goZone} onBell={goToBell} />
              )}
              {tab === "chat" && (
                <Chat
                  key={zone.id}
                  zone={zone}
                  people={people}
                  messages={chat}
                  onSend={(channel, text) => {
                    setChat((c) => [
                      ...c,
                      {
                        id: crypto.randomUUID?.() ?? String(Math.random()),
                        channel,
                        from: DEMO_ME,
                        text,
                        at: time(),
                      },
                    ]);
                    e!.say(DEMO_ME, text.length > 38 ? `${text.slice(0, 36)}…` : text);
                    const mates = people.filter(
                        (p) =>
                          p.id !== DEMO_ME &&
                          p.status === "disponivel" &&
                          (channel === "geral" || e!.zoneOf(p.id).id === channel),
                      ),
                      p = mates[text.length % Math.max(1, mates.length)];
                    if (p)
                      later(2200, () =>
                        setChat((c) => [
                          ...c,
                          {
                            id: String(Math.random()),
                            channel,
                            from: p.id,
                            text: DEMO_REPLIES[text.length % DEMO_REPLIES.length],
                            at: time(),
                          },
                        ]),
                      );
                  }}
                />
              )}
            </aside>
          )}

          <div className={`of-top${panel ? " with-panel" : ""}`}>
            <GoalBar view={view} />
            <div className="of-room">
              <Volume2 aria-hidden="true" />
              <div>
                <strong>{zone.name}</strong>
                <span>
                  {zone.voice === "silencio"
                    ? "Aqui ninguém te ouve nem te chama"
                    : hearing.length
                      ? `Ouves ${hearing
                          .slice(0, 3)
                          .map(
                            (h) =>
                              `${first(h.person.name)}${h.volume < 1 ? ` ${Math.round(h.volume * 100)}%` : ""}`,
                          )
                          .join(", ")}${hearing.length > 3 ? ` e mais ${hearing.length - 3}` : ""}`
                      : "Só tu por aqui"}
                </span>
              </div>
              {lockable && (
                <button type="button" onClick={toggleLock}>
                  {locked ? <LockOpen /> : <Lock />}
                  {locked ? "Destrancar" : "Trancar"}
                </button>
              )}
              <button type="button" aria-pressed={grid} onClick={() => setGrid((g) => !g)}>
                <LayoutGrid />
                Vídeo
              </button>
            </div>
            {e!.atBell && (
              <button type="button" className="of-ring" onClick={ringMyself}>
                <BellIcon />
                Tocar o sino
                <kbd>E</kbd>
              </button>
            )}
          </div>

          <DemoStrip full={full} setFull={setFull} onSale={newSale} />

          {grid && (
            <VideoGrid
              me={me}
              zone={zone.name}
              hearing={hearing}
              sharing={sharing}
              speaking={(id) => e!.isSpeaking(id)}
              onClose={() => setGrid(false)}
            />
          )}
          {person && (
            <PersonCard
              e={e!}
              p={person}
              onClose={() => setSelected(null)}
              onGo={goTo}
              onCall={call}
            />
          )}
          {editor && (
            <LookEditor
              look={me.look}
              onSave={(look) => {
                setMe({ look });
                setEditor(false);
              }}
              onClose={() => setEditor(false)}
            />
          )}

          {knock && (
            <div className="of-knock of-card" role="alertdialog" aria-label="Alguém bate à porta">
              <Portrait look={e!.people.get(knock.person)!.look} />
              <div>
                <strong>{first(e!.people.get(knock.person)!.name)} está a bater à porta</strong>
                <span>{ZONES.find((z) => z.id === knock.zone)!.name}</span>
              </div>
              <button type="button" className="of-main" onClick={() => answerKnock(true)}>
                Deixar entrar
              </button>
              <button type="button" onClick={() => answerKnock(false)}>
                Agora não
              </button>
            </div>
          )}
          {sale && (
            <div className="of-sale" role="status">
              <BellIcon />
              <div>
                <strong>Nova venda: {euro(sale.cents)}</strong>
                <span>{sale.who} acabou de fechar</span>
              </div>
            </div>
          )}
          {toast && !sale && (
            <div className="of-toast" role="status">
              {toast}
            </div>
          )}
          {help && (
            <div className="of-help of-card">
              <p>
                <strong>
                  {small() ? "Toca no chão para andar." : "Anda com as setas ou clica no chão."}
                </strong>{" "}
                Aproxima-te de alguém para o ouvires. {small() ? "Toca" : "Clica"} numa pessoa para
                veres os dados dela.
              </p>
              <button type="button" className="of-main" onClick={() => setHelp(false)}>
                Entendi
              </button>
            </div>
          )}

          <div className="of-dock of-card" role="toolbar" aria-label="Controlos">
            <button
              type="button"
              className="of-me"
              onClick={() => setMenu((m) => (m === "estado" ? null : "estado"))}
              aria-expanded={menu === "estado"}
            >
              <span className={`of-cam${me.cam ? " on" : ""}`}>
                <Portrait look={me.look} />
              </span>
              <span className="of-me-text">
                <strong>{me.name}</strong>
                <span>
                  <i style={{ background: STATUS_INFO[me.status].color }} />
                  {STATUS_INFO[me.status].label}
                </span>
              </span>
              <ChevronDown aria-hidden="true" />
            </button>
            <Tool
              label={me.mic ? "Desligar microfone" : "Ligar microfone"}
              on={me.mic}
              off={!me.mic}
              onClick={() => {
                setMe({ mic: !me.mic });
                warnSimulated();
              }}
            >
              {me.mic ? <Mic /> : <MicOff />}
            </Tool>
            <Tool
              label={me.cam ? "Desligar câmara" : "Ligar câmara"}
              on={me.cam}
              off={!me.cam}
              onClick={() => {
                setMe({ cam: !me.cam });
                warnSimulated();
              }}
            >
              {me.cam ? <Video /> : <VideoOff />}
            </Tool>
            <Tool
              label={sharing ? "Parar partilha" : "Partilhar ecrã"}
              on={sharing}
              wide
              onClick={() => {
                setSharing((s) => !s);
                if (!sharing) setGrid(true);
              }}
            >
              <MonitorUp />
            </Tool>
            <Tool
              label={me.hand ? "Baixar a mão" : "Levantar a mão"}
              on={me.hand}
              wide
              onClick={() => setMe({ hand: !me.hand })}
            >
              <Hand />
            </Tool>
            <span className="of-sep" />
            <span className="of-reactions">
              {REACTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-label={`Reagir ${r}`}
                  onClick={() => e!.react(DEMO_ME, r)}
                >
                  {r}
                </button>
              ))}
            </span>
            <span className="of-smile">
              <Tool
                label="Reações"
                onClick={() => setMenu((m) => (m === "reacoes" ? null : "reacoes"))}
              >
                <Smile />
              </Tool>
            </span>
            <span className="of-sep" />
            <Tool label="Mudar o meu boneco" onClick={() => setEditor(true)}>
              <Shirt />
            </Tool>
            <Tool label="Afastar" wide onClick={() => e!.zoomBy(-1)}>
              <Minus />
            </Tool>
            <Tool label="Aproximar" wide onClick={() => e!.zoomBy(1)}>
              <Plus />
            </Tool>
            <Tool label="Voltar a mim" wide onClick={() => e!.centre()}>
              <LocateFixed />
            </Tool>
          </div>
          {menu === "estado" && (
            <StatusMenu me={me} onSet={(p) => setMe(p)} onClose={() => setMenu(null)} />
          )}
          {menu === "reacoes" && (
            <div className="of-menu of-card of-menu-react">
              {REACTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-label={`Reagir ${r}`}
                  onClick={() => {
                    e!.react(DEMO_ME, r);
                    setMenu(null);
                  }}
                >
                  {r}
                </button>
              ))}
              <button
                type="button"
                aria-label="Levantar a mão"
                onClick={() => {
                  setMe({ hand: !me.hand });
                  setMenu(null);
                }}
              >
                ✋
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Mark() {
  return (
    <svg className="of-mark" viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="10" fill="#072135" />
      <path
        d="M8 28V13l5.5 8 5.5-8v15M21 28V13l5.5 8 5.5-8v15"
        fill="none"
        stroke="#e2bf87"
        strokeWidth="2.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
function Tool({
  label,
  on,
  off,
  wide,
  onClick,
  children,
}: {
  label: string;
  on?: boolean;
  off?: boolean;
  wide?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`of-tool${on ? " on" : ""}${off ? " off" : ""}${wide ? " wide" : ""}`}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function PeopleList({
  e,
  people,
  onPick,
  onGo,
}: {
  e: OfficeEngine;
  people: Person[];
  onPick: (id: string) => void;
  onGo: (p: Person) => void;
}) {
  const groups = new Map<string, Person[]>();
  for (const p of people) {
    const z = e.zoneOf(p.id).name;
    groups.set(z, [...(groups.get(z) ?? []), p]);
  }
  return (
    <div className="of-scroll">
      {[...groups]
        .sort((a, b) => b[1].length - a[1].length)
        .map(([z, list]) => (
          <section key={z}>
            <h3>
              {z}
              <span>{list.length}</span>
            </h3>
            {list.map((p) => (
              <div key={p.id} className="of-row">
                <button type="button" onClick={() => (p.id === e.meId ? e.centre() : onPick(p.id))}>
                  <Face p={p} />
                  <span>
                    <strong>
                      {p.name}
                      {p.id === e.meId ? " (tu)" : ""}
                    </strong>
                    <span>
                      {p.message ||
                        (p.status === "disponivel" ? p.title : STATUS_INFO[p.status].label)}
                    </span>
                  </span>
                  {e.isSpeaking(p.id) && p.mic ? (
                    <Mic className="talk" aria-label="A falar" />
                  ) : !p.mic ? (
                    <MicOff className="mute" aria-label="Microfone desligado" />
                  ) : null}
                </button>
                {p.id !== e.meId && (
                  <button type="button" className="of-go" onClick={() => onGo(p)}>
                    Ir lá
                  </button>
                )}
              </div>
            ))}
          </section>
        ))}
      <section>
        <h3>
          Offline<span>{OFFLINE.length}</span>
        </h3>
        {OFFLINE.map((p) => (
          <div key={p.id} className="of-row is-off">
            <div>
              <span className="of-face">
                <Portrait look={p.look} />
              </span>
              <span>
                <strong>{p.name}</strong>
                <span>
                  {p.title} · {p.seen}
                </span>
              </span>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
function Face({ p }: { p: Person }) {
  return (
    <span className="of-face">
      <Portrait look={p.look} />
      <i style={{ background: STATUS_INFO[p.status].color }} />
    </span>
  );
}

function RoomList({
  e,
  current,
  onGo,
  onBell,
}: {
  e: OfficeEngine;
  current: string;
  onGo: (id: string) => void;
  onBell: () => void;
}) {
  const VOICE = {
    sala: "Ouve-se quem está dentro",
    aberta: "Ouve-se quem está perto",
    silencio: "Silêncio, sem chamadas",
  } as const;
  return (
    <div className="of-scroll">
      <button type="button" className="of-zone" onClick={onBell}>
        <BellIcon />
        <span>
          <strong>Sino das vendas</strong>
          <span>{e.atBell ? "Estás aqui, podes tocar" : "Na entrada. Vai lá e toca"}</span>
        </span>
      </button>
      {ZONES.map((z) => {
        const inside = [...e.people.values()].filter((p) => e.zoneOf(p.id).id === z.id);
        return (
          <button
            key={z.id}
            type="button"
            className={`of-zone${z.id === current ? " is-here" : ""}`}
            onClick={() => onGo(z.id)}
          >
            <i style={{ background: z.colors[0] }} />
            <span>
              <strong>
                {z.name}
                {e.locked.has(z.id) && <Lock aria-label="Trancada" />}
              </strong>
              <span>
                {z.id === current
                  ? "Estás aqui"
                  : z.capacity === 1
                    ? inside.length
                      ? "Ocupada"
                      : "Livre, para uma pessoa"
                    : VOICE[z.voice]}
              </span>
            </span>
            <span className="of-faces">
              {inside.slice(0, 3).map((p) => (
                <Portrait key={p.id} look={p.look} />
              ))}
              {inside.length > 3 && <b>+{inside.length - 3}</b>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Chat({
  zone,
  people,
  messages,
  onSend,
}: {
  zone: { id: string; name: string };
  people: Person[];
  messages: ChatMessage[];
  onSend: (channel: string, text: string) => void;
}) {
  const hasRoom = ZONES.some((z) => z.id === zone.id);
  const [channel, setChannel] = useState("geral"),
    [text, setText] = useState(""),
    end = useRef<HTMLDivElement>(null);
  const list = messages.filter((m) => m.channel === channel);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [list.length, channel]);
  const send = (ev: FormEvent) => {
    ev.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(channel, t);
    setText("");
  };
  return (
    <div className="of-chat">
      <div className="of-channels">
        <button
          type="button"
          aria-pressed={channel === "geral"}
          onClick={() => setChannel("geral")}
        >
          Geral
        </button>
        {hasRoom && (
          <button
            type="button"
            aria-pressed={channel === zone.id}
            onClick={() => setChannel(zone.id)}
          >
            {zone.name}
          </button>
        )}
      </div>
      <div className="of-scroll">
        {list.length === 0 && (
          <p className="of-empty">Ainda não há mensagens nesta sala. Escreve a primeira.</p>
        )}
        {list.map((m) => {
          const p = people.find((k) => k.id === m.from);
          return (
            <div key={m.id} className={`of-msg${m.from === DEMO_ME ? " mine" : ""}`}>
              {p && m.from !== DEMO_ME && <Portrait look={p.look} />}
              <div>
                <span>
                  {m.from === DEMO_ME ? "Tu" : first(p?.name ?? "")} · {m.at}
                </span>
                <p>{m.text}</p>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form onSubmit={send}>
        <input
          id="of-chat-text"
          value={text}
          onChange={(ev) => setText(ev.target.value)}
          maxLength={400}
          placeholder={channel === "geral" ? "Mensagem para todos" : `Mensagem para ${zone.name}`}
          aria-label="Mensagem"
          autoComplete="off"
        />
        <button type="submit" className="of-main" aria-label="Enviar">
          <Send />
        </button>
      </form>
    </div>
  );
}

function GoalBar({ view }: { view: GoalView }) {
  const [open, setOpen] = useState(() => !small()),
    m = view.money;
  return (
    <section className="of-goal" aria-label="Meta do mês">
      <div className="of-goal-main">
        <span>
          Meta<span> de dezembro</span>
        </span>
        {m ? (
          <strong>
            {euro(m.revenueCents)} <em>/ {euro(m.goalCents)}</em>
          </strong>
        ) : (
          <strong>
            {view.percent}% <em>da {view.tier}.ª meta</em>
          </strong>
        )}
        <span className="of-bar">
          <i style={{ width: `${view.percent}%` }} />
        </span>
        <span className="of-miss">
          Faltam <b>{m ? euro(m.missingCents) : `${view.missingPercent}%`}</b>
        </span>
        <button
          type="button"
          aria-label={open ? "Mostrar menos" : "Mostrar mais"}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <ChevronUp /> : <ChevronDown />}
        </button>
      </div>
      {open && (
        <div className="of-goal-more">
          {view.steps.map((s, i) => (
            <span key={i} className={`of-step${s.reached ? " done" : ""}${s.active ? " now" : ""}`}>
              {s.reached ? "✓ " : ""}
              {i + 1}.ª{s.cents ? ` ${euro(s.cents)}` : " meta"}
            </span>
          ))}
          {m && (
            <span>
              <b>{euro(m.perDayCents)}</b> por dia até ao fim
            </span>
          )}
          {m && (
            <span>
              <b>{m.sales}</b> vendas no mês
            </span>
          )}
        </div>
      )}
    </section>
  );
}

function DemoStrip({
  full,
  setFull,
  onSale,
}: {
  full: boolean;
  setFull: (v: boolean) => void;
  onSale: () => void;
}) {
  return (
    <div className="of-demo of-card">
      <p>Demonstração com pessoas e números de exemplo</p>
      <div className="of-seg" role="group" aria-label="Ver como">
        <button type="button" aria-pressed={full} onClick={() => setFull(true)}>
          Sócio
        </button>
        <button type="button" aria-pressed={!full} onClick={() => setFull(false)}>
          Equipa
        </button>
      </div>
      <button type="button" className="of-main" onClick={onSale}>
        <BellIcon />
        Simular venda
      </button>
    </div>
  );
}

function PersonCard({
  e,
  p,
  onClose,
  onGo,
  onCall,
}: {
  e: OfficeEngine;
  p: Person;
  onClose: () => void;
  onGo: (p: Person) => void;
  onCall: (p: Person) => void;
}) {
  return (
    <aside className="of-person of-card" aria-label={`Dados de ${p.name}`}>
      <button type="button" className="of-icon of-close" aria-label="Fechar" onClick={onClose}>
        <X />
      </button>
      <div className="of-person-top">
        <Portrait look={p.look} full />
      </div>
      <h2>{p.name}</h2>
      <p>{[...new Set([p.title, e.zoneOf(p.id).name])].join(" · ")}</p>
      <p className="of-status">
        <i style={{ background: STATUS_INFO[p.status].color }} />
        {STATUS_INFO[p.status].label}
        {p.message && `: ${p.message}`}
      </p>
      <dl>
        {p.today.map((t) => (
          <div key={t.label}>
            <dd>{t.value}</dd>
            <dt>{t.label} hoje</dt>
          </div>
        ))}
      </dl>
      <div className="of-actions">
        <button type="button" className="of-main" onClick={() => onGo(p)}>
          Ir até lá
        </button>
        <button type="button" onClick={() => onCall(p)}>
          Chamar
        </button>
      </div>
    </aside>
  );
}

function StatusMenu({
  me,
  onSet,
  onClose,
}: {
  me: Person;
  onSet: (p: Partial<Person>) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(me.message);
  const pick = (s: Status) => {
    onSet({
      status: s,
      message: text.trim(),
      ...(s === "call" || s === "ausente" ? { mic: false } : {}),
    });
    onClose();
  };
  return (
    <div className="of-menu of-card">
      <h3>O meu estado</h3>
      {STATUSES.map((s) => (
        <button key={s} type="button" aria-pressed={me.status === s} onClick={() => pick(s)}>
          <i style={{ background: STATUS_INFO[s].color }} />
          {STATUS_INFO[s].label}
        </button>
      ))}
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          onSet({ message: text.trim() });
          onClose();
        }}
      >
        <label htmlFor="of-status-text">Mensagem curta</label>
        <div>
          <input
            id="of-status-text"
            value={text}
            maxLength={STATUS_MESSAGE_MAX}
            onChange={(ev) => setText(ev.target.value)}
            placeholder="Ex.: volto às 14:30"
          />
          <button type="submit" className="of-main">
            Guardar
          </button>
        </div>
      </form>
    </div>
  );
}

function VideoGrid({
  me,
  zone,
  hearing,
  sharing,
  speaking,
  onClose,
}: {
  me: Person;
  zone: string;
  hearing: { person: Person; volume: number }[];
  sharing: boolean;
  speaking: (id: string) => boolean;
  onClose: () => void;
}) {
  const tiles = [me, ...hearing.map((h) => h.person)];
  return (
    <section className="of-video" aria-label={`Vídeo: ${zone}`}>
      <header>
        <strong>{zone}</strong>
        <span>{tiles.length === 1 ? "Só tu" : `${tiles.length} pessoas`}</span>
        <button type="button" className="of-icon" aria-label="Fechar vídeo" onClick={onClose}>
          <X />
        </button>
      </header>
      <div className="of-tiles">
        {sharing && (
          <div className="of-tile of-screen">
            <MonitorUp />
            <p>O teu ecrã aparece aqui para quem está contigo</p>
          </div>
        )}
        {tiles.map((p) => (
          <div
            key={p.id}
            className={`of-tile${p.cam ? " cam" : ""}${speaking(p.id) && p.mic ? " talk" : ""}`}
            style={
              p.cam
                ? { background: `linear-gradient(160deg, ${p.look.shirt}55, #cfd9e2)` }
                : undefined
            }
          >
            <Portrait look={p.look} />
            <span>
              {p.mic ? <Mic /> : <MicOff />}
              {p.id === me.id ? "Tu" : first(p.name)}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function LookEditor({
  look,
  onSave,
  onClose,
}: {
  look: Look;
  onSave: (l: Look) => void;
  onClose: () => void;
}) {
  const [l, setL] = useState(look),
    set = (p: Partial<Look>) => setL((v) => ({ ...v, ...p }));
  const pickOne = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
  const colors = (label: string, key: "skin" | "hairColor" | "shirt", list: readonly string[]) => (
    <fieldset>
      <legend>{label}</legend>
      <div className="of-swatches">
        {list.map((c, i) => (
          <button
            key={c}
            type="button"
            aria-label={`${label} ${i + 1}`}
            aria-pressed={l[key] === c}
            style={{ background: c }}
            onClick={() => set({ [key]: c })}
          />
        ))}
      </div>
    </fieldset>
  );
  const chips = <K extends "hair" | "outfit" | "extra">(
    label: string,
    key: K,
    list: readonly (readonly [Look[K], string])[],
  ) => (
    <fieldset>
      <legend>{label}</legend>
      <div className="of-chips">
        {list.map(([v, t]) => (
          <button
            key={v}
            type="button"
            aria-pressed={l[key] === v}
            onClick={() => set({ [key]: v } as Partial<Look>)}
          >
            {t}
          </button>
        ))}
      </div>
    </fieldset>
  );
  useEffect(() => {
    const f = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onClose]);
  return (
    <div className="of-overlay" onClick={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className="of-editor of-card" role="dialog" aria-modal="true" aria-label="O meu boneco">
        <div className="of-preview">
          <Portrait look={l} full />
          <button
            type="button"
            onClick={() =>
              setL({
                skin: pickOne(SKINS),
                hair: pickOne(HAIR_STYLES)[0],
                hairColor: pickOne(HAIR_COLORS),
                outfit: pickOne(OUTFITS)[0],
                shirt: pickOne(SHIRTS),
                extra: pickOne(EXTRAS)[0],
              })
            }
          >
            Surpreende-me
          </button>
        </div>
        <div className="of-options">
          <h2>O meu boneco</h2>
          {colors("Pele", "skin", SKINS)}
          {chips("Cabelo", "hair", HAIR_STYLES)}
          {colors("Cor do cabelo", "hairColor", HAIR_COLORS)}
          {chips("Roupa", "outfit", OUTFITS)}
          {colors("Cor da roupa", "shirt", SHIRTS)}
          {chips("Acessório", "extra", EXTRAS)}
        </div>
        <footer>
          <button type="button" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="of-main" onClick={() => onSave(l)}>
            Guardar
          </button>
        </footer>
      </div>
    </div>
  );
}
