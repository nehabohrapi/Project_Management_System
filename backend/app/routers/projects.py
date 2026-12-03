import math
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.authorization import Policy, authorize
from app.authorization.dependencies import get_current_user
from app.database.connection import get_db
from app.models import Project, ProjectMember, Task, TaskStatus, User
from app.schemas.common import ApiResponse, PaginatedData, Pagination
from app.schemas.project import (
    ProjectAssigneeOption,
    ProjectCreate,
    ProjectDetail,
    ProjectListItem,
    ProjectMemberAdd,
    ProjectMemberRead,
    ProjectRead,
    ProjectTaskCounts,
    ProjectUpdate,
)


router = APIRouter(prefix="/api/projects", tags=["projects"])


@router.post(
    "",
    response_model=ApiResponse[ProjectRead],
    status_code=status.HTTP_201_CREATED,
)
def create_project(
    project_data: ProjectCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ApiResponse[ProjectRead]:
    project = Project(
        name=project_data.name,
        description=project_data.description,
        owner_id=current_user.id,
    )
    db.add(project)
    db.flush()
    db.add(ProjectMember(project_id=project.id, user_id=current_user.id))
    db.commit()
    db.refresh(project)

    return ApiResponse(
        message="Project created",
        data=ProjectRead.model_validate(project),
    )


@router.get("", response_model=ApiResponse[PaginatedData[ProjectListItem]])
def list_projects(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 10,
    search: Annotated[str | None, Query(max_length=150)] = None,
) -> ApiResponse[PaginatedData[ProjectListItem]]:
    conditions = [ProjectMember.user_id == current_user.id]
    if search is not None:
        conditions.append(Project.name.ilike(f"%{search.strip()}%"))

    total = db.scalar(
        select(func.count(Project.id))
        .join(ProjectMember, ProjectMember.project_id == Project.id)
        .where(*conditions)
    ) or 0

    member_counts = (
        select(
            ProjectMember.project_id.label("project_id"),
            func.count(ProjectMember.id).label("member_count"),
        )
        .group_by(ProjectMember.project_id)
        .subquery()
    )
    task_counts = (
        select(
            Task.project_id.label("project_id"),
            func.count(Task.id).label("task_count"),
        )
        .group_by(Task.project_id)
        .subquery()
    )
    rows = db.execute(
        select(
            Project,
            func.coalesce(member_counts.c.member_count, 0),
            func.coalesce(task_counts.c.task_count, 0),
        )
        .join(ProjectMember, ProjectMember.project_id == Project.id)
        .outerjoin(member_counts, member_counts.c.project_id == Project.id)
        .outerjoin(task_counts, task_counts.c.project_id == Project.id)
        .where(*conditions)
        .order_by(Project.created_at.desc(), Project.id.desc())
        .offset((page - 1) * limit)
        .limit(limit)
    ).all()

    items = [
        ProjectListItem(
            **ProjectRead.model_validate(project).model_dump(),
            member_count=member_count,
            task_count=task_count,
        )
        for project, member_count, task_count in rows
    ]
    return ApiResponse(
        message="Projects fetched",
        data=PaginatedData(
            items=items,
            pagination=Pagination(
                page=page,
                limit=limit,
                total=total,
                total_pages=math.ceil(total / limit),
            ),
        ),
    )


@router.get("/{project_id}", response_model=ApiResponse[ProjectDetail])
def get_project(
    project_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ApiResponse[ProjectDetail]:
    project = _get_project_or_404(db, project_id)
    authorize(Policy.PROJECT_VIEW, current_user, project, db)

    if current_user.id != project.owner_id:
        return ApiResponse(
            message="Project fetched",
            data=ProjectDetail(
                **ProjectRead.model_validate(project).model_dump(),
            ),
        )

    members = db.execute(
        select(ProjectMember, User)
        .join(User, User.id == ProjectMember.user_id)
        .where(ProjectMember.project_id == project.id)
        .order_by(ProjectMember.joined_at, User.id)
    ).all()
    member_data = [
        ProjectMemberRead(
            user_id=user.id,
            name=user.name,
            joined_at=membership.joined_at,
        )
        for membership, user in members
    ]

    counts = db.execute(
        select(
            func.count(Task.id),
            func.count(Task.id).filter(Task.status == TaskStatus.TODO),
            func.count(Task.id).filter(Task.status == TaskStatus.IN_PROGRESS),
            func.count(Task.id).filter(Task.status == TaskStatus.COMPLETED),
        ).where(Task.project_id == project.id)
    ).one()
    data = ProjectDetail(
        **ProjectRead.model_validate(project).model_dump(),
        members=member_data,
        task_counts=ProjectTaskCounts(
            total=counts[0],
            todo=counts[1],
            in_progress=counts[2],
            completed=counts[3],
        ),
    )
    return ApiResponse(message="Project fetched", data=data)


@router.put("/{project_id}", response_model=ApiResponse[ProjectRead])
def update_project(
    project_id: int,
    project_data: ProjectUpdate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ApiResponse[ProjectRead]:
    project = _get_project_or_404(db, project_id)
    authorize(Policy.PROJECT_UPDATE, current_user, project, db)
    project.name = project_data.name
    project.description = project_data.description
    db.commit()
    db.refresh(project)
    return ApiResponse(
        message="Project updated",
        data=ProjectRead.model_validate(project),
    )


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    project = _get_project_or_404(db, project_id)
    authorize(Policy.PROJECT_DELETE, current_user, project, db)
    db.delete(project)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{project_id}/members",
    response_model=ApiResponse[ProjectMemberRead],
    status_code=status.HTTP_201_CREATED,
)
def add_project_member(
    project_id: int,
    member_data: ProjectMemberAdd,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ApiResponse[ProjectMemberRead]:
    project = _get_project_or_404(db, project_id)
    authorize(Policy.PROJECT_MANAGE_MEMBERS, current_user, project, db)

    if member_data.user_id is not None:
        user = db.get(User, member_data.user_id)
    else:
        users = db.scalars(
            select(User).where(func.lower(User.name) == member_data.name.lower())
        ).all()
        if len(users) > 1:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Multiple users have that name; use user_id",
            )
        user = users[0] if users else None
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    membership = ProjectMember(project_id=project.id, user_id=user.id)
    db.add(membership)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        already_member = db.scalar(
            select(ProjectMember.id).where(
                ProjectMember.project_id == project.id,
                ProjectMember.user_id == user.id,
            )
        )
        if already_member is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="User is already a project member",
            ) from error
        raise

    db.refresh(membership)
    return ApiResponse(
        message="Member added",
        data=ProjectMemberRead(
            user_id=user.id,
            name=user.name,
            joined_at=membership.joined_at,
        ),
    )


@router.get(
    "/{project_id}/members",
    response_model=ApiResponse[list[ProjectMemberRead]],
)
def list_project_members(
    project_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ApiResponse[list[ProjectMemberRead]]:
    project = _get_project_or_404(db, project_id)
    authorize(Policy.PROJECT_MANAGE_MEMBERS, current_user, project, db)

    rows = db.execute(
        select(ProjectMember, User)
        .join(User, User.id == ProjectMember.user_id)
        .where(ProjectMember.project_id == project.id)
        .order_by(ProjectMember.joined_at, User.id)
    ).all()
    members = [
        ProjectMemberRead(
            user_id=user.id,
            name=user.name,
            joined_at=membership.joined_at,
        )
        for membership, user in rows
    ]
    return ApiResponse(message="Members fetched", data=members)


@router.get(
    "/{project_id}/assignees",
    response_model=ApiResponse[list[ProjectAssigneeOption]],
)
def list_project_assignee_options(
    project_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> ApiResponse[list[ProjectAssigneeOption]]:
    project = _get_project_or_404(db, project_id)
    authorize(Policy.PROJECT_VIEW, current_user, project, db)

    users = db.execute(
        select(User.id, User.name)
        .join(ProjectMember, ProjectMember.user_id == User.id)
        .where(ProjectMember.project_id == project.id)
        .order_by(User.name, User.id)
    ).all()
    options = [
        ProjectAssigneeOption(user_id=user_id, name=name)
        for user_id, name in users
    ]
    return ApiResponse(message="Task assignees fetched", data=options)


@router.delete(
    "/{project_id}/members/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_project_member(
    project_id: int,
    user_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Response:
    project = _get_project_or_404(db, project_id)
    authorize(
        Policy.PROJECT_MANAGE_MEMBERS,
        current_user,
        project,
        db,
        target_user_id=user_id,
        removing_member=True,
    )

    membership = db.scalar(
        select(ProjectMember).where(
            ProjectMember.project_id == project.id,
            ProjectMember.user_id == user_id,
        )
    )
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project member not found",
        )

    db.execute(
        update(Task)
        .where(Task.project_id == project.id, Task.assignee_id == user_id)
        .values(assignee_id=None)
    )
    db.delete(membership)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _get_project_or_404(db: Session, project_id: int) -> Project:
    project = db.get(Project, project_id)
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )
    return project
