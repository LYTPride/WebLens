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
    window.shellConnections = new Set();
    window.WebSocket = class {
      static OPEN = 1;
      sizes = [];
      input = [];
      constructor(url) {
        if (!new URL(url).pathname.endsWith("/exec")) return;
        window.shellConnections.add(this);
        queueMicrotask(() => {
          this.readyState = 1;
          this.onopen?.();
          if (new URL(url).searchParams.get("resize") === "v1") this.onmessage?.({ data: "resize-v1" });
          const bytes = new TextEncoder().encode("测试终端 $ ");
          this.onmessage?.({ data: bytes.slice(0, 2).buffer });
          this.onmessage?.({ data: bytes.slice(2).buffer });
        });
      }
      send(data) {
        if (typeof data === "string") this.input.push(data);
        else {
          const size = new DataView(data);
          this.sizes.push([size.getUint16(0), size.getUint16(2)]);
        }
      }
      close(code = 1000) {
        this.readyState = 3;
        window.shellConnections.delete(this);
        this.onclose?.({ code });
      }
    };
    window.watches = new Set();
    const fetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (!new URL(String(input), location.href).pathname.endsWith("/watch")) return fetch(input, init);
      return Promise.resolve(new Response(new ReadableStream({
        start(controller) {
          const path = new URL(String(input), location.href).pathname;
          window.streams ??= {};
          window.streams[path] = controller;
          window.watches.add(controller);
          init.signal.addEventListener("abort", () => window.watches.delete(controller));
          init.signal.addEventListener("abort", () => { if (controller.desiredSize !== 0) controller.close(); });
        },
      })));
    };
  });
  page.on("pageerror", err => errors.push(err.stack || err.message));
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
    const claim = { metadata: { name: "data-pvc", uid: "claim", namespace }, status: { phase: "Pending" } };
    const pending = { metadata: { ...metadata, labels: {}, name: "checkout-other", uid: "p2" },
      spec: { ...pod.spec, volumes: [{ name: "data", persistentVolumeClaim: { claimName: "data-pvc" } }] },
      status: { phase: "Pending" }, healthLabel: "警告" };
    const mock = {
      "/api/clusters/local/pods/demo/checkout-other/describe": { pod: pending, events: [
        { metadata: {}, type: "Warning", reason: "FailedScheduling", message: "0/6 nodes are available: pod has unbound immediate PersistentVolumeClaims." }] },
      "/api/clusters/local/persistentvolumeclaims": { items: [claim] },
      "/api/clusters/local/persistentvolumeclaims/demo/data-pvc/describe": {
        view: { name: "data-pvc", namespace, statusPhase: "Pending", volumeName: "data-pv" },
        events: [{ metadata: {}, type: "Warning", reason: "VolumeMismatch", message: "requested PV is too small" }] },
      "/api/clusters/local/ingresses/demo/edge/describe": { view: { name: "edge", namespace, hostCount: 1, pathCount: 1, tls: [],
        rules: [{ host: "shop.local", path: "/", pathType: "Prefix", serviceName: "gateway", port: "81" }] }, events: [] },
      "/api/clusters/local/ingresses": { items: [{ metadata: { name: "edge", namespace, uid: "edge-id" },
        spec: { rules: [{ host: "shop.local", http: { paths: [{ path: "/", backend: { service: { name: "gateway", port: { number: 81 } } } }] } }] } }] },
      "/api/clusters/local/statefulsets": { items: [] },
      "/api/clusters/local/deployments": { items: [deployment] },
      "/api/clusters/local/services": { items: [{ metadata: { name: "gateway", namespace, uid: "svc" }, spec: service }] },
      "/api/clusters/local/services/demo/gateway/describe": { view: service, events: [] },
      "/api/auth/me": { user: { id: 1, username: "demo", role: "admin", isRoot: true }, scopes: [scope] },
      "/api/clusters/reload": clusters,
      "/api/clusters": clusters,
      "/api/cluster-combos": { items: [scope] },
      "/api/clusters/local/namespaces": { items: [namespace] },
      "/api/clusters/local/events": { items: [event] },
      "/api/clusters/local/pods": { items: [replaced ? { ...pod, metadata: { ...metadata, uid: "new" } } : pod, pending] },
      "/api/clusters/local/pods/demo/checkout/describe": { pod, events: [event] },
    };
    return route.fulfill({ json: { serverTimeMs: Date.now(), ...mock[path] } });
  });
  try {
    await page.goto(server.resolvedUrls.local[0]);
    await t.test("平台配置显示企业版构建信息，登录后未提前加载编辑器或终端", async () => {
      await page.getByRole("button", { name: "平台配置", exact: true }).click();
      await page.getByRole("button", { name: "关于系统" }).click();
      const about = page.getByRole("dialog", { name: "云镜智能体 CloudScope" });
      await about.getByText("企业版").waitFor();
      assert.equal(await about.locator("dd").nth(1).textContent(), process.env.CLOUDSCOPE_VERSION || "开发版");
      assert.ok(Date.parse(await about.locator("time").getAttribute("datetime")));
      assert.match(await about.locator("code").textContent(), /^(?:[a-f0-9]{12,40}|未知)$/);
      await about.getByRole("button", { name: "关闭" }).click();
      await about.waitFor({ state: "hidden" });
      const resources = await page.evaluate(() => performance.getEntriesByType("resource").map(r => r.name));
      assert.ok(!resources.some(url => /monacoInit|PodShell|FileManagerPanel|AdminAccessModal/.test(url)));
    });
    const trigger = page.locator(".wl-scope-trigger");
    const reload = page.waitForResponse("**/api/clusters/reload");
    const start = page.getByRole("region", { name: "快速上手" });
    await start.waitFor();
    await page.locator(".wl-theme-toggle").click();
    assert.ok(await start.evaluate(el => el.scrollWidth <= el.clientWidth));
    await page.locator(".wl-theme-toggle").click();
    await start.getByRole("heading", { name: "从一个作用域开始" }).waitFor();
    await start.getByText("查看服务日志", { exact: true }).waitFor();
    await start.getByText("确认服务启动状态", { exact: true }).waitFor();
    await start.getByRole("button", { name: "选择作用域 →" }).click();
    await reload;
    await page.locator(".wl-searchable-dropdown-panel input:focus").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".wl-searchable-dropdown-panel").waitFor({ state: "hidden" });
    await start.getByRole("button", { name: "选择作用域", exact: true }).click();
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
    await start.waitFor({ state: "hidden" });
    assert.equal(await trigger.getAttribute("title"), "MockScope（" + clusterName + " · demo）");
    const role = page.locator(".wl-scope-bar").getByText("管理员");
    const brand = await page.locator(".wl-product-brand__name").boundingBox();
    for (const item of [trigger, role]) {
      const box = await item.boundingBox();
      assert.ok(Math.abs(box.y + box.height / 2 - brand.y - brand.height / 2) < 2);
    }
    assert.ok(await page.locator("header").first().evaluate(el => el.scrollWidth <= el.clientWidth));
    await page.getByText("retrying", { exact: true }).first().waitFor();
    await t.test("缺少原生 showModal 时可重复打开关于系统并保留作用域和筛选", async () => {
      const platform = page.getByRole("button", { name: "平台配置", exact: true });
      const about = page.getByRole("dialog", { name: "云镜智能体 CloudScope" });
      const filter = page.getByPlaceholder("按 Reason / Message / 关联对象过滤");
      await filter.fill("retrying");
      const restore = await page.evaluateHandle(() => {
        const original = HTMLDialogElement.prototype.showModal;
        delete HTMLDialogElement.prototype.showModal;
        return () => { HTMLDialogElement.prototype.showModal = original; };
      });
      try {
        for (const close of ["Escape", "关闭"]) {
          await platform.click();
          await page.getByRole("button", { name: "关于系统" }).click();
          await about.getByText("企业版").waitFor({ timeout: 2000 });
          await page.keyboard.press("Shift+Tab");
          assert.ok(await about.getByRole("button", { name: "关闭" }).evaluate(el => el === document.activeElement));
          if (close === "Escape") await page.keyboard.press("Escape");
          else await about.getByRole("button", { name: close }).click();
          await about.waitFor({ state: "detached" });
          assert.ok(await platform.evaluate(el => document.activeElement === el));
          assert.equal(await trigger.getAttribute("title"), "MockScope（" + clusterName + " · demo）");
          assert.equal(await filter.inputValue(), "retrying");
          assert.ok(await page.getByText("retrying", { exact: true }).first().isVisible());
          assert.equal(await start.isVisible(), false);
        }
        assert.deepEqual(errors, []);
      } finally {
        await restore.evaluate(fn => fn());
        await restore.dispose();
      }
      await filter.clear();
    });
    await t.test("顶栏作用域与列表对齐，品牌旁按钮可收起和展开侧栏", async () => {
      const sidebar = page.locator("#resource-sidebar");
      const heading = page.locator("main h3").first();
      const table = page.locator("main table").first();
      const left = (await trigger.boundingBox()).x;
      assert.equal((await heading.boundingBox()).x, left);
      assert.equal((await table.boundingBox()).x, left);
      const centers = await page.locator(".wl-resource-title > *, .wl-sync, .wl-refresh, .wl-list-inline-alert, .wl-list-search input")
        .evaluateAll(items => items.map(item => {
          const box = item.getBoundingClientRect();
          return box.y + box.height / 2;
        }));
      assert.equal(centers.length, 7);
      assert.ok(Math.max(...centers) - Math.min(...centers) < 1);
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
    await t.test("从 Describe 打开日志时抽屉滑出，工作区滑入并支持最小化还原", async t => {
      const restore = await page.evaluateHandle(() => {
        const descriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "inert");
        // Firefox 96 没有原生 inert，收起时仍要阻止工作区接收输入。
        delete HTMLElement.prototype.inert;
        return () => { if (descriptor) Object.defineProperty(HTMLElement.prototype, "inert", descriptor); };
      });
      t.after(async () => {
        await restore.evaluate(fn => fn());
        await restore.dispose();
      });
      await page.evaluate(() => {
        window.panelSlides = [];
        document.addEventListener("transitionend", event => {
          if (event.propertyName === "transform" && event.target.matches(".wl-describe-drawer, .wl-workspace-panel")) {
            window.panelSlides.push(event.target.className);
          }
        });
      });
      await page.getByText("上次实例日志", { exact: true }).first().click();
      await page.getByText("old-log").waitFor();
      await page.waitForFunction(() => window.panelSlides.includes("wl-workspace-panel"));
      await page.locator(".wl-describe-drawer").waitFor({ state: "detached" });
      assert.ok(await page.evaluate(() => window.panelSlides.includes("wl-describe-drawer")));
      const panel = page.locator(".wl-workspace-panel");
      const bounds = await panel.boundingBox();
      assert.ok(await panel.evaluate(async el => {
        const content = el.querySelector(".wl-workspace-content");
        const button = content.querySelector("button:enabled");
        button.focus();
        el.querySelector('[title="最小化"]').click();
        await Promise.resolve();
        button.focus();
        return !content.contains(document.activeElement);
      }));
      await page.getByText("old-log").waitFor({ state: "hidden" });
      assert.equal(await panel.locator(".wl-workspace-content").getAttribute("inert"), "");
      await page.getByTitle("展开", { exact: true }).click();
      await page.waitForFunction(() => window.panelSlides.filter(name => name === "wl-workspace-panel").length === 3);
      assert.deepEqual(await panel.boundingBox(), bounds);
      assert.equal(await panel.locator(".wl-workspace-content").getAttribute("inert"), null);
    });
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
      await page.evaluate(() => {
        const stream = window.streams["/api/clusters/local/pods/watch"];
        window.watches.delete(stream);
        stream.close();
      });
      await page.getByText(/正在重连/).waitFor();
      await page.getByText(/● 实时同步/).waitFor();
    });
    await t.test("表头、恢复默认排序与 Watch 重排按动效设置反馈，连续更新降级", async () => {
      const restarts = page.locator("th[aria-sort]").filter({ hasText: "Restarts" });
      const rows = page.locator(".wl-table-body > tr");
      const moves = () => rows.evaluateAll(items => items.flatMap(row =>
        row.getAnimations().filter(a => a.effect.getKeyframes()[0].transform).map(a => {
          const dy = new DOMMatrix(a.effect.getKeyframes()[0].transform).m42;
          a.finish();
          return Math.sign(dy);
        })));
      const highlights = () => rows.evaluateAll(items => items.filter(row =>
        row.getAnimations().some(a => a.id === "wl-sort-highlight")).length);
      const resetSort = page.getByText("恢复默认排序", { exact: true });
      const update = count => page.evaluate(object => {
        const stream = window.streams["/api/clusters/local/pods/watch"];
        stream.enqueue(new TextEncoder().encode(JSON.stringify({ type: "MODIFIED", object }) + "\n"));
      }, { ...pod, metadata: { ...metadata, uid: "new" },
        status: { ...pod.status, containerStatuses: [{ ...pod.status.containerStatuses[0], restartCount: count }] } });
      await restarts.click();
      assert.match(await rows.first().innerText(), /checkout-other/);
      assert.deepEqual(await moves(), [1, -1]);
      await resetSort.click();
      assert.deepEqual(await moves(), [1, -1]);
      await restarts.click();
      assert.deepEqual(await moves(), [1, -1]);
      await update(0);
      await rows.first().getByText("checkout", { exact: true }).waitFor();
      assert.deepEqual(await moves(), [1, -1]);
      await update(4);
      await rows.last().getByText("4", { exact: true }).waitFor();
      assert.deepEqual(await moves(), []);
      assert.equal(await highlights(), 2);
      await update(3);
      await rows.last().getByText("3", { exact: true }).waitFor();
      assert.deepEqual(await moves(), []);
      await page.emulateMedia({ reducedMotion: "reduce" });
      const enhance = page.getByRole("button", { name: "增强动态效果" });
      const reduce = page.getByRole("button", { name: "减少动态效果" });
      await enhance.waitFor();
      await resetSort.click();
      assert.deepEqual(await moves(), []);
      assert.equal(await highlights(), 2);
      await enhance.click();
      await reduce.waitFor();
      assert.equal(await highlights(), 0);
      await restarts.click();
      assert.deepEqual(await moves(), [1, -1]);
      await reduce.click();
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await enhance.waitFor();
      await update(0);
      await rows.first().getByText("checkout", { exact: true }).waitFor();
      assert.equal(await highlights(), 2);
      await enhance.click();
      await update(3);
      await rows.last().getByText("3", { exact: true }).waitFor();
      await resetSort.click();
      assert.deepEqual(await moves(), [1, -1]);
    });
    await t.test("异常优先排序、Pod 调度事件定位 PVC、返回原 Pod", async () => {
      const health = page.locator("th[aria-sort]").filter({ hasText: "状态标签" });
      const first = page.locator("tbody tr").first();
      await page.getByText("checkout-other", { exact: true }).first().waitFor();
      await health.click();
      assert.equal(await health.getAttribute("aria-sort"), "descending");
      assert.match(await first.innerText(), /checkout-other/);
      await health.click();
      assert.doesNotMatch(await first.innerText(), /checkout-other/);
      const alert = page.locator("button.wl-list-inline-alert");
      for (let i = 0; i < 2; i++) {
        await page.locator(".wl-theme-toggle").click();
        assert.equal(await alert.evaluate(el => getComputedStyle(el).textDecorationLine), "underline");
        await alert.click();
        assert.match(await first.innerText(), /checkout-other/);
      }
      await first.getByText("checkout-other", { exact: true }).click();
      const timeline = page.getByRole("heading", { name: "事件与容器时间线" });
      await timeline.waitFor();
      assert.ok(await timeline.evaluate(el => el.parentElement === el.parentElement.parentElement.firstElementChild));
      const recommendation = page.locator(".wl-diagnostic-actions").getByText("data-pvc", { exact: true });
      await recommendation.click();
      await page.locator("tbody").getByText("data-pvc", { exact: true }).click();
      await page.getByText("requested PV is too small").waitFor();
      await page.locator(".wl-diagnostic-actions").getByText("checkout-other", { exact: true }).waitFor();
      assert.ok(await page.getByRole("heading", { name: "Events", exact: true }).evaluate(el =>
        el.parentElement === el.parentElement.parentElement.firstElementChild));
      await page.getByRole("button", { name: "关闭", exact: true }).last().click();
      await page.getByText("← Pods", { exact: true }).click();
      await timeline.waitFor();
      await page.getByRole("button", { name: "关闭", exact: true }).last().click();
      await page.getByText("恢复默认排序", { exact: true }).click();
    });
    await t.test("Ingress 关联 Service，再到未就绪端点", async () => {
      await page.getByText("Ingresses", { exact: true }).first().click();
      await page.getByText("edge", { exact: true }).first().click();
      await page.getByTitle("打开 Services 列表并过滤此名称").first().waitFor();
      await page.locator(".wl-diagnostic-actions").getByText("gateway", { exact: true }).click();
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
    await t.test("列表加载期间的 Watch 增量不会被迟到的快照覆盖", async () => {
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      await page.route("**/api/clusters/local/events?*", async route => {
        await gate;
        await route.fulfill({ json: { items: [event], serverTimeMs: Date.now() } });
      });
      const requested = page.waitForRequest("**/api/clusters/local/events?*");
      await page.locator("#resource-sidebar").getByText("Events", { exact: true }).click();
      await requested;
      try {
        await page.evaluate(object => {
          const stream = window.streams["/api/clusters/local/events/watch"];
          stream.enqueue(new TextEncoder().encode(JSON.stringify({ type: "ADDED", object }) + "\n"));
        }, { ...event, metadata: { ...event.metadata, uid: "e2", name: "new-event" }, message: "event-during-list" });
        await page.getByText("event-during-list", { exact: true }).first().waitFor();
      } finally {
        release();
      }
      await page.getByText("retrying", { exact: true }).first().waitFor();
      assert.equal(await page.getByText("event-during-list", { exact: true }).count(), 1);
      await page.unroute("**/api/clusters/local/events?*");
      await page.locator("#resource-sidebar").getByText("Pods", { exact: true }).click();
      await page.getByText("checkout", { exact: true }).first().waitFor();
    });
    await t.test("反复切页和后台恢复时释放旧订阅", async () => {
      const sidebar = page.locator("#resource-sidebar");
      for (let i = 0; i < 3; i++) {
        await sidebar.getByText("Events", { exact: true }).click();
        await page.getByText("retrying", { exact: true }).first().waitFor();
        await sidebar.getByText("Pods", { exact: true }).click();
        await page.getByText("checkout", { exact: true }).first().waitFor();
      }
      const visibility = state => page.evaluate(value => {
        Object.defineProperty(document, "visibilityState", { configurable: true, value });
        document.dispatchEvent(new Event("visibilitychange"));
      }, state);
      await visibility("hidden");
      await page.waitForFunction(() => window.watches.size === 0);
      await visibility("visible");
      await page.waitForFunction(() => window.watches.size === 1);
      await page.getByText(/● 实时同步/).waitFor();
    });
    await t.test("行操作高亮等宽，展开容器菜单时一级菜单保持原位", async () => {
      await page.getByTitle("操作", { exact: true }).first().click();
      const shell = page.locator(".wl-menu-item").filter({ hasText: "Shell" });
      await shell.waitFor();
      const before = await shell.boundingBox();
      const menu = page.locator(".wl-dropdown-surface--menu").first();
      const bounds = await menu.boundingBox();
      assert.ok(Math.abs(before.x - bounds.x - (bounds.x + bounds.width - before.x - before.width)) < 1);
      await shell.click();
      const container = page.getByRole("button", { name: "api", exact: true });
      await container.hover();
      assert.deepEqual(await shell.boundingBox(), before);
      const child = await container.boundingBox();
      assert.ok(child.x + child.width <= bounds.x || child.x >= bounds.x + bounds.width);
      assert.ok(child.y >= 0 && child.y + child.height <= page.viewportSize().height);
      await page.locator(".wl-menu-item").filter({ hasText: "Logs" }).hover();
      await page.getByRole("button", { name: "Logs", expanded: true }).waitFor();
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "hidden" });
      assert.ok(await page.getByTitle("操作", { exact: true }).first().evaluate(el => el === document.activeElement));
      await page.keyboard.press("Enter");
      await page.locator(".wl-row-menu button:focus").filter({ hasText: "Shell" }).waitFor();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      assert.ok(await container.evaluate(el => el === document.activeElement));
      await page.keyboard.press("Escape");
    });
    await t.test("Shell 同步行列、跨帧中文与断线重连，文件操作跟随当前目录", async () => {
      await page.getByTitle("关闭全部", { exact: true }).click();
      const entries = [
        { name: "app", type: "dir", size: -1, group: "project-editors", gid: 0, permissions: "rwxr-sr-x" },
        { name: "constructor", type: "file", size: 10, mtime: 60, gid: 10001, permissions: "rw-r-----" },
        { name: "__proto__", type: "file", size: 123, mtime: 30 },
        { name: "log10", type: "file", size: 1024, mtime: 0, gid: 9 },
        { name: "log2", type: "file", size: 0, mtime: 90, group: "admin" },
      ];
      let slow;
      await page.route("**/files?*", async route => {
        const path = new URL(route.request().url()).searchParams.get("path");
        if (path === "/app") {
          slow = route;
          return;
        }
        if (path === "/private") return route.fulfill({ status: 403, json: { error: "目录访问受限" } });
        return route.fulfill({ json: { path, items: path === "/" ? entries : [] } });
      });
      await page.getByTitle("操作", { exact: true }).first().click();
      await page.locator(".wl-menu-item").filter({ hasText: "Shell" }).click();
      await page.getByRole("button", { name: "api", exact: true }).click();
      const screen = page.locator(".wl-shell-screen");
      await screen.getByText(/测试终端/).first().waitFor();
      assert.doesNotMatch(await screen.innerText(), /已重连/);
      await screen.click();
      await page.keyboard.type("pwd");
      assert.equal(await page.evaluate(() => [...window.shellConnections][0].input.join("")), "pwd");
      await page.waitForFunction(() => [...window.shellConnections][0].sizes.length > 0);
      const width = await page.evaluate(() => [...window.shellConnections][0].sizes.at(-1)[0]);
      await page.getByTitle("收起文件窗口").click();
      await page.waitForFunction(n => [...window.shellConnections][0].sizes.at(-1)[0] > n, width);
      await page.getByTitle("展开文件窗口").click();
      await page.evaluate(() => [...window.shellConnections][0].close(1011));
      await page.locator(".wl-shell-status").filter({ hasText: "连接异常" }).waitFor();
      await page.getByRole("button", { name: "重连", exact: true }).click();
      await page.locator(".wl-shell-status").filter({ hasText: "已连接" }).waitFor();
      await screen.getByText(/已重连/).first().waitFor();
      assert.match(await screen.innerText(), /测试终端/);

      const files = page.locator(".wl-files");
      await files.getByRole("columnheader", { name: "属组" }).waitFor();
      await files.getByRole("columnheader", { name: "权限" }).waitFor();
      await files.getByTitle("project-editors (GID 0)").waitFor();
      assert.deepEqual(await files.locator(".wl-file-group").allTextContents(), ["project-editors", "10001", "-", "9", "admin"]);
      assert.deepEqual(await files.locator(".wl-file-permissions").allTextContents(), ["rwxr-sr-x", "rw-r-----", "-", "-", "-"]);
      const panel = page.locator(".wl-file-panel");
      const original = await panel.evaluate(el => el.style.width);
      for (const width of ["300px", "780px", original]) {
        await panel.evaluate((el, w) => el.style.width = w, width);
        await page.waitForFunction(() => {
          const el = document.querySelector(".wl-file-panel");
          return (getComputedStyle(el.querySelector("tr")).display === "grid") === (el.clientWidth <= 470);
        });
        assert.ok(await files.locator(".wl-file-list").evaluate(el => {
          const buttons = el.querySelectorAll("th .wl-sort-header");
          if (buttons.length !== 5 || [...buttons].some(b => !b.offsetWidth || b.firstChild.scrollWidth > b.firstChild.clientWidth)) return false;
          const heading = el.querySelector("th:nth-child(6)").getBoundingClientRect();
          return el.scrollWidth === el.clientWidth && [...el.querySelectorAll(".wl-file-permissions")].every(cell =>
            cell.scrollWidth <= cell.clientWidth && Math.abs(cell.getBoundingClientRect().left - heading.left) < 1);
        }), width);
      }
      const checkbox = files.getByLabel("选择 constructor");
      assert.equal(await checkbox.isChecked(), false);
      await checkbox.check();
      const names = () => files.locator(".wl-file-name").allTextContents();
      const sortBy = async (label, direction = "ascending") => {
        const header = files.getByRole("columnheader", { name: label, exact: true });
        await header.click({ position: { x: 2, y: 3 } });
        assert.equal(await header.getAttribute("aria-sort"), direction);
      };
      const animations = () => files.locator("tbody tr").evaluateAll(rows => rows.flatMap(row =>
        row.getAnimations().map(a => a.effect.getKeyframes()[0].transform ? "slide" : a.id)));
      await sortBy("大小");
      assert.ok((await animations()).includes("slide"));
      assert.deepEqual(await names(), ["log2", "constructor", "__proto__", "log10", "app"]);
      await page.getByRole("button", { name: "减少动态效果" }).click();
      await sortBy("大小", "descending");
      const reduced = await animations();
      assert.ok(reduced.includes("wl-sort-highlight") && !reduced.includes("slide"));
      assert.deepEqual(await names(), ["log10", "__proto__", "constructor", "log2", "app"]);
      await page.getByRole("button", { name: "增强动态效果" }).click();
      await sortBy("名称");
      assert.deepEqual((await names()).filter(n => n.startsWith("log")), ["log2", "log10"]);
      await sortBy("属组");
      assert.deepEqual(await names(), ["log10", "constructor", "log2", "app", "__proto__"]);
      await sortBy("类型");
      assert.deepEqual(await names(), entries.map(it => it.name));
      await sortBy("修改时间");
      assert.deepEqual(await names(), ["log10", "__proto__", "constructor", "log2", "app"]);
      assert.ok(await checkbox.isChecked());
      await files.getByRole("button", { name: "重命名" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("textbox").fill("../other");
      await dialog.getByRole("button", { name: "确定" }).click();
      await dialog.getByText(/请输入单个有效名称/).waitFor();
      await dialog.getByRole("button", { name: "取消" }).click();

      const pending = page.waitForRequest(req => new URL(req.url()).searchParams.get("path") === "/app");
      await files.getByRole("button", { name: "app", exact: true }).click();
      await pending;
      const jump = async path => {
        await files.getByTitle("输入完整路径", { exact: true }).click();
        await files.getByLabel("目录路径").fill(path);
        await page.keyboard.press("Enter");
      };
      await jump("/private");
      await files.getByText("目录访问受限").waitFor();
      await slow.fulfill({ json: { path: "/app", items: entries } });
      assert.equal(await checkbox.count(), 0);
      assert.ok(await files.getByRole("button", { name: "上传" }).isDisabled());
      assert.equal(await files.getByText("空目录").count(), 0);
      await files.getByTitle("上一级").click();
      await files.getByLabel("选择 __proto__").check();
      let partial = true;
      await page.route("**/files/download?*", route => route.fulfill({
        headers: { "X-CloudScope-Completion": "v1" }, body: partial ? "partial" : "archiveCloudScope-Tar-Complete",
      }));
      await files.getByRole("button", { name: "下载" }).click();
      await files.getByText(/打包未完成/).waitFor();
      partial = false;
      const saved = page.waitForEvent("download");
      await files.getByRole("button", { name: "下载" }).click();
      const stream = await (await saved).createReadStream();
      let bytes = "";
      for await (const chunk of stream) bytes += chunk.toString();
      assert.equal(bytes, "archive");
      const upload = page.waitForRequest("**/files/upload?*");
      let finishUpload;
      const writing = new Promise(resolve => { finishUpload = resolve; });
      await page.route("**/files/upload?*", async route => {
        await writing;
        await route.fulfill({ json: {} });
      });
      await files.locator('input[type="file"]').setInputFiles({ name: "sample.txt", mimeType: "text/plain", buffer: Buffer.from("test") });
      await upload;
      await page.getByTitle("收起文件窗口").click();
      await page.getByTitle("展开文件窗口").click();
      await files.getByText(/打包未完成/).waitFor();
      await files.getByText("sample.txt").waitFor();
      await jump("/empty");
      await files.getByText("空目录").waitFor();
      const refreshed = page.waitForResponse(res => new URL(res.url()).searchParams.get("path") === "/empty");
      finishUpload();
      await refreshed;
      await files.getByText("空目录").waitFor();
      assert.equal(await checkbox.count(), 0);
      await page.unroute("**/files/upload?*");
      await page.evaluate(() => [...window.shellConnections][0].close());
      await page.locator(".wl-shell-status").filter({ hasText: "已断开" }).waitFor();
      await page.getByTitle("关闭全部", { exact: true }).click();
      await page.waitForFunction(() => window.shellConnections.size === 0);
      await page.unroute("**/files?*");
      await page.unroute("**/files/download?*");
    });
    await t.test("并行 Shell 切换后关闭全部释放连接", async () => {
      for (let i = 0; i < 2; i++) {
        await page.getByTitle("操作", { exact: true }).nth(i).click();
        await page.locator(".wl-menu-item").filter({ hasText: "Shell" }).click();
        await page.getByRole("button", { name: "api", exact: true }).click();
        await page.waitForFunction(n => window.shellConnections.size === n, i + 1);
      }
      await page.getByTitle("最小化", { exact: true }).click();
      assert.equal(await page.evaluate(() => window.shellConnections.size), 2);
      await page.getByTitle("展开", { exact: true }).click();
      await page.waitForFunction(() => document.activeElement.matches(".xterm-helper-textarea"));
      await page.getByTitle("关闭全部", { exact: true }).click();
      await page.waitForFunction(() => window.shellConnections.size === 0);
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
      await page.getByTitle("关闭全部", { exact: true }).click();
      await page.getByRole("button", { name: "放弃修改" }).click();
      for (let i = 0; i < 3; i++) {
        await page.getByTitle("操作", { exact: true }).first().click();
        await page.getByText(/Edit$/).first().click();
        await page.locator(".monaco-editor .view-lines").first().waitFor();
        await page.getByTitle("关闭全部", { exact: true }).click();
        await page.locator(".monaco-editor").first().waitFor({ state: "detached" });
      }
    });
    await t.test("大列表滚动、跨窗口全选与可视行排序动效", async () => {
      const items = Array.from({ length: 500 }, (_, i) => ({
        ...pod, metadata: { ...metadata, name: "worker-" + (500 - i), uid: "worker-" + i,
          creationTimestamp: new Date(Date.now() - 10000 - 2000 * i).toISOString() },
      }));
      await page.route("**/api/clusters/local/pods?*", route =>
        route.fulfill({ json: { items, serverTimeMs: Date.now() } }));
      await page.getByText("刷新列表", { exact: true }).click();
      const rows = page.locator(".wl-resource-table-body > tr.wl-table-row");
      await rows.first().getByText("worker-500", { exact: true }).waitFor();
      assert.ok(await rows.count() < 50);
      const pane = page.locator(".wl-resource-table-body").locator("../..");
      const fullHeight = await pane.evaluate(el => el.clientHeight);
      await rows.first().getByTitle("操作", { exact: true }).click();
      await page.locator(".wl-row-menu button").filter({ hasText: "Logs" }).click();
      await page.getByRole("button", { name: "api", exact: true }).click();
      await page.getByTitle("最小化", { exact: true }).click();
      await page.locator(".wl-workspace-content").waitFor({ state: "hidden" });
      const bar = page.locator(".wl-workspace-panel");
      const checkLastRow = async () => {
        await pane.evaluate(el => { el.scrollTop = el.scrollHeight; });
        await rows.last().getByText("worker-1", { exact: true }).waitFor();
        const top = (await bar.boundingBox()).y;
        const bottom = await pane.evaluate(el => el.getBoundingClientRect().bottom);
        assert.ok(bottom < top, "列表底边 " + bottom + " 应高于工作区顶边 " + top);
        assert.ok(await rows.last().evaluate(el => el.getBoundingClientRect().bottom) <= bottom + 1);
        await rows.last().getByTitle("操作", { exact: true }).click({ trial: true });
      };
      await checkLastRow();
      const minimizedHeight = await pane.evaluate(el => el.clientHeight);
      await bar.locator(".wl-bottom-panel-tabs-scroll").evaluate(el => { el.style.paddingBottom = "28px"; });
      await page.waitForFunction(height => document.querySelector(".wl-list-pane").clientHeight < height, minimizedHeight);
      await bar.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
      await checkLastRow();
      await page.getByTitle("关闭全部", { exact: true }).click();
      await bar.waitFor({ state: "detached" });
      assert.equal(await pane.evaluate(el => el.clientHeight), fullHeight);
      await pane.evaluate(el => { el.scrollTop = 0; });
      const all = page.locator("thead input[type=checkbox]").first();
      await all.check();
      await pane.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await rows.last().getByText("worker-1", { exact: true }).waitFor();
      assert.ok(await rows.last().getByRole("checkbox").isChecked());
      assert.ok(await rows.count() < 50);
      await all.uncheck();
      await pane.evaluate(el => { el.scrollTop = 0; });
      await rows.first().getByText("worker-500", { exact: true }).waitFor();
      assert.ok(!await rows.first().getByRole("checkbox").isChecked());
      await page.locator("th[aria-sort]").first().click();
      await rows.first().getByText("worker-1", { exact: true }).waitFor();
      const moving = await rows.evaluateAll(items => items.filter(row =>
        row.getAnimations().some(a => a.effect.getKeyframes()[0].transform)).length);
      assert.ok(moving > 0 && moving < await rows.count());
      const filter = page.getByPlaceholder("按 Name 关键字过滤");
      await filter.fill("worker-500");
      await rows.first().getByText("worker-500", { exact: true }).waitFor();
      assert.equal(await rows.count(), 1);
      const age = rows.first().locator("td").nth(4);
      const initialAge = await age.innerText();
      assert.match(initialAge, /s$/);
      await page.waitForFunction(value => document.querySelector(".wl-resource-table-body tr td:nth-child(5)")?.textContent !== value, initialAge);
      assert.equal(await rows.first().evaluate(row => row.getAnimations().length), 0);
      await page.getByRole("button", { name: "减少动态效果" }).waitFor();
    });
    await t.test("短列表和空列表卡片止于最后一行", async () => {
      const checkBottom = async text => {
        const row = page.locator(".wl-list-pane tbody tr").filter({ hasText: text });
        await row.waitFor();
        const gap = await row.evaluate(el => {
          const pane = el.closest(".wl-list-pane");
          return pane.getBoundingClientRect().top + pane.clientHeight - el.getBoundingClientRect().bottom;
        });
        assert.ok(Math.abs(gap) <= 1, `${text} 行下方间距 ${gap}px`);
      };
      await checkBottom("worker-500");
      await page.getByPlaceholder("按 Name 关键字过滤").clear();
      await page.route("**/api/clusters/local/pods?*", route =>
        route.fulfill({ json: { items: [], serverTimeMs: Date.now() } }));
      await page.getByText("刷新列表", { exact: true }).click();
      await checkBottom("当前作用域暂无 Pod");
      await page.getByRole("button", { name: "Stateful Sets", exact: true }).click();
      await checkBottom("暂无 StatefulSet");
    });
    await t.test("Secret 下拉支持长键名、键盘切换及未保存修改确认", async () => {
      const secret = { metadata: { name: "settings", namespace, uid: "s1", resourceVersion: "1" },
        type: "Opaque", immutable: false, keyCount: 30 };
      const keys = Array.from({ length: secret.keyCount }, (_, i) => "field-" + i + "-" + "x".repeat(70));
      await page.route("**/api/clusters/local/secrets?*", route => route.fulfill({ json: { items: [secret] } }));
      await page.route("**/secrets/demo/settings/keys", route => route.fulfill({ json: { secret, keys } }));
      await page.locator("#resource-sidebar").getByText("Secrets", { exact: true }).click();
      await page.getByRole("button", { name: "操作 Secret settings" }).click();
      await page.getByRole("button", { name: "更新键值" }).click();
      const key = page.getByRole("combobox", { name: "键名" });
      const format = page.getByRole("combobox", { name: "输入格式" });
      await format.click();
      await page.getByRole("option", { name: "Base64" }).click();
      assert.equal(await format.innerText(), "Base64");
      const input = page.getByPlaceholder("输入新的键值");
      await input.fill("dGVzdA==");
      await key.click();
      const first = page.getByRole("option", { name: keys[0], exact: true });
      assert.ok(await first.evaluate(el => {
        const panel = el.closest(".wl-select-panel").getBoundingClientRect();
        const option = el.getBoundingClientRect();
        return Math.abs((option.left - panel.left) - (panel.right - option.right)) <= 1;
      }));
      await first.click();
      assert.equal(await input.inputValue(), "dGVzdA==");
      await key.click();
      await page.keyboard.press("End");
      const list = page.getByRole("listbox", { name: "键名" });
      await list.waitFor();
      await page.waitForFunction(() => document.querySelector('[role="listbox"]')?.scrollTop > 0);
      assert.ok(await list.evaluate(el => el.scrollWidth <= el.clientWidth));
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "保留修改" }).click();
      assert.equal(await key.innerText(), keys[0]);
      assert.equal(await input.inputValue(), "dGVzdA==");
      await key.click();
      await page.getByRole("option", { name: keys[1], exact: true }).click();
      await page.getByRole("button", { name: "放弃修改" }).click();
      assert.equal(await key.innerText(), keys[1]);
      assert.equal(await input.inputValue(), "");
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
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window);
    window.logStreams = new Set();
    window.fetch = (url, init) => {
      const path = new URL(String(url), location.href).pathname;
      if (!path.endsWith("/logs")) return fetch(url, init);
      window.logContainer = new URL(String(url), location.href).searchParams.get("container");
      const label = "logs-" + path.split("/")[3];
      return Promise.resolve(new Response(new ReadableStream({
        start(controller) {
          const encoder = new TextEncoder();
          controller.enqueue(encoder.encode(label + "\n"));
          window.logStreams.add(controller);
          const timer = setInterval(() => controller.enqueue(encoder.encode(label + " " + "x".repeat(320) + "\n")), 1000);
          init.signal.addEventListener("abort", () => {
            clearInterval(timer);
            controller.close();
            window.logStreams.delete(controller);
          });
        },
      })));
    };
  });
  const scopes = ["alpha", "beta"].map(id => ({ id, clusterId: id, namespace, alias: id, accessRole: "viewer" }));
  const clusters = scopes.map(({ id }) => ({ id, name: id, filePath: "/" + id }));
  const multiPod = { ...pod, spec: { containers: [...pod.spec.containers, { name: "sidecar" }] } };
  let signedIn = false;
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/auth/login") signedIn = true;
    if (!signedIn) return route.fulfill({ status: 401, json: { code: "UNAUTHENTICATED" } });
    if (path.startsWith("/api/auth/")) return route.fulfill({ json: { user: { id: 2, username: "tester", role: "user" }, scopes } });
    if (path.endsWith("/watch")) return route.fulfill({ body: "" });
    if (path.endsWith("/describe")) return route.fulfill({ json: { pod: multiPod, events: [] } });
    const items = path === "/api/clusters" ? clusters : path.endsWith("/cluster-combos") ? scopes
      : path.endsWith("/pods") ? [multiPod] : path.endsWith("/namespaces") ? [namespace] : [];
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
    await page.getByText("logs-" + id).first().waitFor();
    const container = page.getByRole("combobox", { name: "容器" });
    await container.click();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    assert.equal(await container.innerText(), "api");
    await container.click();
    await page.getByRole("option", { name: "sidecar" }).click();
    assert.equal(await container.innerText(), "sidecar");
    await page.waitForFunction(() => window.logContainer === "sidecar");
    assert.equal(await page.evaluate(() => window.logStreams.size), 1);
    await page.getByRole("button", { name: "Download", exact: true }).click();
    await page.getByRole("button", { name: "Visible logs" }).waitFor();
    await page.getByRole("button", { name: "All logs" }).waitFor();
    await page.keyboard.press("Escape");
  }
  const tabs = page.locator(".wl-bottom-panel-tab");
  assert.equal(await tabs.count(), 2);
  scopes.shift();
  await tabs.filter({ hasText: "alpha / demo" }).waitFor({ state: "detached" });
  assert.equal(await tabs.count(), 1);
  assert.match(await tabs.first().innerText(), /beta/);
  const minutes = process.env.LOG_SOAK === "1" ? 30 : 0;
  for (let minute = 0; minute <= minutes; minute++) {
    if (minute) await page.waitForTimeout(60_000);
    await page.mouse.move(100 + minute, 20);
    const sample = await page.evaluate(() => ({
      connections: window.logStreams.size,
      heapMiB: Math.round(performance.memory.usedJSHeapSize / 1048576),
      chars: Array.from(document.querySelectorAll("pre")).find(el => el.textContent.includes("logs-beta"))?.textContent.length,
    }));
    if (minutes) console.log("日志长稳", minute, sample);
    assert.equal(sample.connections, 1);
    assert.ok(sample.chars > 0 && sample.chars <= 512 * 1024);
  }
  await page.getByTitle("关闭全部", { exact: true }).click();
  await page.waitForFunction(() => window.logStreams.size === 0);
});
