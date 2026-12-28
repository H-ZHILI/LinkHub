//公共组件，主题，国际化及表单控制
import { icons } from "./icons.js";
export const $ = (selector, root = document) => root.querySelector(selector);
export const lang = localStorage.getItem("lh.lang") === "en" ? "en" : "zh-CN";
export const t = (zh, en) => (lang === "en" ? en : zh);
document.documentElement.lang = lang;
const theme = localStorage.getItem("lh.theme") || "system";
const dark = matchMedia("(prefers-color-scheme: dark)");
function applyTheme(value) {
  document.documentElement.dataset.theme =
    value === "system" ? (dark.matches ? "dark" : "light") : value;
}
applyTheme(theme);
dark.addEventListener("change", () => applyTheme(localStorage.getItem("lh.theme") || "system"));

// 所有来自用户的文本进入 HTML 模板前统一转义，网址还需单独校验协议。
export function esc(text) {
  return String(text ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
}
export function icon(name, size = 19) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}
export function tool(action, name, label, extra = "") {
  return `<button type="button" class="tool" data-action="${action}" title="${esc(label)}" aria-label="${esc(label)}" ${extra}>${icon(name)}</button>`;
}
export const brand =
  '<a href="./index.html" class="brand"><img src="./css/logo.svg" alt="" width="32" height="32">LinkHub</a>';
export const cancel = t("取消", "Cancel");
export const save = t("保存", "Save");
export const remove = t("删除", "Delete");
export const retry = t("重试", "Retry");
export function preferences() {
  return `<div class="prefs"><select aria-label="${t("主题", "Theme")}" id="theme">
 ${[
   ["system", t("跟随系统", "System")],
   ["light", t("浅色", "Light")],
   ["dark", t("深色", "Dark")],
 ]
   .map(
     ([v, label]) =>
       `<option value="${v}" ${v === (localStorage.getItem("lh.theme") || "system") ? "selected" : ""}>${label}</option>`,
   )
   .join("")}</select>
 <button type="button" id="language">${icon("Languages", 16)} ${t("English", "中文")}</button></div>`;
}
export function bindPreferences() {
  $("#theme").onchange = (e) => {
    applyTheme(e.target.value);
    localStorage.setItem("lh.theme", e.target.value);
  };
  $("#language").onclick = () => {
    localStorage.setItem("lh.lang", t("en", "zh-CN"));
    location.reload();
  };
}
export function toast(message, error = false) {
  const node = document.createElement("div");
  node.className = error ? "toast error" : "toast";
  node.innerHTML = icon(error ? "TriangleAlert" : "CircleCheck") + esc(message);
  $("#toasts").append(node);
  setTimeout(() => node.remove(), 3500);
}
export const dialog = $("#dialog");
export function openForm({ title, body, submit = save, kind = "", onSave }) {
  dialog.className = kind;
  dialog.innerHTML = `<form method="dialog">
 <header><h2 id="dialog-title">${title}</h2>${tool("cancel", "X", cancel)}</header>
 <div class="fields">${body}<p role="alert" class="error"></p></div>
 <footer><button type="button" data-action="cancel">${cancel}</button><button class="${kind === "danger" ? "red" : "primary"}" type="submit">${submit}</button></footer></form>`;
  const form = $("form", dialog);
  dialog.oncancel = (e) => {
    if (form.dataset.busy) e.preventDefault();
  };
  dialog.querySelectorAll("[data-action=cancel]").forEach((btn) => (btn.onclick = () => dialog.close()));
  submitForm(form, async (fields) => {
    await onSave(fields);
    dialog.close();
  });
  dialog.showModal();
}
export function submitForm(form, action) {
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (form.dataset.busy) return;
    const fields = new FormData(form);
    const btn = $("[type=submit]", form);
    const old = btn.textContent;
    const error = $("[role=alert]", form);
    error.textContent = "";
    form.dataset.busy = "true";
    const controls = Array.from(form.elements).filter((x) => !x.disabled);
    controls.forEach((x) => (x.disabled = true));
    btn.textContent = t("处理中…", "Working…");
    try {
      await action(fields);
    } catch (err) {
      error.textContent = err.message;
    } finally {
      delete form.dataset.busy;
      controls.forEach((x) => (x.disabled = false));
      btn.textContent = old;
    }
  };
}
export function field(name, label, type = "text", attrs = "") {
  return `<label><span>${label}</span><input name="${name}" type="${type}" required ${attrs}></label>`;
}
export function required(value) {
  if (!value?.trim())
    throw Error(t("请填写必填项，不能只输入空格。", "Please complete the required fields."));
  return value.trim();
}
