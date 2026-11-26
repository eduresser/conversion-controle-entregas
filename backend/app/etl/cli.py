from __future__ import annotations

import argparse
import logging
from pathlib import Path

from app.core.config import settings
from app.core.database import SessionLocal
from app.etl.diagnostics import write_diagnostics_report
from app.etl.extract import extract_raw_deliveries
from app.etl.load import bootstrap_database
from app.etl.transform import transform_deliveries_dataframe

logger = logging.getLogger(__name__)


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Conversion Pandas ETL & Database Bootstrap CLI")
    parser.add_argument(
        "--xlsx-path",
        type=Path,
        default=settings.excel_source_path,
        help="Path to source controle_entregas.xlsx file",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Truncate existing records and reseed from spreadsheet",
    )
    parser.add_argument(
        "--write-report",
        action="store_true",
        help="Generate Markdown diagnostics report at --report-path",
    )
    parser.add_argument(
        "--report-path",
        type=Path,
        default=settings.diagnostics_report_path,
        help="Output path for PT-BR Markdown diagnostics report",
    )
    return parser


def run_cli(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    parser = _build_parser()
    args = parser.parse_args(argv)

    try:
        with SessionLocal() as session:
            summary = bootstrap_database(
                session=session,
                xlsx_path=args.xlsx_path,
                force=bool(args.force),
            )
            if summary.skipped:
                logger.info(
                    "Bootstrap skipped (idempotent): %d deliveries already present in database.",
                    summary.loaded_deliveries_count,
                )
            else:
                logger.info(
                    "Bootstrap completed: %d raw rows -> %d deliveries, %d clients, %d squads, %d assignees, %d users, %d events.",
                    summary.raw_row_count,
                    summary.loaded_deliveries_count,
                    summary.clients_count,
                    summary.squads_count,
                    summary.assignees_count,
                    summary.users_seeded_count,
                    summary.events_created_count,
                )

            if args.write_report:
                transform_result = summary.transform_result
                if transform_result is None:
                    raw_df = extract_raw_deliveries(args.xlsx_path)
                    transform_result = transform_deliveries_dataframe(
                        raw_df,
                        reference_date=settings.default_reference_date,
                    )
                report_file = write_diagnostics_report(
                    transform_result=transform_result,
                    output_path=args.report_path,
                    session=session,
                    reference_date=settings.default_reference_date,
                )
                logger.info("Diagnostics report written to %s", report_file)
        return 0
    except Exception as exc:
        logger.error("ETL CLI execution failed for input '%s'", args.xlsx_path, exc_info=exc)
        return 1


def main() -> None:
    raise SystemExit(run_cli())


if __name__ == "__main__":
    main()
