import type { Pod } from "../api";

export type ResourceTarget = { name: string; namespace: string; uid?: string };

export function locate<T extends { metadata: { name: string; namespace?: string; uid?: string } }>(
  rows: T[], target: ResourceTarget | null,
) {
  if (!target) return rows;
  return rows.filter(({ metadata }) => metadata.name === target.name &&
    metadata.namespace === target.namespace && (!target.uid || target.uid === metadata.uid));
}

export type WorkloadFilter = {
  workload: "Deployment" | "StatefulSet";
  namespace: string;
  name: string;
  ownerUids: string[];
};

export function ownedPods(pods: Pod[], filter: WorkloadFilter) {
  const ids = new Set(filter.ownerUids);
  const kind = filter.workload === "Deployment" ? "ReplicaSet" : "StatefulSet";
  return pods.filter(p => p.metadata.namespace === filter.namespace &&
    p.metadata.ownerReferences?.some(r => r.controller && r.kind === kind && r.uid && ids.has(r.uid)));
}
