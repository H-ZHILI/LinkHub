#验证分类的创建、查询、重命名和删除。
from .resource_checks import check_named_resource


def test_category_crud(client, owner, create_record):
    check_named_resource(client, owner, create_record, "categories")
