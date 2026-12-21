#测试收藏的创建，读取，列表，编辑和删除
def test_bookmark_crud(client, owner, create_record):
    created = create_record("bookmarks", owner, title="Original", url="https://example.test")
    path = f"/api/bookmarks/{created['id']}"
    headers = owner["headers"]
    assert client.get(path, headers=headers).json() == created
    listing = client.get("/api/bookmarks", headers=headers)
    assert listing.status_code == 200 and listing.json()["items"] == [created]
    updated = client.put(path, headers=headers, json={"title": "Revised", "url": "https://example.test/revised"})
    assert updated.status_code == 200 and updated.json()["title"] == "Revised"
    assert client.delete(path, headers=headers).status_code == 200
    assert client.get(path, headers=headers).status_code == 404
    assert client.get("/api/bookmarks", headers=headers).json()["total"] == 0
