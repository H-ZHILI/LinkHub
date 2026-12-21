from fastapi import (
    FastAPI,
    Request,
    HTTPException,#HTTPException 就是用来向客户端返回 HTTP 错误响应的。
    Depends,#Depends告诉FastAPI这个参数不要从请求里取，而是先调用我指定的函数，把返回值注入进来
#Depends并不负责执行 CRUD，它负责为 FastAPI 路由提供数据库 Session。
    status,
    Query,#声明从URL查询参数取值
    Path
)
#定义请求数据结构，pydantic是python数据校验库
from pydantic import (
    BaseModel,
    AnyHttpUrl,
    TypeAdapter,
    ValidationError,  #继承 BaseModel 后，你定义的类就具有了数据验证、类型检查、数据解析和序列化等能力。
    ConfigDict,
    Field,  #添加字段长度约束
    field_validator
)

#Depends告诉FastAPI这个参数不要从请求里取，而是先调用我指定的函数，把返回值注入进来
#Depends并不负责执行 CRUD，它负责为 FastAPI 路由提供数据库 Session。
from sqlalchemy.orm import Session
from sqlalchemy.sql.functions import current_user

from orm_db import get_db

from crud import (
    create_bookmark,
    get_all_bookmarks,
    get_bookmark_by_id,
    update_bookmark,
    delete_bookmark,
    create_folder,
    get_all_folders,
    get_owned_folder,
    update_folder,
    delete_folder,
    create_category,
    get_all_categories,
    get_owned_category,
    update_category,
    delete_category,
    create_tag,
    get_all_tags,
    get_owned_tag,
    update_tag,
    delete_tag,
)

from auth import get_current_user #获得经过认证的当前用户
from models import User

#解析登录表单中的用户名和密码
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select

from security import (
    hash_password,
    verify_password,
    create_access_token,
    password_session_version,
    validate_runtime_configuration,
)

from datetime import datetime

from sqlalchemy.exc import (
    IntegrityError,
    SQLAlchemyError #在数据库操作失败时捕获SQLAlchemy异常并回滚事务
)
#Literal是python类型标注工具，可以限制白能量只能取指定的几个值
from typing import Literal

from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
import re
from contextlib import asynccontextmanager

#描述接口向客户端返回哪些字段
class BookmarkResponse(BaseModel):
    #它允许 Pydantic 直接读取 SQLAlchemy ORM 对象的属性，而不只是从字典读取
    # 并将其转换为可以返回给客户端的 JSON 数据
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    url: str
    description: str | None
    created_at: str
    # 关联文件夹 ID
    folder_id: int | None = None
    # 关联分类 ID
    category_id: int | None = None
    # 关联的所有标签 ID
    tag_ids: list[int] = Field(default_factory=list)

class BookmarkPageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    #一个页面可能包含多个Bookmark，每个Bookmark都遵循BookmarkResponse数据结构
    items: list[BookmarkResponse]   #items是列表，每个元素必须符合BookmarkResponse
    total: int
    page: int
    limit: int
    total_pages: int
    has_next: bool
    has_previous: bool

#主要用于定义和验证客户端提交的数据
#输入符合规则就返回一个模型对象，不符合抛出ValidationError，不返回对象
_bookmark_url_validator = TypeAdapter(AnyHttpUrl)


