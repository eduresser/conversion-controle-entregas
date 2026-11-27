from __future__ import annotations

from collections.abc import Generator
from datetime import date

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import hash_password
from app.main import app
from app.models.entities import (
    ApprovalStatus,
    Assignee,
    Client,
    Delivery,
    DeliveryStatus,
    DeliveryType,
    Squad,
    User,
    UserRole,
)


@pytest.fixture()
def api_client(db_session: Session) -> Generator[TestClient, None, None]:
    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    try:
        with TestClient(app) as client:
            yield client
    finally:
        app.dependency_overrides.clear()


def _seed_operational_actors(db_session: Session) -> dict[str, object]:
    squad_azul = Squad(name="Squad Azul")
    squad_verde = Squad(name="Squad Verde")
    db_session.add_all([squad_azul, squad_verde])
    db_session.flush()

    ana = Assignee(name="Ana", squad_id=squad_azul.id, is_active=True)
    bruno = Assignee(name="Bruno", squad_id=squad_verde.id, is_active=False)
    db_session.add_all([ana, bruno])
    db_session.flush()

    client_a = Client(
        name="Grupo Vértice Saúde",
        slug="grupo-vertice-saude",
        contract_due_day=5,
        requires_legal_review=True,
        requires_po_review=False,
    )
    client_b = Client(
        name="TechNova Software",
        slug="technova-software",
        contract_due_day=5,
        requires_legal_review=False,
        requires_po_review=True,
    )
    db_session.add_all([client_a, client_b])
    db_session.flush()

    pwd_hash = hash_password("conversion123")
    analyst_user = User(
        email="analista@conversion.com.br",
        password_hash=pwd_hash,
        full_name="Ana — Analista de Operações",
        role=UserRole.ANALYST.value,
        client_id=None,
        assignee_id=ana.id,
        is_active=True,
    )
    client_a_user = User(
        email="cliente.vertice@conversion.com.br",
        password_hash=pwd_hash,
        full_name="Portal Cliente — Grupo Vértice Saúde",
        role=UserRole.CLIENT.value,
        client_id=client_a.id,
        is_active=True,
    )
    client_b_user = User(
        email="cliente.technova@conversion.com.br",
        password_hash=pwd_hash,
        full_name="Portal Cliente — TechNova Software",
        role=UserRole.CLIENT.value,
        client_id=client_b.id,
        is_active=True,
    )
    db_session.add_all([analyst_user, client_a_user, client_b_user])
    db_session.commit()

    return {
        "squad_azul": squad_azul,
        "squad_verde": squad_verde,
        "ana": ana,
        "bruno": bruno,
        "client_a": client_a,
        "client_b": client_b,
        "analyst_user": analyst_user,
        "client_a_user": client_a_user,
        "client_b_user": client_b_user,
    }


def _login_headers(api_client: TestClient, email: str, password: str = "conversion123") -> dict[str, str]:
    resp = api_client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.spec("@spec:AC-003")
