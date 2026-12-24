import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

test("权限与平台配置的长作用域、用户切换和失败反馈", async t => {
  const server = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false }, logLevel: "error" });
  await server.listen();
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--disable-gpu"] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1024, height: 720 } });
  page.setDefaultTimeout(5000);
  const scope = { id: "s1", clusterId: "local", namespace: "train-uat", alias: "训练环境", role: "operator" };
  const longName = "kubernetes-" + "a1b2c3".repeat(14);
  const users = ["alice", "bob", "carol"].map((username, i) => ({ id: i + 2, username, role: "user", scopeCount: 1 }));
  const grants = role => ({ groupGrants: [], scopeGrants: [{ scopeId: "s1", role }] });
  const responses = {
    "/api/auth/me": { user: { id: 1, username: "admin", role: "admin", isRoot: true }, scopes: [scope] },
    "/api/clusters": { items: [{ id: "local", name: longName, filePath: "/" + longName }] },
    "/api/cluster-combos": { items: [scope] },
    "/api/auth/admin/users": { items: users },
    "/api/auth/admin/scope-groups": { items: [] },
    "/api/auth/admin/users/2/grants": grants("operator"),
    "/api/auth/admin/users/3/grants": grants("viewer"),
  };
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/3/grants")) await delayed;
    if (path.endsWith("/4/grants") || path === "/api/cluster-combos/s1") {
      return route.fulfill({ status: 400, json: { error: "模拟操作失败" } });
    }
    return route.fulfill({ json: responses[path] ?? { items: [] } });
  });
  await page.goto(server.resolvedUrls.local[0]);
  const button = name => page.getByRole("button", { name, exact: true });
  await button("权限配置").click();
  await button("用户管理").click();
  await t.test("工具栏焦点框不被裁切，下拉高亮左右等距", async () => {
    const checkFocus = async control => {
      await control.click();
      assert.ok(await control.evaluate(el => {
        const style = getComputedStyle(el);
        const width = parseFloat(style.outlineWidth);
        const extent = width + parseFloat(style.outlineOffset);
        const rect = el.getBoundingClientRect();
        const body = el.closest(".wl-access-body").getBoundingClientRect();
        return width > 0 && rect.top - extent >= body.top && rect.left - extent >= body.left;
      }));
    };
    await checkFocus(page.getByPlaceholder("用户名", { exact: true }));
    for (const name of ["平台身份", "审计用户", "审计操作", "审计结果"]) {
      if (name === "审计用户") await button("审计记录").click();
      await checkFocus(page.getByRole("combobox", { name }));
      const option = page.getByRole("option", { selected: true });
      assert.ok(await option.evaluate(el => {
        const row = el.getBoundingClientRect();
        const menu = el.closest(".wl-dropdown-surface").getBoundingClientRect();
        return Math.abs((row.left - menu.left) - (menu.right - row.right)) < 1;
      }), name);
      await page.keyboard.press("Escape");
    }
  });
  await button("角色授权").click();
  const role = page.getByRole("combobox", { name: /作用域角色/ });
  await role.getByText("读写运维").waitFor();
  await t.test("长文件名不挤出角色选择器", async () => {
    for (const width of [1024, 768, 480]) {
      await page.setViewportSize({ width, height: 720 });
      await role.click();
      const option = page.getByRole("option", { name: "只读观察者" });
      await option.click();
      assert.match(await role.innerText(), /只读观察者/);
      assert.ok(await role.evaluate(el => {
        for (let parent = el.parentElement; parent; parent = parent.parentElement) {
          if (parent.scrollWidth > parent.clientWidth + 1) return false;
          if (parent.getAttribute("role") === "dialog") break;
        }
        return true;
      }), String(width));
      await role.click();
      await page.getByRole("option", { name: "读写运维" }).click();
    }
  });
  await page.setViewportSize({ width: 1024, height: 720 });
  await t.test("迟到的授权不会覆盖当前用户", async () => {
    const pending = page.waitForRequest("**/3/grants");
    await page.getByText("bob", { exact: true }).click();
    await pending;
    await page.getByText("alice", { exact: true }).click();
    await role.getByText("读写运维").waitFor();
    const finished = page.waitForResponse("**/3/grants");
    release();
    await (await finished).finished();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.match(await role.innerText(), /读写运维/);
  });
  await t.test("授权加载失败不显示其他用户的授权", async () => {
    await page.getByText("carol", { exact: true }).click();
    await page.getByText("模拟操作失败").waitFor();
    assert.equal(await role.count(), 0);
  });
  await button("关闭").click();
  await button("平台配置").click();
  await button("集群设置").click();
  await page.getByPlaceholder("可选：为作用域起个别名").fill("测试");
  await button("保存别名 train-uat").click();
  await page.getByText("模拟操作失败").waitFor();
  await page.getByPlaceholder(/搜索 kubeconfig 文件名 .*别名/).fill("missing");
  await page.getByText("没有匹配的作用域", { exact: true }).waitFor();
});
