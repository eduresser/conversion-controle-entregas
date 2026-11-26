# Diagnóstico de Dados e Processos — Controle de Entregas (Conversion)

> **Resumo em uma frase:** A auditoria automatizada via Pandas sobre `controle_entregas.xlsx` consolidou **1007 linhas brutas em 995 entregas únicas** de **25 clientes**, expondo **188 registros com anomalias de preenchimento** (18.89% da base) e provando que o passivo crítico da operação combina **30.67% de atraso histórico** com **49 entregas vencidas em aberto** no corte `31/10/2026` — das quais **20 pertencem a um único analista desligado (`Bruno`)**.

---

## 1. Resumo Executivo e Visão Geral da Base

O pipeline de saneamento (`backend/app/etl/`) processa a planilha legada de forma determinística e auditável, alimentando simultaneamente o núcleo transacional (3NF) e a camada analítica em **Star Schema** (`fact_deliveries`, `dim_client`, `dim_assignee`, `dim_delivery_type`, `dim_status`, `dim_date`).

| Indicador Estrutural | Planilha Bruta | Base Saneada (Banco) | Observação Executiva |
|---|---:|---:|---|
| Linhas / Entregas | 1007 | **995** | 12 IDs duplicados reconciliados sem perda de histórico |
| Clientes distintos | 32 | **25** | Variações de caixa, acentuação, espaço e sufixo `Ltda` unificadas |
| Tipos de entrega | 11 rótulos + 4 vazios | **3 tipos canônicos** | `Relatório` (300), `Conteúdo` (450) e `Análise` (245), preservando `raw_subtype` |
| Status de fluxo | 22 variações | **6 status de funil** | Máquina de estados padronizada e alinhada às colunas de aprovação |
| Squads | 3 | **3** | `Squad Azul` (363), `Squad Laranja` (303), `Squad Verde` (329) |
| Analistas responsáveis | 10 | **9 ativos + 1 inativo** | `Bruno` marcado como inativo (`is_active = false`) com alerta de redistribuição |
| Janela temporal (solicitação) | `2025-11-01` a `2026-10-26` | **12 meses** | Prazos até `2026-11-09` e entregas registradas até `2026-11-17` |
| Entregas com flag de qualidade | — | **188 (18,89%)** | Anomalias catalogadas em `quality_flags` (JSONB) para rastreabilidade completa |

Validação cruzada na view analítica `fact_deliveries` (PostgreSQL): **995** fatos carregados, **261** entregas concluídas fora do prazo, **49** em atraso aberto no corte `31/10/2026` e **23** pendentes de redistribuição imediata.

### Distribuição da Carteira Saneada por Status e Tipo

| Status Canônico | Rótulo na Plataforma | Quantidade | % da Carteira |
|---|---|---:|---:|
| `approved` | Aprovado | 909 | 91.36% |
| `in_production` | Em produção | 44 | 4.42% |
| `cancelled` | Cancelado | 19 | 1.91% |
| `pending_approval` | Aguardando aprovação | 12 | 1.21% |
| `pending_planning` | Aguardando planejamento | 6 | 0.60% |
| `changes_requested` | Ajuste solicitado | 5 | 0.50% |

---

## 2. Achados de Qualidade e Saneamento Aplicado no Pandas

### 2.1 Consolidação de Duplicidades (`12` IDs repetidos: `1.007` → `995` entregas)

Foram identificados exatamente **12 pares de registros compartilhando o mesmo `id`** (24 linhas brutas). No pipeline Pandas, a deduplicação ordena os candidatos por **(1) maturidade do status canônico**, **(2) especificidade do status original** (`Aprovado` prevalece sobre `Entregue`/`ok`), **(3) completude de campos preenchidos e subtipo específico** (`Auditoria`, `conteúdo blog`, `Relatório mensal`) e **(4) posição mais recente na planilha**, mesclando observações e ressalvas (`id=866` preserva `approved_with_caveats`) e gravando a flag `duplicate_merged`:

