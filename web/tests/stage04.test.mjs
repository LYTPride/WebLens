import { indexStatefulSetPods } from "../src/utils/statefulsetPods.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { buildIngressTroubleshoot, diagnoseIngress, indexIngressServices, indexPodSelectors, podsMatchingSelector } from "../src/utils/ingressTroubleshoot.ts";

const pods = ["prod", "dev", "prod"].map((namespace, i) => ({
  metadata: { namespace, name: "pod-" + i, labels: { "example.org/app": "api", tier: String(i % 2) } },
  status: { phase: "Running" },
}));

test("命名空间和多标签索引与逐行筛选等价，不复用旧快照", () => {
  const match = indexPodSelectors(pods);
  for (const ns of ["prod", "dev", "none"]) {
    for (const labels of [undefined, {}, { tier: "0" }, { "example.org/app": "api", tier: "1" }, { missing: "" }]) {
      assert.deepEqual(match(ns, labels), podsMatchingSelector(pods, ns, labels));
    }
  }
  assert.equal(indexPodSelectors([])("prod", { tier: "0" }).length, 0);
});

test("同名跨命名空间 Service 和 Ingress 诊断隔离", () => {
  const services = ["prod", "dev"].map(namespace => ({
    metadata: { namespace, name: "api" },
    spec: { selector: { tier: "0" }, ports: [{ port: 80 }] },
  }));
  const index = indexIngressServices(services);
  for (const namespace of ["prod", "dev", "none"]) {
    const row = { metadata: { namespace, name: "web" }, spec: { defaultBackend: { service: { name: "api", port: { number: 80 } } } } };
    assert.deepEqual(diagnoseIngress(row, index, indexPodSelectors(pods), {}), buildIngressTroubleshoot(row, services, pods));
  }
});

test("StatefulSet 按命名空间和属主关联，仅无引用时按序号回退", () => {
  const rows = [
    { name: "db-x-0", namespace: "prod" },
    { name: "db-x-1", namespace: "prod", ownerReferences: [{ kind: "Job", name: "db-x" }] },
    { name: "other", namespace: "prod", ownerReferences: [{ kind: "StatefulSet", name: "db-x" }] },
    { name: "db-x-0", namespace: "test" },
  ].map(metadata => ({ metadata }));
  const index = indexStatefulSetPods(rows);
  assert.deepEqual(index.get("prod/db-x"), [rows[0], rows[2]]);
  assert.deepEqual(index.get("test/db-x"), [rows[3]]);
});