def test_create_delivery_planning_rules_by_type_and_premature_submit_guard(
    api_client: TestClient,
    db_session: Session,
) -> None:
    actors = _seed_operational_actors(db_session)
    client_a: Client = actors["client_a"]  # type: ignore[assignment]
    ana: Assignee = actors["ana"]  # type: ignore[assignment]
    bruno: Assignee = actors["bruno"]  # type: ignore[assignment]

    wrong_login = api_client.post(
        "/api/auth/login",
        json={"email": "analista@conversion.com.br", "password": "wrong-password"},
    )
    assert wrong_login.status_code == 401

    demo_resp = api_client.get("/api/auth/demo-users")
    assert demo_resp.status_code == 200
    assert any(u["email"] == "analista@conversion.com.br" for u in demo_resp.json())

    analyst_headers = _login_headers(api_client, "analista@conversion.com.br")
    me_resp = api_client.get("/api/auth/me", headers=analyst_headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["role"] == "analyst"

    report_resp = api_client.post(
        "/api/deliveries",
        headers=analyst_headers,
        json={
            "client_id": client_a.id,
            "assignee_id": ana.id,
            "delivery_type": "report",
            "title": "Relatório mensal 11/2026",
            "requested_date": "2026-11-01",
            "due_date": "2026-11-05",
        },
    )
    assert report_resp.status_code == 201, report_resp.text
    report_data = report_resp.json()
    assert report_data["planning_approval_status"] == "not_applicable"
    assert report_data["status"] == "in_production"
    assert report_data["final_approval_status"] == "pending"
    assert report_data["revision_count"] == 0
    assert report_data["squad_name"] == "Squad Azul"
    assert len(report_data["events"]) == 1
    assert report_data["events"][0]["event_type"] == "created"
    assert report_data["events"][0]["to_status"] == "in_production"

    submit_report_resp = api_client.post(
        f"/api/deliveries/{report_data['id']}/submit",
        headers=analyst_headers,
        json={
            "delivery_url": "https://drive.google.com/file/d/report-nov-2026",
            "delivered_date": "2026-11-04",
        },
    )
    assert submit_report_resp.status_code == 200
    assert submit_report_resp.json()["status"] == "pending_approval"

    content_resp = api_client.post(
        "/api/deliveries",
        headers=analyst_headers,
        json={
            "client_id": client_a.id,
            "assignee_id": ana.id,
            "delivery_type": "content",
            "title": "Artigo: guia de prevenção cardiovascular",
            "requested_date": "2026-11-02",
            "due_date": "2026-11-14",
        },
    )
    assert content_resp.status_code == 201, content_resp.text
    content_data = content_resp.json()
    assert content_data["planning_approval_status"] == "pending"
    assert content_data["status"] == "pending_planning"
    assert content_data["final_approval_status"] == "pending"
    assert content_data["revision_count"] == 0
    assert len(content_data["events"]) == 1
    assert content_data["events"][0]["event_type"] == "created"
    assert content_data["events"][0]["to_status"] == "pending_planning"

    analysis_resp = api_client.post(
        "/api/deliveries",
        headers=analyst_headers,
        json={
            "client_id": client_a.id,
            "assignee_id": ana.id,
            "delivery_type": "analysis",
            "title": "Auditoria técnica de Core Web Vitals",
            "requested_date": "2026-11-02",
            "due_date": "2026-11-16",
        },
    )
    assert analysis_resp.status_code == 201, analysis_resp.text
    analysis_data = analysis_resp.json()
    assert analysis_data["planning_approval_status"] == "pending"
    assert analysis_data["status"] == "pending_planning"
    assert analysis_data["events"][0]["event_type"] == "created"

    premature_submit = api_client.post(
        f"/api/deliveries/{content_data['id']}/submit",
        headers=analyst_headers,
        json={"delivery_url": "https://docs.google.com/document/d/premature"},
    )
    assert premature_submit.status_code == 400

    inactive_assignee_resp = api_client.post(
        "/api/deliveries",
        headers=analyst_headers,
        json={
            "client_id": client_a.id,
            "assignee_id": bruno.id,
            "delivery_type": "report",
            "title": "Relatório com analista desligado",
            "requested_date": "2026-11-01",
            "due_date": "2026-11-05",
        },
    )
    assert inactive_assignee_resp.status_code == 400

    invalid_dates_resp = api_client.post(
        "/api/deliveries",
        headers=analyst_headers,
        json={
            "client_id": client_a.id,
            "assignee_id": ana.id,
            "delivery_type": "report",
            "title": "Relatório com prazo invertido",
            "requested_date": "2026-11-10",
            "due_date": "2026-11-05",
        },
    )
    assert invalid_dates_resp.status_code == 422


@pytest.mark.spec("@spec:AC-004")
def test_open_overdue_vs_historical_late_separation_and_star_schema_filters(
    api_client: TestClient,
    db_session: Session,
) -> None:
    actors = _seed_operational_actors(db_session)
    client_a: Client = actors["client_a"]  # type: ignore[assignment]
    client_b: Client = actors["client_b"]  # type: ignore[assignment]
    squad_azul: Squad = actors["squad_azul"]  # type: ignore[assignment]
    squad_verde: Squad = actors["squad_verde"]  # type: ignore[assignment]
    ana: Assignee = actors["ana"]  # type: ignore[assignment]
    bruno: Assignee = actors["bruno"]  # type: ignore[assignment]

    d_hist_late = Delivery(
        legacy_id=501,
        client_id=client_a.id,
        squad_id=squad_azul.id,
        assignee_id=ana.id,
        delivery_type=DeliveryType.REPORT.value,
        title="Relatório mensal 09/2026 entregue com atraso",
        requested_date=date(2026, 9, 1),
        due_date=date(2026, 9, 5),
        delivered_date=date(2026, 9, 9),
        status=DeliveryStatus.APPROVED.value,
        planning_approval_status=ApprovalStatus.NOT_APPLICABLE.value,
        final_approval_status=ApprovalStatus.APPROVED.value,
        revision_count=0,
        quality_flags=[],
    )
    d_hist_on_time = Delivery(
        legacy_id=502,
        client_id=client_a.id,
        squad_id=squad_azul.id,
        assignee_id=ana.id,
        delivery_type=DeliveryType.CONTENT.value,
        title="Artigo institucional entregue no prazo",
        requested_date=date(2026, 9, 10),
        due_date=date(2026, 9, 20),
        delivered_date=date(2026, 9, 18),
        status=DeliveryStatus.APPROVED.value,
        planning_approval_status=ApprovalStatus.APPROVED.value,
        final_approval_status=ApprovalStatus.APPROVED.value,
        revision_count=1,
        quality_flags=[],
    )
    d_open_overdue_orphan = Delivery(
        legacy_id=503,
        client_id=client_b.id,
        squad_id=squad_verde.id,
        assignee_id=bruno.id,
        delivery_type=DeliveryType.ANALYSIS.value,
        title="Auditoria semântica pendente com Bruno",
        requested_date=date(2026, 10, 5),
        due_date=date(2026, 10, 20),
        delivered_date=None,
        status=DeliveryStatus.IN_PRODUCTION.value,
        planning_approval_status=ApprovalStatus.APPROVED.value,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=0,
        quality_flags=["inactive_assignee_open"],
    )
    d_open_on_track = Delivery(
        legacy_id=504,
        client_id=client_b.id,
        squad_id=squad_azul.id,
        assignee_id=ana.id,
        delivery_type=DeliveryType.CONTENT.value,
        title="Pauta sazonal Black Friday",
        requested_date=date(2026, 10, 25),
        due_date=date(2026, 11, 8),
        delivered_date=None,
        status=DeliveryStatus.PENDING_PLANNING.value,
        planning_approval_status=ApprovalStatus.PENDING.value,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=0,
        quality_flags=[],
    )
    d_cancelled_past = Delivery(
        legacy_id=505,
        client_id=client_a.id,
        squad_id=squad_verde.id,
        assignee_id=bruno.id,
        delivery_type=DeliveryType.CONTENT.value,
        title="Campanha cancelada pelo cliente",
        requested_date=date(2026, 10, 1),
        due_date=date(2026, 10, 10),
        delivered_date=None,
        status=DeliveryStatus.CANCELLED.value,
        planning_approval_status=ApprovalStatus.PENDING.value,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=0,
        quality_flags=["cancelled_in_notes"],
    )
    db_session.add_all(
        [d_hist_late, d_hist_on_time, d_open_overdue_orphan, d_open_on_track, d_cancelled_past]
    )
    db_session.commit()

    analyst_headers = _login_headers(api_client, "analista@conversion.com.br")

    summary_cutoff = api_client.get(
        "/api/dashboard/summary",
        headers=analyst_headers,
        params={"reference_date": "2026-10-31"},
    )
    assert summary_cutoff.status_code == 200, summary_cutoff.text
    kpis = summary_cutoff.json()
    assert kpis["total_deliveries"] == 5
    assert kpis["approved_total"] == 2
    assert kpis["cancelled_total"] == 1
    assert kpis["open_deliveries"] == 2
    assert kpis["currently_overdue"] == 1
    assert kpis["on_track_open"] == 1
    assert kpis["awaiting_client_action"] == 1
    assert kpis["needs_reassignment"] == 1
    assert kpis["delivered_late_historical"] == 1

    star_row = db_session.execute(
        text(
            """
            SELECT
                COUNT(*) FILTER (WHERE is_currently_overdue_at_cutoff) AS overdue_cutoff,
                COUNT(*) FILTER (WHERE is_delivered_late) AS delivered_late,
                COUNT(*) FILTER (WHERE needs_reassignment) AS orphans
            FROM fact_deliveries
            """
        )
    ).mappings().one()
    assert int(star_row["overdue_cutoff"]) == kpis["currently_overdue"] == 1
    assert int(star_row["delivered_late"]) == kpis["delivered_late_historical"] == 1
    assert int(star_row["orphans"]) == kpis["needs_reassignment"] == 1

    overdue_list = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"overdue_only": "true", "reference_date": "2026-10-31"},
    ).json()
    assert overdue_list["total"] == 1
    assert overdue_list["items"][0]["id"] == d_open_overdue_orphan.id
    assert overdue_list["items"][0]["is_currently_overdue"] is True
    assert overdue_list["items"][0]["is_delivered_late"] is False
    assert overdue_list["items"][0]["days_overdue"] == 11
    assert overdue_list["items"][0]["needs_reassignment"] is True

    late_list = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"delivered_late_only": "true", "reference_date": "2026-10-31"},
    ).json()
    assert late_list["total"] == 1
    assert late_list["items"][0]["id"] == d_hist_late.id
    assert late_list["items"][0]["is_delivered_late"] is True
    assert late_list["items"][0]["is_currently_overdue"] is False

    orphan_list = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"needs_reassignment_only": "true", "reference_date": "2026-10-31"},
    ).json()
    assert orphan_list["total"] == 1
    assert orphan_list["items"][0]["id"] == d_open_overdue_orphan.id

    filtered_combo = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={
            "client_id": client_b.id,
            "squad_id": squad_azul.id,
            "assignee_id": ana.id,
            "delivery_type": "content",
            "status": "pending_planning",
            "search": "Black Friday",
            "reference_date": "2026-10-31",
        },
    ).json()
    assert filtered_combo["total"] == 1
    assert filtered_combo["items"][0]["id"] == d_open_on_track.id

    search_by_legacy = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"search": "#501", "reference_date": "2026-10-31"},
    ).json()
    assert search_by_legacy["total"] == 1
    assert search_by_legacy["items"][0]["legacy_id"] == 501

    reassign_resp = api_client.post(
        f"/api/deliveries/{d_open_overdue_orphan.id}/reassign",
        headers=analyst_headers,
        params={"reference_date": "2026-10-31"},
        json={"assignee_id": ana.id, "comment": "Redistribuída após desligamento do Bruno."},
    )
    assert reassign_resp.status_code == 200, reassign_resp.text
    reassigned_body = reassign_resp.json()
    assert reassigned_body["assignee_id"] == ana.id
    assert reassigned_body["needs_reassignment"] is False
    assert "inactive_assignee_open" not in reassigned_body["quality_flags"]
    assert reassigned_body["events"][-1]["event_type"] == "reassigned"

    summary_after_reassign = api_client.get(
        "/api/dashboard/summary",
        headers=analyst_headers,
        params={"reference_date": "2026-10-31"},
    ).json()
    assert summary_after_reassign["needs_reassignment"] == 0


