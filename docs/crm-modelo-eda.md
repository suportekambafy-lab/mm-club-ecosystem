# Especificação observada do CRM de origem (só estrutura, sem dados)

Rotas: / (Início) /dashboard (Visão geral) /leads /agenda /vendas /pagamentos /alunos /recorrentes
/equipa /metas /materiais /financeiro /configuracoes (grupo "Fundadores") /perfil
Moldura: menu lateral (Operação | Equipa | Fundadores), Recolher, seletor "Acesso: Fundador" (ver como papel),
cartão do utilizador (foto, nome, cargo "Sócio fundador", sair) -> /perfil. Topo: pílula da meta (link /), sino com
contador (30 por ler). Faixa "Receba no telemóvel os novos leads, calls marcadas e vendas..." [Ativar notificações] [x].

## Início (/)
Alternador [Empresa | As minhas vendas]. "Olá, {nome}" + H1 Visão geral + períodos (Hoje, Esta semana, Semana passada,
Este mês, Mês passado, Últimos 30 dias, Personalizado) + select Escolher mês (12 meses).
Herói Meta do mês: chips 1ª/2ª/3ª, [+ Nª meta], faturado de meta, %, barra, Faltam | Por dia até ao fim (faltam/(dias do mês-dia)) |
Ritmo ideal (faturado - meta*dia/diasMes, vermelho se <0) | Vendas no mês.
NÚMEROS DA OPERAÇÃO: Faturamento bruto (valor das vendas fechadas) | Cash collect líquido (o que já entrou no caixa · % do bruto)
| Vendas fechadas (sem canceladas nem reembolsadas) | Ticket médio (sem PVE, palestras e imersões) | Calls marcadas (pela data da call)
| Calls realizadas (o lead apareceu) | Realizadas por dia (média em N dias seg-sáb) | Taxa de marcação (calls marcadas ÷ leads em conversa)
| Comparecimento (realizadas ÷ (realizadas+faltas)) | No-show (% · N faltas) | Conversão (vendas ÷ calls realizadas).
Gráfico "Faturamento acumulado" (linha este período vs anterior tracejado). Donut "Vendas por produto" (total, n vendas, legenda %).
Tabela "Últimas vendas" [Ver todas]: Cliente(+data) | Produto | Closer(avatar) | Estado (Sinal recebido / Parcialmente pago / ...) | Valor.
"Atividade recente": Novo lead: X · há 17 min; Pagamento confirmado de X; {SDR} marcou call com X.
"Ranking do mês": Closers (por faturamento bruto; 1º dourado 2º prata 3º bronze; n vendas; €) e SDRs (por vendas das calls que marcaram;
"€ · N calls marcadas"; n vendas).

