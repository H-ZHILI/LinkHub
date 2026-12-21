
"""add folders categories tags and bookmark relations

Revision ID: a76d157794ab
Revises: 6452a6caad93
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers
revision: str = 'a76d157794ab'
down_revision: Union[str, Sequence[str], None] = '6452a6caad93'
branch_labels = None
depends_on = None


def upgrade() -> None:

    # 1. 创建 categories 表
    op.create_table(
        'categories',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('name', sa.String(length=100), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('(CURRENT_TIMESTAMP)'),
            nullable=False
        ),
        sa.ForeignKeyConstraint(
            ['user_id'],
            ['users.id'],
            name='fk_categories_user_id_users'
        ),
        sa.PrimaryKeyConstraint('id')
    )

    # 2. 创建 folders 表
    op.create_table(
        'folders',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('name', sa.String(length=100), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('(CURRENT_TIMESTAMP)'),
            nullable=False
        ),
        sa.ForeignKeyConstraint(
            ['user_id'],
            ['users.id'],
            name='fk_folders_user_id_users'
        ),
        sa.PrimaryKeyConstraint('id')
    )

    # 3. 创建 tags 表
    op.create_table(
        'tags',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('name', sa.String(length=100), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('(CURRENT_TIMESTAMP)'),
            nullable=False
        ),
        sa.ForeignKeyConstraint(
            ['user_id'],
            ['users.id'],
            name='fk_tags_user_id_users'
        ),
        sa.PrimaryKeyConstraint('id')
    )

    # 4. 修改 bookmarks 表
    # SQLite 使用 batch 模式重建表以添加外键
    with op.batch_alter_table(
        'bookmarks',
        recreate='always'
    ) as batch_op:

        batch_op.add_column(
            sa.Column('folder_id', sa.Integer(), nullable=True)
        )

        batch_op.add_column(
            sa.Column('category_id', sa.Integer(), nullable=True)
        )

        batch_op.create_foreign_key(
            'fk_bookmarks_folder_id_folders',
            'folders',
            ['folder_id'],
            ['id']
        )

        batch_op.create_foreign_key(
            'fk_bookmarks_category_id_categories',
            'categories',
            ['category_id'],
            ['id']
        )

    # 5. 创建 Bookmark 和 Tag 的多对多中间表
    op.create_table(
        'bookmark_tags',

        sa.Column('bookmark_id', sa.Integer(), nullable=False),
        sa.Column('tag_id', sa.Integer(), nullable=False),

        sa.ForeignKeyConstraint(
            ['bookmark_id'],
            ['bookmarks.id'],
            name='fk_bookmark_tags_bookmark_id_bookmarks'
        ),

        sa.ForeignKeyConstraint(
            ['tag_id'],
            ['tags.id'],
            name='fk_bookmark_tags_tag_id_tags'
        ),

        sa.PrimaryKeyConstraint('bookmark_id', 'tag_id')
    )


def downgrade() -> None:

    # 1. 删除多对多关联表
    op.drop_table('bookmark_tags')

    # 2. 从 bookmarks 移除外键及新增字段
    with op.batch_alter_table(
        'bookmarks',
        recreate='always'
    ) as batch_op:

        batch_op.drop_constraint(
            'fk_bookmarks_category_id_categories',
            type_='foreignkey'
        )

        batch_op.drop_constraint(
            'fk_bookmarks_folder_id_folders',
            type_='foreignkey'
        )

        batch_op.drop_column('category_id')
        batch_op.drop_column('folder_id')

    # 3. 删除其他表
    op.drop_table('tags')
    op.drop_table('folders')
    op.drop_table('categories')
