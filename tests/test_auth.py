#测试注册，登录，过期或无效Token，资料更改和改密，并验证错误响应不会带回密码
from datetime import timedelta
import secrets

import pytest
from sqlalchemy import text

from security import create_access_token, password_session_version, verify_password


def test_registration_and_login(client, owner, test_engine):
    response = client.get("/api/auth/me", headers=owner["headers"])
    assert response.status_code == 200
    assert response.json()["id"] == owner["id"]
    assert set(response.json()) == {"id", "username", "email", "is_active", "created_at"}
    with test_engine.connect() as connection:
        hashed = connection.scalar(text("SELECT hashed_password FROM users WHERE id=:id"), {"id": owner["id"]})
    assert hashed.startswith("$argon2id$") and verify_password(owner["password"], hashed)
    assert client.post("/api/auth/register", json={"username": owner["username"], "email": "new@example.test", "password": secrets.token_urlsafe(18)}).status_code == 409
    assert client.post("/api/auth/login", data={"username": owner["username"], "password": secrets.token_urlsafe(18)}).status_code == 401


def test_invalid_missing_and_expired_token(client, owner, test_engine):
    with test_engine.connect() as connection:
        hashed = connection.scalar(text("SELECT hashed_password FROM users WHERE id=:id"), {"id": owner["id"]})
    expired = create_access_token({"sub": str(owner["id"]), "pwdv": password_session_version(hashed)}, timedelta(seconds=-1))
    for token in (None, "invalid-token", expired):
        response = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"} if token else {})
        assert response.status_code == 401
        assert response.headers["www-authenticate"] == "Bearer"


def test_profile_and_password_change(client, owner, other):
    response = client.patch("/api/auth/me", headers=owner["headers"], json={"email": "changed@example.test"})
    assert response.status_code == 200 and response.json()["email"] == "changed@example.test"
    assert client.get("/api/auth/me", headers=other["headers"]).json()["email"] != "changed@example.test"
    new_password = secrets.token_urlsafe(18)
    json = {"current_password": owner["password"], "new_password": new_password}
    assert client.patch("/api/auth/me/password", headers=owner["headers"], json=json).status_code == 200
    assert client.get("/api/auth/me", headers=owner["headers"]).status_code == 401
    assert client.post("/api/auth/login", data={"username": owner["username"], "password": owner["password"]}).status_code == 401
    assert client.post("/api/auth/login", data={"username": owner["username"], "password": new_password}).status_code == 200


@pytest.mark.parametrize("path", ["/api/auth/register", "/api/auth/me/password"])
def test_validation_does_not_echo_password(client, owner, path):
    sample = "x!bad"
    if path.endswith("register"):
        response = client.post(path, json={"username": "new_user", "email": "new@example.test", "password": sample})
    else:
        response = client.patch(path, headers=owner["headers"], json={"current_password": owner["password"], "new_password": sample})
    assert response.status_code == 422
    assert sample not in response.text
    assert all(set(item) == {"type", "loc", "msg"} for item in response.json()["detail"])