## Visão geral (/dashboard) — abas [Números da equipa | Fecho do dia]
Períodos + De/a (datas) + Equipa [Todos|Closers|SDRs] + Pessoa (select toda a equipa/pessoas) "A ver a equipa toda".
FUNIL DO PERÍODO: 1 Leads novos (entraram no período) 2 Conversas iniciadas 3 Responderam (% do passo anterior) 4 Calls marcadas
5 Calls realizadas 6 Vendas.
FECHO (CLOSERS): Faturamento bruto | Cash collect | Valor em oportunidade (Sinal € (n) · Recorrentes por receber € (€ atrasado) ·
Pago em parte € · em aberto hoje) | Vendas fechadas | Ticket médio | Calls agendadas (uma por marcação; no-show remarcado é a mesma call)
| Calls realizadas | Realizadas por dia (do time em N dias · x por closer) | Não compareceu (faltou e ainda não foi remarcada)
| Taxa de comparecimento | Taxa de no-show (N faltas) | Taxa de fecho (vendas ÷ calls realizadas) | Sem resultado (já passou e o closer
não registou) | Por acontecer (marcadas para mais tarde) | Remarcadas (mudaram de hora, não somam) | Sinais (n · €).
Conferência: agendadas = realizadas + não compareceu + sem resultado + por acontecer ✓. Lista "Calls sem resultado (n)" (lead -> /leads?lead=id, closer · data).
PRÉ-VENDA (SDRS): Leads novos (N ainda sem SDR) | Conversas iniciadas | Respostas (taxa de resposta) | Ligações feitas (n atendidas %)
| Calls marcadas | Taxa call marcada (calls ÷ respostas) | Calls por ligação | No-show dos leads | Leads qualificados (A e B contactados).
Blocos "ORIGEM: @conta": Conversas | Respostas | Taxa | Agendamentos.
"Closers lado a lado": gráfico de barras Bruto/Líquido com linha de média + tabela Closer | Realizadas | Por dia | Comparecimento | No-show
| Sem resultado | Vendas | Taxa de fecho | Bruto | Líquido | Total (acima/abaixo da média a cores).
"SDRs lado a lado": barras Calls marcadas/realizadas + tabela SDR | Conversas | Taxa resp. | Ligações | Calls marcadas | Taxa call |
Calls/ligação | Realizadas | No-show | Taxa no-show | Vendas | Conversão | Bruto | Líquido | Total.
"Dia a dia" por semana do mês: Dia | Calls marcadas | Realizadas | No-show | Remarcações | Vendas | Caixa (líquido) | Faturamento (bruto) + total da semana.
"Ranking do período": Closers por faturamento, SDRs por calls marcadas.
"Gráficos": Dia a dia [Leads e calls | Vendas] (séries Calls marcadas, Calls realizadas, Leads chamados, Leads novos);
"SDRs por dia" [Calls marcadas | Leads chamados] tabela SDR x dias + Total; "Origem dos leads": Origem | Leads | Com call | Vendas | Conversão;
"Motivos de perda": Motivo | Leads (Outro, Sem resposta, Sem dinheiro, Sem interesse, Precisa falar com parceiro, Medo de comprar outro curso, Fora do perfil).
### Fecho do dia [Hoje | Ontem]
"N de M confirmaram o dia. Falta: ...". SDRs (lembrete às 20:00): pessoa, "Ainda não confirmou"/confirmou, "N leads CRM", "N marcadas hoje".
Closers (só fecham o dia com todas as calls com resultado): N calls, N realizadas, N sem resultado, N vendas.
"Calls por marcar": já acabaram e continuam como marcadas (últimos 7 dias); por closer com contagem.

## Leads (/leads) — Kanban
Sub: "N em aberto. Vendas e perdidos deste mês. Use o filtro de parados para rever quem está sem ação." [+ Novo lead]
Painel "Números da equipa" [Hoje|Semana|Mês]: Leads que entraram | Contactados (n responderam) | Ligações (n atendidas) | Calls marcadas |
Calls realizadas (n no-show) | Follow-ups em aberto (agora no Kanban) | Vendas (€). "Ver por pessoa": tabela SDRs | Contactados | Ligações | Calls marcadas | Realizadas | Vendas.
Filtros: pesquisa (nome, telefone, e-mail) | select Todos os leads/Os meus/Sem SDR/{pessoas} | select Todas as origens/{origens} | chip "Parados há mais de 30 dias N".
Colunas (contador + "+" criar lead nessa coluna): Novo lead | Em contacto | Call marcada | Call realizada | Venda concluída | No-show | Sinal | Follow-up | Perdido.
Cartão: nome, nota A/B/C, "origem · sub-origem, país", etiquetas: temperatura (Frio/Morno/Quente) + respostas do formulário
(Investe até 100 € / Investe 300–600 €; Até 750 €/mês / 750–1500 €/mês / 1500–3000 €/mês; Sem rendimento; Já faz digital; Trabalha por conta de outrem; Tem negócio),
responsável (avatar+nome) ou "livre", "entrou há X" ou data da call (vermelho se passou). Arrastar muda a etapa. Botão apagar no cartão.
Origens vistas: Formulário {marca} (· Instagram de X / · Indicação), Instagram X, CRM antigo, Agenda Google (recuperado).
### Painel do lead (/leads?lead=id, gaveta à direita)
Chip etapa + "Nesta etapa desde dd/mm, hh:mm" | [Apagar] [x]; nome [Editar dados]; telefone, instagram, país.
Ações: Registar abordagem | Respondeu | Liguei | Atendeu | Remarcar call | Resultado da call | Follow-up | Venda | Sinal | Perdido.
Selects SDR (Sem SDR/pessoas) e Closer (Sem closer/pessoas).
Bloco Call marcada: "dd/mm, hh:mm com {closer}"; cartão CALL (data por extenso, "Lisboa · hh:mm em Brasília"), contacto, ONDE VIVE, QUANTO PODE INVESTIR;
"Briefing do SDR · {sdr}" (Perfil:, Resumo:) [Editar] [Copiar briefing]; [Remarcar] [Cancelar call];
"Passar a call a outro closer" select + [Passar] ("Mesma hora. Sai da agenda e do Google do closer atual e vai para os do novo.").
"Adicionar nota" + [Guardar nota]. "Histórico": Responsável atribuído | Nota | Briefing da call atualizado | Abordagem registada | Call marcada | Lead criado (data, autor).

