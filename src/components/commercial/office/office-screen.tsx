import { useEffect, useMemo, useRef, useState } from "react";
import type { Look } from "@/lib/commercial/office/look";
import { BELL, ZONES } from "@/lib/commercial/office/map";
import { canBeCalled, type GoalView, STATUS_INFO } from "@/lib/commercial/office/rules";
import {
  DEMO_CHAT,
  DEMO_GOAL,
  DEMO_LINES,
  DEMO_ME,
  DEMO_CALLS,
  DEMO_REPLIES,
  DEMO_SCORES,
  DEMO_TALKERS,
  type DemoGoal,
  demoGoalView,
  demoPeople,
  OFFLINE,
} from "./demo";
import type { Person } from "./engine";
import { type Ask, OfficeView } from "./office-view";
import { type ChatMessage, clock, first } from "./panels";
import { BellIcon } from "./portrait";
import { useOfficeStage } from "./use-stage";

/** Demonstração do escritório, com pessoas e números de exemplo. O escritório a sério está em live-office.tsx. */
export function OfficeScreen() {
  const [knock, setKnock] = useState<{ zone: string; person: string } | null>(null);
  const [sale, setSale] = useState<{ cents: number; text: string } | null>(null);
  const [full, setFull] = useState(true);
  const [goal, setGoal] = useState<DemoGoal>(DEMO_GOAL);
  const [chat, setChat] = useState<ChatMessage[]>(DEMO_CHAT);
  const stage = useOfficeStage(DEMO_ME, {
    onStart: (e) => {
      demoPeople().forEach((p) => e.add(p));
      e.locked.add("gestor");
    },
    onLockedDoor: (z) => askEntry(z),
    onRing: () => ringMyself(),
  });
  const { engineRef, ready, notify, later, whenStill, goDoor } = stage;
  const e = engineRef.current;

  /** Quem está a vir ter comigo ou a bater à porta não vai passear a meio. */
  const busy = useRef(new Set<string>());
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
      const near = e.nearby().filter((p) => DEMO_TALKERS.includes(p.id) && p.status !== "ausente"),
        other = [...e.people.values()].filter((p) => DEMO_TALKERS.includes(p.id));
      const p = near.length && turn % 3 ? near[turn % near.length] : other[turn % other.length];
      turn++;
      if (p) {
        if (near.some((n) => n.id === p.id) && turn % 4 === 0)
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
  }, [ready, engineRef]);

  const view: GoalView = useMemo(() => demoGoalView(goal, full), [goal, full]);
  useEffect(() => {
    const en = engineRef.current;
    if (!en) return;
    en.goalText = {
      big: `${view.percent}% da ${view.tier}.ª meta`,
      small: "DEZEMBRO",
      percent: view.percent,
    };
  }, [view, ready, engineRef]);

  const askEntry = (z: string) => {
    const en = engineRef.current;
    if (!en) return;
    const name = ZONES.find((k) => k.id === z)!.name,
      inside = [...en.people.values()].find((p) => en.zoneOf(p.id).id === z);
    if (!inside) {
      notify(`${name} está trancada e não está lá ninguém.`);
      return;
    }
    notify(`Bateste à porta: ${name}. À espera de resposta.`);
    goDoor(z, "fora");
    later(2600, () => {
      en.say(inside.id, "Entra!");
      en.admitted.add(z);
      notify(`${first(inside.name)} deixou-te entrar.`);
      goDoor(z, "dentro");
    });
  };
  const [meets, setMeets] = useState<Record<string, string>>({});
  const toggleLock = () => {
    const zone = e?.zoneOf(DEMO_ME);
    if (!e || !zone) return;
    const id = zone.id,
      now = !e.locked.has(id);
    if (now) e.locked.add(id);
    else {
      e.locked.delete(id);
      if (knock) busy.current.delete(knock.person);
      setKnock(null);
    }
    stage.refresh();
    if (!now) return;
    notify("Sala trancada. Quem quiser entrar tem de bater à porta.");
    later(5000, () => {
      const en = engineRef.current;
      if (!en || !en.locked.has(id) || en.zoneOf(DEMO_ME).id !== id) return;
      const visitor = ["marta", "sofia", "bruno"]
        .map((v) => en.people.get(v)!)
        .find((v) => en.zoneOf(v.id).id !== id && !en.isMoving(v.id));
      if (!visitor || !goDoor(id, "fora", visitor.id)) return;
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
    const { person: id, zone: z } = knock;
    setKnock(null);
    if (!ok) {
      e.say(id, "Volto mais tarde.");
      busy.current.delete(id);
      return;
    }
    e.locked.delete(z);
    goDoor(z, "dentro", id);
    whenStill(id, () => {
      const en = engineRef.current;
      if (!en) return;
      if (en.zoneOf(DEMO_ME).id === z) en.locked.add(z);
      en.face(id, DEMO_ME);
      en.say(id, "Olá! Tens um minuto?");
      stage.refresh();
      later(20000, () => busy.current.delete(id));
    });
  };
  const call = (p: Person) => {
    if (!e) return;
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
        en.face(p.id, DEMO_ME);
        en.say(p.id, `Olá, ${first(en.me.name)}! Diz.`);
        free();
      });
    });
  };
  const ringMyself = () => {
    const en = engineRef.current;
    if (!en) return;
    stage.ring(2);
    en.nearby().forEach((p, i) => later(500 + i * 200, () => en.react(p.id, "👏")));
    notify("Tocaste o sino. Todo o escritório ouviu.");
  };
  const newSale = () => {
    if (!e) return;
    const cents = 497_00,
      who = e.people.get("sofia")!;
    setGoal((g) => ({ ...g, revenueCents: g.revenueCents + cents, sales: g.sales + 1 }));
    e.update("sofia", {
      today: who.today.map((t) => (t.label === "Fechos" ? { ...t, value: t.value + 1 } : t)),
    });
    setSale({ cents, text: `${who.name} acabou de fechar` });
    later(5200, () => setSale(null));
    e.celebrate();
    stage.ring(3);
    // Quem fechou vai ao sino tocar também.
    busy.current.add("sofia");
    later(2600, () => {
      const en = engineRef.current;
      if (!en?.walkTo("sofia", { x: BELL.spot.x + 1.5, y: BELL.spot.y - 0.5 }, { sit: false }))
        return busy.current.delete("sofia");
      whenStill("sofia", () => {
        en.people.get("sofia")!.dir = "up";
        en.say("sofia", "Mais uma fechada!");
        stage.ring(2);
        later(9000, () => busy.current.delete("sofia"));
      });
    });
  };
  const onSend = (channel: string, text: string) => {
    if (!e) return;
    const add = (from: string, body: string) =>
      setChat((c) => [...c, { id: String(Math.random()), channel, from, text: body, at: clock() }]);
    add(DEMO_ME, text);
    e.say(DEMO_ME, text.length > 38 ? `${text.slice(0, 36)}…` : text);
    const mates = [...e.people.values()].filter(
        (p) =>
          p.id !== DEMO_ME &&
          p.status === "disponivel" &&
          (channel === "geral" || e.zoneOf(p.id).id === channel),
      ),
      p = mates[text.length % Math.max(1, mates.length)];
    if (p) later(2200, () => add(p.id, DEMO_REPLIES[text.length % DEMO_REPLIES.length]));
  };
  const set = (patch: Partial<Person>) => {
    e?.update(DEMO_ME, patch);
    if (patch.mic || patch.cam || patch.screen)
      notify("Na demonstração a voz e o vídeo são de exemplo.");
  };
  const visitor = knock && e?.people.get(knock.person);
  const ask: Ask | null = visitor
    ? {
        title: `${first(visitor.name)} está a bater à porta`,
        sub: ZONES.find((z) => z.id === knock.zone)!.name,
        from: visitor,
        yes: "Deixar entrar",
        no: "Agora não",
        answer: answerKnock,
      }
    : null;

  return (
    <OfficeView
      stage={stage}
      model={{
        offline: OFFLINE,
        who: (id) => e?.people.get(id),
        chat,
        onSend,
        goal: view,
        month: "dezembro",
        corner: <DemoStrip full={full} setFull={setFull} onSale={newSale} />,
        scores: DEMO_SCORES,
        calls: DEMO_CALLS,
        ask,
        sale,
        toggleLock,
        meets,
        saveMeet: async (zone, url) => {
          setMeets((all) => ({ ...all, [zone]: url }));
          return true;
        },
        call,
        react: (r) => e?.react(DEMO_ME, r),
        set,
        saveLook: (look: Look) => set({ look }),
      }}
    />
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
