from __future__ import annotations

from datetime import date

import pandas as pd
import pytest
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import verify_password
from app.etl.load import DEMO_DEFAULT_PASSWORD, bootstrap_database
from app.etl.transform import transform_deliveries_dataframe
from app.models.entities import Assignee, Client, Delivery, DeliveryEvent, User


@pytest.mark.spec("@spec:AC-001")
def test_deduplication_and_idempotent_bootstrap_consolidation(db_session: Session) -> None:
    first_run = bootstrap_database(
        session=db_session,
        xlsx_path=settings.excel_source_path,
        force=False,
    )
    assert first_run.skipped is False
    assert first_run.raw_row_count == 1007
    assert first_run.loaded_deliveries_count == 995
    assert first_run.clients_count == 25
    assert first_run.squads_count == 3
    assert first_run.assignees_count == 10
    assert first_run.users_seeded_count == 6
    assert first_run.transform_result is not None

    diagnostics = first_run.transform_result.diagnostics_summary
    assert diagnostics["duplicate_id_count"] == 12
    assert diagnostics["raw_distinct_clients"] == 32
    assert diagnostics["canonical_client_count"] == 25
    assert diagnostics["quality_flag_counts"]["duplicate_merged"] == 12

    merged_537 = db_session.scalar(select(Delivery).where(Delivery.legacy_id == 537))
    assert merged_537 is not None
    assert merged_537.status == "approved"
    assert merged_537.raw_subtype == "Artigo"
    assert "duplicate_merged" in merged_537.quality_flags

    merged_866 = db_session.scalar(select(Delivery).where(Delivery.legacy_id == 866))
    assert merged_866 is not None
    assert merged_866.status == "approved"
    assert merged_866.final_approval_status == "approved_with_caveats"
    assert merged_866.requested_date == date(2026, 9, 14)
    assert "duplicate_merged" in merged_866.quality_flags

    merged_786 = db_session.scalar(select(Delivery).where(Delivery.legacy_id == 786))
    assert merged_786 is not None
    assert merged_786.client.name == "Loja Alfa"

    vertice = db_session.scalar(select(Client).where(Client.name == "Grupo Vértice Saúde"))
    assert vertice is not None
    assert vertice.contract_due_day == 5
    assert vertice.requires_legal_review is True

    technova = db_session.scalar(select(Client).where(Client.name == "TechNova Software"))
    assert technova is not None
    assert technova.contract_due_day == 5
    assert technova.requires_po_review is True

    analyst_user = db_session.scalar(select(User).where(User.email == "analista@conversion.com.br"))
    assert analyst_user is not None
    assert verify_password(DEMO_DEFAULT_PASSWORD, analyst_user.password_hash) is True

    events_before = int(db_session.scalar(select(func.count()).select_from(DeliveryEvent)) or 0)
    second_run = bootstrap_database(
        session=db_session,
        xlsx_path=settings.excel_source_path,
        force=False,
    )
    assert second_run.skipped is True
    assert second_run.loaded_deliveries_count == 995
    events_after = int(db_session.scalar(select(func.count()).select_from(DeliveryEvent)) or 0)
    assert events_after == events_before

    fact_count = int(db_session.execute(text("SELECT COUNT(*) FROM fact_deliveries")).scalar_one())
    assert fact_count == 995


