/**
 * Texto do contrato de adesão ao MM Club. Segue os Termos publicados em /termos (mesmas regras de reembolso,
 * cancelamento e lei) com os dados de cada venda. Cada contrato assinado guarda uma cópia do texto que a pessoa
 * viu: mudar aqui só muda os contratos ainda por assinar. Ao mudar, subir CONTRACT_VERSION.
 */
import { ACCESS_LABEL, priceLabel, type ContractTerms } from "./contract-rules";

export const CONTRACT_VERSION = "2026-12-31";
export const COMPANY = {
  name: "Kambafy, LLC",
  brand: "MM Club",
  representative: "Victor Muabi",
  detail:
    "sociedade de responsabilidade limitada registada no Wyoming (EUA), EIN 38-4416614, com morada em 7345 W Sand Lake Rd, Ste 210, Office 1331, Orlando, FL 32819, Estados Unidos",
  email: "geral@mmclub.pt",
};

/** `n` = número da regra ou da cláusula; `lead` = começo a negrito; sem nenhum = parágrafo; `bullet` = lista. */
export type ContractItem = { n?: string; lead?: string; text: string; bullet?: boolean };
export type ContractDoc = {
  version: string;
  intro: string;
  sections: { title: string; items: ContractItem[] }[];
};

const clause = (section: number, texts: string[]): ContractItem[] =>
  texts.map((text, i) => ({ n: `${section}.${i + 1}`, text }));

