from __future__ import annotations

import logging
from pathlib import Path

import pandas as pd

logger = logging.getLogger(__name__)

REQUIRED_EXCEL_COLUMNS: tuple[str, ...] = (
    "id",
    "cliente",
    "tipo_entrega",
    "titulo",
    "squad",
    "responsavel",
    "data_solicitacao",
    "data_prevista",
    "data_entrega",
    "status",
    "aprovado_planejamento",
    "aprovado_entrega",
    "num_revisoes",
    "link",
    "observacoes",
)

SUPPORTED_EXCEL_SUFFIXES: frozenset[str] = frozenset({".xlsx", ".xlsm", ".xls"})


def validate_required_columns(df: pd.DataFrame) -> None:
    if not isinstance(df, pd.DataFrame):
        raise ValueError("Invalid DataFrame input: expected a pandas.DataFrame instance.")
    present = {str(col).strip() for col in df.columns}
    missing = [col for col in REQUIRED_EXCEL_COLUMNS if col not in present]
    if missing:
        raise ValueError(
            f"Missing required spreadsheet columns {missing}. "
            f"Expected columns: {list(REQUIRED_EXCEL_COLUMNS)}."
        )


def extract_raw_deliveries(xlsx_path: Path | str) -> pd.DataFrame:
    if xlsx_path is None or not str(xlsx_path).strip():
        raise ValueError("Invalid xlsx_path: expected a non-empty path to an Excel (.xlsx) file.")

    resolved_path = Path(xlsx_path).expanduser().resolve()
    if resolved_path.suffix.lower() not in SUPPORTED_EXCEL_SUFFIXES:
        raise ValueError(
            f"Invalid xlsx_path '{resolved_path}': expected one of {sorted(SUPPORTED_EXCEL_SUFFIXES)}."
        )
    if not resolved_path.exists() or not resolved_path.is_file():
        raise FileNotFoundError(
            f"Spreadsheet file not found at '{resolved_path}'. Expected readable Excel file."
        )

    try:
        raw_df = pd.read_excel(resolved_path, dtype=str, keep_default_na=False)
    except Exception as exc:
        logger.error("Failed to read Excel file '%s'", resolved_path, exc_info=exc)
        raise RuntimeError("Unable to read source spreadsheet file.") from exc

    raw_df.columns = [str(col).strip() for col in raw_df.columns]
    validate_required_columns(raw_df)

    normalized_df = raw_df.loc[:, list(REQUIRED_EXCEL_COLUMNS)].copy()
    for column in REQUIRED_EXCEL_COLUMNS:
        normalized_df[column] = normalized_df[column].map(
            lambda value: None if value is None or (isinstance(value, str) and value.strip() == "") else str(value)
        )

    normalized_df.insert(0, "source_row_number", range(2, len(normalized_df) + 2))
    return normalized_df