## Agenda (/agenda)
Esquerda: [+ Marcar call]; mini-calendário do mês; lista Closers (checkbox por cor, ponto verde = Google ligado); "Mostrar eventos do Google";
cartão Google Calendar (Ligado: email, Sincronizado hh:mm, [Sincronizar] [Desligar]); [Disponibilidade].
Direita: [Hoje] < > data, select Dia/Semana/Mês. "Ordem para encher a agenda" (1º X → 2º Y → 3º Z; marque no primeiro com horário livre)
[Hoje][Amanhã][data] Hora de Lisboa; por closer: posição, "N livres · N marcadas", horários livres (chips de 30 min), "Próximas calls aqui".
Grelha do dia: colunas por closer, horas 08–00, eventos (Consultoria | {lead}, hh:mm–hh:mm) + eventos do Google (cinzentos/coloridos).

## Vendas (/vendas) — abas [Visão geral | Registo de vendas | Sinais] (?aba=)  [+ Registar venda]
Sub: "Uma venda só conta como recebida depois de um fundador confirmar o pagamento".
### Visão geral: períodos + Escolher mês + De/a. 4 números: Faturamento bruto (valor contratado) | Recebido destas vendas (pagamentos
confirmados) | Por receber | Vendas (n canceladas · n em sinal · PVE fora). Filtros: pesquisa cliente | closers | SDRs | produtos |
estados (Aguardando pagamento / Sinal recebido / Parcialmente pago / Pago / Cancelado / Reembolsado).
Tabela: Lead | Produto | Closer | Data | Estado | Recebido | Valor.
### Registo de vendas: "Verde: pago à vista · Azul: recorrente · Amarelo: só sinal · Vermelho: cancelada". Abas de marca [EDA | PVE | Todos]
(= linhas de produto). Contadores: À vista n | Recorrente n | Sinal n | Cancelado n. Filtros pesquisa/closer/SDR/produto/datas.
Tabela agrupada por mês (cabeçalho "DEZEMBRO 2026 · n vendas · valor € · pago € · n em sinal (€ recebido, fora das contas)"):
Data | Lead (chip colorido + 3 bolinhas de estado) | E-mail | Telefone | Produto | Closer | SDR | Pagamento (forma; "Pagamento Recorrente · 3x") | Pago | Valor.
### Sinais: "Quem pagou só o sinal e quando era suposto fechar. O sinal não conta como venda: quando registar o restante, passa a venda
na data em que fechou. Para registar um sinal, use o botão Sinal no lead. Se o lead desistiu e o sinal foi devolvido, use Reembolsar:
o lead passa para Follow-up." Números: Sinais em aberto | Sinal recebido (dos sinais em aberto) | Valor a fechar (o que falta receber) |
Atrasados (fazer follow-up hoje). Filtros: mês | estado (Em aberto e atrasados / Só atrasados / Fechados / Perdidos e reembolsados / Todos)
| pesquisa | closer | SDR | produto | datas. Tabela: Sinal em | Cliente | Produto | Closer | SDR | Sinal | Total previsto | Falta |
Fecho previsto (data editável) | Estado ("Atrasado N dias" / "Faltam N dias") | [nota] [Reembolsar] [Registar resto].
### Modal "Nova venda concluída" (cria o lead e a venda de uma vez): Nome | WhatsApp | E-mail | Produto (botões) | Valor da venda (€) |
Data da venda | Forma de pagamento (Cartão à vista / MB WAY / Transferência / Klarna / Scalapay / Pagamento Recorrente / Revolut / Outro) |
Closer | SDR | [ ] Pagou só um sinal por agora | Valor líquido recebido (calculado pela forma de pagamento; pode corrigir) |
Teve call? [Sim|Não] | Observações | [Cancelar] [Registar venda].

