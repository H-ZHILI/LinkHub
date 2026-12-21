#验证搜索、组合筛选、排序、分页，以及非法查询参数和收藏输入的错误响应
import pytest


def test_search_combined_filters_sort_and_pagination(client, owner, other, create_record):
    folder = create_record("folders", owner, name="Folder")
    category = create_record("categories", owner, name="Category")
    tag = create_record("tags", owner, name="Tag")
    attrs = {"folder_id": folder["id"], "category_id": category["id"], "tag_ids": [tag["id"]]}
    query = {"folder_id": folder["id"], "category_id": category["id"], "tag_id": tag["id"],
             "q": "needle", "sort_by": "title", "order": "asc", "limit": 2}
    for title in ("Needle C", "Needle A", "Needle B", "Unmatched"):
        create_record("bookmarks", owner, title=title, url="https://example.test", **attrs)
    for omitted in attrs:
        create_record("bookmarks", owner, title=f"Needle without {omitted}", url="https://example.test",
                      **{key: value for key, value in attrs.items() if key != omitted})
    create_record("bookmarks", other, title="Needle private", url="https://example.test")
    headers = owner["headers"]
    first = client.get("/api/bookmarks", headers=headers, params=query).json()
    second = client.get("/api/bookmarks", headers=headers, params={**query, "page": 2}).json()
    assert (first["total"], first["total_pages"], first["has_next"], first["has_previous"]) == (3, 2, True, False)
    assert [item["title"] for item in first["items"]] == ["Needle A", "Needle B"]
    assert [item["title"] for item in second["items"]] == ["Needle C"] and second["has_previous"] and not second["has_next"]
    reverse = client.get("/api/bookmarks", headers=headers, params={**query, "order": "desc"}).json()
    assert [item["title"] for item in reverse["items"]] == ["Needle C", "Needle B"]


@pytest.mark.parametrize("query", [{"page": 0}, {"limit": 101}, {"sort_by": "invalid"}, {"order": "invalid"}])
def test_invalid_bookmark_query(client, owner, query):
    assert client.get("/api/bookmarks", headers=owner["headers"], params=query).status_code == 422


@pytest.mark.parametrize("payload", [{"title": " " , "url": "https://example.test"}, {"title": "Title", "url": "invalid"}])
def test_invalid_bookmark_input(client, owner, payload):
    assert client.post("/api/bookmarks", headers=owner["headers"], json=payload).status_code == 422