| ID Original | Linhas Excel | Clientes na Origem | Tipos na Origem | Status na Origem | Registro Consolidado |
|---:|---|---|---|---|---|
| `81` | 84, 681 | Grupo Vertice Saude / Grupo Vértice Saúde | Relatório | APROVADO / finalizado | Grupo Vértice Saúde · `report` (Relatório) · `approved` |
| `303` | 310, 402 | Farmácia Bem Estar | Artigo | Aprovado / ok | Farmácia Bem Estar · `content` (Artigo) · `approved` |
| `386` | 395, 851 | Clínica Sorriso | Análise | Aprovado / aprovado pelo cliente | Clínica Sorriso · `analysis` (Análise) · `approved` |
| `430` | 425, 441 | Logística Rápida | Relatório | Aprovado / finalizado | Logística Rápida · `report` (Relatório) · `approved` |
| `522` | 497, 535 | Banco Prisma | Conteudo / conteúdo blog | Aprovado | Banco Prisma · `content` (conteúdo blog) · `approved` |
| `525` | 538, 656 | Moda Urbana | Artigo / Conteudo | Aprovado | Moda Urbana · `content` (Artigo) · `approved` |
| `537` | 277, 550 | Advocacia Lima | Artigo | Entregue / Aprovado | Advocacia Lima · `content` (Artigo) · `approved` |
| `615` | 623, 629 | AutoPeças Rodas | Análise / Auditoria | Aprovado | AutoPeças Rodas · `analysis` (Auditoria) · `approved` |
| `750` | 643, 769 | Pet&Cia | Relatório / Relatório mensal | APROVADO / aprovado | Pet&Cia · `report` (Relatório mensal) · `approved` |
| `786` | 729, 805 | Loja Alfa / loja alfa | Conteúdo | Aprovado | Loja Alfa · `content` (Conteúdo) · `approved` |
| `811` | 158, 830 | Escola Saber Mais | Conteúdo / conteúdo blog | Entregue / Aprovado | Escola Saber Mais · `content` (conteúdo blog) · `approved` |
| `866` | 337, 888 | Clínica Sorriso | Análise / Analise | aprovado / Aprovado | Clínica Sorriso · `analysis` (Análise) · `approved` |

### 2.2 Padronização de Clientes (`32` grafias → `25` clientes canônicos)

A coluna `cliente` apresentava **32 grafias distintas** para **25 empresas reais**. O pipeline remove espaços excedentes, sufixos societários (`Ltda`), diferenças de caixa e omissão de acentos/nomes compostos:

| Cliente Canônico | Grafias Encontradas na Planilha | Entregas Únicas | Regras Contratuais Extraídas |
|---|---|---:|---|
| **Grupo Vértice Saúde** | `Grupo Vertice Saude`, `Grupo Vértice Saúde`, `Vértice Saúde` | 43 | Relatório até dia 5, Revisão do Jurídico |
| **Loja Alfa** | `Loja Alfa`, `Loja Alfa `, `Loja Alfa Ltda`, `loja alfa` | 36 | Fluxo padrão |
| **TechNova Software** | `TechNova`, `TechNova Software`, `Technova` | 41 | Relatório até dia 5, Revisão do PO |

### 2.3 Normalização de Tipos de Entrega (`11` variações + `4` vazios → `3` categorias)

- **`report` (Relatório — 300 entregas):** agrupa `Relatório` (193), `Relatorio` (56), `Relatório mensal` (53) + 1 registro vazio inferido (`id=766`, *"Relatório mensal 08/2026"*).
- **`content` (Conteúdo — 450 entregas):** agrupa `Conteúdo` (187), `conteúdo blog` (91), `Artigo` (88), `Conteudo` (88) + 2 registros vazios inferidos (`id=38` e `id=240`, prefixo *"Artigo:"*).
- **`analysis` (Análise — 245 entregas):** agrupa `Análise` (100), `Análise técnica` (55), `Auditoria` (49), `Analise` (43) + 1 registro vazio inferido (`id=454`, *"Pesquisa de palavras-chave"*, 100% consistente com as outras 44 ocorrências desse título na base).
- O valor textual original é preservado em `raw_subtype` para análises granulares de BI (ex.: separar *Auditoria* de *Análise técnica*), e os 4 registros sem tipo recebem `inferred_type`.

### 2.4 Reconciliação de Status (`22` rótulos) e Colunas de Aprovação

A planilha misturava caixa, abreviações informais e informações contraditórias entre `status`, `aprovado_planejamento`, `aprovado_entrega` e `observacoes`. As regras determinísticas aplicadas no pipeline são:

1. **Concluídos/Aprovados (`approved` — 909 entregas):** consolida `Aprovado` (532), `APROVADO` (58), `aprovado` (58), `aprovado pelo cliente` (57), `ok` (49) e `finalizado` (45). Inclui também `Entregue` (61), `entregue ` (60) e `enviado` (1) **após verificar `aprovado_entrega`**: nos 122 casos da planilha, `aprovado_entrega` estava preenchido como aprovado (`Sim`, `sim`, `S`, `ok` ou `aprovado c/ ressalvas`). Caso `aprovado_entrega` estivesse pendente, a regra direciona para `pending_approval`.
2. **Aguardando Aprovação Final (`pending_approval` — 12 entregas):** consolida `Entrega em aprovação` (8), `aguardando aprovação` (2), `com o cliente` (1) e `Aguardando cliente` (quando não cancelado em observações). Nos **4 casos** recentes (`id=936, 957, 973, 980`) em que o status dizia explicitamente *aguardando aprovação* mas `aprovado_entrega` já trazia `Sim`/`S`/`aprovado c/ ressalvas` por cópia prematura na planilha, o sistema preserva `status = pending_approval`, normaliza `final_approval_status = pending` para evitar contradição visual no portal do cliente e audita o conflito com `status_approval_conflict`.
3. **Aguardando Planejamento (`pending_planning` — 6 entregas):** na planilha bruta não existia o texto *"Aguardando planejamento"*; demandas recém-criadas entravam direto como `Em produção` com `aprovado_planejamento` em branco. Para entregas de `Conteúdo` e `Análise` em aberto sem data de entrega e sem aprovação de planejamento (`id=951, 971, 976, 981, 984, 985`), o pipeline classifica corretamente em `pending_planning`.
4. **Em Produção (`in_production` — 44 entregas):** consolida `Em produção`, `Em andamento`, `em produçao`, `fazendo` e `em produção` que já têm planejamento validado (ou são `Relatório`, onde o planejamento é `not_applicable`). Os **8 registros** em produção com `aprovado_entrega` preenchido recebem `status_approval_conflict`, e os **11 registros** em produção com `data_entrega` preenchida recebem `delivered_while_in_production`.
5. **Ajuste Solicitado (`changes_requested` — 5 entregas):** consolida `Ajuste solicitado` (4) e `voltou pra ajuste` (1), todos com `aprovado_entrega = Não` (`rejected`).
6. **Cancelados (`cancelled` — 19 entregas):** soma os **12 cancelamentos explícitos** em `status` (`Cancelado` [8] e `cancelado` [4]) aos **7 cancelamentos registrados apenas em `observacoes`** (`CANCELADO pelo cliente em reunião` [3] e `cliente cancelou, não fazer` [4], marcados com `cancelled_in_notes`), impedindo que demandas mortas inflem os indicadores de atraso em aberto. Já os **3 casos** de pausa (`suspenso - cliente pediu pra parar`) permanecem abertos com alerta `suspended_in_notes`.

### 2.5 Padronização de Datas Heterogêneas (`37` seriais Excel + `41` datas sem ano)

| Coluna Original | ISO (`YYYY-MM-DD`) | BR (`DD/MM/YYYY`) | Serial Excel (`1899-12-30`) | Sem Ano (`DD/MMM`) | Vazias |
|---|---:|---:|---:|---:|---:|
| `data_solicitacao` | 896 | 93 | 10 | **8** | 0 |
| `data_prevista` | 859 | 71 | 13 | **17** | 47 |
| `data_entrega` | 838 | 65 | 14 | **16** | 74 |

- **Inferência de ano (`inferred_year` — 41 ocorrências):** quando `data_prevista` (17) ou `data_entrega` (16) vem em `dd/mmm`, herda-se o ano de `data_solicitacao`, aplicando virada automática de ano (`+1`) quando o mês previsto/entregue é anterior ao mês solicitado (nov/dez 2025 → jan 2026). Nos **8 casos** em que a própria `data_solicitacao` veio sem ano (ex.: `id=156` com `28/dez` e prazo `2026-01-12`), o ano `2025` é inferido simetricamente a partir do prazo explícito.

