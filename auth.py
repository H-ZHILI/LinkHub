#把Token验证变成当前用户依赖

from fastapi import Depends, HTTPException, status
#从请求头提取Bearer Token，声明认证方式
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from orm_db import get_db
from models import User
#验证JWT及身份字段
from security import matches_password_session_version, verify_access_token


# 1.OAuth2PasswordBearer提取Token
oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl="/api/auth/login"
)


# 2. 获取当前登录用户

def get_current_user(
    #FastAPI自动执行oauth2_scheme，从HTTP请求头提取Token，然后把结果传递给函数
    token: str = Depends(oauth2_scheme),
    #FastAPI自动创建数据库Session并传递给当前函数
    db: Session = Depends(get_db)
) -> User:

    # 定义统一的身份验证失败响应
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"}
    )

    # 验证 Token
    try:
        payload = verify_access_token(token)

        # 获取 Token 中的用户 ID
        user_id = int(payload["sub"])

    except (ValueError, KeyError, TypeError):
        raise credentials_exception

    # 根据用户 ID 查询数据库
    #SQLAlchemy ORM主键查询，相当于SELECT * FROM users WHERE id = user_id
    #如果找到用户，就返回User对象，找不到拒绝访问
    user = db.get(User, user_id)

    # 用户不存在
    if user is None:
        raise credentials_exception

    # 用户已经被禁用
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Inactive user"
        )

    # 改密后已有 Token 仍可验证签名，但其会话版本已失效。
    if not matches_password_session_version(payload.get("pwdv"), user.hashed_password):
        raise credentials_exception

    # 返回当前用户 ORM 对象
    return user
