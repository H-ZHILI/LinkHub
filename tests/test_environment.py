#验证测试库自动建表，启用外键，以及不同用力的数据互不影响
from sqlalchemy import inspect, text
import pytest

from security import get_secret_key


def test_database_initialized_and_foreign_keys_enabled(client, test_engine):
    assert client.get("/health").json() == {"status": "ok"}
    assert {"users", "bookmarks", "folders", "categories", "tags", "bookmark_tags"} <= set(inspect(test_engine).get_table_names())
    with test_engine.connect() as connection:
        assert connection.scalar(text("PRAGMA foreign_keys")) == 1


def test_first_case_writes_its_own_database(owner, test_engine):
    with test_engine.connect() as connection:
        assert connection.scalar(text("SELECT count(*) FROM users")) == 1


def test_next_database_is_empty(client, test_engine):
    with test_engine.connect() as connection:
        assert connection.scalar(text("SELECT count(*) FROM users")) == 0


def test_missing_jwt_secret_is_rejected(monkeypatch):
    monkeypatch.delenv("JWT_SECRET_KEY", raising=False)
    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY is required"):
        get_secret_key()


def test_short_jwt_secret_is_rejected(monkeypatch):
    monkeypatch.setenv("JWT_SECRET_KEY", "too-short")
    with pytest.raises(RuntimeError, match="at least 32 characters"):
        get_secret_key()