## Pagamentos (/pagamentos) = "Links de pagamento"
"Copie o link ou os dados e envie ao lead. Links: o pagamento é feito na Stripe." [Editar links]. Abas [À vista | Recorrente | PVE | Sinais].
Linha "Métodos: Cartão, MB WAY, Multibanco, Klarna, Revolut Pay, Apple Pay". Grelha de cartões: valor (€), "Pagamento único" ou
"Pagamento único · 3× 97 €", etiqueta da aba, URL, [Copiar link] [Enviar por WhatsApp] [Abrir o link].

## Alunos (/alunos)  [+ Adicionar aluno]
"Novos alunos entram aqui automaticamente quando o pagamento é confirmado". Chips: Todos n | Novos alunos (7 dias) n | Onboarding pendente n |
Onboarding feito n | Sem contrato n. Curso: Todos os cursos n | {produto} n. Filtros: pesquisa | estado (Em curso / Todos / Onboarding pendente /
Onboarding feito / Plano definido / Em acompanhamento / Inativo / Concluído / Cancelado) | produto.
Tabela: Aluno (iniciais) | Produto | Fechamento (€) | Closer | SDR | Estado | Grupo e contrato (Grupo/Sem grupo, Contrato/Sem contrato) | Fase |
Responsável | Última atividade.

## Recorrentes (/recorrentes)  [+ Novo plano]
"Alunos que pagam em parcelas: quem está em dia, quem está atrasado, quem já quitou e quem cancelou".
Números: A pagar parcelas (planos ativos) | Em atraso (n, € vencidos) | Vencem em 7 dias (n, €) | Por receber (parcelas pendentes dos ativos) |
Recebido este mês (parcelas marcadas como pagas) | Quitados · Cancelados (ver na lista).
[Por parcela | Lista] + pesquisa aluno + situação (Todas / Em atraso / Vencem em 7 dias / Em dia).
Por parcela = kanban: "Cada coluna é o número de parcelas já pagas. Quando o aluno pagar, arraste o cartão para a coluna seguinte ou use «Paga».
Quem passa do vencimento vai sozinho para «Em atraso»." Colunas: Em atraso (n, € vencidos) | 1 paga (n, € na próxima parcela) | 2 pagas | 3 pagas | 4 pagas...
Cartão: nome, barra segmentada de parcelas (verde pagas, vermelho atrasada), "1/3 pagas · 99,00 €", "Atrasada N dias (dd/mm)" ou "Vence dd/mm",
forma de pagamento, [✓ Paga].

## Equipa (/equipa)  [Convidar colaborador]
"Convide colaboradores, defina papéis e desative acessos". Tabela: Colaborador (foto, nome, email) | Papel (papel + cargo) | Vende (Sim/Não) |
Comissão (%) | Estado (Ativo) | menu "...". Link "Mostrar inativos e ex-colaboradores (n)".
Modal Convidar: "A pessoa recebe um e-mail para definir a senha e entra já com o papel escolhido." Nome | E-mail | Papel (Fundador / Gestor comercial /
SDR / Closer / Customer Success) | Cargo (opcional) | [ ] Também vende ("Recebe calls na agenda, aparece como closer e tem o painel As minhas vendas").

