#把原有密码、JWT、ORM 脚本和旧示例的加载检查接入 pytest，并隔离其数据库操作
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory

from sqlalchemy.orm import sessionmaker

import database
import orm_db


ROOT = Path(__file__).resolve().parents[1]


def test_original_password_script():
    with redirect_stdout(StringIO()):
        scope = runpy.run_path(str(ROOT / "test_security.py"), run_name="__main__")
    assert scope["result1"] and not scope["result2"] and scope["hashed"] != scope["hashed2"]


def test_original_jwt_script():
    output = StringIO()
    with redirect_stdout(output):
        runpy.run_path(str(ROOT / "test_jwt.py"), run_name="__main__")
    for case in ("过期测试", "无效 Token 测试", "篡改 Token 测试", "缺少用户身份测试", "错误密钥测试"):
        assert case in output.getvalue()


def test_original_orm_script(test_engine, monkeypatch):
    monkeypatch.setattr(orm_db, "engine", test_engine)
    monkeypatch.setattr(orm_db, "SessionLocal", sessionmaker(bind=test_engine))
    with redirect_stdout(StringIO()):
        runpy.run_path(str(ROOT / "test_orm.py"), run_name="__main__")


def test_original_demo_imports_without_touching_project_database(monkeypatch):
    with TemporaryDirectory(prefix="linkhub-legacy-") as directory:
        demo_db = Path(directory) / "demo.sqlite3"
        monkeypatch.setattr(database, "DB_PATH", demo_db)
        app = runpy.run_path(str(ROOT / "test.py"), run_name="linkhub_legacy_demo")["app"]
        assert demo_db.is_file()
        assert len([route for route in app.routes if route.path.startswith("/api/bookmarks")]) == 4
