//工作台布局，收藏卡片，侧边栏及空状态渲染
import { t, esc, icon, brand, tool, preferences, retry } from "./ui.js";
import { sites } from "./icons.js";

export const groups = {
  folders: { label: t("文件夹", "Folders"), field: "folder_id", none: t("无文件夹", "No folder") },
  categories: { label: t("分类", "Categories"), field: "category_id", none: t("无分类", "No category") },
  tags: { label: t("标签", "Tags"), field: "tag_id" },
};
export const keys = Object.keys(groups);
export const all = t("全部收藏", "All bookmarks");
export const add = t("新增收藏", "Add bookmark");
export const edit = t("编辑收藏", "Edit bookmark");
export const reset = t("清除筛选", "Clear filters");
export const filter = t("筛选", "Filter");
export const views = {
  grid: ["LayoutGrid", t("卡片", "Cards")],
  list: ["List", t("列表", "List")],
  compact: ["ListCollapse", t("紧凑", "Compact")],
};
export const sortNames = {
  created_at: t("添加时间", "Date added"),
  title: t("标题", "Title"),
  id: "ID",
};
export const more = t("加载更多", "Load more");
const actions = t("更多操作", "More actions");
const search = t("搜索收藏…", "Search bookmarks…");
const color = (id) => "tone" + (id % 5);
export function layout(user) {
  return `<div id="shell">
 <button id="shade" tabindex="-1" aria-label="${t("关闭导航", "Close navigation")}"></button>
 <aside id="sidebar">
 ${brand}
 <nav>
 <button id="all" data-action="all">${icon("Bookmark", 21)}${all}<small id="total"></small></button>
 ${keys
   .map(
     (key) => `<section data-group="${key}">
 <header><button class="toggle" data-action="toggle" aria-expanded="true">${icon("ChevronDown", 16)}${groups[key].label}</button>
 ${tool("create", "Plus", t("新建", "New ") + groups[key].label)}</header>
 <div id="${key}" class="group"></div></section>`,
   )
   .join("")}
 </nav></aside>
 <main class="workspace">
 <header class="top">
 ${tool("nav", "Menu", t("切换侧栏", "Toggle sidebar"), 'aria-controls="sidebar"')}
 ${brand}
 <form role="search"><label class="search">${icon("Search", 21)}
 <input type="search" maxlength="100" aria-label="${search}" placeholder="${search}" autocomplete="off"><kbd>Ctrl K</kbd></label></form>
 <button class="primary add" data-action="add" aria-label="${add}">${icon("Plus", 21)}<span>${add}</span></button>
 <button id="avatar" data-action="account" aria-label="${t("用户菜单", "Account menu")}" aria-expanded="false"><b>${esc(Array.from(user.username)[0]?.toUpperCase())}</b>${icon("ChevronDown", 17)}</button>
 <div id="account" class="popover" hidden>
 <strong>${esc(user.username)}</strong>
 <a href="./profile.html">${icon("UserRound")}${t("个人资料", "Profile")}</a>
 ${preferences()}
 <small id="health" role="status"></small>
 <button data-action="logout">${icon("LogOut")}${t("退出登录", "Sign out")}</button></div>
 </header>
 <div class="content">
 <div class="bar"><h1><span id="heading">${all}</span> <small id="count"></small></h1>
 <div class="tools"><button data-action="filter" aria-label="${filter}">${icon("Funnel")}<span>${filter}</span></button>
 <button data-action="sort" id="sort" aria-label="${t("排序", "Sort")}"></button>
 <div class="views">${Object.entries(views)
   .map(([key, [name, label]]) => tool("view", name, label, `data-mode="${key}"`))
   .join("")}</div></div></div>
 <div id="filters"></div>
 <div id="warning" role="alert" hidden><span></span><button data-action="retry">${icon("RefreshCw", 16)}${retry}</button></div>
 <div id="bookmarks"></div>
 <button id="more" data-action="more" hidden>${more}</button>
 </div></main>
 <div id="actions" class="popover" hidden></div></div>`;
}
export function groupRows(key, items, selected) {
  if (!items.length) return `<p class="muted">${t("暂无", "No ") + groups[key].label}</p>`;
  return items
    .map(({ id, name }) => {
      const tags = key === "tags";
      const symbol = tags
        ? "#"
        : key === "folders"
          ? icon("Folder")
          : `<i class="dot ${color(id)}"></i>`;
      return `<div data-id="${id}" class="row ${tags ? "chip " + color(id) : ""}">
 <button data-action="select" title="${esc(name)}" aria-pressed="${id === selected}">${symbol}<span>${esc(name)}</span>
 ${key === "folders" ? `<small id="folder-${id}"></small>` : ""}</button>
 ${tool("actions", "Ellipsis", actions + " · " + name)}</div>`;
    })
    .join("");
}
export function options(key, items, selected, first) {
  return `<label><span>${groups[key].label}</span><select name="${groups[key].field}"><option value="">${first}</option>
 ${items.map((item) => `<option value="${item.id}" ${item.id === selected ? "selected" : ""}>${esc(item.name)}</option>`).join("")}</select></label>`;
}
// 只使用本地 SVG，避免收藏网址或内网域名泄露给第三方图标服务。
function logo(host) {
  const known = Object.keys(sites).find((domain) => host === domain || host.endsWith("." + domain));
  if (known) return `<svg class="site" viewBox="0 0 24 24" aria-hidden="true">${sites[known]}</svg>`;
  return `<span class="site ${color(host.charCodeAt(0) || 0)}">${esc(host[0]?.toUpperCase() || "?")}</span>`;
}
export function safeUrl(value) {
  try {
    const url = new URL(value);
    if (["http:", "https:"].includes(url.protocol)) return url;
  } catch {
    /* 旧数据可能不是合法网址，保留编辑和删除入口。 */
  }
}
export function card(item, lookup) {
  const url = safeUrl(item.url);
  const host = url?.hostname.replace(/^www\./, "") || "";
  const folder = lookup.folders.get(item.folder_id);
  const category = lookup.categories.get(item.category_id);
  const tags = item.tag_ids.filter((id) => lookup.tags.has(id));
  return `<article data-id="${item.id}" class="card">
 <a class="site-link" ${url ? `href="${esc(url.href)}" target="_blank" rel="noopener noreferrer"` : ""} title="${esc(item.url)}">
 ${logo(host)}<div><h3 title="${esc(item.title)}">${esc(item.title)}</h3><span>${esc(host || item.url)}</span></div></a>
 ${tool("actions", "Ellipsis", actions + " · " + item.title)}
 <p title="${esc(item.description)}">${esc(item.description)}</p>
 <div class="badges">
 ${category ? `<button data-action="category" data-key="${item.category_id}" class="chip ${color(item.category_id)}">${esc(category)}</button>` : ""}
 ${tags.map((id) => `<button data-action="tag" data-key="${id}" class="chip ${color(id)}">${esc(lookup.tags.get(id))}</button>`).join("")}
 </div><footer><span>${icon("Folder", 17)}<span>${esc(folder || groups.folders.none)}</span></span><time>${esc(item.created_at?.slice(0, 10))}</time></footer></article>`;
}
export function empty(filtered) {
  return `<section class="empty"><div class="art">${icon("Bookmark", 42)}${icon("Plus", 18)}</div>
 <h2>${filtered ? t("没有符合条件的收藏", "No matches") : t("保存你的第一个链接", "Save your first link")}</h2>
 <p>${filtered ? t("试试其他关键词，或清除筛选条件。", "Try another keyword or clear your filters.") : t("把常用网站和想读的文章收在这里。", "Keep useful sites and articles in one place.")}</p>
 <button class="primary" data-action="${filtered ? "all" : "add"}">${filtered ? reset : icon("Plus") + add}</button></section>`;
}
