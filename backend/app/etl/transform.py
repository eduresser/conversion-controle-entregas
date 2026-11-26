from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
import re
from typing import Any
import unicodedata

import pandas as pd

from app.etl.extract import validate_required_columns
from app.models.entities import ApprovalStatus, DeliveryStatus, DeliveryType

EXCEL_SERIAL_EPOCH = date(1899, 12, 30)
DEFAULT_CUTOFF_DATE = date(2026, 10, 31)
MAX_VALID_REVISIONS = 20

CANONICAL_CLIENT_ALIASES: dict[str, str] = {
    "academia forca": "Academia Força",
    "advocacia lima": "Advocacia Lima",
    "agro verde": "Agro Verde",
    "autopecas rodas": "AutoPeças Rodas",
    "banco prisma": "Banco Prisma",
    "cafe montanha": "Café Montanha",
    "casa bela moveis": "Casa Bela Móveis",
    "clinica sorriso": "Clínica Sorriso",
    "construtora horizonte": "Construtora Horizonte",
    "cosmeticos bela": "Cosméticos Bela",
    "distribuidora sol": "Distribuidora Sol",
    "editora paginas": "Editora Páginas",
    "escola saber mais": "Escola Saber Mais",
    "farmacia bem estar": "Farmácia Bem Estar",
    "grupo vertice saude": "Grupo Vértice Saúde",
    "vertice saude": "Grupo Vértice Saúde",
    "hotel mirante": "Hotel Mirante",
    "imobiliaria lar": "Imobiliária Lar",
    "logistica rapida": "Logística Rápida",
    "loja alfa": "Loja Alfa",
    "moda urbana": "Moda Urbana",
    "pet&cia": "Pet&Cia",
    "seguros confia": "Seguros Confia",
    "technova": "TechNova Software",
    "technova software": "TechNova Software",
    "viagens atlantico": "Viagens Atlântico",
    "otica visao": "Ótica Visão",
}

RAW_DELIVERY_TYPE_MAP: dict[str, str] = {
    "relatorio": DeliveryType.REPORT.value,
    "relatorio mensal": DeliveryType.REPORT.value,
    "analise": DeliveryType.ANALYSIS.value,
    "analise tecnica": DeliveryType.ANALYSIS.value,
    "auditoria": DeliveryType.ANALYSIS.value,
    "conteudo": DeliveryType.CONTENT.value,
    "conteudo blog": DeliveryType.CONTENT.value,
    "artigo": DeliveryType.CONTENT.value,
}

SPECIFIC_SUBTYPES: frozenset[str] = frozenset(
    {
        "relatorio mensal",
        "analise tecnica",
        "auditoria",
        "conteudo blog",
        "artigo",
    }
)

MONTH_ABBREVIATIONS: dict[str, int] = {
    "jan": 1,
    "fev": 2,
    "feb": 2,
    "mar": 3,
    "abr": 4,
    "apr": 4,
    "mai": 5,
    "may": 5,
    "jun": 6,
    "jul": 7,
    "ago": 8,
    "aug": 8,
    "set": 9,
    "sep": 9,
    "out": 10,
    "oct": 10,
    "nov": 11,
    "dez": 12,
    "dec": 12,
}

TEXTUAL_REVISION_MAP: dict[str, int] = {
    "nenhuma": 0,
    "zero": 0,
    "uma": 1,
    "1x": 1,
    "duas": 2,
    "2x": 2,
    "1 ou 2": 2,
    "tres": 3,
    "3x": 3,
}

STATUS_MATURITY_RANK: dict[str, int] = {
    DeliveryStatus.PENDING_PLANNING.value: 1,
    DeliveryStatus.IN_PRODUCTION.value: 2,
    DeliveryStatus.CHANGES_REQUESTED.value: 3,
    DeliveryStatus.PENDING_APPROVAL.value: 4,
    DeliveryStatus.CANCELLED.value: 5,
    DeliveryStatus.APPROVED.value: 6,
}

KNOWN_INACTIVE_ASSIGNEES: frozenset[str] = frozenset({"bruno"})


@dataclass(frozen=True)
class TransformResult:
    deliveries_df: pd.DataFrame
    clients_df: pd.DataFrame
    squads_df: pd.DataFrame
    assignees_df: pd.DataFrame
    diagnostics_summary: dict[str, Any]


def _fold_text(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value)
    without_accents = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return re.sub(r"\s+", " ", without_accents.strip().lower())


def _clean_optional_str(value: Any) -> str | None:
    if value is None or pd.isna(value):
        return None
    text = str(value).strip()
    return text if text else None