@pytest.mark.spec("@spec:AC-002")
def test_heterogeneous_dates_revisions_links_types_and_inactive_bruno(db_session: Session) -> None:
    raw_rows = [
        {
            "id": "101",
            "cliente": "Loja Alfa Ltda",
            "tipo_entrega": None,
            "titulo": "Relatório mensal 12/2025",
            "squad": "Squad Azul",
            "responsavel": "Ana",
            "data_solicitacao": "45992",
            "data_prevista": "10/dez",
            "data_entrega": "09/12/2025",
            "status": "Entregue",
            "aprovado_planejamento": None,
            "aprovado_entrega": "Sim",
            "num_revisoes": "duas",
            "link": "ver drive",
            "observacoes": "contrato: relatório até dia 5",
        },
        {
            "id": "102",
            "cliente": "Technova",
            "tipo_entrega": None,
            "titulo": "Artigo: guia completo de segurança",
            "squad": "Squad Azul",
            "responsavel": "Bruno",
            "data_solicitacao": "28/dez",
            "data_prevista": "12/01/2026",
            "data_entrega": "15/jan",
            "status": "Entrega em aprovação",
            "aprovado_planejamento": "Sim",
            "aprovado_entrega": None,
            "num_revisoes": "1 ou 2",
            "link": "no e-mail",
            "observacoes": "Bruno (saiu)",
        },
        {
            "id": "103",
            "cliente": "Grupo Vertice Saude",
            "tipo_entrega": None,
            "titulo": "Pesquisa de palavras-chave",
            "squad": "Squad Verde",
            "responsavel": "Bruno",
            "data_solicitacao": "2026-10-02",
            "data_prevista": "16/10/26",
            "data_entrega": None,
            "status": "Em produção",
            "aprovado_planejamento": "S",
            "aprovado_entrega": None,
            "num_revisoes": "-1",
            "link": "pasta do cliente",
            "observacoes": "redistribuir?",
        },
        {
            "id": "104",
            "cliente": "Vértice Saúde",
            "tipo_entrega": "Conteúdo",
            "titulo": "Artigo: checklist de planos",
            "squad": "Squad Verde",
            "responsavel": "Bruno",
            "data_solicitacao": "2026-09-01 00:00:00",
            "data_prevista": "2026-09-10 00:00:00",
            "data_entrega": "2026-09-08 00:00:00",
            "status": "Aprovado",
            "aprovado_planejamento": "Sim",
            "aprovado_entrega": "Sim",
            "num_revisoes": "99",
            "link": "https://drive.google.com/file/d/999999",
            "observacoes": None,
        },
        {
            "id": "105",
            "cliente": "loja alfa ",
            "tipo_entrega": "Artigo",
            "titulo": "Artigo: tendências de mercado",
            "squad": "Squad Laranja",
            "responsavel": "Camila",
            "data_solicitacao": "2026-10-10",
            "data_prevista": "20/out",
            "data_entrega": "2026-10-18",
            "status": "finalizado",
            "aprovado_planejamento": "ok",
            "aprovado_entrega": "ok",
            "num_revisoes": "2x",
            "link": "https://docs.google.com/document/d/abc123",
            "observacoes": None,
        },
    ]

    result = transform_deliveries_dataframe(pd.DataFrame(raw_rows))
    by_id = result.deliveries_df.set_index("legacy_id")

    r101 = by_id.loc[101]
    assert r101["client_name"] == "Loja Alfa"
    assert r101["delivery_type"] == "report"
    assert r101["planning_approval_status"] == "not_applicable"
    assert r101["status"] == "approved"
    assert r101["requested_date"] == date(2025, 12, 1)
    assert r101["due_date"] == date(2025, 12, 10)
    assert r101["delivered_date"] == date(2025, 12, 9)
    assert int(r101["revision_count"]) == 2
    assert r101["delivery_url"] is None
    assert r101["delivery_reference"] == "ver drive"
    assert {"inferred_type", "inferred_year", "non_url_link", "textual_revision_parsed"} <= set(r101["quality_flags"])

    r102 = by_id.loc[102]
    assert r102["client_name"] == "TechNova Software"
    assert r102["delivery_type"] == "content"
    assert r102["status"] == "pending_approval"
    assert r102["requested_date"] == date(2025, 12, 28)
    assert r102["due_date"] == date(2026, 1, 12)
    assert r102["delivered_date"] == date(2026, 1, 15)
    assert int(r102["revision_count"]) == 2
    assert r102["delivery_reference"] == "no e-mail"
    assert {"inactive_assignee_open", "inferred_type", "inferred_year", "non_url_link"} <= set(r102["quality_flags"])

    r103 = by_id.loc[103]
    assert r103["client_name"] == "Grupo Vértice Saúde"
    assert r103["delivery_type"] == "analysis"
    assert r103["due_date"] == date(2026, 10, 16)
    assert r103["revision_count"] is None
    assert r103["delivery_reference"] == "pasta do cliente"
    assert {"inactive_assignee_open", "inferred_type", "invalid_revision_count", "non_url_link"} <= set(
        r103["quality_flags"]
    )

    r104 = by_id.loc[104]
    assert r104["client_name"] == "Grupo Vértice Saúde"
    assert r104["revision_count"] is None
    assert r104["delivery_url"] == "https://drive.google.com/file/d/999999"
    assert r104["delivery_reference"] is None
    assert "invalid_revision_count" in r104["quality_flags"]
    assert "inactive_assignee_open" not in r104["quality_flags"]

    r105 = by_id.loc[105]
    assert r105["client_name"] == "Loja Alfa"
    assert int(r105["revision_count"]) == 2
    assert r105["due_date"] == date(2026, 10, 20)

    assignees_indexed = result.assignees_df.set_index("name")
    assert bool(assignees_indexed.loc["Bruno", "is_active"]) is False
    assert int(assignees_indexed.loc["Bruno", "open_delivery_count"]) == 2
    assert bool(assignees_indexed.loc["Ana", "is_active"]) is True

    bootstrap_database(session=db_session, xlsx_path=settings.excel_source_path, force=False)
    bruno_db = db_session.scalar(select(Assignee).where(Assignee.name == "Bruno"))
    assert bruno_db is not None
    assert bruno_db.is_active is False
    orphan_count = int(
        db_session.execute(text("SELECT COUNT(*) FROM fact_deliveries WHERE needs_reassignment = TRUE")).scalar_one()
    )
    assert orphan_count == 23
