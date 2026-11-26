from __future__ import annotations

import logging
from typing import Any

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api import auth_router, dashboard_router, deliveries_router
from app.core.config import settings
from app.core.database import get_db
from app.services.delivery_service import ServiceError

logger = logging.getLogger(__name__)


def create_app() -> FastAPI:
    application = FastAPI(
        title=settings.app_name,
        version="0.1.0",
    )

    cors_origins = settings.cors_origin_list or ["http://localhost:3000"]
    application.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_origin_regex=r"https?://.*" if settings.environment == "development" else None,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.exception_handler(ServiceError)
    async def handle_service_error(request: Request, exc: ServiceError) -> JSONResponse:
        if exc.status_code >= 500:
            logger.error(
                "Service error %s on %s %s | context=%s",
                exc.status_code,
                request.method,
                request.url.path,
                exc.context,
            )
        else:
            logger.info(
                "Domain rejection %s on %s %s | context=%s",
                exc.status_code,
                request.method,
                request.url.path,
                exc.context,
            )
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.user_message},
        )

    @application.exception_handler(StarletteHTTPException)
    async def handle_http_exception(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        logger.info("HTTPException %s on %s %s", exc.status_code, request.method, request.url.path)
        detail = exc.detail if isinstance(exc.detail, str) else "Não foi possível concluir a solicitação."
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": detail},
        )

    @application.exception_handler(RequestValidationError)
    async def handle_validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        sanitized_errors: list[dict[str, str]] = []
        for raw_err in exc.errors():
            loc_parts = [str(part) for part in raw_err.get("loc", ()) if part != "body"]
            field_path = ".".join(loc_parts) if loc_parts else "request"
            sanitized_errors.append(
                {
                    "field": field_path,
                    "message": str(raw_err.get("msg", "Valor inválido.")),
                    "type": str(raw_err.get("type", "validation_error")),
                }
            )
        logger.warning(
            "Request validation failed on %s %s | fields=%s",
            request.method,
            request.url.path,
            [item["field"] for item in sanitized_errors],
        )
        return JSONResponse(
            status_code=422,
            content={
                "detail": "Dados inválidos na solicitação. Verifique os campos preenchidos.",
                "errors": sanitized_errors,
            },
        )

    @application.exception_handler(Exception)
    async def handle_unexpected_exception(request: Request, exc: Exception) -> JSONResponse:
        logger.error(
            "Unhandled exception during %s %s",
            request.method,
            request.url.path,
            exc_info=exc,
        )
        return JSONResponse(
            status_code=500,
            content={"detail": "Ocorreu um erro interno inesperado. Tente novamente em instantes."},
        )

    @application.get("/api/health", tags=["system"])
    def healthcheck(db: Session = Depends(get_db)) -> dict[str, Any]:
        db.execute(text("SELECT 1"))
        return {
            "status": "ok",
            "service": settings.app_name,
            "environment": settings.environment,
        }

    application.include_router(auth_router)
    application.include_router(dashboard_router)
    application.include_router(deliveries_router)

    return application


app = create_app()
