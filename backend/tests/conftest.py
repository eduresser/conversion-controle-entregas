from __future__ import annotations

from collections.abc import Generator

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import Base, apply_star_schema_views, build_engine
import app.models.entities  # noqa: F401


def pytest_configure(config: pytest.Config) -> None:
    config.addinivalue_line("markers", "spec(tag): specification acceptance criterion tag")
    config.addinivalue_line("markers", "principle(tag): constitutional principle tag")


@pytest.fixture(scope="session")
def test_engine() -> Generator[Engine, None, None]:
    engine = build_engine(settings.test_database_url)
    Base.metadata.create_all(bind=engine)
    apply_star_schema_views(bind=engine)
    with engine.begin() as connection:
        connection.execute(
            text(
                "TRUNCATE TABLE delivery_events, deliveries, import_batches, "
                "users, assignees, clients, squads RESTART IDENTITY CASCADE"
            )
        )
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture()
def db_session(test_engine: Engine) -> Generator[Session, None, None]:
    connection = test_engine.connect()
    outer_transaction = connection.begin()
    session = Session(
        bind=connection,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
        join_transaction_mode="create_savepoint",
    )
    try:
        yield session
    finally:
        session.close()
        if outer_transaction.is_active:
            outer_transaction.rollback()
        connection.close()
