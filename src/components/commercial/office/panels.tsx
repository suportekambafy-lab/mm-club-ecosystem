import type { Score } from "@/lib/commercial/office/roster";
import mmIconGold from "@/assets/mm-icon-gold.png";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  DoorOpen,
  Lock,
  Maximize,
  Minimize,
  Mic,
  MicOff,
  MonitorUp,
  Send,
  Trophy,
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
import { HELPER } from "@/lib/commercial/office/helper";
import { ZONES } from "@/lib/commercial/office/map";
import {
  type GoalView,
  type Status,
  STATUS_INFO,
  STATUS_MESSAGE_MAX,
  STATUSES,
  meetLink,
} from "@/lib/commercial/office/rules";
import type { OfficeEngine, Person } from "./engine";
import { BellIcon, PersonPhoto, Portrait } from "./portrait";

export type ChatMessage = {
  /** Chegou agora, com o escritório aberto: conta para o aviso de mensagens por ler. */
  fresh?: boolean;
  id: string;
  channel: string;
  from: string;
  text: string;
  at: string;
};
export type OfflinePerson = { id: string; name: string; title: string; look: Look; seen: string };

/** Largura do próprio escritório: dentro do Comercial, o menu ao lado também ocupa espaço. */
export const isNarrow = () =>
  (document.querySelector(".mm-office")?.clientWidth || window.innerWidth) < 760;
export const euro = (cents: number) =>
  new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
    useGrouping: true,
  })
    .format(cents / 100)
    .replace(/\u00a0/g, " ");
export const first = (name: string) => name.split(" ")[0];
export const clock = (d = new Date()) =>
  d.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });

