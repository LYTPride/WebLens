// 先执行 npm run build。仅使用本地静态资源和模拟接口。
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({
  build: { outDir: process.env.BENCH_DIST || "dist" },
  preview: { host: "127.0.0.1", port: 0 },
});
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--disable-gpu"] });
  console.log("Events 数量 | 列表 ms | Watch ms | 排序 ms | 滚动 ms | 筛选 ms | JS 堆 MiB");
  for (const size of [100, 500, 1000, 3000, 5000]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const scope = { id: "s1", clusterId: "local", namespace: "demo", alias: "bench" };
    const items = Array.from({ length: size }, (_, i) => ({
      metadata: { name: "ev-" + i, namespace: "demo", uid: "e-" + i },
      type: "Warning", reason: "BackOff", message: "retry-" + i, involvedObject: { kind: "Pod", name: "pod-" + i },
    }));
    const mock = {
      "/api/auth/me": { user: { id: 1, role: "user", username: "test" }, scopes: [scope] },
      "/api/clusters": { items: [{ id: "local", name: "local", filePath: "/local" }] },
      "/api/cluster-combos": { items: [scope] },
      "/api/clusters/local/namespaces": { items: ["demo"] },
      "/api/clusters/local/events": { items },
    };
    await page.route("**/api/**", route => route.fulfill({
      json: { items: [], ...mock[new URL(route.request().url()).pathname], serverTimeMs: Date.now() },
    }));
    await page.addInitScript(() => {
      const fetch = window.fetch.bind(window);
      window.fetch = (url, init) => new URL(String(url), location.href).pathname.endsWith("/events/watch")
        ? Promise.resolve(new Response(new ReadableStream({ start(c) { window.events = c; } })))
        : fetch(url, init);
    });
    const errors = [];
    page.on("pageerror", err => errors.push(err.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.locator(".wl-scope-trigger").click();
    await page.locator(".wl-scope-row").hover();
    const frame = () => page.evaluate(() => new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now())))));
    const start = await frame();
    await page.locator(".wl-scope-apply").click();
    const rows = page.locator("main .wl-resource-table-body > tr.wl-table-row");
    await rows.first().getByText("retry-0", { exact: true }).waitFor();
    await page.waitForFunction(n => document.querySelector("main h3")?.textContent.includes(n), String(size));
    const listed = await frame();
    await page.evaluate(object => {
      window.events.enqueue(new TextEncoder().encode(JSON.stringify({ type: "MODIFIED", object }) + "\n"));
    }, { ...items[0], message: "changed" });
    await page.getByText("changed", { exact: true }).first().waitFor({ state: "attached" });
    const updated = await frame();
    await page.locator("main th[aria-sort]").first().click();
    const sorted = await frame();
    const pane = page.locator("main .wl-resource-table-body").locator("../..");
    await pane.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await page.waitForFunction(() => !document.querySelector(".wl-resource-table-body > tr[data-spacer]:last-child"));
    const scrolled = await frame();
    await page.getByPlaceholder(/按 Reason/).fill("changed");
    await page.waitForFunction(() => document.querySelectorAll("main tbody tr").length === 1);
    const filtered = await frame();
    const heap = await page.evaluate(() => performance.memory.usedJSHeapSize / 1048576);
    console.log(size, ...[listed-start, updated-listed, sorted-updated, scrolled-sorted, filtered-scrolled, heap].map(Math.round));
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser?.close();
  server.httpServer.close();
}
