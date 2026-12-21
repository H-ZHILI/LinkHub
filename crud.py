#CRUD
from sqlalchemy.orm import Session
from sqlalchemy import select,or_,func,update #提供SQL UPDATE语句构造工具
from models import (
    Bookmark,
    Folder,
    Category,
    Tag
)

#根据资源ID和当前用户ID，查询"属于这个用户的资源"，为新增修修改收藏前的归属检查提供依据
#权验证函数，用于防止用户把自己的收藏关联到别人的文件夹，分类或标签
# 获取属于当前用户的指定文件夹
def get_owned_folder(
        db: Session,
        folder_id: int, #用户希望使用的文件夹ID
        user_id: int    #当前登录用户的ID
):
    '''
    select(Folder)：查询 Folder 表。
    Folder.id == folder_id：匹配指定文件夹。
    Folder.user_id == user_id：验证文件夹所有权。
    db.scalar(statement)：执行查询并返回 ORM 对象，找不到则返回 None。
    '''
    statement = select(Folder).where(
        Folder.id == folder_id,
        Folder.user_id == user_id
    )
    folder = db.scalar(statement)
    return folder


# Create：创建文件夹
def create_folder(
        db: Session,
        user_id: int,
        name: str
):
    # 创建 Folder ORM 对象
    folder = Folder(
        name=name,
        user_id=user_id #不是客户端传递，通过JWT获取当前登录用户
    )
    db.add(folder)
    try:
        db.commit()
        db.refresh(folder)
    except Exception:
        db.rollback()
        raise
    return folder

# Read：查询当前用户的全部文件夹
def get_all_folders(
        db: Session,
        user_id: int
) -> list[Folder]:
    statement = select(Folder).where(
        #保证用户只能查询自己文件夹，这user_id是API层传入用户ID，不是客户端自由指定ID
        Folder.user_id == user_id
    )
    statement = statement.order_by(
        Folder.id.asc()
    )
    folders = db.scalars(statement).all()
    return folders


# Update：修改文件夹名称
def update_folder(
        db: Session,
        folder_id: int,
        user_id: int,
        name: str
):
    #  查询文件夹，同时验证所有权
    folder = get_owned_folder(
        db=db,
        folder_id=folder_id,
        user_id=user_id
    )
    if folder is None:
        return None
    #修改文件夹名词
    folder.name = name
    try:
        db.commit()
        db.refresh(folder)
    except Exception:
        db.rollback()
        raise
    return folder

# Delete：删除当前用户的文件夹
def delete_folder(
        db: Session,
        folder_id: int,
        user_id: int
):
    # 查询文件夹，同时验证所有权
    folder = get_owned_folder(
        db=db,
        folder_id=folder_id,
        user_id=user_id
    )
    if folder is None:
        return False
    try:
        #将该文件夹下所有收藏的 folder_id 设置为 NULL
        statement = (
            update(Bookmark)    #指定需要修改的数据库表
            .where(Bookmark.folder_id == folder_id)
            .values(folder_id=None)
        )
        db.execute(statement)
        #删除文件夹
        db.delete(folder)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return True


# 获取属于当前用户的指定分类
def get_owned_category(
        db: Session,
        category_id: int,
        user_id: int
):
    statement = select(Category).where(
        Category.id == category_id,
        Category.user_id == user_id
    )

    category = db.scalar(statement)
    return category


# Create：创建分类
def create_category(
        db: Session,
        user_id: int,
        name: str
):
    # 创建 Category ORM 对象
    category = Category(
        name=name,
        user_id=user_id
    )
    db.add(category)
    try:
        db.commit()
        db.refresh(category)
    except Exception:
        db.rollback()
        raise
    return category

#Read：查询当前用户的全部分类
def get_all_categories(
        db: Session,
        user_id: int
) -> list[Category]:
    statement = select(Category).where(
        Category.user_id == user_id
    )
    statement = statement.order_by(
        Category.id.asc()
    )
    categories = db.scalars(statement).all()
    return categories

# Update：修改当前用户指定分类的名称
def update_category(
        db: Session,
        category_id: int,
        user_id: int,
        name: str
):
    # 查询分类，同时验证所有权
    category = get_owned_category(
        db=db,
        category_id=category_id,
        user_id=user_id
    )
    #判断分类是否存在
    if category is None:
        return None
    category.name = name
    try:
        db.commit()
        db.refresh(category)
    except Exception:
        db.rollback()
        raise
    return category

# Delete：删除当前用户指定的分类
def delete_category(
        db: Session,
        category_id: int,
        user_id: int
):
    #查询分类，同时验证所有权
    category = get_owned_category(
        db=db,
        category_id=category_id,
        user_id=user_id
    )
    if category is None:
        return False
    try:
        #将关联收藏的 category_id 设置为 NULL
        statement = (
            update(Bookmark)    #指定需要修改的数据库表
            .where(Bookmark.category_id == category_id)
            .values(category_id=None)
        )
        db.execute(statement)
        db.delete(category)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return True

