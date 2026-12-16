import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const namespace = "demo";
const metadata = { labels: { app: "shop" }, name: "checkout", uid: "p1", namespace };
const pod = {
  metadata,
  spec: { containers: [{ name: "api", image: "local/api" }] },
  status: { phase: "Running", containerStatuses: [{ name: "api", ready: false, restartCount: 3,
    state: { waiting: { reason: "CrashLoopBackOff" } },
    lastState: { terminated: { reason: "OOMKilled", exitCode: 137, finishedAt: "2026-01-01T00:00:00Z" } } }] },
};
const event = { metadata: { name: "ev", namespace, uid: "e1" }, type: "Warning", reason: "BackOff", message: "retrying",
  involvedObject: { ...metadata, kind: "Pod" } };

test("事件精确定位、异常容器日志和返回路径", async t => {
  const server = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false }, logLevel: "error" });
  await server.listen();
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--disable-gpu"] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  const writes = [];
  let replaced = false;
  let denyServices = false;
  const deployment = { metadata: { name: "worker", namespace, uid: "worker1", generation: 1 },
    spec: { replicas: 1 }, status: { replicas: 1, availableReplicas: 1, readyReplicas: 1, updatedReplicas: 1, observedGeneration: 1 } };
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (!new URL(String(input), location.href).pathname.endsWith("/watch")) return fetch(input, init);
      return Promise.resolve(new Response(new ReadableStream({
        start(controller) {
          const path = new URL(String(input), location.href).pathname;
          window.streams ??= {};
          window.streams[path] = controller;
          init.signal.addEventListener("abort", () => { if (controller.desiredSize !== 0) controller.close(); });
        },
      })));
    };
  });
  page.on("pageerror", err => errors.push(err.message));
  const clusterName = "kubernetes-admin-" + "a1b2c3".repeat(12);
  const clusters = { items: [{ id: "local", name: clusterName, filePath: "/local" }] };
  const scope = { id: "s1", clusterId: "local", namespace, alias: "MockScope", role: "operator" };
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith("/restart")) {
      deployment.metadata.generation++;
      return route.fulfill({ json: deployment });
    }
    if (path.endsWith("/yaml")) return route.fulfill({ body: "kind: Pod\nmetadata:\n  name: checkout\n" });
    if (path.endsWith("/logs")) return route.fulfill({ body: url.searchParams.get("previous") === "true" ? "old-log" : "live-log" });
    if (path.endsWith("/watch")) return route.fulfill({ body: "" });
    if (route.request().method() === "DELETE") {
      writes.push([path, decodeURIComponent(route.request().headers()["x-weblens-audit-reason"])]);
      return route.fulfill({ status: [1, 4].includes(writes.length) ? 409 : 200, json: {} });
    }
    const service = { name: "gateway", namespace, selector: { app: "shop" }, type: "ClusterIP", ports: [{ port: 80, targetPort: "8080", protocol: "TCP" }],
      endpointReadyCount: 0, endpointNotReadyCount: 1, endpointRows: [{ ip: "10.0.0.1", podName: "checkout", ready: false }] };
    if (denyServices && path.endsWith("/services")) return route.fulfill({ status: 403, json: { error: "forbidden" } });
    const mock = {
      "/api/clusters/local/ingresses/demo/edge/describe": { view: { name: "edge", namespace, hostCount: 1, pathCount: 1, tls: [],
        rules: [{ host: "shop.local", path: "/", pathType: "Prefix", serviceName: "gateway", port: "80" }] }, events: [] },
      "/api/clusters/local/ingresses": { items: [{ metadata: { name: "edge", namespace, uid: "edge-id" },
        spec: { rules: [{ host: "shop.local", http: { paths: [{ path: "/", backend: { service: { name: "gateway", port: { number: 80 } } } }] } }] } }] },
      "/api/clusters/local/deployments": { items: [deployment] },
      "/api/clusters/local/services": { items: [{ metadata: { name: "gateway", namespace, uid: "svc" }, spec: service }] },
      "/api/clusters/local/services/demo/gateway/describe": { view: service, events: [] },
      "/api/auth/me": { user: { id: 1, username: "demo", role: "admin", isRoot: true }, scopes: [scope] },
      "/api/clusters/reload": clusters,
      "/api/clusters": clusters,
      "/api/cluster-combos": { items: [scope] },
      "/api/clusters/local/namespaces": { items: [namespace] },
      "/api/clusters/local/events": { items: [event] },
      "/api/clusters/local/pods": { items: [replaced ? { ...pod, metadata: { ...metadata, uid: "new" } } : pod, { ...pod, metadata: { ...metadata, labels: {}, name: "checkout-other", uid: "p2" } }] },
      "/api/clusters/local/pods/demo/checkout/describe": { pod, events: [event] },
    };
    return route.fulfill({ json: { serverTimeMs: Date.now(), ...mock[path] } });
  });
  try {
    await page.goto(server.resolvedUrls.local[0]);
    const trigger = page.locator(".wl-scope-trigger");
    const reload = page.waitForResponse("**/api/clusters/reload");
    await trigger.click();
    await reload;
    const search = page.locator(".wl-searchable-dropdown-panel input");
    await page.locator(".wl-searchable-dropdown-panel input:focus").waitFor();
    await search.fill("unmatched");
    assert.equal(await page.locator(".wl-scope-row").count(), 0);
    await search.fill("MockScope");
    const row = page.locator(".wl-scope-row").filter({ hasText: "MockScope" });
    await row.getByText(/MockScope/).click();
    assert.equal(await trigger.getAttribute("aria-expanded"), "true");
    assert.equal(await trigger.getAttribute("title"), "请选择作用域");
    await row.getByRole("button", { name: "应用", exact: true }).click();
    await row.waitFor({ state: "hidden" });
    assert.equal(await trigger.getAttribute("title"), "MockScope（" + clusterName + " · demo）");
    const role = page.locator(".wl-scope-bar").getByText("管理员");
    const brand = await page.locator(".wl-product-brand__name").boundingBox();
    for (const item of [trigger, role]) {
      const box = await item.boundingBox();
      assert.ok(Math.abs(box.y + box.height / 2 - brand.y - brand.height / 2) < 2);
    }
    assert.ok(await page.locator("header").first().evaluate(el => el.scrollWidth <= el.clientWidth));
    await page.getByText("retrying", { exact: true }).first().waitFor();
    await t.test("顶栏作用域与列表对齐，品牌旁按钮可收起和展开侧栏", async () => {
      const sidebar = page.locator("#resource-sidebar");
      const heading = page.locator("main h3").first();
      const table = page.locator("main table").first();
      const left = (await trigger.boundingBox()).x;
      assert.equal((await heading.boundingBox()).x, left);
      assert.equal((await table.boundingBox()).x, left);
      const toggle = page.locator(".wl-product-brand button");
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      await toggle.click();
      await sidebar.waitFor({ state: "hidden" });
      await page.waitForFunction(() => document.querySelector("#resource-sidebar").offsetWidth === 0);
      assert.ok((await heading.boundingBox()).x < left);
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      await toggle.press("Enter");
      await page.waitForFunction(x => document.querySelector("main h3").getBoundingClientRect().left === x, left);
      assert.equal((await table.boundingBox()).x, left);
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    });
    await page.getByText("retrying", { exact: true }).first().click();
    await page.locator(".wl-resource-jump").last().click();
    await page.getByText("checkout", { exact: true }).first().click();
    assert.equal(await page.getByText("checkout-other", { exact: true }).count(), 0);
    await page.getByText(/最近退出.*OOMKilled/).waitFor();
    await page.getByText("上次实例日志", { exact: true }).first().click();
    await page.getByText("old-log").waitFor();
    await page.getByText("← Events", { exact: true }).click();
    await page.getByText("retrying", { exact: true }).nth(1).waitFor();
    await t.test("同名重建需主动切换，刷新保留排序", async () => {
      replaced = true;
      await page.locator(".wl-resource-jump").last().click();
      await page.getByText("刷新列表", { exact: true }).click();
      await page.getByText("查看当前同名资源").click();
      await page.getByText("checkout", { exact: true }).first().waitFor();
      const headers = page.locator("th[aria-sort]");
      const header = headers.first();
      const handle = header.getByTitle("拖拽调整列宽");
      const before = await header.boundingBox();
      await handle.hover();
      await page.mouse.down();
      await page.mouse.move(before.x + before.width + 24, before.y + 10, { steps: 4 });
      await page.mouse.up();
      assert.ok((await header.boundingBox()).width > before.width);
      assert.equal(await page.locator("th:not([aria-sort]) .wl-sort-header").count(), 0);
      assert.equal(await header.getAttribute("aria-sort"), "none");
      for (const direction of ["ascending", "descending", "ascending"]) {
        await header.click({ position: { x: 3, y: 5 } });
        assert.equal(await header.getAttribute("aria-sort"), direction);
      }
      await headers.nth(1).click();
      assert.equal(await headers.nth(1).getAttribute("aria-sort"), "ascending");
      await page.getByText("恢复默认排序").waitFor();
      await page.getByText("刷新列表", { exact: true }).click();
      await page.getByText("恢复默认排序").click();
      await page.getByTitle("清除精确定位").click();
    });
    await t.test("Watch 中断后重连，空闲连接保持同步", async () => {
      await page.evaluate(() => window.streams["/api/clusters/local/pods/watch"].close());
      await page.getByText(/正在重连/).waitFor();
      await page.getByText(/● 实时同步/).waitFor();
    });
    await t.test("Ingress 关联 Service，再到未就绪端点", async () => {
      await page.getByText("Ingresses", { exact: true }).first().click();
      await page.getByText("edge", { exact: true }).first().click();
      await page.getByTitle("打开 Services 列表并过滤此名称").first().click();
      await page.getByText("gateway", { exact: true }).first().click();
      await page.getByText(/当前无就绪端点/).waitFor();
      await page.locator(".wl-context").getByText("checkout", { exact: true }).first().click();
      await page.getByText("checkout", { exact: true }).first().waitFor();
      await page.getByTitle("清除精确定位").click();
    });
    await t.test("切换主题、Service 关联筛选、危险操作原因与失败重试", async () => {
      await page.locator(".wl-theme-toggle").click();
      await page.getByText("Services", { exact: true }).first().click();
      await page.getByText("gateway", { exact: true }).first().click();
      await page.getByText("查看选择器匹配的 Pods").click();
      await page.getByText("checkout", { exact: true }).first().waitFor();
      assert.equal(await page.getByText("checkout-other", { exact: true }).count(), 0);
      await page.getByTitle("操作", { exact: true }).first().click();
      await page.getByText(/Delete|^删除$/).first().click();
      const dialog = page.getByRole("dialog");
      const submit = dialog.locator(".wl-confirm-btn-danger");
      assert.ok(await submit.isDisabled());
      await dialog.locator("textarea").fill("回归验证");
      await submit.click();
      await dialog.getByRole("alert").waitFor();
      assert.equal(writes.length, 1);
      await submit.click();
      await dialog.waitFor({ state: "hidden" });
      assert.deepEqual(writes[1], ["/api/clusters/local/pods/demo/checkout", "回归验证"]);
      await page.getByText(/最近操作/).waitFor();
    });
    await t.test("批量选择剔除隐藏项，部分失败只重试失败项", async () => {
      await page.getByTitle("清除关联筛选").click();
      const first = page.getByLabel("选择 Pod demo/checkout", { exact: true });
      const other = page.getByLabel("选择 Pod demo/checkout-other", { exact: true });
      await first.check();
      await other.check();
      const search = page.locator('input[placeholder*="Name"]').first();
      await search.fill("other");
      await page.getByText("仅保留可见项").click();
      await search.fill("");
      assert.ok(!await first.isChecked());
      assert.ok(await other.isChecked());
      await first.check();
      await page.locator(".wl-bulk-action-bar").getByText("删除", { exact: true }).click();
      await page.getByRole("dialog").locator("textarea").fill("批量测试");
      await page.getByText("继续确认").click();
      const dialog = page.getByRole("dialog");
      await dialog.locator(".wl-confirm-btn-danger").click();
      await dialog.getByText(/成功 1 项，失败 1 项/).waitFor();
      await dialog.locator(".wl-confirm-btn-danger").click();
      await dialog.waitFor({ state: "hidden" });
      assert.deepEqual(writes.slice(2).map(([path]) => path.split("/").pop()), ["checkout", "checkout-other", "checkout-other"]);
    });
    await t.test("权限不足与空列表分离，刷新恢复", async () => {
      denyServices = true;
      await page.getByText("Services", { exact: true }).first().click();
      await page.getByText("刷新列表", { exact: true }).click();
      await page.getByText(/请联系管理员核对当前作用域/).waitFor();
      denyServices = false;
      await page.getByText("刷新列表", { exact: true }).click();
      await page.getByText("gateway", { exact: true }).first().waitFor();
      await page.getByText("Pods", { exact: true }).first().click();
      await page.getByText("checkout", { exact: true }).first().waitFor();
    });
    await t.test("重启请求成功后需等待 Watch 确认新一代副本就绪", async () => {
      await page.getByText("Deployments", { exact: true }).first().click();
      await page.getByText("worker", { exact: true }).first().waitFor();
      await page.getByTitle("操作", { exact: true }).first().click();
      await page.getByText(/Restart$/).first().click();
      const dialog = page.getByRole("dialog");
      await dialog.locator("textarea").fill("验证重启");
      await dialog.locator(".wl-confirm-btn-primary").click();
      const tasks = page.locator("details.wl-context");
      await tasks.getByText("进行中", { exact: true }).waitFor();
      deployment.status.observedGeneration = 2;
      await page.evaluate(object => {
        const stream = window.streams["/api/clusters/local/deployments/watch"];
        stream.enqueue(new TextEncoder().encode(JSON.stringify({ type: "MODIFIED", object }) + "\n"));
      }, deployment);
      await tasks.getByText("已就绪", { exact: true }).waitFor();
      await page.getByText("Pods", { exact: true }).first().click();
      await page.getByText("checkout", { exact: true }).first().waitFor();
    });
    await t.test("YAML 差异预览取消后保留草稿", async () => {
      await page.getByTitle("操作", { exact: true }).first().click();
      await page.getByText(/Edit$/).first().click();
      await page.locator(".monaco-editor .view-lines").first().click();
      await page.keyboard.press("Control+End");
      await page.keyboard.type("# change");
      const save = page.getByRole("button", { name: "保存", exact: true });
      await save.click();
      const dialog = page.getByRole("dialog");
      await dialog.locator(".monaco-diff-editor .line-insert, .monaco-diff-editor .char-insert").first().waitFor();
      assert.ok(await dialog.locator(".wl-confirm-btn-primary").isDisabled());
      await dialog.getByText("取消").click();
      assert.ok(await save.isEnabled());
      await page.getByTitle("关闭全部", { exact: true }).click();
      await page.getByRole("dialog").getByText("保留修改").click();
      assert.ok(await save.isEnabled());
    });
    assert.deepEqual(errors, []);
  } catch (err) {
    console.error(errors, await page.locator("body").innerText({timeout: 1000}).catch(() => "closed"));
    throw err;
  }
});

