#使用Python 3.13精简基础镜像
FROM python:3.13-slim
#容器工作目录设为/app
WORKDIR /app
#不生产.pyc字节码缓存，pythondontwritebytecode
ENV PYTHONDONTWRITEBYTECODE=1
#禁用Python输出缓存，日志实时输出，pythonunbuffered
ENV PYTHONUNBUFFERED=1
# 应用、Alembic 和容器 Volume 统一使用同一个持久化数据库文件。
ENV LINKHUB_DB_PATH=/app/data/linkhub.db
RUN groupadd -g 10001 linkhub && useradd -u 10001 -g 10001 -M linkhub \
    && mkdir -p /app/data && chown 10001:10001 /app/data
#单独复制依赖文件
COPY requirements.txt .
#安装依赖，不保留pip缓存
RUN pip install --no-cache-dir -r requirements.txt
#复制项目其余文件
COPY . .
#声明容器使用8000端口
EXPOSE 8000
USER 10001:10001
#启动FastAPI的默认命令
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
