//页面的行为与网络请求（发送请求并更新页面）

// 清除 URL 中可能残留的登录凭据,清理当前地址栏中残留的用户名和密码参数
const currentUrl = new URL(window.location.href); //读取当前页面的完整地址，解析成可操作URL对象

currentUrl.searchParams.delete("username");
currentUrl.searchParams.delete("password");

window.history.replaceState(
    {},
    document.title,
    currentUrl.pathname +
    currentUrl.search +
    currentUrl.hash
);

// ==========================================
//API 基础配置
// ==========================================

// 保存后端服务器的基础地址
// 后续所有 API 请求都以这个地址为基础
const API_BASE_URL =
    window.APP_CONFIG?.API_BASE_URL || window.location.origin;

// ==========================================
// JWT 认证状态管理
// ==========================================

// sessionStorage 中保存 Token 使用的键名
const AUTH_STORAGE_KEY = "access_token";

/*当前用户的认证状态，创建一个JavaScript对象
初始状态意味着没有Token，没有当前用户，用户尚未通过身份认证
以后登录，恢复登录，退出登录都会修改这个对象*/
let authState = {
    accessToken: null,
    currentUser: null,
    isAuthenticated: false
};
// 防止重复自动加载收藏列表
let bookmarksAutoLoadStarted = false;

// ==========================================
//获取 HTML 页面元素
// ==========================================

// 找到 index.html 中 id 为 status 的元素
// 后续通过它修改页面上的连接状态
/*
document 浏览器提供的当前页面文档对象     .querySelector(...)查找第一个符合选择器的元素
"#status"使用CSS选择器，查找ID为status的元素
*/
const statusElement = document.querySelector("#status");

function describeApiError(status, detail) {
    if (status >= 500) {
        return `The server could not complete the request (HTTP ${status}). Please try again.`;
    }
    if (typeof detail === "string" && detail.trim()) {
        return detail;
    }
    if (Array.isArray(detail)) {
        const messages = detail.map(issue => issue?.msg).filter(message => typeof message === "string");
        if (messages.length) {
            return messages.join(" ");
        }
    }
    return `The request failed (HTTP ${status}). Please try again.`;
}

// ==========================================
// 统一 API 请求函数
// ==========================================
async function apiRequest(path, options = {}) {

    // 3.1 设置请求头
    // Accept 表示希望服务器返回 JSON 数据

    // 这是对象解构，包含重命名，默认值和剩余属性
    const {
        body: requestBody,  //把options.body取出来重命名为requestBody
        headers: customHeaders = {},//把options.headers取出来，没有就i默认{}
        ...fetchOptions //把剩下的属性收集刀fetchOptions
    } = options;

    //合并请求头
    const headers = {
        "Accept": "application/json",
        ...customHeaders    //如果customHeaders里也有Accept，则会被覆盖，合并成headers
    };


// 3.2 处理请求正文
//在调用fetch()之前把请求正文准备成后端接口能读取的格式，并让Content-Type与实际发送格式一致
    let body = requestBody;
// 如果存在请求正文，将 JavaScript 对象转换成 JSON 字符串
//只有传了请求体才处理，GET请求通常没有body就跳过
    if (body !== undefined) {
        // 登录接口：表单格式
        //相当于表单登录，最终编码成username="???"&password=???
        if (body instanceof URLSearchParams) {
            //给headers这个对象添加/修改一个键为"Content-Type"的属性
            headers["Content-Type"] =
                "application/x-www-form-urlencoded";//FastAPI只接收这种格式

        }
            // 文件上传：由浏览器自动设置 Content-Type
        //FormData是文件上传，格式是multipart/form-data; boundary=----WebKitFormBoundary...
        else if (
            typeof FormData !== "undefined" &&
            body instanceof FormData
        ) {
            delete headers["Content-Type"];
        }
        // 普通 JSON 请求
        else {
            headers["Content-Type"] = "application/json";

            if (typeof body !== "string") {
                body = JSON.stringify(body); //转成字符串
            }
        }
    }


    let response;
    let data = null;
    try {
        response = await fetch(`${API_BASE_URL}${path}`, { ...fetchOptions, headers, body });
        if (response.status !== 204) {
            const contentType = response.headers.get("content-type") || "";
            data = contentType.includes("application/json") ? await response.json() : await response.text();
        }
    } catch (error) {
        if (!response || !(error instanceof SyntaxError)) {
            throw new Error("Unable to reach the server. Check your connection and try again.", { cause: error });
        }
        if (response.ok) {
            throw new Error("The server returned an invalid response. Please try again.", { cause: error });
        }
    }
    if (!response.ok) {
        const error = new Error(describeApiError(response.status, data?.detail));
        error.status = response.status;
        throw error;
    }
    return data;
}


// ==========================================
// 用户注册 API
// ==========================================

async function registerUser(username, email, password) {
    // 使用统一 API 请求函数发送注册请求
    const data = await apiRequest(
        "/api/auth/register",
        {
            method: "POST",
            // 普通 JavaScript 对象
            // apiRequest 会自动将其转换为 JSON
            body: {
                username: username,
                email: email,
                password: password
            }
        }
    );
    return data; //解析得到JavaScript对象，包含id，username，email
}


// 用户登录
async function login(username, password) {
    // 创建表单数据，最终编码成username="???"&password=???
    const formData = new URLSearchParams();
    formData.append("username", username);
    formData.append("password", password);
    // 发送登录请求
    const data = await apiRequest(
        "/api/auth/login",
        {
            method: "POST",
            body: formData
        }
    );
    // 返回包含Token的对象
    return data;
}

// 获取当前登录用户
/*后端接受请求后get_current_user()会从Authorization头取出Token
* 验证签名和过期时间，解析sub，查数据库确认用户存在，返回当前用户*/
async function getCurrentUser(accessToken) {
    const data = await apiRequest(
        "/api/auth/me",
        {
            method: "GET",

            headers: {
                "Authorization": `Bearer ${accessToken}`//将JWT Token放入HTTP请求头
            }
        }
    );
    //返回一个包含当前用户信息的对象
    return data; //data是/api/auth/me返回的当前用户信息。被解析成JavaScript对象
}


// ==========================================
// Bookmarks：获取当前用户的收藏列表
// ==========================================
async function getBookmarks({
    folder_id,
    category_id,
    tag_id,
    q,
    page = 1,
    limit = 10,
    sort_by = "id",
    order = "asc"
} = {}) {
    // 第一步：检查 JWT Token 是否存在
    if (!authState.accessToken) {
        throw new Error(
            "Your login session is unavailable."
        );
    }
    //第二步构建URL查询参数，创建一个对象，管理page=2&limit=10这样查询参数
    const queryParams = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        sort_by, //对象属性简写，展开后是sort_by:sort_by
        order
    });
    // 第三步：添加可选筛选参数
    if (folder_id !== undefined && folder_id !== null) {
        queryParams.set("folder_id", String(folder_id));
    }
    if (category_id !== undefined && category_id !== null) {
        queryParams.set("category_id", String(category_id));
    }
    if (tag_id !== undefined && tag_id !== null) {
        queryParams.set("tag_id", String(tag_id));
    }
    if (q && q.trim()) {
        queryParams.set("q", q.trim());
    }
    // 第四步：发送 GET 请求
    const data = await apiRequest(
        `/api/bookmarks?${queryParams.toString()}`,
        {
            method: "GET",
            headers: {
                "Authorization":
                    `Bearer ${authState.accessToken}`
            }
        }
    );
    // 第五步：返回收藏数据
    return data;
}

// 获取新增收藏表单元素
const bookmarkCreateForm =
    document.querySelector("#bookmark-create-form");
const bookmarkSubmitButton = document.querySelector("#bookmark-submit-button");
const bookmarkTitleInput =
    document.querySelector("#bookmark-title");
const bookmarkUrlInput =
    document.querySelector("#bookmark-url");
const bookmarkDescriptionInput =
    document.querySelector("#bookmark-description");
// 新增收藏的文件夹选择框
const bookmarkFolderSelect =
    document.querySelector("#bookmark-folder-select");
if (bookmarkFolderSelect) {
    bookmarkFolderSelect.disabled = true;
}
//新增收藏的分类和标签选择框
const bookmarkCategorySelect = document.querySelector("#bookmark-category-select");
const bookmarkTagsField = document.querySelector("#bookmark-tags-field");
const bookmarkTagOptions = document.querySelector("#bookmark-tag-options");
//显示提交中，保存成功或失败信息
const bookmarkFormStatus =
    document.querySelector("#bookmark-form-status");
// 当前正在编辑的收藏 ID
//用于判断当前表单处于什么模式，null 表示当前处于新增模式
let editingBookmarkId = null;
// 保存正在编辑的收藏原始数据
let editingBookmarkSnapshot = null;
// 获取表单标题
const bookmarkFormTitle =
    document.querySelector(
        "#bookmark-create-section h4"
    );
// 获取取消编辑按钮
const bookmarkCancelEditButton =
    document.querySelector(
        "#bookmark-cancel-edit"
    );

// ==========================================
// Bookmarks：新增收藏
// ==========================================
async function createBookmark(bookmarkData) {
    // 检查 JWT Token
    if (!authState.accessToken) {
        throw new Error(
            "Your login session is unavailable."
        );
    }
    // 发送 POST 请求
    const data = await apiRequest(
        "/api/bookmarks",
        {
            method: "POST",
            headers: {
                "Authorization":
                    `Bearer ${authState.accessToken}`
            },
            //apiRequest()会自动执行JSON.stringify(bookmarkData)
            //将JavaScript对象转换成JSON字符串再发送给后端
            body: bookmarkData
        }
    );
    return data;
}

// ==========================================
// Bookmarks：编辑收藏
// ==========================================
async function updateBookmark(bookmarkId, bookmarkData) {
    // 检查 JWT Token
    if (!authState.accessToken) {
        throw new Error(
            "Your login session is unavailable."
        );
    }
    // 发送 PUT 请求
    const data = await apiRequest(
        `/api/bookmarks/${bookmarkId}`,
        {
            method: "PUT",
            headers: {
                "Authorization":
                    `Bearer ${authState.accessToken}`
            },
            body: bookmarkData
        }
    );
    return data;
}

// ==========================================
// Bookmarks：删除收藏
// ==========================================
async function deleteBookmark(bookmarkId) {
    // 检查 JWT Token
    if (!authState.accessToken) {
        throw new Error(
            "Your login session is unavailable."
        );
    }
    // 发送 DELETE 请求
    const data = await apiRequest(
        `/api/bookmarks/${bookmarkId}`,
        {
            method: "DELETE",
            headers: {
                "Authorization":
                    `Bearer ${authState.accessToken}`
            }
        }
    );
    return data;
}

// 收藏表单：读取已勾选的标签 ID。
function getSelectedBookmarkTagIds() {
    return bookmarkTagOptions
        ? Array.from(bookmarkTagOptions.querySelectorAll('input:checked'), input => Number(input.value))
        : [];
}

//更新分类下拉框，与分类管理区共用数据。刷新列表时保留仍然存在的表单选择
function renderBookmarkCategoryOptions(categories) {
    if (!bookmarkCategorySelect) {
        return;
    }
    const selectedId = bookmarkCategorySelect.disabled
        ? String(editingBookmarkSnapshot?.category_id ?? "")
        : bookmarkCategorySelect.value;
    bookmarkCategorySelect.replaceChildren(
        new Option("No category", "", true),
        ...categories.map(category => new Option(category.name, String(category.id)))
    );
    //.some()检查记下的selectedId是否仍在最新分类数组中，存在就返回该分类，找不到选中No category
    bookmarkCategorySelect.value = categories.some(category => String(category.id) === selectedId)
        ? selectedId
        : "";
    bookmarkCategorySelect.disabled = false;
}