def canonicalize_client_name(raw_name: Any) -> str:
    cleaned = _clean_optional_str(raw_name)
    if not cleaned:
        raise ValueError("Invalid cliente value: expected a non-empty client name.")
    folded = _fold_text(cleaned)
    without_suffix = re.sub(r"\b(ltda\.?|s\.?a\.?|s/a|me|epp)\b", "", folded).strip()
    without_suffix = re.sub(r"\s+", " ", without_suffix)
    if without_suffix in CANONICAL_CLIENT_ALIASES:
        return CANONICAL_CLIENT_ALIASES[without_suffix]
    if folded in CANONICAL_CLIENT_ALIASES:
        return CANONICAL_CLIENT_ALIASES[folded]
    stripped_corp = re.sub(r"\s+\b(Ltda\.?|LTDA\.?|ltda\.?|S\.?A\.?|ME|EPP)\b\s*$", "", cleaned).strip()
    return re.sub(r"\s+", " ", stripped_corp)


def slugify_client_name(name: str) -> str:
    folded = _fold_text(name).replace("&", " e ")
    slug = re.sub(r"[^a-z0-9]+", "-", folded).strip("-")
    return slug or "client"


def _infer_delivery_type_from_title(title: str) -> str:
    folded = _fold_text(title)
    if "relatorio" in folded:
        return DeliveryType.REPORT.value
    if any(token in folded for token in ("artigo", "blog", "post", "guia", "glossario", "checklist", "conteudo")):
        return DeliveryType.CONTENT.value
    if any(token in folded for token in ("pesquisa", "analise", "auditoria", "diagnostico", "mapeamento")):
        return DeliveryType.ANALYSIS.value
    raise ValueError(
        f"Unable to infer delivery_type from title '{title}'. Expected recognizable report/content/analysis title."
    )


def normalize_delivery_type(raw_type: Any, title: str) -> tuple[str, str | None, bool]:
    cleaned = _clean_optional_str(raw_type)
    if not cleaned:
        return _infer_delivery_type_from_title(title), None, True
    folded = _fold_text(cleaned)
    canonical = RAW_DELIVERY_TYPE_MAP.get(folded)
    if canonical is None:
        raise ValueError(
            f"Unsupported tipo_entrega '{cleaned}'. Expected one of {sorted(RAW_DELIVERY_TYPE_MAP.keys())}."
        )
    return canonical, re.sub(r"\s+", " ", cleaned), False


def classify_raw_date_format(raw_value: Any) -> str:
    cleaned = _clean_optional_str(raw_value)
    if not cleaned:
        return "empty"
    if re.fullmatch(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}", cleaned):
        return "iso_timestamp"
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", cleaned):
        return "iso_date"
    if re.fullmatch(r"\d{1,2}/\d{1,2}/\d{4}", cleaned):
        return "br_dd_mm_yyyy"
    if re.fullmatch(r"\d{1,2}/\d{1,2}/\d{2}", cleaned):
        return "br_dd_mm_yy"
    if re.fullmatch(r"\d{4,5}(?:\.0+)?", cleaned):
        return "excel_serial"
    if re.fullmatch(r"\d{1,2}/[a-zA-ZçÇ]{3}", cleaned):
        return "yearless_dd_mmm"
    return "other"


def _parse_explicit_date(raw_value: Any) -> date | None:
    cleaned = _clean_optional_str(raw_value)
    if not cleaned:
        return None

    iso_match = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})(?:\s+\d{2}:\d{2}:\d{2})?", cleaned)
    if iso_match:
        return date(int(iso_match.group(1)), int(iso_match.group(2)), int(iso_match.group(3)))

    br4_match = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", cleaned)
    if br4_match:
        return date(int(br4_match.group(3)), int(br4_match.group(2)), int(br4_match.group(1)))

    br2_match = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{2})", cleaned)
    if br2_match:
        return date(2000 + int(br2_match.group(3)), int(br2_match.group(2)), int(br2_match.group(1)))

    serial_match = re.fullmatch(r"(\d{4,5})(?:\.0+)?", cleaned)
    if serial_match:
        serial_days = int(serial_match.group(1))
        return EXCEL_SERIAL_EPOCH + timedelta(days=serial_days)

    return None


def _parse_yearless_day_month(raw_value: Any) -> tuple[int, int] | None:
    cleaned = _clean_optional_str(raw_value)
    if not cleaned:
        return None
    dm_match = re.fullmatch(r"(\d{1,2})/([a-zA-ZçÇ]{3})", cleaned)
    if not dm_match:
        return None
    month_token = _fold_text(dm_match.group(2))
    month_num = MONTH_ABBREVIATIONS.get(month_token)
    if month_num is None:
        raise ValueError(f"Unsupported month abbreviation in date '{cleaned}'.")
    return int(dm_match.group(1)), month_num


