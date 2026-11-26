from __future__ import annotations

from datetime import date
from pathlib import Path
from typing import Any

import pandas as pd
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.etl.load import DEMO_USERS
from app.etl.transform import DEFAULT_CUTOFF_DATE, TransformResult

DELIVERY_TYPE_LABELS_PT: dict[str, str] = {
    "report": "Relatório",
    "analysis": "Análise",
    "content": "Conteúdo",
}

STATUS_LABELS_PT: dict[str, str] = {
    "pending_planning": "Aguardando planejamento",
    "in_production": "Em produção",
    "pending_approval": "Aguardando aprovação",
    "changes_requested": "Ajuste solicitado",
    "approved": "Aprovado",
    "cancelled": "Cancelado",
}

FLAG_DESCRIPTIONS_PT: dict[str, str] = {
    "missing_due_date": "Entrega sem `data_prevista` preenchida na origem",
    "inferred_year": "Data no formato `dd/mmm` sem ano explícito (ano inferido pela solicitação/virada de ano)",
    "inactive_assignee_open": "Entrega em aberto alocada a responsável inativo (`Bruno`)",
    "non_url_link": "Campo `link` preenchido com referência textual (`pasta do cliente`, `no e-mail`, `ver drive`)",
    "missing_delivered_date": "Entrega concluída/aprovada sem `data_entrega` registrada",
    "duplicate_merged": "ID legado duplicado na planilha e consolidado no pipeline Pandas",
    "status_approval_conflict": "Conflito entre `status` aberto/em aprovação e `aprovado_entrega` já marcado como aprovado",
    "delivered_while_in_production": "Data de entrega preenchida enquanto `status` permanecia em produção",
    "cancelled_in_notes": "Cancelamento explícito registrado apenas em `observacoes` com `status` desatualizado",
    "invalid_revision_count": "Quantidade de revisões inválida (`-1`, `99`), convertida para `NULL`",
    "planning_rejected_but_approved": "Planejamento marcado como `Não` (reprovado), mas entrega final aprovada",
    "inferred_type": "Coluna `tipo_entrega` vazia na origem, inferida deterministicamente pelo `titulo`",
    "suspended_in_notes": "Demanda suspensa/pausada a pedido do cliente registrada em `observacoes`",
    "textual_revision_parsed": "Revisão preenchida por extenso (`duas`, `2x`, `1 ou 2`), convertida para inteiro `2`",
    "delivered_before_requested": "Anomalia temporal: `data_entrega` anterior à `data_solicitacao`",
}


