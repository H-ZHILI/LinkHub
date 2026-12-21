from fastapi import FastAPI,HTTPException
from pydantic import BaseModel
from database import(
    init_db,
    get_all_bookmarks,
    get_bookmark_by_id,
    add_bookmark,
    update_bookmark,
    delete_bookmark
)

class BookmarkInput(BaseModel):
    title:str
    url:str
    description:str | None = None

app = FastAPI(
    title="LinkHub API",
    description = "Personal Knowledge Management Platform",
    version="0.0.1"
)

init_db()

def bookmark_to_dict(row):
    return{
        "id":row[0],
        "title":row[1],
        "url":row[2],
        "description":row[3],
        "created_at":row[4],
    }

@app.get("/api/bookmarks")
def get_bookmarks():
    bookmarks = get_all_bookmarks()
    return [bookmark_to_dict(item)
            for item in bookmarks]
@app.post("/api/bookmarks",status_code=201)
def create_boomark(bookmark: BookmarkInput):
    new_id = add_bookmark(
        bookmark.title,
        bookmark.url,
        bookmark.description,
    )
    new_bookmark = get_bookmark_by_id(new_id)
    return bookmark_to_dict(new_bookmark)

@app.put("/api/bookmarks/{bookmark_id}")
def update_bookmark_api(
        bookmark_id: int,
        bookmark: BookmarkInput,
):
    success = update_bookmark(
        bookmark_id,
        bookmark.url,
        bookmark.description,
    )
    if not success:
        raise HTTPException(status_code=404, detail="Bookmark not found")
    updated_bookmark = get_bookmark_by_id(bookmark_id)
    return bookmark_to_dict(updated_bookmark)

@app.delete("/api/bookmarks/{bookmark_id}")
def delete_bookmark_api(
        bookmark_id: int,
):
    success = delete_bookmark(bookmark_id)
    if not success:
        raise HTTPException(status_code=404, detail="Bookmark not found")
    return{
        "message": "Bookmark deleted successfully",
        "bookmark_id": bookmark_id,
    }