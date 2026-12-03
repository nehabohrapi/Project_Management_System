from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.authorization.dependencies import get_current_user
from app.database.connection import get_db
from app.models import ProjectMember, Task, TaskStatus, User
from app.schemas.auth import UserPublic
from app.schemas.common import ApiResponse
from app.schemas.dashboard import DashboardData, DashboardTaskSummary
from app.schemas.task import TaskRead


router = APIRouter(prefix="/api", tags=["dashboard"])


@router.get("/dashboard", response_model=ApiResponse[DashboardData])
def get_dashboard(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ApiResponse[DashboardData]:
    counts = db.execute(
        select(
            func.count(func.distinct(ProjectMember.project_id)),
            func.count(Task.id),
            func.count(Task.id).filter(Task.status == TaskStatus.TODO),
            func.count(Task.id).filter(Task.status == TaskStatus.IN_PROGRESS),
            func.count(Task.id).filter(Task.status == TaskStatus.COMPLETED),
        )
        .select_from(ProjectMember)
        .outerjoin(Task, Task.project_id == ProjectMember.project_id)
        .where(ProjectMember.user_id == current_user.id)
    ).one()

    recent_tasks = db.scalars(
        select(Task)
        .join(ProjectMember, ProjectMember.project_id == Task.project_id)
        .where(ProjectMember.user_id == current_user.id)
        .order_by(Task.created_at.desc(), Task.id.desc())
        .limit(5)
    ).all()

    assigned_tasks = db.scalars(
        select(Task)
        .join(ProjectMember, ProjectMember.project_id == Task.project_id)
        .where(
            ProjectMember.user_id == current_user.id,
            Task.assignee_id == current_user.id,
        )
        .order_by(Task.updated_at.desc(), Task.id.desc())
        .limit(5)
    ).all()

    return ApiResponse(
        message="Dashboard fetched",
        data=DashboardData(
            user=UserPublic.model_validate(current_user),
            project_count=counts[0],
            task_summary=DashboardTaskSummary(
                total=counts[1],
                todo=counts[2],
                in_progress=counts[3],
                completed=counts[4],
            ),
            recent_tasks=[TaskRead.model_validate(task) for task in recent_tasks],
            assigned_tasks=[
                TaskRead.model_validate(task) for task in assigned_tasks
            ],
        ),
    )