class BookmarkInput(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    url: str
    description: str | None = None
    folder_id: int | None = None    #指定所属文件夹
    category_id: int | None = None  #指定所属分类
    #Field(default_factory=list)每次创建模型实例时，调用一次list，生成一个新的空列表作为默认值
    tag_ids: list[int] = Field(default_factory=list) #指定关联的多个标签

    #BookmarkInput字段验证器，新增或编辑收藏，FastAPI会先用这个模型处理请求体
    #标题去掉首尾空白再检查长度，网址去掉收首尾空白再检查是否符合HTTP或HTTPS URL格式

    #告诉Pydantic把这个函数登记为title字段的验证器，并在检查字段类型和长度之前调用它
    @field_validator("title", mode="before")
    #把函数设为类方法，调用时，第一个参数cls会指向BookmarkInput类，value是收到的标题值
    @classmethod
    #装饰器的应用顺序是从下往上，Pydantic先自动调用strip_title()，才检查是否符合标题长度要求
    def strip_title(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("url")
    @classmethod
    def validate_bookmark_url(cls, value):
        url = value.strip()
        try:
            _bookmark_url_validator.validate_python(url)
        except ValidationError:
            raise ValueError("Enter a valid HTTP or HTTPS URL") from None
        return url


# Folder 创建与修改请求模型
class FolderInput(BaseModel):
    name: str = Field(
        min_length=1,
        max_length=100
    )
# Folder 响应模型
class FolderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    created_at: datetime

class CategoryInput(BaseModel):
    name: str = Field(
        min_length=1,
        max_length=100
    )

class CategoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    created_at: datetime

class TagInput(BaseModel):
    name: str = Field(
        min_length=1,
        max_length=100
    )

class TagResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    created_at: datetime

# 当前前端使用常见邮箱地址形式，不依赖额外的邮箱验证包。
#后端的邮箱格式校验器，Pydantic调用函数检查邮箱，格式符合则返回原字符串
_email_pattern = re.compile(
    r"[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*"
    r"@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+"
    r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
)
def validate_email_address(value: str | None) -> str | None:
    if value is None:
        return None
    if len(value.split("@", 1)[0]) > 64 or not _email_pattern.fullmatch(value):
        raise ValueError("Enter a valid email address")
    return value


# 用户注册请求模型
class UserRegister(BaseModel):

    username: str = Field(
        min_length=3,
        max_length=50
    )

    email: str = Field(
        min_length=5,
        max_length=255
    )

    password: str = Field(
        min_length=8,
        max_length=128
    )

    @field_validator("email", mode="before")
    @classmethod
    def strip_email(cls, value):
        return value.strip() if isinstance(value, str) else value

    _validate_email = field_validator("email")(validate_email_address)


# 用户资料更新请求模型
class UserUpdate(BaseModel):
    # 禁止提交未定义的字段
    model_config = ConfigDict(extra="forbid")
    # 用户名：可选，长度3-50
    username: str | None = Field(
        default=None,
        min_length=3,
        max_length=50
    )
    # 邮箱：可选，长度5-255
    email: str | None = Field(
        default=None,
        min_length=5,
        max_length=255
    )
    #Pydantic字段验证器，会在检查用户名和邮箱长度之前，去除两个字段开头结尾的空白
    #field_validator自定义数据验证
    @field_validator("username", "email", mode="before")
    @classmethod
    def strip_text(cls, value):
        if isinstance(value, str):
            return value.strip()
        return value

    _validate_email = field_validator("email")(validate_email_address)


# 用户修改密码请求模型
class PasswordChange(BaseModel):
    # 禁止客户端提交未定义的字段
    model_config = ConfigDict(extra="forbid")
    # 当前密码
    current_password: str = Field(
        min_length=1,
        max_length=128
    )
    # 新密码
    new_password: str = Field(
        min_length=8,
        max_length=128
    )

# 用户注册响应模型
class UserResponse(BaseModel):

    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    email: str
    is_active: bool
    created_at: datetime

# 用户登录响应模型
class Token(BaseModel):

    access_token: str
    token_type: str

#创建FastAPI 应用实例   FastAPI是类，app是通过这个类创建的实例
#API的标题，描述，版本文本
@asynccontextmanager
async def lifespan(_app: FastAPI):
    # 启动时即检查密钥，避免服务看似启动成功但首次认证才失败。
    validate_runtime_configuration()
    yield


app = FastAPI(
    title="LinkHub API",
    description="Personal Knowledge Management Platform",
    version="0.1.0",
    lifespan=lifespan,
)

#配置跨域访问，CORS中间件会按配置告诉浏览器哪些前端来源可以读取API响应
app.add_middleware(
    CORSMiddleware, #FastAPI提供的跨域中间件
    allow_origins=[ #允许哪些前端地址访问
        "http://localhost:5500",
        "http://127.0.0.1:5500"
    ],
    allow_credentials=False,    #是否允许跨域凭据
    allow_methods=["*"],    #允许哪些HTTP请求方法
    allow_headers=["*"],    #允许哪些HTTP请求头
)

#告诉FastAPI：请求参数或请求体校验失败并产生RequestValidationError时，调用下面函数
@app.exception_handler(RequestValidationError)
async def handle_request_validation_error(request: Request, error: RequestValidationError):
    # 保留字段定位和错误描述，但不发送原始请求内容或校验上下文。
    details = [    #错误类型，错误位置，错误描述
        {"type": issue["type"], "loc": issue["loc"], "msg": issue["msg"]}
        for issue in error.errors() #返回一组错误
    ]
    return JSONResponse(status_code=422, content={"detail": details})


# Health Check：检查后端服务是否正常运行
@app.get("/health", tags=["Health"])
def health_check():
    return {
        "status": "ok"
    }

#Read:获取当前用户的全部收藏
@app.get(
    "/api/bookmarks",
    #这个接口成功返回时，应该按照 BookmarkResponse 规定的结构处理和验证响应数据。
    #FastAPI 会使用 BookmarkResponse 对返回的 ORM 对象进行验证和序列化。
    response_model=BookmarkPageResponse
)
#Query(default=None)告诉FastAPI这个参数来自URL查询参数，不是JSON请求体
#URL是完整的地址，包括请求路径+查询参数
def read_bookmarks(
    db: Session = Depends(get_db),   #FastAPI自动获取Session
    current_user: User = Depends(get_current_user),
    folder_id: int | None = Query(default=None,ge=1),   #不传默认None,如果传了参数必须>=1
    category_id: int | None = Query(default=None,ge=1),
    tag_id: int | None = Query(default=None,ge=1),
    q: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le = 100),#每页最多100条收藏
    sort_by: Literal["id", "created_at", "title"] = Query(default="id"),
    order: Literal["asc", "desc"] = Query(default="asc")
):
    bookmarks, total =  get_all_bookmarks(
        db=db,#将Session传递CRUD函数，只擦汗寻当前用户的收藏
        user_id=current_user.id,
        folder_id=folder_id,
        category_id=category_id,
        tag_id=tag_id,
        q=q,
        page = page,
        limit= limit,
        sort_by=sort_by,
        order=order
    )
    #计算total_pages
    total_pages = (total + limit - 1) // limit
    #计算has_next 和 has_previous
    has_next = page < total_pages
    has_previous = page > 1

    return BookmarkPageResponse(
        items=bookmarks,
        total=total,
        page=page,
        limit=limit,
        total_pages=total_pages,
        has_next=has_next,
        has_previous=has_previous
    )

#Read:根据ID获取当前用户的收藏
@app.get(
    "/api/bookmarks/{bookmark_id}",
    response_model=BookmarkResponse
)
def read_bookmark(
    bookmark_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    bookmark = get_bookmark_by_id(db, bookmark_id,current_user.id)

    if bookmark is None:
        raise HTTPException(
            status_code=404,
            detail="Bookmark not found"
        )

    return bookmark

#Create:创建收藏
@app.post(
    path="/api/bookmarks",
    response_model=BookmarkResponse,
    status_code=201
)
def create_new_bookmark(
    bookmark: BookmarkInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 调用 CRUD 层创建收藏
    new_bookmark = create_bookmark(
        db=db,
        #客户端可以修改JSON，如果允许客户端自行指定user_id，就可能以其他用户身份创建数据
        user_id=current_user.id,
        title=bookmark.title,
        url=bookmark.url,
        description=bookmark.description,
        folder_id=bookmark.folder_id,
        category_id=bookmark.category_id,
        tag_ids=bookmark.tag_ids
    )
    # 关联资源不存在，或者不属于当前用户
    if new_bookmark is None:
        raise HTTPException(
            status_code=404,
            detail="One or more associated resources were not found"
        )
    return new_bookmark

#Update: 修改收藏
@app.put(
    "/api/bookmarks/{bookmark_id}",
    response_model=BookmarkResponse
)
def edit_bookmark(
    bookmark_id: int,
    bookmark: BookmarkInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    result = update_bookmark(
        db=db,
        bookmark_id=bookmark_id,
        user_id=current_user.id,
        title=bookmark.title,
        url=bookmark.url,
        description=bookmark.description,
        folder_id=bookmark.folder_id,
        category_id=bookmark.category_id,
        tag_ids=bookmark.tag_ids
    )
    if result is None:
        raise HTTPException(
            status_code=404,
            detail="Bookmark not found"
        )
    return result

#Delete:删除收藏
@app.delete("/api/bookmarks/{bookmark_id}")
def remove_bookmark(
    bookmark_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    success = delete_bookmark(db, bookmark_id,current_user.id)

    if not success:
        raise HTTPException(
            status_code=404,
            detail="Bookmark not found"
        )

    return {
        "message": "Bookmark deleted successfully",
        "id": bookmark_id
    }


# Create: 创建文件夹
@app.post(
    "/api/folders",
    response_model=FolderResponse,
    status_code=status.HTTP_201_CREATED
)
def create_new_folder(
    folder: FolderInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return create_folder(
        db=db,
        user_id=current_user.id,
        name=folder.name
    )

# Read：查询当前用户的全部文件夹
@app.get(
    "/api/folders",
    response_model=list[FolderResponse]
)
def read_folders(
        db: Session = Depends(get_db),
        #FastAPI通过JWT认证获得当前用户
        current_user: User = Depends(get_current_user)
):
    return get_all_folders(
        db=db,
        user_id=current_user.id
    )

# Read：根据 ID 查询当前用户的指定文件夹
@app.get(
    "/api/folders/{folder_id}",
    response_model=FolderResponse
)
def read_folder(
        #...表示必填，必须>=1,否则返回422
        folder_id: int = Path(..., ge=1),
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user)
):
    folder = get_owned_folder(
        db=db,
        folder_id=folder_id,
        user_id=current_user.id
    )
    if folder is None:
        raise HTTPException(
            status_code=404,
            detail="Folder not found"
        )
    return folder


# Update：修改当前用户指定文件夹的名称
@app.put(
    "/api/folders/{folder_id}",
    response_model=FolderResponse
)
def edit_folder(
        folder: FolderInput,
        folder_id: int = Path(..., ge=1),
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user)
):
    result = update_folder(
        db=db,
        folder_id=folder_id,
        user_id=current_user.id,
        name=folder.name
    )
    if result is None:
        raise HTTPException(
            status_code=404,
            detail="Folder not found"
        )
    return result


# Delete：删除当前用户指定的文件夹
@app.delete("/api/folders/{folder_id}")
def remove_folder(
    folder_id: int = Path(..., ge=1),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 调用 CRUD 层删除文件夹
    success = delete_folder(
        db=db,
        folder_id=folder_id,
        user_id=current_user.id
    )
    # 文件夹不存在，或者不属于当前用户
    if not success:
        raise HTTPException(
            status_code=404,
            detail="Folder not found"
        )
    return {
        "message": "Folder deleted successfully",
        "id": folder_id
    }


# Create：创建分类
@app.post(
    "/api/categories",
    response_model=CategoryResponse,
    status_code=status.HTTP_201_CREATED
)
def create_new_category(
        category: CategoryInput,
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user)
):
    return create_category(
        db=db,
        user_id=current_user.id,
        name=category.name
    )

# Read：查询当前用户的全部分类
@app.get(
    "/api/categories",
    response_model=list[CategoryResponse]
)
def read_categories(
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user)
):
    return get_all_categories(
        db=db,
        user_id=current_user.id
    )

# Read: 根据 ID 查询当前用户的指定分类
@app.get(
    "/api/categories/{category_id}",
    response_model=CategoryResponse
)
def read_category(
        category_id: int = Path(..., ge=1),
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user)
):
    category = get_owned_category(
        db=db,
        category_id=category_id,
        user_id=current_user.id
    )
    if category is None:
        raise HTTPException(
            status_code=404,
            detail="Category not found"
        )
    return category

# Update：修改当前用户指定分类的名称
@app.put(
    "/api/categories/{category_id}",
    response_model=CategoryResponse
)
def edit_category(
        category: CategoryInput,
        category_id: int = Path(..., ge=1),
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user)
):
    result = update_category(
        db=db,
        category_id=category_id,
        user_id=current_user.id,
        name=category.name
    )
    if result is None:
        raise HTTPException(
            status_code=404,
            detail="Category not found"
        )
    return result

# Delete：删除当前用户指定的分类
@app.delete("/api/categories/{category_id}")
def remove_category(
        category_id: int = Path(..., ge=1),
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user)
):
    # 调用 CRUD 层删除分类
    success = delete_category(
        db=db,
        category_id=category_id,
        user_id=current_user.id
    )
    # 分类不存在，或者不属于当前用户
    if not success:
        raise HTTPException(
            status_code=404,
            detail="Category not found"
        )
    return {
        "message": "Category deleted successfully",
        "id": category_id
    }