//更新标签复选框
function renderBookmarkTagOptions(tags) {
    //bookmarkTagsField是标签字段组，整个Tag框，bookmarkTagOptions是放复选框的容器，标签名和勾选框
    if (!bookmarkTagsField || !bookmarkTagOptions) {
        return;
    }
    //new Set()把这些ID存成集合，后面用.has()判断某个标签是否被选中
    const selectedIds = new Set(bookmarkTagsField.disabled
        ? (editingBookmarkSnapshot?.tag_ids ?? []) //字段组处于禁用时，用这个方法取出原来的标签ID
        : getSelectedBookmarkTagIds()); //读取表单上当前勾选的ID
    bookmarkTagOptions.replaceChildren();
    if (tags.length === 0) {
        bookmarkTagOptions.textContent = "No tags yet. Create one under My Tags.";
    }
    for (const tag of tags) {
        const label = document.createElement("label");
        label.className = "bookmark-tag-option";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = String(tag.id); //设置复选框的值
        input.checked = selectedIds.has(tag.id); //决定是否勾选
        label.append(input, document.createTextNode(tag.name)); //添加用户看到的标签名
        bookmarkTagOptions.append(label);
    }
    bookmarkTagsField.disabled = false;
}

/*回填某条收藏的关联信息，bookmark是正在编辑的那条收藏
点击 Edit 时，fillBookmarkAssociationFields() 显示这条收藏原来关联的分类和标签。
编辑期间刷新分类或标签列表时，前两个函数重建选项，并尽量保留用户此时已经做出的选择。*/
function fillBookmarkAssociationFields(bookmark) {
    //回填分类
    if (bookmarkCategorySelect) {
        const categoryId = String(bookmark.category_id ?? "");
        //把下拉框的选项集合转成数组，.some()查找对应的value
        const exists = Array.from(bookmarkCategorySelect.options).some(option => option.value === categoryId);
        bookmarkCategorySelect.value = exists ? categoryId : "";
    }
    //回填标签
    if (bookmarkTagOptions) {
        const tagIds = new Set(bookmark.tag_ids ?? []);
        for (const input of bookmarkTagOptions.querySelectorAll('input[type="checkbox"]')) {
            input.checked = tagIds.has(Number(input.value));
        }
    }
}

// ==========================================
// Bookmarks：新增收藏表单事件
// ==========================================
if (bookmarkCreateForm) {
    bookmarkCreateForm.addEventListener(
        "submit",
        async function (event) {
            // 阻止浏览器默认提交行为
            event.preventDefault();
            // 防止重复提交
            const submitButton = bookmarkSubmitButton;
            if (submitButton.disabled) {
                return;
            }
            try {
                // 获取表单数据
                const bookmarkData = {
                    title:
                        bookmarkTitleInput.value.trim(),
                    url:
                        bookmarkUrlInput.value.trim(),
                    description:
                        bookmarkDescriptionInput.value.trim() || null,
                    folder_id: bookmarkFolderSelect?.value && !bookmarkFolderSelect.disabled
                        ? Number(bookmarkFolderSelect.value)
                        : null,
                    category_id: bookmarkCategorySelect?.disabled === false
                        ? (bookmarkCategorySelect.value ? Number(bookmarkCategorySelect.value) : null)
                        : (editingBookmarkSnapshot?.category_id ?? null),
                    tag_ids: bookmarkTagsField?.disabled === false
                        ? getSelectedBookmarkTagIds()
                        : (editingBookmarkSnapshot?.tag_ids ?? [])
                };
                const originalFolderId = editingBookmarkSnapshot?.folder_id ?? null;
                // 文件夹列表不可用时，保留原归属。
                if (editingBookmarkSnapshot && (!bookmarkFolderSelect || bookmarkFolderSelect.disabled)) {
                    bookmarkData.folder_id = originalFolderId;
                }
                // 禁用提交按钮
                submitButton.disabled = true;
                bookmarkCancelEditButton.disabled = true;
                bookmarkCreateForm.setAttribute("aria-busy", "true");
                const isEditing = editingBookmarkId !== null;
                bookmarkFormStatus.textContent = isEditing
                    ? "Saving bookmark..."
                    : "Creating bookmark...";
                let result;
                if (isEditing) {
                    // 编辑模式：发送 PUT 请求
                    result = await updateBookmark(
                        editingBookmarkId,
                        bookmarkData
                    );
                } else {
                    // 新增模式：发送 POST 请求
                    result = await createBookmark(
                        bookmarkData
                    );
                }
                console.log(
                    "Bookmark created:",
                    result
                );
                // 清空表单
                bookmarkCreateForm.reset();
                // 重置编辑状态
                editingBookmarkId = null;
                editingBookmarkSnapshot = null;
                // 恢复表单标题
                bookmarkFormTitle.textContent =
                    "Add a New Bookmark";
                // 恢复提交按钮文字
                bookmarkCreateForm.querySelector(
                    'button[type="submit"]'
                ).textContent = "Add Bookmark";

                // 隐藏取消编辑按钮
                bookmarkCancelEditButton.hidden = true;
                // 保存后保留筛选、搜索和排序，仅在文件夹计数变化时刷新卡片。
                const folderChanged = (result.folder_id ?? null) !== originalFolderId;
                const { bookmarks: refreshedData } = await refreshBookmarkWorkspace({
                    resources: folderChanged ? ["folders"] : [],
                    resetPage: !isEditing
                });
                // 显示成功信息
                bookmarkFormStatus.textContent = refreshedData === null
                    ? "Bookmark saved, but the list could not be refreshed. Reload the page to try again."
                    : (isEditing ? "Bookmark updated successfully!" : "Bookmark created successfully!");
            } catch (error) {
                const action = editingBookmarkId === null ? "create" : "update";
                console.error(`Failed to ${action} bookmark:`, error);
                bookmarkFormStatus.textContent = `Failed to ${action} bookmark: ${error.message}`;
            } finally {
                submitButton.disabled = false;
                bookmarkCancelEditButton.disabled = false;
                bookmarkCreateForm.removeAttribute("aria-busy");

            }
        }
    );
}

// ==========================================
// Bookmarks：取消编辑
// ==========================================
if (bookmarkCancelEditButton) {
    bookmarkCancelEditButton.addEventListener(
        "click",
        function () {
            // 清空表单
            bookmarkCreateForm.reset();
            // 重置编辑状态
            editingBookmarkId = null;
            editingBookmarkSnapshot = null;
            // 恢复表单标题
            bookmarkFormTitle.textContent =
                "Add a New Bookmark";
            // 恢复提交按钮
            bookmarkCreateForm.querySelector(
                'button[type="submit"]'
            ).textContent = "Add Bookmark";
            // 隐藏取消按钮
            bookmarkCancelEditButton.hidden = true;
            // 清除状态提示
            bookmarkFormStatus.textContent = "";

        }
    );

}

// 获取收藏列表区域的 HTML 元素，显示收藏总数，加载状态错误提示，存放动态生成收藏卡片
const bookmarkCountElement =
    document.querySelector("#bookmark-count");
const bookmarkStatusElement =
    document.querySelector("#bookmark-status");
const bookmarkListElement =
    document.querySelector("#bookmark-list");
const bookmarkRetryButton = document.querySelector("#bookmark-retry-button");
const workspaceLoadFailures = new Set();

// 获取搜索区域 DOM 元素
const bookmarkSearchForm =
    document.querySelector("#bookmark-search-form");
const bookmarkSearchInput =
    document.querySelector("#bookmark-search-input");
const bookmarkSearchClearButton =
    document.querySelector("#bookmark-search-clear");

// 获取文件夹筛选下拉框
const bookmarkFolderFilter =
    document.querySelector("#bookmark-folder-filter");
// ==========================================
// Folder：获取创建文件夹表单元素
// ==========================================
const folderCreateForm =
    document.querySelector("#folder-create-form");
const folderNameInput =
    document.querySelector("#folder-name");
const folderCreateButton =
    document.querySelector("#folder-create-button");
const folderFormStatus =
    document.querySelector("#folder-form-status");
// Folder：获取文件夹列表元素
const folderListElement =
    document.querySelector("#folder-list");
const folderListStatus =
    document.querySelector("#folder-list-status");

// 获取分类筛选下拉框
const bookmarkCategoryFilter =
    document.querySelector("#bookmark-category-filter");
//categoryControls 用来控制分类管理区的操作状态。网页[My Categories]区域包住表单和分类列表的<fieldset>元素
const categoryControls = document.querySelector("#category-controls");
const categoryCreateForm = document.querySelector("#category-create-form");
const categoryNameInput = document.querySelector("#category-name");
const categoryList = document.querySelector("#category-list");
const categoryStatus = document.querySelector("#category-status");
// 获取标签筛选下拉框
const bookmarkTagFilter =
    document.querySelector("#bookmark-tag-filter");
const tagControls = document.querySelector("#tag-controls");
const tagCreateForm = document.querySelector("#tag-create-form");
const tagNameInput = document.querySelector("#tag-name");
const tagList = document.querySelector("#tag-list");
const tagStatus = document.querySelector("#tag-status");
// 获取排序字段下拉框
const bookmarkSortByFilter =
    document.querySelector("#bookmark-sort-by");
// 获取排序方向下拉框
const bookmarkOrderFilter =
    document.querySelector("#bookmark-order-filter");

// ==========================================
// Bookmarks：分页状态管理
// ==========================================
// 获取分页容器，后续动态生成按钮
const bookmarkPaginationElement =
    document.querySelector(".bookmark-pagination");
// 当前页码，默认第一页，记录当前处于第几页
let currentBookmarkPage = 1;
let bookmarkListRequestId = 0;
// 当前搜索关键词
let currentBookmarkKeyword = "";
// 每页显示的收藏数量，控制每页加载多少条收藏
const BOOKMARKS_PAGE_SIZE = 2;
// 当前选中的文件夹 ID
// null 表示不筛选文件夹，即查看全部收藏
let currentBookmarkFolderId = null;
// 当前选中的分类 ID
// null 表示不进行分类筛选
let currentBookmarkCategoryId = null;
// 当前选中的标签 ID
// null 表示不进行标签筛选
let currentBookmarkTagId = null;
// 当前排序字段
let currentBookmarkSortBy = "id";
// 当前排序方向
let currentBookmarkOrder = "asc";

// ==========================================
// Folder：获取文件夹内的收藏数量
// ==========================================
async function getFolderBookmarkCount(folderId) {
    const data = await getBookmarks({
        folder_id: folderId,
        page: 1,
        limit: 1
    });
    if (!data || !Number.isFinite(data.total)) {
        throw new Error(
            "Invalid bookmark count response."
        );
    }
    return data.total;
}


// ==========================================
// Folder：渲染文件夹列表
// ==========================================
function renderFolders(folders) {
    if (!folderListElement) {
        return;
    }
    // 清空旧卡片
    folderListElement.replaceChildren();
    // 空状态
    if (!Array.isArray(folders) ||
        folders.length === 0) {
        const emptyMessage =
            document.createElement("p");
        emptyMessage.className = "folder-empty";
        emptyMessage.textContent =
            "You haven't created any folders yet.";
        folderListElement.append(emptyMessage);
        return;
    }
    const fragment =
        document.createDocumentFragment();
    folders.forEach(function (folder) {
        // 创建卡片
        const card =
            document.createElement("article");
        card.className = "folder-card";
        // 文件夹图标
        const icon =
            document.createElement("span");
        icon.className = "folder-icon";
        icon.textContent = "📁";
        // 文件夹名称
        const title =
            document.createElement("h4");
        title.className = "folder-title";
        title.textContent = folder.name;
        // 收藏数量
        const count =
            document.createElement("p");
        count.className = "folder-count";
        count.textContent =
            `${folder.bookmarkCount} bookmarks`;
        // 文件夹操作区域
        const actions =
            document.createElement("div");
        actions.className = "folder-actions";
        // Rename 按钮
        const renameButton =
            document.createElement("button");
        renameButton.type = "button";
        renameButton.className =
            "folder-rename-button";
        renameButton.textContent = "Rename";
        // Delete 按钮
        const deleteButton =
            document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className =
            "folder-delete-button";
        deleteButton.textContent = "Delete";
        // Rename 事件
        renameButton.addEventListener(
            "click",
            function (event) {
                /*防止触发卡片点击事件
                因为文件夹卡片本身绑定了点击事件，如果不阻止事件冒泡，点击Rename或Delete也会触发卡牌
                点击事件，导致收藏筛选状态发生变化
                 */
                event.stopPropagation();
                handleRenameFolder(
                    folder,
                    renameButton
                );
            }
        );
        // Delete 事件
        deleteButton.addEventListener(
            "click",
            function (event) {
                // 防止触发卡片点击事件
                event.stopPropagation();
                handleDeleteFolder(
                    folder,
                    deleteButton
                );
            }
        );
        // 添加操作按钮
        actions.append(
            renameButton,
            deleteButton
        );
        // 组合卡片
        card.append(
            icon,
            title,
            count,
            actions
        );
        // 点击卡片筛选收藏
        card.addEventListener(
            "click",
            function () {
                currentBookmarkFolderId =
                    folder.id;
                bookmarkFolderFilter.value =
                    String(folder.id);
                loadBookmarks(1);
            }
        );
        fragment.append(card);
    });
    folderListElement.append(fragment);
}


