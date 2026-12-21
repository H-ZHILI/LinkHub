#HTTPException就是用来向客户端返回 HTTP 错误响应的。
from fastapi import FastAPI,HTTPException
#定义请求数据结构，pydantic是python数据校验库
from pydantic import BaseModel

#Depends告诉FastAPI这个参数不要从请求里取，而是先调用我指定的函数，把返回值注入进来
from fastapi import Depends
from sqlalchemy.orm import Session
from sqlalchemy import select

from orm_db import get_db

from database import(
    init_db,
    get_all_bookmarks,
    get_bookmark_by_id,
    add_bookmark,
    update_bookmark,
    delete_bookmark
)

#主要用于定义和验证客户端提交的数据
class BookmarkInput(BaseModel):
    title: str
    url: str
    description: str | None = None

#创建FastAPI应用实例
app = FastAPI(
    title="LinkHub API",
    description="Personal Knowledge Management Platform",
    version="0.1.0",
)

#初始化数据库，确保数据表存在
init_db()

#创建接口
@app.get("/")  #注册一个GET接口，/是接口的访问路径（API路径）
#路由，当有人向当前服务器的根路径/发送GET请求，就执行下面函数
def read_root():
    return{
        "message": "welcome to LinkHub API",
    }
#实际上就是Python函数与Web后端结合的过程

#服务器健康检查接口
@app.get("/health")
def health_check():
    return {
        "status": "ok",
    }
#健康检查是实际后端常见的接口，主要用于检查服务器是否正常运行

@app.get("/about")
def about():
    return {
        "project" : "LinkHub",
        "version" : "0.1.0",
        "description" : "Personal Knowledge Management Platform"
    }

#返回 pong，便于确认接口可访问
@app.get("/api/ping")
def ping():
    return {
        "message": "pong",
        "project" : "LinkHub",
    }

def bookmark_to_dict(row):
    return {
        "id": row[0],
        "title": row[1],
        "url": row[2],
        "description": row[3],
        "created_at": row[4],
    }

@app.get("/api/bookmarks")
def get_bookmarks():
    bookmarks = get_all_bookmarks()
    return [bookmark_to_dict(item)
            for item in bookmarks]

@app.post("/api/bookmarks", status_code=201)    #这个接口正常处理成功时，返回的 HTTP 状态码是 201，而不是默认的 200
def create_bookmark(bookmark:BookmarkInput):            #表示客户端需要提交符合 BookmarkInput 结构的 JSON 数据
    new_id = add_bookmark(
        bookmark.title,
        bookmark.url,
        bookmark.description
    )
    new_bookmark = get_bookmark_by_id(new_id)
    return bookmark_to_dict(new_bookmark)
@app.put("/api/bookmarks/{bookmark_id}")
def update_bookmark_api(
    bookmark_id: int,
    bookmark: BookmarkInput
):
    success = update_bookmark(
        bookmark_id,
        bookmark.title,
        bookmark.url,
        bookmark.description
    )
    if not success:
        raise HTTPException(
            status_code=404,
            detail="Bookmark not found"
        )
    updated_bookmark = get_bookmark_by_id(bookmark_id)
    return bookmark_to_dict(updated_bookmark)
@app.delete("/api/bookmarks/{bookmark_id}")
def delete_bookmark_api(bookmark_id: int):
    success = delete_bookmark(bookmark_id)
    if not success:
        raise HTTPException(
            status_code=404,
            detail="Bookmark not found"
        )
    return{
        "message":"Bookmark deleted successfully",
        "id": bookmark_id
    }
@app.get("/api/db-test")
def db_test(db: Session = Depends(get_db)):

    result = db.execute(select(1)).scalar_one()

    return {
        "message": "Database connection successful",
        "result": result
    }