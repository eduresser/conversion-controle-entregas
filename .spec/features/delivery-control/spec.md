# Spec: Controle de Entregas e Pipeline Analítico (Conversion)

> feature: delivery-control
> status: auditada

## Contexto

Substituir a planilha manual `controle_entregas.xlsx` por uma aplicação web com rastreabilidade, visibilidade para o cliente e diagnóstico preciso de atrasos, sustentada por um pipeline de saneamento em Pandas e um banco PostgreSQL híbrido (núcleo transacional + camada analítica em Star Schema).

## Histórias

### US-001 — Ingestão, saneamento em Pandas e diagnóstico auditável da planilha

Como analista de BI, quero que o sistema processe a planilha `controle_entregas.xlsx` via Pandas no bootstrap do banco, consolidando duplicidades, padronizando categorias/datas e preservando flags de qualidade, para que o diagnóstico de dados e o banco reflitam a realidade sem perda silenciosa de informação.

#### AC-001 — Deduplicação e consolidação de entregas repetidas

- **Dado** um conjunto de linhas da planilha contendo o mesmo identificador original (`id`), variações ortográficas de cliente/tipo e status em estágios diferentes
- **Quando** o pipeline em Pandas executa o saneamento e a reconciliação
- **Então** apenas um registro consolidado por `id` permanece na base limpa, priorizando o status mais avançado e preservando o registro da mesclagem nas métricas de diagnóstico

#### AC-002 — Normalização de datas heterogêneas, revisões e categorias

- **Dado** registros brutos com datas em serial do Excel, `dd/mm/yyyy`, `yyyy-mm-dd` e `dd/mmm` sem ano, além de `num_revisoes` textuais (`duas`, `2x`, `1 ou 2`) ou inválidas (`-1`, `99`), `tipo_entrega` vazio e links não-URL (`ver drive`, `no e-mail`)
- **Quando** o pipeline em Pandas transforma os campos da planilha
- **Então** todas as datas válidas viram datas calendário (inferindo o ano ausente a partir de `data_solicitacao`), tipos vazios são inferidos pelo título, revisões inválidas viram nulo com flag de inconsistência, links textuais vão para referência sem quebrar URL, e `Bruno` é marcado como responsável inativo com alerta nas entregas em aberto

### US-002 — Gestão operacional de entregas, filtros e visibilidade de atrasos

Como analista da agência, quero cadastrar entregas, consultar a carteira com filtros/busca e enxergar separadamente o que está atrasado agora e o que foi entregue fora do prazo, para agir rápido nos gargalos e redistribuir demandas órfãs.

#### AC-003 — Cadastro com regra de planejamento adaptada ao tipo de entrega

- **Dado** um analista autenticado criando uma nova entrega na plataforma
- **Quando** ele cadastra uma entrega do tipo `Relatório` versus uma entrega de `Conteúdo` ou `Análise`
- **Então** a entrega de `Relatório` nasce com aprovação de planejamento como "não se aplica" e segue para produção, enquanto `Conteúdo` e `Análise` nascem aguardando aprovação de planejamento e registram o evento inicial na linha do tempo

#### AC-004 — Cálculo distinto entre atraso em aberto e atraso histórico em Star Schema

- **Dado** entregas concluídas após o prazo, entregas abertas com prazo vencido em relação à data de referência configurada e entregas no prazo
- **Quando** o analista consulta os indicadores e a lista filtrada (incluindo a visão analítica em Star Schema)
- **Então** o sistema separa com exatidão as entregas "Em atraso agora" (abertas com prazo menor que a data de referência) das "Entregues fora do prazo" (concluídas com data de entrega maior que a data prevista), permitindo filtrar por cliente, squad, responsável, tipo, status, busca textual e entregas sem responsável ativo

### US-003 — Fluxo de aprovação e visibilidade exclusiva do cliente

Como cliente da agência, quero acompanhar em tempo real o andamento exclusivo das minhas entregas e aprovar (ou pedir ajustes) no planejamento e na entrega final, para ter previsibilidade sem precisar cobrar status por e-mail.

#### AC-005 — Transições de aprovação, ressalvas e solicitação de ajuste com histórico

- **Dado** uma entrega aguardando aprovação de planejamento ou aguardando aprovação final do cliente dono da entrega
- **Quando** o cliente aprova (com ou sem ressalvas) ou solicita ajuste informando o motivo
- **Então** a aprovação avança a etapa correspondente, enquanto o pedido de ajuste retorna a entrega para revisão, incrementa o contador de revisões (`revision_count`) e grava o evento cronológico com autor e comentário na linha do tempo

#### AC-006 — Isolamento estrito de visibilidade e ações entre clientes

- **Dado** dois clientes distintos cadastrados na base com entregas próprias
- **Quando** um usuário com perfil de cliente lista entregas, acessa detalhes ou tenta aprovar/pedir ajuste em uma entrega de outro cliente
- **Então** a listagem exibe exclusivamente as entregas do seu próprio cliente e qualquer acesso ou ação sobre entrega de terceiros é bloqueada com resposta de acesso negado (HTTP 403/404)

## Fora de escopo

- Envio real de notificações por e-mail, Slack ou WhatsApp (eventos ficam registrados na linha do tempo da aplicação).
- Upload e armazenamento binário de arquivos (mantém-se o link externo como Google Drive/Docs, validado como URL).
- Gestão avançada de permissões por squad (líder de squad vs. analista júnior) e SSO corporativo/OAuth externo.
- Edição direta de dimensões históricas pela interface (geridas via banco/seed).

## Suposições

| ID | Suposição | Status | Resolução |
|---|---|---|---|
| ASM-001 | Entregas do tipo `Relatório` têm aprovação de planejamento marcada como `not_applicable` por padrão, pois 97% dos relatórios na planilha não passam por essa etapa. | confirmada | Validada pelo usuário na Rodada 2 (Q8: A). |
| ASM-002 | Na deduplicação dos 12 IDs repetidos, prevalece o registro com estágio de status mais avançado e dados mais completos, registrando a ocorrência no diagnóstico. | confirmada | Validada pelo usuário na Rodada 2 (Q9). |
| ASM-003 | Datas no formato `dd/mmm` sem ano herdam o ano de `data_solicitacao` da mesma entrega (ajustando virada nov/dez 2025 para jan 2026 quando aplicável) e recebem flag de qualidade. | confirmada | Validada pelo usuário nas Rodadas 2 e 3 (Q9 e Q11). |
| ASM-004 | Atrasos em aberto são avaliados contra uma data de referência configurável (permitindo usar `2026-10-31` para refletir o corte da planilha ou a data atual). | confirmada | Validada pelo usuário na Rodada 3 (Q11: A). |

## Perguntas em aberto

Nenhuma.
