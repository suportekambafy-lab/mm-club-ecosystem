import { useRef, useState, type PointerEvent } from "react";
import { signatureIsReal, strokePath, type Signature } from "@/lib/contract/contract-rules";

type Point = [number, number];

/** Espaço para assinar com o dedo, a caneta ou o rato. Devolve null enquanto não houver uma assinatura. */
export function SignaturePad({ onChange }: { onChange: (s: Signature | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const strokes = useRef<Point[][]>([]);
  const size = useRef({ width: 0, height: 0 });
  const drawing = useRef<number | null>(null);
  const [, redraw] = useState(0);

  const point = (e: { clientX: number; clientY: number }): Point => {
    const r = box.current!.getBoundingClientRect();
    const inside = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)) * 10) / 10;
    // A área pode mudar de largura (rodar o telemóvel): os pontos ficam sempre na medida do primeiro traço.
    const { width, height } = size.current;
    return [
      inside(((e.clientX - r.left) / r.width) * width, width),
      inside(((e.clientY - r.top) / r.height) * height, height),
    ];
  };
  function start(e: PointerEvent<HTMLDivElement>) {
    if (drawing.current !== null || (e.pointerType === "mouse" && e.button !== 0)) return;
    if (!strokes.current.length) {
      const r = box.current!.getBoundingClientRect();
      size.current = { width: Math.round(r.width), height: Math.round(r.height) };
    }
    drawing.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    strokes.current.push([point(e)]);
    redraw((n) => n + 1);
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (drawing.current !== e.pointerId) return;
    const line = strokes.current[strokes.current.length - 1];
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const p = point(ev);
      const last = line[line.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= 1.5) line.push(p);
    }
    redraw((n) => n + 1);
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    if (drawing.current !== e.pointerId) return;
    drawing.current = null;
    const s = { ...size.current, strokes: strokes.current.map((l) => [...l]) };
    onChange(signatureIsReal(s) ? s : null);
  }
  function clear() {
    strokes.current = [];
    drawing.current = null;
    onChange(null);
    redraw((n) => n + 1);
  }
  const empty = !strokes.current.length;
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p id="assinatura" className="text-sm font-semibold">
          A tua assinatura
        </p>
        <button
          type="button"
          onClick={clear}
          disabled={empty}
          className="-my-2 px-1 py-2 text-sm font-medium text-muted-foreground underline underline-offset-4 disabled:opacity-0"
        >
          Limpar
        </button>
      </div>
      <div
        ref={box}
        role="img"
        aria-labelledby="assinatura"
        data-testid="assinar"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        className="relative mt-2 h-48 cursor-crosshair touch-none select-none rounded-[6px] border border-[oklch(0.24_0.05_245/0.22)] bg-white"
      >
        <span aria-hidden className="absolute inset-x-6 bottom-12 border-b border-border" />
        {empty ? (
          <span className="pointer-events-none absolute inset-x-6 bottom-4 text-center text-sm text-muted-foreground">
            Assina aqui com o dedo ou o rato
          </span>
        ) : (
          <svg
            viewBox={`0 0 ${size.current.width} ${size.current.height}`}
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            fill="none"
            stroke="#072135"
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {strokes.current.map((l, i) => (
              <path key={i} d={strokePath(l)} />
            ))}
          </svg>
        )}
      </div>
    </div>
  );
}
