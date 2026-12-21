from sqlalchemy import select

from orm_db import init_db, SessionLocal, engine
from models import Bookmark


def test_database():

    # 1. 初始化数据库
    init_db()
    print("数据库初始化完成")

    # 2. 测试 Engine 连接
    with engine.connect() as connection:
        result = connection.exec_driver_sql("SELECT 1")
        print("Engine 连接测试：", result.scalar())

    # 3. 创建 Session 对象
    with SessionLocal() as db:

        # 4. 查询所有收藏
        statement = select(Bookmark)    #相当于 SELECT * FROM bookmarks

        bookmarks = db.scalars(statement).all()

        print("ORM 查询结果：")

        for bookmark in bookmarks:
            print(
                bookmark.id,
                bookmark.title,
                bookmark.url,
                bookmark.description,
                bookmark.created_at
            )

        print("当前收藏数量：", len(bookmarks))


if __name__ == "__main__":
    test_database()
