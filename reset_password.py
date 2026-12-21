'''重置密码'''
from getpass import getpass

from models import User
from orm_db import SessionLocal
from security import hash_password


def main():
    user_id = int(input("请输入要重置密码的用户 ID："))

    with SessionLocal() as db:
        user = db.get(User, user_id)

        if user is None:
            print("用户不存在，未修改任何数据。")
            return

        print(f"目标账户：ID={user.id}，用户名={user.username}")

        # 输入时不显示密码
        new_password = getpass("请输入新密码：")
        confirm_password = getpass("请再次输入新密码：")

        if not 8 <= len(new_password) <= 128:
            print("密码长度必须在 8～128 个字符之间。")
            return

        if new_password != confirm_password:
            print("两次密码不一致，未修改。")
            return

        try:
            user.hashed_password = hash_password(new_password)
            db.commit()
        except Exception:
            db.rollback()
            raise

        print(f"账户 {user.username} 的密码已重置。")


if __name__ == "__main__":
    main()