@pytest.mark.spec("@spec:AC-005")
def test_client_approval_caveats_and_rework_lifecycle_with_timeline(
    api_client: TestClient,
    db_session: Session,
) -> None:
    actors = _seed_operational_actors(db_session)
    client_a: Client = actors["client_a"]  # type: ignore[assignment]
    ana: Assignee = actors["ana"]  # type: ignore[assignment]

    analyst_headers = _login_headers(api_client, "analista@conversion.com.br")
    client_headers = _login_headers(api_client, "cliente.vertice@conversion.com.br")

    created_resp = api_client.post(
        "/api/deliveries",
        headers=analyst_headers,
        json={
            "client_id": client_a.id,
            "assignee_id": ana.id,
            "delivery_type": "analysis",
            "title": "Análise competitiva de buscadores de saúde",
            "requested_date": "2026-10-10",
            "due_date": "2026-10-25",
        },
    )
    assert created_resp.status_code == 201
    delivery_id = created_resp.json()["id"]

    missing_comment_plan = api_client.post(
        f"/api/deliveries/{delivery_id}/planning-decision",
        headers=client_headers,
        json={"decision": "request_changes"},
    )
    assert missing_comment_plan.status_code == 400

    reject_plan_resp = api_client.post(
        f"/api/deliveries/{delivery_id}/planning-decision",
        headers=client_headers,
        json={
            "decision": "request_changes",
            "comment": "Incluir concorrentes regionais do Sudeste no escopo.",
        },
    )
    assert reject_plan_resp.status_code == 200
    assert reject_plan_resp.json()["planning_approval_status"] == "rejected"
    assert reject_plan_resp.json()["status"] == "changes_requested"
    assert reject_plan_resp.json()["revision_count"] == 1

    resubmit_plan_resp = api_client.post(
        f"/api/deliveries/{delivery_id}/resubmit-planning",
        headers=analyst_headers,
        json={"comment": "Escopo atualizado com 4 concorrentes do Sudeste."},
    )
    assert resubmit_plan_resp.status_code == 200
    assert resubmit_plan_resp.json()["status"] == "pending_planning"
    assert resubmit_plan_resp.json()["planning_approval_status"] == "pending"

    missing_caveat_comment = api_client.post(
        f"/api/deliveries/{delivery_id}/planning-decision",
        headers=client_headers,
        json={"decision": "approve_with_caveats", "comment": "   "},
    )
    assert missing_caveat_comment.status_code == 400

    approve_plan_caveats = api_client.post(
        f"/api/deliveries/{delivery_id}/planning-decision",
        headers=client_headers,
        json={
            "decision": "approve_with_caveats",
            "comment": "Aprovado com ressalva: validar termos médicos com o jurídico.",
        },
    )
    assert approve_plan_caveats.status_code == 200
    assert approve_plan_caveats.json()["planning_approval_status"] == "approved_with_caveats"
    assert approve_plan_caveats.json()["status"] == "in_production"
    assert approve_plan_caveats.json()["revision_count"] == 1

    submit_v1 = api_client.post(
        f"/api/deliveries/{delivery_id}/submit",
        headers=analyst_headers,
        json={
            "delivery_url": "https://docs.google.com/presentation/d/analise-v1",
            "delivered_date": "2026-10-22",
            "comment": "Primeira versão pronta para validação.",
        },
    )
    assert submit_v1.status_code == 200
    assert submit_v1.json()["status"] == "pending_approval"
    assert submit_v1.json()["final_approval_status"] == "pending"

    missing_final_comment = api_client.post(
        f"/api/deliveries/{delivery_id}/final-decision",
        headers=client_headers,
        json={"decision": "request_changes"},
    )
    assert missing_final_comment.status_code == 400

    request_final_changes = api_client.post(
        f"/api/deliveries/{delivery_id}/final-decision",
        headers=client_headers,
        json={
            "decision": "request_changes",
            "comment": "Ajustar disclaimer regulatório no slide 8 conforme orientação jurídica.",
        },
    )
    assert request_final_changes.status_code == 200
    assert request_final_changes.json()["final_approval_status"] == "rejected"
    assert request_final_changes.json()["status"] == "changes_requested"
    assert request_final_changes.json()["revision_count"] == 2

    submit_v2 = api_client.post(
        f"/api/deliveries/{delivery_id}/submit",
        headers=analyst_headers,
        json={
            "delivery_url": "https://docs.google.com/presentation/d/analise-v2",
            "delivered_date": "2026-10-24",
            "comment": "Versão 2 com disclaimer jurídico revisado.",
        },
    )
    assert submit_v2.status_code == 200
    assert submit_v2.json()["status"] == "pending_approval"

    approve_final = api_client.post(
        f"/api/deliveries/{delivery_id}/final-decision",
        headers=client_headers,
        json={"decision": "approve", "comment": "Tudo certo, material excelente!"},
    )
    assert approve_final.status_code == 200
    final_detail = approve_final.json()
    assert final_detail["status"] == "approved"
    assert final_detail["final_approval_status"] == "approved"
    assert final_detail["revision_count"] == 2
    assert final_detail["delivery_url"] == "https://docs.google.com/presentation/d/analise-v2"

    events = final_detail["events"]
    assert [ev["event_type"] for ev in events] == [
        "created",
        "planning_changes_requested",
        "status_changed",
        "planning_approved",
        "submitted_for_approval",
        "final_changes_requested",
        "submitted_for_approval",
        "final_approved",
    ]
    assert events[1]["actor_label"] == "Portal Cliente — Grupo Vértice Saúde"
    assert "Sudeste" in events[1]["comment"]
    assert events[3]["comment"] == "Aprovado com ressalva: validar termos médicos com o jurídico."
    assert events[5]["comment"] == "Ajustar disclaimer regulatório no slide 8 conforme orientação jurídica."
    assert events[7]["to_status"] == "approved"


