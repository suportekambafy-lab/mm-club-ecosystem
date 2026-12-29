import { type ReactNode, useEffect, useState } from "react";
import {
  ChevronDown,
  DoorOpen,
  Hand,
  LocateFixed,
  Lock,
  LockOpen,
  MessageCircle,
  Mic,
  MicOff,
  Minus,
  MonitorUp,
  PanelLeft,
  Plus,
  Shirt,
  Smile,
  Trophy,
  Users,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import type { Look } from "@/lib/commercial/office/look";
import { ZONES } from "@/lib/commercial/office/map";
import { canTalk, type GoalView, STATUS_INFO } from "@/lib/commercial/office/rules";
import type { Score } from "@/lib/commercial/office/roster";
import type { Person } from "./engine";
import {
  Chat,
  type ChatMessage,
  euro,
  first,
  GoalBar,
  isNarrow,
  LookEditor,
  Mark,
  type MediaOf,
  type NextCall,
  type OfflinePerson,
  PeopleList,
  PersonCard,
  RoomList,
  StatusMenu,
  Today,
  Tool,
  CallPanel,
} from "./panels";
import { BellIcon, PersonPhoto, Photos } from "./portrait";
import type { Stage } from "./use-stage";
import "./office.css";

/** Os telemóveis não deixam partilhar o ecrã. */
const CAN_SHARE =
  typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getDisplayMedia);
const REACTIONS = ["👋", "👍", "😂", "❤️", "🎉", "☕"];
type Tab = "pessoas" | "salas" | "hoje" | "chat";

/** Uma pergunta a quem está a usar: alguém bateu à porta, alguém chamou. */
export type Ask = {
  title: string;
  sub: string;
  from?: { id: string; name: string; look: Look };
  yes: string;
  no?: string;
  answer: (yes: boolean) => void;
};
/** O que a demonstração e o escritório a sério dão ao ecrã. */
export type OfficeModel = {
  /** Substitui "N online" quando há algo a dizer sobre a ligação. */
  note?: string;
  offline: OfflinePerson[];
  who: (id: string) => { name: string; look: Look } | undefined;
  photo?: (id: string) => string | null | undefined;
  chat: ChatMessage[];
  onSend: (channel: string, text: string) => void;
  goal: GoalView | null;
  goalNote?: string;
  month: string;
  corner?: ReactNode;
  /** Imagem da câmara ou do ecrã de quem está comigo. */
  media?: MediaOf;
  /** Se a voz com esta pessoa já está mesmo ligada. */
  linked?: (id: string) => boolean;
  /** Volta ao resto do Comercial. */
  exit?: ReactNode;
  scores: { calls: Score[]; closes: Score[] };
  calls: NextCall[] | null;
  ask: Ask | null;
  sale: { cents?: number; text: string } | null;
  toggleLock: () => void;
  call: (p: Person) => void;
  react: (emoji: string) => void;
  set: (patch: Partial<Person>) => void;
  saveLook: (look: Look) => void;
  /** Abre logo o editor do boneco, para quem entra pela primeira vez. */
  firstTime?: boolean;
};

