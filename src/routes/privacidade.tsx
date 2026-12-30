import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPage, type LegalSection } from "@/components/legal/legal-page";

export const Route = createFileRoute("/privacidade")({
  head: () => ({
    meta: [
      { title: "Política de Privacidade | MM Club" },
      {
        name: "description",
        content: "Como o MM Club recolhe, usa e protege os teus dados pessoais, e como exerces os teus direitos.",
      },
    ],
  }),
  component: PrivacyPage,
});

const UPDATED_AT = "1 de dezembro de 2026";
const SUPPORT_EMAIL = "geral@mmclub.pt";

const Mail = () => (
  <a className="font-medium text-foreground underline underline-offset-2" href={`mailto:${SUPPORT_EMAIL}`}>
    {SUPPORT_EMAIL}
  </a>
);

const SECTIONS: LegalSection[] = [
  {
    id: "p1",
    nav: "1 – Responsável pelo tratamento",
    title: "1 – Responsável pelo tratamento",
    body: (
      <p>
        O responsável pelo tratamento dos teus dados pessoais é a <strong>Kambafy, LLC</strong>, sociedade registada
        no Wyoming (EUA), EIN 38-4416614, com morada em 7345 W Sand Lake Rd, Ste 210, Office 1331, Orlando, FL 32819,
        United States, que opera o MM Club. Contacto: <Mail />.
      </p>
    ),
  },
  {
    id: "p2",
    nav: "2 – Dados que recolhemos",
    title: "2 – Dados que recolhemos",
    body: (
      <ol className="list-none space-y-3">
        <li>
          <strong>2.1 Dados de conta:</strong> nome, email, telemóvel, palavra-passe (guardada encriptada) e foto
          de perfil.
        </li>
        <li>
          <strong>2.2 Dados de compra:</strong> produto comprado, valor, data, método de pagamento escolhido e país.
          Os dados do cartão são tratados pelos processadores de pagamento. O MM Club nunca os vê nem os guarda.
        </li>
        <li>
          <strong>2.3 Dados de utilização:</strong> aulas e conteúdos abertos, progresso, presença nas lives,
          participação na comunidade e uso das ferramentas e créditos. Estes registos servem também de prova de
          acesso para efeitos da política de reembolso dos{" "}
          <Link to="/termos" hash="s3" className="font-medium text-foreground underline underline-offset-2">
            Termos do Contrato
          </Link>
          .
        </li>
        <li>
          <strong>2.4 Conteúdos que envias:</strong> fotos, vídeos, textos e áudios que carregas nas ferramentas do
          MM Studio, publicações na comunidade e mensagens ao suporte.
        </li>
        <li>
          <strong>2.5 Imagem e voz:</strong> quando participas em lives ou encontros gravados.
        </li>
        <li>
          <strong>2.6 Dados técnicos:</strong> endereço IP, tipo de dispositivo e navegador, registos de acesso e
          cookies.
        </li>
      </ol>
    ),
  },
  {
    id: "p3",
    nav: "3 – Para que usamos os dados",
    title: "3 – Para que usamos os dados e com que base legal",
    body: (
      <ul className="list-disc space-y-2 pl-6">
        <li>Criar e gerir a tua conta e dar-te acesso ao que compraste: execução do contrato.</li>
        <li>Processar pagamentos, faturação e reembolsos: execução do contrato e obrigação legal.</li>
        <li>Gerar os resultados das ferramentas de inteligência artificial que pedes: execução do contrato.</li>
        <li>Apoio ao cliente: execução do contrato.</li>
        <li>Segurança, prevenção de fraude e de partilha de contas: interesse legítimo.</li>
        <li>Melhorar a plataforma e medir o desempenho dos anúncios: interesse legítimo ou consentimento.</li>
        <li>Enviar novidades e comunicações de marketing: consentimento, que podes retirar a qualquer momento.</li>
        <li>Cumprir obrigações legais e fiscais: obrigação legal.</li>
      </ul>
    ),
  },
  {
    id: "p4",
    nav: "4 – Com quem partilhamos",
    title: "4 – Com quem partilhamos os dados",
    body: (
      <>
        <p>Não vendemos os teus dados. Partilhamo-los apenas com quem nos ajuda a prestar o serviço:</p>
        <ul className="list-disc space-y-2 pl-6">
          <li>
            <strong>Pagamentos:</strong> Viva.com e Stripe, para processar pagamentos e reembolsos, e Klarna quando escolhes pagar em prestações.
          </li>
          <li>
            <strong>Alojamento e base de dados:</strong> Vercel e Supabase.
          </li>
          <li>
            <strong>Email:</strong> Resend, para emails de acesso, confirmações e avisos.
          </li>
          <li>
            <strong>Vídeo e lives:</strong> Cloudflare e LiveKit.
          </li>
          <li>
            <strong>Inteligência artificial:</strong> OpenAI, Google (Gemini), fal.ai e ElevenLabs, só com o
            conteúdo que envias para gerar o resultado que pedes.
          </li>
          <li>
            <strong>Publicidade e medição:</strong> Meta, para medir compras vindas de anúncios.
          </li>
          <li>
            <strong>Outros:</strong> consultores jurídicos e contabilísticos e autoridades, quando a lei o exige.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "p5",
    nav: "5 – Transferências internacionais",
    title: "5 – Transferências internacionais",
    body: (
      <p>
        Alguns destes prestadores estão fora do Espaço Económico Europeu, nomeadamente nos Estados Unidos. Nesses
        casos, as transferências são feitas com as garantias previstas no RGPD, como decisões de adequação ou
        Cláusulas Contratuais-Tipo da União Europeia.
      </p>
    ),
  },
  {
    id: "p6",
    nav: "6 – Quanto tempo guardamos",
    title: "6 – Quanto tempo guardamos os dados",
    body: (
      <p>
        Guardamos os dados enquanto a tua conta estiver ativa e depois pelo tempo necessário para cumprir obrigações
        legais e fiscais ou defender direitos em caso de litígio. Depois disso, os dados são apagados ou
        anonimizados.
      </p>
    ),
  },
  {
    id: "p7",
    nav: "7 – Os teus direitos",
    title: "7 – Os teus direitos (RGPD)",
    body: (
      <>
        <p>Tens direito a:</p>
        <ul className="list-disc space-y-2 pl-6">
          <li>aceder aos teus dados e receber uma cópia;</li>
          <li>corrigir dados errados;</li>
          <li>pedir que os teus dados sejam apagados;</li>
          <li>limitar ou opor-te ao tratamento;</li>
          <li>receber os teus dados num formato que possas levar para outro serviço;</li>
          <li>retirar o consentimento a qualquer momento;</li>
          <li>
            apresentar reclamação à Comissão Nacional de Proteção de Dados (CNPD),{" "}
            <a className="font-medium text-foreground underline underline-offset-2" href="https://www.cnpd.pt" target="_blank" rel="noopener noreferrer">
              www.cnpd.pt
            </a>
            .
          </li>
        </ul>
        <p>
          Para exercer estes direitos, escreve para <Mail />. Respondemos no prazo de um mês.
        </p>
      </>
    ),
  },
  {
    id: "p8",
    nav: "8 – Segurança",
    title: "8 – Segurança",
    body: (
      <p>
        Usamos medidas técnicas e organizativas para proteger os teus dados, como ligações encriptadas, controlo de
        acessos e registo de atividade. Nenhum sistema é totalmente imune, mas, se houver uma violação de dados que te
        afete, avisamos-te e às autoridades nos termos da lei.
      </p>
    ),
  },
  {
    id: "p9",
    nav: "9 – Cookies",
    title: "9 – Cookies",
    body: (
      <p>
        Usamos cookies essenciais para iniciar sessão e para o site funcionar. Usamos também cookies de medição e
        publicidade, como o pixel da Meta. Podes apagar ou bloquear cookies nas definições do teu navegador.
      </p>
    ),
  },
  {
    id: "p10",
    nav: "10 – Alterações e contacto",
    title: "10 – Alterações e contacto",
    body: (
      <p>
        Podemos atualizar esta política. A versão em vigor é a publicada nesta página, com a data da última
        atualização. Questões sobre privacidade: <Mail />.
      </p>
    ),
  },
];

function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="MM Club · Proteção de dados"
      title="Política de Privacidade"
      updatedAt={UPDATED_AT}
      intro="Esta política explica que dados pessoais o MM Club recolhe, para que os usa, com quem os partilha e como podes exercer os teus direitos ao abrigo do Regulamento Geral sobre a Proteção de Dados (RGPD)."
      sections={SECTIONS}
    />
  );
}
