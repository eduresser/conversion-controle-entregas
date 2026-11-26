from app.api.routes_auth import router as auth_router
from app.api.routes_dashboard import router as dashboard_router
from app.api.routes_deliveries import router as deliveries_router

__all__ = ["auth_router", "dashboard_router", "deliveries_router"]
