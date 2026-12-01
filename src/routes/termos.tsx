import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { MMLogo } from "@/components/mm/logo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/termos")({
  head: () => ({
    meta: [
      { title: "Contrato de Adesão ao MM Club | Termos e Políticas" },
      {
        name: "description",
        content:
          "Contrato de adesão ao MM Club: regras da comunidade, acesso, conteúdos digitais, política de reembolso de 14 dias, responsabilidade e lei aplicável.",
      },
    ],
  }),
  component: TermsPage,
});

const UPDATED_AT = "1 de dezembro de 2026";
const SUPPORT_EMAIL = "geral@mmclub.pt";

const Mail = () => (
  <a className="font-medium text-foreground underline underline-offset-2" href={`mailto:${SUPPORT_EMAIL}`}>
    {SUPPORT_EMAIL}
  </a>
);

type Section = { id: string; nav: string; title: string; body: ReactNode };

const SECTIONS: Section[] = [
  {
    id: "regras",
    nav: "Regras da Comunidade MM Club",
    title: "Regras da Comunidade MM Club",
    body: (
      <>
        <p>
          Antes das cláusulas do contrato, ficam aqui as regras de convivência do MM Club. Aplicam-se a todos
          os membros desde o primeiro dia de acesso: nas aulas, nas lives, nas ferramentas, na área de membro e
          em qualquer canal da comunidade.
        </p>
        <ol className="list-none space-y-3">
          <li>
            <strong>1. O acesso é teu e só teu.</strong> A conta é pessoal e intransmissível. Não podes
            partilhar o email, a palavra-passe ou o acesso com ninguém. O MM Club regista a data, a hora e os
            conteúdos abertos em cada conta.
          </li>
          <li>
            <strong>2. Os conteúdos estão protegidos.</strong> Aulas, lives, materiais, templates, ferramentas
            e restantes conteúdos pertencem ao MM Club. Não é permitido gravar, descarregar, copiar, distribuir,
            revender ou usar esses conteúdos para criar um curso, produto ou serviço concorrente.
          </li>
          <li>
            <strong>3. Respeito acima de tudo.</strong> Não são aceites insultos, ameaças, assédio ou
            discriminação contra membros, convidados ou pessoas da equipa.
          </li>
          <li>
            <strong>4. O que é partilhado no clube fica no clube.</strong> Não podes divulgar fora dos canais do
            MM Club capturas de ecrã, áudios, vídeos, documentos ou conversas internas.
          </li>
          <li>
            <strong>5. Sem vendas nem spam.</strong> Não podes promover ou vender produtos ou serviços, teus ou
            de terceiros, sem autorização escrita do MM Club. Também não são permitidos spam, correntes ou
            conteúdos ilegais.
          </li>
          <li>
            <strong>6. Informação verdadeira.</strong> Não podes publicar informação falsa ou enganosa sobre o
            MM Club, os seus membros ou a sua equipa.
          </li>
          <li>
            <strong>7. Canal oficial.</strong> Dúvidas, reclamações e pedidos sobre o contrato, pagamentos ou
            conteúdos são tratados apenas pelo suporte oficial, através de <Mail />, e não nos grupos da
            comunidade. Respondemos no prazo máximo de 5 dias úteis.
          </li>
          <li>
            <strong>8. Consequências.</strong> O incumprimento destas regras pode levar a aviso, suspensão ou
            remoção definitiva da comunidade, sem direito a reembolso. A partilha de acesso ou o uso indevido de
            conteúdos leva ao cancelamento imediato de todos os acessos, sem reembolso, e o membro responde pelos
            danos que causar.
          </li>
        </ol>
      </>
    ),
  },
  {
    id: "partes",
    nav: "Partes",
    title: "Partes",
    body: (
      <ul className="list-none space-y-3">
        <li>
          <strong>Contratante</strong> (&ldquo;Membro&rdquo; ou &ldquo;Aluno&rdquo;): a pessoa que compra o acesso
          ao MM Club, identificada pelos dados indicados no momento da compra.
        </li>
        <li>
          <strong>Contratada</strong> (&ldquo;MM Club&rdquo;): <strong>Kambafy, LLC</strong>, sociedade de
          responsabilidade limitada registada no Wyoming (EUA), EIN 38-4416614, com morada em 7345 W Sand Lake Rd,
          Ste 210, Office 1331, Orlando, FL 32819, United States, que opera o MM Club e é contactável através de{" "}
          <Mail />.
        </li>
      </ul>
    ),
  },
  {
    id: "s1",
    nav: "Cláusula 1 – Objeto",
    title: "Cláusula 1 – Objeto",
    body: (
      <ol className="list-none space-y-3">
        <li>
          <strong>1.1</strong> Este contrato regula a adesão ao MM Club, que dá acesso a conteúdos e serviços
          digitais disponibilizados exclusivamente por via eletrónica, tal como descritos na página de venda ou no
          link de pagamento da oferta escolhida.
        </li>
        <li>
          <strong>1.2</strong> Conforme a oferta, o acesso pode incluir: aulas e cursos na Academia, lives e
          respetivas gravações, a comunidade de membros, ferramentas e o MM Studio, templates e créditos para as
          ferramentas de inteligência artificial.
        </li>
        <li>
          <strong>1.3</strong> O acesso tem a duração de <strong>6 meses</strong>, salvo se a oferta escolhida
          indicar outro prazo no momento da compra. O período conta a partir da data em que o pagamento é
          confirmado.
        </li>
        <li>
          <strong>1.4</strong> O valor total contratado é o preço total da oferta escolhida, quer seja pago de uma
          só vez, quer em prestações.
        </li>
        <li>
          <strong>1.5</strong> No fim do período de acesso, o acesso aos conteúdos e à comunidade termina
          automaticamente, sem aviso prévio, salvo renovação acordada com o MM Club.
        </li>
      </ol>
    ),
  },
  {
    id: "s2",
    nav: "Cláusula 2 – Natureza do produto e disponibilização imediata",
    title: "Cláusula 2 – Natureza do produto e disponibilização imediata",
    body: (
      <ol className="list-none space-y-3">
        <li>
          <strong>2.1</strong> O Membro reconhece que compra conteúdo digital, sem suporte material, e pede
          expressamente que o acesso seja disponibilizado de imediato, antes de terminar o prazo de 14 dias para
          exercer o direito de livre resolução, nos termos da alínea m) do n.º 1 do artigo 17.º do Decreto-Lei
          n.º 24/2014, de 14 de fevereiro.
        </li>
        <li>
          <strong>2.2</strong> Ao dar esse consentimento no momento da compra, o Membro reconhece que perde o
          direito de livre resolução a partir do momento em que começa a usar o conteúdo, ou seja, quando abre ou
          reproduz qualquer parte de uma aula, live, material ou ferramenta.
        </li>
        <li>
          <strong>2.3</strong> Este consentimento é dado no momento da compra, ao marcar a caixa de aceitação
          antes do pagamento. Estes termos ficam sempre disponíveis em mmclub.pt/termos.
        </li>
      </ol>
    ),
  },
  {
    id: "s3",
    nav: "Cláusula 3 – Política de reembolso",
    title: "Cláusula 3 – Política de reembolso",
    body: (
      <ol className="list-none space-y-3">
        <li>
          <strong>3.1</strong> O Membro pode desistir da compra e pedir o reembolso no prazo de{" "}
          <strong>14 dias seguidos</strong> a contar da data da compra, desde que{" "}
          <strong>não tenha consumido nenhum conteúdo</strong>.
        </li>
        <li>
          <strong>3.2</strong> Considera-se que houve consumo, e o direito ao reembolso perde-se
          automaticamente, quando o Membro usa o conteúdo digital de qualquer forma, por mínima que seja, mesmo
          0,01% de uma aula. Conta como consumo: abrir ou reproduzir qualquer aula, módulo, live ou gravação;
          descarregar qualquer material ou template; usar qualquer ferramenta ou crédito do MM Studio; ou
          participar na comunidade. O registo de atividade da plataforma serve de prova.
        </li>
        <li>
          <strong>3.3</strong> O pedido de reembolso é feito por escrito para <Mail />, com o nome e o email
          usados na compra.
        </li>
        <li>
          <strong>3.4</strong> Quando aprovado, o reembolso é feito pelo mesmo meio de pagamento usado na compra,
          no prazo máximo de 14 dias, e normalmente entre 5 e 10 dias úteis. Nas compras pagas com Klarna, o
          reembolso segue também as regras da Klarna.
        </li>
        <li>
          <strong>3.5</strong> Não são aceites pedidos feitos depois dos 14 dias, nem depois do primeiro consumo
          de qualquer conteúdo.
        </li>
        <li>
          <strong>3.6</strong> Qualquer reembolso que o MM Club conceda fora destas condições é excecional, não
          cria precedente e não obriga o MM Club em casos futuros.
        </li>
      </ol>
    ),
  },
  {
    id: "s4",
    nav: "Cláusula 4 – Cancelamento e pagamentos em prestações",
    title: "Cláusula 4 – Cancelamento e pagamentos em prestações",
    body: (
      <ol className="list-none space-y-3">
        <li>
          <strong>4.1</strong> O Membro pode pedir o cancelamento a qualquer momento, por escrito, para <Mail />.
        </li>
        <li>
          <strong>4.2</strong> Fora do caso previsto na Cláusula 3, o cancelamento não dá direito a reembolso dos
          valores já pagos. Nas ofertas com renovação, o cancelamento impede cobranças futuras e o acesso
          mantém-se até ao fim do período já pago.
        </li>
        <li>
          <strong>4.3</strong> Se o cancelamento for pedido antes de o plano de pagamento em prestações estar
          totalmente pago, o Membro aceita pagar uma compensação de <strong>50% do valor que falta pagar</strong>.
          Depois desse pagamento, o MM Club anula as prestações restantes, retira o acesso aos conteúdos e à
          comunidade, e o contrato termina.
        </li>
        <li>
          <strong>4.4</strong> O pagamento em prestações é apenas uma facilidade e não altera o valor total
          contratado. Se uma prestação não for paga na data prevista, o MM Club pode suspender o acesso até a
          situação ficar regularizada e exigir o valor em falta.
        </li>
        <li>
          <strong>4.5</strong> Nos pagamentos feitos com Klarna, as prestações são devidas à Klarna, nos termos
          do contrato que o Membro celebra diretamente com ela.
        </li>
        <li>
          <strong>4.6</strong> O MM Club pode cancelar o contrato com efeito imediato em caso de incumprimento
          grave das Regras da Comunidade.
        </li>
      </ol>
    ),
  },
  {
    id: "s5",
    nav: "Cláusula 5 – Responsabilidade e limitação de garantias",
    title: "Cláusula 5 – Responsabilidade e limitação de garantias",
    body: (
      <ol className="list-none space-y-3">
        <li>
          <strong>5.1</strong> O MM Club compromete-se a disponibilizar os conteúdos tal como descritos na oferta,
          mas não garante resultados. Os resultados dependem do empenho, da aplicação e da dedicação de cada
          Membro.
        </li>
        <li>
          <strong>5.2</strong> Os conteúdos têm fim educativo. O MM Club não presta aconselhamento financeiro,
          jurídico ou fiscal e não é responsável por ganhos esperados, resultados financeiros ou sucesso
          profissional.
        </li>
        <li>
          <strong>5.3</strong> As ferramentas de inteligência artificial geram resultados automáticos. O Membro é
          responsável por rever e pela forma como usa o que cria com elas, incluindo imagens, vídeos e textos.
        </li>
        <li>
          <strong>5.4</strong> Este contrato respeita o Decreto-Lei n.º 84/2021, de 18 de outubro, sobre a
          conformidade dos conteúdos e serviços digitais. O MM Club responde pela entrega correta do que foi
          contratado. A ausência de resultados não é falta de conformidade.
        </li>
        <li>
          <strong>5.5</strong> O MM Club esforça-se por manter a plataforma disponível, mas podem ocorrer
          interrupções para manutenção ou por motivos alheios ao seu controlo.
        </li>
      </ol>
    ),
  },
  {
    id: "s6",
    nav: "Cláusula 6 – Proteção contra danos e litígios",
    title: "Cláusula 6 – Proteção contra danos e litígios",
    body: (
      <ol className="list-none space-y-3">
        <li>
          <strong>6.1</strong> As partes agem de boa-fé. Qualquer reclamação deve ser enviada primeiro ao suporte
          oficial, através de <Mail />, para tentar uma solução amigável.
        </li>
        <li>
          <strong>6.2</strong> Se o Membro não cumprir este contrato ou as Regras da Comunidade, responde
          civilmente pelos prejuízos que causar ao MM Club, incluindo custos de cobrança e despesas judiciais,
          nos termos da lei.
        </li>
      </ol>
    ),
  },
  {
    id: "s7",
    nav: "Cláusula 7 – Aceitação e consentimento expresso",
    title: "Cláusula 7 – Aceitação e consentimento expresso",
    body: (
      <>
        <p>Ao concluir a compra, o Membro declara, de forma livre, informada e expressa, que:</p>
        <ul className="list-disc space-y-2 pl-6">
          <li>leu, compreendeu e aceita todas as cláusulas deste contrato e as Regras da Comunidade;</li>
          <li>sabe que está a comprar um produto digital;</li>
          <li>
            pede o acesso imediato aos conteúdos e reconhece que perde o direito de livre resolução de 14 dias
            assim que começar a usá-los;
          </li>
          <li>aceita a política de reembolso da Cláusula 3 e a compensação de 50% em caso de cancelamento antecipado de um plano em prestações (Cláusula 4);</li>
          <li>sabe que o acesso dura 6 meses, salvo outro prazo indicado na oferta, e conhece o que está incluído;</li>
          <li>
            autoriza, sem qualquer pagamento, o uso da sua imagem e voz quando participar em lives ou encontros
            gravados, apenas para fins institucionais e educativos do MM Club, podendo opor-se por escrito a
            qualquer momento;
          </li>
          <li>
            aceita que o MM Club trate os seus dados pessoais para cumprir este contrato, nos termos do RGPD e da{" "}
            <Link to="/privacidade" className="font-medium text-foreground underline underline-offset-2">
              Política de Privacidade
            </Link>
            ;
          </li>
          <li>assume total responsabilidade pela forma como usa os conteúdos e as ferramentas.</li>
        </ul>
      </>
    ),
  },
  {
    id: "s8",
    nav: "Cláusula 8 – Foro e lei aplicável",
    title: "Cláusula 8 – Foro e lei aplicável",
    body: (
      <ol className="list-none space-y-3">
        <li>
          <strong>8.1</strong> Este contrato rege-se pela lei portuguesa.
        </li>
        <li>
          <strong>8.2</strong> Para qualquer litígio são competentes os tribunais portugueses, sem prejuízo das
          normas imperativas de proteção do consumidor do país onde o Membro reside.
        </li>
        <li>
          <strong>8.3</strong> Este contrato é o acordo completo entre as partes. A tolerância perante o
          incumprimento de qualquer cláusula não significa renúncia a direitos.
        </li>
        <li>
          <strong>8.4</strong> O MM Club pode atualizar estes termos. A versão em vigor é a publicada nesta
          página, com a data da última atualização. As compras já feitas regem-se pela versão aceite no momento da
          compra.
        </li>
      </ol>
    ),
  },
];

