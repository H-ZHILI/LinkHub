#给测试账号ID3和4的文件夹，分类，标签附上ID
from orm_db import SessionLocal
from models import User, Folder, Category, Tag

db = SessionLocal()


def get_or_create(model, name, user_id):
    obj = db.query(model).filter(
        model.name == name,
        model.user_id == user_id
    ).first()

    if obj is None:
        obj = model(
            name=name,
            user_id=user_id
        )
        db.add(obj)
        db.flush()

    return obj


try:
    # 找到两个测试用户
    user_a = db.query(User).filter(
        User.username == "linkhub_test3"
    ).first()

    user_b = db.query(User).filter(
        User.username == "linkhub_test4"
    ).first()

    if user_a is None or user_b is None:
        raise ValueError("Test user not found")

    # 创建用户 A 的资源
    folder_a = get_or_create(
        Folder, "5.1.6 Folder A", user_a.id
    )

    category_a = get_or_create(
        Category, "5.1.6 Category A", user_a.id
    )

    tag_a = get_or_create(
        Tag, "5.1.6 Tag A", user_a.id
    )

    # 创建用户 B 的资源
    folder_b = get_or_create(
        Folder, "5.1.6 Folder B", user_b.id
    )

    category_b = get_or_create(
        Category, "5.1.6 Category B", user_b.id
    )

    tag_b = get_or_create(
        Tag, "5.1.6 Tag B", user_b.id
    )

    # 为用户A（linkhub_test3，用户ID为3）新增第二组资源
    folder_a2 = get_or_create(
        Folder, "5.1.6 Folder A2", user_a.id
    )

    category_a2 = get_or_create(
        Category, "5.1.6 Category A2", user_a.id
    )

    tag_a2 = get_or_create(
        Tag, "5.1.6 Tag A2", user_a.id
    )


    db.commit()

    print("\n===== TEST RESOURCES =====")

    print("User A:", user_a.id)
    print("Folder A:", folder_a.id)
    print("Category A:", category_a.id)
    print("Tag A:", tag_a.id)

    print("\n用户A的第二组资源：")
    print("Folder A2:", folder_a2.id)
    print("Category A2:", category_a2.id)
    print("Tag A2:", tag_a2.id)

    print("\nUser B:", user_b.id)
    print("Folder B:", folder_b.id)
    print("Category B:", category_b.id)
    print("Tag B:", tag_b.id)

    print("\nTest resources created successfully!")

except Exception:
    db.rollback()
    raise

finally:
    db.close()