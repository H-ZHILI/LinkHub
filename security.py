#提供密码哈希，密码验证。JWT签发和验证工具

from pwdlib import PasswordHash #创建密码哈希工具，生成和验证密码哈希

import os   #从环境变量读取JWT签名密钥
import jwt  #编码，签名和验证JWT
import hmac

from datetime import datetime, timezone, timedelta

# 1. 创建密码哈希工具
password_hash = PasswordHash.recommended()

# 2. 密码哈希函数
'''
负责接受用户输入的明文密码，调用Argon2进行哈希，返回哈希字符串
'''
def hash_password(password: str) -> str:
    return password_hash.hash(password)

# 3. 密码验证函数
#负责验证密码
def verify_password(
    plain_password: str, #用户当前输入的明文密码
    hashed_password: str #数据库中保存的密码哈希
) -> bool:
    return password_hash.verify(
        plain_password,
        hashed_password
    )

# 1. JWT 基础配置
ALGORITHM = "HS256" #Token使用的签名算法

ACCESS_TOKEN_EXPIRE_MINUTES = 30 #默认有效时间
MIN_JWT_SECRET_LENGTH = 32

def get_secret_key() -> str:
    """Return the required signing key without an unsafe fallback."""
    secret_key = os.getenv("JWT_SECRET_KEY", "").strip()
    if not secret_key:
        raise RuntimeError(
            "JWT_SECRET_KEY is required. Set it in the API process environment."
        )
    if len(secret_key) < MIN_JWT_SECRET_LENGTH:
        raise RuntimeError(
            f"JWT_SECRET_KEY must be at least {MIN_JWT_SECRET_LENGTH} characters."
        )
    return secret_key


def validate_runtime_configuration() -> None:
    """Fail startup early when the API cannot safely sign JWTs."""
    get_secret_key()

#这两个函数配合，让LinkHub修改密码后，旧Token即使还没过期，也无法继续访问需要登录的接口
#生成会话版本，接收数据库里的密码哈希，返回一共64个十六机制字符组成的字符串
def password_session_version(hashed_password: str) -> str:
    """从服务器密钥和当前密码哈希派生会话版本，不在 Token 中保存密码哈希。"""
    value = b"LinkHub password session v1\x00" + hashed_password.encode("utf-8")
    return hmac.digest(get_secret_key().encode("utf-8"), value, "sha256").hex()

#检查Token版本是否仍然有效，claim从JWT取出的pwdv，也就是签发Token时记录的版本
def matches_password_session_version(claim: object, hashed_password: str) -> bool:
    #先检查claim是不是ASCll字符串
    return isinstance(claim, str) and claim.isascii() and hmac.compare_digest(
        claim, password_session_version(hashed_password)
    )


# 2. 创建生成 JWT Token
#输入用户身份信息，生成JWT字符串
def create_access_token(
    data: dict,
    expires_delta: timedelta | None = None
) -> str:
    """
    根据用户数据创建 JWT Token
    """

    to_encode = data.copy()

    if expires_delta is None:
        expires_delta = timedelta(
            minutes=ACCESS_TOKEN_EXPIRE_MINUTES
        )

    expire = datetime.now(timezone.utc) + expires_delta

    to_encode.update({
        "exp": expire
    })

    encoded_jwt = jwt.encode(
        to_encode,  #要放入Token的身份，过期时间
        get_secret_key(),   #获取服务器用于签名的密钥
        algorithm=ALGORITHM #指定签名算法，你当前使用HS256
    )

    return encoded_jwt


# 3. 解码并验证 JWT Token，这份JWT签名，有效期是否通过验证
#输入JWT字符串，输出Payload字典
def decode_access_token(token: str) -> dict:
    """
    验证 Token 签名，有效期，格式算法，返回 Payload
    """

    try:
        payload = jwt.decode(
            token, #客户端发来JWT字符串
            get_secret_key(), #服务器密钥
            algorithms=[ALGORITHM], #签名算法
            options={"require": ["exp"]},
        )

        return payload #含有sub和exp的字典

    except jwt.ExpiredSignatureError as exc:
        raise ValueError("Token 已过期") from exc

    except jwt.InvalidTokenError as exc:
        raise ValueError("Token 无效") from exc


# 4. 验证 Token 中的用户身份信息，验证后的数据是否包含符合要求的身份字段
#输入JWT字符串，输出Payload字典
def verify_access_token(token: str) -> dict:
    """
    验证 Token 是否包含有效的用户身份标识
    也就是检查sub是不是非空字符串
    最后传入get_current_user把"3"转成整数3，去数据库查找对应的用户，并检查账户是否启用
    """

    payload = decode_access_token(token)

    subject = payload.get("sub")

    if not isinstance(subject, str) or not subject:
        raise ValueError("Token 缺少有效的用户身份信息")

    return payload #含有sub和exp的字典
