#验证用户看不到、改不了或删不掉他人的资源，也不能把自己的收藏关联到他人的资源。
import pytest


@pytest.mark.parametrize("resource", ["bookmarks", "folders", "categories", "tags"])
def test_owner_isolation(client, owner, other, create_record, resource):
    payload = {"title": "Private", "url": "https://example.test"} if resource == "bookmarks" else {"name": "Private"}
    created = create_record(resource, owner, **payload)
    path = f"/api/{resource}"
    item = f"{path}/{created['id']}"
    assert client.get(path).status_code == 401
    listing = client.get(path, headers=other["headers"]).json()
    assert (listing["items"] if resource == "bookmarks" else listing) == []
    assert client.get(item, headers=other["headers"]).status_code == 404
    assert client.put(item, headers=other["headers"], json=payload).status_code == 404
    assert client.delete(item, headers=other["headers"]).status_code == 404
    assert client.get(item, headers=owner["headers"]).json() == created


@pytest.mark.parametrize("resource,field", [("folders", "folder_id"), ("categories", "category_id"), ("tags", "tag_ids")])
def test_reject_foreign_association(client, owner, other, create_record, resource, field):
    foreign = create_record(resource, other, name="Private")
    original = create_record("bookmarks", owner, title="Own", url="https://example.test")
    payload = {"title": "Should be rejected", "url": "https://example.test",
               field: [foreign["id"]] if field == "tag_ids" else foreign["id"]}
    headers = owner["headers"]
    item = f"/api/bookmarks/{original['id']}"
    assert client.post("/api/bookmarks", headers=headers, json=payload).status_code == 404
    assert client.put(item, headers=headers, json=payload).status_code == 404
    assert client.get(item, headers=headers).json() == original
