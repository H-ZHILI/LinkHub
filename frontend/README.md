说明前端镜像构建方式和 Nginx 代理关系
# LinkHub frontend container

Build this directory as an Nginx image. Nginx serves the HTML, CSS, and JavaScript files and proxies `/api/` to the backend service named `linkhub-backend` on port `8000`.

The browser uses the current page origin for API requests, so the frontend can be opened through one address without a local frontend development server.
