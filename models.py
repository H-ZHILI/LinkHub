#主要是只定义表的结构，未进行表的修改，将Pyhton的类与对象映射至数据库的表与记录,通过改变Python的对象进而改变数据库的记录

#告诉 SQLAlchemy，我们的数据库有哪些数据表，每张表有哪些字段，以及字段具有什么属性。

from sqlalchemy import (
    Integer,
    Index,
    Text,
    func,   #func调用数据库函数
    ForeignKey, #ForeignKey建立数据库层面的外键约束
    Column, #定义数据表中的列
    Table   #直接定义SQLAlchemy Core 数据表
)
#SQLAlchemy2.0声明式基类；类型声明告诉SQLAlchemy和IDE这是什么数据类型；列配置，告诉数据库这一列的类型约束默认值
from sqlalchemy.orm import (
    DeclarativeBase,
    Mapped,
    mapped_column,
    relationship,   #建立Python ORM对象之间的关联
)

from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    String,
)

#创建ORM基础类，继承SQLAlchemy的DeclarativeBase
'''
因为 SQLAlchemy 必须知道：哪些 Python 类是数据库模型，哪些类需要映射成数据库表。
继承 Base 的类就会被 SQLAlchemy 纳入 ORM 的模型管理。
'''
class Base(DeclarativeBase):
    pass

# Bookmark 和 Tag 的多对多中间关联表
bookmark_tags = Table(
    "bookmark_tags",    #数据库中这张表的名称
    Base.metadata,      #将表结构注册到SQLAlchemy的元数据集合中

    Column(
        "bookmark_id",  #创建bookmark_id字段
        Integer,    #数据类型为Integer
        ForeignKey("bookmarks.id"), #外键指向bookmarks.id
        primary_key=True    #该字段参与联合主键
    ),

    Column(
        "tag_id",   #创建tag_id字段
        Integer,    #数据类型
        ForeignKey("tags.id"),  #外键指向tags.id
        primary_key=True    #该字段也参与联合主键
    )
)

#定义Bookmark数据库模型,Bookmark是一个ORM模型
class Bookmark(Base):   #Bookmark是Python类的名称,继承Base才成为映射到Bookmarks表的具体模型
    #SQLAlchemy通过__tablename__知道这个类应该映射到哪张数据表
    __tablename__ = "bookmarks"     #bookmarks是SQLite数据库中的表名
    #保留SQLite AUTOINCREMENT， 删除记录后不服用id
    #它等价于直接写SQL时的：id INTEGER PRIMARY KEY AUTOINCREMENT
    __table_args__ = (
        Index("ix_bookmarks_user_id", "user_id"),
        Index("ix_bookmarks_user_folder", "user_id", "folder_id"),
        Index("ix_bookmarks_user_category", "user_id", "category_id"),
        {"sqlite_autoincrement": True}, #让SQLite建表时，为符合条件的整数主键使用AUTOINCREMENT
    )

#定义数据库字段
    #ID：主键，自动题赠，Mapped[int]表示这个属性映射为整数类型
    id : Mapped[int] = mapped_column(
        Integer,
        primary_key=True,   #将其设为主键
        autoincrement=True, #允许 数据库自动生成ID
    )
    #收藏标题
    title : Mapped[str] = mapped_column(
        #数据库类型Text
        Text,
        #显式声明不能为NULL
        nullable=False
    )
    #收藏网址
    url: Mapped[str] = mapped_column(
        Text,
        nullable=False
    )
    # 收藏描述，可以为空
    description: Mapped[str | None] = mapped_column(
        Text,
        # 数据库允许NULL
        nullable=True
    )
    # 创建时间，由数据库自动生成
    created_at: Mapped[str] = mapped_column(
        Text,
        #这一列的默认值是CURRENT_TIMESTAMP(当前时间戳),插入时如果没给值，由数据库自己填,只在INSERT时生效
        server_default=func.current_timestamp()
    )

    # 所属用户ID：外键，关联 users 表的 id
    user_id: Mapped[int] = mapped_column(
        # Bookmark表中的user_id字段必须关联数据库Users表中的id字段
        ForeignKey("users.id"), #外键指向users.id
        nullable=False
    )

    # 所属文件夹ID，可以为空
    folder_id: Mapped[int | None] = mapped_column(
        ForeignKey("folders.id"),
        nullable=True
    )

    # 所属分类ID，可以为空
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("categories.id"),
        nullable=True
    )

    # 所属用户：ORM关系
    #能够通过一条书签找到所属用户
    user: Mapped["User"] = relationship(
        back_populates="bookmarks"
    )

    # 所属文件夹
    folder: Mapped["Folder | None"] = relationship(
        back_populates="bookmarks"
    )

    # 所属分类
    category: Mapped["Category | None"] = relationship(
        back_populates="bookmarks"
    )

    # 收藏对应的所有标签
    tags: Mapped[list["Tag"]] = relationship(
        #告诉SQLAlchemy，Bookmark和Tag多对多关系需要通过bookmark——tags中间表实现
        secondary=bookmark_tags,
        #表示Tag模型中也需要有一个对应的bookmarks属性
        back_populates="bookmarks"
    )
    '''
    self.tags：获取当前 Bookmark 关联的所有 Tag 对象。
    tag.id：提取每个 Tag 的 ID。
    sorted()：对 ID 排序，保证返回结果稳定。
    '''
    @property   #将一个方法变成可以像普通属性一样访问的内容
    def tag_ids(self) -> list[int]:
        return sorted(tag.id for tag in self.tags)

