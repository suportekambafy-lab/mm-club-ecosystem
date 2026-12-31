import { ACCESS_LABEL, priceLabel, type ContractTerms } from "@/lib/contract/contract-rules";
import { COMPANY, type ContractDoc } from "@/lib/contract/contract-text";
import { VICTOR_SIGNATURE } from "@/lib/contract/victor-signature";

/** O contrato por extenso, para ler antes de assinar. O PDF usa o mesmo texto. */
export function ContractDocument({
  doc,
  terms,
  name,
  email,
}: {
  doc: ContractDoc;
  terms: ContractTerms;
  name: string;
  email: string;
}) {
  const who =
    [name.trim(), email.trim()].filter(Boolean).join(", ") || "Os dados que escreveres ao assinar";
  return (
    <div className="space-y-7 text-[15px] leading-relaxed">
      <p>{doc.intro}</p>
      <dl className="space-y-3 border-l-2 border-primary bg-surface-1 px-4 py-4">
        {[
          ["Aluno", who],
          [
            "MM Club",
            `${COMPANY.name}, ${COMPANY.detail}, que opera o MM Club, representada por ${COMPANY.representative}. Contacto: ${COMPANY.email}`,
          ],
          ["Oferta", terms.product],
          ["Valor total", priceLabel(terms)],
          ["Acesso", ACCESS_LABEL[terms.access]],
        ].map(([k, v]) => (
          <div key={k} className="sm:grid sm:grid-cols-[7rem_1fr]">
            <dt className="font-semibold">{k}</dt>
            <dd className="[overflow-wrap:anywhere]">{v}</dd>
          </div>
        ))}
      </dl>
      {doc.sections.map((s) => (
        <section key={s.title}>
          <h3 className="font-sans text-lg font-bold tracking-tight">{s.title}</h3>
          <div className="mt-2 space-y-2.5">
            {s.items.map((it, i) => (
              <p key={i} className={it.n || it.bullet ? "relative pl-9" : ""}>
                {it.n && <b className="absolute left-0 text-[oklch(0.52_0.08_72)]">{it.n}</b>}
                {it.bullet && (
                  <span
                    aria-hidden
                    className="absolute left-4 top-[0.65em] h-1 w-1 rounded-full bg-primary"
                  />
                )}
                {it.lead && <b>{it.lead} </b>}
                {it.text}
              </p>
            ))}
          </div>
        </section>
      ))}
      <div className="max-w-64">
        <VictorSignature className="h-16 text-foreground" />
        <p className="mt-1 border-t border-foreground pt-2 font-semibold">
          {COMPANY.representative}
        </p>
        <p className="text-sm text-muted-foreground">Pelo MM Club ({COMPANY.name})</p>
      </div>
    </div>
  );
}

export function VictorSignature({ className }: { className?: string }) {
  return (
    <svg
      role="img"
      aria-label="Assinatura de Victor Muabi"
      viewBox={`0 0 ${VICTOR_SIGNATURE.width} ${VICTOR_SIGNATURE.height}`}
      className={className}
      fill="currentColor"
    >
      <path d={VICTOR_SIGNATURE.path} />
    </svg>
  );
}
