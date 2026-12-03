import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.authorization import Policy, authorize
from app.database.base import Base
from app.models import Project, ProjectMember, Task, TaskStatus, User


@pytest.fixture
def authorization_context():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def register_postgres_btrim(dbapi_connection, connection_record):
        dbapi_connection.create_function(
            "btrim",
            1,
            lambda value: value.strip() if value is not None else None,
        )

    Base.metadata.create_all(engine)
    with Session(engine) as db:
        owner = User(name="Owner", email="owner@example.com", password_hash="hash")
        assignee = User(
            name="Assignee",
            email="outsider@example.com",
            password_hash="hash",
        )
        member = User(name="Member", email="member@example.com", password_hash="hash")
        outsider = User(
            name="Outsider",
            email="assignee@example.com",
            password_hash="hash",
        )
        db.add_all([owner, assignee, member, outsider])
        db.flush()

        project = Project(name="Project", owner_id=owner.id)
        db.add(project)
        db.flush()
        db.add_all(
            [
                ProjectMember(project_id=project.id, user_id=owner.id),
                ProjectMember(project_id=project.id, user_id=assignee.id),
                ProjectMember(project_id=project.id, user_id=member.id),
            ]
        )
        task = Task(
            project_id=project.id,
            title="Prepare release",
            description="Write release notes",
            created_by=owner.id,
            assignee_id=assignee.id,
            status=TaskStatus.TODO,
        )
        db.add(task)
        db.commit()
        yield db, owner, assignee, member, outsider, project, task

    Base.metadata.drop_all(engine)
    engine.dispose()


def test_project_policies_enforce_membership_and_owner(
    authorization_context,
):
    db, owner, _, member, outsider, project, _ = authorization_context

    authorize(Policy.PROJECT_VIEW, member, project, db)
    authorize(Policy.PROJECT_UPDATE, owner, project, db)

    with pytest.raises(HTTPException) as nonmember_view:
        authorize(Policy.PROJECT_VIEW, outsider, project, db)
    assert nonmember_view.value.status_code == 403

    with pytest.raises(HTTPException) as nonowner_update:
        authorize(Policy.PROJECT_UPDATE, member, project, db)
    assert nonowner_update.value.status_code == 403

    with pytest.raises(HTTPException) as owner_removal:
        authorize(
            Policy.PROJECT_MANAGE_MEMBERS,
            owner,
            project,
            db,
            target_user_id=owner.id,
            removing_member=True,
        )
    assert owner_removal.value.status_code == 403


def test_task_policies_enforce_project_membership_and_editor_rules(
    authorization_context,
):
    db, owner, assignee, member, outsider, project, task = authorization_context

    authorize(Policy.TASK_VIEW, member, task, db)
    authorize(Policy.TASK_UPDATE, owner, task, db)
    authorize(Policy.TASK_UPDATE, assignee, task, db)
    authorize(Policy.TASK_CREATE, member, project, db, assignee_id=assignee.id)

    with pytest.raises(HTTPException) as unrelated_member_update:
        authorize(Policy.TASK_UPDATE, member, task, db)
    assert unrelated_member_update.value.status_code == 403

    with pytest.raises(HTTPException) as unrelated_member_assignment:
        authorize(
            Policy.TASK_UPDATE,
            member,
            task,
            db,
            changes={"assignee_id": assignee.id},
        )
    assert unrelated_member_assignment.value.status_code == 403

    with pytest.raises(HTTPException) as nonmember_task_view:
        authorize(Policy.TASK_VIEW, outsider, task, db)
    assert nonmember_task_view.value.status_code == 403

    with pytest.raises(HTTPException) as invalid_assignee:
        authorize(Policy.TASK_CREATE, member, project, db, assignee_id=outsider.id)
    assert invalid_assignee.value.status_code == 422
    assert invalid_assignee.value.detail["details"][0]["field"] == "assignee_id"

    with pytest.raises(HTTPException) as invalid_update_assignee:
        authorize(
            Policy.TASK_UPDATE,
            owner,
            task,
            db,
            changes={"assignee_id": outsider.id},
        )
    assert invalid_update_assignee.value.status_code == 422


def test_project_owner_can_assign_tasks_without_task_editor_rights(
    authorization_context,
):
    db, owner, assignee, member, outsider, _, task = authorization_context
    task.created_by = member.id
    db.flush()

    authorize(
        Policy.TASK_UPDATE,
        owner,
        task,
        db,
        changes={"assignee_id": member.id},
    )

    with pytest.raises(HTTPException) as owner_edit:
        authorize(
            Policy.TASK_UPDATE,
            owner,
            task,
            db,
            changes={"title": "Owner cannot edit another member's task"},
        )
    assert owner_edit.value.status_code == 403

    with pytest.raises(HTTPException) as outsider_assignment:
        authorize(
            Policy.TASK_UPDATE,
            owner,
            task,
            db,
            changes={"assignee_id": outsider.id},
        )
    assert outsider_assignment.value.status_code == 422


def test_task_completion_requires_assignee_and_nonblank_description(
    authorization_context,
):
    db, owner, _, _, _, _, task = authorization_context

    with pytest.raises(HTTPException) as incomplete_task:
        authorize(
            Policy.TASK_COMPLETE,
            owner,
            task,
            db,
            changes={"description": "  "},
        )
    assert incomplete_task.value.status_code == 422
    assert incomplete_task.value.detail["message"] == "Task cannot be completed"
    assert incomplete_task.value.detail["details"] == [
        {"field": "description", "issue": "A description is required"}
    ]

    authorize(
        Policy.TASK_COMPLETE,
        owner,
        task,
        db,
        changes={"description": "Complete release notes"},
    )


def test_task_delete_requires_project_owner_and_todo_status(
    authorization_context,
):
    db, owner, _, member, _, _, task = authorization_context

    authorize(Policy.TASK_DELETE, owner, task, db)

    with pytest.raises(HTTPException) as member_delete:
        authorize(Policy.TASK_DELETE, member, task, db)
    assert member_delete.value.status_code == 403

    task.status = TaskStatus.COMPLETED
    with pytest.raises(HTTPException) as completed_delete:
        authorize(Policy.TASK_DELETE, owner, task, db)
    assert completed_delete.value.status_code == 403
