# CRM MM Club

CRM comercial do MM Club: leads (Kanban), agenda de calls, vendas e sinais, links de pagamento, alunos,
recorrentes, equipa, metas e recordes, materiais, financeiro e configurações.

- Next.js (App Router) + Tailwind, tudo no cliente.
- Supabase (projeto "CRM MM Club", ref `pmanspokmviizwnmzsxt`): base de dados com RLS, autenticação e a
  função `form-intake` para o formulário de captação.

## Correr

```
npm install
npm run dev
```

Variáveis (públicas) em `.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=https://pmanspokmviizwnmzsxt.supabase.co
NEXT_PUBLIC_SUPABASE_KEY=<chave publicável>
```

## Acessos

Só entra quem tem o e-mail na tabela `convites` (Equipa › Convidar colaborador). A pessoa cria a conta no
login com esse e-mail e fica com o papel do convite. Papéis: fundador, gestor, sdr, closer, cs.

## Ainda por fazer

Sincronização com o Google Calendar, avisos no telemóvel (push), lembretes a horas fixas, e-mail de
confirmação da call ao lead e envio de ficheiros (contrato, gravação): hoje guardam-se como links.
