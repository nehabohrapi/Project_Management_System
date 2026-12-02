from collections.abc import Mapping
from enum import Enum

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Project, ProjectMember, Task, TaskStatus, User


class Policy(str, Enum):
    PROJECT_VIEW = "project:view"
    PROJECT_UPDATE = "project:update"
    PROJECT_DELETE = "project:delete"
    PROJECT_MANAGE_MEMBERS = "project:manage_members"
    TASK_CREATE = "task:create"
    TASK_VIEW = "task:view"
    TASK_UPDATE = "task:update"
    TASK_COMPLETE = "task:complete"
    TASK_DELETE = "task:delete"


def authorize(
    policy: Policy,
    user: User,
    resource: Project | Task,
    db: Session,
    *,
    assignee_id: int | None = None,
    changes: Mapping[str, object] | None = None,
    target_user_id: int | None = None,
    removing_member: bool = False,
) -> None:
    if policy == Policy.PROJECT_VIEW:
        project = _project_resource(resource)
        _require_member(db, user.id, project.id)
        return

    if policy in {
        Policy.PROJECT_UPDATE,
        Policy.PROJECT_DELETE,
        Policy.PROJECT_MANAGE_MEMBERS,
    }:
        project = _project_resource(resource)
        _require_owner(user, project)
        if (
            policy == Policy.PROJECT_MANAGE_MEMBERS
            and removing_member
            and target_user_id == project.owner_id
        ):
            _deny("The project owner cannot be removed")
        return

    if policy == Policy.TASK_CREATE:
        project = _project_resource(resource)
        _require_member(db, user.id, project.id)
        _require_assignee_is_member(db, project.id, assignee_id)
        return

    task = _task_resource(resource)
    project = _get_task_project(db, task)
    _require_member(db, user.id, project.id)

    if policy == Policy.TASK_VIEW:
        return

    if policy in {Policy.TASK_UPDATE, Policy.TASK_COMPLETE}:
        owner_assignment = (
            policy == Policy.TASK_UPDATE
            and user.id == project.owner_id
            and changes is not None
            and set(changes) == {"assignee_id"}
        )
        if not owner_assignment:
            _require_task_editor(user, task)
        proposed_assignee_id = (
            changes["assignee_id"]
            if changes is not None and "assignee_id" in changes
            else assignee_id if assignee_id is not None else task.assignee_id
        )
        if proposed_assignee_id is not None and not isinstance(proposed_assignee_id, int):
            raise HTTPException(
                status_code=422,
                detail={
                    "message": "Invalid task assignee",
                    "details": [
                        {
                            "field": "assignee_id",
                            "issue": "The assignee must be a project member",
                        }
                    ],
                },
            )
        _require_assignee_is_member(
            db,
            project.id,
            proposed_assignee_id,
        )
        if policy == Policy.TASK_COMPLETE:
            _require_completable(task, changes)
        return

    if policy == Policy.TASK_DELETE:
        if user.id != project.owner_id or task.status != TaskStatus.TODO:
            _deny("Only the project owner may delete a Todo task")
        return

    raise ValueError(f"Unsupported authorization policy: {policy}")


def _project_resource(resource: Project | Task) -> Project:
    if not isinstance(resource, Project):
        raise TypeError("This policy requires a Project resource")
    return resource


def _task_resource(resource: Project | Task) -> Task:
    if not isinstance(resource, Task):
        raise TypeError("This policy requires a Task resource")
    return resource


def _get_task_project(db: Session, task: Task) -> Project:
    project = db.get(Project, task.project_id)
    if project is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )
    return project


def _is_member(db: Session, user_id: int, project_id: int) -> bool:
    membership_id = db.scalar(
        select(ProjectMember.id).where(
            ProjectMember.user_id == user_id,
            ProjectMember.project_id == project_id,
        )
    )
    return membership_id is not None


def _require_member(db: Session, user_id: int, project_id: int) -> None:
    if not _is_member(db, user_id, project_id):
        _deny("You are not a member of this project")


def _require_owner(user: User, project: Project) -> None:
    if user.id != project.owner_id:
        _deny("Only the project owner may perform this action")


def _require_task_editor(user: User, task: Task) -> None:
    if user.id not in {task.created_by, task.assignee_id}:
        _deny("Only the task creator or assignee may update this task")


def _require_assignee_is_member(
    db: Session,
    project_id: int,
    assignee_id: int | None,
) -> None:
    if assignee_id is not None and not _is_member(db, assignee_id, project_id):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": "Invalid task assignee",
                "details": [
                    {
                        "field": "assignee_id",
                        "issue": "The assignee must be a member of this project",
                    }
                ],
            },
        )


def _require_completable(
    task: Task,
    changes: Mapping[str, object] | None,
) -> None:
    proposed = changes or {}
    assignee_id = proposed.get("assignee_id", task.assignee_id)
    title = proposed.get("title", task.title)
    description = proposed.get("description", task.description)
    details = []

    if assignee_id is None:
        details.append(
            {"field": "assignee_id", "issue": "An assignee is required"}
        )
    if not isinstance(title, str) or not title.strip():
        details.append({"field": "title", "issue": "A title is required"})
    if not isinstance(description, str) or not description.strip():
        details.append(
            {"field": "description", "issue": "A description is required"}
        )

    if details:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": "Task cannot be completed",
                "details": details,
            },
        )


def _deny(message: str) -> None:
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=message,
    )