@pytest.mark.spec("@spec:AC-006")
@pytest.mark.principle("@principle:P-002")
def test_strict_multi_tenant_client_isolation_and_permissions(
    api_client: TestClient,
    db_session: Session,
) -> None:
    actors = _seed_operational_actors(db_session)
    client_a: Client = actors["client_a"]  # type: ignore[assignment]
    client_b: Client = actors["client_b"]  # type: ignore[assignment]
    ana: Assignee = actors["ana"]  # type: ignore[assignment]

    analyst_headers = _login_headers(api_client, "analista@conversion.com.br")
    client_a_headers = _login_headers(api_client, "cliente.vertice@conversion.com.br")
    client_b_headers = _login_headers(api_client, "cliente.technova@conversion.com.br")

    own_delivery = api_client.post(
        "/api/deliveries",
        headers=analyst_headers,
        json={
            "client_id": client_a.id,
            "assignee_id": ana.id,
            "delivery_type": "content",
            "title": "Artigo exclusivo Vértice Saúde",
            "requested_date": "2026-10-15",
            "due_date": "2026-10-28",
        },
    ).json()

    other_planning_delivery = api_client.post(
        "/api/deliveries",
        headers=analyst_headers,
        json={
            "client_id": client_b.id,
            "assignee_id": ana.id,
            "delivery_type": "content",
            "title": "Artigo confidencial TechNova",
            "requested_date": "2026-10-15",
            "due_date": "2026-10-28",
        },
    ).json()

    other_report = api_client.post(
        "/api/deliveries",
        headers=analyst_headers,
        json={
            "client_id": client_b.id,
            "assignee_id": ana.id,
            "delivery_type": "report",
            "title": "Relatório executivo TechNova",
            "requested_date": "2026-10-15",
            "due_date": "2026-10-28",
        },
    ).json()
    api_client.post(
        f"/api/deliveries/{other_report['id']}/submit",
        headers=analyst_headers,
        json={"delivery_url": "https://drive.google.com/file/d/technova-report"},
    )

    list_own = api_client.get("/api/deliveries", headers=client_a_headers).json()
    assert list_own["total"] == 1
    assert [item["id"] for item in list_own["items"]] == [own_delivery["id"]]
    assert all(item["client_id"] == client_a.id for item in list_own["items"])

    list_spoofed = api_client.get(
        "/api/deliveries",
        headers=client_a_headers,
        params={"client_id": client_b.id},
    ).json()
    assert list_spoofed["total"] == 1
    assert [item["id"] for item in list_spoofed["items"]] == [own_delivery["id"]]

    meta_client_a = api_client.get("/api/metadata", headers=client_a_headers).json()
    assert [c["id"] for c in meta_client_a["clients"]] == [client_a.id]

    summary_spoofed = api_client.get(
        "/api/dashboard/summary",
        headers=client_a_headers,
        params={"client_id": client_b.id},
    ).json()
    assert summary_spoofed["scoped_client_id"] == client_a.id
    assert summary_spoofed["total_deliveries"] == 1

    forbidden_detail = api_client.get(
        f"/api/deliveries/{other_planning_delivery['id']}",
        headers=client_a_headers,
    )
    assert forbidden_detail.status_code == 403

    forbidden_plan = api_client.post(
        f"/api/deliveries/{other_planning_delivery['id']}/planning-decision",
        headers=client_a_headers,
        json={"decision": "approve"},
    )
    assert forbidden_plan.status_code == 403

    forbidden_final = api_client.post(
        f"/api/deliveries/{other_report['id']}/final-decision",
        headers=client_a_headers,
        json={"decision": "approve"},
    )
    assert forbidden_final.status_code == 403

    verify_b_untouched = api_client.get(
        f"/api/deliveries/{other_planning_delivery['id']}",
        headers=client_b_headers,
    ).json()
    assert verify_b_untouched["status"] == "pending_planning"
    assert verify_b_untouched["planning_approval_status"] == "pending"

    forbidden_create = api_client.post(
        "/api/deliveries",
        headers=client_a_headers,
        json={
            "client_id": client_a.id,
            "delivery_type": "report",
            "title": "Tentativa de criação por cliente",
            "requested_date": "2026-10-20",
            "due_date": "2026-10-25",
        },
    )
    assert forbidden_create.status_code == 403

    forbidden_patch = api_client.patch(
        f"/api/deliveries/{own_delivery['id']}",
        headers=client_a_headers,
        json={"title": "Tentativa de edição por cliente"},
    )
    assert forbidden_patch.status_code == 403

    forbidden_reassign = api_client.post(
        f"/api/deliveries/{own_delivery['id']}/reassign",
        headers=client_a_headers,
        json={"assignee_id": ana.id},
    )
    assert forbidden_reassign.status_code == 403

    forbidden_submit = api_client.post(
        f"/api/deliveries/{own_delivery['id']}/submit",
        headers=client_a_headers,
        json={"delivery_url": "https://drive.google.com/file/d/client-attempt"},
    )
    assert forbidden_submit.status_code == 403


