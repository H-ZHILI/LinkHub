// API 基础地址配置

window.APP_CONFIG = {
    // 前端与 Nginx 使用同一访问入口，API 请求由 Nginx 转发到后端容器。
    // 空字符串表示使用当前页面的 origin，避免依赖本机开发端口。
    API_BASE_URL: ""
};