### 2.6 Revisões, Links e Consolidação Completa das Flags de Qualidade

- **Revisões (`num_revisoes`):** valores por extenso (`duas`, `2x`, `1 ou 2` — 3 entregas) foram convertidos para `2` com flag `textual_revision_parsed`; valores impossíveis (`-1` em 2 entregas únicas e `99` em 3 entregas — total de 5 entregas) viraram `NULL` com flag `invalid_revision_count`; 2 células em branco assumiram `0`.
- **Links de entregáveis (`link`):** **928 URLs válidas** (`https://...`) foram preservadas em `delivery_url`, enquanto **20 referências informais** (`pasta do cliente` [9], `no e-mail` [6], `ver drive` [5]) foram isoladas em `delivery_reference` com flag `non_url_link`, evitando links quebrados na interface.

| Flag de Qualidade (`quality_flags`) | Entregas Afetadas | % da Base (995) | Regra de Detecção e Saneamento |
|---|---:|---:|---|
| `missing_due_date` | **46** | 4.62% | Entrega sem `data_prevista` preenchida na origem |
| `inferred_year` | **41** | 4.12% | Data no formato `dd/mmm` sem ano explícito (ano inferido pela solicitação/virada de ano) |
| `inactive_assignee_open` | **23** | 2.31% | Entrega em aberto alocada a responsável inativo (`Bruno`) |
| `non_url_link` | **20** | 2.01% | Campo `link` preenchido com referência textual (`pasta do cliente`, `no e-mail`, `ver drive`) |
| `missing_delivered_date` | **15** | 1.51% | Entrega concluída/aprovada sem `data_entrega` registrada |
| `duplicate_merged` | **12** | 1.21% | ID legado duplicado na planilha e consolidado no pipeline Pandas |
| `status_approval_conflict` | **12** | 1.21% | Conflito entre `status` aberto/em aprovação e `aprovado_entrega` já marcado como aprovado |
| `delivered_while_in_production` | **11** | 1.11% | Data de entrega preenchida enquanto `status` permanecia em produção |
| `cancelled_in_notes` | **7** | 0.70% | Cancelamento explícito registrado apenas em `observacoes` com `status` desatualizado |
| `invalid_revision_count` | **5** | 0.50% | Quantidade de revisões inválida (`-1`, `99`), convertida para `NULL` |
| `planning_rejected_but_approved` | **5** | 0.50% | Planejamento marcado como `Não` (reprovado), mas entrega final aprovada |
| `inferred_type` | **4** | 0.40% | Coluna `tipo_entrega` vazia na origem, inferida deterministicamente pelo `titulo` |
| `suspended_in_notes` | **3** | 0.30% | Demanda suspensa/pausada a pedido do cliente registrada em `observacoes` |
| `textual_revision_parsed` | **3** | 0.30% | Revisão preenchida por extenso (`duas`, `2x`, `1 ou 2`), convertida para inteiro `2` |
| `delivered_before_requested` | **1** | 0.10% | Anomalia temporal: `data_entrega` anterior à `data_solicitacao` |

---

## 3. Leitura de Processo e Gargalos Operacionais

### 3.1 Dor #1 — Visibilidade Real de Atrasos: Passado Concluído vs. Passivo em Aberto

Na planilha manual, misturavam-se entregas já finalizadas com atraso, entregas abertas vencidas e demandas canceladas apenas no campo de observações. Separando os conceitos na `fact_deliveries` (corte da base em **`31/10/2026`**):

- **Entregues fora do prazo (atraso histórico):** das **851** entregas concluídas com prazo e data de entrega preenchidos, **261 (30.67%)** foram entregues após a data prevista.
- **Em atraso agora (passivo aberto no corte `31/10/2026`):** das **67** entregas realmente em aberto, **49 (73.13%)** já ultrapassaram a data prevista (sem saneamento dos 7 cancelamentos escondidos em `observacoes`, esse número seria falsamente inflado para 56).