## Metas e recordes (/metas)
"Calculados a partir das vendas, calls e abordagens registadas". Ranking do mês (navegação < mês >): Closers por faturamento bruto (top3 em destaque + 4º, 5º...),
SDRs por vendas das calls que marcaram. "Bonificação de {mês}" [Definir valores] (vazio: "Os valores da bonificação deste mês ainda não foram definidos").
"Metas de {mês}" [Nª meta]: "Faturado no mês: €. Quando batem uma meta, acrescentem a próxima só para este mês." lista 1ª meta € "base, todos os meses" %, 2ª..., [Retirar meta].
"Metas da empresa — progresso do período atual de cada meta": Faturamento por mês X de Y.
"Recordes a bater — o melhor número de sempre em cada métrica. Quem bater primeiro fica com o recorde e aparece aqui na hora."
 EMPRESA: Melhor mês | Melhor semana | Meta do mês batida mais cedo.
 CLOSERS: Melhor mês (bruto) | Melhor mês (líquido) | Melhor semana | Maior faturamento num dia | Melhor conversão num mês | Maior ticket médio num mês |
 Mais vendas num mês | Mais vendas numa semana | Mais calls realizadas num mês.
 SDRS: Mais calls marcadas num mês | numa semana | num dia | Mais calls realizadas num mês | Melhor comparecimento num mês | Melhor conversão das calls num mês |
 Mais vendas agendadas num mês | Mais faturamento agendado num mês | Mais conversas iniciadas num dia | Mais ligações num dia.
 Cada cartão: RECORDE, título, valor, "Pessoa · período · detalhe".
"Gerir metas" [Nova meta]: tabela Para | Métrica | Alvo | Desde | [Terminar meta] (ex.: Empresa | Faturamento por mês | 17 000 € | 1/12/2026).

## Materiais (/materiais)  abas [Biblioteca | Provas sociais]  [+ Adicionar material]
"Treinamentos, scripts e processos". Pesquisa + categoria (Todas / Treinamento SDR / Treinamento Closer). Cartões com capa (imagem), estrela de destaque,
categoria, título, descrição, [Abrir] "Atualizado dd/mm", ações Trocar capa | Destacar | Remover.

## Financeiro (/financeiro) — só fundadores. abas [Resumo | Fixos e comissões | Custos fixos | Visão anual], navegação por mês.
Resumo: O QUE ENTROU: Bruto do mês (n vendas fechadas, valor contratado) | Líquido do mês (dinheiro das vendas que entrou, sem Recorrentes) |
Recorrentes do mês (parcelas pagas; não entram no líquido) | Em atraso (parcelas vencidas por pagar) | A receber (parcelas por vencer).
GASTO COM O TIME: Dia de pagamento (último dia do mês, "daqui a N dias") | Total a pagar (n pessoas · fixos · comissões) | Já pago (n de m pagos).
Fica para a empresa (descontados comissões e fixos) | Comissões do mês (% do líquido) | Escala do gestor (% sobre o caixa do time).
CUSTOS FIXOS: Custos fixos do mês [Ver e editar] (n custos ativos) | Fica para a empresa depois dos custos.

## Configurações (/configuracoes) — "Produtos, listas usadas no CRM e integração do formulário"
"Ordem para encher a agenda": por closer select Fora da ordem/1º..5º [Guardar ordem] ("mesmo número = tanto faz quem fica").
"Produtos": nome | preço de referência (sugerido ao registar venda) | [x] Ativo.
"Formulário de captação": "Cada envio cria um lead em Novo lead e avisa os SDRs"; endpoint (edge function form-intake) [Copiar endereço];
exemplo fetch POST JSON {nome, email, whatsapp, pais, profissao, origem, submission_id, ...respostas}; "Últimos envios" (data, origem, "Lead criado").
"Origens de lead" textarea uma por linha [Guardar]. "Motivos de perda" textarea uma por linha [Guardar].

