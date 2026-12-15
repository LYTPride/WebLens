export type Operation = {
  action: "重启" | "扩缩容" | "删除" | "强制删除";
  name: string;
  namespace: string;
  uid: string;
  started: number;
  generation?: number;
  replicas?: number;
};

type Snapshot = {
  metadata: { name: string; namespace?: string; uid?: string; generation?: number };
  spec?: { replicas?: number };
  status?: {
    observedGeneration?: number;
    replicas?: number;
    updatedReplicas?: number;
    availableReplicas?: number;
    readyReplicas?: number;
    conditions?: { type: string; reason?: string; status: string }[];
  };
};

export function operationProgress(task: Operation, rows: Snapshot[], now: number) {
  const current = rows.find(r => r.metadata.namespace === task.namespace && r.metadata.name === task.name);
  const pending = now - task.started >= 600_000 ? "等待超时，请检查事件" : "进行中";
  if (task.action === "删除" || task.action === "强制删除") {
    if (current?.metadata.uid === task.uid) return pending;
    return task.action === "强制删除" ? "原 UID 已从 API 消失，进程状态未验证" : "原 UID 已移除";
  }
  if (!current || current.metadata.uid !== task.uid) return "目标已消失或重建";
  if (!task.generation || task.replicas == null) return "已提交，缺少版本信息";
  const generation = current.metadata.generation ?? 0;
  if (generation > task.generation) return "已被后续变更替代";
  const status = current.status;
  if ((status?.observedGeneration ?? 0) < task.generation || generation < task.generation) return pending;
  if (status?.conditions?.some(c => c.type === "Progressing" && c.status === "False" && c.reason === "ProgressDeadlineExceeded")) {
    return "滚动更新超时，请检查事件";
  }
  const n = task.replicas;
  if (current.spec?.replicas === n && (status?.replicas ?? 0) === n &&
    (status?.updatedReplicas ?? 0) === n && (status?.availableReplicas ?? 0) === n &&
    (status?.readyReplicas ?? 0) === n) return n ? "已就绪" : "已缩容至 0";
  return `${pending} · 可用 ${status?.availableReplicas ?? 0}/${n}`;
}

export function deploymentOperation(action: "扩缩容" | "重启", response: unknown): Operation | null {
  const item = response as Snapshot;
  const meta = item?.metadata;
  if (!meta?.uid || !meta.namespace || !meta.name) return null;
  return { action, name: meta.name, namespace: meta.namespace, uid: meta.uid,
    generation: meta.generation, replicas: item.spec?.replicas, started: Date.now() };
}
