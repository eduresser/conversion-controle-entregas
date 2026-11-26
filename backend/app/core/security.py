from __future__ import annotations

from datetime import UTC, datetime, timedelta
import hashlib
import logging
from typing import Any

import bcrypt
import jwt

from app.core.config import settings

logger = logging.getLogger(__name__)


def _derive_signing_key(raw_secret: str) -> str:
    if not isinstance(raw_secret, str) or not raw_secret.strip():
        return hashlib.sha256(b"conversion-delivery-control-local-dev").hexdigest()
    cleaned = raw_secret.strip()
    if len(cleaned.encode("utf-8")) < 32:
        return hashlib.sha256(cleaned.encode("utf-8")).hexdigest()
    return cleaned


def _normalize_password_bytes(plain_password: str) -> bytes:
    if not isinstance(plain_password, str) or not plain_password:
        raise ValueError("Invalid plain_password: expected a non-empty string.")
    encoded = plain_password.encode("utf-8")
    if len(encoded) > 72:
        return hashlib.sha256(encoded).hexdigest().encode("utf-8")
    return encoded


def hash_password(plain_password: str) -> str:
    password_bytes = _normalize_password_bytes(plain_password)
    hashed = bcrypt.hashpw(password_bytes, bcrypt.gensalt(rounds=12))
    return hashed.decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    if not isinstance(plain_password, str) or not plain_password:
        logger.warning("Password verification rejected due to empty plain_password input")
        return False
    if not isinstance(password_hash, str) or not password_hash.strip():
        logger.warning("Password verification rejected due to empty password_hash input")
        return False
    try:
        password_bytes = _normalize_password_bytes(plain_password)
        return bcrypt.checkpw(password_bytes, password_hash.strip().encode("utf-8"))
    except (ValueError, TypeError) as exc:
        logger.warning("Password verification failed due to malformed hash format: %s", type(exc).__name__)
        return False


def create_access_token(
    subject: str | int,
    extra_claims: dict[str, Any] | None = None,
    expires_delta: timedelta | None = None,
) -> str:
    subject_str = str(subject).strip() if subject is not None else ""
    if not subject_str:
        raise ValueError("Invalid token subject: expected a non-empty string or integer identifier.")
    now = datetime.now(UTC)
    lifetime = expires_delta or timedelta(minutes=settings.access_token_expire_minutes)
    if lifetime.total_seconds() <= 0:
        raise ValueError("Invalid expires_delta: expected a positive duration.")

    payload: dict[str, Any] = {}
    if extra_claims:
        if not isinstance(extra_claims, dict):
            raise ValueError("Invalid extra_claims: expected a dictionary of JWT claims.")
        payload.update(extra_claims)
    payload.update(
        {
            "sub": subject_str,
            "iat": int(now.timestamp()),
            "exp": int((now + lifetime).timestamp()),
        }
    )
    signing_key = _derive_signing_key(settings.jwt_secret)
    return jwt.encode(payload, signing_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any] | None:
    if not isinstance(token, str) or not token.strip():
        logger.warning("JWT decode rejected due to empty token input")
        return None
    signing_key = _derive_signing_key(settings.jwt_secret)
    try:
        decoded = jwt.decode(
            token.strip(),
            signing_key,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "exp"]},
        )
        if not isinstance(decoded, dict) or not str(decoded.get("sub", "")).strip():
            logger.warning("JWT decode rejected due to missing subject claim")
            return None
        return decoded
    except jwt.ExpiredSignatureError:
        logger.info("JWT decode rejected due to expired token")
        return None
    except jwt.PyJWTError as exc:
        logger.warning("JWT decode rejected due to invalid token structure: %s", type(exc).__name__)
        return None
