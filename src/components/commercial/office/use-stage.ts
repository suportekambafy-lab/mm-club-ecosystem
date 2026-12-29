import { HELPER } from "@/lib/commercial/office/helper";
import { type RefObject, useCallback, useEffect, useReducer, useRef, useState } from "react";
import { BELL, ZONES } from "@/lib/commercial/office/map";
import { playBell, playBellIn, playKnock, prepareBell, stopBell } from "./bell";
import { type Move, OfficeEngine, type Person } from "./engine";
import { isNarrow } from "./panels";

export type StageEvents = {
  /** Põe as pessoas no mapa; a primeira tem de ser quem está a usar. */
  onStart: (e: OfficeEngine) => void;
  onLockedDoor: (zoneId: string) => void;
  onRing: () => void;
  onMove?: (m: Move) => void;
  /** Alguém mudou de sala, se aproximou, falou... */
  onChange?: () => void;
};

/**
 * O que a demonstração e o escritório a sério têm em comum: o mapa, os avisos, o sino e andar até um sítio.
 * Quem usa isto decide de onde vêm as pessoas e o que acontece quando se fala ou se tranca uma porta.
 */
export function useOfficeStage(meId: string, events: StageEvents) {
  const canvas = useRef<HTMLCanvasElement>(null),
    engineRef = useRef<OfficeEngine | null>(null),
    audio = useRef<AudioContext | null>(null),
    ev = useRef(events);
  ev.current = events;
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const [ready, setReady] = useState(false);
  const [panel, setPanel] = useState(() => !isNarrow());
  const [selected, setSelected] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const later = useCallback((ms: number, f: () => void) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      f();
    }, ms);
    timers.current.add(t);
  }, []);
  const told = useRef(0);
  const notify = useCallback(
    (t: string) => {
      const mine = ++told.current;
      setToast(t);
      later(4200, () => told.current === mine && setToast(null));
    },
    [later],
  );
  /** Espera que a pessoa pare de andar. */
  const whenStill = useCallback(
    (id: string, f: () => void, tries = 60) => {
      later(250, () => {
        const en = engineRef.current;
        if (!en?.people.has(id)) return;
        if (en.isMoving(id) && tries > 0) whenStill(id, f, tries - 1);
        else f();
      });
    },
    [later],
  );

  const bellClick = useRef<() => void>(() => {});
  useEffect(() => {
    if (!canvas.current) return;
    if (isNarrow()) setPanel(false);
    const e = new OfficeEngine(canvas.current, meId, {
      onChange: () => {
        refresh();
        ev.current.onChange?.();
      },
      onPerson: (id) => {
        setSelected(id);
        if (isNarrow()) setPanel(false);
      },
      onLockedDoor: (z) => ev.current.onLockedDoor(z),
      onShutIn: () => notify("A porta está trancada. Carrega em Destrancar para saíres."),
      onBell: () => bellClick.current(),
      ...(ev.current.onMove ? { onMove: (m: Move) => ev.current.onMove?.(m) } : {}),
    });
    ev.current.onStart(e);
    engineRef.current = e;
    if (import.meta.env?.DEV) (window as unknown as { __office?: OfficeEngine }).__office = e;
    setReady(true);
    const list = timers.current;
    return () => {
      e.destroy();
      stopBell();
      list.forEach(clearTimeout);
      list.clear();
      engineRef.current = null;
      setReady(false);
      void audio.current?.close().catch(() => {});
      audio.current = null;
    };
  }, [meId, notify]);

  const chatting = selected === HELPER.id;
  useEffect(() => {
    const set = () =>
      engineRef.current?.setInsets(
        isNarrow()
          ? { left: 0, right: 0, top: 110, bottom: chatting ? innerHeight * 0.52 + 84 : 96 }
          : { left: panel ? 320 : 0, right: chatting ? 356 : 0, top: 84, bottom: 96 },
      );
    set();
    const o = new ResizeObserver(set);
    if (canvas.current) o.observe(canvas.current);
    // Os nomes das salas ficam por baixo da barra da meta, seja qual for a altura dela.
    const bar = canvas.current?.parentElement?.querySelector<HTMLElement>(".of-top"),
      b = new ResizeObserver(
        () => bar && engineRef.current?.setInsets({ hud: bar.offsetTop + bar.offsetHeight }),
      );
    if (bar) b.observe(bar);
    return () => {
      o.disconnect();
      b.disconnect();
    };
  }, [chatting, panel, ready]);

  /** Os navegadores só deixam tocar som depois de um clique: abre-se aqui, toca-se quando for preciso. */
  const openAudio = useCallback(() => {
    try {
      prepareBell();
      audio.current ??= new AudioContext();
      void audio.current.resume();
    } catch {
      /* sem som neste navegador */
    }
  }, []);
  useEffect(() => {
    // O Safari e os telemóveis só aceitam o clique completo, não o carregar.
    const gestures = ["pointerdown", "click", "keydown"] as const;
    gestures.forEach((g) => window.addEventListener(g, openAudio));
    return () => gestures.forEach((g) => window.removeEventListener(g, openAudio));
  }, [openAudio]);
  /** O navegador pode ter adormecido o som (janela parada, microfone ligado): acorda-o e toca. */
  const withSound = useCallback(
    (play: (ctx: AudioContext) => void) => {
      const asked = Date.now();
      openAudio();
      const ctx = audio.current;
      if (ctx?.state === "running") return play(ctx);
      void ctx
        ?.resume()
        .then(() => Date.now() - asked < 1500 && play(ctx))
        .catch(() => {});
    },
    [openAudio],
  );
  const ring = useCallback(
    (volume = 1) => {
      const swing = () => engineRef.current?.ringBell(2);
      swing();
      void playBell(volume, swing).then((ok) => {
        if (!ok) withSound((ctx) => void playBellIn(ctx, volume).catch(() => {}));
      });
    },
    [withSound],
  );
  const knockSound = useCallback(() => withSound(playKnock), [withSound]);
  const closePanels = () => {
    setSelected(null);
    if (isNarrow()) setPanel(false);
  };
  const goToBell = () => {
    closePanels();
    engineRef.current?.walkTo(meId, BELL.spot, { sit: false });
  };
  const lastRing = useRef(0);
  const ringMyself = () => {
    const en = engineRef.current;
    if (!en || Date.now() - lastRing.current < 1500) return;
    lastRing.current = Date.now();
    en.me.dir = "up";
    ev.current.onRing();
  };
  /** Ao lado do sino, toca. Longe, vai até lá e toca ao chegar. */
  bellClick.current = () => {
    const en = engineRef.current;
    if (!en) return;
    if (en.atBell) return ringMyself();
    goToBell();
    whenStill(meId, () => {
      if (engineRef.current?.atBell) ringMyself();
    });
  };
  const doorOpenFor = (e: OfficeEngine, z: string) =>
    !e.locked.has(z) || e.admitted.has(z) || e.zoneOf(meId).id === z;
  const goTo = (p: Person) => {
    const e = engineRef.current;
    if (!e?.people.has(p.id)) return;
    closePanels();
    const z = e.zoneOf(p.id).id;
    if (!doorOpenFor(e, z)) return ev.current.onLockedDoor(z);
    if (!e.walkToPerson(meId, p.id) && !e.shutIn) notify("Não há caminho até lá.");
  };
  const goZone = (id: string) => {
    const e = engineRef.current;
    if (!e) return;
    closePanels();
    if (!doorOpenFor(e, id)) return ev.current.onLockedDoor(id);
    const z = ZONES.find((k) => k.id === id)!;
    const y = z.y + z.h - (z.w < 5 ? 1.4 : 1.6),
      middle = z.x + z.w / 2;
    // Ao lado de quem já lá está, nunca em cima.
    const free = [0, 1.5, -1.5, 3, -3, 4.5, -4.5].find(
      (d) =>
        Math.abs(d) < z.w / 2 - 1 &&
        [...e.people.values()].every(
          (p) => p.id === meId || Math.hypot(p.x - middle - d, p.y - y) > 1,
        ),
    );
    e.walkTo(meId, { x: middle + (free ?? 0), y }, { sit: z.w < 5 });
  };
  /** Entra (ou fica à porta) de uma sala fechada. */
  const goDoor = (id: string, side: "dentro" | "fora", who = meId) => {
    const door = ZONES.find((z) => z.id === id)?.door;
    if (!door) return false;
    const y = side === "dentro" ? door.y - 1.5 : door.y + door.h + 0.5;
    return Boolean(engineRef.current?.walkTo(who, { x: door.x + 1, y }, { sit: false }));
  };

  return {
    canvas: canvas as RefObject<HTMLCanvasElement | null>,
    engineRef,
    meId,
    ready,
    refresh,
    panel,
    setPanel,
    selected,
    setSelected,
    toast,
    notify,
    later,
    whenStill,
    ring,
    knockSound,
    goToBell,
    ringMyself,
    goTo,
    goZone,
    goDoor,
  };
}
export type Stage = ReturnType<typeof useOfficeStage>;
