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