/** Ecrã do Escritório MM Club: o mapa e os painéis por cima. */
export function OfficeView({ stage, model: m }: { stage: Stage; model: OfficeModel }) {
  const { panel, setPanel, selected, setSelected } = stage;
  const [tab, setTab] = useState<Tab>("pessoas");
  const [menu, setMenu] = useState<"estado" | "reacoes" | null>(null);
  const [hideCall, setHideCall] = useState(false);
  const [editor, setEditor] = useState(Boolean(m.firstTime));
  const [help, setHelp] = useState(true);
  const e = stage.engineRef.current;
  const me = e?.me,
    zone = me && e.zoneOf(stage.meId),
    near = me ? e.nearby() : [];
  const lockable = zone && ZONES.find((z) => z.id === zone.id)?.door;
  const locked = Boolean(zone && e?.locked.has(zone.id));
  const people = e ? [...e.people.values()] : [];
  // A chamada abre sozinha: ao entrar numa sala, ou quando há alguém ao pé de mim.
  const together = me ? [me, ...[...near].sort((a, b) => a.name.localeCompare(b.name, "pt"))] : [],
    room = zone ? ZONES.find((z) => z.id === zone.id) : undefined,
    inCall =
      near.length > 0 ||
      Boolean(me?.cam || me?.screen) ||
      Boolean(
        room?.voice === "sala" && room.capacity !== 1 && me && canTalk(me.status) && !isNarrow(),
      ),
    showCall = inCall && !hideCall;
  const place = inCall ? zone?.id : undefined;
  useEffect(() => setHideCall(false), [place]);
  const person = selected ? e?.people.get(selected) : undefined;

  return (
    <Photos.Provider value={m.photo ?? null}>
      <div className={`mm-office${panel ? " has-panel" : ""}${showCall ? " has-call" : ""}`}>
        <canvas
          ref={stage.canvas}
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
                <span>{m.note ?? `${people.length} online · ${zone.name}`}</span>
              </div>
              {m.exit}
              <button
                type="button"
                className="of-icon"
                aria-label={panel ? "Esconder painel" : "Mostrar painel"}
                aria-expanded={panel}
                onClick={() => setPanel((p) => !p)}
              >
                {panel && isNarrow() ? <X /> : <PanelLeft />}
              </button>
            </header>
            {panel && (
              <aside className="of-panel of-card" aria-label="Painel do escritório">
                <div className="of-tabs" role="tablist">
                  {(
                    [
                      ["pessoas", "Pessoas", <Users key="u" />],
                      ["salas", "Salas", <DoorOpen key="d" />],
                      ["hoje", "Hoje", <Trophy key="t" />],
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
                    offline={m.offline}
                    onPick={(id) => {
                      setSelected(id);
                      if (isNarrow()) setPanel(false);
                    }}
                    onGo={stage.goTo}
                  />
                )}
                {tab === "salas" && (
                  <RoomList e={e!} current={zone.id} onGo={stage.goZone} onBell={stage.goToBell} />
                )}
                {tab === "hoje" && (
                  <Today scores={m.scores} calls={m.calls} who={m.who} meId={stage.meId} />
                )}
                {tab === "chat" && (
                  <Chat
                    key={zone.id}
                    zone={zone}
                    meId={stage.meId}
                    who={m.who}
                    messages={m.chat}
                    onSend={m.onSend}
                  />
                )}
              </aside>
            )}

            <div className={`of-top${panel ? " with-panel" : ""}`}>
              {m.goal ? (
                <GoalBar view={m.goal} month={m.month} />
              ) : m.goalNote ? (
                <p className="of-goal of-goal-note">{m.goalNote}</p>
              ) : null}
              <div className="of-room">
                <Users aria-hidden="true" />
                <div>
                  <strong>{zone.name}</strong>
                  <span>
                    {zone.voice === "silencio"
                      ? "Aqui ninguém te chama nem toca o sino"
                      : me.status === "call"
                        ? "Em call: ninguém te ouve"
                        : near.length
                          ? `Contigo: ${near
                              .slice(0, 3)
                              .map((p) => first(p.name))
                              .join(", ")}${near.length > 3 ? ` e mais ${near.length - 3}` : ""}`
                          : "Só tu por aqui"}
                  </span>
                </div>
                {lockable && (
                  <button type="button" onClick={m.toggleLock}>
                    {locked ? <LockOpen /> : <Lock />}
                    {locked ? "Destrancar" : "Trancar"}
                  </button>
                )}
                {inCall && hideCall && (
                  <button type="button" onClick={() => setHideCall(false)}>
                    <Video />
                    Ver chamada
                  </button>
                )}
              </div>
              {e!.atBell && (
                <button type="button" className="of-ring" onClick={stage.ringMyself}>
                  <BellIcon />
                  Tocar o sino
                  <kbd>E</kbd>
                </button>
              )}
            </div>

            {m.corner}

            {showCall && (
              <CallPanel
                people={together}
                meId={me.id}
                title={zone.name}
                media={m.media}
                linked={m.linked}
                speaking={(id) => e!.isSpeaking(id)}
                onMic={me.mic || !canTalk(me.status) ? undefined : () => m.set({ mic: true })}
                onClose={() => setHideCall(true)}
              />
            )}
            {person && (
              <PersonCard
                e={e!}
                p={person}
                onClose={() => setSelected(null)}
                onGo={stage.goTo}
                onCall={(p) => {
                  setSelected(null);
                  m.call(p);
                }}
              />
            )}
            {editor && (
              <LookEditor
                look={me.look}
                onSave={(look) => {
                  m.saveLook(look);
                  setEditor(false);
                }}
                onClose={() => setEditor(false)}
              />
            )}

            {m.ask && (
              <div className="of-knock of-card" role="alertdialog" aria-label={m.ask.title}>
                {m.ask.from ? <PersonPhoto p={m.ask.from} /> : <Mark />}
                <div>
                  <strong>{m.ask.title}</strong>
                  <span>{m.ask.sub}</span>
                </div>
                <button type="button" className="of-main" onClick={() => m.ask!.answer(true)}>
                  {m.ask.yes}
                </button>
                {m.ask.no && (
                  <button type="button" onClick={() => m.ask!.answer(false)}>
                    {m.ask.no}
                  </button>
                )}
              </div>
            )}
            {m.sale && (
              <div className="of-sale" role="status">
                <BellIcon />
                <div>
                  <strong>Nova venda{m.sale.cents ? `: ${euro(m.sale.cents)}` : ""}</strong>
                  <span>{m.sale.text}</span>
                </div>
              </div>
            )}
            {stage.toast && !m.sale && (
              <div className="of-toast" role="status">
                {stage.toast}
              </div>
            )}
            {help && (
              <div className="of-help of-card">
                <p>
                  <strong>
                    {isNarrow()
                      ? "Toca no chão para andar."
                      : "Anda com as setas ou clica no chão."}
                  </strong>{" "}
                  Liga o microfone e aproxima-te de alguém, ou entrem na mesma sala, para falarem.{" "}
                  {isNarrow() ? "Toca" : "Clica"} numa pessoa para veres os dados dela.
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
                <span className="of-cam on">
                  <PersonPhoto p={me} />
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
                onClick={() => m.set({ mic: !me.mic })}
              >
                {me.mic ? <Mic /> : <MicOff />}
              </Tool>
              <Tool
                label={me.cam ? "Desligar câmara" : "Ligar câmara"}
                on={me.cam}
                off={!me.cam}
                onClick={() => m.set({ cam: !me.cam })}
              >
                {me.cam ? <Video /> : <VideoOff />}
              </Tool>
              {CAN_SHARE && (
                <Tool
                  label={me.screen ? "Parar partilha" : "Partilhar ecrã"}
                  on={me.screen}
                  wide
                  onClick={() => m.set({ screen: !me.screen })}
                >
                  <MonitorUp />
                </Tool>
              )}
              <Tool
                wide
                label={me.hand ? "Baixar a mão" : "Levantar a mão"}
                on={me.hand}
                onClick={() => m.set({ hand: !me.hand })}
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
                    onClick={() => m.react(r)}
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
              <StatusMenu me={me} onSet={m.set} onClose={() => setMenu(null)} />
            )}
            {menu === "reacoes" && (
              <div className="of-menu of-card of-menu-react">
                {REACTIONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-label={`Reagir ${r}`}
                    onClick={() => {
                      m.react(r);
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
                    m.set({ hand: !me.hand });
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
    </Photos.Provider>
  );
}