# 查询属于当前用户的多个标签
#从请求的标签ID中，找出属于当前用户的标签
#目前只查询属于用户的标签，并没有单独完成"所有请求的标签都属于用户"
def get_owned_tags(
        db: Session,
        tag_ids: list[int],
        user_id: int
):
    if not tag_ids:
        return []
    statement = select(Tag).where(
        #标签ID在请求列表中
        Tag.id.in_(tag_ids),    #相当于SQL：WHERE id IN (1, 2, 3)
        Tag.user_id == user_id      #标签属于当前用户
    )
    tags = db.scalars(statement).all()
    return tags


# Read：查询属于当前用户的指定标签
def get_owned_tag(
        db: Session,
        tag_id: int,
        user_id: int
):
    statement = select(Tag).where(
        Tag.id == tag_id,
        Tag.user_id == user_id
    )
    tag = db.scalar(statement)
    return tag


# Create：创建标签
def create_tag(
        db:Session,
        user_id: int,
        name:str
):
    tag = Tag(
        name = name,
        user_id = user_id
    )
    db.add(tag)
    try:
        db.commit()
        db.refresh(tag)
    except Exception:
        db.rollback()
        raise
    return tag

# Read：查询当前用户的全部标签
def get_all_tags(
        db: Session,
        user_id: int
) -> list[Tag]:
    statement = select(Tag).where(
        Tag.user_id == user_id
    )
    statement = statement.order_by(
        Tag.id.asc()
    )
    tags = db.scalars(statement).all()
    return tags

#Update：修改当前用户指定标签的名称
def update_tag(
        db: Session,
        tag_id: int,
        user_id: int,
        name: str
):
    tag = get_owned_tag(
        db=db,
        tag_id=tag_id,
        user_id=user_id
    )
    if tag is None:
        return None
    tag.name = name
    try:
        db.commit()
        db.refresh(tag)
    except Exception:
        db.rollback()
        raise
    return tag


# Delete：删除当前用户指定的标签
def delete_tag(
        db: Session,
        tag_id: int,
        user_id: int
):
    # 查询标签，同时验证所有权
    tag = get_owned_tag(
        db=db,
        tag_id=tag_id,
        user_id=user_id
    )
    if tag is None:
        return False
    try:
        #清除该标签与所有收藏之间的关联
        #SQLAlchemy会自动删除bookmark_tags中对应的关联记录
        tag.bookmarks.clear()   #tag.bookmarks可以获取当前Tag所关联的全部Bookmark
        db.delete(tag)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return True


# Create：新增收藏
def create_bookmark(
        #db是一个Session实例，db相当于调用Session会话类的方法来执行管理数据库的操作
        db: Session,
        user_id: int,
        title: str,
        url: str,
        description: str | None = None,
        folder_id: int | None = None,
        category_id: int | None = None,
        tag_ids: list[int] | None = None
):
    # 检查 Folder 所有权
    folder = None
    if folder_id is not None:
        folder = get_owned_folder(
            db,
            folder_id,
            user_id
        )
        if folder is None:
            return None

    #检查 Category 所有权
    category = None
    if category_id is not None:
        category = get_owned_category(
            db,
            category_id,
            user_id
        )
        if category is None:
            return None

    # 检查 Tag 所有权
    #dict.fromkeys()避免客户端出现提交重复Tag ID(自动去重),导致关联表出现重复记录
    unique_tag_ids = list(dict.fromkeys(tag_ids or []))
    tags = get_owned_tags(
        db,
        unique_tag_ids,
        user_id
    )
    if len(tags) != len(unique_tag_ids):
        return None

    # 1. 创建 ORM 对象
    bookmark = Bookmark(
        title=title,
        url=url,
        description=description,
        user_id=user_id,
        folder = folder,
        category = category,
        tags = tags
    )
    # 2. 添加到 Session
    db.add(bookmark)
    try:
        # 3. 提交事务
        #内部先执行flush()，把内存里的对象变化翻译称SQL，commit让事务永久生效
        db.commit()
        #从数据库重新读取对象
        db.refresh(bookmark)
    except Exception:
        #如果操作失败，回滚事务
        db.rollback()
        raise
    return bookmark