# Create：创建标签
@app.post(
    "/api/tags",
    response_model=TagResponse,
    status_code=status.HTTP_201_CREATED
)
def create_new_tag(
        tag: TagInput,
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user)
):
    return create_tag(
        db=db,
        user_id=current_user.id,
        name=tag.name
    )

# Read：查询当前用户的全部标签
@app.get(
    "/api/tags",
    #一次请求可能返回多个标签，每个标签都必须符合TagResponse的数据结构
    response_model=list[TagResponse]
)
def read_tags(
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user)
):
    return get_all_tags(
        db=db,
        user_id=current_user.id
    )

# Read：根据 ID 查询当前用户的指定标签
@app.get(
    "/api/tags/{tag_id}",
    response_model=TagResponse
)
def read_tag(
        tag_id: int = Path(..., ge=1),
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user)
):
    tag = get_owned_tag(
        db=db,
        tag_id=tag_id,
        user_id=current_user.id
    )
    if tag is None:
        raise HTTPException(
            status_code=404,
            detail="Tag not found"
        )
    return tag


# Update：修改当前用户指定标签的名称
@app.put(
    "/api/tags/{tag_id}",
    response_model=TagResponse
)
def edit_tag(
        tag: TagInput,
        tag_id: int = Path(..., ge=1),
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user)
):
    result = update_tag(
        db=db,
        tag_id=tag_id,
        user_id=current_user.id,
        name=tag.name
    )
    if result is None:
        raise HTTPException(
            status_code=404,
            detail="Tag not found"
        )
    return result


