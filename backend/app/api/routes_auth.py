from __future__ import annotations

import logging

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.security import create_access_token, verify_password
from app.etl.load import DEMO_DEFAULT_PASSWORD, DEMO_USERS
from app.models.entities import User
from app.schemas.auth import DemoUserItem, LoginRequest, LoginResponse, UserProfileResponse
from app.services.delivery_service import ServiceError

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _to_user_profile(user: User) -> UserProfileResponse:
    return UserProfileResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,  # type: ignore[arg-type]
        client_id=user.client_id,
        client_name=user.client.name if user.client else None,
        assignee_id=user.assignee_id,
    )


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> LoginResponse:
    user = db.scalar(
        select(User).where(User.email == payload.email).options(selectinload(User.client))
    )
    if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
        logger.warning("Failed login attempt for email='%s'", payload.email)
        raise ServiceError(
            status_code=401,
            user_message="E-mail ou senha inválidos.",
            context={"email": payload.email},
        )

    access_token = create_access_token(
        subject=user.id,
        extra_claims={"role": user.role, "client_id": user.client_id},
    )
    return LoginResponse(
        access_token=access_token,
        token_type="bearer",
        user=_to_user_profile(user),
    )


@router.get("/me", response_model=UserProfileResponse)
def get_me(current_user: User = Depends(get_current_user)) -> UserProfileResponse:
    return _to_user_profile(current_user)


@router.get("/demo-users", response_model=list[DemoUserItem])
def list_demo_users(db: Session = Depends(get_db)) -> list[DemoUserItem]:
    demo_emails = [str(spec["email"]) for spec in DEMO_USERS if spec.get("email")]
    db_users = {
        user.email: user
        for user in db.scalars(
            select(User)
            .where(User.email.in_(demo_emails), User.is_active.is_(True))
            .options(selectinload(User.client))
        ).all()
    }

    items: list[DemoUserItem] = []
    for spec in DEMO_USERS:
        email = str(spec["email"])
        matched = db_users.get(email)
        if matched is not None:
            items.append(
                DemoUserItem(
                    email=matched.email,
                    full_name=matched.full_name,
                    role=matched.role,  # type: ignore[arg-type]
                    client_name=matched.client.name if matched.client else None,
                    password_hint=DEMO_DEFAULT_PASSWORD,
                )
            )
        else:
            items.append(
                DemoUserItem(
                    email=email,
                    full_name=str(spec["full_name"]),
                    role=str(spec["role"]),  # type: ignore[arg-type]
                    client_name=str(spec["client_name"]) if spec.get("client_name") else None,
                    password_hint=DEMO_DEFAULT_PASSWORD,
                )
            )
    return items