// ==========================================
// Bookmarks：获取当前用户的全部文件夹
// ==========================================
async function loadBookmarkFolders() {
    if (folderListStatus) {
        folderListStatus.textContent = "Loading folders...";
    }
    try {
        // 请求后端文件夹列表
        const folders = await apiRequest(
            "/api/folders",
            {
                method: "GET",
                headers: {
                    "Authorization":
                        `Bearer ${authState.accessToken}`
                }
            }
        );
        if (!Array.isArray(folders)) {
            throw new Error(
                "Invalid folders response."
            );
        }
        // 同步新增收藏选项；重命名保留选择，删除已选文件夹后回到 No folder。
        if (bookmarkFolderSelect) {
            //记住当前选中的文件夹ID
            const selectedId = bookmarkFolderSelect.value;
            bookmarkFolderSelect.replaceChildren();
            const noFolderOption = document.createElement("option");
            noFolderOption.value = "";
            noFolderOption.textContent = "No folder";
            bookmarkFolderSelect.append(noFolderOption);
            folders.forEach(function (folder) {
                const option = document.createElement("option");
                option.value = String(folder.id);
                option.textContent = folder.name;
                bookmarkFolderSelect.append(option);
            });
            //原来选中的文件夹是否还在，是->恢复选中，否->选中"No folder"
            bookmarkFolderSelect.value = folders.some(
                folder => String(folder.id) === selectedId
            ) ? selectedId : "";
            bookmarkFolderSelect.disabled = false;
        }
        // 更新文件夹筛选下拉框
        if (bookmarkFolderFilter) {
            bookmarkFolderFilter.replaceChildren();
            const allOption =
                document.createElement("option");
            allOption.value = "";
            allOption.textContent = "All bookmarks";
            bookmarkFolderFilter.append(allOption);
            folders.forEach(function (folder) {
                const option =
                    document.createElement("option");
                option.value = String(folder.id);
                option.textContent = folder.name;
                bookmarkFolderFilter.append(option);

            });
            // 恢复之前选中的文件夹
            //检查原来选中的文件夹还在不在，.some()把数组中的每个文件夹一次传给folder=>...，有一个ID匹配就返回ture
            const selectedFolderExists =
                folders.some(
                    folder =>
                        String(folder.id) ===
                        String(currentBookmarkFolderId)
                );
            if (
                currentBookmarkFolderId !== null &&
                !selectedFolderExists
            ) {
                currentBookmarkFolderId = null;
            }
            //??""表示左边是null或undefined时，使用""，下拉框会选中value=""的All bookmarks
            bookmarkFolderFilter.value =
                currentBookmarkFolderId ?? "";
            bookmarkFolderFilter.disabled = false; //表示启用下拉框，让用户选择
        }
        // 获取每个文件夹的收藏数量
        const foldersWithCounts = await Promise.all(
            folders.map(async function (folder) {
                const bookmarkCount =
                    await getFolderBookmarkCount(
                        folder.id
                    );
                return {
                    ...folder,
                    bookmarkCount
                };

            })

        );
        // 渲染文件夹列表
        renderFolders(foldersWithCounts);

        if (folderListStatus) {
            folderListStatus.textContent = "";
        }
        console.log(
            "Folders loaded successfully:",
            foldersWithCounts
        );
        setWorkspaceLoadFailure("folders", false);
        return folders;
    } catch (error) {
        setWorkspaceLoadFailure("folders", true);
        console.error(
            "Failed to load folders:",
            error
        );
        // 列表不可用时禁用选择，避免意外改变已有关联。
        if (bookmarkFolderSelect) {
            bookmarkFolderSelect.disabled = true;
        }
        if (bookmarkFolderFilter) {
            bookmarkFolderFilter.disabled = true;
        }
        if (folderListStatus) {
            folderListStatus.textContent =
                `Unable to load folders. ${error.message}`;
        }
        return null;
    }
}
// ==========================================
// Folder：创建文件夹 API
// ==========================================
async function createFolder(folderName) {
    // 检查 JWT Token
    if (!authState.accessToken) {
        throw new Error(
            "Your login session is unavailable."
        );
    }
    // 发送 POST 请求
    const data = await apiRequest(
        "/api/folders",
        {
            method: "POST",

            headers: {
                "Authorization":
                    `Bearer ${authState.accessToken}`
            },
            // 将文件夹名称作为 JSON 请求体发送
            body: {
                name: folderName
            }
        }
    );
    return data;
}

// ==========================================
// Folder：重命名文件夹 API
// ==========================================
async function renameFolder(folderId, folderName) {
    if (!authState.accessToken) {
        throw new Error(
            "Your login session is unavailable."
        );
    }
    return await apiRequest(
        `/api/folders/${folderId}`,
        {
            method: "PUT",
            headers: {
                "Authorization":
                    `Bearer ${authState.accessToken}`
            },
            body: {
                name: folderName
            }
        }
    );
}

// ==========================================
// Folder：删除文件夹 API
// ==========================================
async function deleteFolder(folderId) {
    if (!authState.accessToken) {
        throw new Error(
            "Your login session is unavailable."
        );
    }
    return await apiRequest(
        `/api/folders/${folderId}`,
        {
            method: "DELETE",
            headers: {
                "Authorization":
                    `Bearer ${authState.accessToken}`
            }
        }
    );
}

// Folder：处理重命名操作
//在文件夹操作期间，统一禁用这张卡片上的操作按钮，结束后再启用，busy为布尔值
function setFolderCardBusy(button, busy) {
    //找到按钮所在操作区
    const actions = button.closest(".folder-actions");
    //禁用或启用操作区里的按钮
    for (const control of actions?.querySelectorAll("button") ?? [button]) {
        control.disabled = busy;
    }
    if (busy) {
        actions?.setAttribute("aria-busy", "true");
    } else {
        actions?.removeAttribute("aria-busy");
    }
}

async function handleRenameFolder(folder, button) {
    if (button.disabled) {
        return;
    }
    // 获取用户输入的新名称
    const input = prompt(
        "Enter the new folder name:",
        folder.name
    );
    // 用户取消操作
    if (input === null) {
        return;
    }
    const newName = input.trim();
    // 验证名称
    if (!newName) {
        alert("Folder name cannot be empty.");
        return;
    }
    if (newName.length > 100) {
        alert("Folder name cannot exceed 100 characters.");
        return;
    }
    // 名称没有变化
    if (newName === folder.name) {
        return;
    }
    const originalText = button.textContent;
    setFolderCardBusy(button, true);
    button.textContent = "Saving...";
    if (folderListStatus) {
        folderListStatus.textContent = "Renaming folder...";
    }

    try {
        // 调用重命名 API
        await renameFolder(
            folder.id,
            newName
        );
        const { folders } = await refreshBookmarkWorkspace({ resources: ["folders"], reloadBookmarks: false });
        if (folders === null) {
            throw new Error(
                "Folder renamed, but refreshing the list failed."
            );
        }
        if (folderListStatus) {
            folderListStatus.textContent =
                "Folder renamed successfully!";
        }
    } catch (error) {
        console.error(
            "Failed to rename folder:",
            error
        );
        if (folderListStatus) {
            folderListStatus.textContent =
                `Failed to rename folder: ${error.message}`;
        }
    } finally {
        setFolderCardBusy(button, false);
        button.textContent = originalText;
    }
}

// ==========================================
// Folder：处理删除操作
// ==========================================
async function handleDeleteFolder(folder, button) {
    if (button.disabled) {
        return;
    }
    // 二次确认
    const confirmed = confirm(
        `Are you sure you want to delete "${folder.name}"?\n\n` +
        "Bookmarks inside this folder will be kept, " +
        "but they will no longer belong to this folder."
    );
    if (!confirmed) {
        return;
    }
    const originalText = button.textContent;
    setFolderCardBusy(button, true);
    button.textContent = "Deleting...";
    if (folderListStatus) {
        folderListStatus.textContent = "Deleting folder...";
    }
    try {
        await deleteFolder(folder.id);
        const { folders, bookmarks } = await refreshBookmarkWorkspace({
            resources: ["folders"],
            deletedId: folder.id
        });
        if (folders === null || bookmarks === null) {
            throw new Error("Folder deleted, but refreshing the workspace failed.");
        }
        if (folderListStatus) {
            folderListStatus.textContent =
                "Folder deleted successfully!";
        }
    } catch (error) {
        console.error(
            "Failed to delete folder:",
            error
        );
        if (folderListStatus) {
            folderListStatus.textContent =
                `Failed to delete folder: ${error.message}`;
        }
    } finally {
        setFolderCardBusy(button, false);
        button.textContent = originalText;

    }
}

// ==========================================
// Folder：创建文件夹表单事件
// ==========================================
if (folderCreateForm) {
    folderCreateForm.addEventListener(
        "submit",
        async function (event) {
            event.preventDefault();
            if (folderCreateButton.disabled) {
                return;
            }
            //获取并清理文件夹名称
            const folderName =
                folderNameInput.value.trim();
            // 清除之前的提示
            folderFormStatus.textContent = "";
            //验证文件夹名称
            if (!folderName) {
                folderFormStatus.textContent =
                    "Folder name cannot be empty.";
                folderNameInput.focus();
                return;
            }
            if (folderName.length > 100) {
                folderFormStatus.textContent =
                    "Folder name cannot exceed 100 characters.";
                folderNameInput.focus();
                return;
            }
            //保存按钮原始文字
            const originalButtonText =
                folderCreateButton.textContent;
            //禁用按钮
            folderCreateButton.disabled = true;
            folderCreateButton.textContent = "Creating...";
            folderFormStatus.textContent = "Creating folder...";
            try {
                //调用创建文件夹 API
                const result = await createFolder(
                    folderName
                );
                console.log(
                    "Folder created successfully:",
                    result
                );
                //清空表单
                folderCreateForm.reset();
                //重新加载文件夹列表
                const { folders } = await refreshBookmarkWorkspace({ resources: ["folders"], reloadBookmarks: false });
                //显示操作结果
                if (folders !== null) {
                    folderFormStatus.textContent =
                        "Folder created successfully!";
                } else {
                    folderFormStatus.textContent =
                        "Folder created, but the folder list could not be refreshed. Please reload the page.";
                }
            } catch (error) {
                // 创建失败，处理异常
                console.error(
                    "Failed to create folder:",
                    error
                );
                folderFormStatus.textContent =
                    `Failed to create folder: ${error.message}`;
            } finally {
                //恢复按钮状态
                folderCreateButton.disabled = false;
                folderCreateButton.textContent =
                    originalButtonText;
            }
        }
    );
}

