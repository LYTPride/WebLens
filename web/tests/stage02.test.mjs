import test from "node:test";
import assert from "node:assert/strict";
import { appendLogs, prependHistory, MAX_LOG_CHARS } from "../src/utils/logBuffer.ts";
import { canInScope } from "../src/auth/permissions.ts";

test("上翻只补前缀，保留请求期间到达的新日志", () => {
  const current = { content: "b\nc\nd\n", truncated: false };
  assert.equal(prependHistory(current, "b\nc\n", "a\nb\nc\n").content, "a\nb\nc\nd\n");
  assert.equal(prependHistory(current, "b\nc\n", "other\n"), current);
  assert.equal(prependHistory(current, "b\nc\n", "b\nc\nb\nc\n"), current);
});

test("持续追加和上翻受同一缓冲上限约束", () => {
  const large = "x".repeat(MAX_LOG_CHARS);
  const result = appendLogs({ content: large, truncated: false }, "done");
  assert.equal(result.content.length, MAX_LOG_CHARS);
  assert.ok(result.content.endsWith("done"));
  assert.ok(result.truncated);
  const restored = prependHistory({ content: "now", truncated: false }, "now", large + "now");
  assert.equal(restored.content.length, MAX_LOG_CHARS);
  assert.ok(restored.truncated);
  assert.equal(prependHistory(result, "done", "old-done"), result);
});

test("未下发能力列表时，观察者只能看资源和日志，运维可读写文件", () => {
  const session = (accessRole) => ({ user: { role: "user" }, scopes: [{ id: "scope", accessRole }] });
  for (const capability of ["file.read", "file.write", "pod.exec"]) {
    assert.equal(canInScope(session("viewer"), "scope", capability), false);
    assert.equal(canInScope(session("operator"), "scope", capability), true);
  }
  assert.equal(canInScope(session("viewer"), "scope", "pod.logs"), true);
});
