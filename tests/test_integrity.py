#验证删除文件夹、分类或标签时，原收藏保留，对应关联被清除，且没有残留的无效外键
import pytest
from sqlalchemy import text


@pytest.mark.parametrize("resource", ["folders", "categories", "tags"])
def test_deleting_resource_preserves_bookmark(client, owner, create_record, test_engine, resource):
    folder = create_record("folders", owner, name="Folder")
    category = create_record("categories", owner, name="Category")
    tag = create_record("tags", owner, name="Tag")
    bookmark = create_record("bookmarks", owner, title="Title", url="https://example.test",
                             folder_id=folder["id"], category_id=category["id"], tag_ids=[tag["id"]])
    ids = {"folders": folder["id"], "categories": category["id"], "tags": tag["id"]}
    assert client.delete(f"/api/{resource}/{ids[resource]}", headers=owner["headers"]).status_code == 200
    response = client.get(f"/api/bookmarks/{bookmark['id']}", headers=owner["headers"])
    assert response.status_code == 200
    expected = dict(bookmark)
    field = {"folders": "folder_id", "categories": "category_id", "tags": "tag_ids"}[resource]
    expected[field] = [] if resource == "tags" else None
    assert response.json() == expected
    with test_engine.connect() as connection:
        assert not connection.execute(text("PRAGMA foreign_key_check")).all()
        assert connection.scalar(text("SELECT count(*) FROM bookmark_tags")) == (0 if resource == "tags" else 1)