def parse_row_dates(
    raw_requested: Any,
    raw_due: Any,
    raw_delivered: Any,
) -> tuple[date, date | None, date | None, bool]:
    if _clean_optional_str(raw_requested) is None:
        raise ValueError("Missing data_solicitacao: requested_date is required for every delivery.")

    inferred_year = False
    explicit_req = _parse_explicit_date(raw_requested)
    explicit_due = _parse_explicit_date(raw_due)
    explicit_deliv = _parse_explicit_date(raw_delivered)

    if explicit_req is not None:
        requested_date = explicit_req
    else:
        req_dm = _parse_yearless_day_month(raw_requested)
        if req_dm is None:
            raise ValueError(f"Invalid data_solicitacao format '{raw_requested}'.")
        inferred_year = True
        sibling_ref = explicit_due or explicit_deliv
        if sibling_ref is not None:
            year = sibling_ref.year - 1 if req_dm[1] > sibling_ref.month else sibling_ref.year
        else:
            year = 2025 if req_dm[1] in (11, 12) else 2026
        requested_date = date(year, req_dm[1], req_dm[0])

    if explicit_due is not None:
        due_date: date | None = explicit_due
    elif _clean_optional_str(raw_due) is None:
        due_date = None
    else:
        due_dm = _parse_yearless_day_month(raw_due)
        if due_dm is None:
            raise ValueError(f"Invalid data_prevista format '{raw_due}'.")
        inferred_year = True
        due_year = requested_date.year + 1 if due_dm[1] < requested_date.month else requested_date.year
        due_date = date(due_year, due_dm[1], due_dm[0])

    if explicit_deliv is not None:
        delivered_date: date | None = explicit_deliv
    elif _clean_optional_str(raw_delivered) is None:
        delivered_date = None
    else:
        deliv_dm = _parse_yearless_day_month(raw_delivered)
        if deliv_dm is None:
            raise ValueError(f"Invalid data_entrega format '{raw_delivered}'.")
        inferred_year = True
        deliv_year = requested_date.year + 1 if deliv_dm[1] < requested_date.month else requested_date.year
        delivered_date = date(deliv_year, deliv_dm[1], deliv_dm[0])

    return requested_date, due_date, delivered_date, inferred_year


def _parse_approval_token(raw_value: Any) -> str | None:
    cleaned = _clean_optional_str(raw_value)
    if not cleaned:
        return None
    folded = _fold_text(cleaned)
    if folded in {"sim", "s", "ok", "aprovado"}:
        return ApprovalStatus.APPROVED.value
    if folded in {"aprovado c/ ressalvas", "aprovado com ressalvas"}:
        return ApprovalStatus.APPROVED_WITH_CAVEATS.value
    if folded in {"nao", "reprovado", "recusado"}:
        return ApprovalStatus.REJECTED.value
    if folded in {"n/a", "nao se aplica"}:
        return ApprovalStatus.NOT_APPLICABLE.value
    raise ValueError(f"Unsupported approval value '{cleaned}'.")


def _notes_indicate_cancellation(notes: str | None) -> bool:
    if not notes:
        return False
    folded = _fold_text(notes)
    return "cancelou" in folded or "cancelado pelo cliente" in folded


def _notes_indicate_suspension(notes: str | None) -> bool:
    if not notes:
        return False
    folded = _fold_text(notes)
    return "suspenso" in folded or "pediu pra parar" in folded


