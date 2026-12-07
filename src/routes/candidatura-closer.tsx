import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { CalendarClock, CheckCircle2, GraduationCap, Loader2, Target, TrendingUp } from "lucide-react";
import { MMLogo } from "@/components/mm/logo";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  CLOSER_INBOX,
  HOURS_PER_DAY,
  MM_VALUES,
  SALES_EXPERIENCE,
  sendCloserApplication,
} from "@/lib/closer-application.functions";
import { cn } from "@/lib/utils";
import { CountryPhoneInput } from "@/components/mmpay/country-phone-input";
import { buildInternationalPhone } from "@/lib/mmpay/countries";

export const Route = createFileRoute("/candidatura-closer")({
  head: () => ({
    meta: [
      { title: "Candidatura para Closer | MM Club" },
      {
        name: "description",
        content:
          "O MM Club está a contratar closers. Experiência em vendas, disponibilidade e ambição: candidata-te aqui.",
      },
    ],
  }),
  component: CloserApplicationPage,
});

const label = "mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground";
const MIN_LONG = 20;

type Experience = (typeof SALES_EXPERIENCE)[number];
type Hours = (typeof HOURS_PER_DAY)[number];
type Value = (typeof MM_VALUES)[number];

function Chips<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: readonly T[];
  value: T | "";
  onChange: (v: T) => void;
  disabled?: (v: T) => boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const off = disabled?.(o) ?? false;
        return (
          <button
            key={o}
            type="button"
            disabled={off}
            onClick={() => onChange(o)}
            aria-pressed={value === o}
            className={cn(
              "rounded-full border px-3.5 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-35",
              value === o
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground",
            )}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

function Section({ n, title, hint, children }: { n: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-5 rounded-2xl border border-border p-5 sm:p-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{n}</p>
        <h2 className="mt-1 font-display text-xl font-semibold uppercase tracking-wide">{title}</h2>
        {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function LongAnswer({
  id,
  question,
  placeholder,
  value,
  onChange,
}: {
  id: string;
  question: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const short = value.trim().length > 0 && value.trim().length < MIN_LONG;
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-[15px] font-medium leading-snug">
        {question}
      </label>
      <Textarea
        id={id}
        required
        minLength={MIN_LONG}
        maxLength={4000}
        rows={5}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {short && <p className="mt-1 text-xs text-muted-foreground">Desenvolve um pouco mais.</p>}
    </div>
  );
}

function CloserApplicationPage() {
  const startedAt = useRef(Date.now());
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [waCountry, setWaCountry] = useState("BR");
  const [instagram, setInstagram] = useState("");
  const [age, setAge] = useState("");
  const [location, setLocation] = useState("");
  const [experience, setExperience] = useState<Experience | "">("");
  const [memorableSale, setMemorableSale] = useState("");
  const [pressure, setPressure] = useState("");
  const [hours, setHours] = useState<Hours | "">("");
  const [valueStrong, setValueStrong] = useState<Value | "">("");
  const [valueGrow, setValueGrow] = useState<Value | "">("");
  const [ambition, setAmbition] = useState("");
  const [whyYou, setWhyYou] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const ageN = Number(age);
    if (!Number.isInteger(ageN) || ageN < 16 || ageN > 80) return setError("Indica a tua idade.");
    if (!experience) return setError("Diz-nos se já trabalhaste com vendas.");
    if (!hours) return setError("Escolhe quantas horas por dia tens disponíveis.");
    if (!valueStrong || !valueGrow) return setError("Escolhe os dois valores.");
    const longs = [memorableSale, pressure, ambition, whyYou];
    if (longs.some((t) => t.trim().length < MIN_LONG))
      return setError("Responde a todas as perguntas abertas com pelo menos uma ou duas frases.");

    const waFull = buildInternationalPhone(waCountry, whatsapp);
    if (waFull.replace(/\D/g, "").length < 8) return setError("Confirma o teu número de WhatsApp.");
    setStatus("sending");
    try {
      const res = await sendCloserApplication({
        data: {
          name,
          email,
          whatsapp: waFull,
          instagram,
          age: ageN,
          location,
          experience,
          memorableSale,
          pressure,
          hours,
          valueStrong,
          valueGrow,
          ambition,
          whyYou,
          website,
          startedAt: startedAt.current,
        },
      });
      if (res.ok) {
        setStatus("sent");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      setError(
        res.error === "limit"
          ? "Já recebemos candidaturas deste dispositivo hoje. Se precisas de corrigir algo, escreve para " +
              CLOSER_INBOX +
              "."
          : "Não foi possível enviar agora. Tenta de novo daqui a pouco.",
      );
    } catch {
      setError("Confirma o nome, o email e o WhatsApp e tenta de novo.");
    }
    setStatus("idle");
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="flex justify-center border-b border-border py-6">
        <Link to="/" aria-label="MM Club">
          <MMLogo size={40} />
        </Link>
      </header>

      <div className="mx-auto grid max-w-5xl gap-10 px-4 py-10 md:grid-cols-[300px_1fr] md:px-6">
        <aside className="md:sticky md:top-8 md:self-start md:pt-1">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">MM Club · Recrutamento</p>
          <h1 className="mt-2 font-display text-3xl font-semibold uppercase leading-tight sm:text-4xl">
            Candidatura para Closer
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
            Estamos à procura de closers para a equipa comercial do MM Club: pessoas com experiência comprovada em
            vendas, disponíveis para reuniões todas as semanas e com fome de crescer.
          </p>

          <p className="mt-8 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">O que oferecemos</p>
          <ul className="mt-4 space-y-4 text-sm">
            <li className="flex gap-3">
              <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span className="text-muted-foreground">
                <strong className="block text-foreground">Formação com a equipa</strong>
                Aprendes o nosso método de vendas por call.
              </span>
            </li>
            <li className="flex gap-3">
              <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span className="text-muted-foreground">
                <strong className="block text-foreground">Reuniões diárias</strong>
                Acompanhamento próximo, todos os dias.
              </span>
            </li>
            <li className="flex gap-3">
              <Target className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span className="text-muted-foreground">
                <strong className="block text-foreground">Metas semanais de faturação</strong>
                Objetivos claros para saberes onde estás.
              </span>
            </li>
            <li className="flex gap-3">
              <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span className="text-muted-foreground">
                <strong className="block text-foreground">Comissão por venda</strong>
                Quanto mais fechas, mais ganhas.
              </span>
            </li>
          </ul>

          <p className="mt-8 text-sm text-muted-foreground">
            Demora cerca de 10 minutos. Responde com sinceridade: lemos todas as candidaturas.
          </p>
        </aside>

        <main className="min-w-0">
          {status === "sent" ? (
            <div className="rounded-2xl border border-border p-8 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-primary" />
              <h2 className="mt-4 font-display text-xl font-semibold uppercase tracking-wide">Candidatura enviada</h2>
              <p className="mx-auto mt-2 max-w-sm text-[15px] leading-relaxed text-muted-foreground">
                Obrigado, {name.split(" ")[0] || "recebemos a tua candidatura"}. Se o teu perfil encaixar, entramos em
                contacto pelo WhatsApp <strong className="text-foreground">{buildInternationalPhone(waCountry, whatsapp)}</strong>.
              </p>
              <Link to="/" className="mt-6 inline-block text-sm font-semibold text-primary underline underline-offset-4">
                Conhecer o MM Club
              </Link>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-6">
              <p className="text-sm text-muted-foreground">Todas as perguntas são obrigatórias.</p>
              <Section n="Parte 1 de 3" title="Sobre ti">
                <div className="grid gap-5 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="c-name" className={label}>
                      Nome completo
                    </label>
                    <Input id="c-name" required minLength={3} maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                  </div>
                  <div>
                    <label htmlFor="c-email" className={label}>
                      Email
                    </label>
                    <Input id="c-email" type="email" required maxLength={320} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                  </div>
                  <div>
                    <span className={label}>WhatsApp</span>
                    <div className="[&>div]:mt-0 [&_button]:py-0 [&_input]:py-0 [&>div]:h-10">
                      <CountryPhoneInput country={waCountry} onCountryChange={setWaCountry} value={whatsapp} onChange={setWhatsapp} />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="c-ig" className={label}>
                      Instagram
                    </label>
                    <Input id="c-ig" required minLength={2} maxLength={120} placeholder="@teu.perfil" value={instagram} onChange={(e) => setInstagram(e.target.value)} />
                  </div>
                  <div>
                    <label htmlFor="c-age" className={label}>
                      Idade
                    </label>
                    <Input id="c-age" type="number" inputMode="numeric" required min={16} max={80} value={age} onChange={(e) => setAge(e.target.value)} />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="c-loc" className={label}>
                      País e cidade onde vives
                    </label>
                    <Input id="c-loc" required minLength={2} maxLength={160} placeholder="Portugal, Lisboa" value={location} onChange={(e) => setLocation(e.target.value)} />
                  </div>
                </div>
              </Section>

              <Section n="Parte 2 de 3" title="Experiência em vendas">
                <div>
                  <span className="mb-2 block text-[15px] font-medium">Já trabalhaste com vendas antes?</span>
                  <Chips options={SALES_EXPERIENCE} value={experience} onChange={setExperience} />
                </div>
                <LongAnswer
                  id="c-sale"
                  question="Conta-nos uma venda que te marcou. O que aprendeste com ela?"
                  placeholder="O que vendias, como foi a conversa, o que fez o cliente decidir…"
                  value={memorableSale}
                  onChange={setMemorableSale}
                />
                <LongAnswer
                  id="c-pressure"
                  question="Como lidas com pressão e com metas semanais?"
                  placeholder="Dá um exemplo concreto, se tiveres."
                  value={pressure}
                  onChange={setPressure}
                />
                <div>
                  <span className="mb-2 block text-[15px] font-medium">
                    Quantas horas por dia consegues dedicar 100% a ser closer?
                  </span>
                  <Chips options={HOURS_PER_DAY} value={hours} onChange={setHours} />
                </div>
              </Section>

              <Section n="Parte 3 de 3" title="Mentalidade" hint="Aqui não há respostas certas. Queremos conhecer-te.">
                <div>
                  <span className="mb-2 block text-[15px] font-medium">
                    Destes valores do MM Club, qual te representa mais hoje?
                  </span>
                  <Chips options={MM_VALUES} value={valueStrong} onChange={setValueStrong} />
                </div>
                <div>
                  <span className="mb-2 block text-[15px] font-medium">E qual precisas mais de desenvolver?</span>
                  <Chips
                    options={MM_VALUES}
                    value={valueGrow}
                    onChange={setValueGrow}
                    disabled={(v) => v === valueStrong}
                  />
                </div>
                <LongAnswer
                  id="c-ambition"
                  question="O que significa, para ti, ter ambição a sério?"
                  placeholder="Escreve com as tuas palavras."
                  value={ambition}
                  onChange={setAmbition}
                />
                <LongAnswer
                  id="c-why"
                  question="Porque devemos escolher-te a ti e não outro candidato?"
                  placeholder="O que trazes para a equipa que mais ninguém traz?"
                  value={whyYou}
                  onChange={setWhyYou}
                />
              </Section>

              {/* Campo escondido contra spam: as pessoas não o veem, os robôs preenchem-no. */}
              <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label htmlFor="c-website">Website</label>
                <input id="c-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </div>

              {error && (
                <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                  {error}
                </p>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">
                  Ao enviar, aceitas que o MM Club use estes dados só para este recrutamento. Ver{" "}
                  <Link to="/privacidade" className="underline underline-offset-2">
                    Privacidade
                  </Link>
                  .
                </p>
                <button
                  type="submit"
                  disabled={status === "sending"}
                  className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-7 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60 sm:w-auto"
                >
                  {status === "sending" && <Loader2 className="h-4 w-4 animate-spin" />}
                  {status === "sending" ? "A enviar…" : "Enviar candidatura"}
                </button>
              </div>
            </form>
          )}
        </main>
      </div>
    </div>
  );
}