def test_internal_notes_privacy_bulk_reassign_sorting_and_bi_summary(
    api_client: TestClient,
    db_session: Session,
) -> None:
    actors = _seed_operational_actors(db_session)
    client_a: Client = actors["client_a"]  # type: ignore[assignment]
    squad_verde: Squad = actors["squad_verde"]  # type: ignore[assignment]
    ana: Assignee = actors["ana"]  # type: ignore[assignment]
    bruno: Assignee = actors["bruno"]  # type: ignore[assignment]

    d1 = Delivery(
        legacy_id=901,
        client_id=client_a.id,
        squad_id=squad_verde.id,
        assignee_id=bruno.id,
        delivery_type=DeliveryType.CONTENT.value,
        title="Artigo pilar A",
        requested_date=date(2026, 9, 5),
        due_date=date(2026, 10, 20),
        status=DeliveryStatus.IN_PRODUCTION.value,
        planning_approval_status=ApprovalStatus.APPROVED.value,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=2,
        notes="SEGREDO_INTERNO_AGENCIA_901",
        quality_flags=["inactive_assignee_open"],
    )
    d2 = Delivery(
        legacy_id=902,
        client_id=client_a.id,
        squad_id=squad_verde.id,
        assignee_id=bruno.id,
        delivery_type=DeliveryType.ANALYSIS.value,
        title="Diagnóstico técnico B",
        requested_date=date(2026, 10, 1),
        due_date=date(2026, 10, 12),
        status=DeliveryStatus.IN_PRODUCTION.value,
        planning_approval_status=ApprovalStatus.APPROVED.value,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=0,
        notes="Nota interna de escopo",
        quality_flags=["inactive_assignee_open", "inferred_year"],
    )
    d3 = Delivery(
        legacy_id=903,
        client_id=client_a.id,
        squad_id=squad_verde.id,
        assignee_id=ana.id,
        delivery_type=DeliveryType.REPORT.value,
        title="Relatório mensal C",
        requested_date=date(2026, 10, 2),
        due_date=date(2026, 10, 10),
        delivered_date=date(2026, 10, 8),
        status=DeliveryStatus.APPROVED.value,
        planning_approval_status=ApprovalStatus.NOT_APPLICABLE.value,
        final_approval_status=ApprovalStatus.APPROVED.value,
        revision_count=0,
        quality_flags=[],
    )
    db_session.add_all([d1, d2, d3])
    db_session.commit()

    analyst_headers = _login_headers(api_client, "analista@conversion.com.br")
    client_headers = _login_headers(api_client, "cliente.vertice@conversion.com.br")

    client_detail = api_client.get(
        f"/api/deliveries/{d1.id}",
        headers=client_headers,
    ).json()
    assert client_detail["notes"] is None
    assert client_detail["quality_flags"] == []
    assert client_detail["assignee_name"] is None

    client_note_probe = api_client.get(
        "/api/deliveries",
        headers=client_headers,
        params={"search": "SEGREDO_INTERNO_AGENCIA_901"},
    ).json()
    assert client_note_probe["total"] == 0

    analyst_note_search = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"search": "SEGREDO_INTERNO_AGENCIA_901"},
    ).json()
    assert analyst_note_search["total"] == 1
    assert analyst_note_search["items"][0]["notes"] == "SEGREDO_INTERNO_AGENCIA_901"

    forbidden_bulk = api_client.post(
        "/api/deliveries/bulk-reassign",
        headers=client_headers,
        json={"delivery_ids": [d1.id, d2.id], "assignee_id": ana.id},
    )
    assert forbidden_bulk.status_code == 403

    inactive_bulk = api_client.post(
        "/api/deliveries/bulk-reassign",
        headers=analyst_headers,
        json={"delivery_ids": [d1.id, d2.id], "assignee_id": bruno.id},
    )
    assert inactive_bulk.status_code == 400

    bulk_ok = api_client.post(
        "/api/deliveries/bulk-reassign",
        headers=analyst_headers,
        json={
            "delivery_ids": [d1.id, d2.id],
            "assignee_id": ana.id,
            "comment": "Redistribuição em lote para Ana.",
        },
    )
    assert bulk_ok.status_code == 200, bulk_ok.text
    assert bulk_ok.json()["updated_count"] == 2

    d2_after = api_client.get(f"/api/deliveries/{d2.id}", headers=analyst_headers).json()
    assert d2_after["assignee_id"] == ana.id
    assert "inactive_assignee_open" not in d2_after["quality_flags"]
    assert "inferred_year" in d2_after["quality_flags"]
    assert d2_after["events"][-1]["event_type"] == "reassigned"

    sorted_revisions = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"sort_by": "revisions", "sort_dir": "desc"},
    ).json()
    assert sorted_revisions["items"][0]["id"] == d1.id

    analyst_summary = api_client.get(
        "/api/dashboard/summary",
        headers=analyst_headers,
        params={"delivery_type": "report", "reference_date": "2026-10-31"},
    ).json()
    assert analyst_summary["total_deliveries"] == 1
    assert analyst_summary["on_time_rate_pct"] == 100.0
    assert analyst_summary["avg_lead_time_days"] == 6.0
    assert len(analyst_summary["monthly_trend"]) == 1
    assert len(analyst_summary["top_clients"]) == 1

    client_summary = api_client.get(
        "/api/dashboard/summary",
        headers=client_headers,
        params={"reference_date": "2026-10-31"},
    ).json()
    assert client_summary["top_clients"] == []
    assert client_summary["import_batch"] is None
    assert client_summary["quality_anomalies_count"] == 0
    assert client_summary["on_time_rate_pct"] == 100.0