def normalize_status_and_approvals(
    raw_status: Any,
    raw_planning_approval: Any,
    raw_final_approval: Any,
    delivery_type: str,
    delivered_date: date | None,
    notes: str | None,
) -> tuple[str, str, str, int, list[str]]:
    cleaned_status = _clean_optional_str(raw_status)
    if not cleaned_status:
        raise ValueError("Missing status: expected a non-empty delivery status.")

    folded_status = _fold_text(cleaned_status)
    parsed_planning = _parse_approval_token(raw_planning_approval)
    parsed_final = _parse_approval_token(raw_final_approval)

    if parsed_planning is None:
        planning_status = (
            ApprovalStatus.NOT_APPLICABLE.value
            if delivery_type == DeliveryType.REPORT.value
            else ApprovalStatus.PENDING.value
        )
    else:
        planning_status = parsed_planning

    final_status = parsed_final if parsed_final is not None else ApprovalStatus.PENDING.value
    extra_flags: list[str] = []
    raw_sub_rank = 1

    if folded_status == "cancelado":
        canonical_status = DeliveryStatus.CANCELLED.value
        final_status = ApprovalStatus.PENDING.value
    elif _notes_indicate_cancellation(notes):
        canonical_status = DeliveryStatus.CANCELLED.value
        final_status = ApprovalStatus.PENDING.value
        extra_flags.append("cancelled_in_notes")
    elif folded_status in {"aprovado", "aprovado pelo cliente", "finalizado", "ok"}:
        canonical_status = DeliveryStatus.APPROVED.value
        raw_sub_rank = 2 if folded_status != "ok" else 1
        if final_status not in {
            ApprovalStatus.APPROVED.value,
            ApprovalStatus.APPROVED_WITH_CAVEATS.value,
        }:
            final_status = ApprovalStatus.APPROVED.value
    elif folded_status in {"entregue", "enviado"}:
        if final_status in {
            ApprovalStatus.APPROVED.value,
            ApprovalStatus.APPROVED_WITH_CAVEATS.value,
        }:
            canonical_status = DeliveryStatus.APPROVED.value
            raw_sub_rank = 1
        elif final_status == ApprovalStatus.REJECTED.value:
            canonical_status = DeliveryStatus.CHANGES_REQUESTED.value
        else:
            canonical_status = DeliveryStatus.PENDING_APPROVAL.value
    elif folded_status in {"ajuste solicitado", "voltou pra ajuste"}:
        canonical_status = DeliveryStatus.CHANGES_REQUESTED.value
        final_status = ApprovalStatus.REJECTED.value
    elif folded_status in {
        "entrega em aprovacao",
        "aguardando aprovacao",
        "com o cliente",
        "aguardando cliente",
    }:
        canonical_status = DeliveryStatus.PENDING_APPROVAL.value
        if final_status in {
            ApprovalStatus.APPROVED.value,
            ApprovalStatus.APPROVED_WITH_CAVEATS.value,
        }:
            extra_flags.append("status_approval_conflict")
            final_status = ApprovalStatus.PENDING.value
    elif folded_status in {"aguardando planejamento", "planejamento pendente"}:
        canonical_status = DeliveryStatus.PENDING_PLANNING.value
        final_status = ApprovalStatus.PENDING.value
    elif folded_status in {"em producao", "em andamento", "fazendo"}:
        if final_status in {
            ApprovalStatus.APPROVED.value,
            ApprovalStatus.APPROVED_WITH_CAVEATS.value,
        }:
            extra_flags.append("status_approval_conflict")
            final_status = ApprovalStatus.PENDING.value
        if (
            delivery_type in {DeliveryType.ANALYSIS.value, DeliveryType.CONTENT.value}
            and planning_status == ApprovalStatus.PENDING.value
            and delivered_date is None
        ):
            canonical_status = DeliveryStatus.PENDING_PLANNING.value
        else:
            canonical_status = DeliveryStatus.IN_PRODUCTION.value
    else:
        raise ValueError(f"Unsupported status value '{cleaned_status}'.")

    if _notes_indicate_suspension(notes) and canonical_status != DeliveryStatus.CANCELLED.value:
        extra_flags.append("suspended_in_notes")

    return canonical_status, planning_status, final_status, raw_sub_rank, extra_flags


def parse_revision_count(raw_value: Any) -> tuple[int | None, list[str]]:
    cleaned = _clean_optional_str(raw_value)
    if cleaned is None:
        return 0, []

    folded = _fold_text(cleaned)
    if folded in TEXTUAL_REVISION_MAP:
        return TEXTUAL_REVISION_MAP[folded], ["textual_revision_parsed"]

    if re.fullmatch(r"-?\d+", folded):
        parsed = int(folded)
        if 0 <= parsed <= MAX_VALID_REVISIONS:
            return parsed, []
        return None, ["invalid_revision_count"]

    return None, ["invalid_revision_count"]


def parse_delivery_link(raw_link: Any) -> tuple[str | None, str | None, list[str]]:
    cleaned = _clean_optional_str(raw_link)
    if cleaned is None:
        return None, None, []
    if re.match(r"^https?://\S+$", cleaned, flags=re.IGNORECASE):
        return cleaned, None, []
    return None, cleaned, ["non_url_link"]


def _detect_inactive_assignees(df: pd.DataFrame) -> set[str]:
    inactive = set(KNOWN_INACTIVE_ASSIGNEES)
    for _, row in df.iterrows():
        assignee = _clean_optional_str(row.get("responsavel"))
        notes = _clean_optional_str(row.get("observacoes"))
        if assignee and notes and "(saiu)" in _fold_text(notes):
            inactive.add(_fold_text(assignee))
    return inactive


