import React from "react";
import { type IngressSortKey } from "../utils/resourceListSort";

/** 调试：localStorage `weblens_debug_pod_age=1` 时，每个 uid 在 Pods 表首次渲染打一次 */
export const loggedPodAgeRowByUid = new Set<string>();

export const POD_COLUMN_KEYS = [
  "name",
  "namespace",
  "node",
  "age",
  "health",
  "status",
  "restarts",
  "containers",
  "actions",
] as const;
export const POD_COLUMN_DEFAULTS: Record<(typeof POD_COLUMN_KEYS)[number], number> = {
  name: 180,
  namespace: 120,
  node: 140,
  age: 90,
  health: 100,
  status: 80,
  restarts: 70,
  containers: 70,
  actions: 80,
};

export const MIN_COL_WIDTH = 40;

/** 列表多选主键：namespace/name（与 watch 更新无关，Pod 重建改名后原 key 自然失效） */
export function nsNameRowKey(namespace: string, name: string): string {
  return `${namespace}/${name}`;
}

export function parseNsNameRowKey(key: string): { namespace: string; name: string } {
  const i = key.indexOf("/");
  if (i < 0) return { namespace: "", name: key };
  return { namespace: key.slice(0, i), name: key.slice(i + 1) };
}

/** 行首勾选列宽度（不参与列宽拖拽） */
export const LIST_SELECT_COL_WIDTH = 40;

export const DEPLOY_COLUMN_KEYS = [
  "name",
  "namespace",
  "pods",
  "replicas",
  "age",
  "conditions",
  "actions",
] as const;
export const DEPLOY_COLUMN_DEFAULTS: Record<(typeof DEPLOY_COLUMN_KEYS)[number], number> = {
  name: 200,
  namespace: 120,
  pods: 72,
  replicas: 96,
  age: 88,
  conditions: 240,
  actions: 84,
};

export function deployColumnMinWidth(key: string): number {
  const m: Record<string, number> = {
    name: 100,
    namespace: 72,
    pods: 56,
    replicas: 72,
    age: 56,
    conditions: 120,
    actions: 52,
  };
  return m[key] ?? MIN_COL_WIDTH;
}

export const STS_COLUMN_KEYS = [
  "name",
  "namespace",
  "pods",
  "ready",
  "ordinals",
  "age",
  "health",
  "actions",
] as const;
export const STS_COLUMN_DEFAULTS: Record<(typeof STS_COLUMN_KEYS)[number], number> = {
  name: 200,
  namespace: 110,
  pods: 52,
  ready: 72,
  ordinals: 80,
  age: 80,
  health: 100,
  actions: 84,
};

export function stsColumnMinWidth(key: string): number {
  const m: Record<string, number> = {
    name: 100,
    namespace: 72,
    pods: 48,
    ready: 56,
    ordinals: 56,
    age: 56,
    health: 72,
    actions: 52,
  };
  return m[key] ?? MIN_COL_WIDTH;
}

export const INGRESS_COLUMN_KEYS = [
  "name",
  "namespace",
  "hosts",
  "paths",
  "backends",
  "health",
  "summary",
  "age",
  "actions",
] as const;

export const INGRESS_COLUMN_DEFAULTS: Record<(typeof INGRESS_COLUMN_KEYS)[number], number> = {
  name: 200,
  namespace: 100,
  hosts: 152,
  paths: 56,
  backends: 72,
  health: 88,
  summary: 200,
  age: 80,
  actions: 84,
};

export function ingressColumnMinWidth(key: string): number {
  const m: Record<string, number> = {
    name: 120,
    namespace: 72,
    hosts: 96,
    paths: 48,
    backends: 56,
    health: 72,
    summary: 120,
    age: 56,
    actions: 52,
  };
  return m[key] ?? MIN_COL_WIDTH;
}

export const INGRESS_COLUMN_LABELS: Record<(typeof INGRESS_COLUMN_KEYS)[number], string> = {
  name: "Name",
  namespace: "Namespace",
  hosts: "Hosts",
  paths: "Rules",
  backends: "Backends",
  health: "状态",
  summary: "异常摘要",
  age: "存活时间",
  actions: "操作",
};

export const INGRESS_COLUMN_SORT: Partial<Record<(typeof INGRESS_COLUMN_KEYS)[number], IngressSortKey>> = {
  name: "name",
  hosts: "hosts",
  paths: "paths",
  backends: "backends",
  health: "health",
  age: "age",
};

export function mergeDeploymentIntoList(items: K8sItem[], updated: unknown): K8sItem[] {
  const u = updated as K8sItem;
  if (!u?.metadata?.name) return items;
  const key = `${u.metadata.namespace ?? ""}/${u.metadata.name}`;
  return items.map((it) => {
    const k = `${it.metadata?.namespace ?? ""}/${it.metadata?.name}`;
    return k === key ? ({ ...it, ...u } as K8sItem) : it;
  });
}

export const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "8px 10px",
  borderBottom: "1px solid var(--wl-border-table-header)",
  fontSize: 12,
  color: "var(--wl-text-table-header)",
};


export const tdStyle: React.CSSProperties = {
  padding: "8px 10px",
  borderBottom: "1px solid var(--wl-border-table-row)",
  fontSize: 13,
};

export type K8sItem = { metadata: { name: string; namespace?: string; uid?: string }; [k: string]: unknown };

/** Deployment 列表行（来自 K8s List API 的 item） */
export type DeploymentRow = K8sItem & {
  metadata: K8sItem["metadata"] & { creationTimestamp?: string };
  spec?: { replicas?: number };
  status?: {
    replicas?: number;
    readyReplicas?: number;
    availableReplicas?: number;
    conditions?: Array<{ type: string; status: string; reason?: string; message?: string }>;
  };
};

/** StatefulSet 列表行 */
export type StatefulSetRow = K8sItem & {
  metadata: K8sItem["metadata"] & { creationTimestamp?: string };
  spec?: { replicas?: number; serviceName?: string };
  status?: {
    replicas?: number;
    readyReplicas?: number;
    currentReplicas?: number;
    updatedReplicas?: number;
  };
};

/** Ingress 列表行（spec 形状由 networking.k8s.io/v1 决定，此处保持宽松） */
export type IngressRow = K8sItem & {
  metadata: K8sItem["metadata"] & { creationTimestamp?: string };
  spec?: Record<string, unknown>;
};

/** 排序位移追踪 / 高亮用行 id（与表格行 key 策略一致） */
export function deploymentTableSortRowId(row: K8sItem): string {
  const m = row.metadata;
  return (m.uid as string) || `${m.namespace ?? ""}/${m.name}`;
}