// ==========================================
// 分类管理：请求、列表与收藏筛选
// ==========================================
function requestCategory(method, categoryId = null, name) {
    //category===null成立就取？后面路径否则取：后面的路径
    const path = categoryId === null
        ? "/api/categories"
        : `/api/categories/${categoryId}`;
    return apiRequest(path, {
        method,
        headers: { Authorization: `Bearer ${authState.accessToken}` },
        body: name === undefined ? undefined : { name }
    });
}
//切换收藏列表的分类筛选，同步下拉框显示
function selectBookmarkCategory(categoryId) {
    currentBookmarkCategoryId = categoryId ? String(categoryId) : null;
    bookmarkCategoryFilter.value = currentBookmarkCategoryId ?? "";
    return loadBookmarks(1);
}
//生成分类卡片，重命名和删除按钮，并处理空列表
function renderCategories(categories) {
    if (!categoryList) {
        return;
    }
    categoryList.replaceChildren();
    if (categories.length === 0) {
        const empty = document.createElement("li");
        empty.className = "category-empty";
        empty.textContent = "No categories yet.";
        categoryList.append(empty);
        return;
    }

    for (const category of categories) {
        const item = document.createElement("li");
        item.className = "category-card";
        const filterButton = document.createElement("button");
        filterButton.type = "button";
        filterButton.className = "category-filter-button";
        filterButton.textContent = category.name;
        filterButton.setAttribute("aria-label", `Filter by ${category.name}`);
        filterButton.addEventListener("click", () => selectBookmarkCategory(category.id));

        const actions = document.createElement("div");
        actions.className = "category-actions";
        const renameButton = document.createElement("button");
        renameButton.type = "button";
        renameButton.className = "category-rename-button";
        renameButton.textContent = "Rename";
        renameButton.setAttribute("aria-label", `Rename ${category.name}`);
        renameButton.addEventListener("click", () => {
            //window.prompt打开浏览器输入对话框
            const name = window.prompt("Enter a new category name:", category.name);
            if (name !== null && name.trim() !== category.name) {
                handleCategoryAction("PUT", category.id, name);
            }
        });

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "category-delete-button";
        deleteButton.textContent = "Delete";
        deleteButton.setAttribute("aria-label", `Delete ${category.name}`);
        deleteButton.addEventListener("click", () => {
            if (window.confirm(`Delete "${category.name}"? Its bookmarks will be kept.`)) {
                handleCategoryAction("DELETE", category.id);
            }
        });
        actions.append(renameButton, deleteButton);
        item.append(filterButton, actions);
        categoryList.append(item);
    }
}

async function loadBookmarkCategories() {
    if (!bookmarkCategoryFilter) {
        return null;
    }
    if (categoryStatus) {
        categoryStatus.textContent = "Loading categories...";
    }
    try {
        const categories = await requestCategory("GET");
        if (!Array.isArray(categories)) {
            throw new Error("Invalid categories response.");
        }
        //重新填充收藏去的分类筛选下拉框，先放入All categories选项再根据数组给每个分类生成选项
        bookmarkCategoryFilter.replaceChildren(
            new Option("All categories", ""),
            ...categories.map(category => new Option(category.name, String(category.id)))
        );
        if (!categories.some(category => String(category.id) === currentBookmarkCategoryId)) {
            currentBookmarkCategoryId = null;
        }
        bookmarkCategoryFilter.value = currentBookmarkCategoryId ?? "";//左边是null或undefined就用右边值
        bookmarkCategoryFilter.disabled = false;
        renderCategories(categories);
        renderBookmarkCategoryOptions(categories);
        if (categoryStatus) {
            categoryStatus.textContent = "";
        }
        setWorkspaceLoadFailure("categories", false);
        return categories;
    } catch (error) {
        setWorkspaceLoadFailure("categories", true);
        console.error("Failed to load categories:", error);
        bookmarkCategoryFilter.disabled = true;
        if (bookmarkCategorySelect) {
            bookmarkCategorySelect.disabled = true;
        }
        categoryList?.replaceChildren();
        if (categoryStatus) {
            categoryStatus.textContent = `Unable to load categories. ${error.message}`;
        }
        return null;
    }
}

//分类管理区创建，重命名和删除共用处理函数，负责校验，输入，调用后端接口，更新分类列表和筛选状态，并显示操作结果
async function handleCategoryAction(method, categoryId = null, name) {
    //检查分类管理区是否处于禁用状态
    if (categoryControls.disabled) {
        return;
    }
    //表示创建和重命名都要校验名称
    if (method !== "DELETE") {
        name = name.trim();
        if (!name || name.length > 100) {
            categoryStatus.textContent = "Category name must contain 1–100 characters.";
            return;
        }
    }
    //按method从对象里提取文字，比如method是PUT时，action得到rename
    const action = { POST: "Create", PUT: "Rename", DELETE: "Delete" }[method];
    const completed = { POST: "created", PUT: "renamed", DELETE: "deleted" }[method];
    categoryControls.disabled = true;
    categoryStatus.textContent = `${action} request in progress...`;
    try {
        await requestCategory(method, categoryId, name);
        if (method === "POST") {
            categoryCreateForm.reset();
        }
        const { categories, bookmarks } = await refreshBookmarkWorkspace({
            resources: ["categories"],
            deletedId: method === "DELETE" ? categoryId : null,
            reloadBookmarks: method === "DELETE"
        });
        categoryStatus.textContent = categories === null || bookmarks === null
            ? `Category ${completed}, but the list could not be refreshed. Reload the page to try again.`
            : `Category ${completed} successfully!`;
    } catch (error) {
        categoryStatus.textContent = `Could not ${action.toLowerCase()} category: ${error.message}`;
    } finally {
        categoryControls.disabled = false;
    }
}

if (categoryCreateForm) {
    categoryCreateForm.addEventListener("submit", event => {
        event.preventDefault();
        handleCategoryAction("POST", null, categoryNameInput.value);
    });
}


// ==========================================
// 标签管理：请求、列表与收藏筛选
// ==========================================
function requestTag(method, tagId = null, name) {
    const path = tagId === null ? "/api/tags" : `/api/tags/${tagId}`;
    return apiRequest(path, {
        method,
        headers: { Authorization: `Bearer ${authState.accessToken}` },
        body: name === undefined ? undefined : { name }
    });
}

function selectBookmarkTag(tagId) {
    currentBookmarkTagId = tagId ? String(tagId) : null;
    bookmarkTagFilter.value = currentBookmarkTagId ?? "";
    return loadBookmarks(1);
}

function renderTags(tags) {
    if (!tagList) {
        return;
    }
    tagList.replaceChildren();
    if (tags.length === 0) {
        const empty = document.createElement("li");
        empty.className = "tag-empty";
        empty.textContent = "No tags yet.";
        tagList.append(empty);
        return;
    }

    for (const tag of tags) {
        const item = document.createElement("li");
        item.className = "tag-card";
        const filterButton = document.createElement("button");
        filterButton.type = "button";
        filterButton.className = "tag-filter-button";
        filterButton.textContent = tag.name;
        filterButton.setAttribute("aria-label", `Filter by tag ${tag.name}`);
        filterButton.addEventListener("click", () => selectBookmarkTag(tag.id));

        const actions = document.createElement("div");
        actions.className = "tag-actions";
        const renameButton = document.createElement("button");
        renameButton.type = "button";
        renameButton.className = "tag-rename-button";
        renameButton.textContent = "Rename";
        renameButton.setAttribute("aria-label", `Rename tag ${tag.name}`);
        renameButton.addEventListener("click", () => {
            const name = window.prompt("Enter a new tag name:", tag.name);
            if (name !== null && name.trim() !== tag.name) {
                handleTagAction("PUT", tag.id, name);
            }
        });

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "tag-delete-button";
        deleteButton.textContent = "Delete";
        deleteButton.setAttribute("aria-label", `Delete tag ${tag.name}`);
        deleteButton.addEventListener("click", () => {
            if (window.confirm(`Delete tag "${tag.name}"? Its bookmarks will be kept.`)) {
                handleTagAction("DELETE", tag.id);
            }
        });
        actions.append(renameButton, deleteButton);
        item.append(filterButton, actions);
        tagList.append(item);
    }
}

async function loadBookmarkTags() {
    if (!bookmarkTagFilter) {
        return null;
    }
    if (tagStatus) {
        tagStatus.textContent = "Loading tags...";
    }
    try {
        const tags = await requestTag("GET");
        if (!Array.isArray(tags)) {
            throw new Error("Invalid tags response.");
        }
        bookmarkTagFilter.replaceChildren(
            new Option("All tags", ""),
            ...tags.map(tag => new Option(tag.name, String(tag.id)))
        );
        if (!tags.some(tag => String(tag.id) === currentBookmarkTagId)) {
            currentBookmarkTagId = null;
        }
        bookmarkTagFilter.value = currentBookmarkTagId ?? "";
        bookmarkTagFilter.disabled = false;
        renderTags(tags);
        renderBookmarkTagOptions(tags);
        if (tagStatus) {
            tagStatus.textContent = "";
        }
        setWorkspaceLoadFailure("tags", false);
        return tags;
    } catch (error) {
        setWorkspaceLoadFailure("tags", true);
        console.error("Failed to load tags:", error);
        bookmarkTagFilter.disabled = true;
        if (bookmarkTagsField && bookmarkTagOptions) {
            bookmarkTagsField.disabled = true;
            bookmarkTagOptions.textContent = "Unable to load tags. Reload the page to try again.";
        }
        tagList?.replaceChildren();
        if (tagStatus) {
            tagStatus.textContent = `Unable to load tags. ${error.message}`;
        }
        return null;
    }
}
//标签管理区里创建标签、重命名标签和删除标签共用的函数。它负责校验名称、发送请求、刷新标签列表，并在必要时重新加载收藏。
async function handleTagAction(method, tagId = null, name) {
    if (tagControls.disabled) {
        return;
    }
    if (method !== "DELETE") {
        name = name.trim();
        if (!name || name.length > 100) {
            tagStatus.textContent = "Tag name must contain 1–100 characters.";
            return;
        }
    }

    const action = { POST: "Create", PUT: "Rename", DELETE: "Delete" }[method];
    const completed = { POST: "created", PUT: "renamed", DELETE: "deleted" }[method];
    tagControls.disabled = true;
    tagStatus.textContent = `${action} request in progress...`;
    try {
        await requestTag(method, tagId, name);
        if (method === "POST") {
            tagCreateForm.reset();
        }
        const { tags, bookmarks } = await refreshBookmarkWorkspace({
            resources: ["tags"],
            deletedId: method === "DELETE" ? tagId : null,
            reloadBookmarks: method === "DELETE"
        });
        tagStatus.textContent = tags === null || bookmarks === null
            ? `Tag ${completed}, but the list could not be refreshed. Reload the page to try again.`
            : `Tag ${completed} successfully!`;
    } catch (error) {
        tagStatus.textContent = `Could not ${action.toLowerCase()} tag: ${error.message}`;
    } finally {
        tagControls.disabled = false;
    }
}

if (tagCreateForm) {
    tagCreateForm.addEventListener("submit", event => {
        event.preventDefault();
        handleTagAction("POST", null, tagNameInput.value);
    });
}