def _completeness_score(record: dict[str, Any]) -> int:
    score = 0
    for field in ("due_date", "delivered_date", "delivery_url", "delivery_reference", "notes"):
        if record.get(field) is not None:
            score += 1
    if record.get("revision_count") is not None:
        score += 1
    subtype = record.get("raw_subtype")
    if subtype and _fold_text(subtype) in SPECIFIC_SUBTYPES:
        score += 1
    return score


def _merge_approval(primary: str, candidates: list[str]) -> str:
    if ApprovalStatus.APPROVED_WITH_CAVEATS.value in candidates and primary == ApprovalStatus.APPROVED.value:
        return ApprovalStatus.APPROVED_WITH_CAVEATS.value
    if primary == ApprovalStatus.PENDING.value:
        for candidate in candidates:
            if candidate != ApprovalStatus.PENDING.value:
                return candidate
    return primary


def _reconcile_duplicate_group(records: list[dict[str, Any]]) -> tuple[dict[str, Any], dict[str, Any] | None]:
    if len(records) == 1:
        return records[0], None

    ordered = sorted(
        records,
        key=lambda item: (
            STATUS_MATURITY_RANK[item["status"]],
            item["raw_status_sub_rank"],
            _completeness_score(item),
            item["source_row_number"],
        ),
        reverse=True,
    )
    winner = dict(ordered[0])

    for candidate in ordered[1:]:
        for nullable_field in ("due_date", "delivered_date", "revision_count", "delivery_url", "delivery_reference"):
            if winner.get(nullable_field) is None and candidate.get(nullable_field) is not None:
                winner[nullable_field] = candidate[nullable_field]
        cand_subtype = candidate.get("raw_subtype")
        win_subtype = winner.get("raw_subtype")
        if cand_subtype and (
            win_subtype is None
            or (_fold_text(cand_subtype) in SPECIFIC_SUBTYPES and _fold_text(win_subtype) not in SPECIFIC_SUBTYPES)
            or (
                _fold_text(cand_subtype) == _fold_text(win_subtype)
                and any(ord(ch) > 127 for ch in cand_subtype)
                and not any(ord(ch) > 127 for ch in win_subtype)
            )
        ):
            winner["raw_subtype"] = cand_subtype

    if winner["status"] == DeliveryStatus.APPROVED.value:
        winner["final_approval_status"] = _merge_approval(
            winner["final_approval_status"],
            [item["final_approval_status"] for item in ordered],
        )
    winner["planning_approval_status"] = _merge_approval(
        winner["planning_approval_status"],
        [item["planning_approval_status"] for item in ordered],
    )

    merged_notes: list[str] = []
    for item in sorted(records, key=lambda rec: rec["source_row_number"]):
        note = item.get("notes")
        if note and note not in merged_notes:
            merged_notes.append(note)
    winner["notes"] = " | ".join(merged_notes) if merged_notes else None

    intrinsic_flags: set[str] = {"duplicate_merged"}
    for item in records:
        intrinsic_flags.update(item["intrinsic_flags"])
    winner["intrinsic_flags"] = sorted(intrinsic_flags)

    sorted_by_source = sorted(records, key=lambda rec: rec["source_row_number"])
    merge_detail = {
        "legacy_id": winner["legacy_id"],
        "source_rows": [item["source_row_number"] for item in sorted_by_source],
        "raw_clients": [item["raw_client"] for item in sorted_by_source],
        "raw_types": [item["raw_type"] or "" for item in sorted_by_source],
        "raw_statuses": [item["raw_status"] for item in sorted_by_source],
        "resolved_client": winner["client_name"],
        "resolved_type": winner["delivery_type"],
        "resolved_subtype": winner["raw_subtype"],
        "resolved_status": winner["status"],
        "resolved_final_approval": winner["final_approval_status"],
    }
    return winner, merge_detail


def _compute_final_quality_flags(record: dict[str, Any], inactive_assignees: set[str]) -> list[str]:
    flags = set(record["intrinsic_flags"])
    status = record["status"]
    requested_date: date = record["requested_date"]
    due_date: date | None = record["due_date"]
    delivered_date: date | None = record["delivered_date"]

    if due_date is None:
        flags.add("missing_due_date")
    if status == DeliveryStatus.APPROVED.value and delivered_date is None:
        flags.add("missing_delivered_date")
    if delivered_date is not None and delivered_date < requested_date:
        flags.add("delivered_before_requested")
    if delivered_date is not None and status in {
        DeliveryStatus.IN_PRODUCTION.value,
        DeliveryStatus.CANCELLED.value,
    }:
        flags.add("delivered_while_in_production")
    if (
        record["planning_approval_status"] == ApprovalStatus.REJECTED.value
        and status == DeliveryStatus.APPROVED.value
    ):
        flags.add("planning_rejected_but_approved")

    assignee_name = record.get("assignee_name")
    if (
        assignee_name
        and _fold_text(assignee_name) in inactive_assignees
        and status not in {DeliveryStatus.APPROVED.value, DeliveryStatus.CANCELLED.value}
    ):
        flags.add("inactive_assignee_open")

    return sorted(flags)


