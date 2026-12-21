"""add user_id to bookmarks

Revision ID: 6452a6caad93
Revises: 9e714752b85b
Create Date: 2026-11-23 20:04:03.816121

"""
from typing import Sequence, Union

from alembic import context, op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '6452a6caad93'
down_revision: Union[str, Sequence[str], None] = '9e714752b85b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:

    # 1. 获取当前数据库连接
    connection = op.get_bind()

    # 空库不需要归属。已有收藏必须由操作者明确指定归属用户。
    legacy_rows = connection.execute(sa.text("SELECT COUNT(*) FROM bookmarks")).scalar_one()
    owner_id = None
    if legacy_rows:
        args = context.get_x_argument(as_dictionary=True)
        try:
            owner_id = int(args.get("legacy_user_id", ""))
        except ValueError:
            raise RuntimeError("Existing bookmarks require Alembic -x legacy_user_id=<id>.") from None
        if owner_id <= 0 or connection.execute(
            sa.text("SELECT 1 FROM users WHERE id = :owner"), {"owner": owner_id}
        ).scalar_one_or_none() is None:
            raise RuntimeError("The specified legacy bookmark owner does not exist.")

    # 3. 添加临时允许为空的 user_id 字段
    op.add_column(
        "bookmarks",
        sa.Column(
            "user_id",
            sa.Integer(),
            nullable=True
        )
    )

    if owner_id is not None:
        connection.execute(
            sa.text("UPDATE bookmarks SET user_id = :owner WHERE user_id IS NULL"),
            {"owner": owner_id},
        )

    # 5. 使用 SQLite batch 模式修改表结构
    with op.batch_alter_table("bookmarks") as batch_op:

        # 设置 user_id 不能为空
        batch_op.alter_column(
            "user_id",
            existing_type=sa.Integer(),
            nullable=False
        )

        # 创建外键约束
        batch_op.create_foreign_key(
            "fk_bookmarks_user_id_users",
            "users",
            ["user_id"],
            ["id"]
        )


def downgrade() -> None:

    # 回滚外键和 user_id 字段
    with op.batch_alter_table("bookmarks") as batch_op:

        batch_op.drop_constraint(
            "fk_bookmarks_user_id_users",
            type_="foreignkey"
        )

        batch_op.drop_column("user_id")
