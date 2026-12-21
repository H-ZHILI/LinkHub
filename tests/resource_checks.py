#封装文件夹，分类和标签共用的创建，查询，重命名和删除断言
def check_named_resource(client, owner, create_record, resource):
    created = create_record(resource, owner, name="Original")
    path = f"/api/{resource}"
    item_path = f"{path}/{created['id']}"
    headers = owner["headers"]
    listed = client.get(path, headers=headers)
    assert listed.status_code == 200 and listed.json() == [created]
    read = client.get(item_path, headers=headers)
    assert read.status_code == 200 and read.json() == created
    updated = client.put(item_path, headers=headers, json={"name": "Renamed"})
    assert updated.status_code == 200 and updated.json()["name"] == "Renamed"
    assert client.delete(item_path, headers=headers).status_code == 200
    assert client.get(item_path, headers=headers).status_code == 404
    assert client.get(path, headers=headers).json() == []