function useActiveSection(ids: string[]) {
  const [active, setActive] = useState(ids[0]);
  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-15% 0px -70% 0px" },
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, [ids]);
  return active;
}

const IDS = SECTIONS.map((s) => s.id);

function TermsPage() {
  const active = useActiveSection(IDS);

  // Ao chegar com #s3 (ex.: vindo de /reembolsos), ir direto à secção.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
  }, []);

  const nav = (
    <ul className="space-y-1">
      {SECTIONS.map((s) => (
        <li key={s.id}>
          <a
            href={`#${s.id}`}
            className={cn(
              "block border-l-2 py-1.5 pl-3 text-[13px] uppercase leading-snug tracking-wide transition-colors",
              active === s.id
                ? "border-primary font-semibold text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {s.nav}
          </a>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="flex justify-center border-b border-border py-6">
        <Link to="/" aria-label="MM Club">
          <MMLogo size={40} />
        </Link>
      </header>

      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 md:grid-cols-[260px_1fr] md:px-6">
        <aside className="hidden md:block">
          <nav className="sticky top-6 max-h-[calc(100vh-3rem)] overflow-y-auto pr-2">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Índice</p>
            {nav}
          </nav>
        </aside>

        <main className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">MM Club</p>
          <h1 className="mt-2 font-display text-3xl font-semibold uppercase leading-tight sm:text-4xl">
            Contrato de adesão ao MM Club
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">Última atualização: {UPDATED_AT}</p>

          <details className="mt-6 rounded-xl border border-border p-4 md:hidden">
            <summary className="cursor-pointer text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Índice
            </summary>
            <div className="mt-3">{nav}</div>
          </details>

          <p className="mt-8 text-[15px] leading-relaxed text-muted-foreground">
            Este documento reúne os termos e condições de adesão ao MM Club. Ao aderir e concluir a compra, o Membro
            declara que leu, compreendeu e aceita na íntegra as regras e cláusulas seguintes.
          </p>

          <div className="mt-10 space-y-12">
            {SECTIONS.map((s) => (
              <section key={s.id} id={s.id} className="scroll-mt-6">
                <h2 className="font-display text-lg font-semibold uppercase tracking-wide">{s.title}</h2>
                <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-muted-foreground [&_strong]:text-foreground">
                  {s.body}
                </div>
              </section>
            ))}
          </div>

          <footer className="mt-16 border-t border-border pt-6 text-xs text-muted-foreground">
            <p>
              © {new Date().getFullYear()} MM Club · Kambafy, LLC ·{" "}
              <Link to="/privacidade" className="underline">
                Política de Privacidade
              </Link>
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}
