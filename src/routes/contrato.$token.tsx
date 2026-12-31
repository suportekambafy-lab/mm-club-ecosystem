import { useState, type FormEvent, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download } from "lucide-react";
import { MMLogo } from "@/components/mm/logo";
import { Accent, LIGHT, NAVY } from "@/components/landing/programs-landing";
import { useNavyChrome } from "@/components/landing/navy-chrome";
import { authButtonClass } from "@/components/landing/auth-shell";
import { ContractDocument } from "@/components/contract/contract-document";
import { SignaturePad } from "@/components/contract/signature-pad";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ACCESS_LABEL,
  SAMPLE_TOKEN,
  priceLabel,
  signerSchema,
  type Signature,
} from "@/lib/contract/contract-rules";
import { contractHighlights } from "@/lib/contract/contract-text";
import {
  downloadContract,
  downloadSampleContract,
  getContract,
  submitContract,
} from "@/lib/contract/contract.functions";
import { savePdf } from "@/lib/contract/save-file";

export const Route = createFileRoute("/contrato/$token")({
  head: () => ({
    meta: [
      { title: "Assinar contrato | MM Club" },
      { name: "description", content: "Lê e assina o teu contrato com o MM Club." },
      { property: "og:title", content: "O teu contrato com o MM Club" },
      { property: "og:description", content: "Falta só a tua assinatura. Demora 1 minuto." },
      { name: "robots", content: "noindex,nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ContractPage,
});

type Open = Extract<Awaited<ReturnType<typeof getContract>>, { found: true }>;
const field =
  "mt-1.5 w-full rounded-[6px] border border-[oklch(0.24_0.05_245/0.22)] bg-white px-4 py-3.5 text-base outline-none transition focus:border-primary focus:ring-1 focus:ring-primary aria-[invalid=true]:border-destructive";
const errorText = (e: unknown) =>
  e instanceof Error && !e.message.startsWith("[")
    ? e.message
    : "Não foi possível concluir. Verifica os dados e tenta outra vez.";

function Shell({ children }: { children: ReactNode }) {
  useNavyChrome();
  return (
    <div style={LIGHT} className="min-h-screen bg-background text-foreground">
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@1&display=swap"
      />
      <header
        style={NAVY}
        className="flex justify-center border-b-[3px] border-b-[oklch(0.68_0.08_72)] bg-background px-5 py-5 text-foreground"
      >
        <MMLogo size={34} gold />
      </header>
      <main className="mx-auto w-full max-w-xl px-5 py-10 sm:py-14">{children}</main>
    </div>
  );
}
const Title = ({ children }: { children: ReactNode }) => (
  <h1 className="font-display text-[2rem] leading-[1.1] tracking-tight sm:text-[2.6rem]">
    {children}
  </h1>
);
function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Shell>
      <Title>{title}</Title>
      <p className="mt-4 text-base text-muted-foreground">{children}</p>
    </Shell>
  );
}

function ContractPage() {
  const { token } = Route.useParams();
  const qc = useQueryClient();
  const [done, setDone] = useState<{
    email: string;
    emailed: boolean;
    signature: Signature;
    name: string;
  } | null>(null);
  const q = useQuery({
    queryKey: ["contract", token],
    queryFn: () => getContract({ data: { token } }),
    retry: 1,
    // Enquanto a pessoa assina, a página não pode mudar por baixo dela.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  if (q.isLoading)
    return (
      <Shell>
        <div role="status" aria-label="A abrir o contrato" className="space-y-4">
          <div className="h-10 w-4/5 animate-pulse rounded bg-surface-2" />
          <div className="h-44 animate-pulse rounded bg-surface-1" />
        </div>
      </Shell>
    );
  if (q.isError)
    return (
      <Notice title="Não foi possível abrir">
        Verifica a tua ligação à internet e recarrega a página.
      </Notice>
    );
  if (!q.data?.found)
    return (
      <Notice title="Este link não é válido">
        Confirma se abriste o link completo ou pede um novo à pessoa que te atendeu.
      </Notice>
    );
  const contract = q.data;
  if (done || contract.signed) return <Signed token={token} contract={contract} done={done} />;
  return (
    <SignForm
      token={token}
      contract={contract}
      onReload={() => void qc.invalidateQueries({ queryKey: ["contract", token] })}
      onSigned={setDone}
    />
  );
}

function SignForm({
  token,
  contract,
  onSigned,
  onReload,
}: {
  token: string;
  contract: Open;
  onSigned: (d: { email: string; emailed: boolean; signature: Signature; name: string }) => void;
  onReload: () => void;
}) {
  const [name, setName] = useState(contract.name);
  const [email, setEmail] = useState(contract.email);
  const [reading, setReading] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [immediate, setImmediate] = useState(false);
  const [signature, setSignature] = useState<Signature | null>(null);
  const [tried, setTried] = useState(false);
  const signer = signerSchema.safeParse({ name, email });
  const wrong = signer.success ? {} : signer.error.flatten().fieldErrors;
  const missing = !signer.success
    ? (wrong.name?.[0] ?? wrong.email?.[0])
    : !accepted || !immediate
      ? "Marca as duas confirmações."
      : !signature
        ? "Falta a tua assinatura."
        : null;
  const send = useMutation({
    mutationFn: async () => {
      const who = signer.data!;
      const r = await submitContract({
        data: {
          token,
          version: contract.version,
          accepted: true,
          immediateAccess: true,
          signature: signature!,
          ...who,
        },
      });
      return { ...r, ...who, signature: signature! };
    },
    onSuccess: (r) => {
      onSigned(r);
      window.scrollTo({ top: 0 });
    },
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!missing && !send.isPending) send.mutate();
  }
  const { terms } = contract;
  return (
    <Shell>
      {token === SAMPLE_TOKEN && (
        <p className="mb-8 border-l-2 border-primary bg-surface-1 px-4 py-3 text-sm">
          Isto é um exemplo. Podes assinar à vontade: nada fica guardado e nenhum email é enviado.
        </p>
      )}
      <Title>
        Falta só a tua <Accent>assinatura.</Accent>
      </Title>
      <p className="mt-4 text-base text-muted-foreground">
        Confirma os teus dados, lê o contrato e assina no ecrã. A cópia assinada segue para o teu
        email.
      </p>

      <form onSubmit={submit} noValidate className="mt-9 space-y-6">
        <label className="block text-sm font-semibold">
          Nome completo
          <input
            name="name"
            autoComplete="name"
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={tried && Boolean(wrong.name)}
            className={field}
          />
          {tried && wrong.name && (
            <span className="mt-1.5 block text-sm font-normal text-destructive">
              {wrong.name[0]}
            </span>
          )}
        </label>
        <label className="block text-sm font-semibold">
          Email para receberes a cópia
          <input
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={tried && Boolean(wrong.email)}
            className={field}
          />
          {tried && wrong.email && (
            <span className="mt-1.5 block text-sm font-normal text-destructive">
              {wrong.email[0]}
            </span>
          )}
        </label>

        <section aria-label="Resumo do contrato" className="border-t border-border pt-6">
          <h2 className="font-sans text-lg font-bold tracking-tight [overflow-wrap:anywhere]">
            {terms.product}
          </h2>
          <dl className="mt-3 divide-y divide-border border-y border-border text-[15px]">
            {[
              ["Valor total", priceLabel(terms)],
              ["Acesso", ACCESS_LABEL[terms.access]],
              ["Contrato", contract.code],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-muted-foreground">{k}</dt>
                <dd className="text-right font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <ul className="mt-5 space-y-2.5 text-[15px] leading-relaxed">
            {contractHighlights(terms).map((h) => (
              <li key={h} className="relative pl-5">
                <span
                  aria-hidden
                  className="absolute left-0 top-[0.65em] h-1.5 w-1.5 rounded-full bg-primary"
                />
                {h}
              </li>
            ))}
          </ul>
          <button
            type="button"
            aria-expanded={reading}
            aria-controls="contrato-completo"
            onClick={() => setReading(!reading)}
            className="mt-3 py-2 text-[15px] font-semibold underline decoration-primary decoration-2 underline-offset-4"
          >
            {reading ? "Fechar o contrato completo" : "Ler o contrato completo"}
          </button>
          {reading && (
            <div
              id="contrato-completo"
              tabIndex={0}
              role="region"
              aria-label="Contrato completo"
              className="mt-3 max-h-[70vh] overflow-y-auto border border-border px-4 py-5 sm:px-6"
            >
              <ContractDocument doc={contract.doc} terms={terms} name={name} email={email} />
            </div>
          )}
        </section>

        <fieldset className="space-y-1 border-t border-border pt-4">
          <legend className="sr-only">Confirmações</legend>
          <Confirm checked={accepted} onChange={setAccepted} wrong={tried && !accepted}>
            Li e aceito o contrato e as Regras da Comunidade.
          </Confirm>
          <Confirm checked={immediate} onChange={setImmediate} wrong={tried && !immediate}>
            Quero acesso imediato e sei que perco o direito de desistir em 14 dias assim que começar
            a usar os conteúdos.
          </Confirm>
        </fieldset>

        <SignaturePad onChange={setSignature} />

        <div>
          {send.isError ? (
            <div
              role="alert"
              className="mb-4 border-l-2 border-destructive bg-destructive/5 px-4 py-3 text-sm"
            >
              {errorText(send.error)}
              {/recarrega/i.test(errorText(send.error)) && (
                <button type="button" onClick={onReload} className="ml-2 font-semibold underline">
                  Recarregar
                </button>
              )}
            </div>
          ) : (
            tried &&
            missing && (
              <p role="alert" className="mb-3 text-sm text-destructive">
                {missing}
              </p>
            )
          )}
          <button
            type="submit"
            disabled={send.isPending}
            className={`${authButtonClass} py-4 text-base`}
          >
            {send.isPending ? "A assinar…" : "Assinar contrato"}
          </button>
          <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
            Guardamos a data, a hora, o endereço IP e o aparelho como prova da assinatura.
          </p>
        </div>
      </form>
    </Shell>
  );
}

function Confirm({
  checked,
  onChange,
  wrong,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  wrong: boolean;
  children: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-2.5 text-[15px] leading-snug">
      <Checkbox
        checked={checked}
        onCheckedChange={(v) => onChange(v === true)}
        aria-invalid={wrong}
        className={`mt-px h-5 w-5 ${wrong ? "border-destructive" : "border-foreground/50"}`}
      />
      <span>{children}</span>
    </label>
  );
}

function Signed({
  token,
  contract,
  done,
}: {
  token: string;
  contract: Open;
  done: { email: string; emailed: boolean; signature: Signature; name: string } | null;
}) {
  const sample = token === SAMPLE_TOKEN;
  const pdf = useMutation({
    mutationFn: () =>
      sample && done
        ? downloadSampleContract({
            data: { name: done.name, email: done.email, signature: done.signature },
          })
        : downloadContract({ data: { token } }),
    onSuccess: savePdf,
  });
  const email = done?.email ?? contract.email;
  const emailed = done ? done.emailed : contract.signed?.emailed;
  return (
    <Shell>
      <span className="grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground">
        <Check className="h-6 w-6" strokeWidth={2.6} />
      </span>
      <div className="mt-6">
        <Title>
          Contrato <Accent>assinado.</Accent>
        </Title>
      </div>
      <p className="mt-4 text-base text-muted-foreground [overflow-wrap:anywhere]">
        {sample ? (
          "Num contrato verdadeiro, a cópia seguia agora para o email. Aqui podes abrir o PDF de exemplo."
        ) : emailed ? (
          <>
            Enviámos a tua cópia para <b className="text-foreground">{email}</b>. Se não a vires
            dentro de uns minutos, procura no spam.
          </>
        ) : (
          "A tua assinatura está guardada, mas o email com a cópia ainda não saiu. Descarrega-a aqui; a equipa também a pode enviar outra vez."
        )}
      </p>
      <button
        type="button"
        onClick={() => pdf.mutate()}
        disabled={pdf.isPending}
        className={`${authButtonClass} mt-8 py-4 text-base sm:w-auto`}
      >
        <Download className="h-4 w-4" />
        {pdf.isPending ? "A preparar…" : "Descarregar o contrato"}
      </button>
      {pdf.isError && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {errorText(pdf.error)}
        </p>
      )}
      <p className="mt-8 border-t border-border pt-4 text-sm text-muted-foreground">
        Contrato {contract.code}. Dúvidas? Escreve para{" "}
        <a
          href="mailto:geral@mmclub.pt"
          className="font-medium text-foreground underline underline-offset-2"
        >
          geral@mmclub.pt
        </a>
        .
      </p>
    </Shell>
  );
}