def test_action_driven_exceptions_fileless_submit_cancel_reopen_and_client_timeline_sanitization(
    api_client: TestClient,
    db_session: Session,
) -> None:
    actors = _seed_operational_actors(db_session)
    client_a: Client = actors["client_a"]  # type: ignore[assignment]
    ana: Assignee = actors["ana"]  # type: ignore[assignment]

    analyst_headers = _login_headers(api_client, "analista@conversion.com.br")
    client_headers = _login_headers(api_client, "cliente.vertice@conversion.com.br")

    created = api_client.post(
        "/api/deliveries",
        headers=analyst_headers,
        json={
            "client_id": client_a.id,
            "assignee_id": ana.id,
            "delivery_type": "analysis",
            "title": "Configuração de eventos no Google Search Console",
            "requested_date": "2026-10-10",
            "due_date": "2026-11-15",
        },
    ).json()
    delivery_id = created["id"]

    analyst_plan_no_reason = api_client.post(
        f"/api/deliveries/{delivery_id}/planning-decision",
        headers=analyst_headers,
        json={"decision": "approve"},
    )
    assert analyst_plan_no_reason.status_code == 400

    analyst_plan_ok = api_client.post(
        f"/api/deliveries/{delivery_id}/planning-decision",
        headers=analyst_headers,
        json={
            "decision": "approve",
            "comment": "Aprovado pelo cliente durante call semanal em 12/10.",
        },
    )
    assert analyst_plan_ok.status_code == 200
    assert analyst_plan_ok.json()["status"] == "in_production"
    assert "Registro em nome do cliente" in analyst_plan_ok.json()["events"][-1]["actor_label"]

    empty_submit = api_client.post(
        f"/api/deliveries/{delivery_id}/submit",
        headers=analyst_headers,
        json={"delivered_date": "2026-10-20"},
    )
    assert empty_submit.status_code == 422

    fileless_submit = api_client.post(
        f"/api/deliveries/{delivery_id}/submit",
        headers=analyst_headers,
        json={
            "delivery_reference": "Aplicado diretamente na conta do Search Console do cliente",
            "delivered_date": "2026-10-20",
            "comment": "Regras de propriedade e sitemaps validados.",
        },
    )
    assert fileless_submit.status_code == 200, fileless_submit.text
    submitted_data = fileless_submit.json()
    assert submitted_data["status"] == "pending_approval"
    assert submitted_data["delivery_url"] is None
    assert (
        submitted_data["delivery_reference"]
        == "Aplicado diretamente na conta do Search Console do cliente"
    )

    on_track_client = api_client.get(
        "/api/deliveries",
        headers=client_headers,
        params={"on_track_only": "true", "reference_date": "2026-10-31"},
    ).json()
    assert on_track_client["total"] == 1
    assert on_track_client["items"][0]["id"] == delivery_id

    approved = api_client.post(
        f"/api/deliveries/{delivery_id}/final-decision",
        headers=client_headers,
        json={"decision": "approve"},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"

    forbidden_reopen = api_client.post(
        f"/api/deliveries/{delivery_id}/reopen",
        headers=client_headers,
        json={"comment": "Tentativa pelo cliente"},
    )
    assert forbidden_reopen.status_code == 403

    reopened = api_client.post(
        f"/api/deliveries/{delivery_id}/reopen",
        headers=analyst_headers,
        json={"comment": "Cliente solicitou incluir subdomínio adicional."},
    )
    assert reopened.status_code == 200
    assert reopened.json()["status"] == "in_production"
    assert reopened.json()["final_approval_status"] == "pending"

    cancelled = api_client.post(
        f"/api/deliveries/{delivery_id}/cancel",
        headers=analyst_headers,
        json={"comment": "Escopo substituído por migração completa."},
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"

    from app.models.entities import DeliveryEvent, DeliveryEventType

    db_session.add(
        DeliveryEvent(
            delivery_id=delivery_id,
            actor_user_id=None,
            actor_label="Pipeline Pandas (Bootstrap)",
            event_type=DeliveryEventType.IMPORTED.value,
            from_status=None,
            to_status="in_production",
            comment="Registro importado. Flags de qualidade: suspended_in_notes.",
        )
    )
    db_session.commit()

    client_view = api_client.get(
        f"/api/deliveries/{delivery_id}",
        headers=client_headers,
    ).json()
    imported_events = [e for e in client_view["events"] if e["event_type"] == "imported"]
    assert len(imported_events) == 1
    assert imported_events[0]["actor_label"] == "Equipe Conversion"
    assert imported_events[0]["comment"] is None


def test_parameterized_drilldown_filters_month_quality_flag_and_client_isolation(
    api_client: TestClient,
    db_session: Session,
) -> None:
    actors = _seed_operational_actors(db_session)
    client_a: Client = actors["client_a"]  # type: ignore[assignment]
    squad_azul: Squad = actors["squad_azul"]  # type: ignore[assignment]
    ana: Assignee = actors["ana"]  # type: ignore[assignment]

    d_oct_ontime = Delivery(
        legacy_id=951,
        client_id=client_a.id,
        squad_id=squad_azul.id,
        assignee_id=ana.id,
        delivery_type=DeliveryType.REPORT.value,
        title="Relatório Outubro No Prazo",
        requested_date=date(2026, 10, 3),
        due_date=date(2026, 10, 10),
        delivered_date=date(2026, 10, 9),
        status=DeliveryStatus.APPROVED.value,
        planning_approval_status=ApprovalStatus.NOT_APPLICABLE.value,
        final_approval_status=ApprovalStatus.APPROVED.value,
        revision_count=0,
        quality_flags=["inferred_year"],
    )
    d_oct_late = Delivery(
        legacy_id=952,
        client_id=client_a.id,
        squad_id=None,
        assignee_id=None,
        delivery_type=DeliveryType.CONTENT.value,
        title="Pauta Outubro Entregue Com Atraso",
        requested_date=date(2026, 10, 15),
        due_date=date(2026, 10, 20),
        delivered_date=date(2026, 10, 25),
        status=DeliveryStatus.APPROVED.value,
        planning_approval_status=ApprovalStatus.APPROVED.value,
        final_approval_status=ApprovalStatus.APPROVED.value,
        revision_count=3,
        quality_flags=["duplicate_merged"],
    )
    d_dec_open = Delivery(
        legacy_id=953,
        client_id=client_a.id,
        squad_id=None,
        assignee_id=ana.id,
        delivery_type=DeliveryType.ANALYSIS.value,
        title="Análise Dezembro Sem Squad",
        requested_date=date(2026, 12, 2),
        due_date=date(2026, 12, 20),
        status=DeliveryStatus.IN_PRODUCTION.value,
        planning_approval_status=ApprovalStatus.APPROVED.value,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=1,
        quality_flags=[],
    )
    db_session.add_all([d_oct_ontime, d_oct_late, d_dec_open])
    db_session.commit()

    analyst_headers = _login_headers(api_client, "analista@conversion.com.br")
    client_headers = _login_headers(api_client, "cliente.vertice@conversion.com.br")

    oct_all = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"requested_month": "2026-10"},
    ).json()
    assert oct_all["total"] == 2
    assert {item["id"] for item in oct_all["items"]} == {d_oct_ontime.id, d_oct_late.id}

    oct_ontime = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"requested_month": "2026-10", "delivered_on_time_only": "true"},
    ).json()
    assert oct_ontime["total"] == 1
    assert oct_ontime["items"][0]["id"] == d_oct_ontime.id

    dec_check = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"requested_month": "2026-12"},
    ).json()
    assert dec_check["total"] == 1
    assert dec_check["items"][0]["id"] == d_dec_open.id

    unassigned_squad = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"unassigned_squad_only": "true"},
    ).json()
    assert unassigned_squad["total"] == 2
    assert {item["id"] for item in unassigned_squad["items"]} == {d_oct_late.id, d_dec_open.id}

    by_flag = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"quality_flag": "duplicate_merged"},
    ).json()
    assert by_flag["total"] == 1
    assert by_flag["items"][0]["id"] == d_oct_late.id

    summary_by_flag_and_month = api_client.get(
        "/api/dashboard/summary",
        headers=analyst_headers,
        params={"requested_month": "2026-10", "quality_flag": "inferred_year"},
    ).json()
    assert summary_by_flag_and_month["total_deliveries"] == 1

    client_flag_probe = api_client.get(
        "/api/deliveries",
        headers=client_headers,
        params={"quality_flag": "duplicate_merged"},
    ).json()
    assert client_flag_probe["total"] == 0

    client_summary_flag_probe = api_client.get(
        "/api/dashboard/summary",
        headers=client_headers,
        params={"quality_flag": "duplicate_merged"},
    ).json()
    assert client_summary_flag_probe["total_deliveries"] == 0

    invalid_month = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"requested_month": "2026-13"},
    )
    assert invalid_month.status_code == 400

    invalid_flag = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"quality_flag": "invalid-flag!"},
    )
    assert invalid_flag.status_code == 400


def test_dashboard_clients_lazy_load_batches_and_per_stage_kanban_isolation(
    api_client: TestClient,
    db_session: Session,
) -> None:
    actors = _seed_operational_actors(db_session)
    squad_azul: Squad = actors["squad_azul"]  # type: ignore[assignment]
    ana: Assignee = actors["ana"]  # type: ignore[assignment]

    extra_clients = [
        Client(
            name=f"Empresa Portfolio {idx:02d}",
            slug=f"empresa-portfolio-{idx:02d}",
            contract_due_day=5,
        )
        for idx in range(1, 15)
    ]
    db_session.add_all(extra_clients)
    db_session.flush()

    seeded_deliveries: list[Delivery] = []
    for idx, extra_client in enumerate(extra_clients, start=1):
        is_overdue_client = idx <= 3
        seeded_deliveries.append(
            Delivery(
                legacy_id=2000 + idx,
                client_id=extra_client.id,
                squad_id=squad_azul.id,
                assignee_id=ana.id,
                delivery_type=DeliveryType.REPORT.value,
                title=f"Entrega Portfolio {idx:02d}",
                requested_date=date(2026, 10, 1),
                due_date=date(2026, 10, 15) if is_overdue_client else date(2026, 10, 20),
                delivered_date=None if is_overdue_client else date(2026, 10, 18),
                status=(
                    DeliveryStatus.IN_PRODUCTION.value
                    if is_overdue_client
                    else DeliveryStatus.APPROVED.value
                ),
                planning_approval_status=ApprovalStatus.NOT_APPLICABLE.value,
                final_approval_status=(
                    ApprovalStatus.PENDING.value
                    if is_overdue_client
                    else ApprovalStatus.APPROVED.value
                ),
                revision_count=0,
                quality_flags=[],
            )
        )

    cancelled_item = Delivery(
        legacy_id=2999,
        client_id=extra_clients[0].id,
        squad_id=squad_azul.id,
        assignee_id=ana.id,
        delivery_type=DeliveryType.CONTENT.value,
        title="Pauta cancelada independente de aprovadas",
        requested_date=date(2026, 10, 5),
        due_date=date(2026, 10, 25),
        status=DeliveryStatus.CANCELLED.value,
        planning_approval_status=ApprovalStatus.PENDING.value,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=0,
        quality_flags=[],
    )
    seeded_deliveries.append(cancelled_item)
    db_session.add_all(seeded_deliveries)
    db_session.commit()

    analyst_headers = _login_headers(api_client, "analista@conversion.com.br")
    client_headers = _login_headers(api_client, "cliente.vertice@conversion.com.br")

    forbidden_clients = api_client.get(
        "/api/dashboard/clients",
        headers=client_headers,
        params={"page": 1, "page_size": 10, "reference_date": "2026-10-31"},
    )
    assert forbidden_clients.status_code == 403

    page_1 = api_client.get(
        "/api/dashboard/clients",
        headers=analyst_headers,
        params={"page": 1, "page_size": 10, "reference_date": "2026-10-31"},
    )
    assert page_1.status_code == 200, page_1.text
    p1_data = page_1.json()
    assert p1_data["total"] == 14
    assert p1_data["total_pages"] == 2
    assert len(p1_data["items"]) == 10
    assert [c["currently_overdue"] for c in p1_data["items"][:3]] == [1, 1, 1]
    assert all(c["currently_overdue"] == 0 for c in p1_data["items"][3:])

    page_2 = api_client.get(
        "/api/dashboard/clients",
        headers=analyst_headers,
        params={"page": 2, "page_size": 10, "reference_date": "2026-10-31"},
    )
    assert page_2.status_code == 200
    p2_data = page_2.json()
    assert len(p2_data["items"]) == 4
    p1_ids = {c["client_id"] for c in p1_data["items"]}
    p2_ids = {c["client_id"] for c in p2_data["items"]}
    assert p1_ids.isdisjoint(p2_ids)
    assert len(p1_ids | p2_ids) == 14

    approved_b1 = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"status": "approved", "page": 1, "page_size": 5, "reference_date": "2026-10-31"},
    ).json()
    approved_b2 = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"status": "approved", "page": 2, "page_size": 5, "reference_date": "2026-10-31"},
    ).json()
    cancelled_col = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"status": "cancelled", "page": 1, "page_size": 5, "reference_date": "2026-10-31"},
    ).json()

    assert approved_b1["total"] == 11
    assert len(approved_b1["items"]) == 5
    assert len(approved_b2["items"]) == 5
    assert {i["id"] for i in approved_b1["items"]}.isdisjoint(
        {i["id"] for i in approved_b2["items"]}
    )
    assert cancelled_col["total"] == 1
    assert cancelled_col["items"][0]["id"] == cancelled_item.id


