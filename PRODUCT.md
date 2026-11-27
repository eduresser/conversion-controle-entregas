# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Analistas de Operações e SEO da Conversion (`analyst`)**: Equipe interna (~10 analistas organizados em squads) que gerencia cerca de 1.000 entregas para 25 clientes B2B. Precisam triar atrasos reais, redistribuir demandas sem responsável ativo, enviar entregáveis para validação e acompanhar indicadores de prazo e qualidade.
- **Clientes da Conversion (`client`)**: Pontos focais de marketing, PO e jurídico das empresas atendidas. Acessam o portal exclusivo da própria conta para acompanhar o andamento das entregas, aprovar planejamentos/entregáveis finais (ou solicitar ajustes) e consultar o resumo executivo de entregas da sua empresa.

## Product Purpose

Substituir a planilha manual de controle de entregas de SEO da Conversion por uma plataforma web confiável, rastreável e transparente. O sucesso significa eliminar dúvidas sobre o que está atrasado agora versus o que atrasou no passado, registrar todo o histórico de eventos de cada entrega e dar visibilidade em tempo real ao cliente sem depender de trocas de e-mail.

## Positioning

Combina operação enxuta de entregas com regras reais do fluxo de SEO por tipo de demanda (`Conteúdo` e `Análise` passam por aprovação prévia de planejamento antes da produção; `Relatório` segue direto para produção) sobre uma camada analítica auditada (Star Schema em PostgreSQL) que separa atrasos em aberto de atrasos históricos e preserva o diagnóstico de saneamento da base legada.

## Operating Context

- Operação diária em desktop durante o expediente da agência e acessos pontuais de clientes para validação de pautas, diagnósticos técnicos e relatórios mensais.
- Avaliação técnica do case de Analista de BI (AI Builder), exigindo alternância rápida entre perfis de demonstração (`analyst` e `client`) e entre datas de referência de SLA (`2026-10-31` corte da planilha vs. data atual), mantida em uma cápsula discreta de avaliação separada da interface produtiva.

## Capabilities and Constraints

- Stack confirmada: Backend Python (FastAPI, SQLAlchemy 2, Alembic, PostgreSQL 16) e Frontend Next.js 15 (App Router, TypeScript, Tailwind CSS v4).
- Três áreas de navegação: **Entregas** (Tabela ordenável com colunas configuráveis e seleção em lote + Quadro Kanban visual por etapa, onde o status avança exclusivamente por ações delimitadas e validadas de cada perfil, incluindo exceção formal para entregas sem arquivo externo, cancelamento e reabertura justificados), **Fila de Ação** (pendências imediatas por perfil) e **Indicadores** (Painel de BI & Qualidade de Dados para a Agência; Resumo Executivo da Conta para o Cliente).
- Inspeção rápida por gaveta lateral (drawer) mantendo o contexto da listagem, além de rota dedicada `/deliveries/[id]` e atalho global de busca/comandos (`Ctrl+K` / `⌘K`).
- Isolamento estrito multi-tenant: clientes enxergam apenas entregas e métricas da própria empresa; observações operacionais internas da planilha (`notes`), flags de auditoria de importação (`quality_flags`) e dados de squads/outros clientes são exclusivos da Agência.
- Toda a interface e textos visíveis em Português (PT-BR); código-fonte e identificadores em Inglês.

## Brand Commitments

- Identidade visual alinhada à marca **Conversion** (`conversion.com.br`): contraste institucional em preto obsidiana (`#0E0E10`) na navegação lateral e tela de acesso, área de trabalho clara e minimalista (`#FFFFFF` e `#F6F8F9`), azul elétrico Conversion (`#1649FF`) reservado para ações primárias e seleção ativa, e dupla tipográfica **Plus Jakarta Sans** (títulos e números de destaque) + **Inter** (leitura, tabelas e controles).

## Evidence on Hand

- Base real do case (`docs/controle_entregas.xlsx`) saneada via pipeline Pandas em PostgreSQL: 1.000 linhas brutas consolidadas em 995 entregas únicas distribuídas entre 25 clientes, 3 squads e analistas ativos/inativos, auditada em `import_batches` e `docs/diagnostico-dados.md`.
- Views analíticas `fact_deliveries`, `dim_client`, `dim_date`, `dim_delivery_type`, `dim_assignee` e `dim_status` em `sql/star_schema_views.sql`.

## Product Principles

1. **Sinal acima de ruído**: A interface permanece neutra em repouso; cores semânticas aparecem apenas quando há risco de prazo, bloqueio ou decisão pendente.
2. **Um próximo passo óbvio**: Em vez de expor múltiplos formulários simultâneos, cada etapa da entrega destaca a única ação principal esperada naquele momento.
3. **Separar execução de análise**: Triagem diária e aprovação acontecem sem distração visual, enquanto análises de tendência, funil, SLA e qualidade de dados vivem em uma visão analítica própria.
4. **Isolamento por desenho**: A visão do cliente transmite clareza executiva sobre a própria carteira sem vazar jargões operacionais internos ou anotações de bastidores da agência.
