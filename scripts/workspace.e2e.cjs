// 仅用于本机隔离验收栈。写入前核对端口、Compose 项目和后端实际挂载。
const { chromium } = require("playwright");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const base = "http://127.0.0.1:18744";
const project = "lh-workspace-e2e";
function checkStack() {
  for (const service of ["frontend", "backend"]) {
    const name = project + "-" + service + "-1";
    function inspect(field) {
      return JSON.parse(
        execFileSync("docker", ["inspect", "--format", "{{json " + field + "}}", name], {
          encoding: "utf8",
        }),
      );
    }
    assert.equal(inspect(".Config.Labels")["com.docker.compose.project"], project);
    assert.equal(inspect(".State.Health.Status"), "healthy");
    assert.deepEqual(Object.keys(inspect(".NetworkSettings.Networks")), [project + "-net"]);
    if (service === "backend")
      assert.deepEqual(
        inspect(".Mounts").map((m) => [m.Name, m.Destination]),
        [[project + "-test", "/app/data"]],
      );
    else
      assert.deepEqual(inspect(".NetworkSettings.Ports")["8080/tcp"], [
        { HostIp: "127.0.0.1", HostPort: "18744" },
      ]);
  }
}
async function run() {
  checkStack();
  const browser = await chromium.launch({ channel: process.env.LINKHUB_BROWSER || "msedge" });
  const context = await browser.newContext({ viewport: { width: 1440, height: 930 }, colorScheme: "light" });
  const p = await context.newPage();
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push([r.status(), new URL(r.url()).pathname]);
  });
  const user = "Hub" + randomBytes(5).toString("hex"),
    pass = randomBytes(15).toString("hex");
  const click = (sel) => p.locator(sel).first().click();
  const fill = (name, value) => p.locator('[name="' + name + '"]').fill(value);
  const wait = (sel) => p.locator(sel).first().waitFor();
  const submit = async () => {
    await click("dialog [type=submit]");
    await p.locator("dialog").waitFor({ state: "hidden" });
  };
  const screenshot = async (name) => {
    if (process.env.LINKHUB_SHOTS)
      await p.screenshot({ path: process.env.LINKHUB_SHOTS + "/" + name + ".png" });
  };
  const signIn = async (name, password) => {
    await fill("username", name);
    await fill("password", password);
    await click("#login-form button");
    await wait("#avatar");
  };
  const create = async (key, name) => {
    await click("[data-group=" + key + "] [data-action=create]");
    await fill("name", name);
    await submit();
    await wait("#" + key + ' .row:has-text("' + name + '")');
  };
  const count = async (n) =>
    p.waitForFunction((n) => document.querySelectorAll("article").length === n, n);
  const fit = async (width) => {
    await p.setViewportSize({ width, height: width > 800 ? 930 : 844 });
    await p.waitForTimeout(120);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width);
  };
  try {
    const home = await p.goto(base);
    assert.match(home.headers()["cache-control"], /no-cache/);
    await wait("#login-form");
    for (const path of [
      "/css/style.css",
      "/css/workspace.css",
      "/js/app.js",
      "/js/workspace.js",
      "/js/api.js",
    ]) {
      const response = await p.request.get(base + path);
      assert.equal(response.status(), 200);
      assert.match(response.headers()["cache-control"], /no-cache/);
      assert.deepEqual(
        await response.body(),
        require("node:fs").readFileSync(require("node:path").join(__dirname, "../frontend", path)),
      );
    }
    console.log("PASS cache directives and exact deployed JS/CSS contents");
    await click('a[href="./register.html"]');
    await fill("username", user);
    await fill("email", user + "@example.test");
    await fill("password", pass);
    await fill("confirm", pass);
    await click("#register-form button");
    await signIn(user, pass);
    await wait(".empty");
    await screenshot("empty");
    console.log("PASS registration, login and empty workspace");
    for (const [key, name] of [
      ["folders", "编程学习"],
      ["categories", "开发"],
      ["tags", "工具"],
    ]) {
      await create(key, "临时");
      const row = p.locator("#" + key + " .row").first();
      await row.hover();
      await row.locator("[data-action=actions]").click();
      await click("#actions [data-action=edit]");
      await fill("name", name);
      await submit();
      await wait("#" + key + ' .row:has-text("' + name + '")');
    }
    await click(".top .add");
    await fill("url", "https://github.com/");
    await fill("title", "GitHub");
    await fill("description", "全球最大的代码托管平台，支持版本控制、协作开发和开源项目。");
    for (const key of ["folder_id", "category_id"])
      await p.selectOption("[name=" + key + "]", { index: 1 });
    await click(".choices input");
    await screenshot("add");
    let creations = 0;
    await p.route("**/api/bookmarks", async (route) => {
      if (route.request().method() === "POST") creations++;
      await route.continue();
    });
    await p.evaluate(() => {
      const form = document.querySelector("dialog form");
      form.requestSubmit();
      form.requestSubmit();
    });
    await p.locator("dialog").waitFor({ state: "hidden" });
    await count(1);
    await wait('#folders small:has-text("1")');
    assert.equal(creations, 1);
    await p.unroute("**/api/bookmarks");
    console.log("PASS duplicate submit protection");
    await click("article .tool");
    await click("#actions [data-action=edit]");
    await wait("dialog.drawer");
    assert(await p.isChecked(".choices input"));
    await fill("title", "GitHub · LinkHub");
    await submit();
    await wait('article:has-text("GitHub · LinkHub")');
    await click("article .tool");
    await click("#actions [data-action=delete]");
    await click("dialog footer [data-action=cancel]");
    await count(1);
    console.log("PASS group creation and rename, bookmark creation, editing and delete cancellation");
    // 批量准备分页样本，仍经 Nginx 调用真实 API。
    await p.evaluate(async () => {
      const headers = {
        Authorization: "Bearer " + sessionStorage.access_token,
        "Content-Type": "application/json",
      };
      async function post(key, data) {
        const r = await fetch("/api/" + key, { method: "POST", headers, body: JSON.stringify(data) });
        if (!r.ok) throw Error(key + " " + r.status);
        return (await r.json()).id;
      }
      const folder = Number(document.querySelector("#folders .row").dataset.id);
      const design = await post("folders", { name: "设计资源" });
      const productivity = await post("folders", { name: "效率工具" });
      await post("folders", { name: "阅读清单" });
      const art = await post("categories", { name: "设计" });
      const learning = await post("categories", { name: "学习" });
      const tag = await post("tags", { name: "前端" });
      const tool = Number(document.querySelector("#tags .row").dataset.id);
      const python = await post("tags", { name: "Python" });
      await post("tags", { name: "UI" });
      const dev = Number(
        [...document.querySelectorAll("#categories .row")].find((x) => x.innerText.includes("开发"))
          .dataset.id,
      );
      for (let i = 1; i <= 13; i++)
        await post("bookmarks", { title: "Example " + i, url: "https://example.org/" + i });
      await new Promise((r) => setTimeout(r, 1100));
      const samples = [
        [
          "GitHub",
          "github.com",
          "全球最大的代码托管平台，支持版本控制、协作开发和开源项目。",
          folder,
          dev,
          tool,
        ],
        [
          "Figma",
          "figma.com",
          "专业的在线协作设计工具，支持界面设计、原型制作和团队协作。",
          design,
          art,
          tool,
        ],
        [
          "Python 官方文档",
          "docs.python.org",
          "Python 语言的官方文档，包含教程、库参考和语言规范。",
          folder,
          learning,
          python,
        ],
        [
          "MDN Web Docs",
          "developer.mozilla.org",
          "权威的 Web 开发文档，涵盖 HTML、CSS、JavaScript 等技术。",
          folder,
          dev,
          tag,
        ],
        [
          "Notion",
          "notion.so",
          "全能的知识管理与协作工具，可用于笔记、文档和项目管理。",
          productivity,
          dev,
          tool,
        ],
        ["Dribbble", "dribbble.com", "优秀的设计灵感社区，汇集全球设计师的作品。", design, art, tag],
        ["Docker", "docker.com", "开源的容器化平台，方便应用程序的开发和部署。", folder, dev, tool],
        [
          "Vercel",
          "vercel.com",
          "现代化的前端部署平台，支持自动化构建和全球分发。",
          productivity,
          dev,
          tag,
        ],
        [
          "Tailwind CSS",
          "tailwindcss.com",
          "实用优先的 CSS 框架，快速构建现代化的用户界面。",
          design,
          art,
          tag,
        ],
      ];
      for (const [title, host, description, folder_id, category_id, id] of samples)
        await post("bookmarks", {
          title,
          url: "https://" + host,
          description,
          folder_id,
          category_id,
          tag_ids: [id],
        });
    });
    await p.reload();
    await count(20);
    await wait('#total:has-text("23")');
    await p.evaluate(() => document.fonts.ready);
    await screenshot("desktop");
    // 同一事件循环内输入查询并尝试继续翻页，避免依赖机器速度。
    const firstQuery = p.waitForRequest((r) => new URL(r.url()).searchParams.get("q") === "Figma");
    await p.evaluate(() => {
      const search = document.querySelector(".search input");
      search.value = "Figma";
      search.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector("#more").click();
    });
    assert.equal(
      new URL((await firstQuery).url()).searchParams.get("page"),
      "1",
      "new search must start at page 1",
    );
    await count(1);
    await wait('article:has-text("Figma")');
    // 人为延迟一次旧搜索，确保晚到的响应不会覆盖新的搜索。
    let release, finished;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const completed = new Promise((resolve) => {
      finished = resolve;
    });
    const delayed = (url) => url.searchParams.get("q") === "Example";
    await p.route(
      delayed,
      async (route) => {
        const response = await route.fetch();
        await gate;
        await route.fulfill({ response });
        finished();
      },
      { times: 1 },
    );
    const pending = p.waitForRequest((r) => delayed(new URL(r.url())));
    await p.fill(".search input", "Example");
    await pending;
    await wait(".skeleton");
    await p.fill(".search input", "Docker");
    await wait('article:has-text("Docker")');
    release();
    await completed;
    await p.waitForLoadState("networkidle");
    await count(1);
    assert.equal(await p.textContent("article h3"), "Docker");
    await click("#all");
    await count(20);
    await click("#more");
    await count(23);
    assert.equal(
      new Set(await p.locator("article").evaluateAll((rows) => rows.map((r) => r.dataset.id))).size,
      23,
    );
    console.log("PASS search during pagination and unique page results");
    await p.keyboard.press("Control+k");
    assert(await p.locator(".search input").evaluate((x) => x === document.activeElement));
    await p.keyboard.type("LinkHub");
    await count(1);
    await click("[data-action=filter]");
    for (const key of ["folder_id", "tag_id", "category_id"])
      await p.selectOption("dialog [name=" + key + "]", {
        label: { folder_id: "编程学习", tag_id: "工具", category_id: "开发" }[key],
      });
    await submit();
    await wait("#filters [data-action=clear]");
    assert.equal(await p.locator("#filters [data-action=clear]").count(), 3);
    await count(1);
    await click("#all");
    await count(20);
    await click("#sort");
    await p.selectOption("[name=sort_by]", "id");
    await p.selectOption("[name=order]", "asc");
    await submit();
    await wait('article:first-child:has-text("GitHub · LinkHub")');
    await click("article .tool");
    await click("#actions [data-action=delete]");
    await submit();
    await wait('#count:has-text("22")');
    console.log("PASS pagination, search, combined filters, sorting and deletion");
    await click("#avatar");
    await p.selectOption("#theme", "dark");
    await p.keyboard.press("Escape");
    await p.reload();
    await count(20);
    assert.equal(await p.getAttribute("html", "data-theme"), "dark");
    await screenshot("dark");
    await click("#avatar");
    await p.selectOption("#theme", "system");
    await p.keyboard.press("Escape");
    await p.emulateMedia({ colorScheme: "dark" });
    await wait("html[data-theme=dark]");
    await p.emulateMedia({ colorScheme: "light" });
    await wait("html[data-theme=light]");
    for (const v of ["list", "compact", "grid"]) {
      await click("[data-mode=" + v + "]");
      await wait("#bookmarks." + v);
    }
    await click("[data-action=nav]");
    await wait("#shell.collapsed");
    await click("[data-action=nav]");
    for (const width of [1024, 768, 320, 390]) await fit(width);
    await screenshot("mobile");
    await click("[data-action=nav]");
    await click("#folders [data-action=select]");
    await wait("#filters button");
    await click("#filters [data-action=all]");
    await count(20);
    await click(".top .add");
    await wait("dialog");
    await fit(320);
    await p.keyboard.press("Escape");
    for (const mode of ["list", "compact", "grid"]) {
      await click(".views [aria-pressed=true]");
      await wait("#bookmarks." + mode);
      await fit(320);
    }
    await fit(1440);
    console.log("PASS three modes, theme, responsive navigation and widths");
    for (const key of ["folders", "categories", "tags"]) {
      const row = p.locator("#" + key + " .row").first();
      const id = await row.getAttribute("data-id");
      await row.hover();
      await row.locator("[data-action=actions]").click();
      await click("#actions [data-action=delete]");
      await submit();
      await p.locator("#" + key + ' [data-id="' + id + '"]').waitFor({ state: "detached" });
      await wait('#count:has-text("22")');
    }
    await click("#avatar");
    await click("#language");
    await wait("html[lang=en] #avatar");
    await click("#avatar");
    await click("#account a");
    await click("[data-action=edit]");
    await fill("username", user + "x");
    await submit();
    await wait('dd:has-text("' + user + 'x")');
    // 另一个标签页持有旧会话，改密后应当被后端拒绝并清理登录态。
    const oldTab = await context.newPage();
    oldTab.on("pageerror", (e) => errors.push(e.message));
    await oldTab.goto(base + "/login.html");
    await oldTab.fill("[name=username]", user + "x");
    await oldTab.fill("[name=password]", pass);
    await oldTab.click("#login-form button");
    await oldTab.waitForSelector("article");
    await click("#password");
    await fill("current", pass);
    await fill("password", pass + "new");
    await fill("confirm", pass + "new");
    await submit();
    const denied = oldTab.waitForResponse((r) => r.url() === base + "/api/auth/me");
    await oldTab.reload();
    assert.equal((await denied).status(), 401);
    await oldTab.waitForSelector("#login-form");
    assert(await oldTab.evaluate(() => sessionStorage.getItem("access_token") === null));
    await oldTab.close();
    await signIn(user + "x", pass + "new");
    await count(20);
    console.log("PASS invalidated session in second tab");
    assert.deepEqual(errors, []);
    // 专门注入连接失败、超时及服务端异常。只接受预期的失败。
    const search = (url) => url.searchParams.get("q") === "offline";
    await p.route(search, (route) => route.abort("internetdisconnected"), { times: 1 });
    await p.fill(".search input", "offline");
    await wait('#warning:has-text("Connection failed")');
    await click("[data-action=retry]");
    await wait(".empty");
    await click("#all");
    await count(20);
    await p.route(
      "**/api/tags",
      (route) => route.fulfill({ status: 503, json: { detail: "internal" } }),
      { times: 1 },
    );
    await p.reload();
    await wait('#warning:has-text("503")');
    assert(!((await p.innerText("#warning")).includes("internal")));
    await click("[data-action=retry]");
    await count(20);
    assert.deepEqual(errors, [[503, "/api/tags"]]);
    errors.length = 0;
    await p.route(
      (url) => url.searchParams.get("q") === "timeout",
      async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 15500));
        await route.abort("timedout");
      },
      { times: 1 },
    );
    await p.fill(".search input", "timeout");
    await p.locator('#warning:has-text("Connection failed")').waitFor({ timeout: 19000 });
    await click("#all");
    await count(20);
    console.log("PASS offline, 503 and request timeout recovery");
    await click("#avatar");
    await click("[data-action=logout]");
    await wait("#login-form");
    await p.goto(base + "/profile.html");
    await wait("#login-form");
    assert.deepEqual(errors, []);
    console.log(
      "PASS group deletion, i18n, profile, password, logout and protected redirect. No unexpected HTTP failures or page errors.",
    );
  } catch (e) {
    console.error(errors);
    await screenshot("failure");
    throw e;
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