def _compute_squad_type_breakdown(
    deliveries_df: pd.DataFrame,
    reference_date: date,
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    grouped = deliveries_df.groupby(["squad_name", "delivery_type"], sort=True)
    for (squad_name, dtype), grp in grouped:
        open_grp = grp[~grp["status"].isin(["approved", "cancelled"])]
        overdue_open = open_grp[open_grp["due_date"].notna() & (open_grp["due_date"] < reference_date)]
        eval_done = grp[(grp["status"] == "approved") & grp["due_date"].notna() & grp["delivered_date"].notna()]
        late_done = eval_done[eval_done["delivered_date"] > eval_done["due_date"]]
        lead_times = [
            (row["delivered_date"] - row["requested_date"]).days
            for _, row in grp[grp["delivered_date"].notna()].iterrows()
        ]
        reworked = grp[grp["revision_count"].map(lambda v: (v or 0) > 0)]
        rows.append(
            {
                "squad_name": str(squad_name),
                "delivery_type": str(dtype),
                "type_label": DELIVERY_TYPE_LABELS_PT.get(str(dtype), str(dtype)),
                "total": int(len(grp)),
                "open_count": int(len(open_grp)),
                "overdue_open_count": int(len(overdue_open)),
                "completed_eval": int(len(eval_done)),
                "late_done_count": int(len(late_done)),
                "late_done_pct": round(100.0 * len(late_done) / len(eval_done), 1) if len(eval_done) else 0.0,
                "avg_lead_days": round(sum(lead_times) / len(lead_times), 1) if lead_times else 0.0,
                "rework_pct": round(100.0 * len(reworked) / len(grp), 1) if len(grp) else 0.0,
            }
        )
    return sorted(rows, key=lambda r: (-r["overdue_open_count"], -r["late_done_pct"], r["squad_name"]))


def _compute_day5_sla_stats(deliveries_df: pd.DataFrame, day5_clients: list[str]) -> dict[str, Any]:
    sub = deliveries_df[
        deliveries_df["client_name"].isin(day5_clients)
        & (deliveries_df["delivery_type"] == "report")
        & deliveries_df["delivered_date"].notna()
    ]
    total = int(len(sub))
    within_day5 = int(sub["delivered_date"].map(lambda d: d.day <= 5).sum()) if total else 0
    breached = total - within_day5
    compliance_pct = round(100.0 * within_day5 / total, 2) if total else 0.0
    return {
        "evaluated_reports": total,
        "within_day5": within_day5,
        "breached_day5": breached,
        "compliance_pct": compliance_pct,
    }


def _query_star_schema_snapshot(session: Session | None) -> dict[str, Any] | None:
    if session is None:
        return None
    row = session.execute(
        text(
            """
            SELECT
                COUNT(*) AS total_fact_rows,
                COUNT(*) FILTER (WHERE is_delivered_late) AS delivered_late_rows,
                COUNT(*) FILTER (WHERE is_currently_overdue_at_cutoff) AS overdue_cutoff_rows,
                COUNT(*) FILTER (WHERE needs_reassignment) AS needs_reassignment_rows,
                COUNT(*) FILTER (WHERE has_quality_anomaly) AS anomaly_rows
            FROM fact_deliveries
            """
        )
    ).mappings().one()
    return {k: int(v) for k, v in row.items()}


def build_diagnostics_markdown(
    transform_result: TransformResult,
    session: Session | None = None,
    reference_date: date = DEFAULT_CUTOFF_DATE,
) -> str:
    summary = transform_result.diagnostics_summary
    deliveries_df = transform_result.deliveries_df
    assignees_df = transform_result.assignees_df

    sla = summary["sla_snapshot"]
    date_range = summary["date_range"]
    date_fmts = summary["date_format_counts"]
    flag_counts: dict[str, int] = summary["quality_flag_counts"]
    contract_clients = summary["contract_rules_clients"]
    day5_stats = _compute_day5_sla_stats(deliveries_df, contract_clients["day_5_sla"])
    squad_breakdown = _compute_squad_type_breakdown(deliveries_df, reference_date)
    star_snapshot = _query_star_schema_snapshot(session)

    open_df = deliveries_df[~deliveries_df["status"].isin(["approved", "cancelled"])]
    bruno_open_df = open_df[open_df["assignee_name"] == "Bruno"]
    bruno_overdue_count = int(
        (bruno_open_df["due_date"].notna() & (bruno_open_df["due_date"] < reference_date)).sum()
    )

    reports_df = deliveries_df[deliveries_df["delivery_type"] == "report"]
    reports_na_count = int((reports_df["planning_approval_status"] == "not_applicable").sum())
    reports_na_pct = round(100.0 * reports_na_count / len(reports_df), 1) if len(reports_df) else 0.0

    content_df = deliveries_df[deliveries_df["delivery_type"] == "content"]
    analysis_df = deliveries_df[deliveries_df["delivery_type"] == "analysis"]
    squad_counts_txt = ", ".join(
        f"`{srow['name']}` ({int(srow['delivery_count'])})"
        for _, srow in transform_result.squads_df.iterrows()
    )
    report_rework_pct = round(100.0 * reports_df["revision_count"].map(lambda v: (v or 0) > 0).sum() / len(reports_df), 1)
    content_rework_pct = round(100.0 * content_df["revision_count"].map(lambda v: (v or 0) > 0).sum() / len(content_df), 1)
    analysis_rework_pct = round(100.0 * analysis_df["revision_count"].map(lambda v: (v or 0) > 0).sum() / len(analysis_df), 1)

    lines: list[str] = [
        "# Diagnóstico de Dados e Processos — Controle de Entregas (Conversion)",
        "",
        f"> **Resumo em uma frase:** A auditoria automatizada via Pandas sobre `controle_entregas.xlsx` consolidou **{summary['raw_row_count']} linhas brutas em {summary['deduplicated_row_count']} entregas únicas** de **{summary['canonical_client_count']} clientes**, expondo **{summary['anomalous_delivery_count']} registros com anomalias de preenchimento** ({round(100.0 * summary['anomalous_delivery_count'] / summary['deduplicated_row_count'], 2):.2f}% da base) e provando que o passivo crítico da operação combina **{sla['historical_late_rate_pct']:.2f}% de atraso histórico** com **{sla['open_overdue_at_cutoff_count']} entregas vencidas em aberto** no corte `31/10/2026` — das quais **{bruno_overdue_count} pertencem a um único analista desligado (`Bruno`)**.",
        "",
        "---",
        "",
        "## 1. Resumo Executivo e Visão Geral da Base",
        "",
        "O pipeline de saneamento (`backend/app/etl/`) processa a planilha legada de forma determinística e auditável, alimentando simultaneamente o núcleo transacional (3NF) e a camada analítica em **Star Schema** (`fact_deliveries`, `dim_client`, `dim_assignee`, `dim_delivery_type`, `dim_status`, `dim_date`).",
        "",
        "| Indicador Estrutural | Planilha Bruta | Base Saneada (Banco) | Observação Executiva |",
        "|---|---:|---:|---|",
        f"| Linhas / Entregas | {summary['raw_row_count']} | **{summary['deduplicated_row_count']}** | {summary['duplicate_id_count']} IDs duplicados reconciliados sem perda de histórico |",
        f"| Clientes distintos | {summary['raw_distinct_clients']} | **{summary['canonical_client_count']}** | Variações de caixa, acentuação, espaço e sufixo `Ltda` unificadas |",
        "| Tipos de entrega | 11 rótulos + 4 vazios | **3 tipos canônicos** | `Relatório` (300), `Conteúdo` (450) e `Análise` (245), preservando `raw_subtype` |",
        f"| Status de fluxo | {summary['raw_distinct_statuses']} variações | **6 status de funil** | Máquina de estados padronizada e alinhada às colunas de aprovação |",
        f"| Squads | {summary['squad_count']} | **{summary['squad_count']}** | {squad_counts_txt} |",
        f"| Analistas responsáveis | {summary['assignee_count']} | **9 ativos + 1 inativo** | `Bruno` marcado como inativo (`is_active = false`) com alerta de redistribuição |",
        f"| Janela temporal (solicitação) | `{date_range['min_requested_date']}` a `{date_range['max_requested_date']}` | **12 meses** | Prazos até `{date_range['max_due_date']}` e entregas registradas até `{date_range['max_delivered_date']}` |",
        f"| Entregas com flag de qualidade | — | **{summary['anomalous_delivery_count']} (18,89%)** | Anomalias catalogadas em `quality_flags` (JSONB) para rastreabilidade completa |",
        "",
    ]

    if star_snapshot is not None:
        lines.extend(
            [
                f"Validação cruzada na view analítica `fact_deliveries` (PostgreSQL): **{star_snapshot['total_fact_rows']}** fatos carregados, **{star_snapshot['delivered_late_rows']}** entregas concluídas fora do prazo, **{star_snapshot['overdue_cutoff_rows']}** em atraso aberto no corte `31/10/2026` e **{star_snapshot['needs_reassignment_rows']}** pendentes de redistribuição imediata.",
                "",
            ]
        )

    lines.extend(
        [
            "### Distribuição da Carteira Saneada por Status e Tipo",
            "",
            "| Status Canônico | Rótulo na Plataforma | Quantidade | % da Carteira |",
            "|---|---|---:|---:|",
        ]
    )

    total_clean = summary["deduplicated_row_count"]
    for status_key in (
        "approved",
        "in_production",
        "cancelled",
        "pending_approval",
        "pending_planning",
        "changes_requested",
    ):
        cnt = summary["canonical_status_counts"].get(status_key, 0)
        pct = round(100.0 * cnt / total_clean, 2)
        lines.append(f"| `{status_key}` | {STATUS_LABELS_PT[status_key]} | {cnt} | {pct:.2f}% |")

    lines.extend(
        [
            "",
            "---",
            "",
            "## 2. Achados de Qualidade e Saneamento Aplicado no Pandas",
            "",
            "### 2.1 Consolidação de Duplicidades (`12` IDs repetidos: `1.007` → `995` entregas)",
            "",
            "Foram identificados exatamente **12 pares de registros compartilhando o mesmo `id`** (24 linhas brutas). No pipeline Pandas, a deduplicação ordena os candidatos por **(1) maturidade do status canônico**, **(2) especificidade do status original** (`Aprovado` prevalece sobre `Entregue`/`ok`), **(3) completude de campos preenchidos e subtipo específico** (`Auditoria`, `conteúdo blog`, `Relatório mensal`) e **(4) posição mais recente na planilha**, mesclando observações e ressalvas (`id=866` preserva `approved_with_caveats`) e gravando a flag `duplicate_merged`:",
            "",
            "| ID Original | Linhas Excel | Clientes na Origem | Tipos na Origem | Status na Origem | Registro Consolidado |",
            "|---:|---|---|---|---|---|",
        ]
    )

    for merge in summary["duplicate_merges"]:
        rows_txt = ", ".join(str(r) for r in merge["source_rows"])
        clients_txt = " / ".join(dict.fromkeys(merge["raw_clients"]))
        types_txt = " / ".join(dict.fromkeys(merge["raw_types"]))
        statuses_txt = " / ".join(dict.fromkeys(merge["raw_statuses"]))
        resolved_txt = f"{merge['resolved_client']} · `{merge['resolved_type']}` ({merge['resolved_subtype']}) · `{merge['resolved_status']}`"
        lines.append(
            f"| `{merge['legacy_id']}` | {rows_txt} | {clients_txt} | {types_txt} | {statuses_txt} | {resolved_txt} |"
        )

    lines.extend(
        [
            "",
            "### 2.2 Padronização de Clientes (`32` grafias → `25` clientes canônicos)",
            "",
            "A coluna `cliente` apresentava **32 grafias distintas** para **25 empresas reais**. O pipeline remove espaços excedentes, sufixos societários (`Ltda`), diferenças de caixa e omissão de acentos/nomes compostos:",
            "",
            "| Cliente Canônico | Grafias Encontradas na Planilha | Entregas Únicas | Regras Contratuais Extraídas |",
            "|---|---|---:|---|",
        ]
    )

    clients_indexed = transform_result.clients_df.set_index("name")
    for cname, variants in sorted(summary["client_variant_groups"].items()):
        crow = clients_indexed.loc[cname]
        rules: list[str] = []
        if pd.notna(crow["contract_due_day"]) and crow["contract_due_day"] is not None:
            rules.append(f"Relatório até dia {int(crow['contract_due_day'])}")
        if bool(crow["requires_po_review"]):
            rules.append("Revisão do PO")
        if bool(crow["requires_legal_review"]):
            rules.append("Revisão do Jurídico")
        rules_txt = ", ".join(rules) if rules else "Fluxo padrão"
        variants_txt = ", ".join(f"`{v}`" for v in variants)
        lines.append(f"| **{cname}** | {variants_txt} | {int(crow['delivery_count'])} | {rules_txt} |")

    lines.extend(
        [
            "",
            "### 2.3 Normalização de Tipos de Entrega (`11` variações + `4` vazios → `3` categorias)",
            "",
            "- **`report` (Relatório — 300 entregas):** agrupa `Relatório` (193), `Relatorio` (56), `Relatório mensal` (53) + 1 registro vazio inferido (`id=766`, *\"Relatório mensal 08/2026\"*).",
            "- **`content` (Conteúdo — 450 entregas):** agrupa `Conteúdo` (187), `conteúdo blog` (91), `Artigo` (88), `Conteudo` (88) + 2 registros vazios inferidos (`id=38` e `id=240`, prefixo *\"Artigo:\"*).",
            "- **`analysis` (Análise — 245 entregas):** agrupa `Análise` (100), `Análise técnica` (55), `Auditoria` (49), `Analise` (43) + 1 registro vazio inferido (`id=454`, *\"Pesquisa de palavras-chave\"*, 100% consistente com as outras 44 ocorrências desse título na base).",
            "- O valor textual original é preservado em `raw_subtype` para análises granulares de BI (ex.: separar *Auditoria* de *Análise técnica*), e os 4 registros sem tipo recebem `inferred_type`.",
            "",
            "### 2.4 Reconciliação de Status (`22` rótulos) e Colunas de Aprovação",
            "",
            "A planilha misturava caixa, abreviações informais e informações contraditórias entre `status`, `aprovado_planejamento`, `aprovado_entrega` e `observacoes`. As regras determinísticas aplicadas no pipeline são:",
            "",
            "1. **Concluídos/Aprovados (`approved` — 909 entregas):** consolida `Aprovado` (532), `APROVADO` (58), `aprovado` (58), `aprovado pelo cliente` (57), `ok` (49) e `finalizado` (45). Inclui também `Entregue` (61), `entregue ` (60) e `enviado` (1) **após verificar `aprovado_entrega`**: nos 122 casos da planilha, `aprovado_entrega` estava preenchido como aprovado (`Sim`, `sim`, `S`, `ok` ou `aprovado c/ ressalvas`). Caso `aprovado_entrega` estivesse pendente, a regra direciona para `pending_approval`.",
            "2. **Aguardando Aprovação Final (`pending_approval` — 12 entregas):** consolida `Entrega em aprovação` (8), `aguardando aprovação` (2), `com o cliente` (1) e `Aguardando cliente` (quando não cancelado em observações). Nos **4 casos** recentes (`id=936, 957, 973, 980`) em que o status dizia explicitamente *aguardando aprovação* mas `aprovado_entrega` já trazia `Sim`/`S`/`aprovado c/ ressalvas` por cópia prematura na planilha, o sistema preserva `status = pending_approval`, normaliza `final_approval_status = pending` para evitar contradição visual no portal do cliente e audita o conflito com `status_approval_conflict`.",
            "3. **Aguardando Planejamento (`pending_planning` — 6 entregas):** na planilha bruta não existia o texto *\"Aguardando planejamento\"*; demandas recém-criadas entravam direto como `Em produção` com `aprovado_planejamento` em branco. Para entregas de `Conteúdo` e `Análise` em aberto sem data de entrega e sem aprovação de planejamento (`id=951, 971, 976, 981, 984, 985`), o pipeline classifica corretamente em `pending_planning`.",
            "4. **Em Produção (`in_production` — 44 entregas):** consolida `Em produção`, `Em andamento`, `em produçao`, `fazendo` e `em produção` que já têm planejamento validado (ou são `Relatório`, onde o planejamento é `not_applicable`). Os **8 registros** em produção com `aprovado_entrega` preenchido recebem `status_approval_conflict`, e os **11 registros** em produção com `data_entrega` preenchida recebem `delivered_while_in_production`.",
            "5. **Ajuste Solicitado (`changes_requested` — 5 entregas):** consolida `Ajuste solicitado` (4) e `voltou pra ajuste` (1), todos com `aprovado_entrega = Não` (`rejected`).",
            "6. **Cancelados (`cancelled` — 19 entregas):** soma os **12 cancelamentos explícitos** em `status` (`Cancelado` [8] e `cancelado` [4]) aos **7 cancelamentos registrados apenas em `observacoes`** (`CANCELADO pelo cliente em reunião` [3] e `cliente cancelou, não fazer` [4], marcados com `cancelled_in_notes`), impedindo que demandas mortas inflem os indicadores de atraso em aberto. Já os **3 casos** de pausa (`suspenso - cliente pediu pra parar`) permanecem abertos com alerta `suspended_in_notes`.",
            "",
            "### 2.5 Padronização de Datas Heterogêneas (`37` seriais Excel + `41` datas sem ano)",
            "",
            "| Coluna Original | ISO (`YYYY-MM-DD`) | BR (`DD/MM/YYYY`) | Serial Excel (`1899-12-30`) | Sem Ano (`DD/MMM`) | Vazias |",
            "|---|---:|---:|---:|---:|---:|",
        ]
    )

    for col_name in ("data_solicitacao", "data_prevista", "data_entrega"):
        bucket = date_fmts[col_name]
        iso_cnt = bucket.get("iso_timestamp", 0) + bucket.get("iso_date", 0)
        br_cnt = bucket.get("br_dd_mm_yyyy", 0) + bucket.get("br_dd_mm_yy", 0)
        serial_cnt = bucket.get("excel_serial", 0)
        dm_cnt = bucket.get("yearless_dd_mmm", 0)
        empty_cnt = bucket.get("empty", 0)
        lines.append(f"| `{col_name}` | {iso_cnt} | {br_cnt} | {serial_cnt} | **{dm_cnt}** | {empty_cnt} |")

    lines.extend(
        [
            "",
            "- **Inferência de ano (`inferred_year` — 41 ocorrências):** quando `data_prevista` (17) ou `data_entrega` (16) vem em `dd/mmm`, herda-se o ano de `data_solicitacao`, aplicando virada automática de ano (`+1`) quando o mês previsto/entregue é anterior ao mês solicitado (nov/dez 2025 → jan 2026). Nos **8 casos** em que a própria `data_solicitacao` veio sem ano (ex.: `id=156` com `28/dez` e prazo `2026-01-12`), o ano `2025` é inferido simetricamente a partir do prazo explícito.",
            "",
            "### 2.6 Revisões, Links e Consolidação Completa das Flags de Qualidade",
            "",
            "- **Revisões (`num_revisoes`):** valores por extenso (`duas`, `2x`, `1 ou 2` — 3 entregas) foram convertidos para `2` com flag `textual_revision_parsed`; valores impossíveis (`-1` em 2 entregas únicas e `99` em 3 entregas — total de 5 entregas) viraram `NULL` com flag `invalid_revision_count`; 2 células em branco assumiram `0`.",
            "- **Links de entregáveis (`link`):** **928 URLs válidas** (`https://...`) foram preservadas em `delivery_url`, enquanto **20 referências informais** (`pasta do cliente` [9], `no e-mail` [6], `ver drive` [5]) foram isoladas em `delivery_reference` com flag `non_url_link`, evitando links quebrados na interface.",
            "",
            "| Flag de Qualidade (`quality_flags`) | Entregas Afetadas | % da Base (995) | Regra de Detecção e Saneamento |",
            "|---|---:|---:|---|",
        ]
    )

    for flag_name, count in flag_counts.items():
        pct = round(100.0 * count / total_clean, 2)
        desc = FLAG_DESCRIPTIONS_PT.get(flag_name, flag_name)
        lines.append(f"| `{flag_name}` | **{count}** | {pct:.2f}% | {desc} |")

    lines.extend(
        [
            "",
            "---",
            "",
            "## 3. Leitura de Processo e Gargalos Operacionais",
            "",
            "### 3.1 Dor #1 — Visibilidade Real de Atrasos: Passado Concluído vs. Passivo em Aberto",
            "",
            "Na planilha manual, misturavam-se entregas já finalizadas com atraso, entregas abertas vencidas e demandas canceladas apenas no campo de observações. Separando os conceitos na `fact_deliveries` (corte da base em **`31/10/2026`**):",
            "",
            f"- **Entregues fora do prazo (atraso histórico):** das **{sla['completed_evaluable_count']}** entregas concluídas com prazo e data de entrega preenchidos, **{sla['delivered_late_historical_count']} ({sla['historical_late_rate_pct']:.2f}%)** foram entregues após a data prevista.",
            f"- **Em atraso agora (passivo aberto no corte `31/10/2026`):** das **{sla['open_deliveries_count']}** entregas realmente em aberto, **{sla['open_overdue_at_cutoff_count']} ({round(100.0 * sla['open_overdue_at_cutoff_count'] / sla['open_deliveries_count'], 2):.2f}%)** já ultrapassaram a data prevista (sem saneamento dos 7 cancelamentos escondidos em `observacoes`, esse número seria falsamente inflado para 56).",
            "",
            "| Squad | Tipo de Entrega | Total | Em Aberto | Em Atraso no Corte (`31/10`) | Concluídas Avaliáveis | Entregues c/ Atraso | % Atraso Histórico | Lead Time Médio (dias) | % Retrabalho (`rev > 0`) |",
            "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|",
        ]
    )

    for row in squad_breakdown:
        lines.append(
            f"| {row['squad_name']} | {row['type_label']} | {row['total']} | {row['open_count']} | "
            f"**{row['overdue_open_count']}** | {row['completed_eval']} | {row['late_done_count']} | "
            f"{row['late_done_pct']:.1f}% | {row['avg_lead_days']:.1f} | {row['rework_pct']:.1f}% |"
        )

    lines.extend(
        [
            "",
            "### 3.2 Gargalo Crítico — Desligamento do `Bruno` e Entregas Órfãs no `Squad Azul`",
            "",
            f"As observações revelam que o analista **`Bruno`** (`Squad Azul`, 111 entregas históricas) desligou-se da empresa (`\"Bruno (saiu)\"` em 7 linhas e `\"redistribuir?\"` em 6 linhas), mas **suas demandas nunca foram reatribuídas**:",
            "",
            f"- Existem **{len(bruno_open_df)} entregas em aberto** ainda vinculadas ao `Bruno` (**{round(100.0 * len(bruno_open_df) / len(open_df), 1):.1f}%** de toda a fila aberta da agência).",
            f"- Dessas {len(bruno_open_df)} entregas órfãs, **{bruno_overdue_count} já estão atrasadas no corte `31/10/2026`** — ou seja, **o passivo de um único ex-colaborador responde por {round(100.0 * bruno_overdue_count / sla['open_overdue_at_cutoff_count'], 1):.1f}% de todos os atrasos em aberto da Conversion**.",
            "",
            "| Analista | Squad Padrão | Status | Total de Entregas | Em Aberto |",
            "|---|---|---|---:|---:|",
        ]
    )

    for _, arow in assignees_df.sort_values(["is_active", "open_delivery_count", "delivery_count"], ascending=[True, False, False]).iterrows():
        status_badge = "Ativo" if bool(arow["is_active"]) else "**Inativo (saiu)**"
        lines.append(
            f"| {arow['name']} | {arow['default_squad_name']} | {status_badge} | {int(arow['delivery_count'])} | **{int(arow['open_delivery_count'])}** |"
        )

    lines.extend(
        [
            "",
            "### 3.3 Diferença Estrutural de Fluxo por Tipo (`Relatório` vs. `Conteúdo` e `Análise`)",
            "",
            f"- **Relatórios não têm etapa real de aprovação de planejamento:** **{reports_na_count} de {len(reports_df)} relatórios ({reports_na_pct:.1f}%)** não possuem aprovação de planejamento (estavam vazios ou marcados como `N/A`/`não se aplica`), com baixíssimo retrabalho (**{report_rework_pct:.1f}%** com revisão). Forçar aprovação de planejamento em relatórios criaria burocracia artificial.",
            f"- **Conteúdo e Análise concentram o ciclo de revisão com o cliente:** `Conteúdo` apresenta **{content_rework_pct:.1f}%** de entregas com revisões (chegando a 3 rodadas) e `Análise` apresenta **{analysis_rework_pct:.1f}%**. Além disso, detectaram-se **5 entregas** (`id=366, 700, 847, 860, 892`) em que a produção seguiu até aprovação final mesmo com `aprovado_planejamento = Não` (`planning_rejected_but_approved`), evidenciando falta de trava de processo na planilha.",
            "",
            "### 3.4 Cláusulas Contratuais e Retrabalho Escondidos em `observacoes` (Dor #2 e Dor #3)",
            "",
            "Regras críticas de SLA e governança estavam invisíveis em texto livre, gerando descumprimento recorrente e falta de rastreabilidade:",
            "",
            f"1. **SLA contratual de relatório até o dia 5 ({len(contract_clients['day_5_sla'])} clientes):** `{', '.join(contract_clients['day_5_sla'])}`. Cruzando `fact_deliveries` com `dim_date` sobre os **{day5_stats['evaluated_reports']} relatórios entregues** desses clientes, apenas **{day5_stats['within_day5']} ({day5_stats['compliance_pct']:.2f}%)** foram entregues até o dia 5 do mês — **{day5_stats['breached_day5']} relatórios violaram a janela contratual** porque a planilha aplicava prazo genérico no dia 10.",
            f"2. **Revisão obrigatória do PO ({len(contract_clients['po_review'])} clientes):** `{', '.join(contract_clients['po_review'])}` exigem validação do Product Owner antes da conclusão de conteúdo.",
            f"3. **Revisão obrigatória do Jurídico ({len(contract_clients['legal_review'])} clientes):** `{', '.join(contract_clients['legal_review'])}` passam por compliance jurídico, elevando o tempo de aprovação.",
            "4. **Histórico informal de renegociações e refações:** dezenas de observações registram *\"prazo renegociado com o cliente para DD/MM\"*, *\"voltou p/ ajuste em DD/MM, reenviado\"* e *\"reaberto em DD/MM - cliente pediu refação\"* sem histórico estruturado de quem aprovou ou alterou cada prazo.",
            "",
            "---",
            "",
            "## 4. Recomendações de Produto Implementadas na Plataforma",
            "",
            "| Problema Diagnosticado na Planilha | Solução Implementada no Produto |",
            "|---|---|",
            "| Mistura entre atraso passado e fila atrasada hoje | KPIs independentes **\"Em atraso agora\"** (com seletor de data de referência: corte `31/10/2026` ou data atual) e **\"Entregues fora do prazo\"**, apoiados no Star Schema (`fact_deliveries`). |",
            "| 23 entregas órfãs do `Bruno` paradas sem dono | Flag `is_active = false` no cadastro de responsáveis, indicador dedicado de **Entregas Órfãs (`needs_reassignment`)** e ação rápida de redistribuição com registro na timeline. |",
            "| Relatórios não passam por planejamento, mas Conteúdo/Análise sim | Máquina de estados adaptativa na criação: `Relatório` nasce direto `Em produção` (`not_applicable`), enquanto `Conteúdo` e `Análise` nascem em `Aguardando planejamento`. |",
            "| Perda de contexto em renegociações, ressalvas e ajustes | Tabela `delivery_events` registrando linha do tempo auditável (importação, aprovações com/sem ressalvas, pedidos de ajuste com motivo obrigatório + incremento automático de `revision_count`). |",
            "| Clientes cobrando status por e-mail e risco de vazamento | **Portal do Cliente** com isolamento multi-tenant estrito (`role = client` enxerga e aprova exclusivamente entregas do próprio `client_id`) e destaque das regras contratuais (SLA dia 5, PO, Jurídico). |",
            "| Links textuais quebrados (`pasta do cliente`, `ver drive`) | Validação de URL (`http/https`) nos novos envios para aprovação, mantendo referências legadas separadas em `delivery_reference`. |",
            "",
            "### Contas de Demonstração Semeadas no Bootstrap",
            "",
            "| Perfil | E-mail | Senha | Contexto para Avaliação |",
            "|---|---|---|---|",
        ]
    )

    context_by_email = {
        "analista@conversion.com.br": "Visão completa da agência (995 entregas), KPIs de SLA, filtros e fila órfã do `Bruno`",
        "cliente.vertice@conversion.com.br": "`Grupo Vértice Saúde` (3 grafias unificadas, SLA dia 5 + Jurídico, 1 em planejamento `#971` e 1 em aprovação `#936`)",
        "cliente.sorriso@conversion.com.br": "`Clínica Sorriso` (1 em planejamento `#976`, 1 em aprovação `#957`, 1 em ajuste `#956` e ressalvas `#866`)",
        "cliente.technova@conversion.com.br": "`TechNova Software` (3 grafias unificadas, SLA dia 5 + PO, 1 em aprovação `#995` e 2 em produção)",
        "cliente.alfa@conversion.com.br": "`Loja Alfa` (4 grafias unificadas incluindo `Ltda`, entregas em aberto órfãs do `Bruno` `#901` e `#963`)",
        "cliente.sabermais@conversion.com.br": "`Escola Saber Mais` (maior carteira com 50 entregas, SLA dia 5, múltiplas revisões e entregas em produção)",
    }
    for user_spec in DEMO_USERS:
        email = str(user_spec["email"])
        role_pt = "Analista" if user_spec["role"] == "analyst" else "Cliente"
        lines.append(
            f"| {role_pt} | `{email}` | `{user_spec['password']}` | {context_by_email.get(email, '')} |"
        )

    lines.append("")
    return "\n".join(lines)


def write_diagnostics_report(
    transform_result: TransformResult,
    output_path: Path | str,
    session: Session | None = None,
    reference_date: date = DEFAULT_CUTOFF_DATE,
) -> Path:
    if output_path is None or not str(output_path).strip():
        raise ValueError("Invalid output_path: expected a non-empty Markdown file path.")
    resolved = Path(output_path).expanduser().resolve()
    resolved.parent.mkdir(parents=True, exist_ok=True)
    markdown = build_diagnostics_markdown(
        transform_result=transform_result,
        session=session,
        reference_date=reference_date,
    )
    resolved.write_text(markdown, encoding="utf-8")
    return resolved
