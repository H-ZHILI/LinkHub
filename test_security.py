import secrets

from security import hash_password, verify_password


# 测试1：生成密码哈希
password = secrets.token_urlsafe(18)

hashed = hash_password(password)

print("原始密码:", password)
print("密码哈希:", hashed)


# 测试2：验证正确密码
result1 = verify_password(password, hashed)

print("正确密码验证:", result1)


# 测试3：验证错误密码
result2 = verify_password("WrongPassword", hashed)

print("错误密码验证:", result2)


# 测试4：相同密码再次哈希
hashed2 = hash_password(password)

print("第二次哈希:", hashed2)
print("两次哈希是否相同:", hashed == hashed2)
