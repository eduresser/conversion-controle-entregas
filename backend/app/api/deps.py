from __future__ import annotations

import logging

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.database import get_db
from app.core.security import decode_access_token
from app.models.entities import User, UserRole
from app.services.delivery_service import ServiceError

logger = logging.getLogger(__name__)

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise ServiceError(
            status_code=401,
            user_message="Autenticação obrigatória. Faça login para continuar.",
        )

    decoded = decode_access_token(credentials.credentials)
    if decoded is None:
        raise ServiceError(
            status_code=401,
            user_message="Sessão inválida ou expirada. Faça login novamente.",
        )

    raw_sub = str(decoded.get("sub", "")).strip()
    if not raw_sub.isdigit():
        logger.warning("Rejected JWT with non-numeric subject claim: %s", raw_sub)
        raise ServiceError(
            status_code=401,
            user_message="Sessão inválida. Faça login novamente.",
        )

    user = db.scalar(
        select(User).where(User.id == int(raw_sub)).options(selectinload(User.client))
    )
    if user is None or not user.is_active:
        raise ServiceError(
            status_code=401,
            user_message="Usuário não encontrado ou inativo.",
            context={"user_id": int(raw_sub)},
        )

    return user


def require_analyst(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != UserRole.ANALYST.value:
        raise ServiceError(
            status_code=403,
            user_message="Acesso restrito aos analistas da agência.",
            context={"user_id": current_user.id, "role": current_user.role},
        )
    return current_user