## Modais do lead
Novo lead: Nome | WhatsApp | E-mail | Instagram | País | Origem (select: lista de origens das Configurações) | Notas | [Cancelar][Criar lead].
Editar dados do lead: Nome | WhatsApp | E-mail | Instagram | Profissão | País | Cidade | Origem | Classificação (Sem classificação/A/B/C) | Notas.
Resultado da call ("{lead}, dd/mm, hh:mm"): [Call realizada | Não compareceu] | Resumo da call (obrigatório: situação do lead, objeções e próximo passo) |
Agendar follow-up (opcional, datetime) | [Guardar resultado].
Remarcar call ("Atual: dd/mm, hh:mm"): [Nova data (futura) | A call já aconteceu noutra data] | Novo dia (date) | chips de horários livres | [Remarcar].
Agendar follow-up: Quando (datetime) | Responsável (select pessoas) | Próxima ação | Nota | Mensagem para o WhatsApp (opcional): modelos
[Acerto combinado | Fechar o sinal | Retomar a conversa | Escrever a minha] ("No dia do follow-up recebes o aviso e envias do teu WhatsApp com um toque.") | [Agendar].
Registar venda (do lead): igual a "Nova venda concluída" sem nome/contactos.
Registar sinal: Produto | Valor total de fechamento (€) | Data do sinal | Como pagou o sinal (formas sem Recorrente) | Closer | SDR | Valor do sinal pago (€) |
Fecho previsto (date; "aparece em Vendas › Sinais para o follow-up") | nota "O sinal não conta como venda até o resto ser pago. O lead fica em Follow-up com
tarefa para o closer no fecho previsto." | Teve call? | Observações | [Registar sinal].
Marcar como perdido: motivo (botões: lista de motivos das Configurações) | Detalhe (opcional) | [Marcar como perdido].
Motivos por omissão: Sem dinheiro, Sem tempo, Já tentou e não conseguiu, Precisa falar com parceiro, Medo de comprar outro curso, Dúvida se funciona na Europa,
Não quer aparecer, Sem interesse, Sem resposta, Fora do perfil, Outro.
Origens por omissão (genéricas): Instagram, Stories, Indicação, Campanha paga, Formulário, Evento, Outro.
Ações de 1 clique no lead (não abertas, para não escrever no original): Registar abordagem, Respondeu, Liguei, Atendeu -> registam evento no histórico
e contam em Contactados/Respostas/Ligações/Atendidas.

## Agenda — modais
Marcar call ("Hora de Lisboa. O lead recebe a confirmação por e-mail."): [Lead existente | Novo lead] pesquisa lead (nome, e-mail, telefone) |
Closer (select com a ordem: "1º X", "2º Y"...) | Dia | Hora | Duração (30/45/60/90 min) | aviso "Este horário não está livre. Horários livres neste dia:" chips |
"Briefing para o closer — fica na call. O closer lê isto antes de entrar.": Idade (Não sei/Menos de 18/18 a 24/25 a 34/35 a 44/45 a 54/55 ou mais) |
Quanto pode investir (Não sei/Até 100€/Entre 300€ e 600€/Entre 600€ e 1.000€/Mais de 1.000€/Não consigo investir) | Instagram |
Perfil (onde vive, o que faz hoje, situação de vida) | Resumo do lead (experiência no digital, o que lhe falta, prioridade, disposição para investir) | Outras notas | [Marcar call].
Disponibilidade ("Os SDRs só veem horários livres dentro destas faixas."): Closer (select) | Horário semanal (Seg..Dom: faixas início–fim, [+ Faixa (pausa entre faixas)],
lixo, "Indisponível [+ Adicionar]", atalho "Usar seg. a sex., 14h às 22h") | Duração padrão da call (30/45/60/90) | Margem entre calls (0/5/10/15/30 min) |
Exceções: Tipo (Bloqueio/Horário extra) | Dia | De | Até | Motivo [Adicionar] | [Guardar horário semanal].

## Recorrentes — modal e lista
Novo plano de parcelas ("Vendas registadas no CRM com mais de uma parcela já criam o plano sozinhas. Use isto para casos fora do CRM."):
Nome do aluno | E-mail | WhatsApp | Valor total (€) | Nº de parcelas | Valor da parcela (€) | Data de entrada (assinatura) | Dia de pagamento (vazio = mesmo dia da entrada) |
Parcelas já pagas | Método (Stripe recorrente/Stripe (link)/MB WAY/Transferência/Klarna/Revolut/Dinheiro) | Observações | [Criar plano].
Lista: + filtro (A pagar / Quitados / Cancelados). Tabela: Aluno (+método) | Entrada | Parcelas (barra + 2/5) | Valor | Pago | Em aberto | Próxima ("3ª · 05/10") | Situação.