// ==========================================
// 渲染收藏列表
// ==========================================
function renderBookmarks(bookmarks) {
    // 第一步：检查收藏列表容器是否存在
    if (!bookmarkListElement) {
        return;
    }
    // 第二步：清空之前的收藏列表
    bookmarkListElement.replaceChildren();
    // 第三步：检查是否有收藏数据
    if (!Array.isArray(bookmarks) || bookmarks.length === 0) {
        const emptyMessage = document.createElement("p");
        emptyMessage.className = "bookmark-empty";
        emptyMessage.textContent = currentBookmarkKeyword
            ? `No bookmarks match "${currentBookmarkKeyword}".`
            : "You haven't saved any bookmarks yet.";
        bookmarkListElement.append(emptyMessage);
        return;
    }
    // 第四步：创建一个空的文档片段
    const fragment = document.createDocumentFragment();
    // 第五步：遍历收藏数组，每取出一条收藏，就执行一次后面的函数
    bookmarks.forEach(function (bookmark) {
        /*创建收藏卡片，创建一个空的<article>元素，保存到card中，作为当前收藏的卡片容器
        createElement是"创建元素"，还没有放进页面用户看不到，在bookmarks.forEach()里
        每处理一条收藏都会创建新card，填上标签等内容，再fragment.append(card)放进临时容器
        最后把fragment加到收藏列表，卡片才会显示出来
        */
        const card = document.createElement("article");
        //相当于<article class="bookmark-card"></article>
        card.className = "bookmark-card";
        // 创建收藏标题
        const title = document.createElement("h3");
        title.className = "bookmark-title";
        title.textContent = bookmark.title || "Untitled bookmark";
        // 创建收藏链接，读取当前收藏的网址，去掉网址两端空白
        const urlText = bookmark.url?.trim();
        // 只有存在 URL 时才创建链接区域
        if (urlText) {
            try {
                const parsedUrl = new URL(urlText);//字符串转成URL对象
                // 只允许 HTTP 和 HTTPS 链接
                if (
                    parsedUrl.protocol === "http:" ||
                    parsedUrl.protocol === "https:"
                ) {
                    //<a>用来显示可点击的网址
                    const link = document.createElement("a");
                    link.className = "bookmark-url";
                    link.href = parsedUrl.href; //决定点了去哪里
                    link.textContent = urlText; //决定页面上看见什么文字
                    link.target = "_blank";
                    link.rel = "noopener noreferrer";
                    card.append(link);
                } else {
                    //<p>用来显示一段普通文字
                    const urlElement = document.createElement("p");
                    urlElement.className = "bookmark-url";
                    urlElement.textContent = urlText;
                    card.append(urlElement);
                }
            } catch (error) {
                // URL 格式不正确时，仅显示文本
                const urlElement = document.createElement("p");
                urlElement.className = "bookmark-url";
                urlElement.textContent = urlText;
                card.append(urlElement);
            }
        }
        // 创建收藏描述
        if (bookmark.description) {
            const description = document.createElement("p");
            description.className = "bookmark-description";
            description.textContent = bookmark.description;
            card.append(description);
        }
        // 将标题添加到收藏卡片
        card.prepend(title);

        // ==========================================
        // 创建收藏操作区域
        // ==========================================
        const actions = document.createElement("div");
        actions.className = "bookmark-actions";
        // 创建 Edit 按钮
        const editButton = document.createElement("button");
        editButton.type = "button";
        editButton.textContent = "Edit";
        editButton.className = "bookmark-edit-button";
        // 绑定编辑事件
        editButton.addEventListener("click", function () {
            if (bookmarkSubmitButton?.disabled) {
                return;
            }
            // 记录当前编辑的收藏 ID
            editingBookmarkId = bookmark.id;
            // 保存原始收藏数据
            editingBookmarkSnapshot = bookmark;
            fillBookmarkAssociationFields(bookmark);
            // 编辑时默认选中当前所属文件夹。
            if (bookmarkFolderSelect) {
                bookmarkFolderSelect.value =
                    String(bookmark.folder_id ?? "");
            }
            // 将原有数据填入表单
            bookmarkTitleInput.value =
                bookmark.title || "";
            bookmarkUrlInput.value =
                bookmark.url || "";
            bookmarkDescriptionInput.value =
                bookmark.description || "";
            // 修改表单标题
            bookmarkFormTitle.textContent =
                "Edit Bookmark";
            // 修改提交按钮文字
            bookmarkCreateForm.querySelector(
                'button[type="submit"]'
            ).textContent = "Save Changes";
            // 显示取消编辑按钮
            bookmarkCancelEditButton.hidden = false;
            // 清除之前的状态提示
            bookmarkFormStatus.textContent = "";
            // 滚动到编辑表单
            bookmarkCreateForm.scrollIntoView({
                behavior: "smooth",
                block: "center"
            });
            // 自动聚焦标题输入框
            bookmarkTitleInput.focus();
        });
        // ==========================================
        // 创建 Delete 按钮
        // ==========================================
        const deleteButton = document.createElement("button");
        // 设置按钮类型
        deleteButton.type = "button";
        // 设置按钮文字
        deleteButton.textContent = "Delete";
        // 设置 CSS 类名
        deleteButton.className = "bookmark-delete-button";
        // 绑定删除事件，包括删除二次确认
        deleteButton.addEventListener("click", async function () {
            //防止重复点击
            if (deleteButton.disabled || bookmarkSubmitButton?.disabled) {
                return;
            }
            //二次确认
            const confirmed = window.confirm(
                `Are you sure you want to delete "${bookmark.title}"?`
            );
            // 用户取消删除，直接结束
            if (!confirmed) {
                return;
            }
            // 保存按钮原来的文字
            const originalButtonText = deleteButton.textContent;
            // 禁用按钮，防止重复请求
            deleteButton.disabled = true;
            deleteButton.textContent = "Deleting...";
            bookmarkStatusElement.hidden = false;
            bookmarkStatusElement.textContent = "Deleting bookmark...";
            try {
                //调用后端 DELETE API
                await deleteBookmark(bookmark.id);
                console.log(
                    "Bookmark deleted successfully:",
                    bookmark.id
                );
                //如果删除的是正在编辑的收藏，清理编辑状态
                if (editingBookmarkId === bookmark.id) {
                    // 清空编辑表单
                    if (bookmarkCreateForm) {
                        bookmarkCreateForm.reset();
                    }
                    // 重置编辑状态
                    editingBookmarkId = null;
                    editingBookmarkSnapshot = null;
                    // 恢复表单标题
                    if (bookmarkFormTitle) {
                        bookmarkFormTitle.textContent =
                            "Add a New Bookmark";
                    }
                    // 恢复提交按钮文字
                    const submitButton =
                        bookmarkCreateForm?.querySelector(
                            'button[type="submit"]'
                        );
                    if (submitButton) {
                        submitButton.textContent = "Add Bookmark";
                    }
                    // 隐藏取消编辑按钮
                    if (bookmarkCancelEditButton) {
                        bookmarkCancelEditButton.hidden = true;
                    }
                    // 清除表单提示
                    if (bookmarkFormStatus) {
                        bookmarkFormStatus.textContent = "";
                    }
                }
                const { bookmarks: refreshedData } = await refreshBookmarkWorkspace({
                    resources: bookmark.folder_id != null ? ["folders"] : []
                });
                // 若更新的列表请求已接管页面，不覆盖它的提示。
                if (refreshedData === undefined) {
                    return;
                }
                // 显示操作结果
                bookmarkStatusElement.hidden = false;
                if (refreshedData) {
                    bookmarkStatusElement.textContent =
                        "Bookmark deleted successfully!";
                } else {
                    bookmarkStatusElement.textContent =
                        "Bookmark deleted, but the list could not be refreshed. Please reload the page.";

                }
            } catch (error) {
                // 删除失败：异常处理
                console.error(
                    "Failed to delete bookmark:",
                    error
                );
                bookmarkStatusElement.hidden = false;
                bookmarkStatusElement.textContent =
                    `Failed to delete bookmark: ${error.message}`;
            } finally {
                // 恢复按钮状态
                deleteButton.disabled = false;
                deleteButton.textContent = originalButtonText;
            }
        });
        // 添加 Edit 按钮
        actions.append(editButton);
        // 添加 Delete 按钮
        actions.append(deleteButton);
        // 将操作区域添加到收藏卡片
        card.append(actions);

        // 将收藏卡片添加到文档片段
        fragment.append(card);
    });
    // 第六步：一次性将所有收藏卡片添加到页面
    bookmarkListElement.append(fragment);
}


// ==========================================
// Bookmarks：动态渲染分页按钮
// ==========================================
function renderBookmarkPagination(data) {
    //检查分页容器是否存在
    if (!bookmarkPaginationElement) {
        return;
    }
    //清空之前的分页按钮
    bookmarkPaginationElement.replaceChildren();
    //获取后端返回的分页信息
    const currentPage = Number(data.page) || 1;
    const totalPages = Number(data.total_pages) || 1;
    // 同步当前页码
    currentBookmarkPage = currentPage;
    //只有一页时，不显示分页按钮
    if (totalPages <= 1) {
        bookmarkPaginationElement.hidden = true;
        return;
    }
    // 显示分页容器
    bookmarkPaginationElement.hidden = false;
    //创建文档片段，创建临时容器
    const fragment = document.createDocumentFragment();
    //封装创建分页按钮的函数
    function createPageButton(
        text,
        page,
        disabled = false,
        isCurrent = false
    ) {

        const button = document.createElement("button");
        button.type = "button";
        button.textContent = text;
        button.disabled = disabled;
        button.className = "bookmark-page-button";
        // 标记当前页
        if (isCurrent) {
            button.classList.add("is-current");
            button.setAttribute("aria-current", "page");
        }
        // 绑定点击事件
        button.addEventListener("click", function () {
            // 禁用按钮或当前页，不执行跳转
            if (disabled || page === currentBookmarkPage) {
                return;
            }
            // 加载指定页的收藏数据
            loadBookmarks(page);
        });
        // 添加到文档片段
        fragment.append(button);
    }
    //创建上一页按钮
    createPageButton(
        "Previous",
        currentPage - 1,
        !data.has_previous
    );
    //动态生成所有页码按钮
    for (let page = 1; page <= totalPages; page++) {
        createPageButton(
            String(page),
            page,
            page === currentPage,
            page === currentPage
        );
    }
    //创建下一页按钮
    createPageButton(
        "Next",
        currentPage + 1,
        !data.has_next
    );
    //一次性添加所有分页按钮
    bookmarkPaginationElement.append(fragment);
}


// ==========================================
// 加载当前用户的收藏列表
// ==========================================
// 清除已删除资源对应的筛选。其他筛选项保持原值。
//检查被删除的资源是不是正在用于筛选收藏，如果是就清楚对应筛选条件，并让下拉框切回全部
//resource是字符串，被删除的资源类型，deletedId，数字或表示ID的字符串，被删除资源的ID
function clearDeletedBookmarkFilter(resource, deletedId) {
    const id = String(deletedId);
    if (resource === "folders" && String(currentBookmarkFolderId) === id) {
        currentBookmarkFolderId = null;
        bookmarkFolderFilter.value = "";
        return true;
    }
    if (resource === "categories" && String(currentBookmarkCategoryId) === id) {
        currentBookmarkCategoryId = null;
        bookmarkCategoryFilter.value = "";
        return true;
    }
    if (resource === "tags" && String(currentBookmarkTagId) === id) {
        currentBookmarkTagId = null;
        bookmarkTagFilter.value = "";
        return true;
    }
    return false;
}

// 管理操作成功后，刷新受影响的选项，再用当前条件刷新收藏列表。
//LinkHub首页的统一刷新函数，调用者可以告诉它更新哪些资源，它先刷新指定资源再根据筛选状态决定要不要重新查询收藏
//reloadBookmarks布尔值，是否要求刷新收藏列表，resetpage布尔值，如果本次要刷新收藏，是否指定从第1页加载
async function refreshBookmarkWorkspace({
    resources = [], deletedId = null, reloadBookmarks = true, resetPage = false
} = {}) {
    //先处理要删除的筛选项，再刷新指定资源
    const removedActiveFilter = deletedId !== null && clearDeletedBookmarkFilter(resources[0], deletedId);
    const previousFilters = [currentBookmarkFolderId, currentBookmarkCategoryId, currentBookmarkTagId];
    const loaders = {
        folders: loadBookmarkFolders,
        categories: loadBookmarkCategories,
        tags: loadBookmarkTags
    };
    //loaders是一个[资源名称->加载函数]对象，resource是"tags"，loaders[resource]()相当于调用loadBookmarkTags()
    const results = await Promise.all(resources.map(async resource => [resource, await loaders[resource]()]));
    //把这些键值对转成对象，之后可以通过refreshed.tags读取标签刷新结果
    /*把每个小数组第一项当作属性名，第二项当作属性值生成对象，比如
    {
    folders: [{ id: 1, name: "学习资料" }],
    tags: [{ id: 5, name: "game" }]
}
     */
    const refreshed = Object.fromEntries(results);
    const currentFilters = [currentBookmarkFolderId, currentBookmarkCategoryId, currentBookmarkTagId];
    const invalidFilterCleared = previousFilters.some((id, index) => id !== null && currentFilters[index] === null);
    if (reloadBookmarks || invalidFilterCleared) {
        //调用者明确要求回到第1页；刚删除的资源名称正好是正在使用筛选项；刷新选项时发现原来选中的筛选已不存在于是清楚他
        const page = resetPage || removedActiveFilter || invalidFilterCleared ? 1 : currentBookmarkPage;
        refreshed.bookmarks = await loadBookmarks(page);
    }
    return refreshed;
}

