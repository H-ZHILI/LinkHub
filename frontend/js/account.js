//登录，注册，个人资料及密码修改
import {
  $,
  t,
  esc,
  brand,
  preferences,
  tool,
  icon,
  openForm,
  submitForm,
  field,
  required,
  toast,
  lang,
} from "./ui.js";
import { request, signIn, signOut } from "./api.js";

const username = t("用户名", "Username");
const email = t("邮箱", "Email");
const password = t("密码", "Password");
const confirm = t("确认密码", "Confirm password");
const login = t("登录", "Sign in");
const register = t("创建账号", "Create account");
const info = t("个人资料", "Profile");
const change = t("修改密码", "Change password");
const userField = (value) =>
  field(
    "username",
    username,
    "text",
    `autocomplete="username" minlength="3" maxlength="50" value="${esc(value)}"`,
  );
const emailField = (value) =>
  field(
    "email",
    email,
    "email",
    `autocomplete="email" minlength="5" maxlength="255" value="${esc(value)}"`,
  );
const pass = (name, label, isNew = false) =>
  field(
    name,
    label,
    "password",
    isNew
      ? 'autocomplete="new-password" minlength="8" maxlength="128"'
      : 'autocomplete="current-password" maxlength="128"',
  );
function validatePassword(data) {
  if (data.password !== data.confirm) throw Error(t("两次密码不一致", "Passwords do not match"));
}
export function auth(root, page, query) {
  const signup = page === "register";
  const title = signup ? register : login;
  document.title = title + " · LinkHub";
  const messages = {
    registered: t("注册成功，请登录。", "Account created. Please sign in."),
    expired: t("会话已过期，请重新登录。", "Session expired. Please sign in again."),
    logged_out: t("已安全退出。", "Signed out."),
    password_changed: t("密码已更新，请重新登录。", "Password changed. Please sign in again."),
  };
  const message = Object.keys(messages).find((key) => query.has(key));
  if (message) history.replaceState(null, "", location.pathname);
  root.innerHTML = `<main class="center">
 <section class="panel">
 ${brand}<h1>${signup ? register : t("欢迎回来", "Welcome back")}</h1>
 <p class="muted">${message ? messages[message] : t("收藏好链接，随时找回来。", "Keep your links within reach.")}</p>
 <form method="post" id="${page}-form" class="fields">
 ${userField("")}${signup ? emailField("") : ""}
 ${pass("password", signup ? t("密码（8–128 位）", "Password (8–128 characters)") : password, signup)}
 ${signup ? pass("confirm", confirm, true) : ""}
 <p class="error" role="alert"></p><button class="primary" type="submit">${title}</button></form>
 <p class="switch">${signup ? t("已有账号？", "Already registered? ") : t("还没有账号？", "New to LinkHub? ")}
 <a href="./${signup ? "login" : "register"}.html">${signup ? login : register}</a></p>
 </section>${preferences()}</main>`;
  submitForm($("form"), async (fields) => {
    const data = Object.fromEntries(fields);
    data.username = required(data.username);
    if (!signup) return signIn(data);
    validatePassword(data);
    await request("/api/auth/register", "POST", {
      username: data.username,
      email: data.email.trim(),
      password: data.password,
    });
    location.replace("./login.html?registered=1");
  });
}
export function profile(root, user) {
  document.title = info + " · LinkHub";
  const edit = t("编辑资料", "Edit profile");
  root.innerHTML = `<main class="center"><section class="panel profile">
 <header>${brand}<a href="./index.html">${icon("ArrowLeft", 16)} ${t("工作台", "Workspace")}</a></header>
 <header><h1>${info}</h1>${tool("edit", "Pencil", edit)}</header>
 <dl></dl>
 <footer><button id="password">${icon("LockKeyhole", 16)}${change}</button><button id="logout">${t("退出登录", "Sign out")}</button></footer>
 </section>${preferences()}</main>`;
  function draw() {
    const entries = [
      ["ID", user.id],
      [username, user.username],
      [email, user.email],
      [t("账号状态", "Status"), user.is_active ? t("正常", "Active") : t("已停用", "Inactive")],
      [t("注册时间", "Joined"), new Date(user.created_at).toLocaleString(lang)],
    ];
    $("dl").innerHTML = entries.map(([key, value]) => `<dt>${key}</dt><dd>${esc(value)}</dd>`).join("");
  }
  draw();
  $("#logout").onclick = () => signOut();
  $("[data-action=edit]").onclick = () =>
    openForm({
      title: edit,
      body: userField(user.username) + emailField(user.email),
      onSave: async (fields) => {
        const changes = {};
        for (const [key, value] of fields)
          if (required(value) !== user[key]) changes[key] = value.trim();
        if (!Object.keys(changes).length) return;
        user = await request("/api/auth/me", "PATCH", changes);
        draw();
        toast(t("资料已更新", "Profile updated"));
      },
    });
  $("#password").onclick = () =>
    openForm({
      title: change,
      body:
        pass("current", t("当前密码", "Current password")) +
        pass("password", t("新密码（8–128 位）", "New password (8–128 characters)"), true) +
        pass("confirm", confirm, true),
      onSave: async (fields) => {
        const data = Object.fromEntries(fields);
        validatePassword(data);
        await request("/api/auth/me/password", "PATCH", {
          current_password: data.current,
          new_password: data.password,
        });
        signOut("password_changed");
      },
    });
}
