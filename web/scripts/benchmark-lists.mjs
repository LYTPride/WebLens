import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { indexPodSelectors, podsMatchingSelector } from "../src/utils/ingressTroubleshoot.ts";

console.log("Pod 数量 | 逐行扫描 ms | 建索引并查询 ms | 搜索和排序 ms");
for (const size of [100, 500, 1000, 3000, 5000]) {
  const pods = Array.from({ length: size }, (_, i) => ({
    metadata: { namespace: "demo", name: "pod-" + i, labels: { app: String(i), tier: "api" } },
  }));
  const selectors = pods.map(p => ({ app: p.metadata.labels.app }));
  const start = performance.now();
  const expected = selectors.map(s => podsMatchingSelector(pods, "demo", s));
  const scanned = performance.now();
  const match = indexPodSelectors(pods);
  const actual = selectors.map(s => match("demo", s));
  const indexed = performance.now();
  const rows = pods.filter(p => p.metadata.name.includes("1")).sort((a, b) => a.metadata.name.localeCompare(b.metadata.name));
  const sorted = performance.now();
  assert.deepEqual(actual, expected);
  assert.ok(rows.length);
  console.log(size, (scanned - start).toFixed(2), (indexed - scanned).toFixed(2), (sorted - indexed).toFixed(2));
}
