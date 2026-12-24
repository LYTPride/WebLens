import test from "node:test";
import assert from "node:assert/strict";
import { locate, ownedPods } from "../src/utils/resourceNavigation.ts";
import { containerRows, podTimeline, podReferences, eventReferences } from "../src/utils/podDiagnostics.ts";
import { deploymentOperation, operationProgress } from "../src/utils/operationProgress.ts";

const metadata = { namespace: "demo", name: "app", uid: "uid", generation: 4 };
const pod = { metadata, spec: {
  containers: [{ name: "proxy" }, { name: "api", envFrom: [{ secretRef: { name: "token" } }] }],
  volumes: [{ projected: { sources: [{ configMap: { name: "settings" } }, { secret: { name: "token" } }] } },
    { persistentVolumeClaim: { claimName: "data" } }],
}, status: { containerStatuses: [
  { name: "proxy", ready: true },
  { name: "api", ready: false, state: { waiting: { reason: "CrashLoopBackOff" } },
    lastState: { terminated: { reason: "OOMKilled", exitCode: 137, finishedAt: "2026-01-01T03:00:00Z" } } },
] } };

test("精确定位拒绝同名前缀、异命名空间与同名新实例", () => {
  const rows = [{ metadata }, ...[{ name: "app2" }, { namespace: "test" }, { uid: "new" }]
    .map(change => ({ metadata: { ...metadata, ...change } }))];
  assert.deepEqual(locate(rows, metadata), [rows[0]]);
  assert.deepEqual(locate(rows, { ...metadata, uid: undefined }), [rows[0], rows[3]]);
  assert.equal(locate(rows, null), rows);
});

test("异常容器优先，时间线保留聚合事件次数", () => {
  assert.equal(containerRows(pod)[0].name, "api");
  const events = podTimeline({ pod, events: [{ lastTimestamp: "2026-01-01T00:00:00Z", count: 9 }] });
  assert.equal(events.length, 2);
  assert.equal(events[0].reason, "OOMKilled");
  assert.equal(events[1].count, 9);
});

test("配置引用去重并区分工作负载和 Service", () => {
  const refs = podReferences({ pod, workload: { kind: "Deployment", name: "app", uid: "d" }, services: ["app"] });
  assert.deepEqual(refs.map(r => r.kind), ["Deployment", "Secret", "ConfigMap", "PersistentVolumeClaim", "Service"]);
});

test("旧版本就绪、滚动中、同名重建均不能判定本次重启完成", () => {
  const dep = { metadata, spec: { replicas: 2 }, status: { replicas: 2, readyReplicas: 2, updatedReplicas: 2, availableReplicas: 2, observedGeneration: 3 } };
  const task = deploymentOperation("重启", dep);
  const progress = () => operationProgress(task, [dep], task.started);
  assert.equal(progress(), "进行中");
  assert.match(operationProgress(task, [dep], task.started + 601000), /超时/);
  dep.status.observedGeneration = 4;
  dep.status.replicas = 3;
  assert.match(progress(), /进行中/);
  dep.status.replicas = 2;
  assert.equal(progress(), "已就绪");
  dep.metadata = { ...metadata, generation: 5 };
  assert.match(progress(), /替代/);
  dep.metadata = { ...metadata, uid: "new" };
  assert.match(progress(), /重建/);
});

test("缩容至零等待控制器观察到新版本，零值可省略", () => {
  const dep = { metadata, spec: { replicas: 0 }, status: { observedGeneration: 4 } };
  const task = deploymentOperation("扩缩容", dep);
  assert.equal(operationProgress(task, [dep], Date.now()), "已缩容至 0");
});

test("强制删除仅确认原 UID 从 API 消失", () => {
  const task = { ...metadata, action: "强制删除", started: Date.now() };
  assert.equal(operationProgress(task, [pod], Date.now()), "进行中");
  assert.match(operationProgress(task, [{ metadata: { ...metadata, uid: "new" } }], Date.now()), /进程状态未验证/);
});

test("工作负载反查按控制器 UID，排除同名旧副本及非控制器引用", () => {
  const owner = { kind: "ReplicaSet", uid: "rs", controller: true };
  const rows = [owner, { ...owner, uid: "old" }, { ...owner, controller: false }].map(ref => ({
    metadata: { ...metadata, ownerReferences: [ref] },
  }));
  assert.deepEqual(ownedPods(rows, { workload: "Deployment", namespace: "demo", ownerUids: ["rs"] }), [rows[0]]);
});

test("调度和挂载事件仅推荐同命名空间的实际引用，未指名时保留全部候选 PVC", () => {
  const target = { metadata, spec: { ...pod.spec, volumes: [
    ...pod.spec.volumes, { name: "logs", persistentVolumeClaim: { claimName: "logs-pvc" } },
    { name: "settings-vol", configMap: { name: "settings" } },
  ], imagePullSecrets: [{ name: "registry" }] } };
  const refs = podReferences({ pod: target });
  const names = (reason, message) => eventReferences(target, refs, { reason, message }).map(r => r.name);
  assert.deepEqual(names("FailedScheduling", "pod has unbound immediate PersistentVolumeClaims."), ["data", "logs-pvc"]);
  assert.deepEqual(names("FailedScheduling", 'persistentvolumeclaim "data" not found'), ["data"]);
  assert.deepEqual(names("FailedScheduling", "0/6 nodes are available: Insufficient cpu"), []);
  assert.deepEqual(names("FailedMount", 'MountVolume.SetUp failed for volume "settings-vol"'), ["settings"]);
  assert.deepEqual(names("FailedMount", 'configmap "settings-old" not found'), []);
  assert.deepEqual(names("FailedAttachVolume", 'AttachVolume.Attach failed for volume "logs"'), ["logs-pvc"]);
  assert.deepEqual(names("Failed", "couldn’t find key in Secret demo/token"), ["token"]);
  assert.deepEqual(names("Failed", "couldn’t find key in Secret other/token"), []);
  assert.deepEqual(names("FailedToRetrieveImagePullSecret", "Unable to retrieve some image pull secrets (registry)"), ["registry"]);
  assert.deepEqual(names("FailedToRetrieveImagePullSecret", "(token)"), []);
  assert.deepEqual(names("BackOff", "Back-off pulling image"), []);
});
