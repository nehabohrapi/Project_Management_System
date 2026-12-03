import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import create_access_token
from app.database.base import Base
from app.database.connection import get_db
from app.main import app
from app.models import Task, TaskPriority, TaskStatus, User


@pytest.fixture
def task_api():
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
    test_session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with test_session() as db:
        owner = User(name="Owner", email="owner@example.com", password_hash="hash")
        member = User(name="Member", email="member@example.com", password_hash="hash")
        outsider = User(
            name="Outsider",
            email="outsider@example.com",
            password_hash="hash",
        )
        db.add_all([owner, member, outsider])
        db.commit()
        owner_id, member_id, outsider_id = owner.id, member.id, outsider.id

    def override_get_db():
        db = test_session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        yield {
            "client": client,
            "session": test_session,
            "owner_id": owner_id,
            "member_id": member_id,
            "outsider_id": outsider_id,
            "owner_token": create_access_token(str(owner_id)),
            "member_token": create_access_token(str(member_id)),
            "outsider_token": create_access_token(str(outsider_id)),
        }
    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)
    engine.dispose()


def _headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _create_project(client: TestClient, token: str, name: str = "Project") -> dict:
    response = client.post(
        "/api/projects",
        headers=_headers(token),
        json={"name": name},
    )
    assert response.status_code == 201
    return response.json()["data"]


def _add_member(client: TestClient, token: str, project_id: int, user_id: int) -> None:
    response = client.post(
        f"/api/projects/{project_id}/members",
        headers=_headers(token),
        json={"user_id": user_id},
    )
    assert response.status_code == 201


def _create_task(
    client: TestClient,
    token: str,
    project_id: int,
    **task_fields: object,
) -> dict:
    response = client.post(
        f"/api/projects/{project_id}/tasks",
        headers=_headers(token),
        json={"title": "Task", **task_fields},
    )
    assert response.status_code == 201
    return response.json()["data"]


def test_create_task_sets_creator_and_todo_and_requires_member_assignee(task_api):
    client = task_api["client"]
    project = _create_project(client, task_api["owner_token"])
    _add_member(
        client,
        task_api["owner_token"],
        project["id"],
        task_api["member_id"],
    )

    created = _create_task(
        client,
        task_api["member_token"],
        project["id"],
        assignee_id=task_api["member_id"],
    )
    assert created["created_by"] == task_api["member_id"]
    assert created["status"] == TaskStatus.TODO.value

    invalid_assignee = client.post(
        f"/api/projects/{project['id']}/tasks",
        headers=_headers(task_api["owner_token"]),
        json={"title": "Invalid assignee", "assignee_id": task_api["outsider_id"]},
    )
    assert invalid_assignee.status_code == 422

    forged_fields = client.post(
        f"/api/projects/{project['id']}/tasks",
        headers=_headers(task_api["owner_token"]),
        json={
            "title": "Forged task",
            "status": TaskStatus.COMPLETED.value,
            "created_by": task_api["outsider_id"],
        },
    )
    assert forged_fields.status_code == 422


def test_task_read_update_delete_obey_membership_and_editor_policies(task_api):
    client = task_api["client"]
    project = _create_project(client, task_api["owner_token"])
    _add_member(
        client,
        task_api["owner_token"],
        project["id"],
        task_api["member_id"],
    )
    task = _create_task(
        client,
        task_api["member_token"],
        project["id"],
        description="Initial description",
    )
    task_id = task["id"]

    assert client.get(
        f"/api/tasks/{task_id}",
        headers=_headers(task_api["outsider_token"]),
    ).status_code == 403
    assert client.patch(
        f"/api/tasks/{task_id}",
        headers=_headers(task_api["owner_token"]),
        json={"title": "Not the creator or assignee"},
    ).status_code == 403

    updated = client.patch(
        f"/api/tasks/{task_id}",
        headers=_headers(task_api["member_token"]),
        json={"title": "Updated task"},
    )
    assert updated.status_code == 200
    assert updated.json()["data"]["title"] == "Updated task"

    assert client.delete(
        f"/api/tasks/{task_id}",
        headers=_headers(task_api["member_token"]),
    ).status_code == 403
    assert client.delete(
        f"/api/tasks/{task_id}",
        headers=_headers(task_api["owner_token"]),
    ).status_code == 204
    assert client.get(
        f"/api/tasks/{task_id}",
        headers=_headers(task_api["owner_token"]),
    ).status_code == 404


def test_project_owner_can_reassign_member_created_task(task_api):
    client = task_api["client"]
    project = _create_project(client, task_api["owner_token"])
    _add_member(
        client,
        task_api["owner_token"],
        project["id"],
        task_api["member_id"],
    )
    task = _create_task(
        client,
        task_api["member_token"],
        project["id"],
    )

    reassigned = client.patch(
        f"/api/tasks/{task['id']}",
        headers=_headers(task_api["owner_token"]),
        json={"assignee_id": task_api["member_id"]},
    )
    assert reassigned.status_code == 200
    assert reassigned.json()["data"]["assignee_id"] == task_api["member_id"]

    unrelated_edit = client.patch(
        f"/api/tasks/{task['id']}",
        headers=_headers(task_api["owner_token"]),
        json={"title": "Owner cannot edit member-created task"},
    )
    assert unrelated_edit.status_code == 403


