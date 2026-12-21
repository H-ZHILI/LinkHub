"""Align the bookmark primary key and add indexes for user-scoped queries."""

from alembic import op
import sqlalchemy as sa

revision = "b71a42fe1380"
down_revision = "a76d157794ab"
branch_labels = None
depends_on = None

INDEXES = (
    ("ix_bookmarks_user_id", ["user_id"]),
    ("ix_bookmarks_user_folder", ["user_id", "folder_id"]),
    ("ix_bookmarks_user_category", ["user_id", "category_id"]),
)


def upgrade():
    connection = op.get_bind()
    sqlite = connection.dialect.name == "sqlite"
    if sqlite and connection.exec_driver_sql("PRAGMA foreign_key_check").first() is not None:
        raise RuntimeError("Resolve the SQLite foreign-key violations before upgrading.")

    id_column = next(column for column in sa.inspect(connection).get_columns("bookmarks") if column["name"] == "id")
    if id_column["nullable"]:
        if sqlite:
            # Alembic rebuilds the table. Preserve the ID sequence, including IDs of deleted bookmarks.
            previous_sequence = None
            if sa.inspect(connection).has_table("sqlite_sequence"):
                previous_sequence = connection.exec_driver_sql(
                    "SELECT seq FROM sqlite_sequence WHERE name='bookmarks'"
                ).scalar()
            with op.batch_alter_table("bookmarks", table_kwargs={"sqlite_autoincrement": True}) as batch:
                batch.alter_column("id", existing_type=sa.Integer(), nullable=False)
            if previous_sequence is not None:
                result = connection.execute(sa.text(
                    "UPDATE sqlite_sequence SET seq = MAX(seq, :seq) WHERE name = 'bookmarks'"
                ), {"seq": previous_sequence})
                if result.rowcount == 0:
                    connection.execute(sa.text(
                        "INSERT INTO sqlite_sequence (name, seq) VALUES ('bookmarks', :seq)"
                    ), {"seq": previous_sequence})
        else:
            op.alter_column("bookmarks", "id", existing_type=sa.Integer(), nullable=False)

    for name, columns in INDEXES:
        op.create_index(name, "bookmarks", columns)
    if sqlite and connection.exec_driver_sql("PRAGMA foreign_key_check").first() is not None:
        raise RuntimeError("SQLite foreign-key validation failed after rebuilding bookmarks.")


def downgrade():
    for name, _ in reversed(INDEXES):
        op.drop_index(name, table_name="bookmarks")
    # Keep the corrected primary-key declaration and existing bookmark IDs on downgrade.
