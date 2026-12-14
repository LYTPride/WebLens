import test from "node:test";
import assert from "node:assert/strict";
import { panelTabId } from "../src/utils/panelTabId.ts";
import { buildIngressTroubleshoot, buildIngressTroubleshootFromDescribeView, podsMatchingSelector } from "../src/utils/ingressTroubleshoot.ts";

const metadata = { namespace: "prod", name: "edge", uid: "1" };
const backend = { service: { name: "gateway", port: { number: 80 } } };
const row = { metadata, spec: { rules: [{ http: { paths: [{ backend }] } }] } };
const service = { metadata: { ...metadata, name: "gateway" }, spec: { selector: { app: "api" }, ports: [{ port: 80 }] } };

test("同一任务复用，跨集群、重建、不同容器与连字符边界隔离", () => {
  for (const task of ["logs", "shell", "edit/pod", "edit/deployment", "config-editor", "secret-editor"]) {
    const id = panelTabId(task, "A", metadata);
    assert.equal(id, panelTabId(task, "A", { ...metadata }));
    assert.notEqual(id, panelTabId(task, "B", metadata));
    assert.notEqual(id, panelTabId(task, "A", { ...metadata, namespace: "dev" }));
    assert.notEqual(id, panelTabId(task, "A", { ...metadata, uid: "2" }));
    assert.notEqual(id, panelTabId(task, "A", metadata, "worker"));
  }
  assert.notEqual(panelTabId("logs", "A", { namespace: "a-b", name: "c" }),
    panelTabId("logs", "A", { namespace: "a", name: "b-c" }));
});

test("依赖未同步不能判定后端缺失，成功空快照才可判定", () => {
  for (const reason of ["加载中", "暂无访问权限", "加载失败", "连接中断"]) {
    const result = buildIngressTroubleshoot(row, [], [], { services: reason });
    assert.equal(result.label, "待确认");
    assert.ok(result.summary.includes(reason));
    assert.equal(result.badRuleCount, 0);
    assert.deepEqual(result.missingServices, []);
  }
  assert.deepEqual(buildIngressTroubleshoot(row, [], []).missingServices, ["gateway"]);
  assert.equal(buildIngressTroubleshoot(row, [service], [], { pods: "加载中" }).label, "待确认");
  assert.deepEqual(buildIngressTroubleshoot(row, [service], []).noPodServices, ["gateway"]);
});

test("联动按命名空间和标签匹配，不依赖 Service 名", () => {
  const pods = [["prod", "api-7", "api"], ["prod", "gateway-test", "other"], ["dev", "api-8", "api"]]
    .map(([namespace, name, app]) => ({ metadata: { namespace, name, labels: { app } }, status: { phase: "Running" } }));
  const { podFilter } = buildIngressTroubleshoot(row, [service], pods).ruleRows[0];
  assert.deepEqual(podsMatchingSelector(pods, podFilter.namespace, podFilter.selector), [pods[0]]);
  assert.equal(buildIngressTroubleshoot(row, [], pods).ruleRows[0].podFilter, undefined);
});

test("Describe 与列表使用相同诊断，缺少 selector 时不提供联动", () => {
  const view = { ...metadata, rules: [{ path: "/", serviceName: "gateway", port: "80" }] };
  const result = buildIngressTroubleshootFromDescribeView(view, [], [], { services: "暂无访问权限" });
  assert.equal(result.summary, "Service 暂无访问权限");
  const noSelector = { ...service, spec: { ports: service.spec.ports } };
  assert.equal(buildIngressTroubleshootFromDescribeView(view, [noSelector], []).ruleRows[0].podFilter, undefined);
});
