//API请求封装，身份认证，请求超时及错误处理
import { t } from "./ui.js";
const base = window.APP_CONFIG?.API_BASE_URL || location.origin;
const key = "access_token";
export const token = () => sessionStorage.getItem(key);
export function signOut(reason = "logged_out") {
  sessionStorage.removeItem(key);
  location.replace("./login.html?" + reason + "=1");
}
const messages = {
  "Incorrect username or password": "用户名或密码错误",
  "Current password is incorrect": "当前密码错误",
  "New password must be different from current password": "新密码不能与当前密码相同",
  "Inactive user": "账号已停用",
  "Username or email already registered": "用户名或邮箱已被注册",
  "username already registered": "用户名已被注册",
  "email already registered": "邮箱已被注册",
};
export async function request(path, method = "GET", data) {
  const headers = { Accept: "application/json" };
  const session = token();
  const authenticated = session && !["/api/auth/login", "/api/auth/register", "/health"].includes(path);
  if (authenticated) headers.Authorization = "Bearer " + session;
  // OAuth2 登录采用表单编码，其余写请求使用 JSON。
  let body = data;
  if (data && !(data instanceof URLSearchParams)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(data);
  }
  let response, result;
  try {
    response = await fetch(base + path, { method, headers, body, signal: AbortSignal.timeout(15000) });
    if (response.status !== 204 && response.headers.get("content-type")?.includes("json"))
      result = await response.json();
  } catch {
    throw Error(t("连接失败，请检查网络并重试。", "Connection failed. Check your network and retry."));
  }
  if (authenticated && response.status === 401 && session === token()) signOut("expired");
  if (!response.ok) {
    const msg = result?.detail;
    if (response.status >= 500)
      throw Error(t("服务器暂时不可用", "Server unavailable") + " (HTTP " + response.status + ")");
    if (response.status === 422)
      throw Error(t("输入格式有误，请检查后重试。", "Invalid input. Check the fields and retry."));
    if (response.status === 404)
      throw Error(t("记录已不存在，请刷新。", "Record not found. Refresh the page."));
    if (typeof msg === "string") throw Error(t(messages[msg] || msg, msg));
    throw Error(t("请求失败", "Request failed") + " (HTTP " + response.status + ")");
  }
  if (!result && response.status !== 204)
    throw Error(t("服务器响应格式异常", "Invalid server response"));
  return result;
}
export async function signIn(credentials) {
  const session = await request("/api/auth/login", "POST", new URLSearchParams(credentials));
  if (!session.access_token) throw Error(t("登录失败", "Sign in failed"));
  sessionStorage.setItem(key, session.access_token);
  location.replace("./index.html");
}
