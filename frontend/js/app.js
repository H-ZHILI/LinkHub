import { $, t, esc, brand, bindPreferences, retry } from "./ui.js";
import { request, token, signOut } from "./api.js";

const page = document.body.dataset.page;
const root = $("#app");
const url = new URL(location.href);
for (const key of ["username", "password"]) url.searchParams.delete(key);
history.replaceState(null, "", url);
const guest = page === "login" || page === "register";

async function start() {
  if (token()) {
    const user = await request("/api/auth/me");
    if (guest) return location.replace("./index.html");
    if (page === "index") {
      const { workspace } = await import("./workspace.js");
      workspace(root, user);
    } else {
      const { profile } = await import("./account.js");
      profile(root, user);
    }
  } else if (guest) {
    const { auth } = await import("./account.js");
    auth(root, page, url.searchParams);
  } else return location.replace("./login.html");
  bindPreferences();
}
start().catch((error) => {
  root.innerHTML = `<main class="center"><section class="panel">${brand}<p class="error" role="alert">${esc(error.message)}</p>
 <button id="retry">${retry}</button> <button id="logout">${t("退出登录", "Sign out")}</button></section></main>`;
  $("#retry").onclick = () => location.reload();
  $("#logout").onclick = () => signOut();
});
// 从浏览器往返缓存恢复页面时重新验证身份，避免退出后显示旧用户数据。
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
