"""Bookmark CRUD smoke tests. Run with python test_crud.py; writes stay in memory."""

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from crud import (
    create_bookmark,
    delete_bookmark,
    get_all_bookmarks,
    get_bookmark_by_id,
    update_bookmark,
)
from models import Base, User


def test_bookmark_crud():
    engine = create_engine("sqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection, record):
        connection.execute("PRAGMA foreign_keys=ON")

    try:
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            owner = User(username="crud-owner", email="crud-owner@example.test", hashed_password="fixture", is_active=True)
            other = User(username="crud-other", email="crud-other@example.test", hashed_password="fixture", is_active=True)
            db.add_all([owner, other])
            db.commit()
            owner_id, other_id = owner.id, other.id

            created = create_bookmark(db, user_id=owner_id, title="ORM CRUD Test", url="https://example.com", description="Test bookmark")
            bookmark_id = created.id
            assert get_bookmark_by_id(db, bookmark_id, owner_id).title == "ORM CRUD Test"
            items, total = get_all_bookmarks(db, user_id=owner_id)
            assert total == 1 and [item.id for item in items] == [bookmark_id]

            assert get_bookmark_by_id(db, bookmark_id, other_id) is None
            assert get_all_bookmarks(db, user_id=other_id) == ([], 0)
            assert update_bookmark(db, bookmark_id, other_id, "Wrong owner", "https://example.com") is None
            assert not delete_bookmark(db, bookmark_id, other_id)

            updated = update_bookmark(db, bookmark_id, owner_id, "Python Official Documentation", "https://docs.python.org/3/", "Python docs")
            assert updated.title == "Python Official Documentation"
            assert updated.url == "https://docs.python.org/3/"

            assert delete_bookmark(db, bookmark_id, owner_id)
            assert get_bookmark_by_id(db, bookmark_id, owner_id) is None
            assert update_bookmark(db, 99999, owner_id, "Missing bookmark", "https://example.com") is None
            assert not delete_bookmark(db, 99999, owner_id)
    finally:
        engine.dispose()


if __name__ == "__main__":
    test_bookmark_crud()
    print("PASS bookmark create, read, list, update, delete, missing IDs and account isolation")
