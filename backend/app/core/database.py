from __future__ import annotations

from collections.abc import Generator
import logging
from pathlib import Path

from sqlalchemy import Connection, Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import normalize_database_url, settings

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    pass


def build_engine(database_url: str | None = None) -> Engine:
    resolved_url = normalize_database_url(database_url or settings.database_url)
    return create_engine(resolved_url, pool_pre_ping=True)


engine = build_engine()

SessionLocal = sessionmaker(
    bind=engine,
    class_=Session,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    except Exception as exc:
        db.rollback()
        logger.error("Database session error during request handling", exc_info=exc)
        raise
    finally:
        db.close()


def apply_star_schema_views(bind: Engine | Connection | None = None, sql_path: Path | None = None) -> None:
    target_path = sql_path or settings.star_schema_sql_path
    if not target_path.exists():
        raise FileNotFoundError(f"Star Schema SQL file not found at expected path: {target_path}")
    sql_script = target_path.read_text(encoding="utf-8")
    target_bind = bind or engine
    if isinstance(target_bind, Connection):
        target_bind.exec_driver_sql(sql_script)
        return
    with target_bind.begin() as connection:
        connection.exec_driver_sql(sql_script)