//记录哪些数据加载失败，并决定是否显示重试按钮
//resource是资源名称字符串，failed是布尔值，ture表示加载失败
function setWorkspaceLoadFailure(resource, failed) {
    if (failed) {
        workspaceLoadFailures.add(resource);
    } else {
        workspaceLoadFailures.delete(resource);
    }
    if (bookmarkRetryButton) {
        bookmarkRetryButton.hidden = workspaceLoadFailures.size === 0;
    }
}

//用户点击按钮后，重新加载这些数据和收藏列表
async function retryBookmarkWorkspace() {
    //不能点击，正在重试按钮，防止重复重试
    if (bookmarkRetryButton.disabled) {
        return;
    }
    bookmarkRetryButton.disabled = true;
    bookmarkRetryButton.textContent = "Retrying...";
    try {
        //把失败集合转成数组，.filter()从传给resources的数组里排除"bookmarks"
        const resources = [...workspaceLoadFailures].filter(resource => resource !== "bookmarks");
        await refreshBookmarkWorkspace({ resources });
    } catch (error) {
        console.error("Failed to retry loading workspace:", error);
        bookmarkStatusElement.hidden = false;
        bookmarkStatusElement.textContent = `Unable to refresh the workspace. ${error.message}`;
    } finally {
        bookmarkRetryButton.disabled = false;
        bookmarkRetryButton.textContent = "Retry loading data";
    }
}

bookmarkRetryButton?.addEventListener("click", retryBookmarkWorkspace);

async function loadBookmarks(page = currentBookmarkPage) {
    if (!bookmarkCountElement || !bookmarkStatusElement || !bookmarkListElement) {
        return null;
    }
    // 较慢的旧请求结束时，不能覆盖更新的筛选结果。
    const requestId = ++bookmarkListRequestId;
    const query = {
        folder_id: currentBookmarkFolderId,
        category_id: currentBookmarkCategoryId,
        tag_id: currentBookmarkTagId,
        q: currentBookmarkKeyword,
        page,
        limit: BOOKMARKS_PAGE_SIZE,
        sort_by: currentBookmarkSortBy,
        order: currentBookmarkOrder
    };
    bookmarkListElement.setAttribute("aria-busy", "true");
    bookmarkStatusElement.hidden = false;
    bookmarkStatusElement.textContent = "Loading bookmarks...";
    try {
        let data;
        while (true) {
            data = await getBookmarks(query);
            if (requestId !== bookmarkListRequestId) {
                return undefined;
            }
            if (!Array.isArray(data?.items) || !Number.isInteger(data.total) || !Number.isInteger(data.total_pages)) {
                throw new Error("Invalid bookmarks response.");
            }
            const lastPage = Math.max(1, data.total_pages);
            if (query.page <= lastPage) {
                break;
            }
            // 删除或编辑后，回到最后一个有效页，保留原筛选和排序。
            query.page = lastPage;
        }
        bookmarkCountElement.textContent = `Total: ${data.total}`;
        renderBookmarks(data.items);
        renderBookmarkPagination(data);
        bookmarkStatusElement.textContent = "";
        bookmarkStatusElement.hidden = true;
        setWorkspaceLoadFailure("bookmarks", false);
        return data;
    } catch (error) {
        if (requestId !== bookmarkListRequestId) {
            return undefined;
        }
        console.error("Failed to load bookmarks:", error);
        bookmarkStatusElement.textContent = `Unable to load bookmarks. ${error.message}`;
        setWorkspaceLoadFailure("bookmarks", true);
        return null;
    } finally {
        if (requestId === bookmarkListRequestId) {
            bookmarkListElement.removeAttribute("aria-busy");
        }
    }
}


// ==========================================
// Bookmarks：文件夹筛选事件
// ==========================================
//用户切换文件夹后，按新文件夹从第1页冲核心加载收藏，它用在文件夹下拉框已经可供选择、用户开始操作的那一步。
if (bookmarkFolderFilter) {
    bookmarkFolderFilter.addEventListener(
        "change",
        function () {
            // 获取用户选择的文件夹 ID
            currentBookmarkFolderId =
                bookmarkFolderFilter.value || null;
            // 切换文件夹后重新从第一页加载
            loadBookmarks(1);
        }
    );

}

// ==========================================
// Bookmarks：分类筛选事件
// ==========================================
//用户切换分类后，按新分类从第 1 页重新加载收藏，它用在分类下拉框已经可供选择、用户开始操作的那一步。
if (bookmarkCategoryFilter) {
    bookmarkCategoryFilter.addEventListener(
        "change",
        function () {
            selectBookmarkCategory(bookmarkCategoryFilter.value);
        }
    );
}


// ==========================================
// Bookmarks：标签筛选事件
// ==========================================
//用户切换标签后，按新标签从第 1 页重新加载收藏，它用在分类下拉框已经可供选择、用户开始操作的那一步。
if (bookmarkTagFilter) {
    bookmarkTagFilter.addEventListener(
        "change",
        function () {
            selectBookmarkTag(bookmarkTagFilter.value);

        }
    );

}

// ==========================================
// Bookmarks：排序事件
// ==========================================
// 排序字段变化
if (bookmarkSortByFilter) {

    bookmarkSortByFilter.addEventListener(
        "change",
        function () {

            currentBookmarkSortBy =
                bookmarkSortByFilter.value;

            // 排序变化后，从第一页开始
            loadBookmarks(1);

        }
    );

}


// 排序方向变化
if (bookmarkOrderFilter) {
    bookmarkOrderFilter.addEventListener(
        "change",
        function () {
            currentBookmarkOrder =
                bookmarkOrderFilter.value;
            // 排序变化后，从第一页开始
            loadBookmarks(1);
        }
    );
}

// ==========================================
// Bookmarks：关键词搜索事件
// ==========================================
// 搜索表单提交事件
if (bookmarkSearchForm && bookmarkSearchInput) {

    bookmarkSearchForm.addEventListener(
        "submit",
        function (event) {

            // 阻止表单默认提交，避免页面刷新
            event.preventDefault();

            // 获取搜索关键词
            currentBookmarkKeyword =
                bookmarkSearchInput.value.trim();

            // 搜索后重新从第一页加载
            loadBookmarks(1);
        }
    );
}
// 清空搜索
if (bookmarkSearchClearButton && bookmarkSearchInput) {

    bookmarkSearchClearButton.addEventListener(
        "click",
        function () {
            // 清空输入框
            bookmarkSearchInput.value = "";
            // 清空搜索状态
            currentBookmarkKeyword = "";
            //清楚关键词后，重新加载当前筛选条件下的收藏
            loadBookmarks(1);
        }
    );
}


// ==========================================
// 更新当前用户个人资料
// ==========================================
async function updateCurrentUser(profileData) {
    // 检查 JWT Token 是否存在
    if (!authState.accessToken) {
        throw new Error(
            "Your login session is unavailable."
        );
    }
    // 调用后端 PATCH 接口
    const data = await apiRequest(
        "/api/auth/me",
        {
            method: "PATCH",

            headers: {
                "Authorization":
                    `Bearer ${authState.accessToken}`
            },
            // 发送需要修改的用户资料
            body: profileData
        }
    );
    return data;
}


// ==========================================
// 修改当前用户密码
// ==========================================

async function changeCurrentUserPassword(
    currentPassword,
    newPassword
) {
    // 检查 JWT Token 是否存在
    if (!authState.accessToken) {
        throw new Error(
            "Your login session is unavailable."
        );
    }
    // 调用后端修改密码接口
    const data = await apiRequest(
        "/api/auth/me/password",
        {
            method: "PATCH",

            headers: {
                "Authorization":
                    `Bearer ${authState.accessToken}`
            },

            body: {
                current_password: currentPassword,
                new_password: newPassword
            }
        }
    );
    return data;
}


// ==========================================
// Profile：渲染当前用户的个人资料
// ==========================================

function renderProfile(currentUser) {
    // 第一步：判断当前页面是否为 Profile 页面
    const profilePage = document.querySelector("#profile-page");
    // 如果不是 Profile 页面，直接结束
    if (!profilePage) {
        return;
    }
    // 同步页面顶部的欢迎信息
    const welcomeMessage = document.querySelector(
        "#welcome-message"
    );

    if (welcomeMessage) {
        welcomeMessage.textContent =
            `Welcome, ${currentUser.username}`;
    }
    // 第二步：获取 Profile 页面上的 HTML 元素
    const profileId = document.querySelector("#profile-id");
    const profileUsername = document.querySelector(
        "#profile-username"
    );
    const profileEmail = document.querySelector(
        "#profile-email"
    );
    const profileCreatedAt = document.querySelector(
        "#profile-created-at"
    );
    const profileStatus = document.querySelector(
        "#profile-status"
    );
    // 第三步：将用户信息填入对应元素
    // 用户 ID
    profileId.textContent = String(currentUser.id);
    // 用户名
    profileUsername.textContent = currentUser.username;
    // 邮箱
    profileEmail.textContent = currentUser.email;
    // 注册时间
    if (currentUser.created_at) {
        // 保留后端返回的日期时间，不在这里推断时区
        profileCreatedAt.textContent =
            currentUser.created_at
                .replace("T", " ") //将日期与时间之间的T替换成空格
                .slice(0, 19);  //保留前19个字符
    } else {
        profileCreatedAt.textContent = "Not available";
    }
    // 账户状态
    if (currentUser.is_active === true) {
        profileStatus.textContent = "Active";
        profileStatus.classList.add("active");
        profileStatus.classList.remove("inactive");
    } else {
        profileStatus.textContent = "Inactive";
        profileStatus.classList.add("inactive");
        profileStatus.classList.remove("active");
    }
    console.log("Profile rendered successfully.");
}


