'''清空所有收藏'''
from database import (
    init_db,
    clear_all_bookmarks_and_reset_sequence,
    get_all_bookmarks
)


if __name__ == "__main__":

    # 确保数据库和数据表存在
    init_db()

    # 清空所有收藏并重置 ID
    clear_all_bookmarks_and_reset_sequence()

    # 查询，验证是否清空成功
    bookmarks = get_all_bookmarks()

    print("当前收藏数据：")
    print(bookmarks)