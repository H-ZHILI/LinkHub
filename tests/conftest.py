#Fixture提供共用的测试环境，每个用例使用独立的SQLite内存库
#通过FastAPI依赖覆盖接入测试库，并按需创建临时账号
import secrets

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import orm_db
from main import app
from models import Base

#测试的原库保护，测试开始前，给原项目的数据库引擎装上拦截，并设置临时JWT密钥，测试结束后，移除拦截，pytest恢复原来环境变量
#让 pytest 在这个 conftest.py 作用范围内为每个测试自动运行它。测试函数不用显式写 isolate_application 参数。
@pytest.fixture(autouse=True)
def isolate_application(monkeypatch):
    #保存原项目数据库引擎引用
    project_engine = orm_db.engine
    #一被调用抛出AssertionError，分别拦截建立新连接和从连接池取出现有连接的情况
    def prevent_project_connection(*_args):
        raise AssertionError("Tests must not connect to the project database")
    #为当前测试设置随机的JWT签名密钥，测试可以签发和验证自己的Token，结束后pytest会恢复环境变量
    monkeypatch.setenv("JWT_SECRET_KEY", secrets.token_urlsafe(48))
    # 拦截新连接和连接池中已有的连接，拦截项目数据库连接
    event.listen(project_engine, "do_connect", prevent_project_connection)
    event.listen(project_engine, "checkout", prevent_project_connection)
    try:
        #yield前是准备工作，yield时是pytest执行测试
        yield
    finally:
        event.remove(project_engine, "checkout", prevent_project_connection)
        event.remove(project_engine, "do_connect", prevent_project_connection)


@pytest.fixture
#创建测试库
def test_engine():
    #准备SQLite内存数据库，StaticPool让测试中的多次数据库操作共享同一个底层连接
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, _record):
        connection.execute("PRAGMA foreign_keys=ON") #让测试数据库也检查外键

    try:
        #建好测试需要的表，根据ORM模型建表
        Base.metadata.create_all(engine)
        #把引擎交给依赖它的Fixture
        yield engine
    finally:
        #释放连接，临时内存库随之释放
        engine.dispose()


@pytest.fixture
#创建测试客户端，并把接口接到测试数据库
def client(test_engine, monkeypatch):
    #把会话工厂绑定到测试库，测试客户端发送请求时，FastAPI会从这个工厂拿到数据库会话
    sessions = sessionmaker(bind=test_engine, autoflush=False, expire_on_commit=False)
    #让接口用上这份库，每次调用session()就为这次请求打开一共数据库会话
    def override_get_db():
        with sessions() as session:
            yield session
    #测试时，FastAPI遇到Depends(orm_db.get_db)时，会用override_get_cb()
    #于是注册，登录，收藏接口都接到了测试库
    monkeypatch.setitem(app.dependency_overrides, orm_db.get_db, override_get_db)
    with TestClient(app) as http:
        #最后yield http把TestClient交给测试函数，就能执行client.get()
        yield http

#LinkHub当前的接口测试会为每个使用client的测试用力创建一个独立的SQLite内存数据库

@pytest.fixture
#供测试按需创建账号
def account(client):
    def create(username):
        password = secrets.token_urlsafe(18)
        response = client.post("/api/auth/register", json={
            "username": username, "email": f"{username}@example.test", "password": password,
        })
        assert response.status_code == 201
        login = client.post("/api/auth/login", data={"username": username, "password": password})
        assert login.status_code == 200
        token = login.json()["access_token"]
        return {"id": response.json()["id"], "username": username, "password": password,
                "headers": {"Authorization": f"Bearer {token}"}}

    return create

#定义了一共叫作owner的Fixture，它依赖另一个Fixture：account
@pytest.fixture
#调用account("pytest_owner")创建一位测试用户，通常用于代表资源拥有者
def owner(account):
    return account("pytest_owner")


@pytest.fixture
#调用account("pytest_other")，创建另一位测试用户，可用于验证不同用户之间的数据隔离
def other(account):
    return account("pytest_other")


@pytest.fixture
#帮测试通过接口创建数据
def create_record(client):
    def create(resource, owner, **payload):
        response = client.post(f"/api/{resource}", headers=owner["headers"], json=payload)
        assert response.status_code == 201
        return response.json()

    return create
