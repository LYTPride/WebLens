import type { Pod, PodDescribe, K8sEvent } from "../api";

export function podReferences(data: PodDescribe) {
  const refs = new Map<string, { kind: string; name: string; uid?: string }>();
  const add = (kind: string, name?: string, uid?: string) => {
    if (name) refs.set(kind + "/" + name, { kind, name, uid });
  };
  if (data.workload) add(data.workload.kind, data.workload.name, data.workload.uid);
  const spec = data.pod.spec;
  for (const c of [...spec?.containers ?? [], ...spec?.initContainers ?? [], ...spec?.ephemeralContainers ?? []]) {
    for (const env of c.env ?? []) {
      add("ConfigMap", env.valueFrom?.configMapKeyRef?.name);
      add("Secret", env.valueFrom?.secretKeyRef?.name);
    }
    for (const env of c.envFrom ?? []) {
      add("ConfigMap", env.configMapRef?.name);
      add("Secret", env.secretRef?.name);
    }
  }
  for (const v of spec?.volumes ?? []) {
    add("PersistentVolumeClaim", v.persistentVolumeClaim?.claimName);
    add("ConfigMap", v.configMap?.name);
    add("Secret", v.secret?.secretName);
    add("Secret", v.csi?.nodePublishSecretRef?.name);
    for (const source of v.projected?.sources ?? []) {
      add("ConfigMap", source.configMap?.name);
      add("Secret", source.secret?.name);
    }
  }
  for (const ref of spec?.imagePullSecrets ?? []) add("Secret", ref.name);
  for (const service of data.services ?? []) add("Service", service);
  return [...refs.values()];
}

export function containerRows(pod: Pod) {
  const statuses = [...pod.status?.containerStatuses ?? [], ...pod.status?.initContainerStatuses ?? []];
  return [...pod.spec?.containers ?? [], ...pod.spec?.initContainers ?? []].map(c => {
    const status = statuses.find(s => s.name === c.name);
    const exit = status?.state?.terminated ?? status?.lastState?.terminated;
    const reason = status?.state?.waiting?.reason ?? status?.state?.terminated?.reason ??
      (status?.ready ? "已就绪" : status ? "未就绪" : "待启动");
    return { ...c, status, reason, exit, abnormal: !status?.ready && reason !== "Completed" };
  }).sort((a, b) => Number(b.abnormal) - Number(a.abnormal));
}

export function podTimeline(data: PodDescribe): K8sEvent[] {
  const events = [...data.events ?? []];
  for (const { name, status, exit } of containerRows(data.pod)) {
    if (exit?.finishedAt) events.push({ metadata: {}, type: exit.exitCode ? "Warning" : "Normal", reason: exit.reason,
      lastTimestamp: exit.finishedAt, message: `${name} 退出 · ExitCode ${exit.exitCode ?? "—"}` });
    const start = status?.state?.running?.startedAt;
    if (start) events.push({ metadata: {}, type: "Normal", reason: "Started", lastTimestamp: start, message: name + " 当前实例启动" });
  }
  const time = (e: K8sEvent) => Date.parse(e.lastTimestamp ?? e.firstTimestamp ?? e.metadata?.creationTimestamp ?? "") || 0;
  return events.sort((a, b) => time(b) - time(a));
}

// 事件文本只用来缩小 Pod 声明的引用范围，不能直接作为跳转目标。
export function eventReferences(pod: Pod, refs: ReturnType<typeof podReferences>, event: K8sEvent) {
  const message = event.message ?? "";
  const reason = event.reason ?? "";
  if (reason === "FailedToRetrieveImagePullSecret") {
    const secrets = refs.filter(r => r.kind === "Secret" && pod.spec?.imagePullSecrets?.some(s => s.name === r.name));
    const names = message.match(/\(([^)]+)\)/)?.[1]?.split(/,\s*/);
    return names ? secrets.filter(r => names.includes(r.name)) : secrets;
  }
  if (!["FailedScheduling", "FailedMount", "FailedAttachVolume", "FailedMapVolume", "Failed"].includes(reason)) return [];

  const named = message.match(/\b(persistentvolumeclaim|pvc|configmap|secret)\s+["']?([\w.-]+(?:\/[\w.-]+)?)["']?/i);
  if (named) {
    const kind = named[1].toLowerCase();
    const parts = named[2].split("/");
    if (parts.length === 2 && parts[0] !== pod.metadata.namespace) return [];
    const name = parts.pop();
    return refs.filter(r => r.kind.toLowerCase() === (kind === "pvc" ? "persistentvolumeclaim" : kind) && r.name === name);
  }
  if (reason === "FailedScheduling" && /unbound immediate PersistentVolumeClaims/i.test(message)) {
    return refs.filter(r => r.kind === "PersistentVolumeClaim");
  }
  const volumeName = message.match(/\bfor volume "([^"]+)"/i)?.[1];
  const volume = pod.spec?.volumes?.find(v => volumeName && v.name === volumeName);
  if (!volume) return [];
  return refs.filter(r => {
    if (r.kind === "PersistentVolumeClaim") return volume.persistentVolumeClaim?.claimName === r.name;
    if (r.kind === "ConfigMap") return volume.configMap?.name === r.name ||
      volume.projected?.sources?.some(s => s.configMap?.name === r.name);
    if (r.kind === "Secret") return volume.secret?.secretName === r.name || volume.csi?.nodePublishSecretRef?.name === r.name ||
      volume.projected?.sources?.some(s => s.secret?.name === r.name);
    return false;
  });
}
