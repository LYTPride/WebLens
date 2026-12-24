import test from "node:test";
import assert from "node:assert/strict";
import {
  ageSortLiveUntil, creationTimestampToAgeSeconds, formatAgeFromMetadata,
} from "../src/utils/k8sCreationTimestamp.ts";

const row = ms => ({ metadata: { creationTimestamp: new Date(ms).toISOString() } });

test("Age 排序保留未来时间归零、同秒并列与亚秒差异", () => {
  assert.equal(ageSortLiveUntil([row(1000), row(1000), {}]), 0);
  assert.equal(ageSortLiveUntil([row(2000), row(1000)]), 3000);
  assert.equal(ageSortLiveUntil([row(2100), row(1900)]), Infinity);
  const ages = now => [1900, 2100].map(t => creationTimestampToAgeSeconds(row(t).metadata, now));
  assert.deepEqual(ages(1000), [0, 0]);
  assert.deepEqual(ages(3000), [1, 0]);
  assert.deepEqual(ages(3100), [1, 1]);
});

test("时间戳缓存保留服务端基准并识别元数据变化", () => {
  const { metadata } = row(5000);
  assert.equal(formatAgeFromMetadata(metadata, 4000), "0s");
  assert.equal(formatAgeFromMetadata(metadata, 66000), "1m1s");
  metadata.creationTimestamp = { Time: new Date(65000).toISOString() };
  assert.equal(formatAgeFromMetadata(metadata, 66000), "1s");
  metadata.creationTimestamp = "invalid";
  assert.equal(formatAgeFromMetadata(metadata, 66000), "-");
});