// ==========================================
// Profile：个人资料编辑功能
// ==========================================
function initializeProfileEditor() {
    // 判断当前页面是否为 Profile 页面
    const profilePage = document.querySelector(
        "#profile-page"
    );
    if (!profilePage) {
        return;
    }
    // 获取页面元素
    const profileView = document.querySelector(
        "#profile-view"
    );
    const editForm = document.querySelector(
        "#profile-edit-form"
    );
    const editButton = document.querySelector(
        "#edit-profile-button"
    );
    const usernameInput = document.querySelector(
        "#edit-username"
    );
    const emailInput = document.querySelector(
        "#edit-email"
    );
    const saveButton = document.querySelector(
        "#save-profile-button"
    );
    const cancelButton = document.querySelector(
        "#cancel-profile-edit-button"
    );
    const profileMessage = document.querySelector(
        "#profile-message"
    );
    // 检查必要元素是否存在
    if (
        !profileView ||
        !editForm ||
        !editButton ||
        !usernameInput ||
        !emailInput ||
        !saveButton ||
        !cancelButton ||
        !profileMessage
    ) {
        console.error(
            "Profile editor elements are missing."
        );
        return;
    }
    // 显示操作结果
    function showProfileMessage(message, type = "") {
        profileMessage.textContent = message;
        profileMessage.classList.remove(
            "success",
            "error"
        );
        if (type) {
            profileMessage.classList.add(type);
        }
    }
    // 进入编辑模式
    function enterEditMode() {
        const currentUser = authState.currentUser;
        if (!currentUser) {
            showProfileMessage(
                "Unable to load your profile.",
                "error"
            );
            return;
        }
        // 填入当前用户资料
        usernameInput.value = currentUser.username;
        emailInput.value = currentUser.email;
        // 隐藏资料展示区域
        profileView.hidden = true;
        // 显示编辑表单
        editForm.hidden = false;
        // 隐藏编辑按钮
        editButton.hidden = true;
        // 清除旧提示
        showProfileMessage("");
        // 自动聚焦用户名输入框
        usernameInput.focus();
    }
    // 取消编辑
    function cancelEdit() {
        // 清空表单
        editForm.reset();
        // 恢复资料展示区域
        profileView.hidden = false;
        // 隐藏编辑表单
        editForm.hidden = true;
        // 恢复编辑按钮
        editButton.hidden = false;
        // 清除提示信息
        showProfileMessage("");
    }
    // 点击编辑按钮
    editButton.addEventListener(
        "click",
        enterEditMode
    );
    // 点击取消按钮
    cancelButton.addEventListener(
        "click",
        cancelEdit
    );
    // 监听编辑表单提交
    editForm.addEventListener(
        "submit",
        async function (event) {
            // 阻止浏览器默认提交
            event.preventDefault();
            // 防止重复提交
            if (saveButton.disabled) {
                return;
            }
            // 获取当前用户
            const currentUser = authState.currentUser;
            if (
                !currentUser ||
                !authState.accessToken
            ) {
                showProfileMessage(
                    "Please sign in again.",
                    "error"
                );
                return;
            }
            // 获取并清理输入内容
            const username = usernameInput.value.trim();
            const email = emailInput.value.trim();
            // 验证用户名
            if (
                username.length < 3 ||
                username.length > 50
            ) {
                showProfileMessage(
                    "Username must contain 3-50 characters.",
                    "error"
                );
                return;
            }
            // 验证邮箱
            if (
                !emailInput.checkValidity() ||
                email.length < 5 ||
                email.length > 255
            ) {
                showProfileMessage(
                    "Please enter a valid email address.",
                    "error"
                );
                return;
            }
            // 只提交实际发生变化的字段
            const updateData = {};
            if (username !== currentUser.username) {
                updateData.username = username;
            }
            if (email !== currentUser.email) {
                updateData.email = email;
            }
            // 检查是否有实际修改
            if (Object.keys(updateData).length === 0) {

                showProfileMessage(
                    "No changes to save.",
                    "success"
                );
                return;
            }
            // 保存按钮原始文字
            const originalButtonText =
                saveButton.textContent;
            // 禁止重复提交
            saveButton.disabled = true;
            cancelButton.disabled = true;
            saveButton.textContent = "Saving...";
            try {
                // 请求后端更新用户资料
                const updatedUser = await updateCurrentUser(
                    updateData
                );
                // 更新前端认证状态
                authState.currentUser = updatedUser;
                // 重新渲染个人资料
                renderProfile(updatedUser);
                // 恢复资料展示模式
                profileView.hidden = false;
                editForm.hidden = true;
                editButton.hidden = false;
                // 显示成功提示
                showProfileMessage(
                    "Profile updated successfully.",
                    "success"
                );
                console.log(
                    "Profile updated successfully:",
                    updatedUser
                );
            } catch (error) {
                console.error(
                    "Profile update failed:",
                    error
                );
                // 根据 HTTP 状态码处理错误
                if (error.status === 409) {

                    showProfileMessage(
                        "Username or email already registered.",
                        "error"
                    );
                } else if (error.status === 422) {
                    showProfileMessage(
                        "Invalid profile data. Please check your inputs.",
                        "error"
                    );
                } else if (!error.status) {
                    showProfileMessage(
                        "Unable to connect to the server. Please try again.",
                        "error"
                    );
                } else {
                    showProfileMessage(
                        error.message,
                        "error"
                    );
                }
            } finally {
                // 恢复按钮状态
                saveButton.disabled = false;
                cancelButton.disabled = false;

                saveButton.textContent =
                    originalButtonText;
            }
        }
    );
}


// ==========================================
// Profile：修改密码功能
// ==========================================

function initializePasswordChanger() {
    // 判断当前是否为 Profile 页面
    const profilePage = document.querySelector(
        "#profile-page"
    );
    if (!profilePage) {
        return;
    }
    // 获取 HTML 元素
    const toggleButton = document.querySelector(
        "#toggle-password-form-button"
    );
    const passwordForm = document.querySelector(
        "#password-change-form"
    );
    const currentPasswordInput = document.querySelector(
        "#current-password"
    );
    const newPasswordInput = document.querySelector(
        "#new-password"
    );
    const confirmPasswordInput = document.querySelector(
        "#confirm-new-password"
    );
    const submitButton = document.querySelector(
        "#change-password-button"
    );
    const cancelButton = document.querySelector(
        "#cancel-password-change-button"
    );
    const passwordMessage = document.querySelector(
        "#password-message"
    );
    // 检查必要元素
    if (
        !toggleButton ||
        !passwordForm ||
        !currentPasswordInput ||
        !newPasswordInput ||
        !confirmPasswordInput ||
        !submitButton ||
        !cancelButton ||
        !passwordMessage
    ) {
        console.error(
            "Password changer elements are missing."
        );
        return;
    }
    // 显示操作结果
    function showPasswordMessage(
        message,
        type = ""
    ) {
        passwordMessage.textContent = message;
        passwordMessage.classList.remove(
            "success",
            "error"
        );
        if (type) {
            passwordMessage.classList.add(type);
        }
    }
    // 打开修改密码表单
    function openPasswordForm() {
        passwordForm.reset();
        passwordForm.hidden = false;
        toggleButton.hidden = true;
        showPasswordMessage("");
        currentPasswordInput.focus();
    }
    // 关闭修改密码表单
    function closePasswordForm() {
        passwordForm.reset();
        passwordForm.hidden = true;
        toggleButton.hidden = false;
        showPasswordMessage("");
    }
    // 点击 Change Password
    toggleButton.addEventListener(
        "click",
        openPasswordForm
    );
    // 点击 Cancel
    cancelButton.addEventListener(
        "click",
        closePasswordForm
    );
    // 监听密码修改表单提交
    passwordForm.addEventListener(
        "submit",
        async function (event) {
            event.preventDefault();
            // 防止重复提交
            if (submitButton.disabled) {
                return;
            }
            // 检查登录状态
            if (!authState.accessToken) {
                showPasswordMessage(
                    "Please sign in again.",
                    "error"
                );
                return;
            }
            // 获取密码
            const currentPassword =
                currentPasswordInput.value;
            const newPassword =
                newPasswordInput.value;
            const confirmPassword =
                confirmPasswordInput.value;
            // 检查当前密码
            if (!currentPassword) {
                showPasswordMessage(
                    "Please enter your current password.",
                    "error"
                );
                return;
            }
            // 检查新密码长度
            if (
                newPassword.length < 8 ||
                newPassword.length > 128
            ) {
                showPasswordMessage(
                    "New password must contain 8-128 characters.",
                    "error"
                );
                return;
            }
            // 检查两次密码是否一致
            if (newPassword !== confirmPassword) {
                showPasswordMessage(
                    "New passwords do not match.",
                    "error"
                );
                return;
            }
            // 保存按钮原始文字
            const originalButtonText =
                submitButton.textContent;
            // 禁止重复提交
            submitButton.disabled = true;
            cancelButton.disabled = true;
            submitButton.textContent =
                "Changing Password...";
            try {
                // 调用后端修改密码接口
                await changeCurrentUserPassword(
                    currentPassword,
                    newPassword
                );
                passwordForm.reset();
                clearAuthState();
                window.location.replace("./login.html?password_changed=1");
            } catch (error) {
                console.error(
                    "Password change failed:",
                    error
                );
                // 处理错误
                if (
                    error.status === 401 ||
                    error.status === 403
                ) {
                    showPasswordMessage(
                        "Your session has expired. Please sign in again.",
                        "error"
                    );
                } else if (!error.status) {
                    showPasswordMessage(
                        "Unable to connect to the server. Please try again.",
                        "error"
                    );
                } else {
                    showPasswordMessage(
                        error.message,
                        "error"
                    );
                }
            } finally {
                // 恢复按钮状态
                submitButton.disabled = false;
                cancelButton.disabled = false;
                submitButton.textContent =
                    originalButtonText;
            }
        }
    );
}


// ==========================================
// 认证状态设置
// ==========================================
function setAuthState(accessToken, currentUser) {

    // 保存 Token 到浏览器
    sessionStorage.setItem(
        AUTH_STORAGE_KEY,
        accessToken
    );

    // 更新 JavaScript 认证状态
    authState = {
        accessToken: accessToken,
        currentUser: currentUser,
        isAuthenticated: true
    };

    // 更新 Logout 按钮
    updateLogoutButton();

    console.log("Authentication state updated.");
}

// ==========================================
// 清除认证状态
// ==========================================
function clearAuthState() {
    // 删除浏览器中保存的 Token，只删除指定的access_token不会清楚浏览器其他无关数据
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
    // 重置 JavaScript 认证状态
    authState = {
        accessToken: null,
        currentUser: null,
        isAuthenticated: false
    };
    //更新Logout按钮
    updateLogoutButton();
    console.log("Authentication state cleared.");
}

// ==========================================
// 用户主动退出登录，保留了用户名，但清空密码
// ==========================================

function logout() {

    // 第一步：清除认证状态，删除Token，重置用户状态
    clearAuthState();

    // 第二步：清空密码输入框
    const passwordInput = document.querySelector("#password");

    if (passwordInput) {
        passwordInput.value = "";
    }

    console.log("User logged out.");
    // 返回登录页面，并携带退出登录标记
    window.location.replace("./login.html?logged_out=1");
}

// ==========================================
// 更新 Logout 按钮显示状态
// ==========================================

function updateLogoutButton() {

    // 获取 Logout 按钮
    const logoutButton = document.querySelector("#logout-button");

    // 如果当前页面没有这个按钮，直接结束
    if (!logoutButton) {
        return;
    }

    // 已登录：显示按钮
    // 未登录：隐藏按钮
    logoutButton.hidden = !authState.isAuthenticated;
}


// ==========================================
// 恢复登录状态 + Protected Route Guard
// ==========================================