| Squad | Tipo de Entrega | Total | Em Aberto | Em Atraso no Corte (`31/10`) | Concluídas Avaliáveis | Entregues c/ Atraso | % Atraso Histórico | Lead Time Médio (dias) | % Retrabalho (`rev > 0`) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Squad Azul | Conteúdo | 167 | 25 | **19** | 123 | 45 | 36.6% | 14.5 | 42.5% |
| Squad Laranja | Conteúdo | 132 | 8 | **7** | 109 | 41 | 37.6% | 12.6 | 37.9% |
| Squad Azul | Relatório | 108 | 6 | **6** | 102 | 9 | 8.8% | 7.1 | 12.0% |
| Squad Verde | Conteúdo | 151 | 8 | **5** | 127 | 64 | 50.4% | 12.4 | 47.0% |
| Squad Verde | Análise | 82 | 9 | **5** | 66 | 27 | 40.9% | 16.9 | 26.8% |
| Squad Azul | Análise | 88 | 6 | **4** | 71 | 22 | 31.0% | 15.6 | 21.6% |
| Squad Laranja | Relatório | 96 | 2 | **2** | 94 | 12 | 12.8% | 9.8 | 11.5% |
| Squad Laranja | Análise | 75 | 3 | **1** | 64 | 16 | 25.0% | 15.2 | 17.3% |
| Squad Verde | Relatório | 96 | 0 | **0** | 95 | 25 | 26.3% | 11.8 | 7.3% |

### 3.2 Gargalo Crítico — Desligamento do `Bruno` e Entregas Órfãs no `Squad Azul`

As observações revelam que o analista **`Bruno`** (`Squad Azul`, 111 entregas históricas) desligou-se da empresa (`"Bruno (saiu)"` em 7 linhas e `"redistribuir?"` em 6 linhas), mas **suas demandas nunca foram reatribuídas**:

- Existem **23 entregas em aberto** ainda vinculadas ao `Bruno` (**34.3%** de toda a fila aberta da agência).
- Dessas 23 entregas órfãs, **20 já estão atrasadas no corte `31/10/2026`** — ou seja, **o passivo de um único ex-colaborador responde por 40.8% de todos os atrasos em aberto da Conversion**.

| Analista | Squad Padrão | Status | Total de Entregas | Em Aberto |
|---|---|---|---:|---:|
| Bruno | Squad Azul | **Inativo (saiu)** | 108 | **23** |
| Paula | Squad Verde | Ativo | 103 | **7** |
| Ana | Squad Azul | Ativo | 128 | **6** |
| Lucas | Squad Laranja | Ativo | 107 | **5** |
| Rafael | Squad Verde | Ativo | 96 | **5** |
| Felipe | Squad Laranja | Ativo | 92 | **5** |
| Diego | Squad Azul | Ativo | 80 | **5** |
| Juliana | Squad Verde | Ativo | 89 | **4** |
| Marcos | Squad Verde | Ativo | 88 | **4** |
| Camila | Squad Laranja | Ativo | 104 | **3** |

### 3.3 Diferença Estrutural de Fluxo por Tipo (`Relatório` vs. `Conteúdo` e `Análise`)

- **Relatórios não têm etapa real de aprovação de planejamento:** **290 de 300 relatórios (96.7%)** não possuem aprovação de planejamento (estavam vazios ou marcados como `N/A`/`não se aplica`), com baixíssimo retrabalho (**10.3%** com revisão). Forçar aprovação de planejamento em relatórios criaria burocracia artificial.
- **Conteúdo e Análise concentram o ciclo de revisão com o cliente:** `Conteúdo` apresenta **42.7%** de entregas com revisões (chegando a 3 rodadas) e `Análise` apresenta **22.0%**. Além disso, detectaram-se **5 entregas** (`id=366, 700, 847, 860, 892`) em que a produção seguiu até aprovação final mesmo com `aprovado_planejamento = Não` (`planning_rejected_but_approved`), evidenciando falta de trava de processo na planilha.

### 3.4 Cláusulas Contratuais e Retrabalho Escondidos em `observacoes` (Dor #2 e Dor #3)

Regras críticas de SLA e governança estavam invisíveis em texto livre, gerando descumprimento recorrente e falta de rastreabilidade:

