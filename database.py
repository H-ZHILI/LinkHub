import sqlite3
from pathlib import Path

#获取当前项目目录
BASE_DIR = Path(__file__).resolve().parent

#数据库文件路径
DB_PATH = BASE_DIR / "linkhub.db"

#建立数据库连接
def get_connection():
    # 连接数据库,conn不是数据库本身，只是"连接",保存一个sqlite3.Connection连接对象
    conn = sqlite3.connect(DB_PATH)
    return conn

#初始化数据库
def init_db():
    #sqlite3.connect()是sqlite3模块提供的连接方法
    #作用是：找到指定数据库文件，打开数据库，建立python程序与SQLite数据库连接，返回一个数据库连接对象
    conn = get_connection()

    try:
        #创建bookmarks数据表
        #AUTOINC不需要通过max()计算ID，数据库可以自动生成
        #PRIMARY KEY:主键，每条记录具有唯一标识
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS bookmarks(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            url TEXT NOT NULL,
            description TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
            """)
        #提交数据库操作
        conn.commit()
    finally:
        #关闭数据库连接
        conn.close()

#查询所有收藏记录
def get_all_bookmarks():
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
        SELECT * FROM bookmarks ORDER BY id DESC""")
        result = cursor.fetchall()
        return result
    finally:
        conn.close()

#根据ID查询收藏
def get_bookmark_by_id(bookmark_id):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
        SELECT * FROM bookmarks WHERE id = ?
        """,
        (bookmark_id,)
        )
        result = cursor.fetchone()
        return result
    finally:
        conn.close()

#新增收藏
def add_bookmark(title,url,description = None):
    conn = get_connection()
    try:
        curosr = conn.cursor()
        curosr.execute(
            """
            INSERT INTO bookmarks(title,url,description)
            VALUES(?,?,?)
            """,
            (title,url,description)
        )
        conn.commit()
        #获取数据库自动生成的ID,lastrowid 可以获取最近一次 INSERT 操作自动生成的记录 ID
        new_id = curosr.lastrowid
        return new_id
    except Exception:
        #出现错误时回归数据库操作
        conn.rollback()
        raise
    finally:
        conn.close()

#修改收藏
def update_bookmark(bookmark_id,title,url,description = None):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE bookmarks SET title = ?,url = ?,description = ?
            WHERE id = ?""",
            (title,url,description,bookmark_id)
        )
        affected_rows = cursor.rowcount #表示这次SQL操作影响多少行
        conn.commit()
        return affected_rows > 0 #True找到记录并修改，False没有找到对应记录
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

#删除函数
def delete_bookmark(bookmark_id):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            DELETE FROM bookmarks WHERE id = ?""",
            (bookmark_id,)
        )
        #判断是否删除成功
        affected_rows = cursor.rowcount
        conn.commit()
        return affected_rows > 0
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

# 清空所有收藏并重置自增 ID
def clear_all_bookmarks_and_reset_sequence():
    conn = get_connection()
    try:
        # 1. 删除 bookmarks 表中的全部收藏
        conn.execute("""
            DELETE FROM bookmarks
        """)
        # 2. 删除对应的自增序列记录
        conn.execute("""
            DELETE FROM sqlite_sequence
            WHERE name = ?
        """, ("bookmarks",))
        # 3. 提交数据库操作
        conn.commit()
        print("所有收藏已清空！")
        print("自增 ID 已重置！")
    except Exception:
        # 操作失败，回滚
        conn.rollback()
        raise
    finally:
        # 关闭连接
        conn.close()

if __name__ == "__main__":
    init_db()
    bookmarks = get_all_bookmarks()
    print("LinkHub 数据库初始化成功！")
    print("当前收集数据：")
    print(bookmarks)