export function contractDoc(t: ContractTerms): ContractDoc {
  const lifetime = t.access === "vitalicio";
  const split = t.installments > 1;
  const access = ACCESS_LABEL[t.access];
  return {
    version: CONTRACT_VERSION,
    intro:
      "Este documento reúne as condições de adesão ao MM Club. Ao assinar, o Aluno declara que leu, compreendeu e aceita as regras e as cláusulas seguintes.",
    sections: [
      {
        title: "Regras da Comunidade",
        items: [
          {
            text: "Aplicam-se a todos os alunos desde o primeiro dia de acesso: nas aulas, nas lives, nas ferramentas e em qualquer canal da comunidade.",
          },
          {
            n: "1",
            lead: "Acesso pessoal.",
            text: "A conta é pessoal e intransmissível. Não é permitido partilhar o email, a palavra-passe ou o acesso. O MM Club regista a data, a hora e os conteúdos abertos em cada conta.",
          },
          {
            n: "2",
            lead: "Conteúdo protegido.",
            text: "Aulas, lives, materiais, modelos e ferramentas pertencem ao MM Club. Não é permitido gravar, copiar, distribuir, revender ou usar esses conteúdos para criar um curso, produto ou serviço concorrente.",
          },
          {
            n: "3",
            lead: "Respeito.",
            text: "Não são aceites insultos, ameaças, assédio ou discriminação contra alunos, convidados ou pessoas da equipa.",
          },
          {
            n: "4",
            lead: "Confidencialidade.",
            text: "O que é partilhado no clube fica no clube. Não é permitido divulgar capturas de ecrã, áudios, vídeos, documentos ou conversas internas.",
          },
          {
            n: "5",
            lead: "Sem vendas nem spam.",
            text: "Não é permitido promover ou vender produtos ou serviços, próprios ou de terceiros, sem autorização escrita do MM Club, nem enviar spam, correntes ou conteúdos ilegais.",
          },
          {
            n: "6",
            lead: "Informação verdadeira.",
            text: "Não é permitido publicar informação falsa ou enganosa sobre o MM Club, os seus alunos ou a sua equipa.",
          },
          {
            n: "7",
            lead: "Canal oficial.",
            text: `Dúvidas, reclamações e pedidos sobre o contrato, os pagamentos ou os conteúdos são tratados pelo suporte oficial, através de ${COMPANY.email}, com resposta no prazo máximo de 5 dias úteis.`,
          },
          {
            n: "8",
            lead: "Consequências.",
            text: "O incumprimento destas regras pode levar a aviso, suspensão ou remoção da comunidade, sem direito a reembolso. A partilha do acesso ou o uso indevido dos conteúdos leva ao cancelamento imediato do acesso, sem reembolso, e o Aluno responde pelos danos que causar.",
          },
        ],
      },
      {
        title: "Cláusula 1. Objeto",
        items: clause(1, [
          `Este contrato regula a adesão do Aluno ao MM Club através da oferta "${t.product}", com os conteúdos e serviços descritos na página de venda ou no link de pagamento dessa oferta.`,
          "Conforme a oferta, o acesso pode incluir aulas, lives e gravações, a comunidade de alunos, ferramentas, modelos e créditos. Se a oferta incluir serviços individuais, como consultoria, mentoria ou criação de loja, estes são prestados nos termos descritos na oferta.",
          lifetime
            ? "O acesso começa com a confirmação do pagamento e não tem data de fim, enquanto o MM Club estiver em atividade e o Aluno cumprir este contrato."
            : `O acesso dura ${access}, a contar da data em que o pagamento é confirmado. No fim desse período termina automaticamente, sem aviso prévio, salvo renovação acordada com o MM Club.`,
          `O valor total contratado é de ${priceLabel(t)}.${split ? " As prestações são apenas uma facilidade de pagamento e não alteram o valor total." : ""}`,
        ]),
      },
      {
        title: "Cláusula 2. Produto digital e acesso imediato",
        items: clause(2, [
          "O Aluno reconhece que contrata conteúdo digital, sem suporte material, e pede expressamente que o acesso seja disponibilizado de imediato, antes de terminar o prazo de 14 dias para a livre resolução, nos termos do artigo 17.º, n.º 1, alínea l), do Decreto-Lei n.º 24/2014, de 14 de fevereiro.",
          "O Aluno reconhece que perde o direito de livre resolução sobre o conteúdo digital a partir do momento em que começa a usá-lo, ou seja, quando abre a primeira aula, live ou ferramenta, ou descarrega o primeiro material.",
          "O MM Club confirma este pedido enviando ao Aluno, por email, uma cópia deste contrato assinado.",
        ]),
      },
      {
        title: "Cláusula 3. Reembolso",
        items: clause(3, [
          "O Aluno pode desistir da compra e pedir o reembolso no prazo de 14 dias seguidos a contar da data da compra, desde que não tenha começado a usar o conteúdo, tal como definido na cláusula 2.2. O registo de atividade da plataforma serve de prova.",
          `O pedido é feito por escrito para ${COMPANY.email}, com o nome e o email usados na compra.`,
          "O reembolso aprovado é feito pelo mesmo meio de pagamento, no prazo máximo de 14 dias. Nas compras pagas com Klarna, seguem-se também as regras da Klarna.",
          "Fora destas condições não há reembolso. Qualquer reembolso que o MM Club conceda para além delas é excecional e não o obriga em casos futuros.",
        ]),
      },
      {
        title: "Cláusula 4. Cancelamento e prestações",
        items: clause(4, [
          `O Aluno pode pedir o cancelamento a qualquer momento, por escrito, para ${COMPANY.email}. Fora do caso previsto na cláusula 3, o cancelamento não dá direito à devolução dos valores já pagos.`,
          "Se o cancelamento for pedido antes de o valor total contratado estar pago, o Aluno paga uma compensação de 50% do valor que falta pagar. Depois desse pagamento, o MM Club anula as prestações restantes, retira o acesso e o contrato termina.",
          "Se uma prestação não for paga na data prevista, o MM Club pode suspender o acesso até a situação ficar regularizada e exigir o valor em falta.",
          "Nos pagamentos feitos com Klarna, as prestações são devidas à Klarna, nos termos do contrato que o Aluno celebra diretamente com ela.",
          "O MM Club pode cancelar este contrato com efeito imediato em caso de incumprimento grave das Regras da Comunidade.",
        ]),
      },
      {
        title: "Cláusula 5. Responsabilidade",
        items: clause(5, [
          "O MM Club compromete-se a disponibilizar os conteúdos tal como descritos na oferta, mas não garante resultados. Os resultados dependem do empenho, da aplicação e da dedicação de cada Aluno.",
          "Os conteúdos têm fim educativo. O MM Club não presta aconselhamento financeiro, jurídico ou fiscal e não responde por expectativas de ganhos.",
          "As ferramentas de inteligência artificial geram resultados automáticos. O Aluno é responsável por rever e pela forma como usa o que cria com elas.",
          "Este contrato respeita o Decreto-Lei n.º 84/2021, de 18 de outubro, sobre a conformidade dos conteúdos e serviços digitais. A ausência de resultados não é falta de conformidade.",
        ]),
      },
      {
        title: "Cláusula 6. Danos e litígios",
        items: clause(6, [
          "As partes agem de boa-fé. Qualquer reclamação deve ser enviada primeiro ao suporte oficial, para tentar uma solução amigável.",
          "Se o Aluno não cumprir este contrato ou as Regras da Comunidade, responde pelos prejuízos que causar ao MM Club, incluindo custos de cobrança e despesas judiciais, nos termos da lei.",
        ]),
      },
      {
        title: "Cláusula 7. Declarações do Aluno",
        items: [
          { text: "Ao assinar, o Aluno declara, de forma livre, informada e expressa, que:" },
          ...[
            "leu, compreendeu e aceita as Regras da Comunidade e todas as cláusulas deste contrato;",
            "pede o acesso imediato aos conteúdos e sabe que perde o direito de livre resolução de 14 dias assim que começar a usá-los;",
            "aceita a política de reembolso da cláusula 3 e a compensação de 50% da cláusula 4.2;",
            "conhece o valor total contratado, a duração do acesso e o que está incluído;",
            "autoriza, sem qualquer pagamento, o uso da sua imagem e voz captadas em lives ou encontros gravados, apenas para fins institucionais e educativos do MM Club, podendo opor-se por escrito a qualquer momento;",
            "foi informado de que o MM Club trata os seus dados pessoais para cumprir este contrato, nos termos do Regulamento Geral sobre a Proteção de Dados e da Política de Privacidade em mmclub.pt/privacidade.",
          ].map((text) => ({ text, bullet: true })),
        ],
      },
      {
        title: "Cláusula 8. Assinatura, lei e foro",
        items: clause(8, [
          "As partes aceitam a assinatura eletrónica deste contrato. Ficam registados a data, a hora, o email, o endereço IP e o aparelho usados na assinatura.",
          "Este contrato rege-se pela lei portuguesa. Para qualquer litígio são competentes os tribunais portugueses, sem prejuízo das normas imperativas de proteção do consumidor do país onde o Aluno reside.",
          "Este contrato é o acordo completo entre as partes. A tolerância perante o incumprimento de uma cláusula não significa renúncia a direitos.",
        ]),
      },
    ],
  };
}

/** O essencial, à vista antes de assinar. */
export function contractHighlights(t: ContractTerms): string[] {
  return [
    t.access === "vitalicio"
      ? "O teu acesso às aulas e à comunidade não tem data de fim."
      : `Tens acesso às aulas e à comunidade durante ${ACCESS_LABEL[t.access]}.`,
    "O acesso é só teu. Os conteúdos e as conversas do clube não podem ser partilhados.",
    "Podes pedir o reembolso em 14 dias, desde que não tenhas aberto nenhuma aula, live, ferramenta ou material.",
    "Se cancelares antes de terminares de pagar, pagas 50% do valor em falta.",
  ];
}
