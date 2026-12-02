import math
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.authorization import Policy, authorize
from app.authorization.dependencies import get_current_user
from app.database.connection import get_db
from app.models import Project, ProjectMember, Task, TaskPriority, TaskStatus, User
from app.schemas.common import ApiResponse, PaginatedData, Pagination
from app.schemas.task import TaskCreate, TaskPatch, TaskRead, TaskUpdate


router = APIRouter(prefix="/api", tags=["tasks"])


@router.post(
    "/projects/{project_id}/tasks",
    response_model=ApiResponse[TaskRead],
    status_code=status.HTTP_201_CREATED,
)
def create_task(
    project_id: int,
    task_data: TaskCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ApiResponse[TaskRead]:
    project = _get_project_or_404(db, project_id)
    authorize(
        Policy.TASK_CREATE,
        current_user,
        project,
        db,
        assignee_id=task_data.assignee_id,
    )
    task = Task(
        project_id=project.id,
        title=task_data.title,
        description=task_data.description,
        created_by=current_user.id,
        assignee_id=task_data.assignee_id,
        priority=task_data.priority,
        status=TaskStatus.TODO,
        due_date=task_data.due_date,
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return ApiResponse(message="Task created", data=TaskRead.model_validate(task))


@router.get(
    "/projects/{project_id}/tasks",
    response_model=ApiResponse[PaginatedData[TaskRead]],
)
def list_project_tasks(
    project_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    search: Annotated[str | None, Query(max_length=200)] = None,
    task_status: Annotated[TaskStatus | None, Query(alias="status")] = None,
    priority: TaskPriority | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 10,
) -> ApiResponse[PaginatedData[TaskRead]]:
    project = _get_project_or_404(db, project_id)
    authorize(Policy.PROJECT_VIEW, current_user, project, db)
    return _list_tasks(
        db,
        current_user,
        project_id=project.id,
        search=search,
        task_status=task_status,
        priority=priority,
        page=page,
        limit=limit,
    )


@router.get("/tasks", response_model=ApiResponse[PaginatedData[TaskRead]])
def list_tasks(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    search: Annotated[str | None, Query(max_length=200)] = None,
    task_status: Annotated[TaskStatus | None, Query(alias="status")] = None,
    priority: TaskPriority | None = None,
    project_id: Annotated[int | None, Query(ge=1)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 10,
) -> ApiResponse[PaginatedData[TaskRead]]:
    return _list_tasks(
        db,
        current_user,
        project_id=project_id,
        search=search,
        task_status=task_status,
        priority=priority,
        page=page,
        limit=limit,
    )


@router.get("/tasks/{task_id}", response_model=ApiResponse[TaskRead])
def get_task(
    task_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ApiResponse[TaskRead]:
    task = _get_task_or_404(db, task_id)
    authorize(Policy.TASK_VIEW, current_user, task, db)
    return ApiResponse(message="Task fetched", data=TaskRead.model_validate(task))


@router.put("/tasks/{task_id}", response_model=ApiResponse[TaskRead])
def update_task(
    task_id: int,
    task_data: TaskUpdate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ApiResponse[TaskRead]:
    task = _get_task_or_404(db, task_id)
    changes = task_data.model_dump()
    authorize(Policy.TASK_UPDATE, current_user, task, db, changes=changes)
    if changes["status"] == TaskStatus.COMPLETED:
        authorize(Policy.TASK_COMPLETE, current_user, task, db, changes=changes)

    for field, value in changes.items():
        setattr(task, field, value)
    db.commit()
    db.refresh(task)
    return ApiResponse(message="Task updated", data=TaskRead.model_validate(task))


@router.patch("/tasks/{task_id}", response_model=ApiResponse[TaskRead])
def patch_task(
    task_id: int,
    task_data: TaskPatch,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ApiResponse[TaskRead]:
    task = _get_task_or_404(db, task_id)
    changes = task_data.model_dump(exclude_unset=True)
    authorize(Policy.TASK_UPDATE, current_user, task, db, changes=changes)
    if changes.get("status", task.status) == TaskStatus.COMPLETED:
        authorize(Policy.TASK_COMPLETE, current_user, task, db, changes=changes)

    for field, value in changes.items():
        setattr(task, field, value)
    if changes:
        db.commit()
        db.refresh(task)
    return ApiResponse(message="Task updated", data=TaskRead.model_validate(task))


@router.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(
    task_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    task = _get_task_or_404(db, task_id)
    authorize(Policy.TASK_DELETE, current_user, task, db)
    db.delete(task)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _list_tasks(
    db: Session,
    current_user: User,
    *,
    project_id: int | None,
    search: str | None,
    task_status: TaskStatus | None,
    priority: TaskPriority | None,
    page: int,
    limit: int,
) -> ApiResponse[PaginatedData[TaskRead]]:
    conditions = [ProjectMember.user_id == current_user.id]
    if project_id is not None:
        conditions.append(Task.project_id == project_id)
    if search is not None:
        pattern = f"%{search.strip()}%"
        conditions.append(
            or_(Task.title.ilike(pattern), Task.description.ilike(pattern))
        )
    if task_status is not None:
        conditions.append(Task.status == task_status)
    if priority is not None:
        conditions.append(Task.priority == priority)

    total = db.scalar(
        select(func.count(Task.id))
        .join(ProjectMember, ProjectMember.project_id == Task.project_id)
        .where(*conditions)
    ) or 0
    tasks = db.scalars(
        select(Task)
        .join(ProjectMember, ProjectMember.project_id == Task.project_id)
        .where(*conditions)
        .order_by(Task.created_at.desc(), Task.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
    ).all()
    return ApiResponse(
        message="Tasks fetched",
        data=PaginatedData(
            items=[TaskRead.model_validate(task) for task in tasks],
            pagination=Pagination(
                page=page,
                limit=limit,
                total=total,
                total_pages=math.ceil(total / limit),
            ),
        ),
    )


def _get_project_or_404(db: Session, project_id: int) -> Project:
    project = db.get(Project, project_id)
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )
    return project


def _get_task_or_404(db: Session, task_id: int) -> Task:
    task = db.get(Task, task_id)
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task not found",
        )
    return task