async function restoreAuthSession() {

    // 判断当前是否为受保护页面，把判断结果true或false存到isProtectedPage
    const isProtectedPage =
        document.body.dataset.page === "protected";//===表示严格相等，比较时不会自动转换类型

    // 获取浏览器保存的 JWT Token
    const savedToken = sessionStorage.getItem(
        AUTH_STORAGE_KEY
    );

    // 获取页面元素
    const protectedApp = document.querySelector(
        "#protected-app"
    );
    const authStatus = document.querySelector(
        "#auth-status"
    );
    const welcomeMessage = document.querySelector(
        "#welcome-message"
    );
    const loginMessage = document.querySelector(
        "#login-message"
    );

    // ==========================================
    // 第一步：检查 Token 是否存在
    // ==========================================
    if (!savedToken) {
        console.log("No saved login session.");
        // 如果是受保护页面，未登录则跳转登录页面
        if (isProtectedPage) {
            window.location.replace("./login.html");
        }
        return null;
    }
    try {

        // ==========================================
        // 第二步：请求后端验证 Token
        // ==========================================
        const currentUser = await getCurrentUser(
            savedToken
        );

        // ==========================================
        // 第三步：恢复用户认证状态
        // ==========================================
        setAuthState(
            savedToken,
            currentUser
        );
        console.log("Login session restored.");

        // ==========================================
        // 第四步：根据当前页面执行不同操作
        // ==========================================
        if (isProtectedPage) {
            // 设置当前用户名
            if (welcomeMessage) {
                welcomeMessage.textContent =
                    `Welcome, ${currentUser.username}`;
            }
            // 新增：如果当前是 Profile 页面，渲染用户资料
            renderProfile(currentUser);
            // 显示受保护页面
            if (protectedApp) {
                protectedApp.hidden = false;
            }
            // 隐藏身份验证提示
            if (authStatus) {
                authStatus.hidden = true;
            }

            // ==========================================
            // 自动加载首页收藏列表
            // ==========================================

            // 只有存在收藏列表容器的页面才执行
            // index.html 有 #bookmark-list
            // Profile 页面没有该元素
            if (
                document.querySelector("#bookmark-list") &&
                !bookmarksAutoLoadStarted
            ) {

                // 标记已经启动自动加载
                bookmarksAutoLoadStarted = true;

                // 自动加载收藏列表
                // 不使用 await，避免收藏请求阻塞页面认证流程
                refreshBookmarkWorkspace({ resources: ["folders", "categories", "tags"] })
                    .then(({ bookmarks }) => {
                        if (bookmarks === null) {
                            bookmarksAutoLoadStarted = false;
                        }
                    })
                    .finally(() => {
                        if (categoryControls) {
                            categoryControls.disabled = false;
                        }
                        if (tagControls) {
                            tagControls.disabled = false;
                        }
                    })
                    .catch(error => {

                        console.error(
                            "Failed to initialize bookmarks:",
                            error
                        );

                        bookmarksAutoLoadStarted = false;

                    });
            }
        } else {
            // 如果用户已经登录，却访问登录页面
            // 自动跳转到主页
            window.location.replace("./index.html");
        }
        return currentUser;
    } catch (error) {
        // ==========================================
        // 第五步：处理 Token 验证失败
        // ==========================================
        if (
            error.status === 401 ||
            error.status === 403
        ) {
            // Token 无效，清除认证状态
            clearAuthState();
            if (isProtectedPage) {
                // 受保护页面：跳转登录页面
                window.location.replace("./login.html");
            } else if (loginMessage) {

                // 登录页面：提示重新登录
                loginMessage.textContent =
                    "Your saved session has expired. Please sign in again.";
                loginMessage.classList.remove("success");
                loginMessage.classList.add("error");
            }
            console.log("Saved session is invalid.");

        } else {
            // ==========================================
            // 第六步：处理网络错误
            // ==========================================

            // 网络错误不能直接清除 Token
            console.error(
                "Unable to verify saved session:",
                error
            );
            if (isProtectedPage && authStatus) {
                authStatus.textContent =
                    "Unable to verify your session. Please check your connection and reload.";
                authStatus.classList.add("error");
            } else if (loginMessage) {
                loginMessage.textContent =
                    "Unable to verify your saved session. Please check your connection.";

                loginMessage.classList.remove("success");
                loginMessage.classList.add("error");
            }
        }
        return null;
    }
}


// ==========================================
//后端健康检查
// ==========================================

    async function checkBackend() {
        if (!statusElement) {
            return;
        }
        // 页面初始状态
        statusElement.textContent = "Connecting...";

        try {

            // 调用统一请求函数
            // 默认 GET 请求，访问后端 /health
            const data = await apiRequest("/health");

            // 将返回的 JavaScript 对象转换成字符串
            // 并显示在网页上
            statusElement.textContent =
                "Backend connected: " + JSON.stringify(data);

            console.log("Backend connected:", data);

        } catch (error) {

            // 请求失败时显示错误信息
            statusElement.textContent =
                "Connection failed: " + error.message;

            // 在浏览器开发者工具 Console 中输出错误
            console.error("Backend connection failed:", error);

        }
    }


// ==========================================
//获取登录页面的 HTML 元素
// ==========================================

// 获取登录表单
    const loginForm = document.querySelector("#login-form");


// ==========================================
// 绑定全局 Logout 事件
// ==========================================
    const logoutButton =
        document.querySelector("#logout-button");

    if (logoutButton) {
        logoutButton.addEventListener("click", logout);
    }


// 只有登录页面存在登录表单，才绑定登录事件
// 这是因为 app.js 也可能被其他页面使用
    if (loginForm) {

        // 获取用户名输入框
        const usernameInput = document.querySelector("#username");

        // 获取密码输入框
        const passwordInput = document.querySelector("#password");

        // 获取登录反馈信息区域
        const loginMessage = document.querySelector("#login-message");

        // 检查页面跳转来源
        //用来在用户注册成功，跳转到登录页后显示一次“注册成功，请登录”的提示
        const urlParams = new URLSearchParams(
            window.location.search
        );
        // 处理退出登录成功提示
        if (
            urlParams.get("logged_out") === "1" &&
            loginMessage
        ) {
            loginMessage.textContent =
                "You have been logged out.";

            loginMessage.classList.remove("error");
            loginMessage.classList.add("success");
        }
        else if (urlParams.get("password_changed") === "1" && loginMessage) {
            loginMessage.textContent = "Password changed successfully. Please sign in again.";
            loginMessage.classList.remove("error");
            loginMessage.classList.add("success");
        }
        // 处理注册成功提示
        else if (
            urlParams.get("registered") === "1" &&
            loginMessage
        ) {
            loginMessage.textContent =
                "Registration successful. Please sign in.";

            loginMessage.classList.remove("error");
            loginMessage.classList.add("success");
        }
        // 清除 URL 中的一次性标记
        urlParams.delete("registered");
        urlParams.delete("logged_out");
        urlParams.delete("password_changed");
        // 保留其他 URL 参数
        const remainingQuery = urlParams.toString();
        // 清理地址栏
        window.history.replaceState(
            {},
            document.title,
            window.location.pathname +
            (remainingQuery ? `?${remainingQuery}` : "") +
            window.location.hash
        );

        // 获取登录按钮
        const loginButton = document.querySelector("#login-button");

        // ==========================================
        // 监听表单提交事件
        // ==========================================

        loginForm.addEventListener("submit", async function (event) {

            // 阻止浏览器默认的表单提交和页面刷新
            event.preventDefault();


            // ==========================================
            // 获取用户输入
            // ==========================================

            // 获取用户名，并去除前后空格
            const username = usernameInput.value.trim();

            // 获取密码
            // 注意：不随意去除密码前后的空格
            const password = passwordInput.value;


            // ==========================================
            // 清除之前的反馈信息
            // ==========================================

            //清除之前的提示信息，textContent修改元素内部的文字
            loginMessage.textContent = "";
            //移除之前的状态，这就是JavaScript和CSS之间的配合，classList管理元素的CSS类名
            loginMessage.classList.remove("success", "error");


            // ==========================================
            // 表单验证
            // ==========================================

            // 检查用户名和密码是否为空
            if (!username || !password) {

                loginMessage.textContent =
                    "Username and password cannot be empty.";

                loginMessage.classList.add("error");

                return;
            }

            // 保存按钮原来的文字
            const originalButtonText = loginButton.textContent;
            // 防止用户重复点击
            loginButton.disabled = true;
            loginButton.textContent = "Signing in...";
            try {
                // 第一步：调用登录 API，获取 JWT Token
                const tokenData = await login(username, password);
                // 检查后端是否返回 Token
                if (!tokenData.access_token) {
                    throw new Error("Login response did not include access_token");
                }
                // 第二步：使用 Token 获取当前用户
                const currentUser = await getCurrentUser(
                    tokenData.access_token
                );

                // 第三步：身份验证通过后保存 Token
                /*sessionStorage 在当前浏览器标签页会话中保存数据，能够在当前标签会话中
                保存Token，页面刷新仍可以读取，选择它为了完成当前Bearer Token认证流程*/
                setAuthState(
                    tokenData.access_token,
                    currentUser
                );
                // 清空密码输入框
                passwordInput.value = "";
                // 显示登录成功信息
                loginMessage.textContent =
                    `Login successful! Welcome, ${currentUser.username}.`;

                loginMessage.classList.add("success");
                // 在控制台查看当前用户信息
                console.log("User authenticated successfully.");
                // 登录成功，进入受保护主页
                window.location.replace("./index.html");
            } catch (error) {
                // 显示后端返回的错误信息
                loginMessage.textContent = error.message;
                loginMessage.classList.add("error");
                console.error("Login failed:", error);
            } finally {
                // 无论成功还是失败，都恢复按钮
                loginButton.disabled = false;
                loginButton.textContent = originalButtonText;
            }
        });

    }


// ==========================================
// 注册页面交互
// ==========================================
const registerForm = document.querySelector("#register-form");
// 只有注册页面存在注册表单，才绑定事件
if (registerForm) {
    const usernameInput = document.querySelector(
        "#register-username"
    );
    const emailInput = document.querySelector(
        "#register-email"
    );
    const passwordInput = document.querySelector(
        "#register-password"
    );
    const confirmPasswordInput = document.querySelector(
        "#confirm-password"
    );
    const registerMessage = document.querySelector(
        "#register-message"
    );
    const registerButton = document.querySelector(
        "#register-button"
    );
    // 监听注册表单提交
    registerForm.addEventListener(
        "submit",
        async function (event) {
            // 阻止浏览器默认提交
            event.preventDefault();
            // 获取用户输入
            const username = usernameInput.value.trim();
            const email = emailInput.value.trim();
            const password = passwordInput.value;
            const confirmPassword = confirmPasswordInput.value;
            // 清除旧提示
            registerMessage.textContent = "";
            registerMessage.classList.remove(
                "success",
                "error"
            );
            // 验证用户名
            if (username.length < 3 || username.length > 50) {
                registerMessage.textContent =
                    "Username must contain 3-50 characters.";
                registerMessage.classList.add("error");
                return;
            }
            // 验证邮箱
            if (
                !emailInput.checkValidity() ||
                email.length < 5 ||
                email.length > 255
            ) {
                registerMessage.textContent =
                    "Please enter a valid email address.";
                registerMessage.classList.add("error");
                return;
            }
            // 验证密码长度
            if (password.length < 8 || password.length > 128) {
                registerMessage.textContent =
                    "Password must contain 8-128 characters.";
                registerMessage.classList.add("error");
                return;
            }
            // 验证两次密码是否一致
            if (password !== confirmPassword) {
                registerMessage.textContent =
                    "Passwords do not match.";
                registerMessage.classList.add("error");
                return;
            }
            // 保存按钮原始文字
            const originalButtonText =
                registerButton.textContent;
            // 防止重复提交
            registerButton.disabled = true;
            registerButton.textContent =
                "Creating account...";
            try {
                // 调用后端注册接口
                await registerUser(
                    username,
                    email,
                    password
                );
                // 显示成功信息
                registerMessage.textContent =
                    "Registration successful. Redirecting to login...";
                registerMessage.classList.add("success");
                // 注册成功不代表已经登录
                // 跳转登录页面
                window.location.replace(
                    "./login.html?registered=1"
                );
            } catch (error) {
                // 根据 HTTP 状态码显示错误
                if (error.status === 409) {
                    registerMessage.textContent =
                        "Username or email already registered.";
                } else if (error.status === 422) {
                    registerMessage.textContent =
                        "Invalid registration data. Please check your inputs.";
                } else {
                    registerMessage.textContent =
                        error.status
                            ? error.message
                            : "Unable to connect to the server.";
                }
                registerMessage.classList.add("error");
            } finally {
                // 恢复按钮状态
                registerButton.disabled = false;

                registerButton.textContent =
                    originalButtonText;
            }
        }
    );
}


// ==========================================
//执行后端健康检查
// ==========================================

// 页面加载时检查后端连接
checkBackend();

// 初始化个人资料编辑功能
initializeProfileEditor();

// 初始化修改密码功能
initializePasswordChanger();

// 页面加载时恢复用户登录状态
restoreAuthSession();
