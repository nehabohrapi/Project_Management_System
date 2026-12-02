from app.routers.auth import router as auth_router
from app.routers.dashboard import router as dashboard_router
from app.routers.projects import router as projects_router
from app.routers.tasks import router as tasks_router

__all__ = ["auth_router", "dashboard_router", "projects_router", "tasks_router"]