# Read：查询当前用户的全部收藏
def get_all_bookmarks(
        db: Session,
        user_id: int,
        folder_id: int | None = None,
        category_id: int | None = None,
        tag_id: int | None = None,
        q: str | None = None,
        page: int = 1,
        limit: int = 10,
        sort_by: str = "id",
        order: str = "asc"
)-> tuple[list[Bookmark], int]:
    #相当于SELECT * FROM bookmarks，构造一条查询语句
    statement = select(Bookmark).where(
        Bookmark.user_id == user_id
    )
    #添加文件夹筛选
    #如果用户提供了文件夹ID，就增加一个数据库查询条件
    if folder_id is not None:
        statement = statement.where(
            Bookmark.folder_id == folder_id
        )
    #添加分类筛选
    if category_id is not None:
        statement = statement.where(
            Bookmark.category_id == category_id
        )
    #添加标签筛选
    #只返回"带有这个标签"的收藏
    if tag_id is not None:
        statement = statement.where(
            #.any()意思是Bookmark的tags集合里，至少存在一个标签满足Tag.id=tag_id
            Bookmark.tags.any(Tag.id == tag_id)
        )
    #db.scalars(statement)执行查询，提取ORM对象，.all()获取全部结果，返回列表

    # 关键词搜索：title / description / url
    if q and q.strip():
        keyword = f"%{q.strip()}%"  #任意位置包含Python
        statement = statement.where(
            #使用or_()搜索多个字段，多个 查询条件之间使用OR
            or_(
                Bookmark.title.ilike(keyword),  #ilike()忽略英文字母大小写
                Bookmark.description.ilike(keyword),
                Bookmark.url.ilike(keyword),
            )
        )

    count_statement = select(
        func.count()    #对应SQL中的SELECT COUNT(*)
    ).select_from(
        statement.subquery()    #将之前构造好的查询转换成一个子查询，已经包含了之前的筛选条件
    )
    total = db.scalar(count_statement) or 0

    # 1. 建立排序字段白名单
    sort_columns = {
        "id": Bookmark.id,
        "created_at": Bookmark.created_at,
        "title": Bookmark.title
    }
    # 2. 根据 sort_by 获取对应的 ORM 字段
    #例如相当于得到Bookmark.created_at
    sort_column = sort_columns[sort_by]
    # 3. 根据 order 确定排序方向
    if order == "asc":
        sort_expression = sort_column.asc()
    else:
        sort_expression = sort_column.desc()
    # 4. 执行动态排序
    if sort_by == "id":
        statement = statement.order_by(sort_expression)
    else:
        statement = statement.order_by(
            sort_expression,
            Bookmark.id.asc()
        )
    # 5. 计算分页偏移量
    skip = (page - 1) * limit
    # 6. 执行分页
    statement = statement.offset(skip).limit(limit)
    # 7. 执行数据库查询
    bookmarks = db.scalars(statement).all()
    #返回当前页数据和符合条件的总数量
    return bookmarks, total

# Read：根据 ID 查询当前用户的单条收藏
def get_bookmark_by_id(
        db: Session,
        bookmark_id: int,
        user_id: int
):
    #相当于SELECT * FROM bookmarks WHERE id= ? AND user_id = ?;
    statement = select(Bookmark).where(
        Bookmark.id == bookmark_id,
        Bookmark.user_id == user_id
    )
    bookmark = db.scalar(statement)
    return bookmark

# Update：修改当前用户的收藏
'''
通过这个 Session 查询得到的 bookmark，已经处于该 Session 的管理中。
SQLAlchemy 能跟踪它的属性变化，在 flush 时处理相应更新
'''
def update_bookmark(
        db: Session,
        bookmark_id: int,
        user_id: int,
        title: str,
        url: str,
        description: str | None = None,
        folder_id: int | None = None,
        category_id: int | None = None,
        tag_ids: list[int] | None = None
):

    # 1. 查询属于当前用户的书签
    bookmark = get_bookmark_by_id(
        db,
        bookmark_id,
        user_id
    )

    if bookmark is None:
        return None

    # 2.检查 Folder 所有权
    folder = None
    if folder_id is not None:
        folder = get_owned_folder(
            db,
            folder_id,
            user_id
        )
        if folder is None:
            return None

    #3.检查 Category 所有权
    category = None
    if category_id is not None:
        category = get_owned_category(
            db,
            category_id,
            user_id
        )
        if category is None:
            return None

    #4.检查 Tag 所有权
    # dict.fromkeys()避免客户端出现提交重复Tag ID(自动去重),导致关联表出现重复记录
    unique_tag_ids = list(dict.fromkeys(tag_ids or []))
    tags = get_owned_tags(
        db,
        unique_tag_ids,
        user_id
    )
    if len(tags) != len(unique_tag_ids):
        return None

    # 5.修改Bookmark基本属性
    bookmark.title = title
    bookmark.url = url
    bookmark.description = description
    #6.修改Bookmark关联关系
    bookmark.folder = folder
    bookmark.category = category
    bookmark.tags = tags
    #7.提交事务
    try:
        db.commit()
        db.refresh(bookmark)
    except Exception:
        db.rollback()
        raise
    return bookmark

# Delete：删除当前用户的收藏
def delete_bookmark(
        db: Session,
        bookmark_id: int,
        user_id: int
):
    # 1. 查询属于当前用户的书签
    bookmark = get_bookmark_by_id(
        db,
        bookmark_id,
        user_id
    )
    # 2. 判断是否存在
    if bookmark is None:
        return False
    try:
        db.delete(bookmark)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return True
