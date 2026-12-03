import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import create_access_token
from app.database.base import Base
from app.database.connection import get_db
from app.main import app
from app.models import Project, ProjectMember, Task, User


@pytest.fixture
def project_api():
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
            "engine": engine,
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


def _create_project(client: TestClient, token: str) -> dict:
    response = client.post(
        "/api/projects",
        headers=_headers(token),
        json={"name": "Website Redesign", "description": "Refresh the site"},
    )
    assert response.status_code == 201
    return response.json()["data"]


def test_create_project_adds_owner_and_lists_only_member_projects(project_api):
    client = project_api["client"]
    project = _create_project(client, project_api["owner_token"])

    outsider_list = client.get(
        "/api/projects",
        headers=_headers(project_api["outsider_token"]),
    )
    assert outsider_list.status_code == 200
    assert outsider_list.json()["data"]["items"] == []

    with project_api["session"]() as db:
        owner_membership = db.scalar(
            select(ProjectMember).where(
                ProjectMember.project_id == project["id"],
                ProjectMember.user_id == project_api["owner_id"],
            )
        )
    assert owner_membership is not None

    added_member = client.post(
        f"/api/projects/{project['id']}/members",
        headers=_headers(project_api["owner_token"]),
        json={"user_id": project_api["member_id"]},
    )
    assert added_member.status_code == 201

    member_projects = client.get(
        "/api/projects?search=Redesign&page=1&limit=5",
        headers=_headers(project_api["member_token"]),
    )
    data = member_projects.json()["data"]
    assert [item["id"] for item in data["items"]] == [project["id"]]
    assert data["items"][0]["member_count"] == 2
    assert data["items"][0]["task_count"] == 0
    assert data["pagination"] == {
        "page": 1,
        "limit": 5,
        "total": 1,
        "total_pages": 1,
    }

    detail = client.get(
        f"/api/projects/{project['id']}",
        headers=_headers(project_api["member_token"]),
    )
    assert detail.status_code == 200
    assert detail.json()["data"]["name"] == project["name"]
    assert detail.json()["data"]["members"] is None
    assert detail.json()["data"]["task_counts"] is None

    assignees = client.get(
        f"/api/projects/{project['id']}/assignees",
        headers=_headers(project_api["member_token"]),
    )
    assert assignees.status_code == 200
    assignee_data = assignees.json()["data"]
    assert {item["user_id"] for item in assignee_data} == {
        project_api["owner_id"],
        project_api["member_id"],
    }
    assert all("email" not in item for item in assignee_data)

    denied_assignees = client.get(
        f"/api/projects/{project['id']}/assignees",
        headers=_headers(project_api["outsider_token"]),
    )
    assert denied_assignees.status_code == 403

    member_tasks = client.get(
        f"/api/projects/{project['id']}/tasks",
        headers=_headers(project_api["member_token"]),
    )
    assert member_tasks.status_code == 200

    owner_detail = client.get(
        f"/api/projects/{project['id']}",
        headers=_headers(project_api["owner_token"]),
    )
    assert owner_detail.status_code == 200
    assert all(
        "email" not in member
        for member in owner_detail.json()["data"]["members"]
    )
    assert owner_detail.json()["data"]["task_counts"] == {
        "total": 0,
        "todo": 0,
        "in_progress": 0,
        "completed": 0,
    }
    assert len(owner_detail.json()["data"]["members"]) == 2


def test_project_read_update_delete_obey_project_policies(project_api):
    client = project_api["client"]
    project = _create_project(client, project_api["owner_token"])
    project_id = project["id"]

    assert client.get(
        f"/api/projects/{project_id}",
        headers=_headers(project_api["outsider_token"]),
    ).status_code == 403

    assert client.put(
        f"/api/projects/{project_id}",
        headers=_headers(project_api["outsider_token"]),
        json={"name": "Not allowed"},
    ).status_code == 403

    updated = client.put(
        f"/api/projects/{project_id}",
        headers=_headers(project_api["owner_token"]),
        json={"name": "Updated project", "description": "Updated description"},
    )
    assert updated.status_code == 200
    assert updated.json()["data"]["name"] == "Updated project"

    assert client.delete(
        f"/api/projects/{project_id}",
        headers=_headers(project_api["outsider_token"]),
    ).status_code == 403
    deleted = client.delete(
        f"/api/projects/{project_id}",
        headers=_headers(project_api["owner_token"]),
    )
    assert deleted.status_code == 204
    with project_api["session"]() as db:
        assert db.get(Project, project_id) is None


def test_member_management_blocks_owner_removal_and_unassigns_tasks(project_api):
    client = project_api["client"]
    project = _create_project(client, project_api["owner_token"])
    project_id = project["id"]

    owner_removal = client.delete(
        f"/api/projects/{project_id}/members/{project_api['owner_id']}",
        headers=_headers(project_api["owner_token"]),
    )
    assert owner_removal.status_code == 403

    added = client.post(
        f"/api/projects/{project_id}/members",
        headers=_headers(project_api["owner_token"]),
        json={"name": " member "},
    )
    assert added.status_code == 201
    assert added.json()["data"]["user_id"] == project_api["member_id"]

    duplicate = client.post(
        f"/api/projects/{project_id}/members",
        headers=_headers(project_api["owner_token"]),
        json={"user_id": project_api["member_id"]},
    )
    assert duplicate.status_code == 409

    members = client.get(
        f"/api/projects/{project_id}/members",
        headers=_headers(project_api["member_token"]),
    )
    assert members.status_code == 403
    members = client.get(
        f"/api/projects/{project_id}/members",
        headers=_headers(project_api["owner_token"]),
    )
    assert members.status_code == 200
    assert len(members.json()["data"]) == 2

    with project_api["session"]() as db:
        task = Task(
            project_id=project_id,
            title="Prepare release",
            description="Write release notes",
            created_by=project_api["owner_id"],
            assignee_id=project_api["member_id"],
        )
        db.add(task)
        db.commit()
        task_id = task.id

    removed = client.delete(
        f"/api/projects/{project_id}/members/{project_api['member_id']}",
        headers=_headers(project_api["owner_token"]),
    )
    assert removed.status_code == 204

    with project_api["session"]() as db:
        assert db.get(Task, task_id).assignee_id is None
        assert db.scalar(
            select(ProjectMember.id).where(
                ProjectMember.project_id == project_id,
                ProjectMember.user_id == project_api["member_id"],
            )
        ) is None

    assert client.delete(
        f"/api/projects/{project_id}/members/{project_api['member_id']}",
        headers=_headers(project_api["owner_token"]),
    ).status_code == 404


def test_member_management_is_owner_only_and_project_ids_are_validated(project_api):
    client = project_api["client"]
    project = _create_project(client, project_api["owner_token"])

    denied = client.post(
        f"/api/projects/{project['id']}/members",
        headers=_headers(project_api["member_token"]),
        json={"user_id": project_api["outsider_id"]},
    )
    assert denied.status_code == 403

    missing_user = client.post(
        f"/api/projects/{project['id']}/members",
        headers=_headers(project_api["owner_token"]),
        json={"user_id": 9999},
    )
    assert missing_user.status_code == 404

    invalid_member_request = client.post(
        f"/api/projects/{project['id']}/members",
        headers=_headers(project_api["owner_token"]),
        json={"user_id": project_api["member_id"], "name": "Member"},
    )
    assert invalid_member_request.status_code == 422
