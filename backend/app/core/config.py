from __future__ import annotations

from datetime import date
from functools import lru_cache
import hashlib
import os
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[3]


def normalize_database_url(raw_url: str) -> str:
    if not isinstance(raw_url, str) or not raw_url.strip():
        raise ValueError("Invalid database_url: expected a non-empty PostgreSQL connection URL.")
    cleaned = raw_url.strip()
    if cleaned.startswith("postgres://"):
        return "postgresql+psycopg://" + cleaned[len("postgres://") :]
    if cleaned.startswith("postgresql://"):
        return "postgresql+psycopg://" + cleaned[len("postgresql://") :]
    return cleaned


def _resolve_default_jwt_secret() -> str:
    env_value = os.getenv("JWT_SECRET") or os.getenv("SECRET_KEY")
    if env_value and env_value.strip():
        return env_value.strip()
    return hashlib.sha256(b"conversion-delivery-control-local-dev").hexdigest()


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(REPO_ROOT / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Conversion Delivery Control API"
    environment: str = "development"
    database_url: str = "postgresql+psycopg://conversion:conversion@localhost:5432/conversion"
    test_database_url: str = "postgresql+psycopg://conversion:conversion@localhost:5432/conversion_test"
    jwt_secret: str = Field(default_factory=_resolve_default_jwt_secret)
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 720
    default_reference_date: date = date(2026, 10, 31)
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    @field_validator("database_url", "test_database_url", mode="before")
    @classmethod
    def _validate_db_url(cls, value: str) -> str:
        return normalize_database_url(value)

    @field_validator("access_token_expire_minutes")
    @classmethod
    def _validate_token_expiry(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("Invalid access_token_expire_minutes: expected a positive integer.")
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def repo_root(self) -> Path:
        return REPO_ROOT

    @property
    def excel_source_path(self) -> Path:
        return REPO_ROOT / "docs" / "controle_entregas.xlsx"

    @property
    def diagnostics_report_path(self) -> Path:
        return REPO_ROOT / "docs" / "diagnostico-dados.md"

    @property
    def star_schema_sql_path(self) -> Path:
        return REPO_ROOT / "sql" / "star_schema_views.sql"

    @property
    def analytics_queries_sql_path(self) -> Path:
        return REPO_ROOT / "sql" / "analytics_queries.sql"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