test("登录、跨集群同名日志标签与作用域撤销", async t => {
  const server = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false }, logLevel: "error" });
  await server.listen();
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--disable-gpu"] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(9000);
  const scopes = ["alpha", "beta"].map(id => ({ id, clusterId: id, namespace, alias: id, accessRole: "viewer" }));
  const clusters = scopes.map(({ id }) => ({ id, name: id, filePath: "/" + id }));
  let signedIn = false;
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/login") signedIn = true;
    if (!signedIn) return route.fulfill({ status: 401, json: { code: "UNAUTHENTICATED" } });
    if (path.startsWith("/api/auth/")) return route.fulfill({ json: { user: { id: 2, username: "tester", role: "user" }, scopes } });
    if (path.endsWith("/watch")) return route.fulfill({ body: "" });
    if (path.endsWith("/describe")) return route.fulfill({ json: { pod, events: [] } });
    if (path.endsWith("/logs")) return route.fulfill({ body: "logs-" + path.split("/")[3] });
    const items = path === "/api/clusters" ? clusters : path.endsWith("/cluster-combos") ? scopes
      : path.endsWith("/pods") ? [pod] : path.endsWith("/namespaces") ? [namespace] : [];
    await route.fulfill({ json: { items, serverTimeMs: Date.now() } });
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.getByPlaceholder("请输入用户名").fill("tester");
  await page.getByPlaceholder("请输入密码").fill("fixture");
  await page.getByRole("button", { name: "登录", exact: true }).click();
  for (const id of ["alpha", "beta"]) {
    const trigger = page.locator(".wl-scope-trigger");
    const previous = await trigger.getAttribute("title");
    const refresh = page.waitForResponse("**/api/clusters");
    await trigger.click();
    await refresh;
    const row = page.locator(".wl-scope-row").filter({ hasText: id });
    await row.getByText(new RegExp(id + " · " + id)).click();
    assert.equal(await trigger.getAttribute("title"), previous);
    assert.equal(await trigger.getAttribute("aria-expanded"), "true");
    assert.equal(await page.locator(".wl-scope-apply").evaluateAll(buttons =>
      buttons.filter(button => getComputedStyle(button).opacity === "1").length), 1);
    await row.getByRole("button", { name: "应用", exact: true }).click();
    assert.equal(await trigger.getAttribute("title"), id + "（" + id + " · demo）");
    await page.getByText("Pods", { exact: true }).first().click();
    await page.getByText("checkout", { exact: true }).first().click();
    await page.getByText("当前日志", { exact: true }).first().click();
    await page.getByText("logs-" + id).waitFor();
  }
  const tabs = page.locator(".wl-bottom-panel-tab");
  assert.equal(await tabs.count(), 2);
  scopes.shift();
  await tabs.filter({ hasText: "alpha / demo" }).waitFor({ state: "detached" });
  assert.equal(await tabs.count(), 1);
  assert.match(await tabs.first().innerText(), /beta/);
});
