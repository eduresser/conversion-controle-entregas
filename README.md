# Controle de Entregas — Conversion

> **Resumo em uma frase:** Plataforma web e pipeline analítico que substituem a planilha manual de SEO da Conversion por um fluxo rastreável de ponta a ponta — unificando **1.007 linhas brutas em 995 entregas auditadas**, separando atraso atual de histórico e dando autonomia de aprovação aos **25 clientes**.

## 1. Visão Geral e Arquitetura

A aplicação resolve as três dores da operação (visibilidade real de atrasos, rastreabilidade histórica e transparência para o cliente) combinando **PostgreSQL 16 + Backend Python (FastAPI, SQLAlchemy 2, Alembic e Pandas) + Frontend Next.js (TypeScript/Tailwind)**.

- **Por que esta stack em vez de depender só do Supabase Free?** Projetos gratuitos do Supabase pausam após 7 dias sem uso, o que poderia indisponibilizar o ambiente durante a avaliação, além de Python/Pandas ser a ferramenta natural de BI para auditar e reconciliar dados sujos de planilha de forma determinística. A arquitetura permanece **100% compatível com Supabase/Neon + Vercel** bastando apontar `DATABASE_URL` e `NEXT_PUBLIC_API_URL`.
- **Modelagem Híbrida (3NF + Star Schema):** Tabelas transacionais garantem integridade operacional (`clients`, `squads`, `assignees`, `deliveries`, `delivery_events`, `users`), enquanto views analíticas em **Star Schema** (`fact_deliveries` + `dim_client`, `dim_assignee`, `dim_delivery_type`, `dim_status`, `dim_date`) respondem imediatamente às métricas de SLA e retrabalho.

## 2. Decisões de Migração (Planilha → Produto)

- **O que migrou igual:** Os 3 tipos centrais de entrega (`Relatório`, `Análise`, `Conteúdo`), os 3 squads (`Azul`, `Verde`, `Laranja`), o vínculo cliente–responsável, a contagem de revisões, as datas de solicitação/prazo/entrega e o uso de link externo para o entregável.
- **O que mudou para corrigir o processo:**
  - **Saneamento auditável via Pandas:** Unificação de `32` grafias em `25` clientes canônicos, consolidação de `12` IDs duplicados (`1.007` → `995` entregas), normalização de `22` variações de status e datas mistas (`dd/mmm`, seriais Excel), preservando subtipos e `188` ocorrências em `quality_flags` sem perda silenciosa.
  - **Atraso atual vs. histórico:** Separação clara entre **Em atraso agora** (`49` entregas abertas vencidas no corte `31/10/2026`, com seletor para data atual) e **Entregues fora do prazo** (`261` entregas concluídas com atraso, `30,7%` do histórico).
  - **Fluxo adaptável por tipo:** Como `96,7%` dos relatórios na planilha não passavam por planejamento, `Relatório` nasce direto **Em produção** (`não se aplica`), enquanto `Conteúdo` e `Análise` exigem aprovação em **2 etapas** (planejamento e entrega final), aceitando aprovação com ressalvas ou pedido de ajuste com motivo obrigatório e incremento automático de revisões.
  - **Rastreabilidade e gestão de órfãs:** Linha do tempo imutável (`delivery_events`) em cada mudança de estado; marcação de `Bruno` como analista inativo destacando suas **`23` entregas órfãs** (`20` já atrasadas) para redistribuição rápida; e extração de cláusulas escondidas em observações (`SLA dia 5`, revisão de `PO` e `Jurídico`) para o cadastro do cliente e portal multi-tenant isolado.
- **O que ficou de fora nesta v1 (e por quê):** Disparo ativo por e-mail/Slack, upload binário de arquivos (mantido link validado Drive/Docs), geração automática de demandas recorrentes e SSO/permissões granulares por líder de squad. Priorizamos eliminar primeiro a cegueira operacional de prazos, a perda de histórico e o gargalo de aprovação por e-mail.

## 3. Próxima Entrega Priorizada

**Motor de Recorrência Contratual + Alertas Preventivos de SLA (D-2) e Trava de Offboarding.**

- **Por quê (baseado nos dados):** O diagnóstico provou duas causas-raiz concentradas: **(1)** `11` clientes possuem cláusula `"relatório até dia 5"` escondida em texto livre, mas tiveram apenas **`20,3%` de entregas no prazo** (`102` violações em `128` relatórios) porque a equipe lançava prazos genéricos no dia 10; **(2)** um único analista desligado (`Bruno`) responde sozinho por **`40,8%` de todo o passivo atrasado em aberto** (`20` de `49` entregas). Automatizar a abertura mensal com a regra contratual do cliente, alertar 48h antes do vencimento e exigir redistribuição ao inativar analistas previne o atraso antes que ele aconteça.