def _extract_contract_due_day(notes_list: list[str]) -> int | None:
    for note in notes_list:
        folded = _fold_text(note)
        match = re.search(r"contrato:\s*relatorio\s*ate\s*dia\s*(\d{1,2})", folded)
        if match:
            day = int(match.group(1))
            if 1 <= day <= 31:
                return day
    return None


def transform_deliveries_dataframe(
    raw_df: pd.DataFrame,
    reference_date: date = DEFAULT_CUTOFF_DATE,
) -> TransformResult:
    validate_required_columns(raw_df)
    if raw_df.empty:
        raise ValueError("Empty raw_df: expected at least one delivery record to transform.")

    working_df = raw_df.copy()
    if "source_row_number" not in working_df.columns:
        working_df.insert(0, "source_row_number", range(2, len(working_df) + 2))

    inactive_assignees = _detect_inactive_assignees(working_df)

    date_format_counts: dict[str, dict[str, int]] = {
        "data_solicitacao": {},
        "data_prevista": {},
        "data_entrega": {},
    }
    raw_client_variants: dict[str, set[str]] = {}
    raw_status_counts: dict[str, int] = {}
    raw_type_counts: dict[str, int] = {}
    parsed_records_by_id: dict[int, list[dict[str, Any]]] = {}

    for _, row in working_df.iterrows():
        source_row = int(row["source_row_number"])
        raw_id = _clean_optional_str(row["id"])
        if raw_id is None or not re.fullmatch(r"\d+", raw_id):
            raise ValueError(f"Invalid id '{row['id']}' at source row {source_row}: expected positive integer.")
        legacy_id = int(raw_id)

        raw_client = str(row["cliente"]) if row["cliente"] is not None else ""
        client_name = canonicalize_client_name(raw_client)
        raw_client_variants.setdefault(client_name, set()).add(raw_client)

        title = _clean_optional_str(row["titulo"])
        if not title:
            raise ValueError(f"Missing titulo at source row {source_row}: expected non-empty delivery title.")

        cleaned_raw_type = _clean_optional_str(row["tipo_entrega"])
        raw_type_key = cleaned_raw_type if cleaned_raw_type is not None else "<vazio>"
        raw_type_counts[raw_type_key] = raw_type_counts.get(raw_type_key, 0) + 1
        delivery_type, raw_subtype, inferred_type = normalize_delivery_type(cleaned_raw_type, title)

        for col_name in ("data_solicitacao", "data_prevista", "data_entrega"):
            fmt = classify_raw_date_format(row[col_name])
            col_bucket = date_format_counts[col_name]
            col_bucket[fmt] = col_bucket.get(fmt, 0) + 1

        requested_date, due_date, delivered_date, inferred_year = parse_row_dates(
            row["data_solicitacao"],
            row["data_prevista"],
            row["data_entrega"],
        )

        notes = _clean_optional_str(row["observacoes"])
        raw_status = str(row["status"]) if row["status"] is not None else ""
        raw_status_counts[raw_status] = raw_status_counts.get(raw_status, 0) + 1

        (
            canonical_status,
            planning_approval_status,
            final_approval_status,
            raw_status_sub_rank,
            status_flags,
        ) = normalize_status_and_approvals(
            raw_status=row["status"],
            raw_planning_approval=row["aprovado_planejamento"],
            raw_final_approval=row["aprovado_entrega"],
            delivery_type=delivery_type,
            delivered_date=delivered_date,
            notes=notes,
        )

        revision_count, revision_flags = parse_revision_count(row["num_revisoes"])
        delivery_url, delivery_reference, link_flags = parse_delivery_link(row["link"])

        intrinsic_flags: list[str] = []
        if inferred_type:
            intrinsic_flags.append("inferred_type")
        if inferred_year:
            intrinsic_flags.append("inferred_year")
        intrinsic_flags.extend(status_flags)
        intrinsic_flags.extend(revision_flags)
        intrinsic_flags.extend(link_flags)

        squad_name = _clean_optional_str(row["squad"])
        assignee_name = _clean_optional_str(row["responsavel"])

        record = {
            "source_row_number": source_row,
            "legacy_id": legacy_id,
            "raw_client": raw_client,
            "client_name": client_name,
            "squad_name": squad_name,
            "assignee_name": assignee_name,
            "raw_type": cleaned_raw_type,
            "delivery_type": delivery_type,
            "raw_subtype": raw_subtype,
            "title": title,
            "requested_date": requested_date,
            "due_date": due_date,
            "delivered_date": delivered_date,
            "raw_status": raw_status,
            "status": canonical_status,
            "raw_status_sub_rank": raw_status_sub_rank,
            "planning_approval_status": planning_approval_status,
            "final_approval_status": final_approval_status,
            "revision_count": revision_count,
            "delivery_url": delivery_url,
            "delivery_reference": delivery_reference,
            "notes": notes,
            "intrinsic_flags": sorted(set(intrinsic_flags)),
        }
        parsed_records_by_id.setdefault(legacy_id, []).append(record)

    deduplicated_records: list[dict[str, Any]] = []
    duplicate_merges: list[dict[str, Any]] = []

    for legacy_id in sorted(parsed_records_by_id.keys()):
        merged_record, merge_detail = _reconcile_duplicate_group(parsed_records_by_id[legacy_id])
        merged_record["quality_flags"] = _compute_final_quality_flags(merged_record, inactive_assignees)
        deduplicated_records.append(merged_record)
        if merge_detail is not None:
            duplicate_merges.append(merge_detail)

    deliveries_columns = [
        "legacy_id",
        "source_row_number",
        "client_name",
        "squad_name",
        "assignee_name",
        "delivery_type",
        "raw_subtype",
        "title",
        "requested_date",
        "due_date",
        "delivered_date",
        "status",
        "planning_approval_status",
        "final_approval_status",
        "revision_count",
        "delivery_url",
        "delivery_reference",
        "notes",
        "quality_flags",
    ]
    deliveries_df = pd.DataFrame(
        [{col: rec[col] for col in deliveries_columns} for rec in deduplicated_records],
        columns=deliveries_columns,
        dtype=object,
    )
    deliveries_df = deliveries_df.where(pd.notna(deliveries_df), None)

    client_rows: list[dict[str, Any]] = []
    for client_name, group in deliveries_df.groupby("client_name", sort=True):
        notes_list = [str(n) for n in group["notes"].dropna().tolist() if str(n).strip()]
        folded_notes = " | ".join(_fold_text(n) for n in notes_list)
        client_rows.append(
            {
                "name": client_name,
                "slug": slugify_client_name(client_name),
                "contract_due_day": _extract_contract_due_day(notes_list),
                "requires_legal_review": "juridico" in folded_notes,
                "requires_po_review": "po do cliente" in folded_notes,
                "raw_variants": sorted(raw_client_variants.get(client_name, {client_name})),
                "delivery_count": int(len(group)),
            }
        )
    clients_df = pd.DataFrame(client_rows)

    squad_rows: list[dict[str, Any]] = []
    for squad_name, group in deliveries_df.dropna(subset=["squad_name"]).groupby("squad_name", sort=True):
        squad_rows.append(
            {
                "name": str(squad_name),
                "delivery_count": int(len(group)),
            }
        )
    squads_df = pd.DataFrame(squad_rows, columns=["name", "delivery_count"])

    assignee_rows: list[dict[str, Any]] = []
    for assignee_name, group in deliveries_df.dropna(subset=["assignee_name"]).groupby("assignee_name", sort=True):
        squad_counts = group["squad_name"].dropna().value_counts()
        default_squad = str(squad_counts.index[0]) if not squad_counts.empty else None
        is_active = _fold_text(str(assignee_name)) not in inactive_assignees
        open_mask = ~group["status"].isin([DeliveryStatus.APPROVED.value, DeliveryStatus.CANCELLED.value])
        assignee_rows.append(
            {
                "name": str(assignee_name),
                "default_squad_name": default_squad,
                "is_active": is_active,
                "delivery_count": int(len(group)),
                "open_delivery_count": int(open_mask.sum()),
            }
        )
    assignees_df = pd.DataFrame(
        assignee_rows,
        columns=["name", "default_squad_name", "is_active", "delivery_count", "open_delivery_count"],
    )

    quality_flag_counts: dict[str, int] = {}
    for flags in deliveries_df["quality_flags"]:
        for flag in flags:
            quality_flag_counts[flag] = quality_flag_counts.get(flag, 0) + 1

    approved_mask = deliveries_df["status"] == DeliveryStatus.APPROVED.value
    open_mask = ~deliveries_df["status"].isin([DeliveryStatus.APPROVED.value, DeliveryStatus.CANCELLED.value])

    approved_with_dates = deliveries_df[
        approved_mask & deliveries_df["due_date"].notna() & deliveries_df["delivered_date"].notna()
    ]
    late_historical_df = approved_with_dates[
        approved_with_dates["delivered_date"] > approved_with_dates["due_date"]
    ]
    open_overdue_df = deliveries_df[
        open_mask & deliveries_df["due_date"].notna() & (deliveries_df["due_date"] < reference_date)
    ]
    inactive_names = set(assignees_df.loc[~assignees_df["is_active"], "name"].tolist())
    orphan_open_df = deliveries_df[open_mask & deliveries_df["assignee_name"].isin(inactive_names)]

    yearless_total = sum(
        bucket.get("yearless_dd_mmm", 0) for bucket in date_format_counts.values()
    )
    excel_serial_total = sum(
        bucket.get("excel_serial", 0) for bucket in date_format_counts.values()
    )

    diagnostics_summary: dict[str, Any] = {
        "raw_row_count": int(len(working_df)),
        "deduplicated_row_count": int(len(deliveries_df)),
        "duplicate_rows_removed": int(len(working_df) - len(deliveries_df)),
        "duplicate_id_count": len(duplicate_merges),
        "duplicate_merges": duplicate_merges,
        "raw_distinct_clients": int(working_df["cliente"].nunique(dropna=True)),
        "canonical_client_count": int(len(clients_df)),
        "client_variant_groups": {
            row["name"]: row["raw_variants"]
            for row in client_rows
            if len(row["raw_variants"]) > 1
        },
        "raw_distinct_statuses": int(working_df["status"].nunique(dropna=True)),
        "raw_status_counts": dict(sorted(raw_status_counts.items(), key=lambda kv: (-kv[1], kv[0]))),
        "canonical_status_counts": {
            str(k): int(v) for k, v in deliveries_df["status"].value_counts().items()
        },
        "raw_type_counts": dict(sorted(raw_type_counts.items(), key=lambda kv: (-kv[1], kv[0]))),
        "canonical_type_counts": {
            str(k): int(v) for k, v in deliveries_df["delivery_type"].value_counts().items()
        },
        "squad_count": int(len(squads_df)),
        "assignee_count": int(len(assignees_df)),
        "inactive_assignees": sorted(inactive_names),
        "date_range": {
            "min_requested_date": deliveries_df["requested_date"].min().isoformat(),
            "max_requested_date": deliveries_df["requested_date"].max().isoformat(),
            "min_due_date": (
                deliveries_df["due_date"].dropna().min().isoformat()
                if deliveries_df["due_date"].notna().any()
                else None
            ),
            "max_due_date": (
                deliveries_df["due_date"].dropna().max().isoformat()
                if deliveries_df["due_date"].notna().any()
                else None
            ),
            "min_delivered_date": (
                deliveries_df["delivered_date"].dropna().min().isoformat()
                if deliveries_df["delivered_date"].notna().any()
                else None
            ),
            "max_delivered_date": (
                deliveries_df["delivered_date"].dropna().max().isoformat()
                if deliveries_df["delivered_date"].notna().any()
                else None
            ),
        },
        "date_format_counts": date_format_counts,
        "yearless_date_cells_count": int(yearless_total),
        "excel_serial_date_cells_count": int(excel_serial_total),
        "quality_flag_counts": dict(sorted(quality_flag_counts.items(), key=lambda kv: (-kv[1], kv[0]))),
        "anomalous_delivery_count": int(deliveries_df["quality_flags"].map(bool).sum()),
        "sla_snapshot": {
            "reference_date": reference_date.isoformat(),
            "open_deliveries_count": int(open_mask.sum()),
            "open_overdue_at_cutoff_count": int(len(open_overdue_df)),
            "completed_evaluable_count": int(len(approved_with_dates)),
            "delivered_late_historical_count": int(len(late_historical_df)),
            "historical_late_rate_pct": round(
                100.0 * len(late_historical_df) / len(approved_with_dates),
                2,
            )
            if len(approved_with_dates) > 0
            else 0.0,
            "orphan_open_deliveries_count": int(len(orphan_open_df)),
        },
        "contract_rules_clients": {
            "day_5_sla": sorted(
                clients_df.loc[clients_df["contract_due_day"] == 5, "name"].tolist()
            ),
            "po_review": sorted(
                clients_df.loc[clients_df["requires_po_review"], "name"].tolist()
            ),
            "legal_review": sorted(
                clients_df.loc[clients_df["requires_legal_review"], "name"].tolist()
            ),
        },
    }

    return TransformResult(
        deliveries_df=deliveries_df,
        clients_df=clients_df,
        squads_df=squads_df,
        assignees_df=assignees_df,
        diagnostics_summary=diagnostics_summary,
    )