export function Mark() {
  return (
    <span className="of-mark">
      <img src={mmIconGold} alt="" />
    </span>
  );
}
export function Tool({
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

export function PeopleList({
  e,
  people,
  offline,
  onPick,
  onGo,
}: {
  e: OfficeEngine;
  people: Person[];
  offline: OfflinePerson[];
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
                  ) : !p.mic && p.id !== HELPER.id ? (
                    <MicOff className="mute" aria-label="Microfone desligado" />
                  ) : null}
                </button>
                {p.id !== e.meId && (
                  <button type="button" className="of-go" onClick={() => onGo(p)}>
                    {p.id === HELPER.id ? "Chamar" : "Ir lá"}
                  </button>
                )}
              </div>
            ))}
          </section>
        ))}
      <section>
        <h3>
          Offline<span>{offline.length}</span>
        </h3>
        {offline.map((p) => (
          <div key={p.id} className="of-row is-off">
            <div>
              <span className="of-face">
                <PersonPhoto p={p} />
              </span>
              <span>
                <strong>{p.name}</strong>
                <span>{[p.title, p.seen].filter(Boolean).join(" · ")}</span>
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
      <PersonPhoto p={p} />
      <i style={{ background: STATUS_INFO[p.status].color }} />
    </span>
  );
}

export type NextCall = { id: string; name: string; at: string; soon: boolean };
/** O dia: quem marcou e fechou mais, e as minhas próximas calls. */
export function Today({
  scores,
  calls,
  who,
  meId,
}: {
  scores: { calls: Score[]; closes: Score[] };
  calls: NextCall[] | null;
  who: (id: string) => { name: string; look: Look } | undefined;
  meId: string;
}) {
  return (
    <div className="of-scroll">
      {(
        [
          ["Calls marcadas hoje", scores.calls],
          ["Fechos hoje", scores.closes],
        ] as const
      ).map(([title, list]) => (
        <section key={title}>
          <h3>{title}</h3>
          {list.length === 0 && <p className="of-empty">Ainda não há ninguém aqui.</p>}
          {list.map((s) => {
            const p = who(s.id),
              leads =
                s.value > 0 &&
                s.value === list[0].value &&
                list.filter((k) => k.value === s.value).length <= 3;
            return (
              <div key={s.id} className="of-row of-score">
                <div>
                  {p && <PersonPhoto p={{ id: s.id, ...p }} />}
                  <span>
                    <strong>
                      {s.name}
                      {s.id === meId ? " (tu)" : ""}
                    </strong>
                  </span>
                  {leads && <Trophy aria-label="À frente" />}
                  <b>{s.value}</b>
                </div>
              </div>
            );
          })}
        </section>
      ))}
      <section>
        <h3>As tuas próximas calls</h3>
        {!calls?.length && (
          <p className="of-empty">
            {calls ? "Não tens calls marcadas." : "As tuas calls não estão disponíveis agora."}
          </p>
        )}
        {calls?.map((c) => (
          <div key={c.id} className="of-row">
            <a
              href={`/comercial/aplicacoes?lead=${encodeURIComponent(c.id)}`}
              target="_blank"
              rel="noopener"
              title="Abrir a ficha num separador novo"
            >
              <span>
                <strong>{c.name}</strong>
                <span className={c.soon ? "of-soon" : undefined}>{c.at}</span>
              </span>
            </a>
          </div>
        ))}
      </section>
    </div>
  );
}

export function RoomList({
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
                <PersonPhoto key={p.id} p={p} />
              ))}
              {inside.length > 3 && <b>+{inside.length - 3}</b>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function Chat({
  zone,
  meId,
  who,
  messages,
  onSend,
}: {
  zone: { id: string; name: string };
  meId: string;
  who: (id: string) => { name: string; look: Look } | undefined;
  messages: ChatMessage[];
  onSend: (channel: string, text: string) => void;
}) {
  const hasRoom = ZONES.some((z) => z.id === zone.id);
  const [picked, setChannel] = useState("geral"),
    [text, setText] = useState(""),
    end = useRef<HTMLDivElement>(null);
  // Ao mudar de sala volta-se ao Geral, sem perder o que se estava a escrever.
  const channel = picked === zone.id && hasRoom ? picked : "geral";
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
          <p className="of-empty">Ainda não há mensagens aqui. Escreve a primeira.</p>
        )}
        {list.map((m) => {
          const p = who(m.from);
          return (
            <div key={m.id} className={`of-msg${m.from === meId ? " mine" : ""}`}>
              {p && m.from !== meId && (
                <PersonPhoto p={{ id: m.from, name: p.name, look: p.look }} />
              )}
              <div>
                <span>
                  {m.from === meId ? "Tu" : first(p?.name ?? "Colega")} · {m.at}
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

export function GoalBar({ view, month }: { view: GoalView; month: string }) {
  const [open, setOpen] = useState(() => !isNarrow()),
    m = view.money;
  return (
    <section className="of-goal" aria-label="Meta do mês">
      <div className="of-goal-main">
        <span>
          Meta<span> de {month}</span>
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

export function PersonCard({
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
        <PersonPhoto p={p} />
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

export function StatusMenu({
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

export type MediaOf = (id: string, kind: "camera" | "screen") => MediaStream | undefined;
/** A chamada com quem está comigo, ao lado do mapa: a câmara de cada um ou, sem câmara, a foto. */
export function CallPanel({
  people,
  meId,
  title,
  media,
  linked,
  speaking,
  onMic,
  big,
  onBig,
  onClose,
}: {
  people: Person[];
  meId: string;
  title: string;
  media?: MediaOf;
  linked?: (id: string) => boolean;
  speaking: (id: string) => boolean;
  /** Ligar o microfone; vazio quando já está ligado. */
  onMic?: () => void;
  /** A ocupar o ecrã todo. */
  big: boolean;
  onBig: () => void;
  onClose: () => void;
}) {
  const screens = people.filter((p) => p.screen);
  return (
    <section
      className={`of-video${screens.length ? " has-screen" : ""}`}
      aria-label={`Chamada: ${title}`}
    >
      <header>
        <strong>{title}</strong>
        <span>{people.length === 1 ? "À espera de alguém" : `${people.length} pessoas`}</span>
        <button
          type="button"
          className="of-icon"
          aria-label={big ? "Reduzir chamada" : "Chamada em ecrã inteiro"}
          onClick={onBig}
        >
          {big ? <Minimize /> : <Maximize />}
        </button>
        <button
          type="button"
          className="of-icon"
          aria-label={big ? "Voltar ao mapa" : "Esconder chamada"}
          onClick={onClose}
        >
          <X />
        </button>
      </header>
      <div className={`of-tiles${people.length > 4 ? " many" : ""}`}>
        {screens.map((p) => (
          <div key={`${p.id}-ecra`} className="of-tile of-screen">
            <LiveVideo stream={media?.(p.id, "screen")} />
            <span>
              <MonitorUp />
              {p.id === meId ? "O teu ecrã" : `Ecrã de ${first(p.name)}`}
            </span>
            <button
              type="button"
              className="of-icon"
              aria-label="Ver em ecrã inteiro"
              onClick={(ev) => {
                const v = ev.currentTarget.parentElement?.querySelector("video") as
                  | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
                  | null;
                if (v?.requestFullscreen) void v.requestFullscreen().catch(() => {});
                else v?.webkitEnterFullscreen?.();
              }}
            >
              <Maximize />
            </button>
          </div>
        ))}
        {people.map((p) => (
          <div key={p.id} className={`of-tile${speaking(p.id) && p.mic ? " talk" : ""}`}>
            <PersonPhoto p={p} />
            {p.cam && <LiveVideo stream={media?.(p.id, "camera")} mirror={p.id === meId} />}
            <span>
              {!p.mic && <MicOff className="is-off-mic" aria-label="Microfone desligado" />}
              {p.id === meId ? "Tu" : first(p.name)}
            </span>
            {p.hand && (
              <b role="img" aria-label="Mão levantada">
                ✋
              </b>
            )}
            {p.id !== meId && linked && !linked(p.id) && (
              <em className="of-linking">A ligar a voz…</em>
            )}
          </div>
        ))}
      </div>
      {onMic && (
        <button type="button" className="of-unmute" onClick={onMic}>
          <MicOff />
          Ligar microfone
        </button>
      )}
    </section>
  );
}
function LiveVideo({ stream, mirror }: { stream?: MediaStream; mirror?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v || v.srcObject === (stream ?? null)) return;
    v.srcObject = stream ?? null;
    if (stream) void v.play().catch(() => {});
  }, [stream]);
  if (!stream) return null;
  // O som vem sempre à parte: este vídeo é só imagem.
  return (
    <video ref={ref} className={mirror ? "is-mirror" : undefined} autoPlay playsInline muted />
  );
}
export function useEscape(onClose: () => void) {
  const f = useRef(onClose);
  f.current = onClose;
  useEffect(() => {
    const k = (ev: KeyboardEvent) => ev.key === "Escape" && f.current();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
}

export function MeetSetup({
  room,
  url,
  onSave,
  onClose,
}: {
  room: string;
  url?: string;
  onSave: (url: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [text, setText] = useState(url ?? ""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEscape(onClose);
  const save = async (ev: FormEvent) => {
    ev.preventDefault();
    const link = meetLink(text);
    if (!link)
      return setError("Cola o link do Google Meet, por exemplo meet.google.com/abc-defg-hij");
    setBusy(true);
    const ok = await onSave(link);
    setBusy(false);
    if (ok) onClose();
    else setError("Não consegui guardar o link. Tenta outra vez.");
  };
  return (
    <div className="of-overlay" onClick={(ev) => ev.target === ev.currentTarget && onClose()}>
      <form
        className="of-meet of-card"
        role="dialog"
        aria-modal="true"
        aria-label={`Google Meet: ${room}`}
        onSubmit={save}
      >
        <h2>{url ? "Mudar o Meet desta sala" : "Esta sala ainda não tem Meet"}</h2>
        <p>{room}. Só é preciso fazer isto uma vez: depois toda a equipa entra com um clique.</p>
        <ol>
          <li>
            <a href="https://meet.google.com/new" target="_blank" rel="noopener noreferrer">
              Criar um Meet novo
            </a>{" "}
            e copiar o link.
          </li>
          <li>
            <label htmlFor="of-meet-url">Colar aqui o link</label>
            <input
              id="of-meet-url"
              value={text}
              onChange={(ev) => {
                setText(ev.target.value);
                setError("");
              }}
              placeholder="meet.google.com/abc-defg-hij"
              autoComplete="off"
              aria-invalid={Boolean(error)}
              aria-describedby="of-meet-error"
            />
          </li>
        </ol>
        <p id="of-meet-error" className="of-error" role="alert">
          {error}
        </p>
        <footer>
          <button type="button" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="of-main" disabled={busy}>
            Guardar
          </button>
        </footer>
      </form>
    </div>
  );
}

export function LookEditor({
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
  useEscape(onClose);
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