1. **SLA contratual de relatório até o dia 5 (11 clientes):** `Agro Verde, Café Montanha, Cosméticos Bela, Escola Saber Mais, Farmácia Bem Estar, Grupo Vértice Saúde, Hotel Mirante, Imobiliária Lar, Logística Rápida, Moda Urbana, TechNova Software`. Cruzando `fact_deliveries` com `dim_date` sobre os **128 relatórios entregues** desses clientes, apenas **26 (20.31%)** foram entregues até o dia 5 do mês — **102 relatórios violaram a janela contratual** porque a planilha aplicava prazo genérico no dia 10.
2. **Revisão obrigatória do PO (8 clientes):** `AutoPeças Rodas, Café Montanha, Construtora Horizonte, Cosméticos Bela, Editora Páginas, Seguros Confia, TechNova Software, Ótica Visão` exigem validação do Product Owner antes da conclusão de conteúdo.
3. **Revisão obrigatória do Jurídico (2 clientes):** `Banco Prisma, Grupo Vértice Saúde` passam por compliance jurídico, elevando o tempo de aprovação.
4. **Histórico informal de renegociações e refações:** dezenas de observações registram *"prazo renegociado com o cliente para DD/MM"*, *"voltou p/ ajuste em DD/MM, reenviado"* e *"reaberto em DD/MM - cliente pediu refação"* sem histórico estruturado de quem aprovou ou alterou cada prazo.

---

## 4. Recomendações de Produto Implementadas na Plataforma

| Problema Diagnosticado na Planilha | Solução Implementada no Produto |
|---|---|
| Mistura entre atraso passado e fila atrasada hoje | KPIs independentes **"Em atraso agora"** (com seletor de data de referência: corte `31/10/2026` ou data atual) e **"Entregues fora do prazo"**, apoiados no Star Schema (`fact_deliveries`). |
| 23 entregas órfãs do `Bruno` paradas sem dono | Flag `is_active = false` no cadastro de responsáveis, indicador dedicado de **Entregas Órfãs (`needs_reassignment`)** e ação rápida de redistribuição com registro na timeline. |
| Relatórios não passam por planejamento, mas Conteúdo/Análise sim | Máquina de estados adaptativa na criação: `Relatório` nasce direto `Em produção` (`not_applicable`), enquanto `Conteúdo` e `Análise` nascem em `Aguardando planejamento`. |
| Perda de contexto em renegociações, ressalvas e ajustes | Tabela `delivery_events` registrando linha do tempo auditável (importação, aprovações com/sem ressalvas, pedidos de ajuste com motivo obrigatório + incremento automático de `revision_count`). |
| Clientes cobrando status por e-mail e risco de vazamento | **Portal do Cliente** com isolamento multi-tenant estrito (`role = client` enxerga e aprova exclusivamente entregas do próprio `client_id`) e destaque das regras contratuais (SLA dia 5, PO, Jurídico). |
| Links textuais quebrados (`pasta do cliente`, `ver drive`) | Validação de URL (`http/https`) nos novos envios para aprovação, mantendo referências legadas separadas em `delivery_reference`. |

### Contas de Demonstração Semeadas no Bootstrap

| Perfil | E-mail | Senha | Contexto para Avaliação |
|---|---|---|---|
| Analista | `analista@conversion.com.br` | `conversion123` | Visão completa da agência (995 entregas), KPIs de SLA, filtros e fila órfã do `Bruno` |
| Cliente | `cliente.vertice@conversion.com.br` | `conversion123` | `Grupo Vértice Saúde` (3 grafias unificadas, SLA dia 5 + Jurídico, 1 em planejamento `#971` e 1 em aprovação `#936`) |
| Cliente | `cliente.sorriso@conversion.com.br` | `conversion123` | `Clínica Sorriso` (1 em planejamento `#976`, 1 em aprovação `#957`, 1 em ajuste `#956` e ressalvas `#866`) |
| Cliente | `cliente.technova@conversion.com.br` | `conversion123` | `TechNova Software` (3 grafias unificadas, SLA dia 5 + PO, 1 em aprovação `#995` e 2 em produção) |
| Cliente | `cliente.alfa@conversion.com.br` | `conversion123` | `Loja Alfa` (4 grafias unificadas incluindo `Ltda`, entregas em aberto órfãs do `Bruno` `#901` e `#963`) |
| Cliente | `cliente.sabermais@conversion.com.br` | `conversion123` | `Escola Saber Mais` (maior carteira com 50 entregas, SLA dia 5, múltiplas revisões e entregas em produção) |