def test_logical_action_inbox_stages_are_mutually_exclusive_and_match_analyst_action_count(
    api_client: TestClient,
    db_session: Session,
) -> None:
    actors = _seed_operational_actors(db_session)
    client_a: Client = actors["client_a"]  # type: ignore[assignment]
    squad_azul: Squad = actors["squad_azul"]  # type: ignore[assignment]
    squad_verde: Squad = actors["squad_verde"]  # type: ignore[assignment]
    ana: Assignee = actors["ana"]  # type: ignore[assignment]
    bruno: Assignee = actors["bruno"]  # type: ignore[assignment]

    d_orphan_in_prod = Delivery(
        legacy_id=3001,
        client_id=client_a.id,
        squad_id=squad_verde.id,
        assignee_id=bruno.id,
        delivery_type=DeliveryType.CONTENT.value,
        title="Órfã em produção com analista inativo",
        requested_date=date(2026, 10, 1),
        due_date=date(2026, 10, 12),
        status=DeliveryStatus.IN_PRODUCTION.value,
        planning_approval_status=ApprovalStatus.APPROVED.value,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=0,
        quality_flags=["inactive_assignee_open"],
    )
    d_orphan_changes = Delivery(
        legacy_id=3002,
        client_id=client_a.id,
        squad_id=None,
        assignee_id=None,
        delivery_type=DeliveryType.ANALYSIS.value,
        title="Órfã sem analista com ajuste solicitado",
        requested_date=date(2026, 10, 2),
        due_date=date(2026, 10, 14),
        status=DeliveryStatus.CHANGES_REQUESTED.value,
        planning_approval_status=ApprovalStatus.REJECTED.value,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=1,
        quality_flags=[],
    )
    d_plan_changes = Delivery(
        legacy_id=3003,
        client_id=client_a.id,
        squad_id=squad_azul.id,
        assignee_id=ana.id,
        delivery_type=DeliveryType.CONTENT.value,
        title="Pauta devolvida pelo cliente",
        requested_date=date(2026, 10, 3),
        due_date=date(2026, 10, 18),
        status=DeliveryStatus.CHANGES_REQUESTED.value,
        planning_approval_status=ApprovalStatus.REJECTED.value,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=1,
        quality_flags=[],
    )
    d_in_prod = Delivery(
        legacy_id=3004,
        client_id=client_a.id,
        squad_id=squad_azul.id,
        assignee_id=ana.id,
        delivery_type=DeliveryType.REPORT.value,
        title="Relatório em produção com Ana",
        requested_date=date(2026, 10, 4),
        due_date=date(2026, 10, 10),
        status=DeliveryStatus.IN_PRODUCTION.value,
        planning_approval_status=ApprovalStatus.NOT_APPLICABLE.value,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=0,
        quality_flags=[],
    )
    d_final_changes = Delivery(
        legacy_id=3005,
        client_id=client_a.id,
        squad_id=squad_azul.id,
        assignee_id=ana.id,
        delivery_type=DeliveryType.ANALYSIS.value,
        title="Entrega final devolvida para revisão",
        requested_date=date(2026, 10, 5),
        due_date=date(2026, 10, 22),
        delivered_date=date(2026, 10, 20),
        delivery_url="https://docs.google.com/document/d/rev1",
        status=DeliveryStatus.CHANGES_REQUESTED.value,
        planning_approval_status=ApprovalStatus.APPROVED.value,
        final_approval_status=ApprovalStatus.REJECTED.value,
        revision_count=1,
        quality_flags=[],
    )
    d_awaiting_client = Delivery(
        legacy_id=3006,
        client_id=client_a.id,
        squad_id=squad_azul.id,
        assignee_id=ana.id,
        delivery_type=DeliveryType.CONTENT.value,
        title="Pauta aguardando aprovação do cliente",
        requested_date=date(2026, 10, 6),
        due_date=date(2026, 10, 28),
        status=DeliveryStatus.PENDING_PLANNING.value,
        planning_approval_status=ApprovalStatus.PENDING.value,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=0,
        quality_flags=[],
    )
    db_session.add_all(
        [
            d_orphan_in_prod,
            d_orphan_changes,
            d_plan_changes,
            d_in_prod,
            d_final_changes,
            d_awaiting_client,
        ]
    )
    db_session.commit()

    analyst_headers = _login_headers(api_client, "analista@conversion.com.br")
    client_headers = _login_headers(api_client, "cliente.vertice@conversion.com.br")

    s1 = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"needs_reassignment_only": "true", "reference_date": "2026-10-31"},
    ).json()
    s2 = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={
            "has_active_assignee_only": "true",
            "status": "changes_requested",
            "changes_scope": "planning",
            "reference_date": "2026-10-31",
        },
    ).json()
    s3 = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={
            "has_active_assignee_only": "true",
            "status": "in_production",
            "reference_date": "2026-10-31",
        },
    ).json()
    s4 = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={
            "has_active_assignee_only": "true",
            "status": "changes_requested",
            "changes_scope": "final",
            "reference_date": "2026-10-31",
        },
    ).json()

    s1_ids = {i["id"] for i in s1["items"]}
    s2_ids = {i["id"] for i in s2["items"]}
    s3_ids = {i["id"] for i in s3["items"]}
    s4_ids = {i["id"] for i in s4["items"]}

    assert s1_ids == {d_orphan_in_prod.id, d_orphan_changes.id}
    assert s2_ids == {d_plan_changes.id}
    assert s3_ids == {d_in_prod.id}
    assert s4_ids == {d_final_changes.id}
    assert len(s1_ids | s2_ids | s3_ids | s4_ids) == (
        len(s1_ids) + len(s2_ids) + len(s3_ids) + len(s4_ids)
    )

    summary_analyst = api_client.get(
        "/api/dashboard/summary",
        headers=analyst_headers,
        params={"reference_date": "2026-10-31"},
    ).json()
    assert summary_analyst["analyst_action_count"] == 5
    assert summary_analyst["awaiting_client_action"] == 1

    summary_client = api_client.get(
        "/api/dashboard/summary",
        headers=client_headers,
        params={"reference_date": "2026-10-31"},
    ).json()
    assert summary_client["analyst_action_count"] == 0
    assert summary_client["awaiting_client_action"] == 1

    client_active_probe = api_client.get(
        "/api/deliveries",
        headers=client_headers,
        params={"has_active_assignee_only": "true"},
    ).json()
    assert client_active_probe["total"] == 0


