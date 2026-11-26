# Design Técnico: Controle de Entregas (Conversion)

> feature: delivery-control

## 1. Visão Geral da Arquitetura

Monorepo dividido em quatro blocos claros, orquestrados via `docker-compose.yml` para execução local imediata e compatíveis com deploy em Vercel + Postgres gerenciado (Supabase/Neon) bastando apontar `DATABASE_URL` e `NEXT_PUBLIC_API_URL`:

```
conversion-controle-entregas/
├── backend/                 # Python 3.12 + FastAPI + SQLAlchemy 2 + Alembic + Pandas
│   ├── app/
│   │   ├── core/            # Config, database session, security (JWT/demo auth)
│   │   ├── models/          # Tabelas transacionais 3NF (SQLAlchemy)
│   │   ├── etl/             # Pipeline Pandas: extract -> clean -> reconcile -> seed + diagnóstico
│   │   ├── schemas/         # Contratos Pydantic (requests/responses)
│   │   ├── services/        # Máquina de estados de entrega, aprovações, cálculo de SLA
│   │   └── api/             # Rotas REST (/auth, /deliveries, /dashboard, /clients, /metadata)
│   └── tests/               # Pytest estratégico (@spec:AC-001..AC-006, @principle:P-002)
├── frontend/                # Next.js (App Router, TypeScript, Tailwind CSS)
│   └── src/
│       ├── app/             # Login, Dashboard Analista, Portal do Cliente, Detalhe/Timeline
│       ├── components/      # Filtros, KPIs, Tabela, Modal Nova Entrega, Fluxo de Aprovação
│       └── lib/             # Cliente HTTP tipado, tipos de domínio e estado de sessão
├── sql/
│   ├── star_schema_views.sql # Views analíticas Star Schema aplicadas no Postgres
│   └── analytics_queries.sql # Queries de BI respondendo às dores da diretoria
├── scripts/
│   └── pytest_tap.py        # Executor pytest com saída TAP para verificação mecânica onp-spec
└── docs/
    ├── controle_entregas.xlsx
    └── diagnostico-dados.md  # Diagnóstico completo gerado/auditado pelos números do Pandas
```

## 2. Modelagem de Dados Híbrida (PostgreSQL)

### 2.1 Núcleo Transacional (3NF)
- **`clients`**: `id`, `name` (canônico, ~25 clientes), `slug`, `contract_due_day` (ex.: regra "relatório até dia 5" extraída das observações), `requires_legal_review`, `requires_po_review`, `created_at`.
- **`squads`**: `id`, `name` (`Squad Azul`, `Squad Verde`, `Squad Laranja`).
- **`assignees`**: `id`, `name`, `squad_id`, `is_active` (`false` para `Bruno`, permitindo alerta imediato de entregas órfãs).
- **`users`**: `id`, `email`, `password_hash`, `full_name`, `role` (`analyst` | `client`), `client_id` (FK preenchida quando `role = 'client'`), `assignee_id` (opcional).
- **`import_batches`**: `id`, `source_file`, `raw_row_count`, `deduplicated_row_count`, `anomalies_summary` (JSONB), `imported_at`.
- **`deliveries`**:
  - Identificação: `id` (PK), `legacy_id` (int único após deduplicação), `import_batch_id`
  - Relacionamentos: `client_id`, `squad_id`, `assignee_id`
  - Classificação: `delivery_type` (`report` | `analysis` | `content`), `raw_subtype` (preserva ex.: `Auditoria`, `Análise técnica`, `Artigo` para análise fina), `title`
  - Prazos: `requested_date`, `due_date`, `delivered_date`
  - Fluxo e Aprovação:
    - `status` (`pending_planning` | `in_production` | `pending_approval` | `changes_requested` | `approved` | `cancelled`)
    - `planning_approval_status` (`not_applicable` | `pending` | `approved` | `approved_with_caveats` | `rejected`)
    - `final_approval_status` (`pending` | `approved` | `approved_with_caveats` | `rejected`)
  - Qualidade e Entregável: `revision_count` (int >= 0, nullable quando inconsistente na origem), `delivery_url` (URL válida), `delivery_reference` (texto quando a planilha tinha `"ver drive"`, `"no e-mail"`, `"pasta do cliente"`), `notes`, `quality_flags` (JSONB listando anomalias detectadas na carga: `duplicate_merged`, `inferred_year`, `inferred_type`, `invalid_revision_count`, `missing_delivered_date`, `delivered_while_in_production`, `planning_rejected_but_approved`, `inactive_assignee_open`).
