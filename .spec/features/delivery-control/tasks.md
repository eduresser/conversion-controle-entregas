# Tasks: Controle de Entregas e Pipeline Analítico (Conversion)

> feature: delivery-control

## T-001 — Infraestrutura Docker, modelos transacionais SQLAlchemy, migrações e views Star Schema [pendente]

- Refs: US-001, US-002, AC-004
- Arquivos: docker-compose.yml, .env.example, .gitignore, scripts/pytest_tap.py, backend/pyproject.toml, backend/Dockerfile, backend/alembic.ini, backend/alembic/env.py, backend/alembic/versions/0001_initial_schema.py, backend/app/__init__.py, backend/app/core/__init__.py, backend/app/core/config.py, backend/app/core/database.py, backend/app/core/security.py, backend/app/models/__init__.py, backend/app/models/entities.py, sql/star_schema_views.sql, sql/analytics_queries.sql
- Esforço: alto
- Notas: Configura PostgreSQL 16, SQLAlchemy 2, Alembic, autenticação JWT simples e cria as views do Star Schema (`fact_deliveries`, `dim_client`, `dim_assignee`, `dim_delivery_type`, `dim_status`, `dim_date`) mais as queries analíticas de BI.

## T-002 — Pipeline de saneamento em Pandas, bootstrap idempotente e diagnóstico de dados [pendente]

- Refs: US-001, AC-001, AC-002
- Arquivos: backend/app/etl/__init__.py, backend/app/etl/extract.py, backend/app/etl/transform.py, backend/app/etl/load.py, backend/app/etl/diagnostics.py, backend/app/etl/cli.py, backend/tests/__init__.py, backend/tests/conftest.py, backend/tests/test_etl_pipeline.py, docs/diagnostico-dados.md
- Esforço: alto
- Notas: Lê `docs/controle_entregas.xlsx` via Pandas, normaliza os 25 clientes, tipos, status, datas mistas e revisões, deduplica os 12 IDs repetidos, popula o banco com eventos/usuários de demonstração, gera `docs/diagnostico-dados.md` com números auditados e cobre `@spec:AC-001` e `@spec:AC-002`.

## T-003 — API FastAPI: autenticação, CRUD operacional, máquina de estados de aprovação e KPIs [pendente]

- Refs: US-002, US-003, AC-003, AC-004, AC-005, AC-006
- Arquivos: backend/app/main.py, backend/app/schemas/__init__.py, backend/app/schemas/auth.py, backend/app/schemas/delivery.py, backend/app/services/__init__.py, backend/app/services/delivery_service.py, backend/app/api/__init__.py, backend/app/api/deps.py, backend/app/api/routes_auth.py, backend/app/api/routes_deliveries.py, backend/app/api/routes_dashboard.py, backend/tests/test_workflow_and_permissions.py
- Esforço: alto
- Notas: Implementa endpoints REST, separação entre atraso em aberto (com `reference_date` configurável) e atraso histórico, fluxo de aprovação de planejamento/entrega final com ressalvas e revisões, isolamento multi-cliente e testes estratégicos `@spec:AC-003`, `@spec:AC-004`, `@spec:AC-005`, `@spec:AC-006` e `@principle:P-002`.

## T-004 — Aplicação Next.js: painel do analista, portal de aprovação do cliente e timeline [pendente]

- Refs: US-002, US-003, AC-003, AC-004, AC-005, AC-006
- Arquivos: frontend/package.json, frontend/tsconfig.json, frontend/next.config.mjs, frontend/postcss.config.mjs, frontend/Dockerfile, frontend/src/app/globals.css, frontend/src/app/layout.tsx, frontend/src/app/page.tsx, frontend/src/app/login/page.tsx, frontend/src/app/deliveries/[id]/page.tsx, frontend/src/components/AppHeader.tsx, frontend/src/components/KpiCards.tsx, frontend/src/components/DeliveryFilters.tsx, frontend/src/components/DeliveryTable.tsx, frontend/src/components/NewDeliveryModal.tsx, frontend/src/components/ApprovalPanel.tsx, frontend/src/components/TimelineList.tsx, frontend/src/lib/types.ts, frontend/src/lib/api.ts, frontend/src/lib/auth-context.tsx, frontend/src/lib/labels.ts
- Esforço: alto
- Notas: Interface em PT-BR (código em inglês) com login rápido de demonstração (Analista e Clientes), seletor de data de referência ("hoje" vs corte `31/10/2026`), cards de atraso/órfãs do Bruno, filtros combinados + busca, modal de nova entrega, redistribuição de responsável e portal do cliente com fila de aprovações e linha do tempo.

## T-005 — README de produto (até 1 página) e validação integrada de ponta a ponta [pendente]

- Refs: US-001, US-002, US-003, AC-001, AC-004, AC-005
- Arquivos: README.md
- Esforço: medio
- Notas: Redige o README de produto conciso (o que migrou igual, o que mudou, o que ficou de fora, próxima entrega priorizada, uso de IA e instruções de execução local + usuários de teste) e valida o projeto completo.
