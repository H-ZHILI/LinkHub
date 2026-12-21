"""make created_at not nullable

Revision ID: d6d51f2645cf
Revises: 75232cfa6dbf
Create Date: 2026-11-17 16:47:28.422390

"""
#让created_at不允许NULL
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd6d51f2645cf'
#接在75323cfa6dbf后面
down_revision: Union[str, Sequence[str], None] = '75232cfa6dbf'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

#把收藏表的创建时间字段改为不允许NULL
def upgrade() -> None:

    with op.batch_alter_table("bookmarks") as batch_op:

        batch_op.alter_column(
            "created_at",
            existing_type=sa.TEXT(),
            nullable=False,
            existing_server_default=sa.text("(CURRENT_TIMESTAMP)")
        )

#回退代码，把这个字段恢复为允许NULL
def downgrade() -> None:
    with op.batch_alter_table("bookmarks") as batch_op:

        batch_op.alter_column(
            "created_at",
            existing_type=sa.TEXT(),
            nullable=True,
            existing_server_default=sa.text("(CURRENT_TIMESTAMP)")
        )
