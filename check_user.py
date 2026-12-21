from sqlalchemy import select
from orm_db import SessionLocal
from models import User

db = SessionLocal()

try:
    user = db.scalar(
        select(User).where(
            User.username == "linkhub_user2"
        )
    )

    if user:
        print("用户名：", user.username)
        print("邮箱：", user.email)

        print(
            "密码是否为 Argon2 哈希：",
            user.hashed_password.startswith("$argon2id$")
        )

        print(
            "密码是否以不可逆哈希保存：",
            user.hashed_password.startswith("$argon2id$")
        )

finally:
    db.close()
