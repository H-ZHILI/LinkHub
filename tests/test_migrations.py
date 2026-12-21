#用临时 SQLite 文件验证空库可以迁移到最新版，迁移结果与 ORM 模型一致
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from alembic import command
from alembic.config import Config


def test_empty_database_migrates_to_head(monkeypatch):
    with TemporaryDirectory(prefix="linkhub-migration-") as directory:
        database = Path(directory) / "migration.sqlite3"
        monkeypatch.setenv("ALEMBIC_DATABASE_URL", f"sqlite:///{database.as_posix()}")
        config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        command.upgrade(config, "head")
        command.check(config)
        with closing(sqlite3.connect(database)) as connection:
            assert connection.execute("PRAGMA foreign_key_check").fetchall() == []
            assert connection.execute("SELECT count(*) FROM bookmarks").fetchone() == (0,)
