import { type ReactNode, useState } from "react";
import {
  ChevronDown,
  DoorOpen,
  Hand,
  LocateFixed,
  Lock,
  LockOpen,
  MessageCircle,
  Minus,
  PanelLeft,
  Pencil,
  Plus,
  Shirt,
  Smile,
  Users,
  Video,
  X,
} from "lucide-react";
import type { Look } from "@/lib/commercial/office/look";
import { ZONES } from "@/lib/commercial/office/map";
import { type GoalView, STATUS_INFO } from "@/lib/commercial/office/rules";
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
  MeetSetup,
  type OfflinePerson,
  PeopleList,
  PersonCard,
  RoomList,
  StatusMenu,
  Tool,
} from "./panels";
import { BellIcon, PersonPhoto, Photos } from "./portrait";
import type { Stage } from "./use-stage";
import "./office.css";

const REACTIONS = ["👋", "👍", "😂", "❤️", "🎉", "☕"];
type Tab = "pessoas" | "salas" | "chat";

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
  /** Google Meet de cada sala. */
  meets: Record<string, string>;
  saveMeet: (zone: string, url: string) => Promise<boolean>;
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
  const [meetSetup, setMeetSetup] = useState<string | null>(null);
  const [editor, setEditor] = useState(Boolean(m.firstTime));
  const [help, setHelp] = useState(true);
  const e = stage.engineRef.current;
  const me = e?.me,
    zone = me && e.zoneOf(stage.meId),
    near = me ? e.nearby() : [];
  const lockable = zone && ZONES.find((z) => z.id === zone.id)?.door;
  const locked = Boolean(zone && e?.locked.has(zone.id));
  const people = e ? [...e.people.values()] : [];
  // Cada sala tem o seu Google Meet; no corredor, no jardim e na sala de foco não há.
  const hasMeet = Boolean(zone && zone.voice !== "silencio" && ZONES.some((z) => z.id === zone.id)),
    meetUrl = zone && m.meets[zone.id],
    inMeet = zone ? people.filter((p) => p.meet && e!.zoneOf(p.id).id === zone.id).length : 0,
    meetRoom = ZONES.find((z) => z.id === meetSetup);
  const openMeet = () => {
    if (!zone) return;
    if (!meetUrl) return setMeetSetup(zone.id);
    window.open(meetUrl, "_blank", "noopener");
    m.set({ meet: true });
  };
  const person = selected ? e?.people.get(selected) : undefined;

  return (
    <Photos.Provider value={m.photo ?? null}>
      <div className={`mm-office${panel ? " has-panel" : ""}`}>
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
                {hasMeet && (
                  <button
                    type="button"
                    className="of-join"
                    title={meetUrl ? "Abre o Google Meet desta sala num separador novo" : undefined}
                    onClick={openMeet}
                  >
                    <Video />
                    {me.meet ? "Abrir Meet" : "Meet"}
                    {inMeet > 0 && <b aria-label={`${inMeet} no Meet`}>{inMeet}</b>}
                  </button>
                )}
                {hasMeet && me.meet ? (
                  <button type="button" onClick={() => m.set({ meet: false })}>
                    Já saí
                  </button>
                ) : hasMeet && meetUrl ? (
                  <button
                    type="button"
                    className="of-edit"
                    aria-label="Mudar o Meet desta sala"
                    title="Mudar o Meet desta sala"
                    onClick={() => setMeetSetup(zone.id)}
                  >
                    <Pencil />
                  </button>
                ) : null}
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
            {meetRoom && (
              <MeetSetup
                key={meetRoom.id}
                room={meetRoom.name}
                url={m.meets[meetRoom.id]}
                onSave={(url) => m.saveMeet(meetRoom.id, url)}
                onClose={() => setMeetSetup(null)}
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
                  Para falarem, entrem na mesma sala e abram o Meet. {isNarrow() ? "Toca" : "Clica"}{" "}
                  numa pessoa para veres os dados dela.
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
