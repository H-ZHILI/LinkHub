
from datetime import timedelta

from security import (
    create_access_token,
    decode_access_token,
    verify_access_token
)


# 测试1：创建 Token

token = create_access_token({
    "sub": "1"
})

print("生成的 Token：", token)


# 测试2：解码 Token

payload = decode_access_token(token)

print("解码结果：", payload)


# 测试3：验证用户身份

user_data = verify_access_token(token)

print("用户 ID：", user_data["sub"])


# 测试4：测试过期 Token

expired_token = create_access_token(
    {"sub": "1"},
    expires_delta=timedelta(seconds=-1)
)

try:
    verify_access_token(expired_token)
except ValueError as e:
    print("过期测试：", e)


# 测试5：测试无效 Token

try:
    verify_access_token("invalid.token.value")
except ValueError as e:
    print("无效 Token 测试：", e)

# 测试6：篡改 Token 签名

parts = token.split(".")

parts[2] = ("A" if parts[2][0] != "A" else "B") + parts[2][1:]

tampered_token = ".".join(parts)

try:
    verify_access_token(tampered_token)
except ValueError as e:
    print("篡改 Token 测试：", e)

# 测试7：缺少 sub

token_without_sub = create_access_token({
    "username": "Tom"
})

try:
    verify_access_token(token_without_sub)
except ValueError as e:
    print("缺少用户身份测试：", e)

# 测试8：使用错误密钥验证 Token

import os

original_secret = os.environ["JWT_SECRET_KEY"]

try:
    os.environ["JWT_SECRET_KEY"] = "x" * 32

    verify_access_token(token)

except ValueError as e:
    print("错误密钥测试：", e)

finally:
    os.environ["JWT_SECRET_KEY"] = original_secret