from datetime import datetime, timezone
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from app.core.security import create_access_token
from app.database.connection import get_db
from app.main import app
from app.models import Task, TaskPriority, TaskStatus, User


@pytest.fixture
def dashboard_api():
    now = datetime.now(timezone.utc)
    user = User(
        id=17,
        name="Asha Rao",
        email="asha@example.com",
        password_hash="not-used",
        created_at=now,
        updated_at=now,
    )
    task = Task(
        id=23,
        project_id=5,
        title="Review release",
        description="Review the release checklist",
        created_by=user.id,
        assignee_id=user.id,
        priority=TaskPriority.HIGH,
        status=TaskStatus.IN_PROGRESS,
        due_date=None,
        created_at=now,
        updated_at=now,
    )
    db = Mock()
    db.get.return_value = user
    db.execute.return_value.one.return_value = (2, 4, 2, 1, 1)
    db.scalars.return_value.all.return_value = [task]

    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app) as client:
        yield client, db, create_access_token(str(user.id))
    app.dependency_overrides.clear()


def test_dashboard_requires_login(dashboard_api):
    client, _, _ = dashboard_api

    response = client.get("/api/dashboard")

    assert response.status_code == 401


def test_dashboard_returns_member_project_and_task_overview(dashboard_api):
    client, db, token = dashboard_api

    response = client.get(
        "/api/dashboard",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()["data"]
    assert data["user"]["email"] == "asha@example.com"
    assert data["project_count"] == 2
    assert data["task_summary"] == {
        "total": 4,
        "todo": 2,
        "in_progress": 1,
        "completed": 1,
    }
    assert [task["id"] for task in data["recent_tasks"]] == [23]
    assert [task["id"] for task in data["assigned_tasks"]] == [23]
    assert db.execute.called
    assert db.scalars.call_count == 2
