//新增弹窗，编辑抽屉，筛选，排序及删除确认
import { t, esc, field, openForm, required, remove, icon, save } from "./ui.js";
import { groups, keys, options, add, edit, sortNames, safeUrl, filter } from "./views.js";

export function bookmarkEditor(data, item, filters, commit) {
  const selected = item || filters;
  const tags = item?.tag_ids || (filters.tag_id ? [filters.tag_id] : []);
  openForm({
    title: item ? edit : add,
    kind: item ? "drawer" : "",
    submit: t("保存收藏", "Save bookmark"),
    body:
      field(
        "url",
        t("网站地址", "Website") + " <em>*</em>",
        "url",
        `autofocus placeholder="https://" value="${esc(item?.url)}"`,
      ) +
      field(
        "title",
        sortNames.title + " <em>*</em>",
        "text",
        `maxlength="200" value="${esc(item?.title)}"`,
      ) +
      `<label><span>${t("描述", "Description")}</span><textarea rows="4" name="description">${esc(item?.description)}</textarea></label>
 <div class="pair">${["folders", "categories"].map((key) => options(key, data[key], selected[groups[key].field], groups[key].none)).join("")}</div>
 <fieldset><legend>${groups.tags.label}</legend><div class="choices">
 ${data.tags.map(({ id, name }) => `<label class="chip tone${id % 5}"><input type="checkbox" name="tags" value="${id}" ${tags.includes(id) ? "checked" : ""}>${esc(name)}${icon("Check", 15)}</label>`).join("") || t("暂无标签，可在侧栏创建。", "Create tags in the sidebar.")}</div></fieldset>`,
    onSave: (fields) => {
      const url = fields.get("url").trim();
      if (!safeUrl(url)) throw Error(t("请填写 HTTP 或 HTTPS 网址。", "Use an HTTP or HTTPS URL."));
      return commit("bookmarks", item?.id, {
        url,
        title: required(fields.get("title")),
        description: fields.get("description").trim() || null,
        folder_id: Number(fields.get("folder_id")) || null,
        category_id: Number(fields.get("category_id")) || null,
        tag_ids: fields.getAll("tags").map(Number),
      });
    },
  });
}
export function groupEditor(key, item, commit) {
  openForm({
    title: (item ? t("重命名", "Rename ") : t("新建", "New ")) + groups[key].label,
    body: field(
      "name",
      t("名称", "Name"),
      "text",
      `maxlength="100" autofocus value="${esc(item?.name)}"`,
    ),
    onSave: (fields) => commit(key, item?.id, { name: required(fields.get("name")) }),
  });
}
export function confirmDelete(key, item, commit) {
  openForm({
    title: t("确认删除？", "Confirm deletion"),
    kind: "danger",
    submit: remove,
    body: `<strong>${esc(item.title ?? item.name)}</strong><p>${key === "bookmarks" ? t("此操作无法撤销。", "This cannot be undone.") : t("只会移除关联，已有收藏将保留。", "Linked bookmarks will be kept.")}</p>`,
    onSave: () => commit(key, item.id),
  });
}
export function filterEditor(data, filters, apply) {
  openForm({
    title: filter,
    submit: t("应用", "Apply"),
    body: keys
      .map((key) => options(key, data[key], filters[groups[key].field], t("全部", "All")))
      .join(""),
    onSave: (fields) => {
      for (const [key, value] of fields) filters[key] = Number(value) || null;
      apply();
    },
  });
}
export function sortEditor(filters, apply) {
  const dropdown = (key, labels) =>
    `<select name="${key}" aria-label="${key}">${Object.entries(labels)
      .map(
        ([v, label]) => `<option value="${v}" ${filters[key] === v ? "selected" : ""}>${label}</option>`,
      )
      .join("")}</select>`;
  openForm({
    title: t("排序", "Sort"),
    submit: save,
    body:
      dropdown("sort_by", sortNames) +
      dropdown("order", { desc: t("降序 ↓", "Descending ↓"), asc: t("升序 ↑", "Ascending ↑") }),
    onSave: (fields) => {
      Object.assign(filters, Object.fromEntries(fields));
      apply();
    },
  });
}
