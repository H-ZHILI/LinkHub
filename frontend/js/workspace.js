//工作台核心业务交互及状态管理
import { $, t, esc, icon, toast, dialog, remove } from "./ui.js";
import {
  layout,
  groups,
  keys,
  views,
  sortNames,
  card,
  empty,
  groupRows,
  all,
  more,
  reset,
} from "./views.js";
import { bookmarkEditor, groupEditor, confirmDelete, filterEditor, sortEditor } from "./editors.js";
import { request, signOut } from "./api.js";

const pageSize = 20;
const query = (params) => request("/api/bookmarks?" + new URLSearchParams(params));
const narrow = matchMedia("(max-width: 960px)");

//初始化整个工作台
export function workspace(root, user) {
  root.innerHTML = layout(user);
  const shell = $("#shell"),
    results = $("#bookmarks"),
    input = $(".search input");
  const account = $("#account"),
    actions = $("#actions"),
    loadMore = $("#more");
  const data = { folders: [], categories: [], tags: [], bookmarks: [] };
  const filters = { sort_by: "created_at", order: "desc" };
  let mode = localStorage.getItem("lh.mode");
  if (!Object.hasOwn(views, mode)) mode = "grid";
  let lookup = {},
    page = 0,
    version = 0,
    inventory = 0,
    timer,
    ready = false,
    loading = false;
  let target;
  const errors = new Map();
  const active = () => keys.filter((key) => filters[groups[key].field]);
  const filtered = () => !!filters.q || active().length > 0;

  //管理请求失败提示
  function warning(source, error) {
    if (error) errors.set(source, error.message);
    else errors.delete(source);
    $("#warning").hidden = !errors.size;
    $("#warning span").textContent = Array.from(errors.values()).join(" · ");
  }
  //切换三种收藏展示模式
  function updateMode() {
    results.className = mode;
    document
      .querySelectorAll("[data-mode]")
      .forEach((button) => button.setAttribute("aria-pressed", button.dataset.mode === mode));
  }
  //渲染当前筛选条件
  function showFilters() {
    const selected = active();
    $("#all").setAttribute("aria-pressed", !filtered());
    for (const key of keys) {
      const id = filters[groups[key].field];
      document
        .querySelectorAll("#" + key + " .row")
        .forEach((row) =>
          $("[data-action=select]", row).setAttribute("aria-pressed", Number(row.dataset.id) === id),
        );
    }
    const name = (key) => lookup[key].get(filters[groups[key].field]);
    $("#heading").textContent = filters.q
      ? t("搜索结果", "Search results")
      : selected.length === 1
        ? name(selected[0])
        : selected.length
          ? t("筛选结果", "Filtered")
          : all;
    $("#sort").innerHTML =
      `<span>${sortNames[filters.sort_by]}</span>${icon(filters.order === "asc" ? "ArrowUp" : "ArrowDown", 17)}`;
    $("#filters").innerHTML = filtered()
      ? selected
          .map(
            (key) =>
              `<button data-action="clear" data-group="${key}">${esc(name(key))}${icon("X", 14)}</button>`,
          )
          .join("") + `<button data-action="all">${reset}</button>`
      : "";
  }
  // 搜索、翻页和刷新可能交错完成，只有最新请求可以改写结果与分页状态。
  async function load(append = false) {
    if (!ready || (append && (loading || loadMore.hidden || loadMore.disabled))) return;
    clearTimeout(timer);
    const id = ++version;
    const next = append ? page + 1 : 1;
    const params = { page: next, limit: pageSize };
    for (const [key, value] of Object.entries(filters)) if (value) params[key] = value;
    showFilters();
    loading = true;
    warning("bookmarks");
    results.setAttribute("aria-busy", "true");
    loadMore.disabled = true;
    if (append) loadMore.textContent = t("加载中…", "Loading…");
    else {
      $("#count").textContent = "";
      loadMore.hidden = true;
      results.innerHTML = '<div class="skeleton"></div>'.repeat(6);
    }
    try {
      const response = await query(params);
      if (id !== version) return;
      page = next;
      data.bookmarks = append ? data.bookmarks.concat(response.items) : response.items;
      $("#count").textContent = response.total;
      if (!filtered()) $("#total").textContent = response.total;
      if (!append) results.replaceChildren();
      if (!response.total) results.innerHTML = empty(filtered());
      else
        results.insertAdjacentHTML(
          "beforeend",
          response.items.map((item) => card(item, lookup)).join(""),
        );
      loadMore.hidden = !response.has_next;
    } catch (error) {
      if (id === version) {
        if (!append) results.replaceChildren();
        warning("bookmarks", error);
      }
    } finally {
      if (id === version) {
        loading = false;
        results.removeAttribute("aria-busy");
        loadMore.textContent = more;
        loadMore.disabled = false;
      }
    }
  }
  // 后端只提供分页总数。限制并发，避免文件夹多时同时发出大量请求。
  async function counts(id) {
    let cursor = 0;
    const jobs = [null, ...data.folders];
    async function worker() {
      while (id === inventory && cursor < jobs.length) {
        const folder = jobs[cursor++];
        try {
          const result = await query(folder ? { folder_id: folder.id, limit: 1 } : { limit: 1 });
          if (id === inventory) $(folder ? "#folder-" + folder.id : "#total").textContent = result.total;
        } catch (error) {
          if (id === inventory) warning("counts", error);
        }
      }
    }
    await Promise.all([worker(), worker(), worker()]);
  }
  //刷新工作台业务数据
  async function refresh() {
    const id = ++inventory;
    ++version;
    ready = false;
    clearTimeout(timer);
    results.removeAttribute("aria-busy");
    errors.clear();
    warning("groups");
    results.innerHTML = '<div class="skeleton"></div>'.repeat(6);
    loadMore.hidden = true;
    try {
      const lists = await Promise.all(keys.map((key) => request("/api/" + key)));
      if (inventory !== id) return;
      keys.forEach((key, index) => {
        data[key] = lists[index];
        lookup[key] = new Map(data[key].map((item) => [item.id, item.name]));
        const field = groups[key].field;
        if (!lookup[key].has(filters[field])) delete filters[field];
        $("#" + key).innerHTML = groupRows(key, data[key], filters[field]);
      });
      ready = true;
      load();
      counts(id);
    } catch (error) {
      if (id !== inventory) return;
      results.replaceChildren();
      warning("groups", error);
    }
  }
  //统一处理新增，修改，删除请求
  async function commit(key, id, body) {
    const method = !body ? "DELETE" : id ? "PUT" : "POST";
    await request("/api/" + key + (id ? "/" + id : ""), method, body);
    toast(!body ? t("已删除", "Deleted") : t("已保存", "Saved"));
    // 写入成功即关闭表单。刷新失败时只重试读取，避免重复创建。
    refresh();
  }
  //侧边栏展开和折叠
  function setNav(open) {
    shell.classList.toggle("open", narrow.matches && open);
    shell.classList.toggle("collapsed", !narrow.matches && !open);
    $("#sidebar").inert = !open;
    $(".workspace").inert = narrow.matches && open;
    $("[data-action=nav]").setAttribute("aria-expanded", open);
    if (narrow.matches && open) $("#all").focus();
  }
  const initNav = () => setNav(!narrow.matches && localStorage.getItem("lh.nav") !== "closed");
  narrow.addEventListener("change", initNav);
  initNav();
  function closeMenu() {
    account.hidden = actions.hidden = true;
    $("#avatar").setAttribute("aria-expanded", "false");
  }
  //显示更多操作菜单
  function showActions(button, key, item) {
    target = { key, item, button };
    // 移动端侧栏打开时，操作菜单仍在侧栏的可访问范围内。
    actions.innerHTML = `<button data-action="edit">${icon("Pencil", 16)}${key === "bookmarks" ? t("编辑", "Edit") : t("重命名", "Rename")}</button>
 <button data-action="delete" class="error">${icon("Trash2", 16)}${remove}</button>`;
    actions.hidden = false;
    const rect = button.getBoundingClientRect();
    actions.style.left =
      Math.max(8, Math.min(innerWidth - actions.offsetWidth - 8, rect.right - actions.offsetWidth)) +
      "px";
    actions.style.top =
      (rect.bottom + actions.offsetHeight + 8 > innerHeight
        ? rect.top - actions.offsetHeight
        : rect.bottom) + "px";
    $("button", actions).focus();
  }
  //选择分组筛选条件
  function select(key, id) {
    const field = groups[key].field;
    filters[field] = filters[field] === id ? null : id;
    load();
  }
  //清楚搜索及筛选条件
  function clear() {
    for (const key of keys) delete filters[groups[key].field];
    input.value = filters.q = "";
    load();
  }
  document.addEventListener("click", (e) => {
    const button = e.target.closest("[data-action]");
    const action = button?.dataset.action;
    if (!button && account.contains(e.target)) return;
    const wasOpen = !account.hidden;
    closeMenu();
    if (!action) return;
    if (action === "logout") return signOut();
    if (action === "nav") {
      const open = $("#sidebar").inert;
      setNav(open);
      if (!narrow.matches) localStorage.setItem("lh.nav", open ? "open" : "closed");
      return;
    }
    if (action === "account") {
      account.hidden = wasOpen;
      $("#avatar").setAttribute("aria-expanded", !wasOpen);
      return;
    }
    if (action === "retry") return refresh();
    if (action === "view") {
      const modes = Object.keys(views);
      mode = matchMedia("(max-width: 640px)").matches
        ? modes[(modes.indexOf(mode) + 1) % modes.length]
        : button.dataset.mode;
      localStorage.setItem("lh.mode", mode);
      updateMode();
      return;
    }
    const key = button.closest("[data-group]")?.dataset.group || "bookmarks";
    if (action === "toggle") {
      const list = $("#" + key);
      list.hidden = !list.hidden;
      button.setAttribute("aria-expanded", !list.hidden);
      return;
    }
    if (!ready) {
      if (errors.has("groups")) toast(t("请先重试加载分组。", "Retry loading groups first."), true);
      return;
    }
    if (narrow.matches && ["all", "select"].includes(action)) setNav(false);
    switch (action) {
      case "actions": {
        const id = Number(button.closest("[data-id]").dataset.id);
        showActions(
          button,
          key,
          data[key].find((x) => x.id === id),
        );
        break;
      }
      case "edit":
        if (target.key === "bookmarks") bookmarkEditor(data, target.item, filters, commit);
        else groupEditor(target.key, target.item, commit);
        break;
      case "delete":
        confirmDelete(target.key, target.item, commit);
        break;
      case "create":
        groupEditor(key, null, commit);
        break;
      case "add":
        bookmarkEditor(data, null, filters, commit);
        break;
      case "select":
        select(key, Number(button.closest("[data-id]").dataset.id));
        break;
      case "category":
        select("categories", Number(button.dataset.key));
        break;
      case "tag":
        select("tags", Number(button.dataset.key));
        break;
      case "all":
        clear();
        break;
      case "clear":
        delete filters[groups[key].field];
        load();
        break;
      case "sort":
        sortEditor(filters, () => load());
        break;
      case "filter":
        filterEditor(data, filters, () => load());
        break;
      case "more":
        load(true);
        break;
    }
  });
  $("#shade").onclick = () => setNav(false);
  window.addEventListener("resize", closeMenu);
  document.addEventListener(
    "scroll",
    () => {
      actions.hidden = true;
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    if (dialog.open) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      closeMenu();
      if (narrow.matches) setNav(false);
      input.focus();
      input.select();
    }
    if (e.key === "Escape") {
      if (!actions.hidden) target.button.focus();
      else if (!account.hidden) $("#avatar").focus();
      else if (narrow.matches) setNav(false);
      closeMenu();
    }
  });
  input.form.onsubmit = (e) => {
    e.preventDefault();
    filters.q = input.value.trim();
    load();
  };
  input.oninput = () => {
    // 输入时立即让在途请求失效，不等防抖结束。新关键词不能沿用旧列表的页码。
    ++version;
    loadMore.disabled = true;
    filters.q = input.value.trim();
    clearTimeout(timer);
    timer = setTimeout(() => load(), 260);
  };
  updateMode();
  refresh();
  request("/health")
    .then((response) => {
      $("#health").textContent =
        response.status === "ok" ? t("服务已连接", "Connected") : t("服务异常", "Unavailable");
    })
    .catch(() => ($("#health").textContent = t("连接失败", "Offline")));
}
