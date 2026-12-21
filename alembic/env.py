#这个文件是LinkHub数据库迁移的配置与执行入口，具体改哪些表，哪些字段，要看迁移脚本
#告诉 Alembic 连接哪个数据库、参考哪些模型，以及怎样执行数据库结构迁移。

# Alembic 迁移配置，配置数据库连接和ORM元数据

from logging.config import fileConfig #加载日志配置
import os #读取环境变量

from alembic import context #获取Alembic本次运行的配置，并组织迁移
from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool#不保留可重复使用的连接池，连接用完就关闭

from models import Base
from orm_db import engine as app_engine


# 1. 获取 Alembic 配置对象
config = context.config


# 2. 加载日志配置
#如果Alembic有配置文件，就从该文件中加载日志设置
#这些日志用于显示迁移执行情况，不是把收藏记录写入数据库
if config.config_file_name is not None:
    fileConfig(config.config_file_name)


# 3. 获取数据库 URL
# 如果设置了环境变量，优先使用环境变量中的数据库地址
# 否则使用项目原本的数据库地址

database_url = os.getenv("ALEMBIC_DATABASE_URL")

#如果没有提供这个环境变量，就是用LinkHub应用自己的数据库地址
if database_url is None:
    database_url = app_engine.url.render_as_string(
        hide_password=True#生成配置文本时隐藏密码，避免错误日志意外暴露凭据
    )   #render_as_string()是把引擎中的数据库地址对象转换成字符串

#将确定好的数据库地址写入Alembic配置
config.set_main_option(
    "sqlalchemy.url",
    database_url.replace("%", "%%")
)


# 4. 获取 ORM 模型元数据
#告诉Alembic：模型中的表结构是什么
target_metadata = Base.metadata


# 5. 离线迁移：生成SQL，不连接数据库
def run_migrations_offline() -> None:
    #从配置中取出刚才设置的数据库地址
    url = config.get_main_option("sqlalchemy.url")
    #告诉Alembic本次迁移应该采用什么配置
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()



# 6. 在线迁移
def run_migrations_online() -> None:
    # 1. 获取当前配置的数据库 URL
    migration_url = config.get_main_option("sqlalchemy.url")

    # 2. 检查数据库 URL 是否存在
    if not migration_url:
        raise RuntimeError("数据库 URL 未配置")
    # 3. 根据数据库类型创建 Engine
    if migration_url.startswith("sqlite"):

        # SQLite 专用连接配置
        connectable = create_engine(
            migration_url,
            connect_args={"check_same_thread": False},
            poolclass=NullPool,
        )
    else:
        # 其他数据库，例如 PostgreSQL
        connectable = create_engine(
            migration_url,
            poolclass=NullPool,
        )
    # 4. 建立数据库连接并执行迁移
    try:
        #connectable是引擎负责提供连接，connection是本次实际使用的数据库连接
        with connectable.connect() as connection:
            #使用这条真实数据库连接处理迁移，并参考模型结构，自动比较时也检查字段类型
            context.configure(
                connection=connection,
                target_metadata=target_metadata,
                compare_type=True,
            )

            with context.begin_transaction():
                context.run_migrations()
    # 5. 释放数据库 Engine
    finally:
        connectable.dispose()


# 7. 判断迁移模式
if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
