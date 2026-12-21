"""Step 10 regression: a registered account can immediately log in."""

import os
import secrets

from fastapi.testclient import TestClient

os.environ.setdefault("JWT_SECRET_KEY", secrets.token_urlsafe(48))

from main import app
from models import Base
from orm_db import engine


def test_register_then_login_same_service():
    Base.metadata.create_all(engine)
    username = "step10_regression_user"
    password = "Step10Regression6666!"
    email = username + "@example.test"
    with TestClient(app) as client:
        registration = client.post(
            "/api/auth/register",
            json={"username": username, "email": email, "password": password},
        )
        assert registration.status_code in (201, 409)
        login = client.post(
            "/api/auth/login",
            data={"username": username, "password": password},
        )
        assert login.status_code == 200, login.text
        assert login.json()["token_type"] == "bearer"


if __name__ == "__main__":
    test_register_then_login_same_service()
    print("PASS Step 10 register then login")
