import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Check, Copy, Send, X } from "lucide-react";
import { ASK_MAX, CLAUDE, type Talk } from "@/lib/commercial/office/claude";
import type { Person } from "./engine";
import { first } from "./panels";
import { PersonPhoto } from "./portrait";

export type AskClaude = (messages: Talk) => Promise<{ text: string } | { error: string }>;
const IDEAS = [
  "Como está a correr o dia da equipa?",
  "Prepara-me para a próxima call",
  'Responde à objeção "está caro"',
];

/** Conversa privada com o Claude. Continua aqui enquanto o escritório estiver aberto; não fica guardada. */
export function ClaudeChat({
  open,
  me,
  ask,
  onAnswer,
  onClose,
}: {
  open: boolean;
  me: Person;
  ask: AskClaude;
  onAnswer: () => void;
  onClose: () => void;
}) {
  const [talk, setTalk] = useState<Talk>([]),
    [text, setText] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (open) end.current?.scrollIntoView({ block: "end" });
  }, [open, talk.length, busy, error]);
  useEffect(() => {
    // No telemóvel o teclado só abre quando a pessoa quiser escrever.
    if (open && matchMedia("(pointer: fine)").matches) input.current?.focus();
  }, [open]);
  const send = async (q: string) => {
    const t = q.trim();
    if (!t || busy) return;
    const next: Talk = [...talk, { role: "user", text: t }];
    setTalk(next);
    setText("");
    setError("");
    setBusy(true);
    const r = await ask(next.slice(-40)).catch(() => ({
      error: "O Claude não conseguiu responder agora. Tenta outra vez.",
    }));
    setBusy(false);
    if ("text" in r) {
      setTalk([...next, { role: "assistant", text: r.text }]);
      onAnswer();
    } else {
      // A pergunta volta para a caixa, para não se ter de escrever outra vez.
      setTalk(talk);
      setText((now) => now || t);
      setError(r.error);
    }
  };
  if (!open) return null;
  const keys = (ev: KeyboardEvent) => {
    if (ev.key === "Escape") onClose();
    if (ev.key === "Enter" && !ev.shiftKey && !ev.nativeEvent.isComposing) {
      ev.preventDefault();
      void send(text);
    }
  };
  return (
    <aside className="of-claude of-card" aria-label="Conversa com o Claude">
      <header>
        <PersonPhoto p={CLAUDE} />
        <div>
          <strong>Claude</strong>
          <span>Colega de IA, só tu vês esta conversa</span>
        </div>
        <button type="button" className="of-icon" aria-label="Fechar conversa" onClick={onClose}>
          <X />
        </button>
      </header>
      <div className="of-scroll" role="log" aria-live="polite">
        {talk.length === 0 && (
          <div className="of-ideas">
            <p>
              Olá, {first(me.name)}. Pergunta-me pelos números do dia, pelas tuas calls, ou pede-me
              uma mensagem para um contacto.
            </p>
            {IDEAS.map((q) => (
              <button key={q} type="button" onClick={() => void send(q)}>
                {q}
              </button>
            ))}
          </div>
        )}
        {talk.map((m, i) => (
          <div key={i} className={`of-msg${m.role === "user" ? " mine" : ""}`}>
            <div>
              <p>{m.text}</p>
              {m.role === "assistant" && <CopyButton text={m.text} />}
            </div>
          </div>
        ))}
        {busy && <p className="of-thinking">O Claude está a escrever…</p>}
        {error && (
          <p className="of-error" role="alert">
            {error}
          </p>
        )}
        <div ref={end} />
      </div>
      <form
        onSubmit={(ev: FormEvent) => {
          ev.preventDefault();
          void send(text);
        }}
      >
        <textarea
          ref={input}
          id="of-claude-text"
          rows={2}
          value={text}
          maxLength={ASK_MAX}
          onChange={(ev) => setText(ev.target.value)}
          onKeyDown={keys}
          placeholder="Escreve ao Claude"
          aria-label="Mensagem para o Claude"
        />
        <button
          type="submit"
          className="of-main"
          aria-label="Enviar"
          disabled={busy || !text.trim()}
        >
          <Send />
        </button>
      </form>
      <small>O Claude é uma IA e pode enganar-se. Confirma os números importantes.</small>
    </aside>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="of-copy"
      onClick={() =>
        void navigator.clipboard?.writeText(text).then(
          () => {
            setDone(true);
            setTimeout(() => setDone(false), 1800);
          },
          () => {},
        )
      }
    >
      {done ? <Check /> : <Copy />}
      {done ? "Copiado" : "Copiar"}
    </button>
  );
}
