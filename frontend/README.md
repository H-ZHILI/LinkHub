# LinkHub 前端工作台

四个 HTML 页面直接由 Nginx 提供。使用原生 ES Modules，无需打包器。请通过 HTTP 访问，不要双击 HTML 文件。`js/config.js` 默认使用同一来源，容器内 Nginx 将 `/api/` 和 `/health` 转发到 `linkhub-backend:8000`。独立静态服务器需另配代理或开发 API 地址和对应的 CORS 来源。

## 使用和维护

- `Ctrl+K` 或 `⌘K` 聚焦搜索框。可组合文件夹、分类和标签，默认按添加时间倒序加载 20 条。手机上点击当前视图图标依次切换卡片、列表、紧凑布局。
- 侧边栏的加号用于创建分组。通过更多菜单修改或删除。新增收藏使用弹窗，编辑使用抽屉。图标、标题和域名支持在新标签页打开。
- 头像菜单提供资料、语言、主题和退出入口。语言、主题、侧栏和视图偏好保存在当前来源的 localStorage。令牌仍保存在当前标签页的 sessionStorage。
- `js/app.js` 处理启动和会话恢复，`api.js` 管理请求，`account.js` 处理账号页面。`workspace.js` 管理查询、页码和事件，`views.js` 负责模板，`editors.js` 负责编辑与确认，`ui.js` 负责复用的交互。`css/style.css` 提供主题与基础样式，`css/workspace.css` 负责工作台与断点。
- `js/icons.js` 内嵌 Lucide 1.8.0 和 Simple Icons 13.21.0 的本地图形子集。未匹配站点使用域名首字母。`css/inter.woff2` 来自 @fontsource-variable/inter 5.2.8 的拉丁字符集，中文使用系统字体。许可见 `css/THIRD_PARTY.txt`。
- 浏览器入口资源带查询版本。Nginx 对模块和静态文件返回 `Cache-Control: no-cache`，允许缓存并要求复用前验证。发布时检查普通刷新及返回文件与构建输入是否一致。

## 独立浏览器回归

在仓库根目录打开独立的 PowerShell 7 窗口。需要 Docker Compose 支持 `!override`、可用的 `linkhub-backend:compose` 本地镜像、Node.js、可供 Node 解析的 Playwright 和已安装的 Edge。实际验收使用 Node 24 和 Playwright 1.62.1。浏览器依赖仅用于测试，不进入前端镜像。

如没有 Playwright，可安装到项目外的专用工具目录，并在当前终端设置 `NODE_PATH`。已有可解析的 Playwright 时无需重复安装。

```powershell
$tools = Join-Path $env:LOCALAPPDATA 'LinkHub-TestTools'
npm install --prefix $tools playwright@1.62.1
$env:NODE_PATH = Join-Path $tools 'node_modules'
```

首次启动前确认本地 Docker 上下文、18744 端口、项目名、网络和外部卷没有被其他服务占用。已有同名资源时先核对归属。此测试会注册随机账号并写入样本，请勿使用正式或个人数据库。启动前不要加载生产环境文件。

```powershell
$env:JWT_SECRET_KEY = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
$dc = @('compose','-p','lh-workspace-e2e','-f','compose.yaml','-f','scripts/workspace.compose.yaml')
docker @dc config --quiet
docker volume create --label linkhub.test=workspace-e2e lh-workspace-e2e-test
docker @dc build frontend
docker @dc up -d --no-build --pull never --wait --wait-timeout 75
docker @dc ps
node scripts/workspace.e2e.cjs
```

逐条执行，任一步失败应停止排查。脚本核对项目标签、健康状态、网络 `lh-workspace-e2e-net`、后端挂载和 `127.0.0.1:18744` 后才写入。它会比对静态文件、执行账户及收藏操作，并注入断网、503 和超时。测试过程中故意延迟的请求约需 15 秒。凭据随机生成，不要输出。

测试结束可在同一窗口执行 `docker @dc down`，保留外部测试卷。该卷与手动试用环境分离。下次运行继续使用专用卷会累积测试记录，脚本使用新账号隔离每轮数据。
