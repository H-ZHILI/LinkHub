from pathlib import Path
from sqlalchemy import create_engine, event    #函数
from sqlalchemy.orm import sessionmaker     #类
from models import Base
import  os #读取操作系统或Docker容器提供的环境变量

# 1. 获取项目目录
BASE_DIR = Path(__file__).resolve().parent
# 2. 数据库文件路径
# 优先读取环境变量；未设置或为空时，继续使用原来的本地数据库路径
# Docker 中可通过 -e LINKHUB_DB_PATH=/app/data/linkhub.db 指定路径
db_path_env = os.getenv("LINKHUB_DB_PATH") #未设置环境变量或为空，值为None或""

# 将环境变量中的字符串转换为 Path 对象；统一解析为绝对路径，动态确定数据库路径
#expanduser()将路径中的~展开为用户主目录
DB_PATH = Path(db_path_env).expanduser().resolve() if db_path_env else BASE_DIR / "linkhub.db"

# 确保数据库父目录存在：parents=True 自动创建上级目录，exist_ok=True 允许目录已存在
# SQLite 可以创建数据库文件，但不会自动创建缺失的父目录
DB_PATH.parent.mkdir(parents=True, exist_ok=True)
# 3. 创建数据库 URL，告诉 SQLAlchemy：我要连接哪种数据库，以及数据库文件在哪里
DATABASE_URL = f"sqlite:///{DB_PATH.as_posix()}"

# 4. 创建 Engine负责管理数据库连接，并提供 SQL 执行的底层入口,create_engine()创建数据库引擎
engine = create_engine(
    #告诉engine连接哪个数据库
    DATABASE_URL,
    #配置SQLite线程连接行为
    connect_args={"check_same_thread": False},  #允许连接在不同线程中使用
    echo=False,
    hide_parameters=True
)
#LinkHub每次建立新的SQLite数据库连接时，都开启外键检查
#把下面的函数注册为 SQLAlchemy 的连接事件监听器。engine 每建立一个新的底层数据库连接，就自动调用它。
@event.listens_for(engine, "connect")
#dbapi_connection是刚建立数据库连接执行SQLite命令，connection_record是SQLAlchemy传入连接池记录
def enable_sqlite_foreign_keys(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("PRAGMA foreign_keys=ON") #执行SQLite配置命令，为当前连接开启外键检查
    finally:
        cursor.close()


# 5. 创建 Session 工厂,sessionmaker()以后通过它获取数据库会话
SessionLocal = sessionmaker(
    bind=engine,    #以后创建的Session都通过这个Engine取连接
    autoflush=False,    #不自动在查询前执行 flush,不自动把内存中的改动发给数据库
    expire_on_commit=False  #提交事务后，不自动使已加载的 ORM 对象属性过期
)
# 6. 初始化数据库表
def init_db():
    #根据已经注册的 ORM 模型，检查数据库中是否存在对应的数据表。
    #Base.metadata保存已注册 ORM 模型对应的表结构信息，created_all不存在就创建。存在就不重复创建。
    Base.metadata.create_all(bind=engine)   #指定在哪个数据库建表，engine提供连接和方言

# 7. 创建数据库会话
'''
每次请求创建独立Session
把Session注入路由函数
'''
def get_db():
    #创建一个数据库会话对象
    db = SessionLocal()     #创建一个真正的 Session实例,执行 ORM 查询和数据操作
    try:
        yield db    #FastAPI获取yield提供的Session，并将其传递给API路由
    finally:
        db.close()
