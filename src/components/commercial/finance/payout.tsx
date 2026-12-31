import { useState } from "react";
import { Copy, ExternalLink, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { EDA_ID } from "@/lib/commercial/commission-terms";
import {
  emailPayment,
  finishReceipt,
  saveMyPayout,
  savePayoutFor,
  startReceipt,
} from "@/lib/commercial/payout.functions";
import {
  PAYOUT_INFO,
  PAYOUT_METHODS,
  RECEIPT_BUCKET,
  RECEIPT_MAX_BYTES,
  RECEIPT_TYPES,
  cleanAccount,
  type Payout,
  type PayoutMethod,
} from "@/lib/commercial/payout-rules";
import { FIELD, Field, FormDialog, cash, dayLabel, monthLabel, type FinanceMonth } from "./ui";
import { useFinanceAction } from "./use-finance-action";

/** Os dados para receber de uma pessoa, cada um com botão de copiar. */
export function PayoutBox({ payout, amount }: { payout: Payout; amount?: string }) {
  const info = PAYOUT_INFO[payout.method];
  const lines: [string, string, string][] = [
    ["Titular", payout.holder, payout.holder],
    [
      info.field,
      payout.account,
      payout.method === "iban" ? payout.account.replace(/\s/g, "") : payout.account,
    ],
    ...(payout.bank ? [["Banco", payout.bank, payout.bank] as [string, string, string]] : []),
    ...(amount
      ? [["Valor", amount, amount.replace(/[^\d,-]/g, "")] as [string, string, string]]
      : []),
  ];
  async function copy(name: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${name}: copiado.`);
    } catch {
      toast.error("Não foi possível copiar.");
    }
  }
  return (
    <div className="rounded-xl border border-border text-sm">
      <p className="border-b border-border px-3.5 py-2.5 font-medium">{info.label}</p>
      <dl className="divide-y divide-border">
        {lines.map(([name, shown, copied]) => (
          <div key={name} className="flex items-center gap-2 py-1 pl-3.5 pr-1">
            <div className="min-w-0 flex-1 py-1">
              <dt className="text-xs text-muted-foreground">{name}</dt>
              <dd className="break-words font-medium tabular-nums">{shown}</dd>
            </div>
            <button
              type="button"
              aria-label={`Copiar ${name}`}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={() => copy(name, copied)}
            >
              <Copy className="h-4 w-4" />
            </button>
          </div>
        ))}
      </dl>
      {payout.note && (
        <p className="border-t border-border px-3.5 py-2.5 text-[13px] text-muted-foreground">
          {payout.note}
        </p>
      )}
      <p className="border-t border-border px-3.5 py-2 text-xs text-muted-foreground">
        Atualizado a{" "}
        {dayLabel(
          new Date(payout.updatedAt).toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" }),
        )}
      </p>
    </div>
  );
}

/** A própria pessoa diz como quer receber; com `person`, é um sócio a preencher por ela. */
export function PayoutDialog({
  payout,
  person,
  onClose,
}: {
  payout: Payout | null;
  person?: { id: string; name: string };
  onClose: () => void;
}) {
  const { busy, run } = useFinanceAction();
  const [method, setMethod] = useState<PayoutMethod>(payout?.method ?? "iban");
  const [holder, setHolder] = useState(payout?.holder ?? person?.name ?? "");
  const [account, setAccount] = useState(payout?.account ?? "");
  const [bank, setBank] = useState(payout?.bank ?? "");
  const [note, setNote] = useState(payout?.note ?? "");
  const info = PAYOUT_INFO[method];
  async function save() {
    if (holder.trim().length < 2) return void toast.error("Falta o nome do titular.");
    const clean = cleanAccount(method, account);
    if ("error" in clean) return void toast.error(clean.error);
    const data = { method, holder, account, bank: method === "iban" ? bank : "", note };
    const saved = person
      ? await run(
          () => savePayoutFor({ data: { ...data, userId: person.id } }),
          `Dados de ${person.name} guardados.`,
        )
      : await run(() => saveMyPayout({ data }), "Os teus dados ficaram guardados.");
    if (saved) onClose();
  }
  return (
    <FormDialog
      title={person ? `Dados bancários de ${person.name}` : "Como queres receber"}
      description={
        person
          ? `Só os sócios e ${person.name} veem estes dados.`
          : "Só tu e os sócios veem estes dados."
      }
      busy={busy}
      onClose={onClose}
      onSubmit={save}
    >
      <Field label="Método">
        <select
          className={FIELD}
          value={method}
          onChange={(e) => {
            const next = e.target.value as PayoutMethod;
            setMethod(next);
            setAccount(next === payout?.method ? payout.account : "");
          }}
        >
          {PAYOUT_METHODS.map((m) => (
            <option key={m} value={m}>
              {PAYOUT_INFO[m].label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Nome do titular">
        <input
          className={FIELD}
          autoComplete={person ? "off" : "name"}
          maxLength={120}
          value={holder}
          onChange={(e) => setHolder(e.target.value)}
        />
      </Field>
      <Field label={info.field}>
        <input
          className={FIELD}
          autoComplete="off"
          inputMode={method === "mbway" ? "tel" : method === "paypal" ? "email" : "text"}
          maxLength={200}
          placeholder={info.example}
          value={account}
          onChange={(e) => setAccount(e.target.value)}
        />
      </Field>
      {method === "iban" && (
        <Field label="Banco e BIC/SWIFT (opcional)">
          <input
            className={FIELD}
            maxLength={120}
            value={bank}
            onChange={(e) => setBank(e.target.value)}
          />
        </Field>
      )}
      <Field label="Nota (opcional)">
        <input
          className={FIELD}
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

/** Devolve o erro a mostrar, ou null se o ficheiro serve. */
function receiptError(file: File): string | null {
  if (!(file.type in RECEIPT_TYPES)) return "Usa um PDF ou uma imagem (JPG, PNG ou WebP).";
  return file.size > RECEIPT_MAX_BYTES ? "O ficheiro passa dos 10 MB." : null;
}
export async function sendReceipt(file: File, of: { monthKey: string; userId: string }) {
  const { path, token } = await startReceipt({ data: { ...of, type: file.type } });
  const { error } = await supabase.storage
    .from(RECEIPT_BUCKET)
    .uploadToSignedUrl(path, token, file, { contentType: file.type });
  if (error) throw new Error("Não foi possível carregar o comprovativo. Tenta outra vez.");
  await finishReceipt({ data: { ...of, path, name: file.name.slice(-200) } });
}

/** Envia o email do pagamento. Uma mensagem de erro que diz sempre que o pagamento não se perdeu. */
export async function sendEmailTo(
  person: { id: string; name: string },
  monthKey: string,
  again = false,
) {
  try {
    await emailPayment({ data: { monthKey, userId: person.id, again } });
  } catch (e) {
    const why = e instanceof Error ? e.message : "";
    throw new Error(
      `O pagamento está marcado, mas o email a ${person.name} não foi enviado. ${why} Tenta outra vez em “Enviar email”.`,
    );
  }
}

/** Mostra a quem vai o email, de que mês, quanto e com quê, antes de o enviar. */
export function EmailDialog({
  d,
  people,
  onClose,
}: {
  d: FinanceMonth;
  people: FinanceMonth["rows"];
  onClose: () => void;
}) {
  const { busy, run } = useFinanceAction();
  const month = monthLabel(d.monthKey).toLocaleLowerCase("pt");
  const one = people.length === 1;
  async function send() {
    const done = await run(
      async () => {
        const failed: string[] = [];
        for (const p of people)
          try {
            await sendEmailTo(p, d.monthKey, Boolean(d.emails[p.id]));
          } catch (e) {
            if (one) throw e;
            failed.push(p.name);
          }
        if (failed.length)
          throw new Error(
            `Não foi enviado a: ${failed.join(", ")}.${failed.length < people.length ? " Os outros emails seguiram." : ""} Tenta outra vez.`,
          );
      },
      one ? `Email enviado a ${people[0].name}.` : `${people.length} emails enviados.`,
    );
    if (done || !one) onClose();
  }
  return (
    <FormDialog
      title={one ? `Enviar email a ${people[0].name}?` : `Enviar email a ${people.length} pessoas?`}
      description={`Pagamento de ${month}. Cada pessoa recebe só o que é seu: o total pago, o comprovativo e o PDF com as vendas e as percentagens.`}
      submit={one ? "Enviar email" : `Enviar ${people.length} emails`}
      working="A enviar…"
      busy={busy}
      onClose={onClose}
      onSubmit={send}
    >
      <ul className="divide-y divide-border rounded-xl border border-border text-sm">
        {people.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 px-3.5 py-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{p.name}</p>
              <p className="text-xs text-muted-foreground">
                {d.receipts[p.id] ? "Com comprovativo" : "Sem comprovativo: segue só o PDF"}
              </p>
              {p.changedCents !== 0 && (
                <p className="text-xs text-destructive">
                  As contas mudaram {p.changedCents > 0 ? "+" : ""}
                  {cash(p.changedCents)} depois do pagamento. O PDF explica isso.
                </p>
              )}
            </div>
            <span className="shrink-0 font-semibold tabular-nums">{cash(p.totalCents)}</span>
          </li>
        ))}
      </ul>
    </FormDialog>
  );
}

export function ReceiptInput({
  file,
  onChange,
}: {
  file: File | null;
  onChange: (f: File | null) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border px-3.5 py-3 text-sm focus-within:border-primary hover:border-primary">
      <Upload className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{file?.name ?? "Escolher comprovativo"}</span>
        <span className="block text-xs text-muted-foreground">PDF ou imagem, até 10 MB</span>
      </span>
      <input
        type="file"
        className="sr-only"
        accept={Object.keys(RECEIPT_TYPES).join(",")}
        onChange={(e) => {
          const next = e.target.files?.[0] ?? null;
          e.target.value = "";
          if (!next) return;
          const error = receiptError(next);
          if (error) return void toast.error(error);
          onChange(next);
        }}
      />
    </label>
  );
}

/** Juntar ou trocar o comprovativo de um pagamento já marcado. */
export function ReceiptDialog({
  person,
  monthKey,
  replacing,
  onClose,
}: {
  person: { id: string; name: string };
  monthKey: string;
  replacing: boolean;
  onClose: () => void;
}) {
  const { busy, run } = useFinanceAction();
  const [file, setFile] = useState<File | null>(null);
  async function save() {
    if (!file) return void toast.error("Escolhe o ficheiro.");
    if (
      await run(() => sendReceipt(file, { monthKey, userId: person.id }), "Comprovativo guardado.")
    ) {
      onClose();
      if (person.id !== EDA_ID)
        await run(() => sendEmailTo(person, monthKey), `Email enviado a ${person.name}.`);
    }
  }
  return (
    <FormDialog
      title={replacing ? "Trocar comprovativo" : "Adicionar comprovativo"}
      description={
        person.id === EDA_ID
          ? "Fica guardado neste pagamento."
          : `${person.name} recebe-o por email, com o PDF das contas, e pode abri-lo no seu Financeiro.`
      }
      busy={busy}
      onClose={onClose}
      onSubmit={save}
    >
      <ReceiptInput file={file} onChange={setFile} />
    </FormDialog>
  );
}

export function ReceiptLink({ url, className }: { url: string; className?: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className={className}>
      <ExternalLink className="h-3 w-3" /> Comprovativo
    </a>
  );
}
