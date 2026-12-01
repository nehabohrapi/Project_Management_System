import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.security import create_access_token
from app.database.connection import get_db
from app.main import app
from app.models import User


@pytest.fixture
def client():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    test_session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    User.__table__.create(engine)

    def override_get_db():
        db = test_session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    User.__table__.drop(engine)
    engine.dispose()


def test_register_login_and_access_protected_current_user(client):
    assert client.post("/api/auth/logout").status_code == 401

    registration = client.post(
        "/api/auth/register",
        json={
            "name": "  Asha Rao  ",
            "email": " ASHA@example.com ",
            "password": "S3cret-pass",
        },
    )

    assert registration.status_code == 201
    registered_user = registration.json()["data"]
    assert registered_user["name"] == "Asha Rao"
    assert registered_user["email"] == "asha@example.com"
    assert "password_hash" not in registered_user

    login = client.post(
        "/api/auth/login",
        json={"email": "asha@example.com", "password": "S3cret-pass"},
    )

    assert login.status_code == 200
    token_data = login.json()["data"]
    assert token_data["token_type"] == "bearer"
    assert token_data["expires_in"] == 1800
    assert token_data["refresh_expires_in"] == 7 * 24 * 60 * 60
    assert token_data["user"]["id"] == registered_user["id"]

    current_user = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token_data['access_token']}"},
    )
    assert current_user.status_code == 200
    assert current_user.json()["data"]["email"] == "asha@example.com"

    refreshed = client.post(
        "/api/auth/refresh",
        json={"refresh_token": token_data["refresh_token"]},
    )
    assert refreshed.status_code == 200
    refreshed_tokens = refreshed.json()["data"]
    assert refreshed_tokens["refresh_token"] == token_data["refresh_token"]

    current_user_with_refreshed_token = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {refreshed_tokens['access_token']}"},
    )
    assert current_user_with_refreshed_token.status_code == 200

    refresh_token_cannot_authenticate_requests = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token_data['refresh_token']}"},
    )
    assert refresh_token_cannot_authenticate_requests.status_code == 401

    logout = client.post(
        "/api/auth/logout",
        headers={"Authorization": f"Bearer {token_data['access_token']}"},
    )
    assert logout.status_code == 200
    assert logout.json() == {
        "success": True,
        "message": "Logged out",
        "data": None,
    }


def test_register_rejects_duplicate_email_and_login_rejects_bad_password(client):
    payload = {
        "name": "Asha Rao",
        "email": "asha@example.com",
        "password": "S3cret-pass",
    }
    assert client.post("/api/auth/register", json=payload).status_code == 201

    duplicate = client.post("/api/auth/register", json=payload)
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "CONFLICT"

    invalid_login = client.post(
        "/api/auth/login",
        json={"email": "asha@example.com", "password": "wrong-password"},
    )
    assert invalid_login.status_code == 401
    assert invalid_login.json()["error"]["code"] == "UNAUTHENTICATED"


def test_registration_validates_password_length(client):
    response = client.post(
        "/api/auth/register",
        json={
            "name": "Asha Rao",
            "email": "asha@example.com",
            "password": "short",
        },
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_unknown_route_returns_standard_not_found_envelope(client):
    response = client.get("/api/unknown")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


def test_cors_preflight_allows_configured_local_frontend(client):
    response = client.options(
        "/api/auth/login",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_unhandled_error_returns_safe_500_envelope_and_is_logged(client, caplog):
    def failing_db():
        raise RuntimeError("database internals should not be exposed")

    app.dependency_overrides[get_db] = failing_db
    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {create_access_token('1')}"},
    )

    assert response.status_code == 500
    assert response.json() == {
        "success": False,
        "message": "An unexpected error occurred",
        "error": {"code": "INTERNAL_ERROR", "details": []},
    }
    assert "database internals should not be exposed" in caplog.text