def test_excel_multi_column_filters_sorts_summary_sync_and_client_isolation(
    api_client: TestClient,
    db_session: Session,
) -> None:
    actors = _seed_operational_actors(db_session)
    client_a: Client = actors["client_a"]  # type: ignore[assignment]
    client_b: Client = actors["client_b"]  # type: ignore[assignment]
    squad_azul: Squad = actors["squad_azul"]  # type: ignore[assignment]
    ana: Assignee = actors["ana"]  # type: ignore[assignment]
    bruno: Assignee = actors["bruno"]  # type: ignore[assignment]

    client_c = Client(
        name="Clínica Aurora",
        slug="clinica-aurora",
        contract_due_day=10,
    )
    db_session.add(client_c)
    db_session.flush()

    d1 = Delivery(
        legacy_id=4101,
        client_id=client_a.id,
        squad_id=squad_azul.id,
        assignee_id=ana.id,
        delivery_type=DeliveryType.CONTENT.value,
        title="Guia de SEO Técnico",
        requested_date=date(2026, 10, 2),
        due_date=date(2026, 10, 15),
        delivered_date=date(2026, 10, 14),
        delivery_url="https://docs.google.com/document/d/seo-guia",
        status=DeliveryStatus.APPROVED.value,
        planning_approval_status=ApprovalStatus.APPROVED.value,
        final_approval_status=ApprovalStatus.APPROVED.value,
        revision_count=2,
        quality_flags=[],
    )
    d2 = Delivery(
        legacy_id=4102,
        client_id=client_b.id,
        squad_id=None,
        assignee_id=None,
        delivery_type=DeliveryType.ANALYSIS.value,
        title="Auditoria de Backlinks",
        requested_date=date(2026, 10, 12),
        due_date=date(2026, 10, 22),
        status=DeliveryStatus.IN_PRODUCTION.value,
        planning_approval_status=ApprovalStatus.APPROVED.value,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=0,
        quality_flags=[],
    )
    d3 = Delivery(
        legacy_id=4103,
        client_id=client_c.id,
        squad_id=squad_azul.id,
        assignee_id=bruno.id,
        delivery_type=DeliveryType.REPORT.value,
        title="Relatório Executivo Q4",
        requested_date=date(2026, 10, 20),
        due_date=date(2026, 10, 28),
        status=DeliveryStatus.PENDING_APPROVAL.value,
        planning_approval_status=ApprovalStatus.NOT_APPLICABLE.value,
        final_approval_status=ApprovalStatus.PENDING.value,
        revision_count=1,
        quality_flags=[],
    )
    db_session.add_all([d1, d2, d3])
    db_session.commit()

    analyst_headers = _login_headers(api_client, "analista@conversion.com.br")
    client_a_headers = _login_headers(api_client, "cliente.vertice@conversion.com.br")

    multi_filter_params = {
        "client_ids": f"{client_a.id},{client_b.id}",
        "squad_ids": f"{squad_azul.id},none",
        "assignee_ids": f"{ana.id},none",
        "delivery_type": "content,analysis",
        "status": "approved,in_production",
        "requested_from": "2026-10-01",
        "requested_to": "2026-10-15",
        "due_from": "2026-10-10",
        "due_to": "2026-10-25",
        "reference_date": "2026-10-31",
    }
    multi_res = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params=multi_filter_params,
    ).json()
    assert multi_res["total"] == 2
    assert {item["id"] for item in multi_res["items"]} == {d1.id, d2.id}

    multi_summary = api_client.get(
        "/api/dashboard/summary",
        headers=analyst_headers,
        params=multi_filter_params,
    ).json()
    assert multi_summary["total_deliveries"] == 2
    assert multi_summary["approved_total"] == 1
    assert multi_summary["open_deliveries"] == 1

    rev_and_url = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={
            "revisions_min": 1,
            "revisions_max": 3,
            "has_delivery_url": "true",
            "title_search": "Guia",
            "id_min": 4100,
            "id_max": 4102,
        },
    ).json()
    assert rev_and_url["total"] == 1
    assert rev_and_url["items"][0]["id"] == d1.id

    inactive_assignee_filter = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"assignee_ids": "inactive"},
    ).json()
    assert [item["id"] for item in inactive_assignee_filter["items"]] == [d3.id]

    sorted_by_title = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"sort_by": "title", "sort_dir": "asc"},
    ).json()
    assert [item["title"] for item in sorted_by_title["items"]] == [
        "Auditoria de Backlinks",
        "Guia de SEO Técnico",
        "Relatório Executivo Q4",
    ]

    sorted_by_type = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"sort_by": "type", "sort_dir": "asc"},
    ).json()
    assert [item["delivery_type"] for item in sorted_by_type["items"]] == [
        "analysis",
        "content",
        "report",
    ]

    clients_filtered = api_client.get(
        "/api/dashboard/clients",
        headers=analyst_headers,
        params={
            "overdue_min": 1,
            "sort_by": "client_name",
            "sort_dir": "asc",
            "reference_date": "2026-10-31",
        },
    ).json()
    assert clients_filtered["total"] == 2
    assert [c["client_name"] for c in clients_filtered["items"]] == [
        "Clínica Aurora",
        "TechNova Software",
    ]

    spoofed_client = api_client.get(
        "/api/deliveries",
        headers=client_a_headers,
        params={
            "client_ids": f"{client_b.id},{client_c.id}",
            "squad_ids": "none",
            "assignee_ids": "inactive",
            "sort_by": "owner",
            "sort_dir": "desc",
        },
    ).json()
    assert spoofed_client["total"] == 1
    assert spoofed_client["items"][0]["id"] == d1.id

    bad_status = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"status": "approved,unknown_stage"},
    )
    assert bad_status.status_code == 400

    bad_clients = api_client.get(
        "/api/deliveries",
        headers=analyst_headers,
        params={"client_ids": "1,abc"},
    )
    assert bad_clients.status_code == 400
