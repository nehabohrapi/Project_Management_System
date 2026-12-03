from pydantic import BaseModel

from app.schemas.auth import UserPublic
from app.schemas.task import TaskRead


class DashboardTaskSummary(BaseModel):
    total: int
    todo: int
    in_progress: int
    completed: int


class DashboardData(BaseModel):
    user: UserPublic
    project_count: int
    task_summary: DashboardTaskSummary
    recent_tasks: list[TaskRead]
    assigned_tasks: list[TaskRead]