# 文件夹数据库模型
class Folder(Base):
    __tablename__ = "folders"
    # 文件夹ID
    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        autoincrement=True
    )
    # 文件夹名称
    name: Mapped[str] = mapped_column(
        String(100),
        nullable=False
    )
    # 所属用户ID
    #不同用户创建文件夹名词相同，单分别属于不同用户，所以Folder需要用户ID
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"),
        nullable=False
    )
    # 创建时间
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.current_timestamp(),
        nullable=False
    )
    # 所属用户
    user: Mapped["User"] = relationship(
        back_populates="folders"
    )
    # 文件夹包含的书签
    bookmarks: Mapped[list["Bookmark"]] = relationship(
        back_populates="folder"
    )

# 分类数据库模型
class Category(Base):
    __tablename__ = "categories"
    # 分类ID
    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        autoincrement=True
    )
    # 分类名称
    name: Mapped[str] = mapped_column(
        String(100),
        nullable=False
    )
    # 所属用户ID
    #不同用户创建分类名词可能相同，实际上是两条独立记录，所以需要用户ID
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"),
        nullable=False
    )
    # 创建时间
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.current_timestamp(),
        nullable=False
    )
    # 所属用户
    user: Mapped["User"] = relationship(
        back_populates="categories"
    )
    # 分类包含的书签
    bookmarks: Mapped[list["Bookmark"]] = relationship(
        back_populates="category"
    )

# 标签数据库模型
class Tag(Base):
    __tablename__ = "tags"
    # 标签ID
    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        autoincrement=True
    )
    # 标签名称
    name: Mapped[str] = mapped_column(
        String(100),
        nullable=False
    )
    # 所属用户ID
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"),
        nullable=False
    )
    # 创建时间
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.current_timestamp(),
        nullable=False
    )
    # 所属用户
    user: Mapped["User"] = relationship(
        back_populates="tags"
    )
    # 使用该标签的所有收藏
    bookmarks: Mapped[list["Bookmark"]] = relationship(
        secondary=bookmark_tags,
        back_populates="tags"
    )

# 用户数据库模型
class User(Base):
    __tablename__ = "users"
    # 用户 ID：主键，自动增长
    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        autoincrement=True
    )
    # 用户名：唯一，不能为空
    username: Mapped[str] = mapped_column(
        String(50),
        unique=True,    #保证用户名和邮箱不能重复
        nullable=False  #保证这些字段不能为NULL
    )
    # 邮箱：唯一，不能为空
    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        nullable=False
    )
    # 密码哈希：不能保存明文密码
    hashed_password: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )
    # 用户状态：默认启用
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        #当ORM创建用户没有指定is_active时，SQLAlchemy会自动使用True
        default=True,#SQLAlchemy提供python端默认值
        nullable=False
    )
    # 注册时间：数据库自动生成
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.current_timestamp(),#数据库自动生成注册时间
        nullable=False
    )
    # 用户拥有的所有书签
    #可以通过user.bookmarks获得该用户的全部书签
    bookmarks: Mapped[list["Bookmark"]] = relationship(
        back_populates="user"
    )
    # 用户拥有的所有文件夹
    folders: Mapped[list["Folder"]] = relationship(
        back_populates="user"
    )
    # 用户拥有的所有分类
    categories: Mapped[list["Category"]] = relationship(
        back_populates="user"
    )
    # 用户拥有的所有标签
    tags: Mapped[list["Tag"]] = relationship(
        back_populates="user"
    )