## 4. Entregáveis de Dados, Modelagem e BI no Repositório

- [`docs/diagnostico-dados.md`](docs/diagnostico-dados.md) — Diagnóstico executivo da planilha, regras de saneamento e leitura de gargalos por squad/tipo/SLA.
- [`sql/star_schema_views.sql`](sql/star_schema_views.sql) e [`backend/alembic/versions/`](backend/alembic/versions/) — Camada analítica Star Schema (`fact_deliveries`, `dim_*`) e schema transacional 3NF em Postgres.
- [`sql/analytics_queries.sql`](sql/analytics_queries.sql) — Queries SQL de BI para auditoria de SLA contratual (dia 5), retrabalho, fila órfã e lead time.
- [`backend/app/etl/`](backend/app/etl/) — Pipeline determinístico em Pandas (`extract.py`, `transform.py`, `load.py`, `diagnostics.py`).

## 5. Como Rodar Localmente e Contas de Teste

**Com Docker Compose (recomendado — sobe Postgres 16, migrações, ETL das 995 entregas, API e Web):**

```bash
cp .env.example .env && docker compose up --build -d
```

- **Aplicação Web:** `http://localhost:3000` (possui **login em 1 clique** para todos os perfis em `/login`)
- **API & Swagger:** `http://localhost:8000/docs` (healthcheck em `http://localhost:8000/api/health`)
- *Execução sem Docker / Testes:* Com PostgreSQL ativo em `DATABASE_URL`, execute `cd backend && pip install -e ".[dev]" && alembic upgrade head && python -m app.etl.cli && pytest && uvicorn app.main:app --port 8000` e, em outro terminal, `cd frontend && pnpm install && pnpm dev`.

| Perfil | E-mail | Senha | O que validar no acesso |
|---|---|---|---|
| **Agência (Analista)** | `analista@conversion.com.br` | `conversion123` | Carteira completa (`995`), KPIs corte `31/10/2026` vs. hoje, filtros, cadastro e fila órfã do `Bruno` (`23`) |
| **Cliente** | `cliente.vertice@conversion.com.br` | `conversion123` | **Grupo Vértice Saúde** — SLA dia 5 + Jurídico, aprovar planejamento (`#971`) e entrega final (`#936`) |
| **Cliente** | `cliente.sorriso@conversion.com.br` | `conversion123` | **Clínica Sorriso** — Aprovar planejamento (`#976`), entrega (`#957`), item em ajuste (`#956`) e ressalvas |
| **Cliente** | `cliente.technova@conversion.com.br` | `conversion123` | **TechNova Software** — SLA dia 5 + PO, aprovar entrega final (`#995`) e acompanhar itens em produção |
| **Cliente** | `cliente.alfa@conversion.com.br` | `conversion123` | **Loja Alfa** — 4 grafias unificadas na carga e entregas em aberto órfãs (`#901` e `#963`) |
| **Cliente** | `cliente.sabermais@conversion.com.br` | `conversion123` | **Escola Saber Mais** — Maior carteira (`50` entregas), SLA dia 5 e histórico de revisões |

## 6. Uso de IA no Desenvolvimento

Utilizei o **OpenCode** como agente de engenharia apoiado por fluxos estruturados de produto, design e qualidade:

- **Discovery & Grilling de Produto:** sessões de perguntas críticas sobre as anomalias reais de `controle_entregas.xlsx` para definir regras de negócio antes de codificar (ex.: separação entre atraso histórico e aberto, corte `31/10/2026` e dispensa de planejamento em `Relatório`).
- **Desenvolvimento Orientado a Especificação (Spec-Driven Development):** decomposição rastreável entre histórias de usuário, critérios de aceite e testes automatizados (`pytest`) cobrindo deduplicação, máquina de estados e isolamento multi-cliente.
- **Design System e UI/UX:** uso de skills de frontend para identificar o design system da empresa, ajustar o tema visual da aplicação e melhorar a interface e experiência de uso (UI/UX).
- **Aceleração de Código, BI e Revisão Humana:** apoio na escrita do pipeline Pandas, views Star Schema, endpoints FastAPI e componentes Next.js. Todo o código gerado foi revisado por mim, e cada decisão de saneamento, conciliação de conflitos de status e priorização de roadmap foi auditada manualmente contra os números da planilha original.