# Delete：删除当前用户指定的标签
@app.delete("/api/tags/{tag_id}")
def remove_tag(
        tag_id: int = Path(..., ge=1),
        db: Session = Depends(get_db),
        current_user: User = Depends(get_current_user)
):
    success = delete_tag(
        db=db,
        tag_id=tag_id,
        user_id=current_user.id
    )
    if not success:
        raise HTTPException(
            status_code=404,
            detail="Tag not found"
        )
    return {
        "message": "Tag deleted successfully",
        "id": tag_id
    }


# 用户注册接口
@app.post(
    "/api/auth/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED
)
def register_user(
    user_data: UserRegister,
    db: Session = Depends(get_db)
):
    # 1. 检查用户名或邮箱是否已经存在
    existing_user = db.scalar(
        select(User).where(
            (User.username == user_data.username) |
            (User.email == user_data.email)
        )
    )
    if existing_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username or email already registered"
        )
    # 2. 对用户密码进行哈希
    hashed_password = hash_password(user_data.password)
    # 3. 创建 User 对象
    new_user = User(
        username=user_data.username,
        email=user_data.email,
        hashed_password=hashed_password,
        is_active=True
    )
    # 4. 保存到数据库
    db.add(new_user)#将新对象添加到Session等待写入
    try:
        db.commit()
        db.refresh(new_user)#从数据库重新读取对象，获取数据库生成的字段

    except IntegrityError:
        db.rollback()

        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username or email already registered"
        )
    # 5. 返回用户信息
    return new_user