## Alunos — modal e gaveta
Adicionar aluno ("Para alunos que não vieram de uma venda registada no CRM."): Nome | E-mail | WhatsApp | Produto.
Gaveta (/alunos?aluno=id): chip estado | [Apagar]; nome; "Aluno desde {data}"; passos [Onboarding pendente > Onboarding feito > Plano definido > Acompanhamento]
+ botão "Marcar: {próximo passo}". Cartão Venda (produto, €, "Fechada a dd/mm/aaaa · forma", Closer, SDR).
"Grupo e contrato": Link do grupo individual | Contrato assinado (PDF) ["Falta o contrato"] [Enviar PDF].
"Onboarding": Gravação do onboarding (link) ["Falta a gravação"] [Enviar ficheiro] | Como o aluno se comportou na call (multi: Engajado/Exigente/Inseguro/Disperso) | Notas sobre o aluno.
Responsável (CS) | Produto | Caminho (Por definir/Produto oculto/Expert/Coprodutor) | Fase do plano de 90 dias (Por iniciar / 1. Pesquisa e oferta / 2. Construção do produto /
3. Página e checkout / 4. Aquisição e primeira venda) | Próximo acompanhamento (datetime) | Primeira venda do aluno (date) | Estado | Satisfação (1 a 5).
"Registar acompanhamento": tipo (Onboarding/Check-in/Suporte/Tarefa/Presença na call/Resultado/Nota) + texto [Guardar]. "Histórico".
(Caminho e fases são do programa de origem; no MM Club ficam listas neutras editáveis.)

## Financeiro — restantes abas
Fixos e comissões: tabela por pessoa: Pessoa (papel) | Fixo | Comissão (n pagamentos) | Já pago | A pagar | [Marcar como pago]; Total; "ESCALA DO GESTOR"
(base = caixa do time no mês, faixa %, valor).
Custos fixos: números (Custos fixos do mês; "anuais contam 1/12 por mês" | Por ano | Próxima cobrança) + "Onde vai o dinheiro" (categoria € · %) +
tabela [Adicionar custo]: Custo | Valor (€/mês ou €/ano) | Por mês (€) | Cobrança (dia) | Pagamento (cartão de quem) | [Editar][Cancelar este custo][Apagar], agrupada por categoria
(Ferramentas e software, Plataformas e hospedagem, ...).
Visão anual (navegação por ano): Bruto do ano | Líquido do ano (% do bruto) | Média mensal (bruto) (n meses fechados · meta batida em n) | Melhor mês; gráfico barras Bruto/Líquido por mês;
tabela Mês | Bruto | vs mês anterior | Líquido | Meta (% de €) | Fonte.

## Perfil (/perfil)
Foto, nome, cargo, e-mail. Nome | Telefone profissional [Guardar]. "Notificações no telemóvel" [Ativar notificações].
"Notificações — escolha o que quer receber" (checkboxes): Novo lead | Lead atribuído a mim | Call marcada | Call remarcada | Call cancelada | Lembrete 30 min antes da call |
Follow-up atrasado | Lembrete para fechar o dia | Calls por marcar | Resumo do dia da equipa | No-show para recuperar | Venda registada | Pagamento confirmado |
Pagamento por confirmar | Meta atingida | Novo aluno [Guardar preferências]. "Senha" (pelo menos 10 caracteres): Nova senha | Repetir | [Alterar senha] [Receber link por e-mail].

## Seletor "Acesso" (ver como): Fundador (acesso completo) | Gestor (comercial, sem financeiro) | Closer (as suas calls e vendas) | SDR (leads sem SDR e os seus).
## Sino: painel "Notificações" [Marcar tudo como lido]; itens: título (Novo lead no funil / Sinal recebido / ...), resumo, "há X".