def test_project_member_can_create_task_assigned_to_another_member(task_api):
    client = task_api["client"]
    project = _create_project(client, task_api["owner_token"])
    _add_member(
        client,
        task_api["owner_token"],
        project["id"],
        task_api["member_id"],
    )

    task = _create_task(
        client,
        task_api["member_token"],
        project["id"],
        title="Review project plan",
        assignee_id=task_api["owner_id"],
    )
    assert task["created_by"] == task_api["member_id"]
    assert task["assignee_id"] == task_api["owner_id"]

    assigned_user_tasks = client.get(
        f"/api/tasks?project_id={project['id']}",
        headers=_headers(task_api["owner_token"]),
    )
    assert assigned_user_tasks.status_code == 200
    assert task["id"] in {
        item["id"] for item in assigned_user_tasks.json()["data"]["items"]
    }

    member_created_task = _create_task(
        client,
        task_api["member_token"],
        project["id"],
        title="Assign existing task to owner",
    )
    reassigned = client.patch(
        f"/api/tasks/{member_created_task['id']}",
        headers=_headers(task_api["member_token"]),
        json={"assignee_id": task_api["owner_id"]},
    )
    assert reassigned.status_code == 200
    assert reassigned.json()["data"]["assignee_id"] == task_api["owner_id"]

    assigned_dashboard = client.get(
        "/api/dashboard",
        headers=_headers(task_api["owner_token"]),
    )
    assert assigned_dashboard.status_code == 200
    assert task["id"] in {
        item["id"]
        for item in assigned_dashboard.json()["data"]["assigned_tasks"]
    }

    invalid_assignee = client.post(
        f"/api/projects/{project['id']}/tasks",
        headers=_headers(task_api["member_token"]),
        json={"title": "Invalid assignment", "assignee_id": task_api["outsider_id"]},
    )
    assert invalid_assignee.status_code == 422


def test_task_completion_requires_assignee_title_and_description(task_api):
    client = task_api["client"]
    project = _create_project(client, task_api["owner_token"])
    _add_member(
        client,
        task_api["owner_token"],
        project["id"],
        task_api["member_id"],
    )
    task = _create_task(
        client,
        task_api["owner_token"],
        project["id"],
        description="",
    )

    missing_requirements = client.patch(
        f"/api/tasks/{task['id']}",
        headers=_headers(task_api["owner_token"]),
        json={"status": TaskStatus.COMPLETED.value},
    )
    assert missing_requirements.status_code == 422
    issues = missing_requirements.json()["error"]["details"]
    assert {issue["field"] for issue in issues} == {"assignee_id", "description"}

    completed = client.patch(
        f"/api/tasks/{task['id']}",
        headers=_headers(task_api["owner_token"]),
        json={
            "status": TaskStatus.COMPLETED.value,
            "assignee_id": task_api["member_id"],
            "description": "Completed with all required information",
        },
    )
    assert completed.status_code == 200
    assert completed.json()["data"]["status"] == TaskStatus.COMPLETED.value


def test_task_listing_filters_search_status_priority_and_project_with_pagination(
    task_api,
):
    client = task_api["client"]
    owner_token = task_api["owner_token"]
    project = _create_project(client, owner_token, "Visible project")
    other_project = _create_project(client, owner_token, "Second project")
    _add_member(client, owner_token, project["id"], task_api["member_id"])

    first = _create_task(
        client,
        owner_token,
        project["id"],
        title="Release checklist",
        description="Prepare for launch",
        priority=TaskPriority.HIGH.value,
    )
    _create_task(
        client,
        owner_token,
        project["id"],
        title="Release notes",
        description="",
        priority=TaskPriority.LOW.value,
    )
    _create_task(
        client,
        owner_token,
        other_project["id"],
        title="Release outside membership",
    )

    with task_api["session"]() as db:
        stored_task = db.get(Task, first["id"])
        stored_task.status = TaskStatus.IN_PROGRESS
        db.commit()

    response = client.get(
        "/api/tasks?search=launch&status=In%20Progress&priority=High"
        f"&project_id={project['id']}&page=1&limit=1",
        headers=_headers(task_api["member_token"]),
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert [item["id"] for item in data["items"]] == [first["id"]]
    assert data["pagination"] == {
        "page": 1,
        "limit": 1,
        "total": 1,
        "total_pages": 1,
    }

    all_member_tasks = client.get(
        "/api/tasks?page=1&limit=1",
        headers=_headers(task_api["member_token"]),
    )
    page_data = all_member_tasks.json()["data"]
    assert len(page_data["items"]) == 1
    assert page_data["pagination"]["total"] == 2
    assert page_data["pagination"]["total_pages"] == 2
    assert all(item["project_id"] == project["id"] for item in page_data["items"])

    project_search = client.get(
        f"/api/projects/{project['id']}/tasks?search=Release",
        headers=_headers(task_api["member_token"]),
    )
    assert project_search.status_code == 200
    assert len(project_search.json()["data"]["items"]) == 2