# 用户登录接口
@app.post(
    "/api/auth/login",
    response_model=Token
)
def login_for_access_token(
    #OAuth2PasswordRequestForm用于接收用户名和密码，接收登录表单
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db)
):
    # 1. 根据用户名查询用户
    user = db.scalar(
        select(User).where(
            User.username == form_data.username
        )
    )
    # 2. 验证用户是否存在，以及密码是否正确
    if user is None or not verify_password(
        form_data.password,
        user.hashed_password
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"}
        )
    # 3. 检查用户是否被禁用
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Inactive user"
        )
    # 4. 创建 JWT Token
    access_token = create_access_token({
        "sub": str(user.id),
        "pwdv": password_session_version(user.hashed_password)
    })
    # 5. 返回 Token
    return {
        "access_token": access_token,
        "token_type": "bearer"
    }


#获取当前用户接口
#客户端提供 JWT，服务器验证身份，然后返回当前用户的信息
@app.get("/api/auth/me",
         response_model=UserResponse)
def get_me(
    #FastAPI会自动执行整个依赖链
    #get_current_user() → oauth2_scheme + get_db()
    #注意写的是函数名，没有括号。你把函数交给 FastAPI，由它在处理请求时调用，而不是在定义路由时立即执行。
    current_user: User = Depends(get_current_user)
):
    #直接返回当前用户对象
    #FastAPI会使用UserResponse进行数据验证和序列化
    return current_user