- **`delivery_events`** (resolve a dor #2 — rastreabilidade):
  - `id`, `delivery_id`, `actor_user_id`, `actor_label`, `event_type` (`imported`, `created`, `status_changed`, `planning_approved`, `planning_changes_requested`, `submitted_for_approval`, `final_approved`, `final_changes_requested`, `reassigned`, `due_date_updated`), `from_status`, `to_status`, `comment`, `created_at`.

### 2.2 Camada Analítica — Star Schema (`sql/star_schema_views.sql`)
Aplicada automaticamente no bootstrap do banco:
- **`dim_client`**: chave do cliente, nome canônico, indicadores contratuais (SLA dia 5, revisão jurídico/PO).
- **`dim_assignee`**: chave do analista, nome, squad padrão, status ativo/inativo.
- **`dim_delivery_type`**: chave do tipo (`report`, `analysis`, `content`), rótulo em PT-BR, flag `requires_planning_approval`.
- **`dim_status`**: chave do status, rótulo em PT-BR, flag `is_terminal` (`approved`, `cancelled`), ordem do funil.
- **`dim_date`**: calendário diário cobrindo 2025–2027 (`date_key`, `year`, `month`, `year_month`, `quarter`, `day_of_month`, `is_weekend`).
- **`fact_deliveries`**: granularidade de 1 linha por entrega, expondo chaves das dimensões + métricas prontas para BI:
  - `lead_time_days` (`delivered_date - requested_date`)
  - `delay_days_historical` (`GREATEST(0, delivered_date - due_date)` para concluídas)
  - `is_delivered_late` (booleano histórico)
  - `is_currently_overdue_at_cutoff` (abertas vencidas na data de corte `2026-10-31`)
  - `revision_count`, `has_quality_anomaly`, `needs_reassignment` (aberta + responsável inativo).

## 3. Pipeline Pandas (`backend/app/etl/`)

1. **Extração (`extract.py`)**: Lê `docs/controle_entregas.xlsx` com `pandas.read_excel(..., dtype=str)` preservando valores crus e número da linha original.
2. **Transformação Vetorial e Reconciliação (`transform.py`)**:
   - Normalização de nomes de clientes (trim, remoção de sufixos societários/caixa/acentos para agrupar as 32 grafias nos 25 clientes reais, ex.: `Loja Alfa`, `loja alfa`, `Loja Alfa `, `Loja Alfa Ltda` → `Loja Alfa`; `TechNova`, `Technova`, `TechNova Software` → `TechNova Software`; `Grupo Vértice Saúde`, `Grupo Vertice Saude`, `Vértice Saúde` → `Grupo Vértice Saúde`).
   - Mapeamento dos 11 rótulos de `tipo_entrega` nos 3 tipos canônicos + inferência dos 4 vazios pelo `titulo`.
   - Parser determinístico de datas (serial Excel base `1899-12-30`, ISO, BR e `dd/mmm` inferindo o ano por `data_solicitacao`).
   - Padronização das 22 variações de `status`, 8 de `aprovado_planejamento` e 6 de `aprovado_entrega`.
   - Deduplicação dos 12 pares de `id` repetidos ordenando por completude e maturidade do status, mesclando observações e gravando flag `duplicate_merged`.
   - Saneamento de `num_revisoes` (`duas`/`2x`/`1 ou 2` → `2`; `-1` e `99` → `None` + flag `invalid_revision_count`).
   - Extração de regras de negócio escondidas em `observacoes` (inativação do `Bruno`, SLA contratual até dia 5, exigência de PO/jurídico, renegociação de prazos).
3. **Carga e Diagnóstico (`load.py` & `diagnostics.py`)**:
   - Popula tabelas 3NF de forma idempotente (só roda se banco vazio ou com `--force`), cria eventos iniciais `imported` + usuários de teste (`analista@conversion.com.br` e clientes de demonstração) e aplica `sql/star_schema_views.sql`.
   - Gera estatísticas auditáveis para `docs/diagnostico-dados.md`.

## 4. Máquina de Estados de Aprovação

- **Criação (`POST /api/deliveries`)**:
  - `report` → `planning_approval_status = not_applicable`, `status = in_production`.
  - `analysis` / `content` → `planning_approval_status = pending`, `status = pending_planning`.
- **Ação no Planejamento (`POST /api/deliveries/{id}/planning-decision`)**:
  - `approve` / `approve_with_caveats` → `planning_approval_status = approved | approved_with_caveats`, `status = in_production`.
  - `request_changes` (exige comentário) → `planning_approval_status = rejected`, `status = changes_requested`, `revision_count += 1`.
- **Envio para Aprovação Final (`POST /api/deliveries/{id}/submit`)**:
  - Analista informa `delivery_url`, preenche `delivered_date` (se vazio, hoje) → `status = pending_approval`, `final_approval_status = pending`.
- **Ação na Entrega Final (`POST /api/deliveries/{id}/final-decision`)**:
  - `approve` / `approve_with_caveats` → `final_approval_status = approved | approved_with_caveats`, `status = approved`.
  - `request_changes` (exige comentário) → `final_approval_status = rejected`, `status = changes_requested`, `revision_count += 1`.