# 更新当前登录用户的个人资料
@app.patch(
    "/api/auth/me",
    response_model=UserResponse
)
def update_me(
    user_data: UserUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 只提取客户端实际提交的字段
    update_data = user_data.model_dump(
        exclude_unset=True  #排除的是没传的字段
    )
    # 不允许提交空数据
    if not update_data:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one field must be provided"
        )
    # 不允许将用户名或邮箱设置为 null
    for field, value in update_data.items():
        if value is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{field} cannot be null"
            )
        # 检查其他用户是否已经使用该用户名或邮箱
        existing_user = db.scalar(
            select(User).where(
                #假设field值为username，gettattr得到User.username
                getattr(User, field) == value,
                User.id != current_user.id
            )
        )
        if existing_user is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{field} already registered"
            )
    try:
        # 更新当前用户提交的字段,把提交的值设置到当前用户对象上
        for field, value in update_data.items():
            #根据字符串指定要修改的属性
            setattr(current_user, field, value)
        # 提交数据库事务
        db.commit()
        # 从数据库刷新用户对象
        db.refresh(current_user)
    except IntegrityError:
        # 数据库操作失败时回滚
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username or email already registered"
        )
    # 返回更新后的用户资料
    return current_user


# 修改当前登录用户的密码
@app.patch("/api/auth/me/password")
def change_my_password(
    password_data: PasswordChange,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 1. 验证当前密码是否正确
    if not verify_password(
        password_data.current_password,
        current_user.hashed_password
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect"
        )
    # 2. 检查新密码是否与当前密码相同
    if password_data.new_password == password_data.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from current password"
        )
    try:
        # 3. 对新密码进行哈希
        new_hashed_password = hash_password(
            password_data.new_password
        )
        # 4. 更新当前用户的密码哈希
        current_user.hashed_password = new_hashed_password
        # 5. 提交数据库事务
        db.commit()
    except SQLAlchemyError as exc:
        # 数据库操作失败，回滚事务
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Password update failed"
        ) from exc
    # 6. 返回修改成功信息
    return {
        "message": "Password updated successfully."
    }

# Docker layer cache test
