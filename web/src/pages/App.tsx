import { OperationProgress } from "../components/OperationProgress";
import { deploymentOperation, type Operation } from "../utils/operationProgress";
import { PodDiagnostics } from "../components/describe/PodDiagnostics";
import { podTimeline } from "../utils/podDiagnostics";
import { locate, ownedPods, type WorkloadFilter, type ResourceTarget } from "../utils/resourceNavigation";
import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ClusterSummary,
  fetchClusters,
  fetchPods,
  type ResourceWatchEvent,
  type PodWatchEvent,
  Pod,
  getPodContainerNames,
  reloadClustersFromBackend,
  fetchNamespaces,
  fetchResourceList,
  fetchConfig,
  saveConfig,
  fetchClusterCombos,
  addClusterCombo,
  updateClusterComboAlias,
  deleteClusterComboApi,
  testClusterCombo,
  type ClusterCombo,
  deletePod,
  forceDeletePod,
  type ResourceKind,
  watchPods,
  watchResourceList,
  fetchPodDescribe,
  fetchDeploymentDescribe,
  type PodDescribe,
  type DeploymentDescribe,
  scaleDeployment,
  restartDeployment,
  deleteDeployment,
  fetchStatefulSetDescribe,
  fetchIngressDescribe,
  fetchServiceDescribe,
  type StatefulSetDescribe,
  type IngressDescribe,
  type ServiceDescribe,
  scaleStatefulSet,
  restartStatefulSet,
  deleteStatefulSet,
  deleteIngress,
  deleteService,
  fetchPvcDescribe,
  deletePvc,
  type PvcDescribe,
  fetchNodeDescribe,
  type NodeDescribe,
  fetchConfigMapDescribe,
  fetchConfigMapYaml,
  deleteConfigMap,
  exportConfigMapsYaml,
  type ConfigMap,
  type ConfigMapDescribe,
  deleteSecret,
  fetchSecretDescribe,
  type SecretSummary,
} from "../api";
import { Sidebar } from "../components/Sidebar";
import { CloudScopeLogo } from "../components/CloudScopeLogo";
import { ThemeToggleButton } from "../components/ThemeToggleButton";
import { AdminAccessModal } from "../auth/AdminAccessModal";
import { UserMenu } from "../auth/UserMenu";
import { useAuth } from "../auth/AuthContext";
import { canInScope, scopeAccessRole, scopeRoleLabel } from "../auth/permissions";
import { ResourceTable, type Column } from "../components/ResourceTable";
import { BottomPanel, type PanelTab } from "../components/BottomPanel";
import { ResizableTh } from "../components/ResizableTh";
import { ResourceSortArrows } from "../components/ResourceSortArrows";
import { SelectionHeaderCell } from "../components/SelectionHeaderCell";
import {
  sortByState,
  comparePodsForSort,
  compareDeploymentsForSort,
  compareStatefulSetsForSort,
  compareIngressesForSort,
  compareServicesForSort,
  comparePvcsForSort,
  compareNodesForSort,
  compareEventsForSort,
  compareEventsDefaultTriage,
  buildEventSortStats,
  isPodSortableColumnKey,
  isDeploymentSortableColumnKey,
  isStatefulSetSortableColumnKey,
  isIngressSortableColumnKey,
  isServiceSortableColumnKey,
  buildStatefulSetSortStats,
  type ResourceListSortState,
  type PodSortKey,
  type DeploymentSortKey,
  type StatefulSetSortKey,
  type StatefulSetSortRow,
  type IngressSortKey,
  type IngressSortStats,
  type ServiceSortKey,
  type ServiceSortRow,
  type ServiceSortStats,
  type PvcSortKey,
  type PvcSortRow,
  type PvcSortStats,
  type NodeSortKey,
  type NodeSortRow,
  type NodeSortStats,
  type EventSortKey,
  type EventSortRow,
} from "../utils/resourceListSort";
import {
  deriveIngressListSummary,
  ingressMatchesNameOrHostFilter,
} from "../utils/ingressTable";
import {
  type IngressPodFilter,
  podsMatchingSelector,
  buildIngressTroubleshoot,
  buildIngressTroubleshootFromDescribeView,
} from "../utils/ingressTroubleshoot";
import { buildServiceListDiagnostics, formatEndpointColumnSummary } from "../utils/serviceTroubleshoot";
import {
  deriveServiceEndpointExpandRows,
  deriveServicePortExpandRows,
  formatServiceClusterIP,
  formatServicePortsSummary,
  formatServiceSelectorSummary,
  serviceMatchesNameFilter,
  type ServiceListRow,
} from "../utils/serviceTable";
import {
  pvcMatchesNameFilter,
  derivePvcStatusSummary,
  podsUsingPvcClaim,
  formatPvcVolumeName,
  formatPvcCapacity,
  formatPvcStorageClass,
  type PvcListRow,
} from "../utils/pvcTable";
import {
  compareConfigMapsForSort,
  configMapKey,
  configMapMatchesFilter,
  configMapRiskRank,
  deriveConfigMapReferences,
  deriveConfigMapRisks,
  formatConfigMapReferenceSummary,
  summarizeConfigMapSize,
  type ConfigMapListRow,
  type ConfigMapReferenceSummary,
  type ConfigMapRisk,
  type ConfigMapSortKey,
  type ConfigMapSortStats,
} from "../utils/configMapTable";
import {
  countPodsOnNode,
  deriveNodeStatusSummary,
  formatNodeCpuMemoryCapacity,
  formatNodeInternalIP,
  formatNodeKubeletVersion,
  formatNodeRoles,
  nodeMatchesNameFilter,
  type NodeListRow,
} from "../utils/nodeTable";
import { eventMatchesFilter } from "../utils/eventTable";
import {
  podsOwnedByStatefulSet,
  ordinalFromStsPodName,
  formatOrdinalSummary,
  aggregatePodHealthLabel,
  podReadyColumn,
  sortStsPodsTroubleshootFirst,
  findSmallestOrdinalAbnormalPod,
  stsTroubleshootSummaryLine,
  podPersistentVolumeClaimNames,
  isPodHealthAbnormal,
  isHighRestartInStsGroup,
} from "../utils/statefulsetPods";
import { getPodStatusInfo } from "../utils/podTableStatus";
import { ClearableSearchInput } from "../components/ClearableSearchInput";
import { PodHealthPill, PodListStatusPill } from "../components/PodStatusPills";
import {
  WL_SEARCHABLE_DROPDOWN_INPUT_STYLE,
  WL_SEARCHABLE_DROPDOWN_SEARCH_MARGIN_STYLE,
  WL_SEARCHABLE_DROPDOWN_SCROLL_STYLE,
  WL_SEARCHABLE_DROPDOWN_SCROLL_PORTAL_STYLE,
  SearchableDropdownTwoColumnRow,
  clusterOptionColumns,
  kubeconfigDisplayFileName,
} from "../components/SearchableDropdownPrimitives";
import { DropdownMenuPortal } from "../components/DropdownMenuPortal";
import { SearchableDropdownPanelPortal } from "../components/SearchableDropdownPanelPortal";
import { DescribeEventsSection } from "../components/describe/DescribeEventsSection";
import { DeploymentDescribeContent } from "../components/describe/DeploymentDescribeContent";
import { StatefulSetDescribeContent } from "../components/describe/StatefulSetDescribeContent";
import { IngressDescribeContent } from "../components/describe/IngressDescribeContent";
import { ServiceDescribeContent } from "../components/describe/ServiceDescribeContent";
import { PvcDescribeContent } from "../components/describe/PvcDescribeContent";
import { ConfigMapDescribeContent } from "../components/describe/ConfigMapDescribeContent";
import { SecretDescribeContent } from "../components/describe/SecretDescribeContent";
import { NodeDescribeContent } from "../components/describe/NodeDescribeContent";
import { ServicesListTable } from "../components/ServicesListTable";
import { PVC_COLUMN_KEYS, PVC_COLUMN_DEFAULTS, PVCListTable } from "../components/PVCListTable";
import { CONFIGMAP_COLUMN_KEYS, CONFIGMAP_COLUMN_DEFAULTS, ConfigMapsListTable } from "../components/ConfigMapsListTable";
import { SecretsListTable, type SecretListSort } from "../components/SecretsListTable";
import { NODE_COLUMN_KEYS, NODE_COLUMN_DEFAULTS, NodesListTable } from "../components/NodesListTable";
import { EVENT_COLUMN_KEYS, EVENT_COLUMN_DEFAULTS, EventsListTable } from "../components/EventsListTable";
import { EventDescribeContent } from "../components/describe/EventDescribeContent";
import { panelTabId } from "../utils/panelTabId";
import { ResourceJumpChip } from "../components/ResourceJumpChip";
import { ResourceNameWithCopy } from "../components/ResourceNameWithCopy";
import { AuditReasonDialog, type AuditedActionConfirmRequest } from "../components/AuditReasonDialog";
import { InputDialog } from "../components/InputDialog";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useResourceListColumnResize } from "../resourceList/useResourceListColumnResize";
import {
  INGRESS_RULE_EXPAND_COLUMNS,
  INGRESS_RULE_EXPAND_DEFAULTS,
  INGRESS_RULE_EXPAND_KEYS,
  STS_POD_EXPAND_COLUMNS,
  STS_POD_EXPAND_DEFAULTS,
  STS_POD_EXPAND_KEYS,
  SECONDARY_EXPAND_MIN_COL_WIDTH,
} from "../resourceList/secondaryExpandTableConfig";
import {
  SecondaryExpandTable,
  secondaryExpandActionsCellStyle,
  secondaryExpandBreakAllCellStyle,
  secondaryExpandDataCellStyle,
  secondaryExpandTdBase,
} from "../components/SecondaryExpandTable";
import { useSortedRowPositionChangeHighlight } from "../hooks/useSortedRowPositionChangeHighlight";
import { useNowTick } from "../hooks/useNowTick";
import { useSecretsList } from "../hooks/useSecretsList";
import {
  applyK8sClusterScopedWatchEvent,
  applyK8sNamespacedWatchEvent,
  applyPodWatchEvent,
} from "../resourceList/watchEventReducer";
import {
  mergeClusterScopedItemsWithListSnapshot,
  mergeNamespacedItemsWithListSnapshot,
  mergePodsWithListSnapshot,
} from "../resourceList/mergeListSnapshot";
import { formatAgeFromMetadata, readCreationTimestampFromMetadata } from "../utils/k8sCreationTimestamp";
import { ResourceAccessDeniedState } from "../components/ResourceAccessDeniedState";
import { isK8sAccessDeniedError, k8sAccessDeniedSummary } from "../utils/k8sAccessErrors";
import {
  clearResourceAccessDecision,
  getResourceAccessDecision,
  setResourceAccessDecision,
} from "../utils/resourceAccessCache";
import {
  CLOCK_SKEW_WARN_THRESHOLD_MS,
  getClockSkewMs,
  getCurrentServerNow,
  newServerClockSnapshot,
  type ServerClockSnapshot,
} from "../utils/serverClock";
import {
  normalizeSessionViewForV1,
  resolveInvolvedKindToListView,
  V1_HIDDEN_VIEWS,
} from "../utils/v1HiddenViews";
import { trackUsage } from "../utils/usageAnalytics";
import { CopyIcon } from "../components/icons/CopyIcon";

type BatchAction = { keys: string[] } & (
  | { kind: "pods-delete" | "deployments-delete" | "deployments-restart" | "configmaps-delete" }
  | { kind: "pods-force-delete"; podUids: Record<string, string> }
  | { kind: "deployments-scale"; replicas: number }
);

const ALL_NAMESPACES = "";

/** 与 resourceAccessCache / API ResourceKind 对齐，用于 Nodes 权限缓存键 */
const NODES_RESOURCE_KEY = "nodes";

/** 调试：localStorage `weblens_debug_pod_age=1` 时，每个 uid 在 Pods 表首次渲染打一次 */
const loggedPodAgeRowByUid = new Set<string>();

const POD_COLUMN_KEYS = [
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
const POD_COLUMN_DEFAULTS: Record<(typeof POD_COLUMN_KEYS)[number], number> = {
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

const MIN_COL_WIDTH = 40;

/** 列表多选主键：namespace/name（与 watch 更新无关，Pod 重建改名后原 key 自然失效） */
function nsNameRowKey(namespace: string, name: string): string {
  return `${namespace}/${name}`;
}

function parseNsNameRowKey(key: string): { namespace: string; name: string } {
  const i = key.indexOf("/");
  if (i < 0) return { namespace: "", name: key };
  return { namespace: key.slice(0, i), name: key.slice(i + 1) };
}

/** 行首勾选列宽度（不参与列宽拖拽） */
const LIST_SELECT_COL_WIDTH = 40;

const DEPLOY_COLUMN_KEYS = [
  "name",
  "namespace",
  "pods",
  "replicas",
  "age",
  "conditions",
  "actions",
] as const;
const DEPLOY_COLUMN_DEFAULTS: Record<(typeof DEPLOY_COLUMN_KEYS)[number], number> = {
  name: 200,
  namespace: 120,
  pods: 72,
  replicas: 96,
  age: 88,
  conditions: 240,
  actions: 84,
};

function deployColumnMinWidth(key: string): number {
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

const STS_COLUMN_KEYS = [
  "name",
  "namespace",
  "pods",
  "ready",
  "ordinals",
  "age",
  "health",
  "actions",
] as const;
const STS_COLUMN_DEFAULTS: Record<(typeof STS_COLUMN_KEYS)[number], number> = {
  name: 200,
  namespace: 110,
  pods: 52,
  ready: 72,
  ordinals: 80,
  age: 80,
  health: 100,
  actions: 84,
};

function stsColumnMinWidth(key: string): number {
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

const INGRESS_COLUMN_KEYS = [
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

const INGRESS_COLUMN_DEFAULTS: Record<(typeof INGRESS_COLUMN_KEYS)[number], number> = {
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

function ingressColumnMinWidth(key: string): number {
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

const INGRESS_COLUMN_LABELS: Record<(typeof INGRESS_COLUMN_KEYS)[number], string> = {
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

const INGRESS_COLUMN_SORT: Partial<Record<(typeof INGRESS_COLUMN_KEYS)[number], IngressSortKey>> = {
  name: "name",
  hosts: "hosts",
  paths: "paths",
  backends: "backends",
  health: "health",
  age: "age",
};

const SERVICE_COLUMN_KEYS = [
  "name",
  "namespace",
  "type",
  "clusterIP",
  "ports",
  "selector",
  "endpoints",
  "health",
  "age",
  "actions",
] as const;

const SERVICE_COLUMN_DEFAULTS: Record<(typeof SERVICE_COLUMN_KEYS)[number], number> = {
  name: 200,
  namespace: 100,
  type: 100,
  clusterIP: 120,
  ports: 100,
  selector: 160,
  endpoints: 120,
  health: 88,
  age: 80,
  actions: 84,
};

function serviceColumnMinWidth(key: string): number {
  const m: Record<string, number> = {
    name: 120,
    namespace: 72,
    type: 72,
    clusterIP: 88,
    ports: 72,
    selector: 100,
    endpoints: 88,
    health: 72,
    age: 56,
    actions: 52,
  };
  return m[key] ?? MIN_COL_WIDTH;
}

function configMapColumnMinWidth(key: string): number {
  const m: Record<string, number> = {
    select: 40,
    name: 140,
    namespace: 72,
    references: 110,
    size: 96,
    risk: 140,
    age: 56,
    actions: 72,
  };
  return m[key] ?? MIN_COL_WIDTH;
}

const SERVICE_COLUMN_LABELS: Record<(typeof SERVICE_COLUMN_KEYS)[number], string> = {
  name: "Name",
  namespace: "Namespace",
  type: "Type",
  clusterIP: "Cluster IP",
  ports: "Ports",
  selector: "Selector",
  endpoints: "Endpoints / 状态",
  health: "状态",
  age: "存活时间",
  actions: "操作",
};

const SERVICE_COLUMN_SORT: Partial<Record<(typeof SERVICE_COLUMN_KEYS)[number], ServiceSortKey>> = {
  name: "name",
  namespace: "namespace",
  type: "type",
  endpoints: "endpoints",
  health: "health",
  age: "age",
};

function pvcColumnMinWidth(key: string): number {
  const m: Record<string, number> = {
    name: 120,
    namespace: 72,
    status: 72,
    volume: 100,
    capacity: 64,
    accessModes: 72,
    storageClass: 88,
    usedBy: 88,
    opsHint: 72,
    age: 56,
    actions: 52,
  };
  return m[key] ?? MIN_COL_WIDTH;
}

function nodeColumnMinWidth(key: string): number {
  const m: Record<string, number> = {
    name: 120,
    status: 88,
    roles: 100,
    version: 72,
    internalIP: 100,
    pods: 48,
    cpuMemory: 96,
    age: 56,
    actions: 52,
  };
  return m[key] ?? MIN_COL_WIDTH;
}

function eventColumnMinWidth(key: string): number {
  const m: Record<string, number> = {
    type: 88,
    reason: 100,
    message: 160,
    involved: 140,
    namespace: 80,
    count: 52,
    lastSeen: 120,
    age: 64,
  };
  return m[key] ?? MIN_COL_WIDTH;
}

function mergeDeploymentIntoList(items: K8sItem[], updated: unknown): K8sItem[] {
  const u = updated as K8sItem;
  if (!u?.metadata?.name) return items;
  const key = `${u.metadata.namespace ?? ""}/${u.metadata.name}`;
  return items.map((it) => {
    const k = `${it.metadata?.namespace ?? ""}/${it.metadata?.name}`;
    return k === key ? ({ ...it, ...u } as K8sItem) : it;
  });
}

const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "8px 10px",
  borderBottom: "1px solid var(--wl-border-table-header)",
  fontSize: 12,
  color: "var(--wl-text-table-header)",
};


const tdStyle: React.CSSProperties = {
  padding: "8px 10px",
  borderBottom: "1px solid var(--wl-border-table-row)",
  fontSize: 13,
};

const clusterComboActionColWidth = 128;

const clusterComboActionThStyle: React.CSSProperties = {
  ...thStyle,
  width: clusterComboActionColWidth,
  minWidth: clusterComboActionColWidth,
  whiteSpace: "nowrap",
};

const clusterComboActionTdStyle: React.CSSProperties = {
  ...tdStyle,
  width: clusterComboActionColWidth,
  minWidth: clusterComboActionColWidth,
  whiteSpace: "nowrap",
};

const clusterComboActionButtonsStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  flexWrap: "nowrap",
};

const clusterComboActionButtonStyle: React.CSSProperties = {
  padding: "4px 8px",
  borderRadius: 4,
  border: "1px solid var(--wl-border-subtle)",
  backgroundColor: "var(--wl-bg-elevated)",
  color: "var(--wl-text-primary)",
  cursor: "pointer",
  fontSize: 12,
  minWidth: 44,
  whiteSpace: "nowrap",
  flexShrink: 0,
};

const clusterComboAliasCellStyle: React.CSSProperties = {
  ...tdStyle,
  minWidth: 0,
};

const clusterComboAliasControlsStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 4,
  minWidth: 0,
};

const clusterComboAliasInputStyle: React.CSSProperties = {
  flex: "1 1 auto",
  minWidth: 0,
  width: "100%",
  padding: "4px 6px",
  borderRadius: 4,
  border: "1px solid var(--wl-border-subtle)",
  backgroundColor: "var(--wl-bg-table)",
  color: "var(--wl-text-primary)",
};

const clusterComboAliasButtonStyle: React.CSSProperties = {
  padding: "2px 6px",
  borderRadius: 4,
  border: "1px solid var(--wl-border-subtle)",
  backgroundColor: "var(--wl-bg-elevated)",
  color: "var(--wl-text-primary)",
  cursor: "pointer",
  fontSize: 12,
  whiteSpace: "nowrap",
  flexShrink: 0,
};

const clusterComboTextEllipsisStyle: React.CSSProperties = {
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

function sortActions<T>(value: T | null, set: (value: T | null) => void) {
  return { active: !!value, reset: () => set(null), restore: () => set(value) };
}

type K8sItem = { metadata: { name: string; namespace?: string; uid?: string }; [k: string]: unknown };

/** Deployment 列表行（来自 K8s List API 的 item） */
type DeploymentRow = K8sItem & {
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
type StatefulSetRow = K8sItem & {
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
type IngressRow = K8sItem & {
  metadata: K8sItem["metadata"] & { creationTimestamp?: string };
  spec?: Record<string, unknown>;
};

/** 排序位移追踪 / 高亮用行 id（与表格行 key 策略一致） */
function podTableSortRowId(p: Pod): string {
  return p.metadata.uid;
}

function deploymentTableSortRowId(row: K8sItem): string {
  const m = row.metadata;
  return (m.uid as string) || `${m.namespace ?? ""}/${m.name}`;
}

function serviceTableSortRowId(row: K8sItem): string {
  const m = row.metadata;
  return (m.uid as string) || `${m.namespace ?? ""}/${m.name}`;
}

function deploymentPodsColumn(d: DeploymentRow): string {
  const desired = typeof d.spec?.replicas === "number" ? d.spec!.replicas! : 0;
  const ready = typeof d.status?.readyReplicas === "number" ? d.status!.readyReplicas! : 0;
  return `${ready}/${desired}`;
}

/** Replicas 列：当前副本数 / 期望副本数 */
function deploymentReplicasColumn(d: DeploymentRow): string {
  const desired = d.spec?.replicas;
  const current = d.status?.replicas;
  if (typeof desired === "number") {
    return `${typeof current === "number" ? current : 0} / ${desired}`;
  }
  return typeof current === "number" ? `${current}` : "-";
}

const DeploymentConditionsCell: React.FC<{ d: DeploymentRow }> = ({ d }) => {
  const conditions = d.status?.conditions ?? [];
  if (!conditions.length) {
    return <span style={{ color: "var(--wl-text-muted)" }}>-</span>;
  }
  const priority = (t: string) => {
    if (t === "Available") return 0;
    if (t === "Progressing") return 1;
    if (t === "ReplicaFailure") return 2;
    return 10;
  };
  const sorted = [...conditions].sort((a, b) => priority(a.type) - priority(b.type));
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
      {sorted.map((c) => {
        const ok = c.status === "True";
        const failType = c.type === "ReplicaFailure";
        let bg = "var(--wl-pill-success-bg)";
        let border = "var(--wl-pill-success-border)";
        let color = "var(--wl-pill-success-text)";
        if (failType || !ok) {
          bg = "var(--wl-pill-danger-bg)";
          border = "var(--wl-pill-danger-border)";
          color = "var(--wl-pill-danger-text)";
        } else if (c.type === "Progressing") {
          bg = "var(--wl-pill-info-bg)";
          border = "var(--wl-pill-info-border)";
          color = "var(--wl-pill-info-text)";
        }
        return (
          <span
            key={`${c.type}-${c.status}`}
            title={[c.reason, c.message].filter(Boolean).join(" — ") || undefined}
            style={{
              padding: "2px 6px",
              borderRadius: 4,
              fontSize: 10,
              fontWeight: 600,
              backgroundColor: bg,
              border: `1px solid ${border}`,
              color,
              maxWidth: 140,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {c.type}
            {!ok ? ` · ${c.status}` : ""}
          </span>
        );
      })}
    </div>
  );
};

export const App: React.FC = () => {
  const { auth } = useAuth();
  const isAdmin = auth?.user.role === "admin";
  const [clusters, setClusters] = useState<ClusterSummary[]>([]);
  /** 集群下拉当前选中的集群（待应用） */
  const [activeClusterId, setActiveClusterId] = useState<string | null>(null);
  /** 实际用于加载数据的集群（点击「应用」后才生效） */
  const [effectiveClusterId, setEffectiveClusterId] = useState<string | null>(null);
  const [namespaces, setNamespaces] = useState<string[]>([]);
  /** 命名空间下拉当前选中的命名空间（待应用） */
  const [activeNamespace, setActiveNamespace] = useState<string>(ALL_NAMESPACES);
  /** 实际用于加载数据的命名空间（点击「应用」后才生效） */
  const [effectiveNamespace, setEffectiveNamespace] = useState<string>(ALL_NAMESPACES);
  const [currentView, setCurrentView] = useState<ResourceKind>("events");
  const [pods, setPods] = useState<Pod[]>([]);
  const [resourceItems, setResourceItems] = useState<K8sItem[]>([]);
  /** Deployments 专用列表（与其它通用 resourceItems 隔离，便于 Pods ⇄ Deployments 切换时缓存） */
  const [deploymentItems, setDeploymentItems] = useState<K8sItem[]>([]);
  const [statefulsetItems, setStatefulsetItems] = useState<K8sItem[]>([]);
  const [ingressItems, setIngressItems] = useState<K8sItem[]>([]);
  const [serviceItems, setServiceItems] = useState<K8sItem[]>([]);
  const [pvcItems, setPvcItems] = useState<K8sItem[]>([]);
  const [configMapItems, setConfigMapItems] = useState<ConfigMap[]>([]);
  const [eventItems, setEventItems] = useState<K8sItem[]>([]);
  const [serviceEndpointItems, setServiceEndpointItems] = useState<K8sItem[]>([]);
  /** Ingress 排障：同作用域 Service 列表（仅 Ingress 视图拉取 + watch，与通用 resourceItems 隔离） */
  const [ingressAuxServices, setIngressAuxServices] = useState<K8sItem[]>([]);
  const [ingressServiceIssue, setIngressServiceIssue] = useState("加载中");
  const [podListIssue, setPodListIssue] = useState("加载中");
  const [operations, setOperations] = useState<Operation[]>([]);
  const [connection, setConnection] = useState("连接中");
  const [lastSync, setLastSync] = useState<number>();
  const [snapshotIssue, setSnapshotIssue] = useState("");
  const [podWatchIssue, setPodWatchIssue] = useState("");
  const [podFilter, setPodFilter] = useState<IngressPodFilter | WorkloadFilter | null>(null);
  const endpointsWatchCancelRef = useRef<(() => void) | null>(null);
  const [resourceLoading, setResourceLoading] = useState(false);
  const [deploymentLoading, setDeploymentLoading] = useState(false);
  const [statefulsetLoading, setStatefulsetLoading] = useState(false);
  const [ingressLoading, setIngressLoading] = useState(false);
  const [serviceLoading, setServiceLoading] = useState(false);
  const [pvcLoading, setPvcLoading] = useState(false);
  const [configMapLoading, setConfigMapLoading] = useState(false);
  const [eventLoading, setEventLoading] = useState(false);
  const [nodeLoading, setNodeLoading] = useState(false);
  const [nodeItems, setNodeItems] = useState<K8sItem[]>([]);
  /** Nodes：RBAC 拒绝时走受限态，不整页 setError */
  const [nodesAccessDenied, setNodesAccessDenied] = useState(false);
  const [nodesAccessTechnicalSummary, setNodesAccessTechnicalSummary] = useState<string | null>(null);
  const [serverClockSnapshot, setServerClockSnapshot] = useState<ServerClockSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  /** 正在应用新的集群/命名空间选择，用于全局 loading 提示 */
  const [applyingSelection, setApplyingSelection] = useState(false);
  /** 顶部全局提示（复制成功 / 测试结果 / 作用域操作等） */
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  /** 底部面板：Shell/Logs 多标签 */
  const [panelTabs, setPanelTabs] = useState<PanelTab[]>([]);
  const [activePanelTabId, setActivePanelTabId] = useState<string | null>(null);
  const [panelHeightRatio, setPanelHeightRatio] = useState(0.4);
  const [panelMinimized, setPanelMinimized] = useState(false);
  /** 三点菜单子菜单：当前展开的是 Shell 还是 Logs */
  const [podMenuSubmenu, setPodMenuSubmenu] = useState<"shell" | "logs" | null>(null);
  const [reloading, setReloading] = useState(false);
  const [namespacesLoading, setNamespacesLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 无命名空间列表且无默认命名空间时，用户可手动输入命名空间 */
  const [manualNamespaceInput, setManualNamespaceInput] = useState("");
  /** 平台配置弹窗 */
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [configActiveTab, setConfigActiveTab] = useState<"kubeconfig" | "combos">("kubeconfig");
  const [configKubeconfigDir, setConfigKubeconfigDir] = useState("");
  const [configError, setConfigError] = useState<string | null>(null);
  const [configSaving, setConfigSaving] = useState(false);
  const [platformMenuOpen, setPlatformMenuOpen] = useState(false);
  const [platformGearSpinning, setPlatformGearSpinning] = useState(false);
  const [accessMenuOpen, setAccessMenuOpen] = useState(false);
  const [accessGearSpinning, setAccessGearSpinning] = useState(false);
  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const [accessModalTab, setAccessModalTab] = useState<"users" | "grants" | "groups" | "audit">("users");
  /** 集群作用域预设（cluster + namespace） */
  const [clusterCombos, setClusterCombos] = useState<ClusterCombo[]>([]);
  const [clusterCombosLoading, setClusterCombosLoading] = useState(false);
  const [comboClusterId, setComboClusterId] = useState<string>("");
  const [comboNamespace, setComboNamespace] = useState("");
  const [comboSearchKeyword, setComboSearchKeyword] = useState("");
  const [comboAliasDrafts, setComboAliasDrafts] = useState<Record<string, string>>({});
  /** 集群下拉：展开状态与搜索关键字 */
  const [clusterDropdownOpen, setClusterDropdownOpen] = useState(false);
  const [clusterSearchKeyword, setClusterSearchKeyword] = useState("");
  /** 平台配置 · 集群选择：自定义下拉 + 搜索 */
  const [configClusterPickOpen, setConfigClusterPickOpen] = useState(false);
  const [configClusterSearchKeyword, setConfigClusterSearchKeyword] = useState("");
  const configClusterSearchRef = useRef<HTMLInputElement>(null);
  const clusterComboSearchRef = useRef<HTMLInputElement>(null);
  const platformMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const accessMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const clusterScopeTriggerRef = useRef<HTMLButtonElement>(null);
  const configClusterPickTriggerRef = useRef<HTMLButtonElement>(null);
  const podMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const deploymentMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const statefulsetMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const ingressMenuTriggerRef = useRef<HTMLButtonElement>(null);
  /** 作用域选择：当前选中（待应用）与已应用 */
  const [activeComboId, setActiveComboId] = useState<string | null>(null);
  const [effectiveComboId, setEffectiveComboId] = useState<string | null>(null);
  const effectiveScopeAccessRole = scopeAccessRole(auth, effectiveComboId);
  const canResourceWrite = canInScope(auth, effectiveComboId, "resource.write");
  const canPodExec = canInScope(auth, effectiveComboId, "pod.exec");
  const isEffectiveScopeReadOnly = effectiveScopeAccessRole === "viewer";

  /** 当前打开操作菜单的 Pod（namespace/name），null 表示未打开 */
  const [podMenuOpenKey, setPodMenuOpenKey] = useState<string | null>(null);
  /** Deployments 行三点菜单：namespace/name */
  const [deploymentMenuOpenKey, setDeploymentMenuOpenKey] = useState<string | null>(null);
  const [statefulsetMenuOpenKey, setStatefulsetMenuOpenKey] = useState<string | null>(null);
  /** 点击「刷新列表」递增，仅强制重拉当前视图数据，不改变集群/命名空间作用域 */
  const [podsListNonce, setPodsListNonce] = useState(0);
  const [deploymentsListNonce, setDeploymentsListNonce] = useState(0);
  const [statefulsetsListNonce, setStatefulsetsListNonce] = useState(0);
  const [ingressesListNonce, setIngressesListNonce] = useState(0);
  const [servicesListNonce, setServicesListNonce] = useState(0);
  const [pvcsListNonce, setPvcsListNonce] = useState(0);
  const [configMapsListNonce, setConfigMapsListNonce] = useState(0);
  const [secretsListNonce, setSecretsListNonce] = useState(0);
  const [secretsListSort, setSecretsListSort] = useState<SecretListSort>(null);
  const [eventsListNonce, setEventsListNonce] = useState(0);
  const [nodesListNonce, setNodesListNonce] = useState(0);
  /** Deployment / StatefulSet Scale 弹窗 */
  const [confirmZero, setConfirmZero] = useState(false);
  const [deployScaleModal, setDeployScaleModal] = useState<{
    clusterId: string;
    namespace: string;
    name: string;
    current: number;
    resource: "deployment" | "statefulset";
    auditReason: string;
  } | null>(null);
  const [deployScaleInput, setDeployScaleInput] = useState("");
  const [deployScaleSaving, setDeployScaleSaving] = useState(false);
  /** Pods / Deployments 多选（全局，跨搜索排序；与 listScopeKey、刷新列表联动清空） */
  const [selectedPodKeys, setSelectedPodKeys] = useState<Set<string>>(() => new Set());
  const [selectedDeploymentKeys, setSelectedDeploymentKeys] = useState<Set<string>>(() => new Set());
  const [selectedConfigMapKeys, setSelectedConfigMapKeys] = useState<Set<string>>(() => new Set());
  const podTableHeaderSelectRef = useRef<HTMLInputElement>(null);
  const deployTableHeaderSelectRef = useRef<HTMLInputElement>(null);
  const [batchScaleKeys, setBatchScaleKeys] = useState<string[]>([]);
  const [batchConfirm, setBatchConfirm] = useState<(BatchAction & {
    failure?: string;
    clusterId: string;
    auditReason: string;
  }) | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  /** 单行/单次危险操作统一确认（替代 window.confirm） */
  const [actionConfirm, setActionConfirm] = useState<{
    clusterId: string;
    title: string;
    description?: string;
    items: string[];
    variant: "danger" | "primary";
    onConfirm: (reason: string) => Promise<void>;
  } | null>(null);
  const [auditReasonRequest, setAuditReasonRequest] = useState<{
    actionLabel: string;
    items: string[];
    onConfirm: (auditReason: string) => void;
  } | null>(null);
  const actionConfirmRef = useRef(actionConfirm);
  actionConfirmRef.current = actionConfirm;

  const requestAuditReason = useCallback((
    actionLabel: string,
    items: string[],
    onConfirm: (auditReason: string) => void,
  ) => {
    setAuditReasonRequest({ actionLabel, items, onConfirm });
  }, []);

  const openAuditedActionConfirm = useCallback((request: AuditedActionConfirmRequest) => {
    if (!effectiveClusterId) return;
    setActionConfirm({ ...request, clusterId: effectiveClusterId });
  }, [effectiveClusterId]);

  const openAuditedBatchConfirm = useCallback((request: BatchAction) => {
    if (!effectiveClusterId || !canResourceWrite || request.keys.length === 0) return;
    const labels = {
      "pods-delete": "批量删除",
      "pods-force-delete": "强制删除",
      "deployments-delete": "批量删除",
      "deployments-restart": "批量重启",
      "deployments-scale": "批量副本缩放",
      "configmaps-delete": "批量删除",
    };
    requestAuditReason(
      labels[request.kind],
      request.keys,
      (auditReason) => setBatchConfirm({ ...request, clusterId: effectiveClusterId, auditReason }),
    );
  }, [canResourceWrite, effectiveClusterId, requestAuditReason]);

  const openForceDelete = (targets: Pod[]) => {
    setPodMenuOpenKey(null);
    setPodMenuSubmenu(null);
    const podUids = Object.fromEntries(targets.map(({ metadata }) => [
      nsNameRowKey(metadata.namespace, metadata.name),
      metadata.uid,
    ]));
    openAuditedBatchConfirm({ kind: "pods-force-delete", keys: Object.keys(podUids).sort(), podUids });
  };
  /** Deployment 行上异步操作（restart/delete） */
  const [deploymentRowBusyKey, setDeploymentRowBusyKey] = useState<string | null>(null);
  const [statefulsetRowBusyKey, setStatefulsetRowBusyKey] = useState<string | null>(null);
  const [ingressRowBusyKey, setIngressRowBusyKey] = useState<string | null>(null);
  const [ingressMenuOpenKey, setIngressMenuOpenKey] = useState<string | null>(null);
  const [expandedIngressKeys, setExpandedIngressKeys] = useState<Set<string>>(() => new Set());
  const [serviceRowBusyKey, setServiceRowBusyKey] = useState<string | null>(null);
  const [pvcRowBusyKey, setPvcRowBusyKey] = useState<string | null>(null);
  const [configMapRowBusyKey, setConfigMapRowBusyKey] = useState<string | null>(null);
  const [nodeMenuOpenKey, setNodeMenuOpenKey] = useState<string | null>(null);
  const [nodeRowBusyKey, setNodeRowBusyKey] = useState<string | null>(null);
  const [serviceMenuOpenKey, setServiceMenuOpenKey] = useState<string | null>(null);
  const [pvcMenuOpenKey, setPvcMenuOpenKey] = useState<string | null>(null);
  const [configMapMenuOpenKey, setConfigMapMenuOpenKey] = useState<string | null>(null);
  const [expandedServiceKeys, setExpandedServiceKeys] = useState<Set<string>>(() => new Set());
  const [expandedStatefulSetKeys, setExpandedStatefulSetKeys] = useState<Set<string>>(() => new Set());
  /** 列表区按 Name 关键字搜索（Pods / Deployments / Ingresses 等共用） */
  const [nameFilter, setNameFilter] = useState("");
  /** 列表单列排序：按视图分别记忆，仅「刷新列表」清空 */
  const [podsListSort, setPodsListSort] = useState<ResourceListSortState<PodSortKey>>(null);
  const [deploymentsListSort, setDeploymentsListSort] = useState<ResourceListSortState<DeploymentSortKey>>(null);
  const [statefulsetsListSort, setStatefulsetsListSort] = useState<ResourceListSortState<StatefulSetSortKey>>(null);
  const [ingressesListSort, setIngressesListSort] = useState<ResourceListSortState<IngressSortKey>>(null);
  const [servicesListSort, setServicesListSort] = useState<ResourceListSortState<ServiceSortKey>>(null);
  const [pvcsListSort, setPvcsListSort] = useState<ResourceListSortState<PvcSortKey>>(null);
  const [configMapsListSort, setConfigMapsListSort] = useState<ResourceListSortState<ConfigMapSortKey>>(null);
  const [eventsListSort, setEventsListSort] = useState<ResourceListSortState<EventSortKey>>(null);
  const [nodesListSort, setNodesListSort] = useState<ResourceListSortState<NodeSortKey>>(null);
  /** Pod / Deployments / StatefulSets / Ingresses 表列宽（统一由 useResourceListColumnResize 管理） */
  const {
    columnWidths: podColumnWidths,
    beginResize: beginResizePod,
    totalDataWidth: podDataColumnsWidth,
  } = useResourceListColumnResize({
    columnKeys: POD_COLUMN_KEYS,
    defaults: POD_COLUMN_DEFAULTS,
    minWidthForKey: () => MIN_COL_WIDTH,
  });
  const {
    columnWidths: deployColumnWidths,
    beginResize: beginResizeDeploy,
    totalDataWidth: deployDataColumnsWidth,
  } = useResourceListColumnResize({
    columnKeys: DEPLOY_COLUMN_KEYS,
    defaults: DEPLOY_COLUMN_DEFAULTS,
    minWidthForKey: deployColumnMinWidth,
  });
  const {
    columnWidths: stsColumnWidths,
    beginResize: beginResizeSts,
    totalDataWidth: stsDataColumnsWidth,
  } = useResourceListColumnResize({
    columnKeys: STS_COLUMN_KEYS,
    defaults: STS_COLUMN_DEFAULTS,
    minWidthForKey: stsColumnMinWidth,
  });
  const {
    columnWidths: ingressColumnWidths,
    beginResize: beginResizeIngress,
    totalDataWidth: ingressDataColumnsWidth,
  } = useResourceListColumnResize({
    columnKeys: INGRESS_COLUMN_KEYS,
    defaults: INGRESS_COLUMN_DEFAULTS,
    minWidthForKey: ingressColumnMinWidth,
  });
  const {
    columnWidths: serviceColumnWidths,
    beginResize: beginResizeService,
    totalDataWidth: serviceDataColumnsWidth,
  } = useResourceListColumnResize({
    columnKeys: SERVICE_COLUMN_KEYS,
    defaults: SERVICE_COLUMN_DEFAULTS,
    minWidthForKey: serviceColumnMinWidth,
  });
  const {
    columnWidths: pvcColumnWidths,
    beginResize: beginResizePvc,
    totalDataWidth: pvcDataColumnsWidth,
  } = useResourceListColumnResize({
    columnKeys: PVC_COLUMN_KEYS,
    defaults: PVC_COLUMN_DEFAULTS,
    minWidthForKey: pvcColumnMinWidth,
  });
  const {
    columnWidths: configMapColumnWidths,
    beginResize: beginResizeConfigMap,
    totalDataWidth: configMapDataColumnsWidth,
  } = useResourceListColumnResize({
    columnKeys: CONFIGMAP_COLUMN_KEYS,
    defaults: CONFIGMAP_COLUMN_DEFAULTS,
    minWidthForKey: configMapColumnMinWidth,
  });
  const {
    columnWidths: nodeColumnWidths,
    beginResize: beginResizeNode,
    totalDataWidth: nodeDataColumnsWidth,
  } = useResourceListColumnResize({
    columnKeys: NODE_COLUMN_KEYS,
    defaults: NODE_COLUMN_DEFAULTS,
    minWidthForKey: nodeColumnMinWidth,
  });
  const {
    columnWidths: eventColumnWidths,
    beginResize: beginResizeEvent,
    totalDataWidth: eventDataColumnsWidth,
  } = useResourceListColumnResize({
    columnKeys: EVENT_COLUMN_KEYS,
    defaults: EVENT_COLUMN_DEFAULTS,
    minWidthForKey: eventColumnMinWidth,
  });
  const {
    columnWidths: ingressRuleColumnWidths,
    beginResize: beginResizeIngressRule,
    totalDataWidth: ingressRuleExpandTotalWidth,
  } = useResourceListColumnResize({
    columnKeys: INGRESS_RULE_EXPAND_KEYS,
    defaults: INGRESS_RULE_EXPAND_DEFAULTS,
    minWidthForKey: () => SECONDARY_EXPAND_MIN_COL_WIDTH,
  });
  const {
    columnWidths: stsPodExpandColumnWidths,
    beginResize: beginResizeStsPodExpand,
    totalDataWidth: stsPodExpandTotalWidth,
  } = useResourceListColumnResize({
    columnKeys: STS_POD_EXPAND_KEYS,
    defaults: STS_POD_EXPAND_DEFAULTS,
    minWidthForKey: () => SECONDARY_EXPAND_MIN_COL_WIDTH,
  });
  /** 用户手动输入并点击「应用」的命名空间，避免 namespaces 接口返回后覆盖导致列表消失 */
  const manualNamespaceRef = useRef<{ clusterId: string; namespace: string } | null>(null);
  /** 当前选中的 cluster/namespace，用于异步请求返回时丢弃过期响应 */
  const activeClusterNsRef = useRef<{ clusterId: string | null; namespace: string }>({
    clusterId: null,
    namespace: ALL_NAMESPACES,
  });
  /** 页面是否可见，用于在标签页隐藏时暂停轮询，减少不必要请求 */
  const [pageVisible, setPageVisible] = useState(
    typeof document === "undefined" ? true : document.visibilityState === "visible",
  );
  /** Pods Watch 取消函数，切换集群/命名空间/视图或标签页隐藏时终止 Watch 流 */
  const podsWatchCancelRef = useRef<(() => void) | null>(null);
  /** 通用资源 Watch 取消函数（非 Pods） */
  const resourceWatchCancelRef = useRef<(() => void) | null>(null);
  /** 已应用作用域下最近一次成功 HTTP 列表拉取（用于 Pods / Deployments 切换时跳过重复请求） */
  const lastPodsListFetchRef = useRef<{ scope: string; nonce: number } | null>(null);
  const lastDeploymentsListFetchRef = useRef<{ scope: string; nonce: number } | null>(null);
  const lastStatefulsetsListFetchRef = useRef<{ scope: string; nonce: number } | null>(null);
  const lastIngressesListFetchRef = useRef<{ scope: string; nonce: number } | null>(null);
  const lastServicesListFetchRef = useRef<{ scope: string; nonce: number } | null>(null);
  const lastPvcsListFetchRef = useRef<{ scope: string; nonce: number } | null>(null);
  const lastConfigMapsListFetchRef = useRef<{ scope: string; nonce: number } | null>(null);
  const lastEventsListFetchRef = useRef<{ scope: string; nonce: number } | null>(null);
  const lastNodesListFetchRef = useRef<{ scope: string; nonce: number } | null>(null);
  /** 「刷新列表」点击后用于在 HTTP 完成时显示成功/失败 toast，避免与普通列表加载混淆 */
  const podsManualRefreshToastRef = useRef(false);
  const deploymentsManualRefreshToastRef = useRef(false);
  const statefulsetsManualRefreshToastRef = useRef(false);
  const ingressesManualRefreshToastRef = useRef(false);
  const servicesManualRefreshToastRef = useRef(false);
  const pvcsManualRefreshToastRef = useRef(false);
  const configMapsManualRefreshToastRef = useRef(false);
  const eventsManualRefreshToastRef = useRef(false);
  const nodesManualRefreshToastRef = useRef(false);
  /** watch 断线重连 / 可见性恢复时 list 合并补齐的节流（毫秒时间戳） */
  const lastPodsWatchGapFillAtRef = useRef(0);
  const lastDeploymentsWatchGapFillAtRef = useRef(0);
  const lastStsWatchGapFillAtRef = useRef(0);
  const lastIngressWatchGapFillAtRef = useRef(0);
  const lastPvcsWatchGapFillAtRef = useRef(0);
  const lastConfigMapsWatchGapFillAtRef = useRef(0);
  const lastEventsWatchGapFillAtRef = useRef(0);
  const lastNodesWatchGapFillAtRef = useRef(0);
  const lastServicesWatchGapFillAtRef = useRef(0);
  const prevPageVisibleForGapFillRef = useRef(
    typeof document === "undefined" ? true : document.visibilityState === "visible",
  );
  const currentViewRef = useRef<ResourceKind>("events");
  /** 左侧边栏是否收起 */
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  /** Describe 右侧弹层：Pod 或 Deployment */
  const [describeTarget, setDescribeTarget] = useState<
    | {
        kind: "pod" | "deployment" | "statefulset" | "ingress" | "service" | "pvc" | "configmap" | "secret" | "node";
        clusterId: string;
        namespace: string;
        name: string;
        uid?: string;
      }
    | { kind: "event"; clusterId: string; row: EventSortRow }
    | null
  >(null);
  const [exactTarget, setExactTarget] = useState<ResourceTarget | null>(null);
  const listPane = useRef<HTMLDivElement>(null);
  const restoreScroll = useRef<[number, number] | null>(null);
  const [trail, setTrail] = useState<Array<{
    view: ResourceKind;
    search: string;
    target: ResourceTarget | null;
    selector: IngressPodFilter | WorkloadFilter | null;
    drawer: typeof describeTarget;
    scroll: [number, number];
    restoreSort?: () => void;
    expanded?: Set<string>;
  }>>([]);
  const [describePodData, setDescribePodData] = useState<PodDescribe | null>(null);
  const [describeDeploymentData, setDescribeDeploymentData] = useState<DeploymentDescribe | null>(null);
  const [describeStatefulSetData, setDescribeStatefulSetData] = useState<StatefulSetDescribe | null>(null);
  const [describeIngressData, setDescribeIngressData] = useState<IngressDescribe | null>(null);
  const [describeServiceData, setDescribeServiceData] = useState<ServiceDescribe | null>(null);
  const [describePvcData, setDescribePvcData] = useState<PvcDescribe | null>(null);
  const [describeConfigMapData, setDescribeConfigMapData] = useState<ConfigMapDescribe | null>(null);
  const [describeSecretData, setDescribeSecretData] = useState<SecretSummary | null>(null);
  const [describeSecretPods, setDescribeSecretPods] = useState<Pod[] | null>();
  const secretDescribeRequest = useRef<AbortController | null>(null);
  const [describeNodeData, setDescribeNodeData] = useState<NodeDescribe | null>(null);
  const [describeLoading, setDescribeLoading] = useState(false);
  const [describeError, setDescribeError] = useState<string | null>(null);
  const [describeWidthRatio, setDescribeWidthRatio] = useState(0.5);
  const [describeDragging, setDescribeDragging] = useState(false);
  const describeDragStartX = useRef(0);
  const describeDragStartRatio = useRef(0);
  /** 是否正在从 sessionStorage 恢复页面状态（cluster/namespace/view/filter） */
  const [restoringSession, setRestoringSession] = useState(true);
  /** 每次点击“应用”都会自增，用于在 cluster/namespace 不变时也强制重新加载 Pods/资源 */
  const [applyRevision, setApplyRevision] = useState(0);
  const listScopeKey = useMemo(
    () => `${effectiveClusterId ?? ""}|${effectiveNamespace}|${applyRevision}`,
    [effectiveClusterId, effectiveNamespace, applyRevision],
  );

  const nodesListScopeKey = useMemo(
    () => `${effectiveClusterId ?? ""}|${applyRevision}`,
    [effectiveClusterId, applyRevision],
  );

  useEffect(() => {
    setNodesAccessDenied(false);
    setNodesAccessTechnicalSummary(null);
  }, [effectiveClusterId]);

  const listAgeTickActive =
    !!effectiveClusterId &&
    (currentView === "pods" ||
      currentView === "deployments" ||
      currentView === "statefulsets" ||
      currentView === "ingresses" ||
      currentView === "services" ||
      currentView === "persistentvolumeclaims" ||
      currentView === "configmaps" ||
      currentView === "secrets" ||
      currentView === "events" ||
      currentView === "nodes" ||
      describeTarget !== null);

  const clientNowTick = useNowTick(1000, listAgeTickActive);
  const listAgeNow = useMemo(
    () => getCurrentServerNow(serverClockSnapshot, clientNowTick),
    [serverClockSnapshot, clientNowTick],
  );
  const serverClockSkewMs = useMemo(() => Math.round(getClockSkewMs(listAgeNow)), [listAgeNow]);
  const showServerClockSkewHint = Math.abs(serverClockSkewMs) > CLOCK_SKEW_WARN_THRESHOLD_MS;

  useEffect(() => {
    restoreScroll.current = null;
    setOperations([]);
    setTrail([]);
    setExactTarget(null);
    setNameFilter("");
    loggedPodAgeRowByUid.clear();
    setSelectedPodKeys(new Set());
    setSelectedDeploymentKeys(new Set());
    setSelectedConfigMapKeys(new Set());
    setPodFilter(null);
    setBatchScaleKeys([]);
    setAuditReasonRequest(null);
    setBatchConfirm(null);
    setActionConfirm(null);
    setDeployScaleModal(null);
  }, [listScopeKey]);

  useEffect(() => {
    setSelectedPodKeys((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(pods.map((p) => nsNameRowKey(p.metadata.namespace, p.metadata.name)));
      const next = new Set<string>();
      for (const k of prev) {
        if (valid.has(k)) next.add(k);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [pods]);

  useEffect(() => {
    setSelectedDeploymentKeys((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(
        deploymentItems.map((it) => nsNameRowKey(it.metadata.namespace ?? "", it.metadata.name)),
      );
      const next = new Set<string>();
      for (const k of prev) {
        if (valid.has(k)) next.add(k);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [deploymentItems]);

  useEffect(() => {
    setSelectedConfigMapKeys((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(configMapItems.map((it) => configMapKey(it.metadata.namespace ?? "", it.metadata.name)));
      const next = new Set<string>();
      for (const k of prev) {
        if (valid.has(k)) next.add(k);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [configMapItems]);

  useEffect(() => {
    if (!configModalOpen) {
      setConfigClusterPickOpen(false);
      setConfigClusterSearchKeyword("");
    }
  }, [configModalOpen]);

  useEffect(() => {
    if (configActiveTab !== "combos") {
      setConfigClusterPickOpen(false);
    }
  }, [configActiveTab]);

  const configClusterPickFiltered = useMemo(() => {
    const k = configClusterSearchKeyword.trim().toLowerCase();
    return clusters.filter((c) => {
      if (!k) return true;
      const f = kubeconfigDisplayFileName(c.filePath).toLowerCase();
      return f.includes(k) || c.name.toLowerCase().includes(k) || c.id.toLowerCase().includes(k);
    });
  }, [clusters, configClusterSearchKeyword]);

  const clusterComboDropdownFiltered = useMemo(() => {
    const k = clusterSearchKeyword.trim().toLowerCase();
    return clusterCombos.filter((combo) => {
      if (!k) return true;
      const cluster = clusters.find((c) => c.id === combo.clusterId);
      const fileName = kubeconfigDisplayFileName(cluster?.filePath ?? "");
      const text = [cluster?.name, fileName, combo.namespace, combo.alias]
        .join(" ")
        .toLowerCase();
      return text.includes(k);
    });
  }, [clusterCombos, clusters, clusterSearchKeyword]);

  // 切换作用域时清除原列表，避免新请求完成前用旧行发起操作。底栏保留各自的目标。
  const clearScopeData = useCallback(() => {
    setPods([]);
    setResourceItems([]);
    setDeploymentItems([]);
    setStatefulsetItems([]);
    setIngressItems([]);
    setServiceItems([]);
    setPvcItems([]);
    setConfigMapItems([]);
    setEventItems([]);
    setDescribeTarget(null);
    setServiceEndpointItems([]);
    setExpandedIngressKeys(new Set());
    setExpandedServiceKeys(new Set());
    setExpandedStatefulSetKeys(new Set());
    setNodeItems([]);
    setIngressAuxServices([]);
    setPodListIssue("加载中");
  }, []);

  const noAuthorizedScopes = auth?.user.role === "user" && (auth.scopes || []).length === 0;

  useEffect(() => {
    if (auth?.user.role !== "user") return;
    setClusterCombos(auth.scopes || []);
  }, [auth?.user.role, auth?.scopes]);

  useEffect(() => {
    if (auth?.user.role !== "user") return;
    const allowed = new Set((auth.scopes || []).map((scope) => scope.id));
    if (activeComboId && !allowed.has(activeComboId)) {
      setActiveComboId(null);
    }
    if (effectiveComboId && !allowed.has(effectiveComboId)) {
      setEffectiveComboId(null);
      setEffectiveClusterId(null);
      setEffectiveNamespace(ALL_NAMESPACES);
      setActiveClusterId(null);
      setActiveNamespace(ALL_NAMESPACES);
      clearScopeData();
      setToastMessage("当前作用域授权已变更，请重新选择");
    }
  }, [activeComboId, auth?.user.role, auth?.scopes, effectiveComboId, clearScopeData]);

  useEffect(() => {
    if (!auth || auth.user.role !== "user") return;
    const scopes = auth.scopes || [];
    setPanelTabs((current) => {
      let changed = false;
      const next = current.flatMap((tab) => {
        const scope = scopes.find(
          (item) => item.clusterId === tab.clusterId && item.namespace === tab.namespace,
        );
        if (!scope) {
          changed = true;
          return [];
        }
        if (tab.type === "shell" && !canInScope(auth, scope.id, "pod.exec")) {
          changed = true;
          return [];
        }
        if ((tab.type === "config-editor" || tab.type === "secret-editor") && !canInScope(auth, scope.id, "resource.write")) {
          changed = true;
          return [];
        }
        if (tab.type === "edit") {
          const readOnly = !canInScope(auth, scope.id, "resource.write");
          if (tab.readOnly !== readOnly) {
            changed = true;
            return [{ ...tab, readOnly }];
          }
        }
        return [tab];
      });
      return changed ? next : current;
    });
  }, [auth]);

  useEffect(() => {
    if (activePanelTabId && !panelTabs.some((tab) => tab.id === activePanelTabId)) {
      setActivePanelTabId(panelTabs[0]?.id ?? null);
    }
  }, [activePanelTabId, panelTabs]);

  useEffect(() => {
    currentViewRef.current = currentView;
  }, [currentView]);

  /** Services 页 Endpoints watch 用 */
  const serviceEndpointsNeededRef = useRef(false);
  useEffect(() => {
    serviceEndpointsNeededRef.current =
      currentView === "services" || describeTarget?.kind === "service";
  }, [currentView, describeTarget?.kind]);

  useEffect(() => {
    setPodMenuOpenKey(null);
    setPodMenuSubmenu(null);
    setDeploymentMenuOpenKey(null);
    setStatefulsetMenuOpenKey(null);
    setIngressMenuOpenKey(null);
    setServiceMenuOpenKey(null);
    setPvcMenuOpenKey(null);
    setConfigMapMenuOpenKey(null);
    setNodeMenuOpenKey(null);
  }, [currentView, listScopeKey]);

  useEffect(() => {
    if (
      !podMenuOpenKey &&
      !deploymentMenuOpenKey &&
      !statefulsetMenuOpenKey &&
      !ingressMenuOpenKey &&
      !serviceMenuOpenKey &&
      !pvcMenuOpenKey &&
      !configMapMenuOpenKey &&
      !nodeMenuOpenKey
    )
      return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPodMenuOpenKey(null);
        setPodMenuSubmenu(null);
        setDeploymentMenuOpenKey(null);
        setStatefulsetMenuOpenKey(null);
        setIngressMenuOpenKey(null);
        setServiceMenuOpenKey(null);
        setPvcMenuOpenKey(null);
        setConfigMapMenuOpenKey(null);
        setNodeMenuOpenKey(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    podMenuOpenKey,
    deploymentMenuOpenKey,
    statefulsetMenuOpenKey,
    ingressMenuOpenKey,
    serviceMenuOpenKey,
    pvcMenuOpenKey,
    configMapMenuOpenKey,
    nodeMenuOpenKey,
  ]);

  React.useLayoutEffect(() => {
    activeClusterNsRef.current = { clusterId: effectiveClusterId, namespace: effectiveNamespace };
  }, [effectiveClusterId, effectiveNamespace]);

  const isCurrentScope = useCallback(() => {
    const scope = activeClusterNsRef.current;
    return scope.clusterId === effectiveClusterId && scope.namespace === effectiveNamespace;
  }, [effectiveClusterId, effectiveNamespace]);

  // 监听浏览器标签页可见性变化：隐藏时暂停列表轮询，显示时再恢复
  useEffect(() => {
    if (typeof document === "undefined") return;
    const handler = () => {
      setPageVisible(document.visibilityState === "visible");
    };
    document.addEventListener("visibilitychange", handler);
    return () => {
      document.removeEventListener("visibilitychange", handler);
    };
  }, []);

  // 将当前页面会话状态写入 sessionStorage，便于用户切换页面/集群后回到原上下文
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (restoringSession) return;
    const payload = {
      ts: Date.now(),
      clusterId: effectiveClusterId,
      namespace: effectiveNamespace,
      view: currentView,
      nameFilter,
    };
    try {
      window.sessionStorage.setItem("weblens_session_v1", JSON.stringify(payload));
    } catch {
      // ignore quota / privacy errors
    }
  }, [effectiveClusterId, effectiveNamespace, currentView, nameFilter]);

  const usageScopeFields = useCallback((): {
    scope_alias: string;
    cluster_id: string;
    namespace: string;
  } => {
    const combo = effectiveComboId ? clusterCombos.find((c) => c.id === effectiveComboId) : null;
    return {
      cluster_id: effectiveClusterId ?? "",
      namespace: effectiveNamespace ?? "",
      scope_alias: combo?.alias ?? "",
    };
  }, [effectiveClusterId, effectiveNamespace, effectiveComboId, clusterCombos]);

  useEffect(() => {
    if (restoringSession || !effectiveClusterId) return;
    trackUsage({
      event: "open_resource_view",
      resource: currentView,
      ...usageScopeFields(),
    });
  }, [currentView, effectiveClusterId, restoringSession, usageScopeFields]);

  useEffect(() => {
    if (restoringSession || !describeTarget) return;
    const scope = usageScopeFields();
    if (describeTarget.kind === "event") {
      trackUsage({
        event: "open_describe",
        resource: "event",
        cluster_id: scope.cluster_id,
        namespace: describeTarget.row.metadata?.namespace ?? scope.namespace,
        scope_alias: scope.scope_alias,
        target: describeTarget.row.metadata?.name ?? describeTarget.row.involvedObject?.name,
      });
      return;
    }
    trackUsage({
      event: "open_describe",
      resource: describeTarget.kind,
      cluster_id: describeTarget.clusterId,
      namespace: describeTarget.namespace,
      scope_alias: scope.scope_alias,
      target: `${describeTarget.namespace}/${describeTarget.name}`,
    });
  }, [describeTarget, restoringSession, usageScopeFields]);

  const describeRevision = useRef(0);
  const refreshDescribe = useCallback(() => {
    const revision = ++describeRevision.current;
    if (!describeTarget) return;
    if (describeTarget.kind === "event") return;
    setDescribeLoading(true);
    setDescribeError(null);
    if (describeTarget.kind === "pod") {
      setDescribePodData(null);
      fetchPodDescribe(describeTarget.clusterId, describeTarget.namespace, describeTarget.name)
        .then((data) => {
          if (revision !== describeRevision.current) return;
          if (describeTarget.uid && data.pod.metadata.uid !== describeTarget.uid) {
            setDescribeError("Pod 实例已变化，请刷新列表重新选择");
            return;
          }
          setDescribePodData(data);
          setDescribeError(null);
        })
        .catch((e: any) => {
          if (revision !== describeRevision.current) return;
          const status = e?.response?.status;
          const backendMsg = e?.response?.data?.error;
          if (status === 404) {
            setDescribePodData(null);
            setDescribeError("Pod 已不存在或已被删除");
          } else {
            setDescribeError(backendMsg ?? e?.message ?? "加载 Describe 失败");
          }
        })
        .finally(() => { if (revision === describeRevision.current) setDescribeLoading(false); });
    } else if (describeTarget.kind === "deployment") {
      setDescribeDeploymentData(null);
      fetchDeploymentDescribe(describeTarget.clusterId, describeTarget.namespace, describeTarget.name)
        .then((data) => {
          if (revision !== describeRevision.current) return;
          if (describeTarget.uid && data.view.uid && describeTarget.uid !== data.view.uid) {
            setDescribeError("Deployment 已重建，请刷新列表重新选择");
            return;
          }
          setDescribeDeploymentData(data);
          setDescribeError(null);
        })
        .catch((e: any) => {
          if (revision !== describeRevision.current) return;
          const status = e?.response?.status;
          const backendMsg = e?.response?.data?.error;
          if (status === 404) {
            setDescribeDeploymentData(null);
            setDescribeError("Deployment 已不存在或已被删除");
          } else {
            setDescribeError(backendMsg ?? e?.message ?? "加载 Describe 失败");
          }
        })
        .finally(() => { if (revision === describeRevision.current) setDescribeLoading(false); });
    } else if (describeTarget.kind === "statefulset") {
      setDescribeStatefulSetData(null);
      fetchStatefulSetDescribe(describeTarget.clusterId, describeTarget.namespace, describeTarget.name)
        .then((data) => {
          if (revision !== describeRevision.current) return;
          setDescribeStatefulSetData(data);
          setDescribeError(null);
        })
        .catch((e: any) => {
          if (revision !== describeRevision.current) return;
          const status = e?.response?.status;
          const backendMsg = e?.response?.data?.error;
          if (status === 404) {
            setDescribeStatefulSetData(null);
            setDescribeError("StatefulSet 已不存在或已被删除");
          } else {
            setDescribeError(backendMsg ?? e?.message ?? "加载 Describe 失败");
          }
        })
        .finally(() => { if (revision === describeRevision.current) setDescribeLoading(false); });
    } else if (describeTarget.kind === "ingress") {
      setDescribeIngressData(null);
      fetchIngressDescribe(describeTarget.clusterId, describeTarget.namespace, describeTarget.name)
        .then((data) => {
          if (revision !== describeRevision.current) return;
          setDescribeIngressData(data);
          setDescribeError(null);
        })
        .catch((e: any) => {
          if (revision !== describeRevision.current) return;
          const status = e?.response?.status;
          const backendMsg = e?.response?.data?.error;
          if (status === 404) {
            setDescribeIngressData(null);
            setDescribeError("Ingress 已不存在或已被删除");
          } else {
            setDescribeError(backendMsg ?? e?.message ?? "加载 Describe 失败");
          }
        })
        .finally(() => { if (revision === describeRevision.current) setDescribeLoading(false); });
    } else if (describeTarget.kind === "service") {
      setDescribeServiceData(null);
      fetchServiceDescribe(describeTarget.clusterId, describeTarget.namespace, describeTarget.name)
        .then((data) => {
          if (revision !== describeRevision.current) return;
          setDescribeServiceData(data);
          setDescribeError(null);
        })
        .catch((e: any) => {
          if (revision !== describeRevision.current) return;
          const status = e?.response?.status;
          const backendMsg = e?.response?.data?.error;
          if (status === 404) {
            setDescribeServiceData(null);
            setDescribeError("Service 已不存在或已被删除");
          } else {
            setDescribeError(backendMsg ?? e?.message ?? "加载 Describe 失败");
          }
        })
        .finally(() => { if (revision === describeRevision.current) setDescribeLoading(false); });
    } else if (describeTarget.kind === "node") {
      setDescribeNodeData(null);
      fetchNodeDescribe(describeTarget.clusterId, describeTarget.name)
        .then((data) => {
          if (revision !== describeRevision.current) return;
          setDescribeNodeData(data);
          setDescribeError(null);
        })
        .catch((e: any) => {
          if (revision !== describeRevision.current) return;
          const status = e?.response?.status;
          const backendMsg = e?.response?.data?.error;
          if (status === 404) {
            setDescribeNodeData(null);
            setDescribeError("Node 已不存在或已被删除");
          } else {
            setDescribeError(backendMsg ?? e?.message ?? "加载 Describe 失败");
          }
        })
        .finally(() => { if (revision === describeRevision.current) setDescribeLoading(false); });
    } else if (describeTarget.kind === "secret") {
      secretDescribeRequest.current?.abort();
      const controller = new AbortController();
      secretDescribeRequest.current = controller;
      const { clusterId, namespace, name } = describeTarget;
      setDescribeSecretData(null);
      setDescribeSecretPods(undefined);
      fetchSecretDescribe(clusterId, namespace, name, controller.signal)
        .then((data) => {
          if (revision !== describeRevision.current) return;
          if (!controller.signal.aborted) setDescribeSecretData(data);
        })
        .catch((e: any) => {
          if (revision !== describeRevision.current) return;
          if (!controller.signal.aborted) {
            setDescribeError(e?.response?.data?.error ?? "加载 Secret Describe 失败");
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setDescribeLoading(false);
        });
      fetchResourceList<Pod>(clusterId, "pods", namespace, controller.signal)
        .then(({ items }) => {
          if (revision !== describeRevision.current) return;
          if (!controller.signal.aborted) setDescribeSecretPods(items);
        })
        .catch(() => {
          if (revision !== describeRevision.current) return;
          if (!controller.signal.aborted) setDescribeSecretPods(null);
        });
    } else if (describeTarget.kind === "configmap") {
      setDescribeConfigMapData(null);
      fetchConfigMapDescribe(describeTarget.clusterId, describeTarget.namespace, describeTarget.name)
        .then((data) => {
          if (revision !== describeRevision.current) return;
          setDescribeConfigMapData(data);
          setDescribeError(null);
        })
        .catch((e: any) => {
          if (revision !== describeRevision.current) return;
          const status = e?.response?.status;
          const backendMsg = e?.response?.data?.error;
          if (status === 404) {
            setDescribeConfigMapData(null);
            setDescribeError("ConfigMap 已不存在或已被删除");
          } else {
            setDescribeError(backendMsg ?? e?.message ?? "加载 Describe 失败");
          }
        })
        .finally(() => { if (revision === describeRevision.current) setDescribeLoading(false); });
    } else {
      setDescribePvcData(null);
      fetchPvcDescribe(describeTarget.clusterId, describeTarget.namespace, describeTarget.name)
        .then((data) => {
          if (revision !== describeRevision.current) return;
          setDescribePvcData(data);
          setDescribeError(null);
        })
        .catch((e: any) => {
          if (revision !== describeRevision.current) return;
          const status = e?.response?.status;
          const backendMsg = e?.response?.data?.error;
          if (status === 404) {
            setDescribePvcData(null);
            setDescribeError("PVC 已不存在或已被删除");
          } else {
            setDescribeError(backendMsg ?? e?.message ?? "加载 Describe 失败");
          }
        })
        .finally(() => { if (revision === describeRevision.current) setDescribeLoading(false); });
    }
  }, [describeTarget]);

  // Describe：打开或切换目标时拉取；不跟随 Watch，仅打开/刷新时请求
  useEffect(() => {
    if (!describeTarget) {
      setDescribePodData(null);
      setDescribeDeploymentData(null);
      setDescribeStatefulSetData(null);
      setDescribeIngressData(null);
      setDescribeServiceData(null);
      setDescribePvcData(null);
      setDescribeConfigMapData(null);
      setDescribeNodeData(null);
      setDescribeSecretData(null);
      setDescribeSecretPods(undefined);
      setDescribeError(null);
      setDescribeLoading(false);
      return;
    }
    if (describeTarget.kind === "event") {
      setDescribeLoading(false);
      setDescribeError(null);
      return;
    }
    refreshDescribe();
    return () => {
      ++describeRevision.current;
      secretDescribeRequest.current?.abort();
    };
  }, [describeTarget, refreshDescribe]);

  // Pod Describe：拖拽宽度
  useEffect(() => {
    if (!describeDragging) return;
    const onMove = (e: MouseEvent) => {
      const delta = describeDragStartX.current - e.clientX;
      const deltaRatio = delta / window.innerWidth;
      let next = describeDragStartRatio.current + deltaRatio;
      next = Math.max(0.25, Math.min(0.8, next));
      setDescribeWidthRatio(next);
    };
    const onUp = () => setDescribeDragging(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [describeDragging]);

  const activatePanelTab = (id: string) => {
    setActivePanelTabId(id);
    setPanelMinimized(false);
  };

  const openPanelTab = (type: "shell" | "logs", pod: Pod, container: string, previous = false) => {
    if (type === "shell" && !canPodExec) {
      setToastMessage("当前作用域角色不允许打开 Shell");
      return;
    }
    if (!effectiveClusterId) return;
    const ns = pod.metadata.namespace;
    const name = pod.metadata.name;
    const containers = [...new Set([...getPodContainerNames(pod), container])];
    const id = panelTabId(type, effectiveClusterId, pod.metadata, container);
    setPanelTabs((prev) => {
      const exists = prev.some((t) => t.id === id);
      if (exists) return type === "logs" ? prev.map(tab => tab.id === id
        ? { ...tab, logSource: { previous } } : tab) : prev;
      const tab: PanelTab = {
        id,
        type,
        clusterId: effectiveClusterId,
        namespace: ns,
        pod: name,
        container,
        logSource: { previous },
        title: `${name} / ${container}`,
        containers,
      };
      return [...prev, tab];
    });
    activatePanelTab(id);
    setPodMenuOpenKey(null);
    setPodMenuSubmenu(null);
    trackUsage({
      event: type === "shell" ? "open_shell" : "open_logs",
      resource: "pod",
      target: `${ns}/${name}/${container}`,
      ...usageScopeFields(),
    });
  };

  const openEditTab = (pod: Pod) => {
    if (!effectiveClusterId) return;
    const ns = pod.metadata.namespace;
    const name = pod.metadata.name;
    const id = panelTabId("edit/pod", effectiveClusterId, pod.metadata);
    setPanelTabs((prev) => {
      const exists = prev.some((t) => t.id === id);
      if (exists) return prev;
      const tab: PanelTab = {
        id,
        type: "edit",
        clusterId: effectiveClusterId,
        namespace: ns,
        pod: name,
        container: "",
        title: name,
        containers: getPodContainerNames(pod),
        readOnly: !canResourceWrite,
      };
      return [...prev, tab];
    });
    activatePanelTab(id);
    setPodMenuOpenKey(null);
    setPodMenuSubmenu(null);
    trackUsage({
      event: "open_yaml_edit",
      resource: "pod",
      target: `${ns}/${name}`,
      ...usageScopeFields(),
    });
  };

  const openEditDeploymentTab = (d: DeploymentRow) => {
    if (!effectiveClusterId) return;
    const ns = d.metadata.namespace ?? "";
    const name = d.metadata.name;
    const id = panelTabId("edit/deployment", effectiveClusterId, d.metadata);
    setPanelTabs((prev) => {
      const exists = prev.some((t) => t.id === id);
      if (exists) return prev;
      const tab: PanelTab = {
        id,
        type: "edit",
        clusterId: effectiveClusterId,
        namespace: ns,
        pod: name,
        container: "",
        title: `${name} (Deployment)`,
        containers: [],
        yamlKind: "deployment",
        readOnly: !canResourceWrite,
      };
      return [...prev, tab];
    });
    activatePanelTab(id);
    setDeploymentMenuOpenKey(null);
    trackUsage({
      event: "open_yaml_edit",
      resource: "deployment",
      target: `${ns}/${name}`,
      ...usageScopeFields(),
    });
  };

  const closePanelTab = (id: string) => {
    setPanelTabs((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (activePanelTabId === id) setActivePanelTabId(next[0]?.id ?? null);
      return next;
    });
  };

  const openDescribeForPod = (pod: Pod) => {
    if (!effectiveClusterId) return;
    setDescribeTarget({
      kind: "pod",
      uid: pod.metadata.uid,
      clusterId: effectiveClusterId,
      namespace: pod.metadata.namespace,
      name: pod.metadata.name,
    });
  };

  const openDescribeForDeployment = (d: DeploymentRow) => {
    if (!effectiveClusterId) return;
    setDescribeTarget({
      kind: "deployment",
      uid: d.metadata.uid,
      clusterId: effectiveClusterId,
      namespace: d.metadata.namespace ?? "",
      name: d.metadata.name,
    });
  };

  const openDescribeForStatefulSet = (s: StatefulSetRow) => {
    if (!effectiveClusterId) return;
    setDescribeTarget({
      kind: "statefulset",
      uid: s.metadata.uid,
      clusterId: effectiveClusterId,
      namespace: s.metadata.namespace ?? "",
      name: s.metadata.name,
    });
  };

  const openEditStatefulSetTab = (s: StatefulSetRow) => {
    if (!effectiveClusterId) return;
    const ns = s.metadata.namespace ?? "";
    const name = s.metadata.name;
    const id = panelTabId("edit/statefulset", effectiveClusterId, s.metadata);
    setPanelTabs((prev) => {
      const exists = prev.some((t) => t.id === id);
      if (exists) return prev;
      const tab: PanelTab = {
        id,
        type: "edit",
        clusterId: effectiveClusterId,
        namespace: ns,
        pod: name,
        container: "",
        title: `${name} (StatefulSet)`,
        containers: [],
        yamlKind: "statefulset",
        readOnly: !canResourceWrite,
      };
      return [...prev, tab];
    });
    activatePanelTab(id);
    setStatefulsetMenuOpenKey(null);
    trackUsage({
      event: "open_yaml_edit",
      resource: "statefulset",
      target: `${ns}/${name}`,
      ...usageScopeFields(),
    });
  };

  const openDescribeForIngress = (ing: IngressRow) => {
    if (!effectiveClusterId) return;
    setDescribeTarget({
      kind: "ingress",
      clusterId: effectiveClusterId,
      namespace: ing.metadata.namespace ?? "",
      name: ing.metadata.name,
    });
  };

  const openEditIngressTab = (ing: IngressRow) => {
    if (!effectiveClusterId) return;
    const ns = ing.metadata.namespace ?? "";
    const name = ing.metadata.name;
    const id = panelTabId("edit/ingress", effectiveClusterId, ing.metadata);
    setPanelTabs((prev) => {
      const exists = prev.some((t) => t.id === id);
      if (exists) return prev;
      const tab: PanelTab = {
        id,
        type: "edit",
        clusterId: effectiveClusterId,
        namespace: ns,
        pod: name,
        container: "",
        title: `${name} (Ingress)`,
        containers: [],
        yamlKind: "ingress",
        readOnly: !canResourceWrite,
      };
      return [...prev, tab];
    });
    activatePanelTab(id);
    setIngressMenuOpenKey(null);
    trackUsage({
      event: "open_yaml_edit",
      resource: "ingress",
      target: `${ns}/${name}`,
      ...usageScopeFields(),
    });
  };

  const openDescribeForService = (svc: ServiceListRow) => {
    if (!effectiveClusterId) return;
    setDescribeTarget({
      kind: "service",
      clusterId: effectiveClusterId,
      namespace: svc.metadata?.namespace ?? "",
      name: svc.metadata?.name ?? "",
    });
  };

  const openEditServiceTab = (svc: ServiceListRow) => {
    if (!effectiveClusterId) return;
    const ns = svc.metadata?.namespace ?? "";
    const name = svc.metadata?.name ?? "";
    const id = panelTabId("edit/service", effectiveClusterId, svc.metadata);
    setPanelTabs((prev) => {
      const exists = prev.some((t) => t.id === id);
      if (exists) return prev;
      const tab: PanelTab = {
        id,
        type: "edit",
        clusterId: effectiveClusterId,
        namespace: ns,
        pod: name,
        container: "",
        title: `${name} (Service)`,
        containers: [],
        yamlKind: "service",
        readOnly: !canResourceWrite,
      };
      return [...prev, tab];
    });
    activatePanelTab(id);
    setServiceMenuOpenKey(null);
    trackUsage({
      event: "open_yaml_edit",
      resource: "service",
      target: `${ns}/${name}`,
      ...usageScopeFields(),
    });
  };

  const openDescribeForPvc = (pvc: PvcListRow) => {
    if (!effectiveClusterId) return;
    setDescribeTarget({
      kind: "pvc",
      clusterId: effectiveClusterId,
      namespace: pvc.metadata?.namespace ?? "",
      name: pvc.metadata?.name ?? "",
    });
  };

  const openEditPvcTab = (pvc: PvcListRow) => {
    if (!effectiveClusterId) return;
    const ns = pvc.metadata?.namespace ?? "";
    const name = pvc.metadata?.name ?? "";
    const id = panelTabId("edit/pvc", effectiveClusterId, pvc.metadata);
    setPanelTabs((prev) => {
      const exists = prev.some((t) => t.id === id);
      if (exists) return prev;
      const tab: PanelTab = {
        id,
        type: "edit",
        clusterId: effectiveClusterId,
        namespace: ns,
        pod: name,
        container: "",
        title: `${name} (PVC)`,
        containers: [],
        yamlKind: "pvc",
        readOnly: !canResourceWrite,
      };
      return [...prev, tab];
    });
    activatePanelTab(id);
    setPvcMenuOpenKey(null);
    trackUsage({
      event: "open_yaml_edit",
      resource: "pvc",
      target: `${ns}/${name}`,
      ...usageScopeFields(),
    });
  };

  const openDescribeForConfigMap = (cm: ConfigMapListRow) => {
    if (!effectiveClusterId) return;
    setDescribeTarget({
      kind: "configmap",
      clusterId: effectiveClusterId,
      namespace: cm.metadata.namespace ?? "",
      name: cm.metadata.name,
    });
  };

  const openDescribeForSecret = ({ metadata }: SecretSummary) => {
    if (!effectiveClusterId) return;
    setDescribeTarget({
      kind: "secret",
      clusterId: effectiveClusterId,
      namespace: metadata.namespace,
      name: metadata.name,
    });
  };

  const openSecretTab = ({ metadata }: SecretSummary, type: "secret-yaml" | "secret-editor") => {
    if (!effectiveClusterId || (type === "secret-editor" && !canResourceWrite)) return;
    const { namespace, name, uid } = metadata;
    const id = panelTabId(type, effectiveClusterId, metadata);
    setPanelTabs((prev) => {
      if (prev.some((tab) => tab.id === id)) return prev;
      return [...prev, {
        id,
        type,
        clusterId: effectiveClusterId,
        namespace,
        pod: name,
        container: "",
        containers: [],
        title: `${name} · ${type === "secret-yaml" ? "脱敏 YAML" : "更新键值"}`,
        secretUid: uid,
      }];
    });
    activatePanelTab(id);
  };

  const confirmDeleteSecret = (secret: SecretSummary) => {
    if (!effectiveClusterId || !canResourceWrite) return;
    const { namespace, name } = secret.metadata;
    openAuditedActionConfirm({
      title: "确认删除 Secret？",
      description: "删除后，引用该 Secret 的工作负载可能无法启动或重新加载。",
      items: [`${namespace}/${name}`],
      variant: "danger",
      onConfirm: async (auditReason) => {
        try {
          await deleteSecret(effectiveClusterId, secret, auditReason);
          setSecretsListNonce((n) => n + 1);
          setToastMessage(`已删除 Secret ${name}`);
        } catch (e: any) {
          const description = e?.response?.data?.error ?? "删除 Secret 失败";
          setActionConfirm((current) => current ? { ...current, description } : current);
          throw e;
        }
      },
    });
  };

  const openEditConfigMapYamlTab = (cm: ConfigMapListRow) => {
    if (!effectiveClusterId) return;
    const ns = cm.metadata.namespace ?? "";
    const name = cm.metadata.name;
    const id = panelTabId("edit/configmap", effectiveClusterId, cm.metadata);
    setPanelTabs((prev) => {
      const exists = prev.some((t) => t.id === id);
      if (exists) return prev;
      const tab: PanelTab = {
        id,
        type: "edit",
        clusterId: effectiveClusterId,
        namespace: ns,
        pod: name,
        container: "",
        title: `${name} (ConfigMap)`,
        containers: [],
        yamlKind: "configmap",
        readOnly: !canResourceWrite,
      };
      return [...prev, tab];
    });
    activatePanelTab(id);
    setConfigMapMenuOpenKey(null);
    trackUsage({
      event: "open_yaml_edit",
      resource: "configmap",
      target: `${ns}/${name}`,
      ...usageScopeFields(),
    });
  };

  const openConfigMapEditorTab = (cm: ConfigMapListRow) => {
    if (!effectiveClusterId) return;
    if (!canResourceWrite) {
      setToastMessage("当前作用域为只读角色，不能打开 Config Editor");
      return;
    }
    const ns = cm.metadata.namespace ?? "";
    const name = cm.metadata.name;
    const id = panelTabId("config-editor", effectiveClusterId, cm.metadata);
    const refs = configMapRefsByKey.get(configMapKey(ns, name)) ?? deriveConfigMapReferences(pods, ns, name);
    setPanelTabs((prev) => {
      const exists = prev.some((t) => t.id === id);
      if (exists) return prev;
      const tab: PanelTab = {
        id,
        type: "config-editor",
        clusterId: effectiveClusterId,
        namespace: ns,
        pod: name,
        container: "",
        title: `${name} (Config Editor)`,
        containers: [],
        configMap: cm,
        configMapReferences: refs,
      };
      return [...prev, tab];
    });
    activatePanelTab(id);
    setConfigMapMenuOpenKey(null);
    trackUsage({
      event: "open_config_editor",
      resource: "configmap",
      target: `${ns}/${name}`,
      ...usageScopeFields(),
    });
  };

  const downloadConfigMapYaml = async (cm: ConfigMapListRow) => {
    if (!effectiveClusterId) return;
    const ns = cm.metadata.namespace ?? "";
    const name = cm.metadata.name;
    try {
      const yaml = await fetchConfigMapYaml(effectiveClusterId, ns, name);
      const blob = new Blob([yaml], { type: "text/yaml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${ns}-${name}-configmap.yaml`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setToastMessage("已下载 ConfigMap YAML");
    } catch (err: any) {
      setToastMessage(err?.response?.data?.error ?? err?.message ?? "下载失败");
    }
  };

  const openDescribeForNode = (n: NodeListRow) => {
    if (!effectiveClusterId) return;
    setDescribeTarget({
      kind: "node",
      clusterId: effectiveClusterId,
      namespace: "",
      name: n.metadata?.name ?? "",
    });
  };

  const openEditNodeTab = (n: NodeListRow) => {
    if (!effectiveClusterId) return;
    const name = n.metadata?.name ?? "";
    const id = panelTabId("edit/node", effectiveClusterId, n.metadata);
    setPanelTabs((prev) => {
      const exists = prev.some((t) => t.id === id);
      if (exists) return prev;
      const tab: PanelTab = {
        id,
        type: "edit",
        clusterId: effectiveClusterId,
        namespace: "",
        pod: name,
        container: "",
        title: `${name} (Node)`,
        containers: [],
        yamlKind: "node",
        readOnly: !canResourceWrite,
      };
      return [...prev, tab];
    });
    activatePanelTab(id);
    setNodeMenuOpenKey(null);
    trackUsage({
      event: "open_yaml_edit",
      resource: "node",
      target: name,
      ...usageScopeFields(),
    });
  };

  // 只保存当前视图的排序和展开状态，返回时使用实时资源列表。
  const sortByView = {
    pods: sortActions(podsListSort, setPodsListSort),
    deployments: sortActions(deploymentsListSort, setDeploymentsListSort),
    statefulsets: sortActions(statefulsetsListSort, setStatefulsetsListSort),
    services: sortActions(servicesListSort, setServicesListSort),
    ingresses: sortActions(ingressesListSort, setIngressesListSort),
    persistentvolumeclaims: sortActions(pvcsListSort, setPvcsListSort),
    configmaps: sortActions(configMapsListSort, setConfigMapsListSort),
    secrets: sortActions(secretsListSort, setSecretsListSort),
    events: sortActions(eventsListSort, setEventsListSort),
    nodes: sortActions(nodesListSort, setNodesListSort),
  };
  const activeSort = (sortByView as Partial<Record<ResourceKind, ReturnType<typeof sortActions>>>)[currentView];

  function navigate(view: ResourceKind, target: ResourceTarget | null, selector: IngressPodFilter | WorkloadFilter | null = null) {
    if (target || selector) {
      trackUsage({ event: "jump_to_resource", resource: view, target: target?.name ?? (selector && "ownerUids" in selector ? selector.name : selector?.serviceName),
        extra: { from: currentView }, ...usageScopeFields() });
      setTrail([...trail.slice(-11), {
        view: currentView, search: nameFilter, drawer: describeTarget,
        target: exactTarget, selector: podFilter,
        scroll: [listPane.current?.scrollLeft ?? 0, listPane.current?.scrollTop ?? 0],
        restoreSort: activeSort?.restore,
        expanded: currentView === "ingresses" ? expandedIngressKeys : currentView === "services"
          ? expandedServiceKeys : currentView === "statefulsets" ? expandedStatefulSetKeys : undefined,
      }]);
    } else setTrail([]);
    setError(null);
    setServiceMenuOpenKey(null);
    setIngressMenuOpenKey(null);
    setDescribeTarget(null);
    setNameFilter("");
    setExactTarget(target);
    setPodFilter(selector);
    setCurrentView(view);
    restoreScroll.current = [0, 0];
  }

  function returnTo(index: number) {
    const entry = trail[index];
    setError(null);
    setTrail(trail.slice(0, index));
    setCurrentView(entry.view);
    setNameFilter(entry.search);
    setExactTarget(entry.target);
    setPodFilter(entry.selector);
    setDescribeTarget(entry.drawer);
    entry.restoreSort?.();
    if (entry.expanded) {
      if (entry.view === "ingresses") setExpandedIngressKeys(entry.expanded);
      if (entry.view === "services") setExpandedServiceKeys(entry.expanded);
      if (entry.view === "statefulsets") setExpandedStatefulSetKeys(entry.expanded);
    }
    restoreScroll.current = entry.scroll;
  }

  const sourceNamespace = describeTarget && describeTarget.kind !== "event"
    ? describeTarget.namespace : effectiveNamespace;
  const jumpIngressToServices = (name: string, namespace = sourceNamespace) => navigate("services", { name, namespace });
  const jumpIngressToPods = (filter: IngressPodFilter) => navigate("pods", null, filter);
  const jumpServiceToPods = (name: string, namespace = sourceNamespace, uid?: string) => navigate("pods", { name, namespace, uid });
  const jumpServiceToIngress = (name: string) => navigate("ingresses", { name, namespace: sourceNamespace });
  const jumpFromEventToResource = (kind: string | undefined, name: string, namespace?: string, uid?: string) => {
    const view = resolveInvolvedKindToListView(kind);
    if (view && name) navigate(view, { name, namespace: namespace || effectiveNamespace, uid });
  };

  const openDescribeForEvent = useCallback(
    (row: EventSortRow) => {
      if (!effectiveClusterId) return;
      setDescribeTarget({ kind: "event", clusterId: effectiveClusterId, row });
    },
    [effectiveClusterId],
  );

  const loadClusters = async () => {
    const items = await fetchClusters();
    setClusters(items);
    setError(null);
  };

  const reloadClusters = async () => {
    setReloading(true);
    try {
      const items = isAdmin ? await reloadClustersFromBackend() : await fetchClusters();
      setClusters(items);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "Failed to reload clusters");
    } finally {
      setReloading(false);
    }
  };

  const copyName = (value: string) => {
    const v = value?.trim();
    if (!v) return;

    const fallbackExecCommand = () => {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = v;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        const ok = document.execCommand && document.execCommand("copy");
        document.body.removeChild(textarea);
        setToastMessage(ok ? `已复制 ${v}` : "复制失败");
      } catch {
        setToastMessage("复制失败");
      }
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(v)
        .then(() => setToastMessage(`已复制 ${v}`))
        .catch(() => fallbackExecCommand());
    } else {
      fallbackExecCommand();
    }
  };

  /** 应用当前选中的作用域预设，内部仍然映射为 effectiveClusterId / effectiveNamespace */
  const applyClusterAndNamespace = () => {
    if (!activeComboId) {
      setError("请先选择一个作用域后再点击「应用」");
      return;
    }
    const combo = clusterCombos.find((c) => c.id === activeComboId);
    if (!combo) {
      setError("当前选择的作用域已不存在，请重新选择");
      return;
    }
    const nsToApply = combo.namespace || ALL_NAMESPACES;
    if (combo.clusterId !== effectiveClusterId || nsToApply !== effectiveNamespace) clearScopeData();
    setApplyingSelection(true);
    setEffectiveClusterId(combo.clusterId);
    setEffectiveNamespace(nsToApply);
    setEffectiveComboId(combo.id);
    setActiveClusterId(combo.clusterId);
    setActiveNamespace(nsToApply);
    setError(null);
    // 记录一次新的“应用”动作，即便作用域未变化也会触发重新加载
    setDescribeTarget((target) => target?.kind === "secret" ? null : target);
    setApplyRevision((v) => v + 1);
  };

  // 必须稳定引用：否则 Pods 的 useEffect 在每次任意 state 重渲染时都会 cleanup+重连 watch，
  // 造成 ADDED/MODIFIED 丢失，新 Pod 只能等下一次 HTTP list 才出现且 Age 已偏大。
  const syncServerClock = useCallback((serverTimeMs?: number) => {
    if (typeof serverTimeMs !== "number" || !Number.isFinite(serverTimeMs) || serverTimeMs <= 0) return;
    setServerClockSnapshot(newServerClockSnapshot(serverTimeMs));
  }, []);

  const secretsList = useSecretsList(
    currentView === "secrets" ? effectiveClusterId : null,
    effectiveNamespace,
    listScopeKey,
    secretsListNonce,
    pageVisible,
    syncServerClock,
  );
  React.useLayoutEffect(() => {
    setLastSync(undefined);
    setConnection("连接中");
    setSnapshotIssue("");
  }, [listScopeKey, currentView, pageVisible]);
  const activeLoading = ({
    pods: podListIssue === "加载中", services: serviceLoading, deployments: deploymentLoading,
    statefulsets: statefulsetLoading, persistentvolumeclaims: pvcLoading, ingresses: ingressLoading,
    configmaps: configMapLoading, events: eventLoading, secrets: secretsList.loading, nodes: nodeLoading,
  } as Partial<Record<ResourceKind, boolean>>)[currentView];
  const syncState = activeLoading ? "加载中" : !pageVisible ? "已暂停"
    : currentView === "secrets" ? secretsList.error || secretsList.connection
    : currentView === "pods" ? podListIssue || connection : snapshotIssue || connection;
  useEffect(() => {
    if (syncState === "实时同步") setLastSync(Date.now());
  }, [syncState, listScopeKey, currentView]);
  React.useLayoutEffect(() => {
    if (!restoreScroll.current || !listPane.current || activeLoading || applyingSelection) return;
    listPane.current.scrollTo(...restoreScroll.current);
    restoreScroll.current = null;
  }, [currentView, activeLoading, applyingSelection, trail]);
  useEffect(() => {
    setSelectedPodKeys(new Set());
    setSelectedDeploymentKeys(new Set());
    setSelectedConfigMapKeys(new Set());
  }, [currentView, exactTarget, podFilter]);

  const filteredSecrets = useMemo(() => {
    const rows = locate(secretsList.items, exactTarget);
    const term = nameFilter.trim().toLowerCase();
    return term ? rows.filter((secret) => secret.metadata.name.toLowerCase().includes(term)) : rows;
  }, [exactTarget, secretsList.items, nameFilter]);

  useEffect(() => {
    if (currentView === "secrets" && effectiveClusterId && !secretsList.loading) {
      setApplyingSelection(false);
    }
  }, [currentView, effectiveClusterId, secretsList.loading]);

  const taskView = (task: Operation) => task.action === "重启" || task.action === "扩缩容" ? "deployments" : "pods";
  const visibleTasks = operations.filter(task => taskView(task) === currentView);
  const operationRows = useMemo(() => currentView === "pods" && visibleTasks.length
    ? pods.map(({ metadata }) => ({ metadata })) : deploymentItems,
  [currentView, pods, deploymentItems, visibleTasks.length]);
  function trackOperation(task: Operation | null) {
    if (!task || !isCurrentScope()) return;
    setOperations(prev => [task, ...prev.filter(item => item.uid !== task.uid)].slice(0, 50));
  }

  async function confirmBatchAction() {
    if (!batchConfirm || !canResourceWrite || batchConfirm.clusterId !== effectiveClusterId) return;
    const { keys, kind, auditReason } = batchConfirm;
    const failed: string[] = [];
    const succeeded = new Set<string>();
    let firstError = "";
    setBatchBusy(true);
    try {
      for (const key of keys) {
        if (!isCurrentScope()) return;
        const { namespace, name } = parseNsNameRowKey(key);
        try {
          if (kind === "pods-force-delete" || kind === "pods-delete") {
            const uid = kind === "pods-force-delete" ? batchConfirm.podUids[key]
              : pods.find(p => p.metadata.name === name && p.metadata.namespace === namespace)?.metadata.uid;
            if (!uid) throw new Error("原 Pod 已不存在，请刷新");
            if (kind === "pods-force-delete") await forceDeletePod(effectiveClusterId, namespace, name, uid, auditReason);
            else await deletePod(effectiveClusterId, namespace, name, auditReason);
            trackOperation({ uid, namespace, name, action: kind === "pods-force-delete" ? "强制删除" : "删除", started: Date.now() });
          } else if (kind === "deployments-delete") {
            await deleteDeployment(effectiveClusterId, namespace, name, auditReason);
          } else if (kind === "configmaps-delete") {
            await deleteConfigMap(effectiveClusterId, namespace, name, auditReason);
          } else {
            const data = kind === "deployments-scale"
              ? await scaleDeployment(effectiveClusterId, namespace, name, batchConfirm.replicas, auditReason)
              : await restartDeployment(effectiveClusterId, namespace, name, auditReason);
            trackOperation(deploymentOperation(kind === "deployments-scale" ? "扩缩容" : "重启", data));
          }
          succeeded.add(key);
        } catch (err: any) {
          failed.push(key);
          if (!firstError) firstError = key + "：" + (err?.response?.data?.error ?? err?.message ?? "操作失败");
        }
      }
      if (!isCurrentScope()) return;
      const select = kind.startsWith("pods-") ? setSelectedPodKeys
        : kind === "configmaps-delete" ? setSelectedConfigMapKeys : setSelectedDeploymentKeys;
      select(prev => new Set([...prev].filter(key => !succeeded.has(key))));
      if (kind === "configmaps-delete") setConfigMapsListNonce(n => n + 1);
      if (kind.startsWith("deployments-")) setDeploymentsListNonce(n => n + 1);
      const event = ({ "pods-delete": "delete_pod", "deployments-delete": "delete_deployment",
        "deployments-restart": "restart_deployment", "configmaps-delete": "delete_configmap",
        "pods-force-delete": null, "deployments-scale": null } as const)[kind];
      if (event && succeeded.size) trackUsage({ event, resource: kind.split("-")[0].slice(0, -1),
        target: "batch:" + succeeded.size, ...usageScopeFields() });
      if (failed.length) {
        const message = `成功 ${succeeded.size} 项，失败 ${failed.length} 项。仅重试以下失败项。 ${firstError}`;
        setBatchConfirm({ ...batchConfirm, keys: failed, failure: message });
        throw new Error(message);
      }
      setToastMessage(`已提交 ${keys.length} 项操作`);
    } finally {
      setBatchBusy(false);
    }
  }

  const loadResourceList = useCallback(async () => {
    if (!effectiveClusterId) return;
    setResourceLoading(true);
    const ns = currentView === "nodes" ? undefined : (effectiveNamespace || undefined);
    fetchResourceList(effectiveClusterId, currentView, ns)
      .then(({ items, serverTimeMs }) => {
        syncServerClock(serverTimeMs);
        setResourceItems(items as K8sItem[]);
        setError(null);
      })
      .catch((err: any) => {
        const status = err?.response?.status;
        const backendMsg = err?.response?.data?.error;
        if (status === 404) setError("当前集群不存在，请点击「刷新」重载 kubeconfig 目录");
        else if (status === 500 && backendMsg) setError(`集群 API 调用失败：${backendMsg}`);
        else if (status === 500) setError("当前集群不可用，请检查 kubeconfig 与集群连通性，或点击「刷新」重试");
        else setError(err?.message || "加载失败，请稍后重试");
      })
      .finally(() => {
        setResourceLoading(false);
        setApplyingSelection(false);
      });
  }, [effectiveClusterId, currentView, effectiveNamespace, syncServerClock]);

  const WATCH_GAP_FILL_MIN_MS = 2500;

  const podRequestRevision = useRef(0);
  const runPodsWatchGapFill = useCallback(async () => {
    const cid = effectiveClusterId;
    const ns = effectiveNamespace;
    if (!cid || !pageVisible) return;
    const viewOk =
      currentViewRef.current === "pods" ||
      currentViewRef.current === "statefulsets" ||
      currentViewRef.current === "deployments" ||
      currentViewRef.current === "ingresses" ||
      currentViewRef.current === "services" ||
      currentViewRef.current === "persistentvolumeclaims" ||
      currentViewRef.current === "nodes";
    if (!viewOk) return;
    const t = Date.now();
    if (t - lastPodsWatchGapFillAtRef.current < WATCH_GAP_FILL_MIN_MS) return;
    lastPodsWatchGapFillAtRef.current = t;
    const revision = ++podRequestRevision.current;
    try {
      const { items, serverTimeMs } = await fetchPods(cid, ns || undefined);
      if (revision !== podRequestRevision.current) return;
      syncServerClock(serverTimeMs);
      const cur = activeClusterNsRef.current;
      if (cur.clusterId !== cid || (cur.namespace || "") !== (ns || "")) return;
      setPodListIssue("");
      setPods((prev) => mergePodsWithListSnapshot(prev, items, ns));
    } catch (err) {
      if (revision === podRequestRevision.current) {
        setPodListIssue(isK8sAccessDeniedError(err) ? "暂无访问权限" : "同步失败，请刷新");
      }
    }
  }, [effectiveClusterId, effectiveNamespace, pageVisible, syncServerClock]);

  const runDeploymentsWatchGapFill = useCallback(async () => {
    const cid = effectiveClusterId;
    const ns = effectiveNamespace;
    if (!cid || !pageVisible || currentViewRef.current !== "deployments") return;
    const t = Date.now();
    if (t - lastDeploymentsWatchGapFillAtRef.current < WATCH_GAP_FILL_MIN_MS) return;
    lastDeploymentsWatchGapFillAtRef.current = t;
    try {
      const { items, serverTimeMs } = await fetchResourceList<K8sItem>(cid, "deployments", ns || undefined);
      syncServerClock(serverTimeMs);
      const cur = activeClusterNsRef.current;
      if (cur.clusterId !== cid || (cur.namespace || "") !== (ns || "")) return;
      if (currentViewRef.current !== "deployments") return;
      setSnapshotIssue("");
      setDeploymentItems((prev) => mergeNamespacedItemsWithListSnapshot(prev, items as K8sItem[], ns));
    } catch (err) {
      if (isCurrentScope() && currentViewRef.current === "deployments") {
        setSnapshotIssue(isK8sAccessDeniedError(err) ? "暂无访问权限" : "同步失败，请刷新");
      }
    }
  }, [effectiveClusterId, effectiveNamespace, pageVisible, syncServerClock]);

  const runStatefulsetsWatchGapFill = useCallback(async () => {
    const cid = effectiveClusterId;
    const ns = effectiveNamespace;
    if (!cid || !pageVisible || currentViewRef.current !== "statefulsets") return;
    const t = Date.now();
    if (t - lastStsWatchGapFillAtRef.current < WATCH_GAP_FILL_MIN_MS) return;
    lastStsWatchGapFillAtRef.current = t;
    try {
      const { items, serverTimeMs } = await fetchResourceList<K8sItem>(cid, "statefulsets", ns || undefined);
      syncServerClock(serverTimeMs);
      const cur = activeClusterNsRef.current;
      if (cur.clusterId !== cid || (cur.namespace || "") !== (ns || "")) return;
      if (currentViewRef.current !== "statefulsets") return;
      setSnapshotIssue("");
      setStatefulsetItems((prev) => mergeNamespacedItemsWithListSnapshot(prev, items as K8sItem[], ns));
    } catch (err) {
      if (isCurrentScope() && currentViewRef.current === "statefulsets") {
        setSnapshotIssue(isK8sAccessDeniedError(err) ? "暂无访问权限" : "同步失败，请刷新");
      }
    }
  }, [effectiveClusterId, effectiveNamespace, pageVisible, syncServerClock]);

  const runIngressesWatchGapFill = useCallback(async () => {
    const cid = effectiveClusterId;
    const ns = effectiveNamespace;
    if (!cid || !pageVisible || currentViewRef.current !== "ingresses") return;
    const t = Date.now();
    if (t - lastIngressWatchGapFillAtRef.current < WATCH_GAP_FILL_MIN_MS) return;
    lastIngressWatchGapFillAtRef.current = t;
    try {
      const { items, serverTimeMs } = await fetchResourceList<K8sItem>(cid, "ingresses", ns || undefined);
      syncServerClock(serverTimeMs);
      const cur = activeClusterNsRef.current;
      if (cur.clusterId !== cid || (cur.namespace || "") !== (ns || "")) return;
      if (currentViewRef.current !== "ingresses") return;
      setSnapshotIssue("");
      setIngressItems((prev) => mergeNamespacedItemsWithListSnapshot(prev, items as K8sItem[], ns));
    } catch (err) {
      if (isCurrentScope() && currentViewRef.current === "ingresses") {
        setSnapshotIssue(isK8sAccessDeniedError(err) ? "暂无访问权限" : "同步失败，请刷新");
      }
    }
  }, [effectiveClusterId, effectiveNamespace, pageVisible, syncServerClock]);

  const runServicesWatchGapFill = useCallback(async () => {
    const cid = effectiveClusterId;
    const ns = effectiveNamespace;
    if (!cid || !pageVisible || currentViewRef.current !== "services") return;
    const t = Date.now();
    if (t - lastServicesWatchGapFillAtRef.current < WATCH_GAP_FILL_MIN_MS) return;
    lastServicesWatchGapFillAtRef.current = t;
    try {
      const { items, serverTimeMs } = await fetchResourceList<K8sItem>(cid, "services", ns || undefined);
      syncServerClock(serverTimeMs);
      const cur = activeClusterNsRef.current;
      if (cur.clusterId !== cid || (cur.namespace || "") !== (ns || "")) return;
      if (currentViewRef.current !== "services") return;
      setSnapshotIssue("");
      setServiceItems((prev) => mergeNamespacedItemsWithListSnapshot(prev, items as K8sItem[], ns));
    } catch (err) {
      if (isCurrentScope() && currentViewRef.current === "services") {
        setSnapshotIssue(isK8sAccessDeniedError(err) ? "暂无访问权限" : "同步失败，请刷新");
      }
    }
  }, [effectiveClusterId, effectiveNamespace, pageVisible, syncServerClock]);

  const runPvcsWatchGapFill = useCallback(async () => {
    const cid = effectiveClusterId;
    const ns = effectiveNamespace;
    if (!cid || !pageVisible || currentViewRef.current !== "persistentvolumeclaims") return;
    const t = Date.now();
    if (t - lastPvcsWatchGapFillAtRef.current < WATCH_GAP_FILL_MIN_MS) return;
    lastPvcsWatchGapFillAtRef.current = t;
    try {
      const { items, serverTimeMs } = await fetchResourceList<K8sItem>(cid, "persistentvolumeclaims", ns || undefined);
      syncServerClock(serverTimeMs);
      const cur = activeClusterNsRef.current;
      if (cur.clusterId !== cid || (cur.namespace || "") !== (ns || "")) return;
      if (currentViewRef.current !== "persistentvolumeclaims") return;
      setSnapshotIssue("");
      setPvcItems((prev) => mergeNamespacedItemsWithListSnapshot(prev, items as K8sItem[], ns));
    } catch (err) {
      if (isCurrentScope() && currentViewRef.current === "persistentvolumeclaims") {
        setSnapshotIssue(isK8sAccessDeniedError(err) ? "暂无访问权限" : "同步失败，请刷新");
      }
    }
  }, [effectiveClusterId, effectiveNamespace, pageVisible, syncServerClock]);

  const runConfigMapsWatchGapFill = useCallback(async () => {
    const cid = effectiveClusterId;
    const ns = effectiveNamespace;
    if (!cid || !pageVisible || currentViewRef.current !== "configmaps") return;
    const t = Date.now();
    if (t - lastConfigMapsWatchGapFillAtRef.current < WATCH_GAP_FILL_MIN_MS) return;
    lastConfigMapsWatchGapFillAtRef.current = t;
    try {
      const { items, serverTimeMs } = await fetchResourceList<ConfigMap>(cid, "configmaps", ns || undefined);
      syncServerClock(serverTimeMs);
      const cur = activeClusterNsRef.current;
      if (cur.clusterId !== cid || (cur.namespace || "") !== (ns || "")) return;
      if (currentViewRef.current !== "configmaps") return;
      setSnapshotIssue("");
      setConfigMapItems((prev) => mergeNamespacedItemsWithListSnapshot(prev as unknown as K8sItem[], items as unknown as K8sItem[], ns) as unknown as ConfigMap[]);
    } catch (err) {
      if (isCurrentScope() && currentViewRef.current === "configmaps") {
        setSnapshotIssue(isK8sAccessDeniedError(err) ? "暂无访问权限" : "同步失败，请刷新");
      }
    }
  }, [effectiveClusterId, effectiveNamespace, pageVisible, syncServerClock]);

  const runEventsWatchGapFill = useCallback(async () => {
    const cid = effectiveClusterId;
    const ns = effectiveNamespace;
    if (!cid || !pageVisible || currentViewRef.current !== "events") return;
    const t = Date.now();
    if (t - lastEventsWatchGapFillAtRef.current < WATCH_GAP_FILL_MIN_MS) return;
    lastEventsWatchGapFillAtRef.current = t;
    try {
      const { items, serverTimeMs } = await fetchResourceList<K8sItem>(cid, "events", ns || undefined);
      syncServerClock(serverTimeMs);
      const cur = activeClusterNsRef.current;
      if (cur.clusterId !== cid || (cur.namespace || "") !== (ns || "")) return;
      if (currentViewRef.current !== "events") return;
      setSnapshotIssue("");
      setEventItems((prev) => mergeNamespacedItemsWithListSnapshot(prev, items as K8sItem[], ns));
    } catch (err) {
      if (isCurrentScope() && currentViewRef.current === "events") {
        setSnapshotIssue(isK8sAccessDeniedError(err) ? "暂无访问权限" : "同步失败，请刷新");
      }
    }
  }, [effectiveClusterId, effectiveNamespace, pageVisible, syncServerClock]);

  const runNodesWatchGapFill = useCallback(async () => {
    const cid = effectiveClusterId;
    if (!cid || !pageVisible || currentViewRef.current !== "nodes") return;
    if (getResourceAccessDecision(cid, NODES_RESOURCE_KEY) === "denied") return;
    const t = Date.now();
    if (t - lastNodesWatchGapFillAtRef.current < WATCH_GAP_FILL_MIN_MS) return;
    lastNodesWatchGapFillAtRef.current = t;
    try {
      const { items, serverTimeMs } = await fetchResourceList<K8sItem>(cid, "nodes", undefined);
      syncServerClock(serverTimeMs);
      const cur = activeClusterNsRef.current;
      if (cur.clusterId !== cid) return;
      if (currentViewRef.current !== "nodes") return;
      setNodeItems((prev) => mergeClusterScopedItemsWithListSnapshot(prev, items as K8sItem[]));
    } catch (e) {
      if (isK8sAccessDeniedError(e)) {
        setResourceAccessDecision(cid, NODES_RESOURCE_KEY, "denied");
        setNodesAccessDenied(true);
        setNodesAccessTechnicalSummary(k8sAccessDeniedSummary(e));
        setNodeItems([]);
      }
    }
  }, [effectiveClusterId, pageVisible, syncServerClock]);

  useEffect(() => {
    const wasVisible = prevPageVisibleForGapFillRef.current;
    prevPageVisibleForGapFillRef.current = pageVisible;
    if (!effectiveClusterId || !pageVisible || wasVisible) return;
    const needsPodsData =
      currentView === "pods" ||
      currentView === "statefulsets" ||
      currentView === "deployments" ||
      currentView === "ingresses" ||
      currentView === "services" ||
      currentView === "persistentvolumeclaims" ||
      currentView === "configmaps" ||
      currentView === "nodes";
    if (needsPodsData) void runPodsWatchGapFill();
    if (currentView === "deployments") void runDeploymentsWatchGapFill();
    if (currentView === "statefulsets") void runStatefulsetsWatchGapFill();
    if (currentView === "ingresses") void runIngressesWatchGapFill();
    if (currentView === "services") void runServicesWatchGapFill();
    if (currentView === "persistentvolumeclaims") void runPvcsWatchGapFill();
    if (currentView === "configmaps") void runConfigMapsWatchGapFill();
    if (currentView === "events") void runEventsWatchGapFill();
    if (currentView === "nodes") void runNodesWatchGapFill();
  }, [
    pageVisible,
    effectiveClusterId,
    currentView,
    runPodsWatchGapFill,
    runDeploymentsWatchGapFill,
    runStatefulsetsWatchGapFill,
    runIngressesWatchGapFill,
    runServicesWatchGapFill,
    runPvcsWatchGapFill,
    runConfigMapsWatchGapFill,
    runEventsWatchGapFill,
    runNodesWatchGapFill,
  ]);

  useEffect(() => {
    loadClusters().catch((e: any) => setError(e?.message || "Failed to load clusters")).finally(() => setLoading(false));
  }, []);

  // 初始化时加载已保存的作用域预设
  useEffect(() => {
    fetchClusterCombos()
      .then((items) => setClusterCombos(items))
      .catch(() => {
        // 作用域配置缺失不影响主流程，静默忽略
      });
  }, []);

  // 从 sessionStorage 恢复上次的页面会话状态（cluster / namespace / view / filter），提升回访体验
  useEffect(() => {
    if (typeof window === "undefined") {
      setRestoringSession(false);
      return;
    }
    try {
      const raw = window.sessionStorage.getItem("weblens_session_v1");
      if (!raw) {
        return;
      }
      const parsed = JSON.parse(raw) as {
        ts: number;
        clusterId?: string | null;
        namespace?: string;
        view?: ResourceKind;
        nameFilter?: string;
      };
      // 过期保护：超过 30 分钟视为无效
      if (!parsed || !parsed.ts || Date.now() - parsed.ts > 30 * 60 * 1000) {
        return;
      }
      if (parsed.view) {
        setCurrentView(normalizeSessionViewForV1(parsed.view as string));
      }
      if (parsed.nameFilter != null) {
        setNameFilter(parsed.nameFilter);
      }
    } catch {
      // ignore parse errors
    } finally {
      setRestoringSession(false);
    }
  }, []);

  useEffect(() => {
    if (!activeClusterId) {
      manualNamespaceRef.current = null;
      setNamespaces([]);
      setActiveNamespace(ALL_NAMESPACES);
      setPods([]);
      setResourceItems([]);
      setDeploymentItems([]);
      setIngressItems([]);
      setIngressAuxServices([]);
      return;
    }
    if (manualNamespaceRef.current && manualNamespaceRef.current.clusterId !== activeClusterId) {
      manualNamespaceRef.current = null;
    }
    setNamespacesLoading(true);
    const currentClusterId = activeClusterId;
    const currentCluster = clusters.find((c) => c.id === activeClusterId);
    fetchNamespaces(activeClusterId)
      .then((list) => {
        const manual = manualNamespaceRef.current;
        if (manual && manual.clusterId === currentClusterId) {
          setNamespaces((prev) =>
            prev.includes(manual.namespace) ? prev : [...prev, manual.namespace],
          );
          setActiveNamespace(manual.namespace);
          return;
        }
        if (list.length === 0 && currentCluster?.defaultNamespace) {
          list = [currentCluster.defaultNamespace];
          setNamespaces(list);
          setActiveNamespace(currentCluster.defaultNamespace);
        } else {
          setNamespaces(list);
          setActiveNamespace(ALL_NAMESPACES);
        }
      })
      .catch((e: any) => {
        const manual = manualNamespaceRef.current;
        if (manual && manual.clusterId === currentClusterId) {
          setNamespaces([manual.namespace]);
          setActiveNamespace(manual.namespace);
        } else {
          setNamespaces([]);
          setActiveNamespace(ALL_NAMESPACES);
        }
        setError(e?.message || "Failed to load namespaces");
      })
      .finally(() => setNamespacesLoading(false));
  }, [activeClusterId, clusters]);

  // Pods：Watch + 可选跳过重复 HTTP 列表（同一已应用 cluster+namespace 下 Pods ⇄ Deployments 切换时复用内存）
  useEffect(() => {
    if (!effectiveClusterId) return;
    if (!pageVisible) return;
    // Deployments / Ingresses / PVC 等页也保持 Pods watch：副本状态、Ingress 后端、PVC Used By 推导等同作用域依赖
    const needsPodsData =
      currentView === "pods" ||
      currentView === "statefulsets" ||
      currentView === "deployments" ||
      currentView === "ingresses" ||
      currentView === "persistentvolumeclaims" ||
      currentView === "configmaps" ||
      currentView === "nodes";

    if (!needsPodsData && podsWatchCancelRef.current) {
      podsWatchCancelRef.current();
      podsWatchCancelRef.current = null;
    }
    // 仅在纯 Pods 视图下清理 resourceWatch：避免切断 Deployments / StatefulSets 正在使用的同 ref watch
    if (needsPodsData && resourceWatchCancelRef.current && currentView === "pods") {
      resourceWatchCancelRef.current();
      resourceWatchCancelRef.current = null;
    }

    if (!needsPodsData) return;

    if (podsWatchCancelRef.current) {
      podsWatchCancelRef.current();
      podsWatchCancelRef.current = null;
    }

    const scopeKey = listScopeKey;
    const last = lastPodsListFetchRef.current;
    const needPodsHttp = !last || last.scope !== scopeKey || last.nonce !== podsListNonce;

    if (!needPodsHttp) {
      setApplyingSelection(false);
    }

    let disposed = false;
    let reconnecting = false;
    // 快照返回前到达的增量仍立即展示，并在快照上重放。
    let pending: PodWatchEvent[] | null = needPodsHttp ? [] : null;
    setPodWatchIssue("");
    if (needPodsHttp) {
      podRequestRevision.current += 1;
      setPodListIssue("加载中");
      fetchPods(effectiveClusterId, effectiveNamespace || undefined)
        .then(({ items, serverTimeMs }) => {
          if (disposed) return;
          syncServerClock(serverTimeMs);
          setPods((pending ?? []).reduce((list, ev) => applyPodWatchEvent(list, ev, effectiveNamespace), items));
          pending = null;
          setPodListIssue("");
          setApplyingSelection(false);
          setError(null);
          lastPodsListFetchRef.current = { scope: scopeKey, nonce: podsListNonce };
          if (podsManualRefreshToastRef.current) {
            podsManualRefreshToastRef.current = false;
            if (currentViewRef.current === "pods" || currentViewRef.current === "statefulsets") {
              setToastMessage("列表已刷新");
            }
          }
        })
        .catch((e: any) => {
          if (disposed) return;
          pending = null;
          setPodListIssue(isK8sAccessDeniedError(e) ? "暂无访问权限" : "加载失败，请刷新");
          if (podsManualRefreshToastRef.current) {
            podsManualRefreshToastRef.current = false;
            setToastMessage("刷新失败，请稍后重试");
          }
          const status = e?.response?.status;
          const backendMsg = e?.response?.data?.error as string | undefined;

          if (
            status === 500 &&
            backendMsg &&
            backendMsg.includes("namespaces") &&
            backendMsg.includes("not found")
          ) {
            setError("当前命名空间在该集群中不存在或不可访问，请检查并重新应用作用域。");
          } else if (status === 404) {
            setError("当前集群不存在，请点击「刷新」重载 kubeconfig 目录");
          } else if (status === 500 && backendMsg) {
            setError(`集群 API 调用失败：${backendMsg}`);
          } else if (status === 500) {
            setError("当前集群不可用，请检查 kubeconfig 与集群连通性，或点击「刷新」重试");
          } else {
            setError(e?.message || "加载 Pods 失败，请稍后重试");
          }

          setApplyingSelection(false);
        });
    }

    const cancel = watchPods(effectiveClusterId, effectiveNamespace || undefined, {
      onConnectionChange: currentView === "pods" ? setConnection : undefined,
      onEvent: (ev) => {
        if (disposed) return;
        pending?.push(ev);
        syncServerClock(ev.serverTimeMs);
        setPods((prev) => applyPodWatchEvent(prev, ev, effectiveNamespace));
      },
      onError: (err) => {
        reconnecting = true;
        setPodWatchIssue(isK8sAccessDeniedError(err) ? "暂无访问权限" : "连接中断，等待重连");
        // eslint-disable-next-line no-console
        console.error("pods watch error:", err);
      },
      onConnectionEstablished: () => {
        if (disposed) return;
        if (reconnecting && !pending) {
          lastPodsWatchGapFillAtRef.current = 0;
          setPodListIssue("重新同步中");
        }
        reconnecting = false;
        setPodWatchIssue("");
        if (!pending) void runPodsWatchGapFill();
      },
    });
    podsWatchCancelRef.current = cancel;

    return () => {
      disposed = true;
      podRequestRevision.current += 1;
      if (podsWatchCancelRef.current) {
        podsWatchCancelRef.current();
        podsWatchCancelRef.current = null;
      }
    };
  }, [
    effectiveClusterId,
    effectiveNamespace,
    currentView,
    pageVisible,
    listScopeKey,
    podsListNonce,
    runPodsWatchGapFill,
    syncServerClock,
  ]);

  // Deployments：独立列表状态 + 与 Pods 相同的「作用域内跳过重复 HTTP」策略
  useEffect(() => {
    if (!effectiveClusterId) return;
    if (!pageVisible) return;
    if (currentView !== "deployments") return;

    if (resourceWatchCancelRef.current) {
      resourceWatchCancelRef.current();
      resourceWatchCancelRef.current = null;
    }

    const scopeKey = listScopeKey;
    const controller = new AbortController();
    const last = lastDeploymentsListFetchRef.current;
    const needDeploymentsHttp = !last || last.scope !== scopeKey || last.nonce !== deploymentsListNonce;

    const ns = effectiveNamespace || undefined;

    if (!needDeploymentsHttp) {
      setDeploymentLoading(false);
      setApplyingSelection(false);
    }

    if (needDeploymentsHttp) {
      setDeploymentLoading(true);
      setError(null);
      fetchResourceList<K8sItem>(effectiveClusterId, "deployments", ns, controller.signal)
        .then(({ items, serverTimeMs }) => {
          if (controller.signal.aborted) return;
          syncServerClock(serverTimeMs);
          const cur = activeClusterNsRef.current;
          if (currentViewRef.current !== "deployments") {
            if (deploymentsManualRefreshToastRef.current) deploymentsManualRefreshToastRef.current = false;
            return;
          }
          if (cur.clusterId !== effectiveClusterId || (cur.namespace || "") !== (effectiveNamespace || "")) {
            if (deploymentsManualRefreshToastRef.current) deploymentsManualRefreshToastRef.current = false;
            return;
          }
          setDeploymentItems(items as K8sItem[]);
          setSnapshotIssue("");
          setError(null);
          lastDeploymentsListFetchRef.current = { scope: scopeKey, nonce: deploymentsListNonce };
          if (deploymentsManualRefreshToastRef.current) {
            deploymentsManualRefreshToastRef.current = false;
            setToastMessage("列表已刷新");
          }
        })
        .catch((err: any) => {
          if (controller.signal.aborted) return;
          if (deploymentsManualRefreshToastRef.current) {
            deploymentsManualRefreshToastRef.current = false;
            setToastMessage("刷新失败，请稍后重试");
          }
          const status = err?.response?.status;
          setSnapshotIssue(status === 403 ? "暂无访问权限" : "加载失败，请刷新");
          const backendMsg = err?.response?.data?.error;
          if (status === 404) setError("当前集群不存在，请点击「刷新」重载 kubeconfig 目录");
          else if (status === 500 && backendMsg) setError(`集群 API 调用失败：${backendMsg}`);
          else if (status === 500) setError("当前集群不可用，请检查 kubeconfig 与集群连通性，或点击「刷新」重试");
          else setError(err?.message || "加载失败，请稍后重试");
        })
        .finally(() => {
          if (controller.signal.aborted) return;
          setDeploymentLoading(false);
          setApplyingSelection(false);
        });
    }

    const cancel = watchResourceList<K8sItem>(effectiveClusterId, "deployments", ns, {
      onConnectionChange: setConnection,
      onEvent: (ev) => {
        if (controller.signal.aborted) return;
        syncServerClock(ev.serverTimeMs);
        setDeploymentItems((prev) => applyK8sNamespacedWatchEvent(prev, ev, effectiveNamespace));
      },
      onError: (err) => {
        // eslint-disable-next-line no-console
        console.error("deployments watch error:", err);
        fetchResourceList<K8sItem>(effectiveClusterId, "deployments", ns, controller.signal)
          .then(({ items, serverTimeMs }) => {
            if (controller.signal.aborted) return;
            syncServerClock(serverTimeMs);
            if (!isCurrentScope()) return;
            if (currentViewRef.current !== "deployments") return;
            setDeploymentItems(items as K8sItem[]);
          })
          .catch(() => {});
      },
      onConnectionEstablished: () => {
        void runDeploymentsWatchGapFill();
      },
    });
    resourceWatchCancelRef.current = cancel;

    return () => {
      controller.abort();
      if (resourceWatchCancelRef.current) {
        resourceWatchCancelRef.current();
        resourceWatchCancelRef.current = null;
      }
    };
  }, [
    effectiveClusterId,
    effectiveNamespace,
    currentView,
    pageVisible,
    listScopeKey,
    deploymentsListNonce,
    runDeploymentsWatchGapFill,
    syncServerClock,
  ]);

  // StatefulSets：独立列表 + Watch；不关闭 Pods Watch（实例数据复用 Pods 缓存）
  useEffect(() => {
    if (!effectiveClusterId) return;
    if (!pageVisible) return;
    if (currentView !== "statefulsets") return;

    if (resourceWatchCancelRef.current) {
      resourceWatchCancelRef.current();
      resourceWatchCancelRef.current = null;
    }

    const scopeKey = listScopeKey;
    const controller = new AbortController();
    const last = lastStatefulsetsListFetchRef.current;
    const needStsHttp = !last || last.scope !== scopeKey || last.nonce !== statefulsetsListNonce;
    const ns = effectiveNamespace || undefined;

    if (!needStsHttp) {
      setStatefulsetLoading(false);
      setApplyingSelection(false);
    }

    if (needStsHttp) {
      setStatefulsetLoading(true);
      setError(null);
      fetchResourceList<K8sItem>(effectiveClusterId, "statefulsets", ns, controller.signal)
        .then(({ items, serverTimeMs }) => {
          if (controller.signal.aborted) return;
          syncServerClock(serverTimeMs);
          const cur = activeClusterNsRef.current;
          if (currentViewRef.current !== "statefulsets") {
            if (statefulsetsManualRefreshToastRef.current) statefulsetsManualRefreshToastRef.current = false;
            return;
          }
          if (cur.clusterId !== effectiveClusterId || (cur.namespace || "") !== (effectiveNamespace || "")) {
            if (statefulsetsManualRefreshToastRef.current) statefulsetsManualRefreshToastRef.current = false;
            return;
          }
          setStatefulsetItems(items as K8sItem[]);
          setSnapshotIssue("");
          setError(null);
          lastStatefulsetsListFetchRef.current = { scope: scopeKey, nonce: statefulsetsListNonce };
          if (statefulsetsManualRefreshToastRef.current) {
            statefulsetsManualRefreshToastRef.current = false;
            setToastMessage("列表已刷新");
          }
        })
        .catch((err: any) => {
          if (controller.signal.aborted) return;
          if (statefulsetsManualRefreshToastRef.current) {
            statefulsetsManualRefreshToastRef.current = false;
            setToastMessage("刷新失败，请稍后重试");
          }
          const status = err?.response?.status;
          setSnapshotIssue(status === 403 ? "暂无访问权限" : "加载失败，请刷新");
          const backendMsg = err?.response?.data?.error;
          if (status === 404) setError("当前集群不存在，请点击「刷新」重载 kubeconfig 目录");
          else if (status === 500 && backendMsg) setError(`集群 API 调用失败：${backendMsg}`);
          else if (status === 500) setError("当前集群不可用，请检查 kubeconfig 与集群连通性，或点击「刷新」重试");
          else setError(err?.message || "加载失败，请稍后重试");
        })
        .finally(() => {
          if (controller.signal.aborted) return;
          setStatefulsetLoading(false);
          setApplyingSelection(false);
        });
    }

    const cancel = watchResourceList<K8sItem>(effectiveClusterId, "statefulsets", ns, {
      onConnectionChange: setConnection,
      onEvent: (ev) => {
        if (controller.signal.aborted) return;
        syncServerClock(ev.serverTimeMs);
        setStatefulsetItems((prev) => applyK8sNamespacedWatchEvent(prev, ev, effectiveNamespace));
      },
      onError: (err) => {
        // eslint-disable-next-line no-console
        console.error("statefulsets watch error:", err);
        fetchResourceList<K8sItem>(effectiveClusterId, "statefulsets", ns, controller.signal)
          .then(({ items, serverTimeMs }) => {
            if (controller.signal.aborted) return;
            syncServerClock(serverTimeMs);
            if (!isCurrentScope()) return;
            if (currentViewRef.current !== "statefulsets") return;
            setStatefulsetItems(items as K8sItem[]);
          })
          .catch(() => {});
      },
      onConnectionEstablished: () => {
        void runStatefulsetsWatchGapFill();
      },
    });
    resourceWatchCancelRef.current = cancel;

    return () => {
      controller.abort();
      if (resourceWatchCancelRef.current) {
        resourceWatchCancelRef.current();
        resourceWatchCancelRef.current = null;
      }
    };
  }, [
    effectiveClusterId,
    effectiveNamespace,
    currentView,
    pageVisible,
    listScopeKey,
    statefulsetsListNonce,
    runStatefulsetsWatchGapFill,
    syncServerClock,
  ]);

  // Ingresses：独立列表 + Watch（与 Deployments / StatefulSets 一致的作用域缓存策略）
  useEffect(() => {
    if (!effectiveClusterId) return;
    if (!pageVisible) return;
    if (currentView !== "ingresses") return;

    if (resourceWatchCancelRef.current) {
      resourceWatchCancelRef.current();
      resourceWatchCancelRef.current = null;
    }

    const scopeKey = listScopeKey;
    const last = lastIngressesListFetchRef.current;
    const controller = new AbortController();
    const needIngressHttp = !last || last.scope !== scopeKey || last.nonce !== ingressesListNonce;
    const ns = effectiveNamespace || undefined;

    if (!needIngressHttp) {
      setIngressLoading(false);
      setApplyingSelection(false);
    }

    if (needIngressHttp) {
      setIngressLoading(true);
      setError(null);
      fetchResourceList<K8sItem>(effectiveClusterId, "ingresses", ns, controller.signal)
        .then(({ items, serverTimeMs }) => {
          if (controller.signal.aborted) return;
          syncServerClock(serverTimeMs);
          const cur = activeClusterNsRef.current;
          if (currentViewRef.current !== "ingresses") {
            if (ingressesManualRefreshToastRef.current) ingressesManualRefreshToastRef.current = false;
            return;
          }
          if (cur.clusterId !== effectiveClusterId || (cur.namespace || "") !== (effectiveNamespace || "")) {
            if (ingressesManualRefreshToastRef.current) ingressesManualRefreshToastRef.current = false;
            return;
          }
          setIngressItems(items as K8sItem[]);
          setSnapshotIssue("");
          setError(null);
          lastIngressesListFetchRef.current = { scope: scopeKey, nonce: ingressesListNonce };
          if (ingressesManualRefreshToastRef.current) {
            ingressesManualRefreshToastRef.current = false;
            setToastMessage("列表已刷新");
          }
        })
        .catch((err: any) => {
          if (controller.signal.aborted) return;
          if (ingressesManualRefreshToastRef.current) {
            ingressesManualRefreshToastRef.current = false;
            setToastMessage("刷新失败，请稍后重试");
          }
          const status = err?.response?.status;
          setSnapshotIssue(status === 403 ? "暂无访问权限" : "加载失败，请刷新");
          const backendMsg = err?.response?.data?.error;
          if (status === 404) setError("当前集群不存在，请点击「刷新」重载 kubeconfig 目录");
          else if (status === 500 && backendMsg) setError(`集群 API 调用失败：${backendMsg}`);
          else if (status === 500) setError("当前集群不可用，请检查 kubeconfig 与集群连通性，或点击「刷新」重试");
          else setError(err?.message || "加载失败，请稍后重试");
        })
        .finally(() => {
          if (controller.signal.aborted) return;
          setIngressLoading(false);
          setApplyingSelection(false);
        });
    }

    const cancel = watchResourceList<K8sItem>(effectiveClusterId, "ingresses", ns, {
      onConnectionChange: setConnection,
      onEvent: (ev) => {
        if (controller.signal.aborted) return;
        syncServerClock(ev.serverTimeMs);
        setIngressItems((prev) => applyK8sNamespacedWatchEvent(prev, ev, effectiveNamespace));
      },
      onError: (err) => {
        // eslint-disable-next-line no-console
        console.error("ingresses watch error:", err);
        fetchResourceList<K8sItem>(effectiveClusterId, "ingresses", ns, controller.signal)
          .then(({ items, serverTimeMs }) => {
            if (controller.signal.aborted) return;
            syncServerClock(serverTimeMs);
            if (currentViewRef.current !== "ingresses") return;
            setIngressItems(items as K8sItem[]);
          })
          .catch(() => {});
      },
      onConnectionEstablished: () => {
        void runIngressesWatchGapFill();
      },
    });
    resourceWatchCancelRef.current = cancel;

    return () => {
      controller.abort();
      if (resourceWatchCancelRef.current) {
        resourceWatchCancelRef.current();
        resourceWatchCancelRef.current = null;
      }
    };
  }, [
    effectiveClusterId,
    effectiveNamespace,
    currentView,
    pageVisible,
    listScopeKey,
    ingressesListNonce,
    runIngressesWatchGapFill,
    syncServerClock,
  ]);

  // Services：独立列表 + Watch（与 Ingress 一致的作用域缓存）
  useEffect(() => {
    if (!effectiveClusterId) return;
    if (!pageVisible) return;
    if (currentView !== "services") return;

    if (resourceWatchCancelRef.current) {
      resourceWatchCancelRef.current();
      resourceWatchCancelRef.current = null;
    }

    const scopeKey = listScopeKey;
    const controller = new AbortController();
    const last = lastServicesListFetchRef.current;
    const needHttp = !last || last.scope !== scopeKey || last.nonce !== servicesListNonce;
    const ns = effectiveNamespace || undefined;

    if (!needHttp) {
      setServiceLoading(false);
      setApplyingSelection(false);
    }

    if (needHttp) {
      setServiceLoading(true);
      setError(null);
      fetchResourceList<K8sItem>(effectiveClusterId, "services", ns, controller.signal)
        .then(({ items, serverTimeMs }) => {
          if (controller.signal.aborted) return;
          syncServerClock(serverTimeMs);
          const cur = activeClusterNsRef.current;
          if (currentViewRef.current !== "services") {
            if (servicesManualRefreshToastRef.current) servicesManualRefreshToastRef.current = false;
            return;
          }
          if (cur.clusterId !== effectiveClusterId || (cur.namespace || "") !== (effectiveNamespace || "")) {
            if (servicesManualRefreshToastRef.current) servicesManualRefreshToastRef.current = false;
            return;
          }
          setServiceItems(items as K8sItem[]);
          setSnapshotIssue("");
          setError(null);
          lastServicesListFetchRef.current = { scope: scopeKey, nonce: servicesListNonce };
          if (servicesManualRefreshToastRef.current) {
            servicesManualRefreshToastRef.current = false;
            setToastMessage("列表已刷新");
          }
        })
        .catch((err: any) => {
          if (controller.signal.aborted) return;
          if (servicesManualRefreshToastRef.current) {
            servicesManualRefreshToastRef.current = false;
            setToastMessage("刷新失败，请稍后重试");
          }
          const status = err?.response?.status;
          setSnapshotIssue(status === 403 ? "暂无访问权限" : "加载失败，请刷新");
          const backendMsg = err?.response?.data?.error;
          if (status === 404) setError("当前集群不存在，请点击「刷新」重载 kubeconfig 目录");
          else if (status === 500 && backendMsg) setError(`集群 API 调用失败：${backendMsg}`);
          else if (status === 500) setError("当前集群不可用，请检查 kubeconfig 与集群连通性，或点击「刷新」重试");
          else setError(err?.message || "加载失败，请稍后重试");
        })
        .finally(() => {
          if (controller.signal.aborted) return;
          setServiceLoading(false);
          setApplyingSelection(false);
        });
    }

    const cancel = watchResourceList<K8sItem>(effectiveClusterId, "services", ns, {
      onConnectionChange: setConnection,
      onEvent: (ev) => {
        if (controller.signal.aborted) return;
        syncServerClock(ev.serverTimeMs);
        setServiceItems((prev) => applyK8sNamespacedWatchEvent(prev, ev, effectiveNamespace));
      },
      onError: (err) => {
        // eslint-disable-next-line no-console
        console.error("services watch error:", err);
        fetchResourceList<K8sItem>(effectiveClusterId, "services", ns, controller.signal)
          .then(({ items, serverTimeMs }) => {
            if (controller.signal.aborted) return;
            syncServerClock(serverTimeMs);
            if (!isCurrentScope()) return;
            if (currentViewRef.current !== "services") return;
            setServiceItems(items as K8sItem[]);
          })
          .catch(() => {});
      },
      onConnectionEstablished: () => {
        void runServicesWatchGapFill();
      },
    });
    resourceWatchCancelRef.current = cancel;

    return () => {
      controller.abort();
      if (resourceWatchCancelRef.current) {
        resourceWatchCancelRef.current();
        resourceWatchCancelRef.current = null;
      }
    };
  }, [
    effectiveClusterId,
    effectiveNamespace,
    currentView,
    pageVisible,
    listScopeKey,
    servicesListNonce,
    runServicesWatchGapFill,
    syncServerClock,
  ]);

  // PersistentVolumeClaims：独立列表 + Watch
  useEffect(() => {
    if (!effectiveClusterId) return;
    if (!pageVisible) return;
    if (currentView !== "persistentvolumeclaims") return;

    if (resourceWatchCancelRef.current) {
      resourceWatchCancelRef.current();
      resourceWatchCancelRef.current = null;
    }

    const scopeKey = listScopeKey;
    const controller = new AbortController();
    const last = lastPvcsListFetchRef.current;
    const needHttp = !last || last.scope !== scopeKey || last.nonce !== pvcsListNonce;
    const ns = effectiveNamespace || undefined;

    if (!needHttp) {
      setPvcLoading(false);
      setApplyingSelection(false);
    }

    if (needHttp) {
      setPvcLoading(true);
      setError(null);
      fetchResourceList<K8sItem>(effectiveClusterId, "persistentvolumeclaims", ns, controller.signal)
        .then(({ items, serverTimeMs }) => {
          if (controller.signal.aborted) return;
          syncServerClock(serverTimeMs);
          const cur = activeClusterNsRef.current;
          if (currentViewRef.current !== "persistentvolumeclaims") {
            if (pvcsManualRefreshToastRef.current) pvcsManualRefreshToastRef.current = false;
            return;
          }
          if (cur.clusterId !== effectiveClusterId || (cur.namespace || "") !== (effectiveNamespace || "")) {
            if (pvcsManualRefreshToastRef.current) pvcsManualRefreshToastRef.current = false;
            return;
          }
          setPvcItems(items as K8sItem[]);
          setSnapshotIssue("");
          setError(null);
          lastPvcsListFetchRef.current = { scope: scopeKey, nonce: pvcsListNonce };
          if (pvcsManualRefreshToastRef.current) {
            pvcsManualRefreshToastRef.current = false;
            setToastMessage("列表已刷新");
          }
        })
        .catch((err: any) => {
          if (controller.signal.aborted) return;
          if (pvcsManualRefreshToastRef.current) {
            pvcsManualRefreshToastRef.current = false;
            setToastMessage("刷新失败，请稍后重试");
          }
          const status = err?.response?.status;
          setSnapshotIssue(status === 403 ? "暂无访问权限" : "加载失败，请刷新");
          const backendMsg = err?.response?.data?.error;
          if (status === 404) setError("当前集群不存在，请点击「刷新」重载 kubeconfig 目录");
          else if (status === 500 && backendMsg) setError(`集群 API 调用失败：${backendMsg}`);
          else if (status === 500) setError("当前集群不可用，请检查 kubeconfig 与集群连通性，或点击「刷新」重试");
          else setError(err?.message || "加载失败，请稍后重试");
        })
        .finally(() => {
          if (controller.signal.aborted) return;
          setPvcLoading(false);
          setApplyingSelection(false);
        });
    }

    const cancel = watchResourceList<K8sItem>(effectiveClusterId, "persistentvolumeclaims", ns, {
      onConnectionChange: setConnection,
      onEvent: (ev) => {
        if (controller.signal.aborted) return;
        syncServerClock(ev.serverTimeMs);
        setPvcItems((prev) => applyK8sNamespacedWatchEvent(prev, ev, effectiveNamespace));
      },
      onError: (err) => {
        // eslint-disable-next-line no-console
        console.error("pvc watch error:", err);
        fetchResourceList<K8sItem>(effectiveClusterId, "persistentvolumeclaims", ns, controller.signal)
          .then(({ items, serverTimeMs }) => {
            if (controller.signal.aborted) return;
            syncServerClock(serverTimeMs);
            if (!isCurrentScope()) return;
            if (currentViewRef.current !== "persistentvolumeclaims") return;
            setPvcItems(items as K8sItem[]);
          })
          .catch(() => {});
      },
      onConnectionEstablished: () => {
        void runPvcsWatchGapFill();
      },
    });
    resourceWatchCancelRef.current = cancel;

    return () => {
      controller.abort();
      if (resourceWatchCancelRef.current) {
        resourceWatchCancelRef.current();
        resourceWatchCancelRef.current = null;
      }
    };
  }, [
    effectiveClusterId,
    effectiveNamespace,
    currentView,
    pageVisible,
    listScopeKey,
    pvcsListNonce,
    runPvcsWatchGapFill,
    syncServerClock,
  ]);

  // ConfigMaps：独立列表 + Watch（引用关系由 raw Pods 派生）
  useEffect(() => {
    if (!effectiveClusterId) return;
    if (!pageVisible) return;
    if (currentView !== "configmaps") return;

    if (resourceWatchCancelRef.current) {
      resourceWatchCancelRef.current();
      resourceWatchCancelRef.current = null;
    }

    const scopeKey = listScopeKey;
    const controller = new AbortController();
    const last = lastConfigMapsListFetchRef.current;
    const needHttp = !last || last.scope !== scopeKey || last.nonce !== configMapsListNonce;
    const ns = effectiveNamespace || undefined;

    if (!needHttp) {
      setConfigMapLoading(false);
      setApplyingSelection(false);
    }

    if (needHttp) {
      setConfigMapLoading(true);
      setError(null);
      fetchResourceList<ConfigMap>(effectiveClusterId, "configmaps", ns, controller.signal)
        .then(({ items, serverTimeMs }) => {
          if (controller.signal.aborted) return;
          syncServerClock(serverTimeMs);
          const cur = activeClusterNsRef.current;
          if (currentViewRef.current !== "configmaps") {
            if (configMapsManualRefreshToastRef.current) configMapsManualRefreshToastRef.current = false;
            return;
          }
          if (cur.clusterId !== effectiveClusterId || (cur.namespace || "") !== (effectiveNamespace || "")) {
            if (configMapsManualRefreshToastRef.current) configMapsManualRefreshToastRef.current = false;
            return;
          }
          setConfigMapItems(items);
          setSnapshotIssue("");
          setError(null);
          lastConfigMapsListFetchRef.current = { scope: scopeKey, nonce: configMapsListNonce };
          if (configMapsManualRefreshToastRef.current) {
            configMapsManualRefreshToastRef.current = false;
            setToastMessage("列表已刷新");
          }
        })
        .catch((err: any) => {
          if (controller.signal.aborted) return;
          if (configMapsManualRefreshToastRef.current) {
            configMapsManualRefreshToastRef.current = false;
            setToastMessage("刷新失败，请稍后重试");
          }
          const status = err?.response?.status;
          setSnapshotIssue(status === 403 ? "暂无访问权限" : "加载失败，请刷新");
          const backendMsg = err?.response?.data?.error;
          if (status === 404) setError("当前集群不存在，请点击「刷新」重载 kubeconfig 目录");
          else if (status === 403) setError("当前账号没有 list configmaps 权限");
          else if (status === 500 && backendMsg) setError(`集群 API 调用失败：${backendMsg}`);
          else if (status === 500) setError("当前集群不可用，请检查 kubeconfig 与集群连通性，或点击「刷新」重试");
          else setError(err?.message || "加载失败，请稍后重试");
        })
        .finally(() => {
          if (controller.signal.aborted) return;
          setConfigMapLoading(false);
          setApplyingSelection(false);
        });
    }

    const cancel = watchResourceList<ConfigMap>(effectiveClusterId, "configmaps", ns, {
      onConnectionChange: setConnection,
      onEvent: (ev) => {
        if (controller.signal.aborted) return;
        syncServerClock(ev.serverTimeMs);
        setConfigMapItems((prev) => applyK8sNamespacedWatchEvent(prev as unknown as K8sItem[], ev as any, effectiveNamespace) as unknown as ConfigMap[]);
      },
      onError: (err) => {
        // eslint-disable-next-line no-console
        console.error("configmaps watch error:", err);
        fetchResourceList<ConfigMap>(effectiveClusterId, "configmaps", ns, controller.signal)
          .then(({ items, serverTimeMs }) => {
            if (controller.signal.aborted) return;
            syncServerClock(serverTimeMs);
            if (!isCurrentScope()) return;
            if (currentViewRef.current !== "configmaps") return;
            setConfigMapItems(items);
          })
          .catch(() => {});
      },
      onConnectionEstablished: () => {
        void runConfigMapsWatchGapFill();
      },
    });
    resourceWatchCancelRef.current = cancel;

    return () => {
      controller.abort();
      if (resourceWatchCancelRef.current) {
        resourceWatchCancelRef.current();
        resourceWatchCancelRef.current = null;
      }
    };
  }, [
    effectiveClusterId,
    effectiveNamespace,
    currentView,
    pageVisible,
    listScopeKey,
    configMapsListNonce,
    runConfigMapsWatchGapFill,
    syncServerClock,
  ]);

  // Events：命名空间作用域 list + watch（与 PVC 同模式，独立 eventItems）
  useEffect(() => {
    if (!effectiveClusterId) return;
    if (!pageVisible) return;
    if (currentView !== "events") return;

    if (resourceWatchCancelRef.current) {
      resourceWatchCancelRef.current();
      resourceWatchCancelRef.current = null;
    }

    const scopeKey = listScopeKey;
    const controller = new AbortController();
    const last = lastEventsListFetchRef.current;
    const needHttp = !last || last.scope !== scopeKey || last.nonce !== eventsListNonce;
    const ns = effectiveNamespace || undefined;

    if (!needHttp) {
      setEventLoading(false);
      setApplyingSelection(false);
    }

    if (needHttp) {
      setEventLoading(true);
      setError(null);
      fetchResourceList<K8sItem>(effectiveClusterId, "events", ns, controller.signal)
        .then(({ items, serverTimeMs }) => {
          if (controller.signal.aborted) return;
          syncServerClock(serverTimeMs);
          const cur = activeClusterNsRef.current;
          if (currentViewRef.current !== "events") {
            if (eventsManualRefreshToastRef.current) eventsManualRefreshToastRef.current = false;
            return;
          }
          if (cur.clusterId !== effectiveClusterId || (cur.namespace || "") !== (effectiveNamespace || "")) {
            if (eventsManualRefreshToastRef.current) eventsManualRefreshToastRef.current = false;
            return;
          }
          setEventItems(items as K8sItem[]);
          setSnapshotIssue("");
          setError(null);
          lastEventsListFetchRef.current = { scope: scopeKey, nonce: eventsListNonce };
          if (eventsManualRefreshToastRef.current) {
            eventsManualRefreshToastRef.current = false;
            setToastMessage("列表已刷新");
          }
        })
        .catch((err: any) => {
          if (controller.signal.aborted) return;
          if (eventsManualRefreshToastRef.current) {
            eventsManualRefreshToastRef.current = false;
            setToastMessage("刷新失败，请稍后重试");
          }
          const status = err?.response?.status;
          setSnapshotIssue(status === 403 ? "暂无访问权限" : "加载失败，请刷新");
          const backendMsg = err?.response?.data?.error;
          if (status === 404) setError("当前集群不存在，请点击「刷新」重载 kubeconfig 目录");
          else if (status === 500 && backendMsg) setError(`集群 API 调用失败：${backendMsg}`);
          else if (status === 500) setError("当前集群不可用，请检查 kubeconfig 与集群连通性，或点击「刷新」重试");
          else setError(err?.message || "加载失败，请稍后重试");
        })
        .finally(() => {
          if (controller.signal.aborted) return;
          setEventLoading(false);
          setApplyingSelection(false);
        });
    }

    const cancel = watchResourceList<K8sItem>(effectiveClusterId, "events", ns, {
      onConnectionChange: setConnection,
      onEvent: (ev) => {
        if (controller.signal.aborted) return;
        syncServerClock(ev.serverTimeMs);
        setEventItems((prev) => applyK8sNamespacedWatchEvent(prev, ev, effectiveNamespace));
      },
      onError: (err) => {
        // eslint-disable-next-line no-console
        console.error("events watch error:", err);
        fetchResourceList<K8sItem>(effectiveClusterId, "events", ns, controller.signal)
          .then(({ items, serverTimeMs }) => {
            if (controller.signal.aborted) return;
            syncServerClock(serverTimeMs);
            if (!isCurrentScope()) return;
            if (currentViewRef.current !== "events") return;
            setEventItems(items as K8sItem[]);
          })
          .catch(() => {});
      },
      onConnectionEstablished: () => {
        void runEventsWatchGapFill();
      },
    });
    resourceWatchCancelRef.current = cancel;

    return () => {
      controller.abort();
      if (resourceWatchCancelRef.current) {
        resourceWatchCancelRef.current();
        resourceWatchCancelRef.current = null;
      }
    };
  }, [
    effectiveClusterId,
    effectiveNamespace,
    currentView,
    pageVisible,
    listScopeKey,
    eventsListNonce,
    runEventsWatchGapFill,
    syncServerClock,
  ]);

  // Nodes：集群级列表 + Watch（与命名空间选择无关，缓存键仅用 cluster + applyRevision）
  useEffect(() => {
    if (!effectiveClusterId) return;
    if (!pageVisible) return;
    if (currentView !== "nodes") return;

    const cid = effectiveClusterId;

    if (resourceWatchCancelRef.current) {
      resourceWatchCancelRef.current();
      resourceWatchCancelRef.current = null;
    }

    if (getResourceAccessDecision(cid, NODES_RESOURCE_KEY) === "denied") {
      setError(null);
      setNodesAccessDenied(true);
      setNodeItems([]);
      setNodeLoading(false);
      setApplyingSelection(false);
      return;
    }

    const scopeKey = nodesListScopeKey;
    const last = lastNodesListFetchRef.current;
    const needHttp = !last || last.scope !== scopeKey || last.nonce !== nodesListNonce;

    if (!needHttp) {
      setApplyingSelection(false);
    }

    if (needHttp) {
      setNodeLoading(true);
      setError(null);
      setNodesAccessDenied(false);
      setNodesAccessTechnicalSummary(null);
      fetchResourceList<K8sItem>(cid, "nodes", undefined)
        .then(({ items, serverTimeMs }) => {
          syncServerClock(serverTimeMs);
          const cur = activeClusterNsRef.current;
          if (currentViewRef.current !== "nodes") {
            if (nodesManualRefreshToastRef.current) nodesManualRefreshToastRef.current = false;
            return;
          }
          if (cur.clusterId !== cid) {
            if (nodesManualRefreshToastRef.current) nodesManualRefreshToastRef.current = false;
            return;
          }
          setResourceAccessDecision(cid, NODES_RESOURCE_KEY, "granted");
          setNodesAccessDenied(false);
          setNodesAccessTechnicalSummary(null);
          setNodeItems(items as K8sItem[]);
          setError(null);
          lastNodesListFetchRef.current = { scope: scopeKey, nonce: nodesListNonce };
          if (nodesManualRefreshToastRef.current) {
            nodesManualRefreshToastRef.current = false;
            setToastMessage("列表已刷新");
          }
        })
        .catch((err: any) => {
          if (isK8sAccessDeniedError(err)) {
            setResourceAccessDecision(cid, NODES_RESOURCE_KEY, "denied");
            setNodesAccessDenied(true);
            setNodesAccessTechnicalSummary(k8sAccessDeniedSummary(err));
            setNodeItems([]);
            setError(null);
            if (nodesManualRefreshToastRef.current) nodesManualRefreshToastRef.current = false;
            resourceWatchCancelRef.current?.();
            resourceWatchCancelRef.current = null;
            return;
          }
          if (nodesManualRefreshToastRef.current) {
            nodesManualRefreshToastRef.current = false;
            setToastMessage("刷新失败，请稍后重试");
          }
          const status = err?.response?.status;
          const backendMsg = err?.response?.data?.error;
          if (status === 404) setError("当前集群不存在，请点击「刷新」重载 kubeconfig 目录");
          else if (status === 500 && backendMsg) setError(`集群 API 调用失败：${backendMsg}`);
          else if (status === 500) setError("当前集群不可用，请检查 kubeconfig 与集群连通性，或点击「刷新」重试");
          else setError(err?.message || "加载失败，请稍后重试");
        })
        .finally(() => {
          setNodeLoading(false);
          setApplyingSelection(false);
        });
    }

    const cancel = watchResourceList<K8sItem>(cid, "nodes", undefined, {
      onEvent: (ev) => {
        syncServerClock(ev.serverTimeMs);
        setNodeItems((prev) => applyK8sClusterScopedWatchEvent(prev, ev));
      },
      onError: (err) => {
        if (isK8sAccessDeniedError(err)) {
          setResourceAccessDecision(cid, NODES_RESOURCE_KEY, "denied");
          setNodesAccessDenied(true);
          setNodesAccessTechnicalSummary((prev) => prev ?? k8sAccessDeniedSummary(err));
          setNodeItems([]);
          setError(null);
          resourceWatchCancelRef.current?.();
          resourceWatchCancelRef.current = null;
          return;
        }
        // eslint-disable-next-line no-console
        console.error("nodes watch error:", err);
        fetchResourceList<K8sItem>(cid, "nodes", undefined)
          .then(({ items, serverTimeMs }) => {
            syncServerClock(serverTimeMs);
            if (!isCurrentScope()) return;
            if (currentViewRef.current !== "nodes") return;
            setNodeItems(items as K8sItem[]);
          })
          .catch(() => {});
      },
      shouldReconnect: (err, httpStatus) => {
        if (httpStatus === 401 || httpStatus === 403) return false;
        return !isK8sAccessDeniedError(err);
      },
      onConnectionEstablished: () => {
        void runNodesWatchGapFill();
      },
    });
    resourceWatchCancelRef.current = cancel;

    return () => {
      if (resourceWatchCancelRef.current) {
        resourceWatchCancelRef.current();
        resourceWatchCancelRef.current = null;
      }
    };
  }, [
    effectiveClusterId,
    currentView,
    pageVisible,
    nodesListScopeKey,
    nodesListNonce,
    runNodesWatchGapFill,
    syncServerClock,
  ]);

  // Ingress 只在同一轮 Service 快照成功后判断后端是否缺失。
  const needsIngressServices = currentView === "ingresses" || describeTarget?.kind === "ingress";
  useEffect(() => {
    if (!effectiveClusterId || !pageVisible || !needsIngressServices) return;
    const ns = effectiveNamespace || undefined;
    let controller: AbortController;
    let connected = false;
    let pending: ResourceWatchEvent<K8sItem>[] | null = null;
    const reload = () => {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      pending = [];
      setIngressServiceIssue("加载中");
      fetchResourceList<K8sItem>(effectiveClusterId, "services", ns, signal)
        .then(({ items, serverTimeMs }) => {
          if (signal.aborted) return;
          syncServerClock(serverTimeMs);
          setIngressAuxServices((pending ?? []).reduce((list, ev) => applyK8sNamespacedWatchEvent(list, ev, effectiveNamespace), items));
          pending = null;
          setIngressServiceIssue("");
        })
        .catch((err) => {
          if (signal.aborted) return;
          pending = null;
          setIngressServiceIssue(isK8sAccessDeniedError(err) ? "暂无访问权限" : "加载失败，请刷新");
        });
    };
    reload();
    const cancel = watchResourceList<K8sItem>(effectiveClusterId, "services", ns, {
      onEvent: (ev) => {
        if (controller.signal.aborted) return;
        syncServerClock(ev.serverTimeMs);
        pending?.push(ev);
        setIngressAuxServices((prev) => applyK8sNamespacedWatchEvent(prev, ev, effectiveNamespace));
      },
      onError: (err) => {
        controller.abort();
        pending = null;
        connected = true;
        setIngressServiceIssue(isK8sAccessDeniedError(err) ? "暂无访问权限" : "连接中断，等待重连");
      },
      onConnectionEstablished: () => {
        if (connected) reload();
        connected = true;
      },
      shouldReconnect: (err) => !isK8sAccessDeniedError(err),
    });
    return () => {
      controller.abort();
      cancel();
      setIngressServiceIssue("加载中");
      setIngressAuxServices([]);
    };
  }, [effectiveClusterId, effectiveNamespace, needsIngressServices, pageVisible, listScopeKey, ingressesListNonce, syncServerClock]);

  const ingressIssues = useMemo(() => ({
    services: ingressServiceIssue,
    pods: podListIssue || podWatchIssue,
  }), [ingressServiceIssue, podListIssue, podWatchIssue]);

  // Services 排障：Endpoints list + watch（独立 cancel ref）
  useEffect(() => {
    if (!effectiveClusterId || !pageVisible) {
      if (endpointsWatchCancelRef.current) {
        endpointsWatchCancelRef.current();
        endpointsWatchCancelRef.current = null;
      }
      return;
    }
    if (!serviceEndpointsNeededRef.current) {
      if (endpointsWatchCancelRef.current) {
        endpointsWatchCancelRef.current();
        endpointsWatchCancelRef.current = null;
      }
      setServiceEndpointItems([]);
      return;
    }

    if (endpointsWatchCancelRef.current) {
      endpointsWatchCancelRef.current();
      endpointsWatchCancelRef.current = null;
    }

    const ns = effectiveNamespace || undefined;
    fetchResourceList<K8sItem>(effectiveClusterId, "endpoints", ns)
      .then(({ items, serverTimeMs }) => {
        syncServerClock(serverTimeMs);
        if (!isCurrentScope() || !serviceEndpointsNeededRef.current) return;
        setServiceEndpointItems(items as K8sItem[]);
      })
      .catch(() => {});

    const cancel = watchResourceList<K8sItem>(effectiveClusterId, "endpoints", ns, {
      onEvent: (ev) => {
        syncServerClock(ev.serverTimeMs);
        setServiceEndpointItems((prev) => applyK8sNamespacedWatchEvent(prev, ev, effectiveNamespace));
      },
      onError: () => {
        fetchResourceList<K8sItem>(effectiveClusterId, "endpoints", ns)
          .then(({ items, serverTimeMs }) => {
            syncServerClock(serverTimeMs);
            if (!isCurrentScope() || !serviceEndpointsNeededRef.current) return;
            setServiceEndpointItems(items as K8sItem[]);
          })
          .catch(() => {});
      },
    });
    endpointsWatchCancelRef.current = cancel;

    return () => {
      if (endpointsWatchCancelRef.current) {
        endpointsWatchCancelRef.current();
        endpointsWatchCancelRef.current = null;
      }
    };
  }, [
    effectiveClusterId,
    effectiveNamespace,
    currentView,
    pageVisible,
    listScopeKey,
    syncServerClock,
    describeTarget?.kind,
  ]);

  // 其它非 Pods、非 Deployments 资源：沿用原 Watch + HTTP 列表逻辑（每次进入视图仍拉取，保持改动最小）
  useEffect(() => {
    if (!effectiveClusterId) return;
    if (!pageVisible) return;
    if (
      currentView === "pods" ||
      currentView === "deployments" ||
      currentView === "statefulsets" ||
      currentView === "ingresses" ||
      currentView === "services" ||
      currentView === "persistentvolumeclaims" ||
      currentView === "configmaps" ||
      currentView === "secrets" ||
      currentView === "events" ||
      currentView === "nodes"
    )
      return;

    if (resourceWatchCancelRef.current) {
      resourceWatchCancelRef.current();
      resourceWatchCancelRef.current = null;
    }

    loadResourceList();

    const cancel = watchResourceList<K8sItem>(
      effectiveClusterId,
      currentView,
      effectiveNamespace || undefined,
      {
        onEvent: (ev) => {
          syncServerClock(ev.serverTimeMs);
          setResourceItems((prev) => applyK8sNamespacedWatchEvent(prev, ev, effectiveNamespace));
        },
        onError: (err) => {
          // eslint-disable-next-line no-console
          console.error("resource watch error:", err);
          loadResourceList();
        },
      },
    );
    resourceWatchCancelRef.current = cancel;

    return () => {
      if (resourceWatchCancelRef.current) {
        resourceWatchCancelRef.current();
        resourceWatchCancelRef.current = null;
      }
    };
  }, [effectiveClusterId, effectiveNamespace, currentView, pageVisible, loadResourceList, applyRevision, syncServerClock]);

  const viewTitle: Record<ResourceKind, string> = {
    pods: "Pods",
    deployments: "Deployments",
    statefulsets: "Stateful Sets",
    daemonsets: "Daemon Sets",
    jobs: "Jobs",
    cronjobs: "Cron Jobs",
    events: "Events",
    configmaps: "Config Maps",
    secrets: "Secrets",
    services: "Services",
    ingresses: "Ingresses",
    persistentvolumeclaims: "Persistent Volume Claims",
    endpoints: "Endpoints",
    nodes: "Nodes",
  };

  const targetRows = ({
    pods, deployments: deploymentItems, statefulsets: statefulsetItems, configmaps: configMapItems,
    persistentvolumeclaims: pvcItems, services: serviceItems, ingresses: ingressItems, secrets: secretsList.items,
  } as Partial<Record<ResourceKind, Array<K8sItem | Pod | SecretSummary>>>)[currentView] ?? [];
  const filteredPods = useMemo(
    () =>
      (podFilter
        ? "ownerUids" in podFilter ? ownedPods(pods, podFilter)
          : podsMatchingSelector(pods, podFilter.namespace, podFilter.selector)
        : locate(pods, exactTarget)).filter((p) => {
        const k = nameFilter.trim().toLowerCase();
        if (!k) return true;
        return p.metadata.name.toLowerCase().includes(k);
      }),
    [pods, nameFilter, podFilter, exactTarget],
  );

  // Pods 全局提示：只要存在任意非“健康”标签就提示
  const hasNonHealthyPods = useMemo(
    () =>
      pods.some((p) => {
        const label = p.healthLabel || "健康";
        return label !== "健康";
      }),
    [pods],
  );

  const filteredResourceItems = useMemo(
    () =>
      nameFilter.trim()
        ? resourceItems.filter((i) =>
            (i.metadata?.name ?? "").toLowerCase().includes(nameFilter.trim().toLowerCase()),
          )
        : resourceItems,
    [resourceItems, nameFilter],
  );

  const filteredDeployments = useMemo(() => {
    const rows = locate(deploymentItems, exactTarget);
    const k = nameFilter.trim().toLowerCase();
    if (!k) return rows;
    return rows.filter((i) => (i.metadata?.name ?? "").toLowerCase().includes(k));
  }, [exactTarget, deploymentItems, nameFilter]);

  const filteredStatefulSets = useMemo(() => {
    const rows = locate(statefulsetItems, exactTarget);
    const k = nameFilter.trim().toLowerCase();
    if (!k) return rows;
    return rows.filter((i) => (i.metadata?.name ?? "").toLowerCase().includes(k));
  }, [exactTarget, statefulsetItems, nameFilter]);

  const filteredIngresses = useMemo(() => {
    const rows = locate(ingressItems, exactTarget);
    const k = nameFilter.trim();
    if (!k) return rows;
    return rows.filter((i) => ingressMatchesNameOrHostFilter(i, k));
  }, [exactTarget, ingressItems, nameFilter]);

  /** Ingress 排障模型（按全量 ingressItems 计算，供排序/主表/顶部提示复用） */
  const ingressTroubleshootByKey = useMemo(() => {
    const m = new Map<string, ReturnType<typeof buildIngressTroubleshoot>>();
    for (const raw of ingressItems) {
      const row = raw as IngressRow;
      const key = `${row.metadata.namespace ?? ""}/${row.metadata.name}`;
      m.set(key, buildIngressTroubleshoot(row, ingressAuxServices, pods, ingressIssues));
    }
    return m;
  }, [ingressItems, ingressAuxServices, pods, ingressIssues]);

  const hasNonHealthyIngresses = useMemo(
    () => [...ingressTroubleshootByKey.values()].some((d) => d.healthRank > 0),
    [ingressTroubleshootByKey],
  );

  const ingressSortStatsByKey = useMemo(() => {
    const m = new Map<string, IngressSortStats>();
    for (const raw of filteredIngresses) {
      const row = raw as IngressRow;
      const key = `${row.metadata.namespace ?? ""}/${row.metadata.name}`;
      const s = deriveIngressListSummary(row);
      const diag = ingressTroubleshootByKey.get(key);
      m.set(key, {
        hostCount: s.hostCount,
        pathCount: s.pathCount,
        backendCount: diag?.backendServiceCount ?? 0,
        healthRank: diag?.healthRank ?? 0,
      });
    }
    return m;
  }, [filteredIngresses, ingressTroubleshootByKey]);

  const sortedIngresses = useMemo(() => {
    const getStats = (row: IngressRow) => {
      const k = `${row.metadata.namespace ?? ""}/${row.metadata.name}`;
      return (
        ingressSortStatsByKey.get(k) ?? {
          hostCount: 0,
          pathCount: 0,
          backendCount: 0,
          healthRank: 0,
        }
      );
    };
    const byAge = ingressesListSort?.key === "age";
    return sortByState(
      filteredIngresses as IngressRow[],
      ingressesListSort,
      byAge
        ? (a, b, key) => compareIngressesForSort(a, b, key, getStats, listAgeNow)
        : (a, b, key) => compareIngressesForSort(a, b, key, getStats),
    );
  }, [
    filteredIngresses,
    ingressesListSort,
    ingressSortStatsByKey,
    ingressesListSort?.key === "age" ? listAgeNow : 0,
  ]);

  const serviceEndpointsByKey = useMemo(() => {
    const m = new Map<string, K8sItem>();
    for (const ep of serviceEndpointItems) {
      const n = ep.metadata?.name;
      const ns = ep.metadata?.namespace ?? "";
      if (n) m.set(`${ns}/${n}`, ep);
    }
    return m;
  }, [serviceEndpointItems]);

  const filteredServices = useMemo(() => {
    const rows = locate(serviceItems, exactTarget);
    const k = nameFilter.trim();
    if (!k) return rows;
    return rows.filter((i) => serviceMatchesNameFilter(i, k));
  }, [exactTarget, serviceItems, nameFilter]);

  const hasRiskyServices = useMemo(() => {
    for (const raw of serviceItems) {
      const key = `${raw.metadata.namespace ?? ""}/${raw.metadata.name}`;
      const ep = serviceEndpointsByKey.get(key);
      const d = buildServiceListDiagnostics(raw, ep, pods);
      if (d.label === "严重" || d.label === "警告") return true;
    }
    return false;
  }, [serviceItems, serviceEndpointsByKey, pods]);

  const serviceSortStatsByKey = useMemo(() => {
    const m = new Map<string, ServiceSortStats>();
    for (const raw of filteredServices) {
      const row = raw as ServiceSortRow;
      const key = `${row.metadata?.namespace ?? ""}/${row.metadata?.name}`;
      const ep = serviceEndpointsByKey.get(key);
      const d = buildServiceListDiagnostics(raw, ep, pods);
      m.set(key, {
        type: row.spec?.type ?? "",
        endpointTotal: d.readyEp + d.notReadyEp,
        healthRank: d.healthRank,
      });
    }
    return m;
  }, [filteredServices, serviceEndpointsByKey, pods]);

  const sortedServices = useMemo(() => {
    const getStats = (row: ServiceSortRow) => {
      const k = `${row.metadata.namespace ?? ""}/${row.metadata.name}`;
      return (
        serviceSortStatsByKey.get(k) ?? {
          type: "",
          endpointTotal: 0,
          healthRank: 0,
        }
      );
    };
    const byAge = servicesListSort?.key === "age";
    return sortByState(
      filteredServices as ServiceSortRow[],
      servicesListSort,
      byAge
        ? (a, b, key) => compareServicesForSort(a, b, key, getStats, listAgeNow)
        : (a, b, key) => compareServicesForSort(a, b, key, getStats),
    );
  }, [
    filteredServices,
    servicesListSort,
    serviceSortStatsByKey,
    servicesListSort?.key === "age" ? listAgeNow : 0,
  ]);

  const filteredPvcs = useMemo(() => {
    const rows = locate(pvcItems, exactTarget);
    const k = nameFilter.trim();
    if (!k) return rows;
    return rows.filter((i) => pvcMatchesNameFilter(i as PvcListRow, k));
  }, [exactTarget, pvcItems, nameFilter]);

  const hasRiskyPvcs = useMemo(() => {
    for (const raw of pvcItems) {
      const s = derivePvcStatusSummary(raw as PvcListRow);
      if (s.label !== "健康") return true;
    }
    return false;
  }, [pvcItems]);

  const pvcSortStatsByKey = useMemo(() => {
    const m = new Map<string, PvcSortStats>();
    for (const raw of filteredPvcs) {
      const row = raw as PvcSortRow;
      const ns = row.metadata.namespace ?? "";
      const name = row.metadata.name;
      const key = `${ns}/${name}`;
      const st = derivePvcStatusSummary(raw as PvcListRow);
      const used = podsUsingPvcClaim(pods, ns, name).length;
      const pr = raw as PvcListRow;
      m.set(key, {
        statusRank: st.healthRank,
        volume: formatPvcVolumeName(pr),
        capacity: formatPvcCapacity(pr),
        storageClass: formatPvcStorageClass(pr),
        usedByCount: used,
      });
    }
    return m;
  }, [filteredPvcs, pods]);

  const sortedPvcs = useMemo(() => {
    const getStats = (row: PvcSortRow) => {
      const k = `${row.metadata.namespace ?? ""}/${row.metadata.name}`;
      return (
        pvcSortStatsByKey.get(k) ?? {
          statusRank: 0,
          volume: "",
          capacity: "",
          storageClass: "",
          usedByCount: 0,
        }
      );
    };
    const byAge = pvcsListSort?.key === "age";
    return sortByState(
      filteredPvcs as PvcSortRow[],
      pvcsListSort,
      byAge
        ? (a, b, key) => comparePvcsForSort(a, b, key, getStats, listAgeNow)
        : (a, b, key) => comparePvcsForSort(a, b, key, getStats),
    );
  }, [filteredPvcs, pvcsListSort, pvcSortStatsByKey, pvcsListSort?.key === "age" ? listAgeNow : 0]);

  const configMapRefsByKey = useMemo(() => {
    const m = new Map<string, ConfigMapReferenceSummary>();
    for (const cm of configMapItems) {
      const ns = cm.metadata.namespace ?? "";
      const name = cm.metadata.name;
      m.set(configMapKey(ns, name), deriveConfigMapReferences(pods, ns, name));
    }
    return m;
  }, [configMapItems, pods]);

  const configMapRisksByKey = useMemo(() => {
    const m = new Map<string, ConfigMapRisk[]>();
    for (const cm of configMapItems) {
      const key = configMapKey(cm.metadata.namespace ?? "", cm.metadata.name);
      const refs = configMapRefsByKey.get(key) ?? deriveConfigMapReferences(pods, cm.metadata.namespace ?? "", cm.metadata.name);
      m.set(key, deriveConfigMapRisks(cm, refs));
    }
    return m;
  }, [configMapItems, configMapRefsByKey, pods]);

  const filteredConfigMaps = useMemo(() => {
    const rows = locate(configMapItems, exactTarget);
    const k = nameFilter.trim();
    if (!k) return rows;
    return rows.filter((cm) => {
      const key = configMapKey(cm.metadata.namespace ?? "", cm.metadata.name);
      const refs = configMapRefsByKey.get(key) ?? deriveConfigMapReferences(pods, cm.metadata.namespace ?? "", cm.metadata.name);
      const risks = configMapRisksByKey.get(key) ?? deriveConfigMapRisks(cm, refs);
      return configMapMatchesFilter(cm, k, refs, risks);
    });
  }, [exactTarget, configMapItems, configMapRefsByKey, configMapRisksByKey, nameFilter, pods]);

  const hasRiskyConfigMaps = useMemo(() => {
    for (const risks of configMapRisksByKey.values()) {
      if (configMapRiskRank(risks) > 0) return true;
    }
    return false;
  }, [configMapRisksByKey]);

  const configMapSortStatsByKey = useMemo(() => {
    const m = new Map<string, ConfigMapSortStats>();
    for (const cm of filteredConfigMaps) {
      const key = configMapKey(cm.metadata.namespace ?? "", cm.metadata.name);
      const refs = configMapRefsByKey.get(key) ?? deriveConfigMapReferences(pods, cm.metadata.namespace ?? "", cm.metadata.name);
      const risks = configMapRisksByKey.get(key) ?? deriveConfigMapRisks(cm, refs);
      const size = summarizeConfigMapSize(cm);
      m.set(key, {
        references: refs.totalResources,
        sizeBytes: size.totalBytes,
        riskRank: configMapRiskRank(risks),
      });
    }
    return m;
  }, [filteredConfigMaps, configMapRefsByKey, configMapRisksByKey, pods]);

  const sortedConfigMaps = useMemo(() => {
    const getStats = (row: ConfigMapListRow) => {
      const k = configMapKey(row.metadata.namespace ?? "", row.metadata.name);
      return configMapSortStatsByKey.get(k) ?? { references: 0, sizeBytes: 0, riskRank: 0 };
    };
    const byAge = configMapsListSort?.key === "age";
    return sortByState(
      filteredConfigMaps,
      configMapsListSort,
      byAge
        ? (a, b, key) => compareConfigMapsForSort(a, b, key, getStats, listAgeNow)
        : (a, b, key) => compareConfigMapsForSort(a, b, key, getStats),
    );
  }, [filteredConfigMaps, configMapsListSort, configMapSortStatsByKey, configMapsListSort?.key === "age" ? listAgeNow : 0]);

  const filteredEvents = useMemo(() => {
    const k = nameFilter.trim();
    if (!k) return eventItems;
    return eventItems.filter((i) => eventMatchesFilter(i as EventSortRow, k));
  }, [eventItems, nameFilter]);

  const hasWarningEvents = useMemo(
    () => eventItems.some((i) => (i as EventSortRow).type?.toLowerCase() === "warning"),
    [eventItems],
  );

  const sortedEvents = useMemo(() => {
    const rows = filteredEvents as EventSortRow[];
    const getStats = (row: EventSortRow) => buildEventSortStats(row, listAgeNow);
    if (!eventsListSort) {
      return [...rows].sort((a, b) => compareEventsDefaultTriage(a, b, getStats));
    }
    const byAge = eventsListSort.key === "age";
    return sortByState(
      rows,
      eventsListSort,
      byAge
        ? (a, b, key) => compareEventsForSort(a, b, key, getStats, listAgeNow)
        : (a, b, key) => compareEventsForSort(a, b, key, getStats),
    );
  }, [filteredEvents, eventsListSort, listAgeNow]);

  const filteredNodes = useMemo(() => {
    const k = nameFilter.trim();
    if (!k) return nodeItems;
    return nodeItems.filter((i) => nodeMatchesNameFilter(i as NodeListRow, k));
  }, [nodeItems, nameFilter]);

  const nodeSortStatsByKey = useMemo(() => {
    const m = new Map<string, NodeSortStats>();
    for (const raw of filteredNodes) {
      const row = raw as NodeSortRow;
      const nname = row.metadata.name;
      const st = deriveNodeStatusSummary(raw as NodeListRow);
      m.set(nname, {
        statusRank: st.sortRank,
        roles: formatNodeRoles(raw as NodeListRow),
        version: formatNodeKubeletVersion(raw as NodeListRow),
        internalIP: formatNodeInternalIP(raw as NodeListRow),
        podsCount: countPodsOnNode(pods, nname),
        cpuMemory: formatNodeCpuMemoryCapacity(raw as NodeListRow),
      });
    }
    return m;
  }, [filteredNodes, pods]);

  const sortedNodes = useMemo(() => {
    const getStats = (row: NodeSortRow) =>
      nodeSortStatsByKey.get(row.metadata.name) ?? {
        statusRank: 0,
        roles: "",
        version: "",
        internalIP: "",
        podsCount: 0,
        cpuMemory: "",
      };
    const byAge = nodesListSort?.key === "age";
    return sortByState(
      filteredNodes as NodeSortRow[],
      nodesListSort,
      byAge
        ? (a, b, key) => compareNodesForSort(a, b, key, getStats, listAgeNow)
        : (a, b, key) => compareNodesForSort(a, b, key, getStats),
    );
  }, [filteredNodes, nodesListSort, nodeSortStatsByKey, nodesListSort?.key === "age" ? listAgeNow : 0]);

  const nodesPermissionDenied = useMemo(() => {
    if (!effectiveClusterId || currentView !== "nodes") return false;
    if (getResourceAccessDecision(effectiveClusterId, NODES_RESOURCE_KEY) === "denied") return true;
    return nodesAccessDenied;
  }, [effectiveClusterId, currentView, nodesAccessDenied]);

  /** 任意视图下用于「跳转 Nodes」是否应禁用（缓存拒绝或 Nodes 页已判定拒绝） */
  const nodesNavBlockedGlobal = useMemo(() => {
    if (V1_HIDDEN_VIEWS.has("nodes")) return true;
    if (!effectiveClusterId) return false;
    if (getResourceAccessDecision(effectiveClusterId, NODES_RESOURCE_KEY) === "denied") return true;
    return nodesAccessDenied;
  }, [effectiveClusterId, nodesAccessDenied]);

  useEffect(() => {
    if (V1_HIDDEN_VIEWS.has(currentView)) {
      setCurrentView("events");
    }
  }, [currentView]);

  const statefulsetStsStatsByKey = useMemo(() => {
    const m = new Map<string, { owned: Pod[]; stats: ReturnType<typeof buildStatefulSetSortStats> }>();
    for (const raw of filteredStatefulSets) {
      const s = raw as StatefulSetRow;
      const ns = s.metadata.namespace ?? "";
      const name = s.metadata.name;
      const key = `${ns}/${name}`;
      const owned = podsOwnedByStatefulSet(pods, name, ns);
      m.set(key, { owned, stats: buildStatefulSetSortStats(s, owned) });
    }
    return m;
  }, [filteredStatefulSets, pods]);

  const sortedStatefulSets = useMemo(() => {
    const getStats = (row: StatefulSetRow) => {
      const k = `${row.metadata.namespace ?? ""}/${row.metadata.name}`;
      return statefulsetStsStatsByKey.get(k)?.stats ?? buildStatefulSetSortStats(row, []);
    };
    const byAge = statefulsetsListSort?.key === "age";
    return sortByState(
      filteredStatefulSets as StatefulSetSortRow[],
      statefulsetsListSort,
      byAge
        ? (a, b, key) => compareStatefulSetsForSort(a, b, key, getStats, listAgeNow)
        : (a, b, key) => compareStatefulSetsForSort(a, b, key, getStats),
    );
  }, [
    filteredStatefulSets,
    statefulsetsListSort,
    statefulsetStsStatsByKey,
    statefulsetsListSort?.key === "age" ? listAgeNow : 0,
  ]);

  const hasNonHealthyStatefulSets = useMemo(() => {
    for (const raw of statefulsetItems) {
      const s = raw as StatefulSetRow;
      const ns = s.metadata.namespace ?? "";
      const name = s.metadata.name;
      const owned = podsOwnedByStatefulSet(pods, name, ns);
      if (aggregatePodHealthLabel(owned) !== "健康") return true;
    }
    return false;
  }, [statefulsetItems, pods]);

  const describeStsChildPods = useMemo(() => {
    if (!describeTarget || describeTarget.kind !== "statefulset") return [] as Pod[];
    return podsOwnedByStatefulSet(pods, describeTarget.name, describeTarget.namespace);
  }, [describeTarget, pods]);

  const ingressDescribeTroubleshoot = useMemo(() => {
    if (!describeIngressData?.view) return null;
    return buildIngressTroubleshootFromDescribeView(describeIngressData.view, ingressAuxServices, pods, ingressIssues);
  }, [describeIngressData?.view, ingressAuxServices, pods, ingressIssues]);

  const sortedPods = useMemo(() => {
    const byAge = podsListSort?.key === "age";
    return sortByState(
      filteredPods,
      podsListSort,
      byAge ? (a, b, k) => comparePodsForSort(a, b, k, listAgeNow) : comparePodsForSort,
    );
  }, [filteredPods, podsListSort, podsListSort?.key === "age" ? listAgeNow : 0]);

  const sortedDeployments = useMemo(() => {
    const byAge = deploymentsListSort?.key === "age";
    return sortByState(
      filteredDeployments,
      deploymentsListSort,
      byAge ? (a, b, k) => compareDeploymentsForSort(a, b, k, listAgeNow) : compareDeploymentsForSort,
    );
  }, [filteredDeployments, deploymentsListSort, deploymentsListSort?.key === "age" ? listAgeNow : 0]);

  const visiblePodKeysSet = useMemo(
    () => new Set(sortedPods.map((p) => nsNameRowKey(p.metadata.namespace, p.metadata.name))),
    [sortedPods],
  );
  const podSelectedNotVisibleCount = useMemo(
    () => [...selectedPodKeys].filter((k) => !visiblePodKeysSet.has(k)).length,
    [selectedPodKeys, visiblePodKeysSet],
  );

  const visibleDeploymentKeysSet = useMemo(
    () =>
      new Set(
        sortedDeployments.map((d) =>
          nsNameRowKey((d as DeploymentRow).metadata.namespace ?? "", (d as DeploymentRow).metadata.name),
        ),
      ),
    [sortedDeployments],
  );
  const deploymentSelectedNotVisibleCount = useMemo(
    () => [...selectedDeploymentKeys].filter((k) => !visibleDeploymentKeysSet.has(k)).length,
    [selectedDeploymentKeys, visibleDeploymentKeysSet],
  );


  const visibleConfigMapKeysSet = useMemo(
    () => new Set(sortedConfigMaps.map((cm) => configMapKey(cm.metadata.namespace ?? "", cm.metadata.name))),
    [sortedConfigMaps],
  );
  const configMapSelectedNotVisibleCount = useMemo(
    () => [...selectedConfigMapKeys].filter((k) => !visibleConfigMapKeysSet.has(k)).length,
    [selectedConfigMapKeys, visibleConfigMapKeysSet],
  );

  const podSortMembershipKey = useMemo(
    () =>
      [...filteredPods]
        .map((p) => podTableSortRowId(p))
        .filter(Boolean)
        .sort()
        .join("|"),
    [filteredPods],
  );

  const podsSortSpecKey = podsListSort ? `${podsListSort.key}:${podsListSort.direction}` : "";

  const podsSortMoveHighlight = useSortedRowPositionChangeHighlight({
    sortedRows: sortedPods,
    sortActive: !!podsListSort,
    getId: podTableSortRowId,
    membershipKey: podSortMembershipKey,
    sortSpecKey: podsSortSpecKey,
    viewActive: currentView === "pods",
  });

  const deploymentSortMembershipKey = useMemo(
    () =>
      [...filteredDeployments]
        .map((d) => deploymentTableSortRowId(d))
        .filter(Boolean)
        .sort()
        .join("|"),
    [filteredDeployments],
  );

  const deploymentsSortSpecKey = deploymentsListSort
    ? `${deploymentsListSort.key}:${deploymentsListSort.direction}`
    : "";

  const deploymentsSortMoveHighlight = useSortedRowPositionChangeHighlight({
    sortedRows: sortedDeployments,
    sortActive: !!deploymentsListSort,
    getId: deploymentTableSortRowId,
    membershipKey: deploymentSortMembershipKey,
    sortSpecKey: deploymentsSortSpecKey,
    viewActive: currentView === "deployments",
  });

  const podTableTotalWidth = useMemo(
    () => LIST_SELECT_COL_WIDTH + podDataColumnsWidth,
    [podDataColumnsWidth],
  );

  const deployTableTotalWidth = useMemo(
    () => LIST_SELECT_COL_WIDTH + deployDataColumnsWidth,
    [deployDataColumnsWidth],
  );

  useEffect(() => {
    const el = podTableHeaderSelectRef.current;
    if (!el) return;
    const vis = sortedPods.map((p) => nsNameRowKey(p.metadata.namespace, p.metadata.name));
    if (vis.length === 0) {
      el.checked = false;
      el.indeterminate = false;
      return;
    }
    const nSel = vis.filter((k) => selectedPodKeys.has(k)).length;
    el.checked = nSel === vis.length;
    el.indeterminate = nSel > 0 && nSel < vis.length;
  }, [sortedPods, selectedPodKeys]);

  useEffect(() => {
    const el = deployTableHeaderSelectRef.current;
    if (!el) return;
    const vis = sortedDeployments.map((d) =>
      nsNameRowKey((d as DeploymentRow).metadata.namespace ?? "", (d as DeploymentRow).metadata.name),
    );
    if (vis.length === 0) {
      el.checked = false;
      el.indeterminate = false;
      return;
    }
    const nSel = vis.filter((k) => selectedDeploymentKeys.has(k)).length;
    el.checked = nSel === vis.length;
    el.indeterminate = nSel > 0 && nSel < vis.length;
  }, [sortedDeployments, selectedDeploymentKeys]);

  const stsTableTotalWidth = useMemo(() => stsDataColumnsWidth, [stsDataColumnsWidth]);

  const ingressTableTotalWidth = useMemo(() => ingressDataColumnsWidth, [ingressDataColumnsWidth]);

  const serviceTableTotalWidth = useMemo(() => serviceDataColumnsWidth, [serviceDataColumnsWidth]);
  const pvcTableTotalWidth = useMemo(() => pvcDataColumnsWidth, [pvcDataColumnsWidth]);
  const configMapTableTotalWidth = useMemo(() => configMapDataColumnsWidth, [configMapDataColumnsWidth]);
  const nodeTableTotalWidth = useMemo(() => nodeDataColumnsWidth, [nodeDataColumnsWidth]);
  const eventTableTotalWidth = useMemo(() => eventDataColumnsWidth, [eventDataColumnsWidth]);

  const genericColumns: Column<K8sItem>[] = [
    {
      key: "name",
      title: "Name",
      render: (i) => {
        const name = i.metadata?.name ?? "-";
        const canCopy = !!i.metadata?.name;
        if (!canCopy) {
          return <span>{name}</span>;
        }
        return (
          <span className="wl-table-hover-copy">
            <span className="wl-table-hover-copy__main">
              <span className="wl-table-hover-copy__truncate" title={name}>
                {name}
              </span>
            </span>
            <button
              type="button"
              className="wl-table-hover-copy__btn"
              onClick={() => copyName(i.metadata.name as string)}
              title="复制名称"
              aria-label={`复制名称：${name}`}
            >
              <CopyIcon />
            </button>
          </span>
        );
      },
    },
    { key: "namespace", title: "Namespace", render: (i) => (i.metadata?.namespace as string) ?? "-" },
  ];

  const visibleCount = ({
    pods: filteredPods, deployments: filteredDeployments, statefulsets: filteredStatefulSets,
    ingresses: filteredIngresses, services: filteredServices, persistentvolumeclaims: filteredPvcs,
    configmaps: filteredConfigMaps, secrets: filteredSecrets, events: filteredEvents, nodes: filteredNodes,
  } as Partial<Record<ResourceKind, unknown[]>>)[currentView]?.length ?? filteredResourceItems.length;
  const emptyFilter = !visibleCount && (nameFilter.trim() || podFilter) && syncState === "实时同步";
  return (
    <div
      style={{
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        backgroundColor: "var(--wl-bg-workspace)",
        color: "var(--wl-text-primary)",
        fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
        position: "relative",
        pointerEvents: "auto",
      }}
    >
      {toastMessage && (
        <div
          key={toastMessage}
          style={{
            position: "fixed",
            top: 56,
            left: "50%",
            transform: "translateX(-50%)",
            padding: "6px 14px",
            borderRadius: 999,
            backgroundColor: "var(--wl-bg-toast)",
            color: "var(--wl-text-primary)",
            fontSize: 12,
            zIndex: 200,
            boxShadow: "var(--wl-shadow-toast)",
            animation: "wl-toast-fadeout 3s ease-out forwards",
          }}
          onAnimationEnd={() => setToastMessage(null)}
        >
          {toastMessage}
        </div>
      )}
      {deployScaleModal && deployScaleModal.clusterId === effectiveClusterId && canResourceWrite && (
        <div
          role="presentation"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 180,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "rgba(0,0,0,0.5)",
          }}
          onClick={() => {
            if (!deployScaleSaving) setDeployScaleModal(null);
          }}
        >
          <div
            role="dialog"
            aria-modal
            aria-labelledby="deploy-scale-title"
            style={{
              width: 360,
              maxWidth: "90vw",
              padding: 20,
              borderRadius: 10,
              border: "1px solid var(--wl-border-strong)",
              backgroundColor: "var(--wl-bg-elevated)",
              boxShadow: "var(--wl-shadow-modal)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div id="deploy-scale-title" style={{ fontSize: 15, fontWeight: 600, marginBottom: 12, color: "var(--wl-text-heading)" }}>
              调整副本数（{deployScaleModal.resource === "statefulset" ? "StatefulSet" : "Deployment"}）
            </div>
            <div style={{ fontSize: 12, color: "var(--wl-text-secondary)", marginBottom: 10 }}>
              目标集群：{deployScaleModal.clusterId} · {deployScaleModal.namespace}/{deployScaleModal.name} · 当前 {deployScaleModal.current}
            </div>
            {confirmZero && <p role="alert">所有副本将停止服务，请再次确认缩容到 0。</p>}
            <label style={{ color: "var(--wl-text-primary)", fontSize: 13 }}>操作原因（必填）
              <textarea rows={2} maxLength={500} disabled={deployScaleSaving} value={deployScaleModal.auditReason}
                style={{ width: "100%", marginBottom: 10, color: "inherit", background: "var(--wl-bg-input)" }}
                onChange={e => setDeployScaleModal({ ...deployScaleModal, auditReason: e.currentTarget.value })} />
            </label>
            <input
              aria-label="目标副本数"
              type="number"
              min={0}
              step={1}
              value={deployScaleInput}
              onChange={(e) => { setConfirmZero(false); setDeployScaleInput(e.target.value); }}
              disabled={deployScaleSaving}
              style={{
                width: "100%",
                padding: "8px 10px",
                borderRadius: 6,
                border: "1px solid var(--wl-border-strong)",
                backgroundColor: "var(--wl-bg-table)",
                color: "var(--wl-text-primary)",
                fontSize: 14,
                marginBottom: 16,
              }}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                disabled={deployScaleSaving}
                onClick={() => {
                  if (!deployScaleSaving) setDeployScaleModal(null);
                }}
                style={{
                  padding: "6px 14px",
                  borderRadius: 6,
                  border: "1px solid var(--wl-border-strong)",
                  backgroundColor: "transparent",
                  color: "var(--wl-text-secondary)",
                  cursor: deployScaleSaving ? "not-allowed" : "pointer",
                  fontSize: 13,
                }}
              >
                取消
              </button>
              <button
                type="button"
                disabled={deployScaleSaving || !deployScaleModal.auditReason.trim()}
                onClick={() => {
                  const n = Number(deployScaleInput);
                  if (!/^\d+$/.test(deployScaleInput) || n > 2_147_483_647) {
                    setToastMessage("请输入 0 到 2147483647 之间的整数副本数");
                    return;
                  }
                  if (n === 0 && !confirmZero) {
                    setConfirmZero(true);
                    return;
                  }
                  setDeployScaleSaving(true);
                  const scaleFn =
                    deployScaleModal.resource === "statefulset"
                      ? scaleStatefulSet(
                          deployScaleModal.clusterId,
                          deployScaleModal.namespace,
                          deployScaleModal.name,
                          n,
                          deployScaleModal.auditReason,
                        )
                      : scaleDeployment(
                          deployScaleModal.clusterId,
                          deployScaleModal.namespace,
                          deployScaleModal.name,
                          n,
                          deployScaleModal.auditReason,
                        );
                  scaleFn
                    .then((data) => {
                      if (!isCurrentScope()) return;
                      if (deployScaleModal.resource === "statefulset") {
                        setStatefulsetItems((prev) => mergeDeploymentIntoList(prev, data));
                      } else {
                        trackOperation(deploymentOperation("扩缩容", data));
                        setDeploymentItems((prev) => mergeDeploymentIntoList(prev, data));
                      }
                      setDeployScaleModal(null);
                      setToastMessage("副本数已更新");
                      setError(null);
                    })
                    .catch((err: any) => {
                      setToastMessage(err?.response?.data?.error ?? err?.message ?? "扩缩容失败");
                    })
                    .finally(() => setDeployScaleSaving(false));
                }}
                style={{
                  padding: "6px 14px",
                  borderRadius: 6,
                  border: "none",
                  backgroundColor: deployScaleSaving ? "var(--wl-action-primary-locked)" : "var(--wl-action-primary)",
                  color: "var(--wl-text-on-primary)",
                  cursor: deployScaleSaving ? "not-allowed" : "pointer",
                  fontSize: 13,
                }}
              >
                {deployScaleSaving ? "提交中…" : confirmZero ? "确认缩容至 0" : "确定"}
              </button>
            </div>
          </div>
        </div>
      )}
      <AuditReasonDialog
        open={!!auditReasonRequest}
        actionLabel={auditReasonRequest?.actionLabel ?? "资源操作"}
        items={auditReasonRequest?.items ?? []}
        onClose={() => setAuditReasonRequest(null)}
        onConfirm={(auditReason) => {
          const request = auditReasonRequest;
          if (!request) return;
          request.onConfirm(auditReason);
          setAuditReasonRequest(null);
        }}
      />
      <InputDialog
        open={batchScaleKeys.length > 0}
        title="批量调整 Deployment 副本数"
        label="目标副本数（0 表示缩容到零）"
        initialValue=""
        confirmText="继续"
        onClose={() => setBatchScaleKeys([])}
        onConfirm={(value) => {
          const replicas = Number(value);
          if (!/^\d+$/.test(value) || replicas > 2_147_483_647) {
            setToastMessage("请输入 0 到 2147483647 之间的整数副本数");
            return false;
          }
          openAuditedBatchConfirm({ kind: "deployments-scale", keys: batchScaleKeys, replicas });
        }}
      />
      <ConfirmDialog
        clusterId={batchConfirm?.clusterId}
        open={!!batchConfirm && canResourceWrite && batchConfirm.clusterId === effectiveClusterId}
        title={
          batchConfirm?.kind === "pods-force-delete"
            ? `确认强制删除 ${batchConfirm.keys.length} 个 Pod？`
            : batchConfirm?.kind === "deployments-scale"
              ? `确认将 ${batchConfirm.keys.length} 个 Deployment 缩放至 ${batchConfirm.replicas} 个副本？`
              : batchConfirm?.kind === "pods-delete"
                ? `确认删除 ${batchConfirm.keys.length} 个 Pod？`
                : batchConfirm?.kind === "deployments-delete"
                  ? `确认删除 ${batchConfirm.keys.length} 个 Deployment？`
                  : batchConfirm?.kind === "deployments-restart"
                        ? `确认重启 ${batchConfirm.keys.length} 个 Deployment？`
                        : batchConfirm?.kind === "configmaps-delete"
                          ? `确认删除 ${batchConfirm.keys.length} 个 ConfigMap？`
                        : ""
            }
            description={
              batchConfirm?.kind === "pods-force-delete"
                ? "普通删除会给予容器终止宽限期。强制删除将宽限期设为 0，API 不等待容器退出。原 Pod 不会重新拉起，工作负载控制器可能创建替代 Pod。"
                : batchConfirm?.kind === "deployments-scale"
                  ? "所有列出的 Deployment 将设置为相同的副本数。缩容至 0 会终止其所有副本。"
                  : batchConfirm?.kind === "deployments-restart"
                ? "将触发滚动更新，Pod 会按策略逐步重建。"
                : batchConfirm?.kind === "deployments-delete"
                  ? "删除后不可恢复。"
                  : batchConfirm?.kind === "configmaps-delete"
                    ? "删除后不可恢复；若被工作负载引用，相关应用可能启动失败或配置异常。"
                  : undefined
        }
        listCaption={batchConfirm?.failure}
        items={batchConfirm?.keys ?? []}
        variant={batchConfirm?.kind === "deployments-restart" ? "primary" : "danger"}
        busy={batchBusy}
        busyText="执行中…"
        onClose={() => {
          if (!batchBusy) setBatchConfirm(null);
        }}
        onConfirm={confirmBatchAction}
      />
      <ConfirmDialog
        open={!!actionConfirm && actionConfirm.clusterId === effectiveClusterId && canResourceWrite}
        clusterId={actionConfirm?.clusterId}
        title={actionConfirm?.title ?? ""}
        description={actionConfirm?.description}
        items={actionConfirm?.items ?? []}
        variant={actionConfirm?.variant ?? "danger"}
        requireReason
        onClose={() => setActionConfirm(null)}
        onConfirm={async (reason) => {
          const ac = actionConfirmRef.current;
          if (!ac) return;
          await ac.onConfirm(reason);
        }}
      />
      <header
        style={{
          flexShrink: 0,
          borderBottom: "1px solid var(--wl-border-subtle)",
          backgroundColor: "var(--wl-bg-elevated)",
          display: "flex",
          alignItems: "stretch",
          justifyContent: "space-between",
          position: "relative",
          zIndex: 2,
        }}
      >
        <div className="wl-product-brand" aria-label="云镜智能体">
          <CloudScopeLogo size={32} className="wl-product-brand__logo" />
          <span className="wl-product-brand__name">云镜智能体</span>
        </div>
        <div
          className="wl-header-tray"
          style={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            gap: 2,
            marginLeft: "auto",
            marginRight: 0,
            padding: "8px 12px",
          }}
        >
          <ThemeToggleButton />
          {isAdmin && (
            <>
              <button
                ref={accessMenuTriggerRef}
                type="button"
                className="wl-header-settings-action wl-header-settings-action--soft"
                title="权限配置"
                aria-label="权限配置"
                onClick={() => {
                  setAccessGearSpinning(true);
                  setAccessMenuOpen((o) => !o);
                }}
                onAnimationEnd={() => setAccessGearSpinning(false)}
                data-spinning={accessGearSpinning ? "true" : "false"}
              >
                <span className="wl-header-settings-action__icon wl-header-settings-action__icon--shield" aria-hidden>
                  <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 3l7 3v5c0 4.2-2.7 7.3-7 10-4.3-2.7-7-5.8-7-10V6l7-3z" />
                    <path d="M9.5 12l1.7 1.7 3.6-3.9" />
                  </svg>
                </span>
              </button>
              {accessMenuOpen && (
                <DropdownMenuPortal
                  onClose={() => setAccessMenuOpen(false)}
                  triggerRef={accessMenuTriggerRef}
                  align="right"
                  surfaceStyle={{ padding: 4, minWidth: 160 }}
                >
                  <button
                    type="button"
                    className="wl-menu-item wl-access-menu-item"
                    onClick={() => {
                      setAccessMenuOpen(false);
                      setAccessModalTab("users");
                      setAccessModalOpen(true);
                    }}
                    style={{
                      ...menuItemStyleForDropdown,
                      borderBottom: "1px solid var(--wl-border-subtle)",
                    }}
                  >
                    用户管理
                  </button>
                  {([
                    ["grants", "角色授权"],
                    ["groups", "作用域分组"],
                    ["audit", "审计记录"],
                  ] as const).map(([tab, label]) => (
                    <button
                      key={tab}
                      type="button"
                      className="wl-menu-item wl-access-menu-item"
                      onClick={() => {
                        setAccessMenuOpen(false);
                        setAccessModalTab(tab);
                        setAccessModalOpen(true);
                      }}
                      style={{
                        ...menuItemStyleForDropdown,
                        borderBottom: tab === "audit" ? "none" : "1px solid var(--wl-border-subtle)",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </DropdownMenuPortal>
              )}
              <button
                ref={platformMenuTriggerRef}
                type="button"
                className="wl-header-settings-action"
                title="平台配置"
                aria-label="平台配置"
                onClick={() => {
                  setPlatformGearSpinning(true);
                  setPlatformMenuOpen((o) => !o);
                }}
                onAnimationEnd={() => setPlatformGearSpinning(false)}
                data-spinning={platformGearSpinning ? "true" : "false"}
              >
                <span className="wl-header-settings-action__icon" aria-hidden>
                  <svg
                    width={18}
                    height={18}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 0 1 0 2.82 2 2 0 0 1-2.82 0l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 0 1-4 0v-.09a1.7 1.7 0 0 0-1.03-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 0 1-2.82 0 2 2 0 0 1 0-2.82l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 0 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.03 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 0 1 0-2.82 2 2 0 0 1 2.82 0l.06.06a1.7 1.7 0 0 0 1.87.34h0A1.7 1.7 0 0 0 10.03 3.1V3a2 2 0 0 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56h0a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 0 1 2.82 0 2 2 0 0 1 0 2.82l-.06.06a1.7 1.7 0 0 0-.34 1.87v0A1.7 1.7 0 0 0 20.97 10H21a2 2 0 0 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1z" />
                  </svg>
                </span>
              </button>
              {platformMenuOpen && (
                <DropdownMenuPortal
                  onClose={() => setPlatformMenuOpen(false)}
                  triggerRef={platformMenuTriggerRef}
                  align="right"
                  surfaceStyle={{ padding: 4, minWidth: 180 }}
                >
                  <button
                    type="button"
                    className="wl-menu-item"
                    onClick={() => {
                      setPlatformMenuOpen(false);
                      setConfigActiveTab("kubeconfig");
                      setConfigModalOpen(true);
                      setConfigError(null);
                      fetchConfig()
                        .then((c) => setConfigKubeconfigDir(c.kubeconfigDir))
                        .catch(() => setConfigKubeconfigDir(""));
                    }}
                    style={{
                      ...menuItemStyleForDropdown,
                      borderBottom: "1px solid var(--wl-border-subtle)",
                    }}
                  >
                    kubeconfig目录
                  </button>
                  <button
                    type="button"
                    className="wl-menu-item"
                    onClick={async () => {
                      setPlatformMenuOpen(false);
                      setConfigActiveTab("combos");
                      setConfigModalOpen(true);
                      setConfigError(null);
                      if (clusterCombos.length === 0) {
                        setClusterCombosLoading(true);
                      }
                      try {
                        const items = await fetchClusterCombos();
                        setClusterCombos(items);
                      } catch (e: any) {
                        setConfigError(e?.message || "加载作用域列表失败");
                      } finally {
                        setClusterCombosLoading(false);
                      }
                    }}
                    style={menuItemStyleForDropdown}
                  >
                    集群设置
                  </button>
                </DropdownMenuPortal>
              )}
            </>
          )}
          <UserMenu />
        </div>
      </header>

      <AdminAccessModal
        open={accessModalOpen}
        initialTab={accessModalTab}
        onClose={() => setAccessModalOpen(false)}
        clusterCombos={clusterCombos}
        clusters={clusters}
      />

      {configModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 100,
          }}
          onClick={() => !configSaving && setConfigModalOpen(false)}
        >
          <div
            style={{
              backgroundColor: "var(--wl-bg-elevated)",
              border: "1px solid var(--wl-border-sidebar)",
              borderRadius: 8,
              padding: 20,
              minWidth: 520,
              maxWidth: "90vw",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: "0 0 16px", fontSize: 16 }}>
              平台配置 · {configActiveTab === "kubeconfig" ? "kubeconfig 存放目录" : "集群作用域设置"}
            </h3>

            {configActiveTab === "kubeconfig" && (
              <>
                <label style={{ display: "block", fontSize: 13, color: "var(--wl-text-label)", marginBottom: 6 }}>
                  kubeconfig 存放目录（仅支持绝对路径）
                </label>
                <input
                  type="text"
                  value={configKubeconfigDir}
                  onChange={(e) => setConfigKubeconfigDir(e.target.value)}
                  placeholder="填写绝对路径，例如 /var/lib/cloudscope/kubeconfigs"
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "8px 12px",
                    borderRadius: 6,
                    border: "1px solid var(--wl-border-subtle)",
                    backgroundColor: "var(--wl-bg-table)",
                    color: "var(--wl-text-primary)",
                    fontSize: 13,
                    marginBottom: 12,
                  }}
                />
                {configError && (
                  <div style={{ color: "#f97373", fontSize: 13, marginBottom: 12 }}>{configError}</div>
                )}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => !configSaving && setConfigModalOpen(false)}
                    style={{
                      padding: "6px 14px",
                      borderRadius: 6,
                      border: "1px solid var(--wl-border-strong)",
                      backgroundColor: "transparent",
                      color: "var(--wl-text-primary)",
                      cursor: configSaving ? "not-allowed" : "pointer",
                      fontSize: 13,
                    }}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={configSaving}
                    onClick={() => {
                      const dir = configKubeconfigDir.trim();
                      if (!dir) {
                        setConfigError("请填写目录路径");
                        return;
                      }
                      if (!dir.startsWith("/")) {
                        setConfigError("仅支持绝对路径，请填写以 / 开头的完整路径");
                        return;
                      }
                      setConfigSaving(true);
                      setConfigError(null);
                      saveConfig(dir)
                        .then((data) => {
                          setClusters(data.items);
                          setConfigModalOpen(false);
                          setError(null);
                        })
                        .catch((err: any) => {
                          const msg = err?.response?.data?.error ?? err?.message ?? "保存失败";
                          setConfigError(msg);
                        })
                        .finally(() => setConfigSaving(false));
                    }}
                    style={{
                      padding: "6px 14px",
                      borderRadius: 6,
                      border: "1px solid var(--wl-border-strong)",
                      backgroundColor: "var(--wl-bg-control)",
                      color: "var(--wl-text-primary)",
                      cursor: configSaving ? "not-allowed" : "pointer",
                      fontSize: 13,
                    }}
                  >
                    {configSaving ? "保存中…" : "确定"}
                  </button>
                </div>
              </>
            )}

            {configActiveTab === "combos" && (
              <>
                <div style={{ marginBottom: 12, fontSize: 13, color: "var(--wl-text-label)" }}>
                  通过预设「集群 + 命名空间」作用域，简化主界面切换操作。
                </div>
                <div
                  style={{
                    borderRadius: 8,
                    border: "1px solid var(--wl-border-sidebar)",
                    padding: 12,
                    marginBottom: 12,
                    backgroundColor: "var(--wl-bg-table)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 13, color: "var(--wl-text-label)" }}>集群选择</span>
                    <div style={{ position: "relative" }}>
                      <button
                        ref={configClusterPickTriggerRef}
                        type="button"
                        onClick={() => setConfigClusterPickOpen((o) => !o)}
                        style={{
                          padding: "6px 10px",
                          borderRadius: 6,
                          border: "1px solid var(--wl-border-subtle)",
                          backgroundColor: "var(--wl-bg-elevated)",
                          color: "var(--wl-text-primary)",
                          fontSize: 13,
                          minWidth: 280,
                          maxWidth: 420,
                          textAlign: "left",
                          cursor: "pointer",
                        }}
                      >
                        {(() => {
                          if (!comboClusterId) return "请选择集群";
                          const c = clusters.find((cl) => cl.id === comboClusterId);
                          if (!c) return `集群 id：${comboClusterId}`;
                          const { left, right } = clusterOptionColumns(c);
                          return `${left} · ${right}`;
                        })()}
                      </button>
                      {configClusterPickOpen && (
                      <SearchableDropdownPanelPortal
                        onClose={() => setConfigClusterPickOpen(false)}
                        triggerRef={configClusterPickTriggerRef}
                        minWidthPx={360}
                        panelStyle={{ maxWidth: "min(92vw, 520px)" }}
                        repositionKey={`${configClusterSearchKeyword}:${configClusterPickFiltered.length}`}
                        autoFocusInputRef={configClusterSearchRef}
                        autoFocusSelectAllIfNonEmpty
                      >
                        <div style={WL_SEARCHABLE_DROPDOWN_SEARCH_MARGIN_STYLE}>
                          <ClearableSearchInput
                            ref={configClusterSearchRef}
                            value={configClusterSearchKeyword}
                            onChange={setConfigClusterSearchKeyword}
                            placeholder="搜索 kubeconfig 文件名 / 集群名"
                            style={{ width: "100%", boxSizing: "border-box" }}
                            inputStyle={WL_SEARCHABLE_DROPDOWN_INPUT_STYLE}
                          />
                        </div>
                        <div style={WL_SEARCHABLE_DROPDOWN_SCROLL_PORTAL_STYLE}>
                          {clusters.length === 0 && (
                            <div style={{ padding: 12, fontSize: 12, color: "var(--wl-text-label)" }}>
                              暂无集群，请先配置 kubeconfig 目录并刷新。
                            </div>
                          )}
                          {clusters.length > 0 &&
                            configClusterPickFiltered.length === 0 && (
                              <div style={{ padding: 12, fontSize: 12, color: "var(--wl-text-label)" }}>
                                无匹配的集群，请调整关键字或点击「刷新」更新列表。
                              </div>
                            )}
                          {configClusterPickFiltered.map((c, idx, arr) => {
                            const { left, right } = clusterOptionColumns(c);
                            return (
                              <SearchableDropdownTwoColumnRow
                                key={c.id}
                                left={left}
                                right={right}
                                selected={c.id === comboClusterId}
                                borderBottom={idx < arr.length - 1}
                                onClick={() => {
                                  setComboClusterId(c.id);
                                  setConfigClusterPickOpen(false);
                                }}
                              />
                            );
                          })}
                        </div>
                      </SearchableDropdownPanelPortal>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={reloadClusters}
                      disabled={reloading}
                      style={{
                        padding: "6px 10px",
                        borderRadius: 6,
                        border: "1px solid var(--wl-border-subtle)",
                        backgroundColor: reloading ? "var(--wl-bg-button-disabled)" : "var(--wl-bg-elevated)",
                        color: "var(--wl-text-primary)",
                        cursor: reloading ? "not-allowed" : "pointer",
                        fontSize: 13,
                      }}
                    >
                      {reloading ? "刷新中..." : "刷新"}
                    </button>
                    <span style={{ fontSize: 13, color: "var(--wl-text-label)" }}>命名空间</span>
                    <input
                      type="text"
                      value={comboNamespace}
                      onChange={(e) => setComboNamespace(e.target.value)}
                      placeholder="请填写命名空间"
                      style={{
                        padding: "6px 10px",
                        borderRadius: 6,
                        border: "1px solid var(--wl-border-subtle)",
                        backgroundColor: "var(--wl-bg-elevated)",
                        color: "var(--wl-text-primary)",
                        fontSize: 13,
                        minWidth: 180,
                      }}
                    />
                    <button
                      type="button"
                      disabled={!comboClusterId || !comboNamespace.trim()}
                      onClick={async () => {
                        if (!comboClusterId || !comboNamespace.trim()) return;
                        try {
                          const list = await addClusterCombo(comboClusterId, comboNamespace.trim(), "");
                          setClusterCombos(list);
                          setToastMessage("作用域已添加");
                          setComboNamespace("");
                        } catch (e: any) {
                          setConfigError(e?.response?.data?.error ?? e?.message ?? "添加作用域失败");
                        }
                      }}
                      style={{
                        padding: "6px 10px",
                        borderRadius: 6,
                        border: "1px solid var(--wl-border-strong)",
                        backgroundColor:
                          !comboClusterId || !comboNamespace.trim() ? "var(--wl-bg-table)" : "var(--wl-bg-control)",
                        color: "var(--wl-text-primary)",
                        cursor:
                          !comboClusterId || !comboNamespace.trim() ? "not-allowed" : "pointer",
                        fontSize: 13,
                      }}
                    >
                      添加
                    </button>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--wl-text-muted)" }}>
                    集群不存在或命名空间无权限时，可先通过“测试”按钮验证。
                  </div>
                </div>

                <div style={{ marginBottom: 8, display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                  <span style={{ fontSize: 13, color: "var(--wl-text-label)" }}>已添加作用域</span>
                  <ClearableSearchInput
                    value={comboSearchKeyword}
                    onChange={setComboSearchKeyword}
                    placeholder="搜索 kubeconfig 文件名 / 命名空间 / 别名 关键字"
                    style={{ minWidth: 220, flex: 1, maxWidth: 420 }}
                    inputStyle={{
                      padding: "4px 8px",
                      borderRadius: 6,
                      border: "1px solid var(--wl-border-subtle)",
                      backgroundColor: "var(--wl-bg-table)",
                      color: "var(--wl-text-primary)",
                      fontSize: 12,
                    }}
                  />
                </div>

                <div
                  style={{
                    maxHeight: 260,
                    overflow: "auto",
                    borderRadius: 6,
                    border: "1px solid var(--wl-border-subtle)",
                    backgroundColor: "var(--wl-bg-table)",
                  }}
                >
                  <table
                    style={{
                      width: "100%",
                      minWidth: 760,
                      tableLayout: "fixed",
                      borderCollapse: "collapse",
                      fontSize: 12,
                    }}
                  >
                    <colgroup>
                      <col style={{ width: 240 }} />
                      <col style={{ width: 128 }} />
                      <col style={{ width: 264 }} />
                      <col style={{ width: clusterComboActionColWidth }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th style={{ ...thStyle, position: "sticky", top: 0, backgroundColor: "var(--wl-bg-table)" }}>
                          集群 kubeconfig
                        </th>
                        <th style={{ ...thStyle, position: "sticky", top: 0, backgroundColor: "var(--wl-bg-table)" }}>
                          命名空间
                        </th>
                        <th style={{ ...thStyle, position: "sticky", top: 0, backgroundColor: "var(--wl-bg-table)" }}>
                          别名
                        </th>
                        <th style={{ ...clusterComboActionThStyle, position: "sticky", top: 0, backgroundColor: "var(--wl-bg-table)" }}>
                          操作
                        </th>
                      </tr>
                    </thead>
                    <tbody className="wl-table-body">
                      {clusterCombosLoading && clusterCombos.length === 0 && (
                        <tr className="wl-table-row">
                          <td colSpan={4} style={{ ...tdStyle, textAlign: "center" }}>
                            加载作用域中…
                          </td>
                        </tr>
                      )}
                      {clusterCombos
                          .filter((combo) => {
                            const k = comboSearchKeyword.trim().toLowerCase();
                            if (!k) return true;
                            const cluster = clusters.find((c) => c.id === combo.clusterId);
                            const fileName = cluster?.filePath.replace(/^.*[/\\]/, "") || "";
                            const text = [
                              cluster?.name,
                              fileName,
                              combo.namespace,
                              combo.alias,
                            ]
                              .join(" ")
                              .toLowerCase();
                            return text.includes(k);
                          })
                          .map((combo) => {
                            const cluster = clusters.find((c) => c.id === combo.clusterId);
                            const fileName = cluster?.filePath.replace(/^.*[/\\]/, "") || "";
                            const aliasDraft = comboAliasDrafts[combo.id] ?? combo.alias ?? "";
                            return (
                              <tr key={combo.id} className="wl-table-row">
                                <td style={tdStyle}>
                                  {cluster ? (
                                    <>
                                      <div style={clusterComboTextEllipsisStyle} title={cluster.name}>{cluster.name}</div>
                                      <div
                                        style={{ ...clusterComboTextEllipsisStyle, fontSize: 11, color: "var(--wl-text-muted)" }}
                                        title={fileName}
                                      >
                                        {fileName}
                                      </div>
                                    </>
                                  ) : (
                                    <span style={{ color: "#f97373" }}>集群未找到：{combo.clusterId}</span>
                                  )}
                                </td>
                                <td style={{ ...tdStyle, whiteSpace: "nowrap" }} title={combo.namespace}>{combo.namespace}</td>
                                <td style={clusterComboAliasCellStyle}>
                                  <div style={clusterComboAliasControlsStyle}>
                                    <input
                                      type="text"
                                      value={aliasDraft}
                                      onChange={(e) =>
                                        setComboAliasDrafts((prev) => ({
                                          ...prev,
                                          [combo.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="可选：为作用域起个别名"
                                      style={clusterComboAliasInputStyle}
                                    />
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          const list = await updateClusterComboAlias(combo.id, aliasDraft.trim());
                                          setClusterCombos(list);
                                          setToastMessage("别名已保存");
                                        } catch (e: any) {
                                          setConfigError(
                                            e?.response?.data?.error ?? e?.message ?? "保存别名失败",
                                          );
                                        }
                                      }}
                                      style={clusterComboAliasButtonStyle}
                                    >
                                      ✓
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          const list = await updateClusterComboAlias(combo.id, "");
                                          setClusterCombos(list);
                                          setComboAliasDrafts((prev) => {
                                            const next = { ...prev };
                                            delete next[combo.id];
                                            return next;
                                          });
                                          setToastMessage("别名已清除");
                                        } catch (e: any) {
                                          setConfigError(
                                            e?.response?.data?.error ?? e?.message ?? "清除别名失败",
                                          );
                                        }
                                      }}
                                      style={clusterComboAliasButtonStyle}
                                    >
                                      ✕
                                    </button>
                                  </div>
                                </td>
                                <td style={clusterComboActionTdStyle}>
                                  <div style={clusterComboActionButtonsStyle}>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          const res = await testClusterCombo(combo.id);
                                          if (res.ok) {
                                            setToastMessage("测试通过，作用域可用");
                                          } else {
                                            setToastMessage(
                                              `作用域不可用，请删除后重新添加：${res.error || ""}`,
                                            );
                                          }
                                        } catch (e: any) {
                                          setToastMessage(
                                            `作用域不可用，请删除后重新添加：${
                                              e?.response?.data?.error ?? e?.message ?? ""
                                            }`,
                                          );
                                        }
                                      }}
                                      style={clusterComboActionButtonStyle}
                                    >
                                      测试
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          const list = await deleteClusterComboApi(combo.id);
                                          setClusterCombos(list);
                                          setToastMessage("作用域已删除");
                                        } catch (e: any) {
                                          setToastMessage(
                                            `删除失败：${
                                              e?.response?.data?.error ?? e?.message ?? "未知错误"
                                            }`,
                                          );
                                        }
                                      }}
                                      style={clusterComboActionButtonStyle}
                                    >
                                      删除
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                      {!clusterCombosLoading && clusterCombos.length === 0 && (
                        <tr className="wl-table-row">
                          <td colSpan={4} style={{ ...tdStyle, textAlign: "center" }}>
                            暂未添加任何作用域
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {noAuthorizedScopes ? (
        <div style={{ display: "flex", flex: 1, minHeight: 0, overflow: "hidden" }}>
          <main
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              padding: 20,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--wl-text-primary)",
            }}
          >
            <div
              style={{
                width: 420,
                maxWidth: "92vw",
                padding: 20,
                borderRadius: 8,
                border: "1px solid var(--wl-border-sidebar)",
                background: "var(--wl-bg-elevated)",
                boxShadow: "var(--wl-shadow-modal)",
              }}
            >
              <div style={{ color: "var(--wl-text-heading)", fontSize: 16, fontWeight: 700, marginBottom: 8 }}>
                暂无授权作用域
              </div>
              <div style={{ color: "var(--wl-text-secondary)", fontSize: 13, lineHeight: 1.6 }}>
                当前账号还没有可操作的集群与命名空间作用域，请联系管理员授权后重新选择作用域。
              </div>
            </div>
          </main>
        </div>
      ) : (
      <>
      <div style={{ display: "flex", flex: 1, minHeight: 0, overflow: "hidden" }}>
        {/* 左侧边栏：全宽导航 + 右缘中部绝对定位凸耳把手；收起时仅窄槽+工作区底，无整列侧栏色条 */}
        <div
          className="wl-sidebar-rail"
          data-collapsed={sidebarCollapsed ? "true" : "false"}
        >
          <div className="wl-sidebar-rail__nav" aria-hidden={sidebarCollapsed}>
            <Sidebar currentView={currentView} onSelect={(view) => navigate(view, null)} edge="rail" />
          </div>
          <button
            type="button"
            className="wl-sidebar-grip"
            onClick={() => setSidebarCollapsed((v) => !v)}
            aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
          >
            <span className="wl-sidebar-grip__chevron" aria-hidden>
              {"<"}
            </span>
          </button>
        </div>

        <main
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            padding: 20,
            position: "relative",
            zIndex: 1,
            pointerEvents: "auto",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          {/* 顶部固定的“集群与命名空间”区 */}
          <div style={{ flexShrink: 0, marginBottom: 12 }}>
            <h2 style={{ fontSize: 16, margin: 0, marginBottom: 8 }}>集群与命名空间</h2>
            {loading && <div>加载中...</div>}
            {error &&
              !(currentView === "nodes" && nodesPermissionDenied) && (
                <div style={{ color: "#f97373", marginBottom: 8 }}>错误：{error}</div>
              )}
            {!loading && !error && clusters.length === 0 && (
              <div>未发现任何集群，请检查 kubeconfig 目录配置。</div>
            )}
            {!loading && clusters.length > 0 && (
              <>
                {/* 作用域选择：选中预设的「集群 + 命名空间」 */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "flex-start",
                    gap: 8,
                    marginBottom: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <span style={{ fontSize: 14, color: "var(--wl-text-label)" }}>作用域选择：</span>
                  <div style={{ position: "relative" }}>
                    <button
                      ref={clusterScopeTriggerRef}
                      type="button"
                      onClick={() => setClusterDropdownOpen((o) => !o)}
                      style={{
                        padding: "6px 12px",
                        borderRadius: 6,
                        border: "1px solid var(--wl-border-subtle)",
                        backgroundColor: "var(--wl-bg-elevated)",
                        color: "var(--wl-text-primary)",
                        fontSize: 13,
                        minWidth: 260,
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      {activeComboId
                        ? (() => {
                            const combo = clusterCombos.find((c) => c.id === activeComboId);
                            if (!combo) return "请选择作用域";
                            const cluster = clusters.find((cl) => cl.id === combo.clusterId);
                            const name = cluster?.name ?? combo.clusterId;
                            const ns = combo.namespace;
                            return combo.alias ? `${combo.alias}（${name} · ${ns}）` : `${name} · ${ns}`;
                          })()
                        : "请选择作用域"}
                    </button>
                    {clusterDropdownOpen && (
                    <SearchableDropdownPanelPortal
                      onClose={() => setClusterDropdownOpen(false)}
                      triggerRef={clusterScopeTriggerRef}
                      minWidthPx={320}
                      panelStyle={{ maxWidth: "min(92vw, 520px)" }}
                      repositionKey={`${clusterSearchKeyword}:${clusterComboDropdownFiltered.length}`}
                      autoFocusInputRef={clusterComboSearchRef}
                      autoFocusSelectAllIfNonEmpty
                    >
                      <div style={WL_SEARCHABLE_DROPDOWN_SEARCH_MARGIN_STYLE}>
                        <ClearableSearchInput
                          ref={clusterComboSearchRef}
                          value={clusterSearchKeyword}
                          onChange={setClusterSearchKeyword}
                          placeholder="搜索 kubeconfig 文件名 / 命名空间 / 作用域别名关键字"
                          style={{ width: "100%", boxSizing: "border-box" }}
                          inputStyle={WL_SEARCHABLE_DROPDOWN_INPUT_STYLE}
                        />
                      </div>
                      <div style={WL_SEARCHABLE_DROPDOWN_SCROLL_PORTAL_STYLE}>
                        {clusterCombos.length === 0 && (
                          <div style={{ padding: 12, fontSize: 12, color: "var(--wl-text-label)" }}>
                            暂未添加作用域，请先在右上角「平台配置 · 集群作用域设置」中添加。
                          </div>
                        )}
                        {clusterCombos.length > 0 && clusterComboDropdownFiltered.length === 0 && (
                          <div style={{ padding: 12, fontSize: 12, color: "var(--wl-text-label)" }}>
                            无匹配作用域，请调整关键字。
                          </div>
                        )}
                        {clusterComboDropdownFiltered.map((combo, idx, arr) => {
                          const cluster = clusters.find((c) => c.id === combo.clusterId);
                          const fileName = cluster
                            ? kubeconfigDisplayFileName(cluster.filePath)
                            : `集群未找到：${combo.clusterId}`;
                          const ns = combo.namespace;
                          const name = cluster?.name ?? combo.clusterId;
                          const right = combo.alias
                            ? `${combo.alias} · ${name} · ${ns}`
                            : `${name} · ${ns}`;
                          return (
                            <SearchableDropdownTwoColumnRow
                              key={combo.id}
                              left={fileName}
                              right={right}
                              selected={combo.id === activeComboId}
                              borderBottom={idx < arr.length - 1}
                              onClick={() => {
                                setActiveComboId(combo.id);
                                setClusterDropdownOpen(false);
                                setClusterSearchKeyword("");
                              }}
                            />
                          );
                        })}
                      </div>
                    </SearchableDropdownPanelPortal>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={applyClusterAndNamespace}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 6,
                      border: "1px solid var(--wl-border-strong)",
                      backgroundColor: "var(--wl-bg-control)",
                      color: "var(--wl-text-primary)",
                      cursor: !activeComboId ? "not-allowed" : "pointer",
                      fontSize: 13,
                    }}
                    title="点击后，选中的作用域才会真正生效"
                    disabled={!activeComboId}
                  >
                    应用
                  </button>
                  <button
                    type="button"
                    onClick={reloadClusters}
                    disabled={reloading}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 6,
                      border: "1px solid var(--wl-border-subtle)",
                      backgroundColor: reloading ? "var(--wl-bg-button-disabled)" : "var(--wl-bg-elevated)",
                      color: "var(--wl-text-primary)",
                      cursor: reloading ? "not-allowed" : "pointer",
                      fontSize: 13,
                    }}
                    title="当 kubeconfig 目录增删改后，点击手动刷新"
                  >
                    {reloading ? "刷新中..." : "刷新集群列表"}
                  </button>
                </div>

                <div style={{ fontSize: 12, color: "var(--wl-text-muted)", marginBottom: 12 }}>
                  集群与命名空间 · 当前：
                  {effectiveComboId
                    ? (() => {
                        const combo = clusterCombos.find((c) => c.id === effectiveComboId);
                        if (!combo) return "未应用";
                        const cluster = clusters.find((c) => c.id === combo.clusterId);
                        const name = cluster?.name ?? combo.clusterId;
                        const ns = combo.namespace;
                        return combo.alias ? `${combo.alias}（${name} · ${ns}）` : `${name} · ${ns}`;
                      })()
                    : "未应用"}
                  {" "}（仅点击「应用」后才生效）
                  {effectiveComboId && effectiveScopeAccessRole && (
                    <span
                      title={
                        isEffectiveScopeReadOnly
                          ? "只读角色可查看资源、Logs 与 YAML，但不能编辑、删除、重启、扩缩容或打开 Shell"
                          : "当前作用域允许读写操作，最终仍受 Kubernetes RBAC 限制"
                      }
                      style={{
                        display: "inline-flex",
                        marginLeft: 8,
                        padding: "2px 7px",
                        borderRadius: 999,
                        border: `1px solid ${isEffectiveScopeReadOnly ? "var(--wl-pill-info-border)" : "var(--wl-pill-success-border)"}`,
                        background: isEffectiveScopeReadOnly ? "var(--wl-pill-info-bg)" : "var(--wl-pill-success-bg)",
                        color: isEffectiveScopeReadOnly ? "var(--wl-pill-info-text)" : "var(--wl-pill-success-text)",
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    >
                      {scopeRoleLabel(effectiveScopeAccessRole)}
                    </span>
                  )}
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    marginBottom: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <h3 style={{ fontSize: 15, margin: 0 }}>
                      {viewTitle[currentView]}
                      {currentView !== "nodes" && (
                        effectiveNamespace && effectiveNamespace !== ""
                          ? ` · ${effectiveNamespace}`
                          : " · 所有命名空间"
                      )}{" "}
                      /{" "}
                      {visibleCount}
                    </h3>
                    {effectiveClusterId && <span role="status" style={{ fontSize: 12, color: "var(--wl-text-secondary)" }}>
                      {syncState === "实时同步" ? "● " : ""}{syncState}
                      {syncState === "正在重连" && lastSync && ` · 上次连接 ${new Date(lastSync).toLocaleTimeString()}`}
                    </span>}
                    {activeSort?.active && <ResourceJumpChip label="恢复默认排序" onClick={activeSort.reset} />}
                    {(currentView === "pods" ||
                      currentView === "deployments" ||
                      currentView === "statefulsets" ||
                      currentView === "ingresses" ||
                      currentView === "services" ||
                      currentView === "persistentvolumeclaims" ||
                      currentView === "configmaps" ||
                      currentView === "secrets" ||
                      currentView === "events" ||
                      currentView === "nodes") && (
                      <button
                        type="button"
                        onClick={() => {
                          setToastMessage("正在刷新列表...");
                          if (currentView === "pods") {
                            podsManualRefreshToastRef.current = true;
                            setSelectedPodKeys(new Set());
                            setPodsListNonce((n) => n + 1);
                          } else if (currentView === "deployments") {
                            deploymentsManualRefreshToastRef.current = true;
                            setSelectedDeploymentKeys(new Set());
                            setDeploymentsListNonce((n) => n + 1);
                          } else if (currentView === "statefulsets") {
                            statefulsetsManualRefreshToastRef.current = true;
                            setStatefulsetsListNonce((n) => n + 1);
                          } else if (currentView === "ingresses") {
                            ingressesManualRefreshToastRef.current = true;
                            setIngressesListNonce((n) => n + 1);
                            setPodsListNonce((n) => n + 1);
                          } else if (currentView === "services") {
                            servicesManualRefreshToastRef.current = true;
                            setServicesListNonce((n) => n + 1);
                          } else if (currentView === "persistentvolumeclaims") {
                            pvcsManualRefreshToastRef.current = true;
                            setPvcsListNonce((n) => n + 1);
                          } else if (currentView === "configmaps") {
                            configMapsManualRefreshToastRef.current = true;
                            setSelectedConfigMapKeys(new Set());
                            setConfigMapsListNonce((n) => n + 1);
                          } else if (currentView === "secrets") {
                            setSecretsListNonce((n) => n + 1);
                          } else if (currentView === "events") {
                            eventsManualRefreshToastRef.current = true;
                            setEventsListNonce((n) => n + 1);
                          } else if (currentView === "nodes") {
                            if (effectiveClusterId) {
                              clearResourceAccessDecision(effectiveClusterId, NODES_RESOURCE_KEY);
                            }
                            setNodesAccessDenied(false);
                            setNodesAccessTechnicalSummary(null);
                            nodesManualRefreshToastRef.current = true;
                            setNodesListNonce((n) => n + 1);
                          }
                        }}
                        style={{
                          padding: "4px 10px",
                          borderRadius: 6,
                          border: "1px solid var(--wl-border-strong)",
                          backgroundColor: "var(--wl-bg-control)",
                          color: "var(--wl-text-primary)",
                          cursor: "pointer",
                          fontSize: 12,
                        }}
                        title="仅重新拉取当前列表，不影响另一资源类型的缓存"
                      >
                        刷新列表
                      </button>
                    )}
                    {canResourceWrite && currentView === "pods" && selectedPodKeys.size > 0 && (
                      <div className="wl-bulk-action-bar">
                        <span>
                          已选 <span className="wl-bulk-action-bar__count">{selectedPodKeys.size}</span> 项
                          {podSelectedNotVisibleCount > 0 && (
                            <span className="wl-bulk-action-bar__hint">
                              {" "}
                              （其中 {podSelectedNotVisibleCount} 项当前未显示）
                            <ResourceJumpChip label="仅保留可见项" onClick={() => setSelectedPodKeys(
                                new Set([...selectedPodKeys].filter((key) => visiblePodKeysSet.has(key))),
                              )} />
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          className="wl-bulk-btn wl-bulk-btn--danger"
                          disabled={!effectiveClusterId}
                          onClick={() =>
                            openAuditedBatchConfirm({
                              kind: "pods-delete",
                              keys: [...selectedPodKeys].sort(),
                            })
                          }
                        >
                          删除
                        </button>
                        <button
                          type="button"
                          className="wl-bulk-btn wl-bulk-btn--danger"
                          disabled={!effectiveClusterId}
                          onClick={() => openForceDelete(pods.filter(({ metadata }) =>
                            selectedPodKeys.has(nsNameRowKey(metadata.namespace, metadata.name)),
                          ))}
                        >
                          强制删除
                        </button>
                        <button
                          type="button"
                          className="wl-bulk-btn wl-bulk-btn--ghost"
                          onClick={() => setSelectedPodKeys(new Set())}
                        >
                          取消选择
                        </button>
                      </div>
                    )}
                    {canResourceWrite && currentView === "deployments" && selectedDeploymentKeys.size > 0 && (
                      <div className="wl-bulk-action-bar">
                        <span>
                          已选 <span className="wl-bulk-action-bar__count">{selectedDeploymentKeys.size}</span> 项
                          {deploymentSelectedNotVisibleCount > 0 && (
                            <span className="wl-bulk-action-bar__hint">
                              {" "}
                              （其中 {deploymentSelectedNotVisibleCount} 项当前未显示）
                            <ResourceJumpChip label="仅保留可见项" onClick={() => setSelectedDeploymentKeys(
                                new Set([...selectedDeploymentKeys].filter((key) => visibleDeploymentKeysSet.has(key))),
                              )} />
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          className="wl-bulk-btn wl-bulk-btn--danger"
                          disabled={!effectiveClusterId}
                          onClick={() =>
                            openAuditedBatchConfirm({
                              kind: "deployments-delete",
                              keys: [...selectedDeploymentKeys].sort(),
                            })
                          }
                        >
                          删除
                        </button>
                        <button
                          type="button"
                          className="wl-bulk-btn wl-bulk-btn--secondary"
                          disabled={!effectiveClusterId}
                          onClick={() =>
                            openAuditedBatchConfirm({
                              kind: "deployments-restart",
                              keys: [...selectedDeploymentKeys].sort(),
                            })
                          }
                        >
                          重启
                        </button>
                        <button
                          type="button"
                          className="wl-bulk-btn wl-bulk-btn--danger"
                          disabled={!effectiveClusterId}
                          onClick={() => setBatchScaleKeys([...selectedDeploymentKeys].sort())}
                        >
                          副本缩放
                        </button>
                        <button
                          type="button"
                          className="wl-bulk-btn wl-bulk-btn--ghost"
                          onClick={() => setSelectedDeploymentKeys(new Set())}
                        >
                          取消选择
                        </button>
                      </div>
                    )}
                    {currentView === "configmaps" && selectedConfigMapKeys.size > 0 && (
                      <div className="wl-bulk-action-bar">
                        <span>
                          已选 <span className="wl-bulk-action-bar__count">{selectedConfigMapKeys.size}</span> 项
                          {configMapSelectedNotVisibleCount > 0 && (
                            <span className="wl-bulk-action-bar__hint">
                              {" "}
                              （其中 {configMapSelectedNotVisibleCount} 项当前未显示）
                            <ResourceJumpChip label="仅保留可见项" onClick={() => setSelectedConfigMapKeys(
                                new Set([...selectedConfigMapKeys].filter((key) => visibleConfigMapKeysSet.has(key))),
                              )} />
                            </span>
                          )}
                        </span>
                        {canResourceWrite && (
                        <button
                          type="button"
                          className="wl-bulk-btn wl-bulk-btn--danger"
                          disabled={!effectiveClusterId}
                          onClick={() =>
                            openAuditedBatchConfirm({
                              kind: "configmaps-delete",
                              keys: [...selectedConfigMapKeys].sort(),
                            })
                          }
                        >
                          删除
                        </button>
                        )}
                        <button
                          type="button"
                          className="wl-bulk-btn wl-bulk-btn--secondary"
                          disabled={!effectiveClusterId}
                          onClick={() => {
                            if (!effectiveClusterId) return;
                            const items = [...selectedConfigMapKeys].map((key) => parseNsNameRowKey(key));
                            exportConfigMapsYaml(effectiveClusterId, items)
                              .then((yaml) => {
                                const blob = new Blob([yaml], { type: "text/yaml;charset=utf-8" });
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement("a");
                                a.href = url;
                                a.download = `cloudscope-configmaps-${items.length}.yaml`;
                                document.body.appendChild(a);
                                a.click();
                                document.body.removeChild(a);
                                URL.revokeObjectURL(url);
                                setToastMessage(`已导出 ${items.length} 个 ConfigMap`);
                              })
                              .catch((err: any) => {
                                setToastMessage(err?.response?.data?.error ?? err?.message ?? "导出失败");
                              });
                          }}
                        >
                          导出 YAML
                        </button>
                        <button
                          type="button"
                          className="wl-bulk-btn wl-bulk-btn--ghost"
                          onClick={() => setSelectedConfigMapKeys(new Set())}
                        >
                          取消选择
                        </button>
                      </div>
                    )}
                    {applyingSelection && (
                      <span style={{ fontSize: 12, color: "#38bdf8" }}>
                        正在根据新的集群与命名空间加载资源…
                      </span>
                    )}
                    {!applyingSelection &&
                      (currentView === "pods" ||
                        currentView === "deployments" ||
                        currentView === "statefulsets" ||
                        currentView === "ingresses" ||
                        currentView === "services" ||
                        currentView === "persistentvolumeclaims" ||
                        currentView === "configmaps" ||
                        currentView === "events") &&
                      showServerClockSkewHint && (
                        <span
                          className="wl-list-inline-warn-accent"
                          title={`本地与服务端时间偏差约 ${Math.abs(serverClockSkewMs)}ms`}
                        >
                          <span aria-hidden style={{ fontSize: 13, lineHeight: 1 }}>
                            ⏱
                          </span>
                          本地时间与集群时间存在偏差，Age 已按服务端时间校准
                        </span>
                      )}
                    {!applyingSelection && currentView === "pods" && hasNonHealthyPods && (
                      <span className="wl-list-inline-alert">
                        <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>
                          ⚠
                        </span>
                        当前范围内存在非“健康”状态的 Pod，可按状态标签排序快速定位。
                      </span>
                    )}
                    {!applyingSelection && currentView === "statefulsets" && hasNonHealthyStatefulSets && (
                      <span className="wl-list-inline-alert">
                        <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>
                          ⚠
                        </span>
                        当前范围内存在异常 StatefulSet，请重点关注实例健康状态与存储情况。
                      </span>
                    )}
                    {!applyingSelection && currentView === "ingresses" && hasNonHealthyIngresses && (
                      <span className="wl-list-inline-alert">
                        <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>
                          ⚠
                        </span>
                        当前范围内存在非健康 Ingress，可按「状态」列排序；展开行查看规则与后端，并可跳转 Service / Pods。
                      </span>
                    )}
                    {!applyingSelection && currentView === "events" && hasWarningEvents && (
                      <span className="wl-list-inline-alert">
                        <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>
                          ⚠
                        </span>
                        当前范围内存在 Warning 事件，已按「Warning 优先、最近发生优先」排序；可点击关联对象跳转排障。
                      </span>
                    )}
                    {!applyingSelection && currentView === "persistentvolumeclaims" && hasRiskyPvcs && (
                      <span className="wl-list-inline-alert">
                        <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>
                          ⚠
                        </span>
                        当前范围内存在未就绪或异常的 PVC，可按「状态」排序后点击 Name 打开 Describe 核对绑定与关联 Pod。
                      </span>
                    )}
                    {!applyingSelection && currentView === "configmaps" && hasRiskyConfigMaps && (
                      <span className="wl-list-inline-alert">
                        <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>
                          ⚠
                        </span>
                        当前范围内存在未引用、空配置、超大或疑似敏感 ConfigMap，可按「风险」排序并点击 Name 查看影响范围。
                      </span>
                    )}
                    {!applyingSelection && currentView === "services" && hasRiskyServices && (
                      <span className="wl-list-inline-alert">
                        <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>
                          ⚠
                        </span>
                        当前范围内存在警告或严重级 Service，请查看 Endpoints/状态列并展开核对端口与后端。
                      </span>
                    )}
                  </div>
                  {trail.map((entry, index) => (
                    <ResourceJumpChip key={index} label={`← ${viewTitle[entry.view]}`} title="返回排障位置" onClick={() => returnTo(index)} />
                  ))}
                  {exactTarget && <ResourceJumpChip label={`定位：${exactTarget.namespace}/${exactTarget.name} ×`}
                    title="清除精确定位" onClick={() => setExactTarget(null)} />}
                  {currentView === "pods" && podFilter && (
                    <button
                      type="button"
                      style={{ color: "var(--wl-text-primary)", background: "var(--wl-bg-elevated)", border: "1px solid var(--wl-border-subtle)", borderRadius: 6, cursor: "pointer", overflowWrap: "anywhere" }}
                      title="清除关联筛选"
                      onClick={() => setPodFilter(null)}
                    >
                      {"ownerUids" in podFilter ? podFilter.workload : "Service"}：{podFilter.namespace}/{"ownerUids" in podFilter ? podFilter.name : podFilter.serviceName} ×
                    </button>
                  )}
                  <ClearableSearchInput
                    value={nameFilter}
                    onChange={setNameFilter}
                    placeholder={
                      currentView === "ingresses"
                        ? "按 Name / Host 关键字过滤"
                        : currentView === "services"
                          ? "按 Service 名称过滤"
                            : currentView === "persistentvolumeclaims"
                            ? "按 PVC 名称过滤"
                            : currentView === "configmaps"
                              ? "按 Name / Namespace / Key / 风险过滤"
                            : currentView === "events"
                              ? "按 Reason / Message / 关联对象过滤"
                              : currentView === "nodes"
                              ? "按 Node 名称过滤"
                              : "按 Name 关键字过滤"
                    }
                    style={{ minWidth: 160 }}
                    inputStyle={{
                      padding: "4px 8px",
                      borderRadius: 6,
                      border: "1px solid var(--wl-border-subtle)",
                      backgroundColor: "var(--wl-bg-table)",
                      color: "var(--wl-text-primary)",
                      fontSize: 12,
                    }}
                  />
                </div>
              </>
            )}
          </div>

          {visibleTasks.length > 0 && <OperationProgress tasks={visibleTasks}
            rows={operationRows} synced={syncState === "实时同步"}
            clear={() => setOperations(prev => prev.filter(task => taskView(task) !== currentView))}
            locate={task => navigate(currentView, { name: task.name, namespace: task.namespace, uid: task.uid })} />}
          {exactTarget && syncState === "实时同步" && !applyingSelection &&
            !locate(targetRows, exactTarget).length && (
              <div className="wl-context">
                {exactTarget.uid && locate(targetRows, { ...exactTarget, uid: undefined }).length
                  ? <>原实例已被替换。<ResourceJumpChip label="查看当前同名资源" onClick={() => setExactTarget({ ...exactTarget, uid: undefined })} /></>
                  : "当前列表未找到目标资源，可能已删除。"}
              </div>
            )}
          <div ref={listPane}
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              overflowX: "auto",
            }}
          >
            {!loading && clusters.length > 0 && activeClusterId && (
              syncState.includes("权限") ? (
                <ResourceAccessDeniedState resourceLabel={currentView} description="请联系管理员核对当前作用域的列表和订阅权限，授权后刷新列表。" />
              ) : emptyFilter ? (
                <div className="wl-context">
                  未找到匹配资源
                  <ResourceJumpChip label="清除筛选" onClick={() => { setNameFilter(""); setPodFilter(null); }} />
                </div>
              ) : currentView === "pods" ? (
                <>
                  {!pods.length && !exactTarget && syncState === "实时同步" && <div className="wl-context">当前作用域暂无 Pod</div>}
                  <table
                    style={{
                      width: podTableTotalWidth,
                      minWidth: "100%",
                      borderCollapse: "collapse",
                      backgroundColor: "var(--wl-bg-table)",
                      tableLayout: "fixed",
                    }}
                  >
                    <colgroup>
                      <col style={{ width: LIST_SELECT_COL_WIDTH }} />
                      {POD_COLUMN_KEYS.map((key) => (
                        <col key={key} style={{ width: podColumnWidths[key] ?? POD_COLUMN_DEFAULTS[key] }} />
                      ))}
                    </colgroup>
                    <thead>
                      <tr>
                        <SelectionHeaderCell thBase={thStyle} width={LIST_SELECT_COL_WIDTH}>
                          <input
                            disabled={!canResourceWrite}
                            style={{ visibility: canResourceWrite ? "visible" : "hidden" }}
                            ref={podTableHeaderSelectRef}
                            type="checkbox"
                            aria-label="全选当前可见 Pod"
                            onChange={() => {
                              const vis = sortedPods.map((p) =>
                                nsNameRowKey(p.metadata.namespace, p.metadata.name),
                              );
                              setSelectedPodKeys((prev) => {
                                const next = new Set(prev);
                                const allOn = vis.length > 0 && vis.every((k) => next.has(k));
                                if (allOn) vis.forEach((k) => next.delete(k));
                                else vis.forEach((k) => next.add(k));
                                return next;
                              });
                            }}
                          />
                        </SelectionHeaderCell>
                        {(
                          ["Name", "Namespace", "Node", "存活时间", "状态标签", "Status", "Restarts", "容器数", "操作"] as const
                        ).map((label, i) => {
                          const key = POD_COLUMN_KEYS[i];
                          const w = podColumnWidths[key] ?? POD_COLUMN_DEFAULTS[key];
                          return (
                            <ResizableTh
                              key={key}
                              label={label}
                              sortTrailing={
                                isPodSortableColumnKey(key) ? (
                                  <ResourceSortArrows
                                    activeDirection={podsListSort?.key === key ? podsListSort.direction : null}
                                    onPickAsc={() => setPodsListSort({ key, direction: "asc" })}
                                    onPickDesc={() => setPodsListSort({ key, direction: "desc" })}
                                  />
                                ) : undefined
                              }
                              width={w}
                              thBase={thStyle}
                              onResizeStart={beginResizePod(key)}
                            />
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody className="wl-table-body">
                      {sortedPods.map((p) => {
                        const { text: statusText, restarts } = getPodStatusInfo(p);
                        const node = p.spec?.nodeName ?? "-";
                        const age = formatAgeFromMetadata(p.metadata, listAgeNow);
                        if (
                          typeof localStorage !== "undefined" &&
                          localStorage.getItem("weblens_debug_pod_age") === "1"
                        ) {
                          const u = p.metadata.uid;
                          if (u && !loggedPodAgeRowByUid.has(u)) {
                            loggedPodAgeRowByUid.add(u);
                            // eslint-disable-next-line no-console
                            console.debug("[weblens pod row first render]", {
                              name: p.metadata.name,
                              uid: u,
                              eventHint: "pods-table",
                              creationTimestamp: readCreationTimestampFromMetadata(p.metadata),
                              ageLabel: age,
                            });
                          }
                        }
                        const containerCount = getPodContainerNames(p).length;
                        const menuKey = `${p.metadata.namespace}/${p.metadata.name}`;
                        const containers = getPodContainerNames(p);
                        const isMenuOpen = podMenuOpenKey === menuKey;
                        const baseCellStyle: React.CSSProperties = {
                          ...tdStyle,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          maxWidth: 0,
                        };
                        const baseCellNoWrap: React.CSSProperties = baseCellStyle;

                        const healthLabel = p.healthLabel || "健康";
                        const reasonsText = (p.healthReasons || []).join("；");
                        const podRowSelectKey = nsNameRowKey(p.metadata.namespace, p.metadata.name);
                          return (
                          <tr
                            key={p.metadata.uid}
                            className={`wl-table-row${
                              podsSortMoveHighlight.has(p.metadata.uid) ? " wl-row-sort-position-changed" : ""
                            }${isMenuOpen ? " wl-table-row--menu-open" : ""}`}
                          >
                            <td
                              style={{ ...tdStyle, width: LIST_SELECT_COL_WIDTH, textAlign: "center" }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                disabled={!canResourceWrite}
                                style={{ visibility: canResourceWrite ? "visible" : "hidden" }}
                                type="checkbox"
                                checked={selectedPodKeys.has(podRowSelectKey)}
                                aria-label={`选择 Pod ${podRowSelectKey}`}
                                onChange={(e) => {
                                  e.stopPropagation();
                                  const on = e.target.checked;
                                  setSelectedPodKeys((prev) => {
                                    const next = new Set(prev);
                                    if (on) next.add(podRowSelectKey);
                                    else next.delete(podRowSelectKey);
                                    return next;
                                  });
                                }}
                              />
                            </td>
                            <td style={baseCellNoWrap} title={p.metadata.name}>
                              <span className="wl-table-hover-copy">
                                <span className="wl-table-hover-copy__main">
                                  <button
                                    type="button"
                                    className="wl-table-hover-copy__truncate"
                                    onClick={() => openDescribeForPod(p)}
                                    style={{
                                      padding: 0,
                                      margin: 0,
                                      border: "none",
                                      background: "none",
                                      color: "inherit",
                                      cursor: "pointer",
                                    }}
                                  >
                                    {p.metadata.name}
                                  </button>
                                </span>
                                <button
                                  type="button"
                                  className="wl-table-hover-copy__btn"
                                  onClick={() => copyName(p.metadata.name)}
                                  title="复制 Pod 名称"
                                  aria-label={`复制 Pod 名称：${p.metadata.name}`}
                                >
                                  <CopyIcon />
                                </button>
                              </span>
                            </td>
                            <td style={baseCellNoWrap} title={p.metadata.namespace}>{p.metadata.namespace}</td>
                            <td style={baseCellNoWrap} title={node}>{node}</td>
                            <td style={baseCellNoWrap} title={age}>{age}</td>
                            <td style={baseCellNoWrap}>
                              <PodHealthPill label={healthLabel} title={reasonsText || undefined} />
                            </td>
                            <td style={baseCellNoWrap}>
                              <PodListStatusPill text={statusText} />
                            </td>
                            <td style={baseCellNoWrap}>{restarts}</td>
                            <td style={baseCellNoWrap}>{containerCount}</td>
                            <td style={{ ...tdStyle, overflow: "visible" }}>
                              <div style={{ position: "relative" }}>
                                <button
                                  ref={isMenuOpen ? podMenuTriggerRef : undefined}
                                  type="button"
                                  className="wl-table-menu-trigger"
                                  onClick={() =>
                                    setPodMenuOpenKey((k) =>
                                      k === `${p.metadata.namespace}/${p.metadata.name}`
                                        ? null
                                        : `${p.metadata.namespace}/${p.metadata.name}`,
                                    )
                                  }
                                  style={{
                                    width: 28,
                                    height: 28,
                                    borderRadius: "50%",
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    fontSize: 16,
                                    lineHeight: 1,
                                  }}
                                  title="操作"
                                >
                                  ⋮
                                </button>
                                {isMenuOpen && (
                                <DropdownMenuPortal
                                  onClose={() => {
                                    setPodMenuOpenKey(null);
                                    setPodMenuSubmenu(null);
                                  }}
                                  triggerRef={podMenuTriggerRef}
                                  align="right"
                                  repositionKey={podMenuSubmenu ?? ""}
                                  surfaceStyle={{
                                    padding: "4px 0",
                                    display: "flex",
                                    minWidth: 140,
                                  }}
                                >
                                  <div style={{ padding: "4px 0", borderRight: podMenuSubmenu ? "1px solid var(--wl-border-strong)" : undefined }}>
                                    <button
                                      type="button"
                                      onClick={() => setPodMenuSubmenu((s) => (s === "shell" ? null : "shell"))}
                                      className={`wl-menu-item${podMenuSubmenu === "shell" ? " is-active" : ""}`}
                                      style={{
                                        ...menuItemStyleForDropdown,
                                        display: canPodExec ? "flex" : "none",
                                        alignItems: "center",
                                        justifyContent: "space-between",
                                        width: "100%",
                                      }}
                                    >
                                      <span><span style={{ marginRight: 8 }}>⌘</span> Shell</span>
                                      <span style={{ fontSize: 10 }}>▸</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setPodMenuSubmenu((s) => (s === "logs" ? null : "logs"))}
                                      className={`wl-menu-item${podMenuSubmenu === "logs" ? " is-active" : ""}`}
                                      style={{
                                        ...menuItemStyleForDropdown,
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "space-between",
                                        width: "100%",
                                      }}
                                    >
                                      <span><span style={{ marginRight: 8 }}>≡</span> Logs</span>
                                      <span style={{ fontSize: 10 }}>▸</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openEditTab(p)}
                                      className="wl-menu-item"
                                      style={menuItemStyleForDropdown}
                                    >
                                      <span style={{ marginRight: 8 }}>✎</span> {canResourceWrite ? "Edit" : "View YAML"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPodMenuOpenKey(null);
                                        setPodMenuSubmenu(null);
                                        if (!effectiveClusterId) return;
                                        const ns = p.metadata.namespace;
                                        const name = p.metadata.name;
                                        openAuditedActionConfirm({
                                          title: "确认删除 1 个 Pod？",
                                          description: "删除后 Pod 将终止并从集群移除。",
                                          items: [`${ns}/${name}`],
                                          variant: "danger",
                                          onConfirm: async (auditReason) => {
                                            try {
                                              await deletePod(effectiveClusterId, ns, name, auditReason);
                                              trackOperation({ ...p.metadata, action: "删除", started: Date.now() });
                                              trackUsage({
                                                event: "delete_pod",
                                                resource: "pod",
                                                target: `${ns}/${name}`,
                                                ...usageScopeFields(),
                                              });
                                              setError(null);
                                            } catch (err: any) {
                                              setError(err?.response?.data?.error ?? err?.message ?? "删除失败");
                                              throw err;
                                            }
                                          },
                                        });
                                      }}
                                      className="wl-menu-item wl-menu-item-danger"
                                      style={{
                                        ...menuItemStyleForDropdown,
                                        display: canResourceWrite ? undefined : "none",
                                      }}
                                    >
                                      <span style={{ marginRight: 8 }}>🗑</span> Delete
                                    </button>
                                    {canResourceWrite && (
                                      <button
                                        type="button"
                                        className="wl-menu-item wl-menu-item-danger"
                                        style={menuItemStyleForDropdown}
                                        onClick={() => openForceDelete([p])}
                                      >
                                        <span style={{ marginRight: 8 }}>🗑</span> Force Delete
                                      </button>
                                    )}
                                  </div>
                                  {podMenuSubmenu && (podMenuSubmenu !== "shell" || canPodExec) && (
                                    <div style={{ minWidth: 100, padding: "4px 0" }}>
                                      {containers.map((c) => (
                                        <button
                                          key={c}
                                          type="button"
                                          onClick={() => openPanelTab(podMenuSubmenu, p, c)}
                                          className="wl-menu-item"
                                          style={menuItemStyleForDropdown}
                                        >
                                          {c}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </DropdownMenuPortal>
                                )}
                              </div>
                            </td>
                          </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </>
              ) : currentView === "deployments" ? (
                <>
                  <table
                    style={{
                      width: deployTableTotalWidth,
                      minWidth: "100%",
                      borderCollapse: "collapse",
                      backgroundColor: "var(--wl-bg-table)",
                      tableLayout: "fixed",
                    }}
                  >
                    <colgroup>
                      <col style={{ width: LIST_SELECT_COL_WIDTH }} />
                      {DEPLOY_COLUMN_KEYS.map((k) => (
                        <col key={k} style={{ width: deployColumnWidths[k] ?? DEPLOY_COLUMN_DEFAULTS[k] }} />
                      ))}
                    </colgroup>
                    <thead>
                      <tr>
                        <SelectionHeaderCell thBase={thStyle} width={LIST_SELECT_COL_WIDTH}>
                          <input
                            disabled={!canResourceWrite}
                            style={{ visibility: canResourceWrite ? "visible" : "hidden" }}
                            ref={deployTableHeaderSelectRef}
                            type="checkbox"
                            aria-label="全选当前可见 Deployment"
                            onChange={() => {
                              const vis = sortedDeployments.map((raw) => {
                                const d = raw as DeploymentRow;
                                return nsNameRowKey(d.metadata.namespace ?? "", d.metadata.name);
                              });
                              setSelectedDeploymentKeys((prev) => {
                                const next = new Set(prev);
                                const allOn = vis.length > 0 && vis.every((k) => next.has(k));
                                if (allOn) vis.forEach((k) => next.delete(k));
                                else vis.forEach((k) => next.add(k));
                                return next;
                              });
                            }}
                          />
                        </SelectionHeaderCell>
                        {(
                          [
                            { label: "Name", key: "name" as const },
                            { label: "Namespace", key: "namespace" as const },
                            { label: "Pods", key: "pods" as const },
                            { label: "Replicas", key: "replicas" as const },
                            { label: "存活时间", key: "age" as const },
                            { label: "Conditions", key: "conditions" as const },
                            { label: "操作", key: "actions" as const },
                          ] as const
                        ).map(({ label, key }) => (
                          <ResizableTh
                            key={key}
                            label={label}
                            sortTrailing={
                              isDeploymentSortableColumnKey(key) ? (
                                <ResourceSortArrows
                                  activeDirection={
                                    deploymentsListSort?.key === key ? deploymentsListSort.direction : null
                                  }
                                  onPickAsc={() => setDeploymentsListSort({ key, direction: "asc" })}
                                  onPickDesc={() => setDeploymentsListSort({ key, direction: "desc" })}
                                />
                              ) : undefined
                            }
                            width={deployColumnWidths[key] ?? DEPLOY_COLUMN_DEFAULTS[key]}
                            thBase={thStyle}
                            onResizeStart={beginResizeDeploy(key)}
                          />
                        ))}
                      </tr>
                    </thead>
                    <tbody className="wl-table-body">
                      {deploymentLoading && deploymentItems.length === 0 && (
                        <tr className="wl-table-row">
                          <td colSpan={8} style={{ ...tdStyle, textAlign: "center", color: "var(--wl-text-secondary)" }}>
                            加载中…
                          </td>
                        </tr>
                      )}
                      {!deploymentLoading && sortedDeployments.length === 0 && (
                        <tr className="wl-table-row">
                          <td colSpan={8} style={{ ...tdStyle, textAlign: "center", color: "var(--wl-text-secondary)" }}>
                            暂无 Deployment
                          </td>
                        </tr>
                      )}
                      {sortedDeployments.map((raw) => {
                        const d = raw as DeploymentRow;
                        const menuKey = `${d.metadata.namespace ?? ""}/${d.metadata.name}`;
                        const deploySortRowId = deploymentTableSortRowId(d);
                        const isMenuOpen = deploymentMenuOpenKey === menuKey;
                        const rowBusy = deploymentRowBusyKey === menuKey;
                        const baseCell: React.CSSProperties = {
                          ...tdStyle,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          maxWidth: 0,
                        };
                        const age = formatAgeFromMetadata(d.metadata, listAgeNow);
                        const ns = d.metadata.namespace ?? "";
                        const dname = d.metadata.name;
                        const deployRowSelectKey = nsNameRowKey(ns, dname);
                        return (
                          <tr
                            key={(d.metadata.uid as string) || menuKey}
                            className={`wl-table-row${
                              deploymentsSortMoveHighlight.has(deploySortRowId)
                                ? " wl-row-sort-position-changed"
                                : ""
                            }${isMenuOpen ? " wl-table-row--menu-open" : ""}`}
                          >
                            <td
                              style={{ ...tdStyle, width: LIST_SELECT_COL_WIDTH, textAlign: "center" }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                disabled={!canResourceWrite}
                                style={{ visibility: canResourceWrite ? "visible" : "hidden" }}
                                type="checkbox"
                                checked={selectedDeploymentKeys.has(deployRowSelectKey)}
                                aria-label={`选择 Deployment ${deployRowSelectKey}`}
                                onChange={(e) => {
                                  e.stopPropagation();
                                  const on = e.target.checked;
                                  setSelectedDeploymentKeys((prev) => {
                                    const next = new Set(prev);
                                    if (on) next.add(deployRowSelectKey);
                                    else next.delete(deployRowSelectKey);
                                    return next;
                                  });
                                }}
                              />
                            </td>
                            <td style={baseCell} title={d.metadata.name}>
                              <span className="wl-table-hover-copy">
                                <span className="wl-table-hover-copy__main">
                                  <button
                                    type="button"
                                    className="wl-table-hover-copy__truncate"
                                    onClick={() => openDescribeForDeployment(d)}
                                    style={{
                                      padding: 0,
                                      margin: 0,
                                      border: "none",
                                      background: "none",
                                      color: "inherit",
                                      cursor: "pointer",
                                    }}
                                  >
                                    {d.metadata.name}
                                  </button>
                                </span>
                                <button
                                  type="button"
                                  className="wl-table-hover-copy__btn"
                                  onClick={() => copyName(d.metadata.name)}
                                  title="复制 Deployment 名称"
                                  aria-label={`复制 Deployment 名称：${d.metadata.name}`}
                                >
                                  <CopyIcon />
                                </button>
                              </span>
                            </td>
                            <td style={baseCell} title={d.metadata.namespace}>
                              {d.metadata.namespace ?? "-"}
                            </td>
                            <td style={baseCell} title={deploymentPodsColumn(d)}>
                              {deploymentPodsColumn(d)}
                            </td>
                            <td style={baseCell} title={deploymentReplicasColumn(d)}>
                              {deploymentReplicasColumn(d)}
                            </td>
                            <td style={baseCell} title={age}>
                              {age}
                            </td>
                            <td style={{ ...tdStyle, overflow: "hidden" }}>
                              <DeploymentConditionsCell d={d} />
                            </td>
                            <td style={{ ...tdStyle, overflow: "visible" }}>
                              <div style={{ position: "relative" }}>
                                <button
                                  ref={isMenuOpen ? deploymentMenuTriggerRef : undefined}
                                  type="button"
                                  className="wl-table-menu-trigger"
                                  disabled={rowBusy || !effectiveClusterId}
                                  onClick={() =>
                                    setDeploymentMenuOpenKey((k) => (k === menuKey ? null : menuKey))
                                  }
                                  style={{
                                    width: 28,
                                    height: 28,
                                    borderRadius: "50%",
                                    cursor: rowBusy ? "not-allowed" : "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    fontSize: 16,
                                    lineHeight: 1,
                                    opacity: rowBusy ? 0.5 : 1,
                                  }}
                                  title="操作"
                                >
                                  ⋮
                                </button>
                                {isMenuOpen && (
                                <DropdownMenuPortal
                                  onClose={() => setDeploymentMenuOpenKey(null)}
                                  triggerRef={deploymentMenuTriggerRef}
                                  align="right"
                                  surfaceStyle={{ padding: "4px 0", minWidth: 160 }}
                                >
                                  <button
                                    type="button"
                                    className="wl-menu-item"
                                    style={{
                                      ...menuItemStyleForDropdown,
                                      display: canResourceWrite ? undefined : "none",
                                    }}
                                    disabled={rowBusy}
                                    onClick={() => {
                                      setDeploymentMenuOpenKey(null);
                                      setConfirmZero(false);
                                      setDeployScaleInput(String(d.spec?.replicas ?? 0));
                                      if (!effectiveClusterId) return;
                                      setDeployScaleModal({
                                        clusterId: effectiveClusterId,
                                        namespace: ns,
                                        name: dname,
                                        current: d.spec?.replicas ?? 0,
                                        resource: "deployment",
                                        auditReason: "",
                                      });
                                    }}
                                  >
                                    <span style={{ marginRight: 8 }}>⇅</span> Scale
                                  </button>
                                  <button
                                    type="button"
                                    className="wl-menu-item"
                                    style={{
                                      ...menuItemStyleForDropdown,
                                      display: canResourceWrite ? undefined : "none",
                                    }}
                                    disabled={rowBusy || !effectiveClusterId}
                                    onClick={() => {
                                      setDeploymentMenuOpenKey(null);
                                      if (!effectiveClusterId) return;
                                      openAuditedActionConfirm({
                                        title: "确认重启 1 个 Deployment？",
                                        description: "将触发滚动更新，Pod 会按策略逐步重建。",
                                        items: [`${ns}/${dname}`],
                                        variant: "primary",
                                        onConfirm: async (auditReason) => {
                                          setDeploymentRowBusyKey(menuKey);
                                          try {
                                            const data = await restartDeployment(effectiveClusterId, ns, dname, auditReason);
                                            trackOperation(deploymentOperation("重启", data));
                                            trackUsage({
                                              event: "restart_deployment",
                                              resource: "deployment",
                                              target: `${ns}/${dname}`,
                                              ...usageScopeFields(),
                                            });
                                            if (isCurrentScope()) setDeploymentItems((prev) => mergeDeploymentIntoList(prev, data));
                                            setToastMessage("已触发重启");
                                            setError(null);
                                          } catch (err: any) {
                                            setToastMessage(
                                              err?.response?.data?.error ?? err?.message ?? "重启失败",
                                            );
                                            throw err;
                                          } finally {
                                            setDeploymentRowBusyKey(null);
                                          }
                                        },
                                      });
                                    }}
                                  >
                                    <span style={{ marginRight: 8 }}>↻</span> Restart
                                  </button>
                                  <button
                                    type="button"
                                    className="wl-menu-item"
                                    style={menuItemStyleForDropdown}
                                    disabled={rowBusy}
                                    onClick={() => openEditDeploymentTab(d)}
                                  >
                                    <span style={{ marginRight: 8 }}>✎</span> {canResourceWrite ? "Edit" : "View YAML"}
                                  </button>
                                  <button
                                    type="button"
                                    className="wl-menu-item wl-menu-item-danger"
                                    style={{
                                      ...menuItemStyleForDropdown,
                                      display: canResourceWrite ? undefined : "none",
                                    }}
                                    disabled={rowBusy || !effectiveClusterId}
                                    onClick={() => {
                                      setDeploymentMenuOpenKey(null);
                                      if (!effectiveClusterId) return;
                                      openAuditedActionConfirm({
                                        title: "确认删除 1 个 Deployment？",
                                        description: "删除后不可恢复。",
                                        items: [`${ns}/${dname}`],
                                        variant: "danger",
                                        onConfirm: async (auditReason) => {
                                          setDeploymentRowBusyKey(menuKey);
                                          try {
                                            await deleteDeployment(effectiveClusterId, ns, dname, auditReason);
                                            trackUsage({
                                              event: "delete_deployment",
                                              resource: "deployment",
                                              target: `${ns}/${dname}`,
                                              ...usageScopeFields(),
                                            });
                                            setDeploymentItems((prev) =>
                                              prev.filter(
                                                (it) =>
                                                  !(
                                                    it.metadata?.name === dname &&
                                                    (it.metadata?.namespace ?? "") === ns
                                                  ),
                                              ),
                                            );
                                            setToastMessage("已删除 Deployment");
                                            setError(null);
                                          } catch (err: any) {
                                            setToastMessage(
                                              err?.response?.data?.error ?? err?.message ?? "删除失败",
                                            );
                                            throw err;
                                          } finally {
                                            setDeploymentRowBusyKey(null);
                                          }
                                        },
                                      });
                                    }}
                                  >
                                    <span style={{ marginRight: 8 }}>🗑</span> Delete
                                  </button>
                                </DropdownMenuPortal>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </>
              ) : currentView === "statefulsets" ? (
                <>
                  <table
                    style={{
                      width: stsTableTotalWidth,
                      minWidth: "100%",
                      borderCollapse: "collapse",
                      backgroundColor: "var(--wl-bg-table)",
                      tableLayout: "fixed",
                    }}
                  >
                    <colgroup>
                      {STS_COLUMN_KEYS.map((k) => (
                        <col key={k} style={{ width: stsColumnWidths[k] ?? STS_COLUMN_DEFAULTS[k] }} />
                      ))}
                    </colgroup>
                    <thead>
                      <tr>
                        {(
                          [
                            { label: "Name", key: "name" as const },
                            { label: "Namespace", key: "namespace" as const },
                            { label: "Pods", key: "pods" as const },
                            { label: "Ready", key: "ready" as const },
                            { label: "Ordinals", key: "ordinals" as const },
                            { label: "存活时间", key: "age" as const },
                            { label: "状态标签", key: "health" as const },
                            { label: "操作", key: "actions" as const },
                          ] as const
                        ).map(({ label, key }) => (
                          <ResizableTh
                            key={key}
                            label={label}
                            sortTrailing={
                              isStatefulSetSortableColumnKey(key) ? (
                                <ResourceSortArrows
                                  activeDirection={
                                    statefulsetsListSort?.key === key ? statefulsetsListSort.direction : null
                                  }
                                  onPickAsc={() => setStatefulsetsListSort({ key, direction: "asc" })}
                                  onPickDesc={() => setStatefulsetsListSort({ key, direction: "desc" })}
                                />
                              ) : undefined
                            }
                            width={stsColumnWidths[key] ?? STS_COLUMN_DEFAULTS[key]}
                            thBase={thStyle}
                            onResizeStart={beginResizeSts(key)}
                          />
                        ))}
                      </tr>
                    </thead>
                    <tbody className="wl-table-body">
                      {statefulsetLoading && statefulsetItems.length === 0 && (
                        <tr className="wl-table-row">
                          <td colSpan={8} style={{ ...tdStyle, textAlign: "center", color: "var(--wl-text-secondary)" }}>
                            加载中…
                          </td>
                        </tr>
                      )}
                      {!statefulsetLoading && sortedStatefulSets.length === 0 && (
                        <tr className="wl-table-row">
                          <td colSpan={8} style={{ ...tdStyle, textAlign: "center", color: "var(--wl-text-secondary)" }}>
                            暂无 StatefulSet
                          </td>
                        </tr>
                      )}
                      {sortedStatefulSets.map((raw) => {
                        const s = raw as StatefulSetRow;
                        const menuKey = `${s.metadata.namespace ?? ""}/${s.metadata.name}`;
                        const isMenuOpen = statefulsetMenuOpenKey === menuKey;
                        const rowBusy = statefulsetRowBusyKey === menuKey;
                        const owned =
                          statefulsetStsStatsByKey.get(menuKey)?.owned ??
                          podsOwnedByStatefulSet(pods, s.metadata.name, s.metadata.namespace ?? "");
                        const baseCell: React.CSSProperties = {
                          ...tdStyle,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          maxWidth: 0,
                        };
                        const age = formatAgeFromMetadata(s.metadata, listAgeNow);
                        const ns = s.metadata.namespace ?? "";
                        const sname = s.metadata.name;
                        const expanded = expandedStatefulSetKeys.has(menuKey);
                        const podCount =
                          typeof s.status?.replicas === "number" ? s.status.replicas : owned.length;
                        const desired = s.spec?.replicas ?? 0;
                        const readyN = s.status?.readyReplicas ?? 0;
                        const readyStr = `${readyN}/${desired}`;
                        const ordinalNums = owned
                          .map((p) => ordinalFromStsPodName(sname, p.metadata.name))
                          .filter((x): x is number => x != null);
                        const ordinalsStr = formatOrdinalSummary(ordinalNums);
                        const stsHealthLabel = aggregatePodHealthLabel(owned);
                        const stsReasonsText = owned
                          .flatMap((p) => (p.healthReasons || []).map((r) => `${p.metadata.name}: ${r}`))
                          .join("；");
                        let stsHealthBg = "var(--wl-pill-success-bg)";
                        let stsHealthBorder = "var(--wl-pill-success-border)";
                        let stsHealthColor = "var(--wl-pill-success-text)";
                        if (stsHealthLabel === "关注") {
                          stsHealthBg = "var(--wl-pill-attention-bg)";
                          stsHealthBorder = "var(--wl-pill-attention-border)";
                          stsHealthColor = "var(--wl-pill-attention-text)";
                        } else if (stsHealthLabel === "警告") {
                          stsHealthBg = "var(--wl-pill-orange-bg)";
                          stsHealthBorder = "var(--wl-pill-orange-border)";
                          stsHealthColor = "var(--wl-pill-orange-text)";
                        } else if (stsHealthLabel === "严重") {
                          stsHealthBg = "var(--wl-pill-danger-bg)";
                          stsHealthBorder = "var(--wl-pill-danger-border)";
                          stsHealthColor = "var(--wl-pill-danger-text)";
                        }
                        const childPodsSorted = sortStsPodsTroubleshootFirst(owned, sname);
                        const primaryAbnormalPod = findSmallestOrdinalAbnormalPod(owned, sname);
                        const stsExpandSummary = stsTroubleshootSummaryLine(owned, sname);
                        return (
                          <Fragment key={(s.metadata.uid as string) || menuKey}>
                            <tr
                              className={`wl-table-row${isMenuOpen ? " wl-table-row--menu-open" : ""}`}
                              onClick={() => {
                                setExpandedStatefulSetKeys((prev) => {
                                  const n = new Set(prev);
                                  if (n.has(menuKey)) n.delete(menuKey);
                                  else n.add(menuKey);
                                  return n;
                                });
                              }}
                              style={{ cursor: "pointer" }}
                            >
                              <td style={baseCell} title={s.metadata.name}>
                                <span className="wl-table-hover-copy">
                                  <span className="wl-table-hover-copy__main">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setExpandedStatefulSetKeys((prev) => {
                                          const n = new Set(prev);
                                          if (n.has(menuKey)) n.delete(menuKey);
                                          else n.add(menuKey);
                                          return n;
                                        });
                                      }}
                                      style={{
                                        marginRight: 4,
                                        padding: "0 4px",
                                        border: "none",
                                        background: "none",
                                        color: "var(--wl-text-secondary)",
                                        cursor: "pointer",
                                        flexShrink: 0,
                                        fontSize: 12,
                                      }}
                                      title={expanded ? "收起实例" : "展开实例"}
                                      aria-expanded={expanded}
                                    >
                                      {expanded ? "▾" : "▸"}
                                    </button>
                                    <button
                                      type="button"
                                      className="wl-table-hover-copy__truncate"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openDescribeForStatefulSet(s);
                                      }}
                                      style={{
                                        padding: 0,
                                        margin: 0,
                                        border: "none",
                                        background: "none",
                                        color: "inherit",
                                        cursor: "pointer",
                                      }}
                                    >
                                      {s.metadata.name}
                                    </button>
                                  </span>
                                  <button
                                    type="button"
                                    className="wl-table-hover-copy__btn"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      copyName(s.metadata.name);
                                    }}
                                    title="复制 StatefulSet 名称"
                                    aria-label={`复制 StatefulSet 名称：${s.metadata.name}`}
                                  >
                                    <CopyIcon />
                                  </button>
                                </span>
                              </td>
                              <td style={baseCell} title={s.metadata.namespace}>
                                {s.metadata.namespace ?? "-"}
                              </td>
                              <td style={baseCell} title={String(podCount)}>
                                {podCount}
                              </td>
                              <td style={baseCell} title={readyStr}>
                                {readyStr}
                              </td>
                              <td style={baseCell} title={ordinalsStr}>
                                {ordinalsStr}
                              </td>
                              <td style={baseCell} title={age}>
                                {age}
                              </td>
                              <td style={baseCell} onClick={(e) => e.stopPropagation()}>
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    padding: "2px 8px",
                                    borderRadius: 999,
                                    backgroundColor: stsHealthBg,
                                    border: `1px solid ${stsHealthBorder}`,
                                    color: stsHealthColor,
                                    fontSize: 11,
                                    maxWidth: "100%",
                                    boxSizing: "border-box",
                                    cursor: stsReasonsText ? "default" : "inherit",
                                  }}
                                  title={stsReasonsText || undefined}
                                >
                                  {stsHealthLabel}
                                </span>
                              </td>
                              <td style={{ ...tdStyle, overflow: "visible" }} onClick={(e) => e.stopPropagation()}>
                                <div style={{ position: "relative" }}>
                                  <button
                                    ref={isMenuOpen ? statefulsetMenuTriggerRef : undefined}
                                    type="button"
                                    className="wl-table-menu-trigger"
                                    disabled={rowBusy || !effectiveClusterId}
                                    onClick={() =>
                                      setStatefulsetMenuOpenKey((k) => (k === menuKey ? null : menuKey))
                                    }
                                    style={{
                                      width: 28,
                                      height: 28,
                                      borderRadius: "50%",
                                      cursor: rowBusy ? "not-allowed" : "pointer",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      fontSize: 16,
                                      lineHeight: 1,
                                      opacity: rowBusy ? 0.5 : 1,
                                    }}
                                    title="操作"
                                  >
                                    ⋮
                                  </button>
                                  {isMenuOpen && (
                                  <DropdownMenuPortal
                                    onClose={() => setStatefulsetMenuOpenKey(null)}
                                    triggerRef={statefulsetMenuTriggerRef}
                                    align="right"
                                    surfaceStyle={{ padding: "4px 0", minWidth: 160 }}
                                  >
                                    <button
                                      type="button"
                                      className="wl-menu-item"
                                      style={{
                                        ...menuItemStyleForDropdown,
                                        display: canResourceWrite ? undefined : "none",
                                      }}
                                      disabled={rowBusy}
                                      onClick={() => {
                                        setStatefulsetMenuOpenKey(null);
                                        setConfirmZero(false);
                                        setDeployScaleInput(String(s.spec?.replicas ?? 0));
                                        if (!effectiveClusterId) return;
                                        setDeployScaleModal({
                                          clusterId: effectiveClusterId,
                                          namespace: ns,
                                          name: sname,
                                          current: s.spec?.replicas ?? 0,
                                          resource: "statefulset",
                                          auditReason: "",
                                        });
                                      }}
                                    >
                                      <span style={{ marginRight: 8 }}>⇅</span> Scale
                                    </button>
                                    <button
                                      type="button"
                                      className="wl-menu-item"
                                      style={{
                                        ...menuItemStyleForDropdown,
                                        display: canResourceWrite ? undefined : "none",
                                      }}
                                      disabled={rowBusy || !effectiveClusterId}
                                      onClick={() => {
                                        setStatefulsetMenuOpenKey(null);
                                        if (!effectiveClusterId) return;
                                        openAuditedActionConfirm({
                                          title: "确认重启 1 个 StatefulSet？",
                                          description: "将按策略滚动更新 Pod。",
                                          items: [`${ns}/${sname}`],
                                          variant: "primary",
                                          onConfirm: async (auditReason) => {
                                            setStatefulsetRowBusyKey(menuKey);
                                            try {
                                              const data = await restartStatefulSet(
                                                effectiveClusterId,
                                                ns,
                                                sname,
                                                auditReason,
                                              );
                                              trackUsage({
                                                event: "restart_statefulset",
                                                resource: "statefulset",
                                                target: `${ns}/${sname}`,
                                                ...usageScopeFields(),
                                              });
                                              setStatefulsetItems((prev) =>
                                                mergeDeploymentIntoList(prev, data),
                                              );
                                              setToastMessage("已触发重启");
                                              setError(null);
                                            } catch (err: any) {
                                              setToastMessage(
                                                err?.response?.data?.error ?? err?.message ?? "重启失败",
                                              );
                                              throw err;
                                            } finally {
                                              setStatefulsetRowBusyKey(null);
                                            }
                                          },
                                        });
                                      }}
                                    >
                                      <span style={{ marginRight: 8 }}>↻</span> Restart
                                    </button>
                                    <button
                                      type="button"
                                      className="wl-menu-item"
                                      style={menuItemStyleForDropdown}
                                      disabled={rowBusy}
                                      onClick={() => openEditStatefulSetTab(s)}
                                    >
                                      <span style={{ marginRight: 8 }}>✎</span> {canResourceWrite ? "Edit" : "View YAML"}
                                    </button>
                                    <button
                                      type="button"
                                      className="wl-menu-item wl-menu-item-danger"
                                      style={{
                                        ...menuItemStyleForDropdown,
                                        display: canResourceWrite ? undefined : "none",
                                      }}
                                      disabled={rowBusy || !effectiveClusterId}
                                      onClick={() => {
                                        setStatefulsetMenuOpenKey(null);
                                        if (!effectiveClusterId) return;
                                        openAuditedActionConfirm({
                                          title: "确认删除 1 个 StatefulSet？",
                                          description: "删除后不可恢复。",
                                          items: [`${ns}/${sname}`],
                                          variant: "danger",
                                          onConfirm: async (auditReason) => {
                                            setStatefulsetRowBusyKey(menuKey);
                                            try {
                                              await deleteStatefulSet(effectiveClusterId, ns, sname, auditReason);
                                              trackUsage({
                                                event: "delete_statefulset",
                                                resource: "statefulset",
                                                target: `${ns}/${sname}`,
                                                ...usageScopeFields(),
                                              });
                                              setStatefulsetItems((prev) =>
                                                prev.filter(
                                                  (it) =>
                                                    !(
                                                      it.metadata?.name === sname &&
                                                      (it.metadata?.namespace ?? "") === ns
                                                    ),
                                                ),
                                              );
                                              setToastMessage("已删除 StatefulSet");
                                              setError(null);
                                            } catch (err: any) {
                                              setToastMessage(
                                                err?.response?.data?.error ?? err?.message ?? "删除失败",
                                              );
                                              throw err;
                                            } finally {
                                              setStatefulsetRowBusyKey(null);
                                            }
                                          },
                                        });
                                      }}
                                    >
                                      <span style={{ marginRight: 8 }}>🗑</span> Delete
                                    </button>
                                  </DropdownMenuPortal>
                                  )}
                                </div>
                              </td>
                            </tr>
                            {expanded && (
                              <tr className="wl-table-row">
                                <td
                                  colSpan={8}
                                  style={{
                                    ...tdStyle,
                                    padding: "8px 12px 12px",
                                    backgroundColor: "var(--wl-bg-elevated)",
                                    cursor: "default",
                                    borderBottom: "1px solid var(--wl-border-table-row)",
                                  }}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div
                                    style={{
                                      fontSize: 11,
                                      color: "var(--wl-text-secondary)",
                                      marginBottom: 8,
                                      fontWeight: 600,
                                    }}
                                  >
                                    实例列表（异常优先）
                                  </div>
                                  {stsExpandSummary && (
                                    <div
                                      style={{
                                        marginBottom: 10,
                                        padding: "8px 10px",
                                        borderRadius: 6,
                                        border: "1px solid var(--wl-event-warning-border)",
                                        backgroundColor: "var(--wl-event-warning-bg)",
                                        fontSize: 12,
                                        color: "var(--wl-event-warning-text)",
                                        lineHeight: 1.5,
                                      }}
                                    >
                                      <div>{stsExpandSummary}</div>
                                      <div style={{ marginTop: 6, fontSize: 11, color: "var(--wl-event-warning-meta)" }}>
                                        Ordinal 顺序提示：建议先核对较小序号实例；下表已将异常实例置顶并按严重度排序。
                                      </div>
                                    </div>
                                  )}
                                  <SecondaryExpandTable
                                    columns={STS_POD_EXPAND_COLUMNS}
                                    columnWidths={stsPodExpandColumnWidths}
                                    defaults={STS_POD_EXPAND_DEFAULTS}
                                    beginResize={beginResizeStsPodExpand}
                                    totalDataWidth={stsPodExpandTotalWidth}
                                  >
                                      {childPodsSorted.length === 0 ? (
                                        <tr>
                                          <td
                                            colSpan={STS_POD_EXPAND_KEYS.length}
                                            style={{
                                              ...secondaryExpandDataCellStyle(secondaryExpandTdBase),
                                              color: "var(--wl-text-muted)",
                                            }}
                                          >
                                            暂无关联 Pod（等待 Pods 列表同步或副本为 0）
                                          </td>
                                        </tr>
                                      ) : (
                                        childPodsSorted.map((p) => {
                                          const ord = ordinalFromStsPodName(sname, p.metadata.name);
                                          const { restarts } = getPodStatusInfo(p);
                                          const highRestart = isHighRestartInStsGroup(
                                            p,
                                            childPodsSorted,
                                            (pp) => getPodStatusInfo(pp).restarts,
                                          );
                                          const pvcNames = podPersistentVolumeClaimNames(p);
                                          const pvcTitle = pvcNames.length ? pvcNames.join(", ") : "—";
                                          const abnormalRow = isPodHealthAbnormal(p);
                                          const isPrimaryAbnormal =
                                            !!primaryAbnormalPod && p.metadata.uid === primaryAbnormalPod.metadata.uid;
                                          const pMenuKey = `${p.metadata.namespace}/${p.metadata.name}`;
                                          const pContainers = getPodContainerNames(p);
                                          const pMenuOpen = podMenuOpenKey === pMenuKey;
                                          const hl = p.healthLabel || "健康";
                                          const reasonsText = (p.healthReasons || []).join("；");
                                          let hBg = "var(--wl-pill-success-bg)";
                                          let hBr = "var(--wl-pill-success-border)";
                                          let hCol = "var(--wl-pill-success-text)";
                                          if (hl === "关注") {
                                            hBg = "var(--wl-pill-attention-bg)";
                                            hBr = "var(--wl-pill-attention-border)";
                                            hCol = "var(--wl-pill-attention-text)";
                                          } else if (hl === "警告") {
                                            hBg = "var(--wl-pill-orange-bg)";
                                            hBr = "var(--wl-pill-orange-border)";
                                            hCol = "var(--wl-pill-orange-text)";
                                          } else if (hl === "严重") {
                                            hBg = "var(--wl-pill-danger-bg)";
                                            hBr = "var(--wl-pill-danger-border)";
                                            hCol = "var(--wl-pill-danger-text)";
                                          }
                                          const stsPodMenuAccent =
                                            "inset 2px 0 0 0 color-mix(in srgb, var(--wl-accent-sky) 45%, transparent)";
                                          const rowShell: React.CSSProperties = {
                                            backgroundColor: abnormalRow ? "var(--wl-row-warning-tint)" : undefined,
                                            boxShadow: (() => {
                                              const base = isPrimaryAbnormal
                                                ? "inset 3px 0 0 var(--wl-row-danger-accent)"
                                                : abnormalRow
                                                  ? "inset 3px 0 0 var(--wl-row-warning-accent)"
                                                  : undefined;
                                              if (pMenuOpen && base) return `${base}, ${stsPodMenuAccent}`;
                                              return base;
                                            })(),
                                          };
                                          const stsSubTd = secondaryExpandDataCellStyle(secondaryExpandTdBase);
                                          return (
                                            <tr
                                              key={p.metadata.uid}
                                              className={`wl-table-row${pMenuOpen ? " wl-table-row--menu-open" : ""}`}
                                              style={rowShell}
                                            >
                                              <td style={stsSubTd}>
                                                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                                  <span>{ord ?? "—"}</span>
                                                  {isPrimaryAbnormal && (
                                                    <span
                                                      style={{
                                                        fontSize: 9,
                                                        fontWeight: 700,
                                                        padding: "1px 5px",
                                                        borderRadius: 4,
                                                        backgroundColor: "var(--wl-pill-attention-bg)",
                                                        border: "1px solid var(--wl-pill-attention-border)",
                                                        color: "var(--wl-pill-attention-text)",
                                                        flexShrink: 0,
                                                      }}
                                                      title="ordinal 最小的异常实例"
                                                    >
                                                      优先检查
                                                    </span>
                                                  )}
                                                </span>
                                              </td>
                                              <td style={stsSubTd}>
                                                <span className="wl-table-hover-copy wl-table-hover-copy--wrap" style={{ minWidth: 0, maxWidth: "100%" }}>
                                                  <span className="wl-table-hover-copy__main">
                                                    <button
                                                      type="button"
                                                      className="wl-table-hover-copy__name-multiline"
                                                      onClick={() => openDescribeForPod(p)}
                                                      style={{
                                                        padding: 0,
                                                        border: "none",
                                                        background: "none",
                                                        color: "var(--wl-text-primary)",
                                                        cursor: "pointer",
                                                      }}
                                                      title={p.metadata.name}
                                                    >
                                                      {p.metadata.name}
                                                    </button>
                                                    {ord != null && (
                                                      <span
                                                        style={{
                                                          fontSize: 10,
                                                          color: "var(--wl-text-muted)",
                                                          flexShrink: 0,
                                                        }}
                                                      >
                                                        #{ord}
                                                      </span>
                                                    )}
                                                  </span>
                                                  <button
                                                    type="button"
                                                    className="wl-table-hover-copy__btn"
                                                    onClick={() => copyName(p.metadata.name)}
                                                    title="复制 Pod 名称"
                                                    aria-label={`复制 Pod 名称：${p.metadata.name}`}
                                                  >
                                                    <CopyIcon />
                                                  </button>
                                                </span>
                                              </td>
                                              <td style={stsSubTd}>
                                                <span
                                                  style={{
                                                    display: "inline-flex",
                                                    padding: "2px 8px",
                                                    borderRadius: 999,
                                                    backgroundColor: hBg,
                                                    border: `1px solid ${hBr}`,
                                                    color: hCol,
                                                    fontSize: 11,
                                                  }}
                                                  title={reasonsText || undefined}
                                                >
                                                  {hl}
                                                </span>
                                              </td>
                                              <td style={stsSubTd}>{podReadyColumn(p)}</td>
                                              <td
                                                style={{
                                                  ...stsSubTd,
                                                  color: highRestart ? "#fb923c" : undefined,
                                                  fontWeight: highRestart ? 600 : undefined,
                                                }}
                                                title={highRestart ? "本组内重启偏高，建议结合日志排查" : undefined}
                                              >
                                                {restarts}
                                              </td>
                                              <td style={stsSubTd} title={pvcTitle}>
                                                {pvcNames.length ? pvcNames.join(", ") : "—"}
                                              </td>
                                              <td style={stsSubTd} title={p.spec?.nodeName ?? "-"}>
                                                {p.spec?.nodeName ?? "-"}
                                              </td>
                                              <td style={secondaryExpandActionsCellStyle(secondaryExpandTdBase)}>
                                                <div style={{ position: "relative" }}>
                                                  <button
                                                    ref={pMenuOpen ? podMenuTriggerRef : undefined}
                                                    type="button"
                                                    className="wl-table-menu-trigger"
                                                    onClick={() =>
                                                      setPodMenuOpenKey((k) =>
                                                        k === pMenuKey ? null : pMenuKey,
                                                      )
                                                    }
                                                    style={{
                                                      width: 28,
                                                      height: 28,
                                                      borderRadius: "50%",
                                                      cursor: "pointer",
                                                      display: "flex",
                                                      alignItems: "center",
                                                      justifyContent: "center",
                                                      fontSize: 16,
                                                      lineHeight: 1,
                                                    }}
                                                    title="操作"
                                                  >
                                                    ⋮
                                                  </button>
                                                  {pMenuOpen && (
                                                  <DropdownMenuPortal
                                                    onClose={() => {
                                                      setPodMenuOpenKey(null);
                                                      setPodMenuSubmenu(null);
                                                    }}
                                                    triggerRef={podMenuTriggerRef}
                                                    align="right"
                                                    repositionKey={podMenuSubmenu ?? ""}
                                                    surfaceStyle={{
                                                      padding: "4px 0",
                                                      display: "flex",
                                                      minWidth: 140,
                                                    }}
                                                  >
                                                    <div
                                                      style={{
                                                        padding: "4px 0",
                                                        borderRight: podMenuSubmenu ? "1px solid var(--wl-border-strong)" : undefined,
                                                      }}
                                                    >
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          setPodMenuSubmenu((sub) =>
                                                            sub === "shell" ? null : "shell",
                                                          )
                                                        }
                                                        className={`wl-menu-item${podMenuSubmenu === "shell" ? " is-active" : ""}`}
                                                        style={{
                                                          ...menuItemStyleForDropdown,
                                                          display: canPodExec ? "flex" : "none",
                                                          alignItems: "center",
                                                          justifyContent: "space-between",
                                                          width: "100%",
                                                        }}
                                                      >
                                                        <span>
                                                          <span style={{ marginRight: 8 }}>⌘</span> Shell
                                                        </span>
                                                        <span style={{ fontSize: 10 }}>▸</span>
                                                      </button>
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          setPodMenuSubmenu((sub) =>
                                                            sub === "logs" ? null : "logs",
                                                          )
                                                        }
                                                        className={`wl-menu-item${podMenuSubmenu === "logs" ? " is-active" : ""}`}
                                                        style={{
                                                          ...menuItemStyleForDropdown,
                                                          display: "flex",
                                                          alignItems: "center",
                                                          justifyContent: "space-between",
                                                          width: "100%",
                                                        }}
                                                      >
                                                        <span>
                                                          <span style={{ marginRight: 8 }}>≡</span> Logs
                                                        </span>
                                                        <span style={{ fontSize: 10 }}>▸</span>
                                                      </button>
                                                      <button
                                                        type="button"
                                                        onClick={() => openEditTab(p)}
                                                        className="wl-menu-item"
                                                        style={menuItemStyleForDropdown}
                                                      >
                                                        <span style={{ marginRight: 8 }}>✎</span> {canResourceWrite ? "Edit" : "View YAML"}
                                                      </button>
                                                      <button
                                                        type="button"
                                                        onClick={() => {
                                                          setPodMenuOpenKey(null);
                                                          setPodMenuSubmenu(null);
                                                          if (!effectiveClusterId) return;
                                                          const ns0 = p.metadata.namespace;
                                                          const name0 = p.metadata.name;
                                                          openAuditedActionConfirm({
                                                            title: "确认删除 1 个 Pod？",
                                                            description: "删除后 Pod 将终止并从集群移除。",
                                                            items: [`${ns0}/${name0}`],
                                                            variant: "danger",
                                                            onConfirm: async (auditReason) => {
                                                              try {
                                                                await deletePod(
                                                                  effectiveClusterId,
                                                                  ns0,
                                                                  name0,
                                                                  auditReason,
                                                                );
                                                                trackOperation({ ...p.metadata, action: "删除", started: Date.now() });
                                                                trackUsage({
                                                                  event: "delete_pod",
                                                                  resource: "pod",
                                                                  target: `${ns0}/${name0}`,
                                                                  ...usageScopeFields(),
                                                                });
                                                                setError(null);
                                                              } catch (err: any) {
                                                                setError(
                                                                  err?.response?.data?.error ??
                                                                    err?.message ??
                                                                    "删除失败",
                                                                );
                                                                throw err;
                                                              }
                                                            },
                                                          });
                                                        }}
                                                        className="wl-menu-item wl-menu-item-danger"
                                                        style={{
                                                          ...menuItemStyleForDropdown,
                                                          display: canResourceWrite ? undefined : "none",
                                                        }}
                                                      >
                                                        <span style={{ marginRight: 8 }}>🗑</span> Delete
                                                      </button>
                                                      {canResourceWrite && (
                                                        <button
                                                          type="button"
                                                          className="wl-menu-item wl-menu-item-danger"
                                                          style={menuItemStyleForDropdown}
                                                          onClick={() => openForceDelete([p])}
                                                        >
                                                          <span style={{ marginRight: 8 }}>🗑</span> Force Delete
                                                        </button>
                                                      )}
                                                    </div>
                                                    {podMenuSubmenu && (podMenuSubmenu !== "shell" || canPodExec) && (
                                                      <div style={{ minWidth: 100, padding: "4px 0" }}>
                                                        {pContainers.map((c) => (
                                                          <button
                                                            key={c}
                                                            type="button"
                                                            onClick={() =>
                                                              openPanelTab(podMenuSubmenu, p, c)
                                                            }
                                                            className="wl-menu-item"
                                                            style={menuItemStyleForDropdown}
                                                          >
                                                            {c}
                                                          </button>
                                                        ))}
                                                      </div>
                                                    )}
                                                  </DropdownMenuPortal>
                                                  )}
                                                </div>
                                              </td>
                                            </tr>
                                          );
                                        })
                                      )}
                                  </SecondaryExpandTable>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </>
              ) : currentView === "ingresses" ? (
                <>
                  <table
                    style={{
                      width: ingressTableTotalWidth,
                      minWidth: "100%",
                      borderCollapse: "collapse",
                      backgroundColor: "var(--wl-bg-table)",
                      tableLayout: "fixed",
                    }}
                  >
                    <colgroup>
                      {INGRESS_COLUMN_KEYS.map((k) => (
                        <col
                          key={k}
                          style={{
                            width: ingressColumnWidths[k] ?? INGRESS_COLUMN_DEFAULTS[k],
                          }}
                        />
                      ))}
                    </colgroup>
                    <thead>
                      <tr>
                        {INGRESS_COLUMN_KEYS.map((k) => {
                          const sk = INGRESS_COLUMN_SORT[k];
                          return (
                            <ResizableTh
                              key={k}
                              label={INGRESS_COLUMN_LABELS[k]}
                              sortTrailing={
                                sk != null && isIngressSortableColumnKey(sk) ? (
                                  <ResourceSortArrows
                                    activeDirection={
                                      ingressesListSort?.key === sk ? ingressesListSort.direction : null
                                    }
                                    onPickAsc={() => setIngressesListSort({ key: sk, direction: "asc" })}
                                    onPickDesc={() => setIngressesListSort({ key: sk, direction: "desc" })}
                                  />
                                ) : undefined
                              }
                              width={ingressColumnWidths[k] ?? INGRESS_COLUMN_DEFAULTS[k]}
                              thBase={thStyle}
                              onResizeStart={beginResizeIngress(k)}
                            />
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody className="wl-table-body">
                      {ingressLoading && ingressItems.length === 0 && (
                        <tr className="wl-table-row">
                          <td colSpan={9} style={{ ...tdStyle, textAlign: "center", color: "var(--wl-text-secondary)" }}>
                            加载中…
                          </td>
                        </tr>
                      )}
                      {!ingressLoading && sortedIngresses.length === 0 && (
                        <tr className="wl-table-row">
                          <td colSpan={9} style={{ ...tdStyle, textAlign: "center", color: "var(--wl-text-secondary)" }}>
                            暂无 Ingress
                          </td>
                        </tr>
                      )}
                      {sortedIngresses.map((raw) => {
                        const ing = raw as IngressRow;
                        const menuKey = `${ing.metadata.namespace ?? ""}/${ing.metadata.name}`;
                        const expanded = expandedIngressKeys.has(menuKey);
                        const isMenuOpen = ingressMenuOpenKey === menuKey;
                        const rowBusy = ingressRowBusyKey === menuKey;
                        const summ = deriveIngressListSummary(ing);
                        const diag =
                          ingressTroubleshootByKey.get(menuKey) ??
                          buildIngressTroubleshoot(ing, ingressAuxServices, pods, ingressIssues);
                        const expandRows = diag.ruleRows;
                        const baseCell: React.CSSProperties = {
                          ...tdStyle,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          maxWidth: 0,
                        };
                        const age = formatAgeFromMetadata(ing.metadata, listAgeNow);
                        const ns = ing.metadata.namespace ?? "";
                        const iname = ing.metadata.name;
                        return (
                          <Fragment key={(ing.metadata.uid as string) || menuKey}>
                            <tr
                              className={`wl-table-row${isMenuOpen ? " wl-table-row--menu-open" : ""}`}
                              onClick={() => {
                                setExpandedIngressKeys((prev) => {
                                  const n = new Set(prev);
                                  if (n.has(menuKey)) n.delete(menuKey);
                                  else n.add(menuKey);
                                  return n;
                                });
                              }}
                              style={{ cursor: "pointer" }}
                            >
                              <td style={baseCell} title={iname}>
                                <span className="wl-table-hover-copy">
                                  <span className="wl-table-hover-copy__main">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setExpandedIngressKeys((prev) => {
                                          const n = new Set(prev);
                                          if (n.has(menuKey)) n.delete(menuKey);
                                          else n.add(menuKey);
                                          return n;
                                        });
                                      }}
                                      style={{
                                        marginRight: 4,
                                        padding: "0 4px",
                                        border: "none",
                                        background: "none",
                                        color: "var(--wl-text-secondary)",
                                        cursor: "pointer",
                                        flexShrink: 0,
                                        fontSize: 12,
                                      }}
                                      title={expanded ? "收起规则" : "展开规则"}
                                      aria-expanded={expanded}
                                    >
                                      {expanded ? "▾" : "▸"}
                                    </button>
                                    <button
                                      type="button"
                                      className="wl-table-hover-copy__truncate"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openDescribeForIngress(ing);
                                      }}
                                      style={{
                                        padding: 0,
                                        margin: 0,
                                        border: "none",
                                        background: "none",
                                        color: "inherit",
                                        cursor: "pointer",
                                      }}
                                    >
                                      {iname}
                                    </button>
                                  </span>
                                  <button
                                    type="button"
                                    className="wl-table-hover-copy__btn"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      copyName(iname);
                                    }}
                                    title="复制 Ingress 名称"
                                    aria-label={`复制 Ingress 名称：${iname}`}
                                  >
                                    <CopyIcon />
                                  </button>
                                </span>
                              </td>
                              <td style={baseCell} title={ns}>
                                {ns || "—"}
                              </td>
                              <td style={baseCell} title={summ.hostsLabel}>
                                {summ.hostsLabel}
                              </td>
                              <td style={baseCell} title={String(summ.pathCount)}>
                                {summ.pathCount}
                              </td>
                              <td style={baseCell} title={`${diag.backendServiceCount} 个 backend Service`}>
                                {diag.backendServiceCount}
                              </td>
                              <td style={baseCell} onClick={(e) => e.stopPropagation()}>
                                {(() => {
                                  const hl = diag.label;
                                  let ingHealthBg = "var(--wl-pill-success-bg)";
                                  let ingHealthBorder = "var(--wl-pill-success-border)";
                                  let ingHealthColor = "var(--wl-pill-success-text)";
                                  if (hl === "待确认") {
                                    ingHealthBg = "var(--wl-bg-elevated)";
                                    ingHealthBorder = "var(--wl-border-subtle)";
                                    ingHealthColor = "var(--wl-text-secondary)";
                                  } else if (hl === "关注") {
                                    ingHealthBg = "var(--wl-pill-attention-bg)";
                                    ingHealthBorder = "var(--wl-pill-attention-border)";
                                    ingHealthColor = "var(--wl-pill-attention-text)";
                                  } else if (hl === "警告") {
                                    ingHealthBg = "var(--wl-pill-orange-bg)";
                                    ingHealthBorder = "var(--wl-pill-orange-border)";
                                    ingHealthColor = "var(--wl-pill-orange-text)";
                                  } else if (hl === "严重") {
                                    ingHealthBg = "var(--wl-pill-danger-bg)";
                                    ingHealthBorder = "var(--wl-pill-danger-border)";
                                    ingHealthColor = "var(--wl-pill-danger-text)";
                                  }
                                  return (
                                    <span
                                      style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        padding: "2px 8px",
                                        borderRadius: 999,
                                        backgroundColor: ingHealthBg,
                                        border: `1px solid ${ingHealthBorder}`,
                                        color: ingHealthColor,
                                        fontSize: 11,
                                        maxWidth: "100%",
                                        boxSizing: "border-box",
                                      }}
                                      title={diag.summary}
                                    >
                                      {hl}
                                    </span>
                                  );
                                })()}
                              </td>
                              <td
                                style={{
                                  ...baseCell,
                                  whiteSpace: "normal",
                                  maxWidth: 0,
                                  lineHeight: 1.35,
                                  fontSize: 12,
                                  color: diag.label === "健康" ? "var(--wl-text-muted)" : "var(--wl-text-heading)",
                                }}
                                title={diag.summary}
                              >
                                {diag.label === "健康" ? "正常" : diag.summary}
                              </td>
                              <td style={baseCell} title={age}>
                                {age}
                              </td>
                              <td style={{ ...tdStyle, overflow: "visible" }} onClick={(e) => e.stopPropagation()}>
                                <div style={{ position: "relative" }}>
                                  <button
                                    ref={isMenuOpen ? ingressMenuTriggerRef : undefined}
                                    type="button"
                                    className="wl-table-menu-trigger"
                                    disabled={rowBusy || !effectiveClusterId}
                                    onClick={() => setIngressMenuOpenKey((k) => (k === menuKey ? null : menuKey))}
                                    style={{
                                      width: 28,
                                      height: 28,
                                      borderRadius: "50%",
                                      cursor: rowBusy ? "not-allowed" : "pointer",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      fontSize: 16,
                                      lineHeight: 1,
                                      opacity: rowBusy ? 0.5 : 1,
                                    }}
                                    title="操作"
                                  >
                                    ⋮
                                  </button>
                                  {isMenuOpen && (
                                  <DropdownMenuPortal
                                    onClose={() => setIngressMenuOpenKey(null)}
                                    triggerRef={ingressMenuTriggerRef}
                                    align="right"
                                    surfaceStyle={{ padding: "4px 0", minWidth: 160 }}
                                  >
                                    <button
                                      type="button"
                                      className="wl-menu-item"
                                      style={menuItemStyleForDropdown}
                                      disabled={rowBusy}
                                      onClick={() => openEditIngressTab(ing)}
                                    >
                                      <span style={{ marginRight: 8 }}>✎</span> {canResourceWrite ? "Edit" : "View YAML"}
                                    </button>
                                    <button
                                      type="button"
                                      className="wl-menu-item wl-menu-item-danger"
                                      style={{
                                        ...menuItemStyleForDropdown,
                                        display: canResourceWrite ? undefined : "none",
                                      }}
                                      disabled={rowBusy || !effectiveClusterId}
                                      onClick={() => {
                                        setIngressMenuOpenKey(null);
                                        if (!effectiveClusterId) return;
                                        openAuditedActionConfirm({
                                          title: "确认删除 1 个 Ingress？",
                                          description: "删除后不可恢复。",
                                          items: [`${ns}/${iname}`],
                                          variant: "danger",
                                          onConfirm: async (auditReason) => {
                                            setIngressRowBusyKey(menuKey);
                                            try {
                                              await deleteIngress(effectiveClusterId, ns, iname, auditReason);
                                              trackUsage({
                                                event: "delete_ingress",
                                                resource: "ingress",
                                                target: `${ns}/${iname}`,
                                                ...usageScopeFields(),
                                              });
                                              setIngressItems((prev) =>
                                                prev.filter(
                                                  (it) =>
                                                    !(
                                                      it.metadata?.name === iname &&
                                                      (it.metadata?.namespace ?? "") === ns
                                                    ),
                                                ),
                                              );
                                              setToastMessage("已删除 Ingress");
                                              setError(null);
                                            } catch (err: any) {
                                              setToastMessage(
                                                err?.response?.data?.error ?? err?.message ?? "删除失败",
                                              );
                                              throw err;
                                            } finally {
                                              setIngressRowBusyKey(null);
                                            }
                                          },
                                        });
                                      }}
                                    >
                                      <span style={{ marginRight: 8 }}>🗑</span> Delete
                                    </button>
                                  </DropdownMenuPortal>
                                  )}
                                </div>
                              </td>
                            </tr>
                            {expanded && (
                              <tr className="wl-table-row">
                                <td
                                  colSpan={9}
                                  style={{
                                    ...tdStyle,
                                    padding: "8px 12px 12px",
                                    backgroundColor: "var(--wl-bg-elevated)",
                                    cursor: "default",
                                    borderBottom: "1px solid var(--wl-border-table-row)",
                                  }}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div
                                    style={{
                                      fontSize: 11,
                                      color: "var(--wl-text-secondary)",
                                      marginBottom: 8,
                                      fontWeight: 600,
                                    }}
                                  >
                                    规则排障（异常优先；TLS Secret 存在性未校验）
                                  </div>
                                  {expandRows.length === 0 ? (
                                    <div style={{ fontSize: 12, color: "var(--wl-text-muted)" }}>无规则行（无 path 且无 default backend）</div>
                                  ) : (
                                  <SecondaryExpandTable
                                    columns={INGRESS_RULE_EXPAND_COLUMNS}
                                    columnWidths={ingressRuleColumnWidths}
                                    defaults={INGRESS_RULE_EXPAND_DEFAULTS}
                                    beginResize={beginResizeIngressRule}
                                    totalDataWidth={ingressRuleExpandTotalWidth}
                                  >
                                    {expandRows.map((r, ri) => {
                                      const rowShell: React.CSSProperties =
                                        r.severityRank >= 3
                                          ? { backgroundColor: "var(--wl-row-danger-tint)" }
                                          : r.severityRank >= 2
                                            ? { backgroundColor: "var(--wl-row-warning-tint)" }
                                            : {};
                                      const canLinkSvc =
                                        r.serviceName &&
                                        r.serviceName !== "—" &&
                                        r.status !== "Service 不存在";
                                      const dataTd = secondaryExpandDataCellStyle(secondaryExpandTdBase);
                                      return (
                                        <tr key={ri} className="wl-table-row" style={rowShell}>
                                          <td style={dataTd} title={r.host}>
                                            {r.host}
                                          </td>
                                          <td style={secondaryExpandBreakAllCellStyle(secondaryExpandTdBase)}>{r.path}</td>
                                          <td style={dataTd}>{r.pathType}</td>
                                          <td style={dataTd}>
                                            {r.serviceName && r.serviceName !== "—" ? (
                                              <ResourceNameWithCopy
                                                name={r.serviceName}
                                                onCopy={copyName}
                                                fontSize={12}
                                                copyButtonTitle="复制 Service 名称"
                                              />
                                            ) : (
                                              r.serviceName ?? "—"
                                            )}
                                          </td>
                                          <td style={dataTd}>{r.portDisplay}</td>
                                          <td style={dataTd}>{r.tlsHint}</td>
                                          <td style={{ ...dataTd, fontWeight: 600 }}>{r.status}</td>
                                          <td style={{ ...dataTd, fontSize: 11, color: "var(--wl-text-secondary)" }}>{r.detail}</td>
                                          <td style={secondaryExpandActionsCellStyle({ ...secondaryExpandTdBase, fontSize: 11 })}>
                                            {canLinkSvc ? (
                                              <div
                                                style={{
                                                  display: "flex",
                                                  flexDirection: "column",
                                                  gap: 4,
                                                  alignItems: "flex-start",
                                                  minWidth: 0,
                                                }}
                                              >
                                                <ResourceJumpChip
                                                  label="Services"
                                                  compact
                                                  onClick={() => jumpIngressToServices(r.serviceName, ing.metadata.namespace)}
                                                  title="打开 Services 列表并过滤此名称"
                                                />
                                                <ResourceJumpChip
                                                  label="Pods"
                                                  compact
                                                  disabled={!r.podFilter}
                                                  onClick={() => r.podFilter && jumpIngressToPods(r.podFilter)}
                                                  title={r.podFilter ? "按此 Service 的标签选择器查看 Pods" : "没有可用的 Service 标签选择器"}
                                                />
                                              </div>
                                            ) : (
                                              "—"
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </SecondaryExpandTable>
                                  )}
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </>
              ) : currentView === "services" ? (
                <>
                  <ServicesListTable
                    sortedRows={sortedServices}
                    serviceLoading={serviceLoading}
                    listSort={servicesListSort}
                    setListSort={setServicesListSort}
                    columnWidths={serviceColumnWidths}
                    beginResize={beginResizeService}
                    totalWidth={serviceTableTotalWidth}
                    expandedKeys={expandedServiceKeys}
                    setExpandedKeys={setExpandedServiceKeys}
                    endpointsByKey={serviceEndpointsByKey}
                    pods={pods}
                    listAgeNow={listAgeNow}
                    effectiveClusterId={effectiveClusterId}
                    canWrite={canResourceWrite}
                    menuOpenKey={serviceMenuOpenKey}
                    setMenuOpenKey={setServiceMenuOpenKey}
                    rowBusyKey={serviceRowBusyKey}
                    setRowBusyKey={setServiceRowBusyKey}
                    openDescribe={openDescribeForService}
                    openEditTab={openEditServiceTab}
                    jumpToPods={jumpServiceToPods}
                    copyName={copyName}
                    setActionConfirm={openAuditedActionConfirm}
                    onDeletedOne={(ns, name) => {
                      setServiceItems((prev) =>
                        prev.filter(
                          (it) => !((it.metadata?.namespace ?? "") === ns && it.metadata?.name === name),
                        ),
                      );
                    }}
                    setToastMessage={setToastMessage}
                    setError={setError}
                    deleteServiceApi={deleteService}
                  />
                </>
              ) : currentView === "persistentvolumeclaims" ? (
                <>
                  <PVCListTable
                    sortedRows={sortedPvcs as PvcListRow[]}
                    pvcLoading={pvcLoading}
                    listSort={pvcsListSort}
                    setListSort={setPvcsListSort}
                    columnWidths={pvcColumnWidths}
                    beginResize={beginResizePvc}
                    totalWidth={pvcTableTotalWidth}
                    pods={pods}
                    listAgeNow={listAgeNow}
                    effectiveClusterId={effectiveClusterId}
                    canWrite={canResourceWrite}
                    menuOpenKey={pvcMenuOpenKey}
                    setMenuOpenKey={setPvcMenuOpenKey}
                    rowBusyKey={pvcRowBusyKey}
                    setRowBusyKey={setPvcRowBusyKey}
                    openDescribe={openDescribeForPvc}
                    openEditTab={openEditPvcTab}
                    copyName={copyName}
                    setActionConfirm={openAuditedActionConfirm}
                    onDeletedOne={(ns, name) => {
                      setPvcItems((prev) =>
                        prev.filter(
                          (it) => !((it.metadata?.namespace ?? "") === ns && it.metadata?.name === name),
                        ),
                      );
                    }}
                    setToastMessage={setToastMessage}
                    setError={setError}
                    deletePvcApi={deletePvc}
                  />
                </>
              ) : currentView === "secrets" ? (
                <SecretsListTable
                  items={filteredSecrets}
                  loading={secretsList.loading}
                  error={secretsList.error}
                  hasFilter={!!nameFilter.trim()}
                  now={listAgeNow}
                  canWrite={canResourceWrite}
                  sort={secretsListSort}
                  setSort={setSecretsListSort}
                  onDescribe={openDescribeForSecret}
                  onCopy={copyName}
                  onPreview={(secret) => openSecretTab(secret, "secret-yaml")}
                  onRotate={(secret) => openSecretTab(secret, "secret-editor")}
                  onDelete={confirmDeleteSecret}
                />
              ) : currentView === "configmaps" ? (
                <>
                  <ConfigMapsListTable
                    sortedRows={sortedConfigMaps as ConfigMapListRow[]}
                    loading={configMapLoading}
                    listSort={configMapsListSort}
                    setListSort={setConfigMapsListSort}
                    columnWidths={configMapColumnWidths}
                    beginResize={beginResizeConfigMap}
                    totalWidth={configMapTableTotalWidth}
                    refsByKey={configMapRefsByKey}
                    risksByKey={configMapRisksByKey}
                    listAgeNow={listAgeNow}
                    effectiveClusterId={effectiveClusterId}
                    canWrite={canResourceWrite}
                    selectedKeys={selectedConfigMapKeys}
                    onToggleRow={(key, checked) => {
                      setSelectedConfigMapKeys((prev) => {
                        const next = new Set(prev);
                        if (checked) next.add(key);
                        else next.delete(key);
                        return next;
                      });
                    }}
                    onToggleVisible={(checked) => {
                      setSelectedConfigMapKeys((prev) => {
                        const next = new Set(prev);
                        for (const cm of sortedConfigMaps) {
                          const key = configMapKey(cm.metadata.namespace ?? "", cm.metadata.name);
                          if (checked) next.add(key);
                          else next.delete(key);
                        }
                        return next;
                      });
                    }}
                    menuOpenKey={configMapMenuOpenKey}
                    setMenuOpenKey={setConfigMapMenuOpenKey}
                    rowBusyKey={configMapRowBusyKey}
                    setRowBusyKey={setConfigMapRowBusyKey}
                    openDescribe={openDescribeForConfigMap}
                    openEditYamlTab={openEditConfigMapYamlTab}
                    openConfigEditorTab={openConfigMapEditorTab}
                    downloadYaml={downloadConfigMapYaml}
                    copyName={copyName}
                    setActionConfirm={openAuditedActionConfirm}
                    onDeletedOne={(ns, name) => {
                      setConfigMapItems((prev) =>
                        prev.filter((it) => !((it.metadata.namespace ?? "") === ns && it.metadata.name === name)),
                      );
                    }}
                    setToastMessage={setToastMessage}
                    setError={setError}
                    deleteConfigMapApi={deleteConfigMap}
                  />
                </>
              ) : currentView === "events" ? (
                <>
                  <EventsListTable
                    sortedRows={sortedEvents}
                    eventsLoading={eventLoading}
                    listSort={eventsListSort}
                    setListSort={setEventsListSort}
                    columnWidths={eventColumnWidths}
                    beginResize={beginResizeEvent}
                    totalWidth={eventTableTotalWidth}
                    listAgeNow={listAgeNow}
                    openDescribe={openDescribeForEvent}
                    onJumpToResource={jumpFromEventToResource}
                    nodesNavBlocked={nodesNavBlockedGlobal}
                  />
                </>
              ) : currentView === "nodes" ? (
                <>
                  {nodesPermissionDenied ? (
                    <ResourceAccessDeniedState
                      resourceLabel="Nodes"
                      title="当前身份无权查看 Nodes"
                      description={
                        <>
                          <p style={{ margin: "0 0 10px" }}>
                            当前集群身份没有查看 Nodes（集群级资源）的权限。
                          </p>
                          <p style={{ margin: "0 0 10px" }}>
                            如需使用此功能，请联系集群管理员为当前 kubeconfig
                            授予相应的只读权限（例如对 <code style={{ color: "var(--wl-text-secondary)" }}>nodes</code>{" "}
                            资源的 list/get/watch）。
                          </p>
                          <p style={{ margin: 0, fontSize: 12, color: "var(--wl-text-muted)" }}>
                            Nodes 属于集群级资源，通常需要额外的 RBAC 配置。
                          </p>
                        </>
                      }
                      technicalSummary={nodesAccessTechnicalSummary ?? undefined}
                    />
                  ) : (
                    <NodesListTable
                      sortedRows={sortedNodes as NodeListRow[]}
                      nodesLoading={nodeLoading}
                      listSort={nodesListSort}
                      setListSort={setNodesListSort}
                      columnWidths={nodeColumnWidths}
                      beginResize={beginResizeNode}
                      totalWidth={nodeTableTotalWidth}
                      pods={pods}
                      listAgeNow={listAgeNow}
                      effectiveClusterId={effectiveClusterId}
                      menuOpenKey={nodeMenuOpenKey}
                      setMenuOpenKey={setNodeMenuOpenKey}
                      rowBusyKey={nodeRowBusyKey}
                      setRowBusyKey={setNodeRowBusyKey}
                      openDescribe={openDescribeForNode}
                      openEditTab={openEditNodeTab}
                      copyName={copyName}
                    />
                  )}
                </>
              ) : (
                <ResourceTable
                  title=""
                  columns={genericColumns}
                  items={filteredResourceItems}
                  getKey={(i) => (i.metadata?.uid as string) ?? i.metadata?.name ?? ""}
                  loading={resourceLoading}
                />
              )
            )}
          </div>
        </main>
      </div>

      <BottomPanel
        tabs={panelTabs}
        activeTabId={activePanelTabId}
        onActiveTab={activatePanelTab}
        onCloseTab={closePanelTab}
        onCloseAll={() => { setPanelTabs([]); setActivePanelTabId(null); }}
        heightRatio={panelHeightRatio}
        onHeightRatioChange={setPanelHeightRatio}
        minimized={panelMinimized}
        onMinimizedChange={setPanelMinimized}
        onToast={setToastMessage}
        onEditSaved={(tab, result) => {
          const scope = activeClusterNsRef.current;
          if (scope.clusterId !== tab.clusterId ||
              (tab.namespace && scope.namespace && scope.namespace !== tab.namespace)) return;
          if (tab.yamlKind === "deployment" && result) {
            setDeploymentItems((prev) => mergeDeploymentIntoList(prev, result));
          }
          if (tab.yamlKind === "statefulset" && result) {
            setStatefulsetItems((prev) => mergeDeploymentIntoList(prev, result));
          }
          if (tab.yamlKind === "ingress" && result) {
            setIngressItems((prev) => mergeDeploymentIntoList(prev, result));
          }
          if (tab.yamlKind === "service" && result) {
            setServiceItems((prev) => mergeDeploymentIntoList(prev, result));
          }
          if (tab.yamlKind === "pvc" && result) {
            setPvcItems((prev) => mergeDeploymentIntoList(prev, result));
          }
          if ((tab.yamlKind === "configmap" || tab.type === "config-editor") && result) {
            setConfigMapItems((prev) => mergeDeploymentIntoList(prev as unknown as K8sItem[], result) as unknown as ConfigMap[]);
            if (describeTarget?.kind === "configmap") refreshDescribe();
          }
          if (tab.yamlKind === "node" && result) {
            setNodeItems((prev) => mergeDeploymentIntoList(prev, result));
          }
          if (tab.type === "secret-editor" && describeTarget?.kind === "secret" &&
              describeTarget.clusterId === tab.clusterId && describeTarget.namespace === tab.namespace &&
              describeTarget.name === tab.pod) {
            refreshDescribe();
          }
        }}
      />
      </>
      )}

      {/* Describe 右侧弹层（Pod / Deployment 共用容器） */}
      {describeTarget && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 150,
            pointerEvents: "none",
          }}
        >
          {/* 半透明遮罩，点击关闭 Describe 视图 */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundColor: "rgba(0,0,0,0.45)",
              pointerEvents: "auto",
            }}
            onClick={() => setDescribeTarget(null)}
          />

          {/* 可拖拽调整宽度的 Describe 面板 */}
          <div
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              width: `${Math.round(describeWidthRatio * 100)}vw`,
              backgroundColor: "var(--wl-bg-table)",
              borderLeft: "1px solid var(--wl-border-sidebar)",
              pointerEvents: "auto",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {/* 左侧拖拽条 */}
            <div
              role="presentation"
              onMouseDown={(e) => {
                e.preventDefault();
                setDescribeDragging(true);
                describeDragStartX.current = e.clientX;
                describeDragStartRatio.current = describeWidthRatio;
              }}
              style={{
                position: "absolute",
                left: -4,
                top: 0,
                bottom: 0,
                width: 8,
                cursor: "ew-resize",
              }}
              title="拖拽调整宽度"
            />

            {/* 标题栏 */}
            <div
              style={{
                position: "sticky",
                top: 0,
                zIndex: 1,
                padding: "10px 16px",
                borderBottom: "1px solid var(--wl-border-sidebar)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                backgroundColor: "var(--wl-bg-table)",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>
                  {describeTarget.kind === "event"
                    ? "Event"
                    : describeTarget.kind === "deployment"
                      ? "Deployment"
                      : describeTarget.kind === "statefulset"
                        ? "StatefulSet"
                        : describeTarget.kind === "ingress"
                          ? "Ingress"
                          : describeTarget.kind === "service"
                            ? "Service"
                            : describeTarget.kind === "pvc"
                              ? "PersistentVolumeClaim"
                              : describeTarget.kind === "configmap"
                                ? "ConfigMap"
                              : describeTarget.kind === "secret"
                                ? "Secret"
                              : describeTarget.kind === "node"
                                ? "Node"
                                : "Pod"}
                  :{" "}
                  {describeTarget.kind === "event"
                    ? describeTarget.row.reason || describeTarget.row.metadata?.name || "—"
                    : describeTarget.kind === "node"
                      ? describeTarget.name
                      : `${describeTarget.namespace}/${describeTarget.name}`}
                </span>
                {describeError && (
                  <span style={{ fontSize: 12, color: "#f97373", marginTop: 2 }}>错误：{describeError}</span>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <button
                  type="button"
                  onClick={() =>
                    describeTarget.kind === "event"
                      ? copyName(
                          `${describeTarget.row.metadata?.namespace ?? ""}/${describeTarget.row.metadata?.name ?? ""} ${describeTarget.row.reason ?? ""}`.trim(),
                        )
                      : copyName(
                          describeTarget.kind === "node"
                            ? describeTarget.name
                            : `${describeTarget.namespace}/${describeTarget.name}`,
                        )
                  }
                  style={{
                    padding: "2px 6px",
                    borderRadius: 4,
                    border: "1px solid var(--wl-border-strong)",
                    backgroundColor: "var(--wl-bg-table)",
                    color: "var(--wl-text-primary)",
                    cursor: "pointer",
                    fontSize: 12,
                  }}
                  title={
                    describeTarget.kind === "event"
                      ? "复制事件标识与 Reason"
                      : describeTarget.kind === "node"
                        ? "复制节点名称"
                        : "复制 Namespace/资源名称"
                  }
                >
                  复制
                </button>
                {describeTarget.kind !== "event" && (
                  <button
                    type="button"
                    onClick={refreshDescribe}
                    style={{
                      padding: "2px 6px",
                      borderRadius: 4,
                      border: "1px solid var(--wl-border-strong)",
                      backgroundColor: "var(--wl-bg-table)",
                      color: "var(--wl-text-primary)",
                      cursor: describeLoading ? "not-allowed" : "pointer",
                      fontSize: 12,
                    }}
                    disabled={describeLoading}
                    title="手动刷新 Describe 信息"
                  >
                    {describeLoading ? "刷新中…" : "刷新"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDescribeTarget(null)}
                  style={{
                    padding: "4px 8px",
                    borderRadius: 4,
                    border: "1px solid var(--wl-border-strong)",
                    backgroundColor: "var(--wl-bg-control)",
                    color: "var(--wl-text-primary)",
                    cursor: "pointer",
                    fontSize: 12,
                  }}
                >
                  关闭
                </button>
              </div>
            </div>

            {/* 内容区：可滚动 */}
            <div
              style={{
                flex: 1,
                minHeight: 0,
                overflowY: "auto",
                padding: "10px 16px 16px",
              }}
            >
              {describeLoading && describeTarget.kind !== "event" && (
                <div style={{ color: "var(--wl-text-label)" }}>加载 Describe 中…</div>
              )}
              {describeTarget.kind === "event" && (
                <EventDescribeContent
                  event={describeTarget.row}
                  onJumpToResource={jumpFromEventToResource}
                  nodesNavBlocked={nodesNavBlockedGlobal}
                  copyText={copyName}
                />
              )}
              {!describeLoading && describeTarget.kind === "pod" && describePodData &&
                describePodData.pod.metadata.uid === describeTarget.uid && (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <PodDiagnostics data={describePodData} canExec={canPodExec} jump={jumpFromEventToResource}
                    open={(type, container, previous) => {
                      if (!pods.some(p => p.metadata.uid === describePodData.pod.metadata.uid)) {
                        setDescribeError("当前列表中已找不到原 Pod，请刷新后重试");
                        return;
                      }
                      openPanelTab(type, describePodData.pod, container, previous);
                      setDescribeTarget(null);
                    }} />
                  <section>
                    <h4 style={{ margin: "0 0 8px", fontSize: 13, color: "var(--wl-text-primary)" }}>基本信息</h4>
                    <div style={{ fontSize: 12, color: "var(--wl-text-secondary)", lineHeight: 1.6 }}>
                      <div>Namespace：{describePodData.pod.metadata.namespace}</div>
                      <div>Name：{describePodData.pod.metadata.name}</div>
                      <div>
                        Node：{describePodData.pod.spec?.nodeName ?? "-"}
                        {describePodData.pod.status?.hostIP ? ` (${describePodData.pod.status.hostIP})` : ""}
                      </div>
                      <div>Pod IP：{describePodData.pod.status?.podIP ?? "-"}</div>
                      <div>Phase：{describePodData.pod.status?.phase ?? "-"}</div>
                    </div>
                  </section>

                  {(describePodData.pod.metadata.labels || describePodData.pod.metadata.annotations) && (
                    <section>
                      <h4 style={{ margin: "0 0 8px", fontSize: 13, color: "var(--wl-text-primary)" }}>Labels & Annotations</h4>
                      <div style={{ display: "flex", gap: 24, flexWrap: "wrap", fontSize: 12, lineHeight: 1.6 }}>
                        {describePodData.pod.metadata.labels && (
                          <div>
                            <div style={{ marginBottom: 4, color: "var(--wl-text-label)" }}>Labels</div>
                            {Object.entries(describePodData.pod.metadata.labels).map(([k, v]) => (
                              <div key={k}>
                                <span style={{ color: "var(--wl-text-label)" }}>{k}</span>: {v}
                              </div>
                            ))}
                          </div>
                        )}
                        {describePodData.pod.metadata.annotations && (
                          <div>
                            <div style={{ marginBottom: 4, color: "var(--wl-text-label)" }}>Annotations</div>
                            {Object.entries(describePodData.pod.metadata.annotations).map(([k, v]) => (
                              <div key={k}>
                                <span style={{ color: "var(--wl-text-label)" }}>{k}</span>: {v}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </section>
                  )}

                  {describePodData.eventsUnavailable && <div>关联事件不可用，仅显示容器时间线</div>}
                  <DescribeEventsSection title="事件与容器时间线" events={podTimeline(describePodData)} />
                </div>
              )}
              {!describeLoading && describeTarget.kind === "deployment" && describeDeploymentData && (
                <>
                {describeDeploymentData.view.replicaSetUids ? (
                  <ResourceJumpChip label="查看所属 Pods" onClick={() => navigate("pods", null, {
                    workload: "Deployment", name: describeTarget.name, namespace: describeTarget.namespace,
                    ownerUids: describeDeploymentData.view.replicaSetUids ?? [],
                  })} />
                ) : <span>ReplicaSet 关联数据不可用</span>}
                <DeploymentDescribeContent
                  view={describeDeploymentData.view}
                  events={describeDeploymentData.events ?? []}
                  ageLabel={formatAgeFromMetadata(
                    { creationTimestamp: describeDeploymentData.view.creationTimestamp },
                    listAgeNow,
                  )}
                />
                </>
              )}
              {!describeLoading && describeTarget.kind === "statefulset" && describeStatefulSetData && (
                <>
                {describeTarget.uid && <ResourceJumpChip label="查看所属 Pods" onClick={() => navigate("pods", null, {
                  workload: "StatefulSet", name: describeTarget.name, namespace: describeTarget.namespace,
                  ownerUids: [describeTarget.uid!],
                })} />}
                <StatefulSetDescribeContent
                  view={describeStatefulSetData.view}
                  events={describeStatefulSetData.events ?? []}
                  ageLabel={formatAgeFromMetadata(
                    { creationTimestamp: describeStatefulSetData.view.creationTimestamp },
                    listAgeNow,
                  )}
                  childPods={describeStsChildPods}
                  stsName={describeTarget.name}
                />
                </>
              )}
              {!describeLoading && describeTarget.kind === "ingress" && (
                <IngressDescribeContent
                  view={describeIngressData?.view}
                  events={describeIngressData?.events ?? []}
                  ageLabel={formatAgeFromMetadata(
                    { creationTimestamp: describeIngressData?.view?.creationTimestamp },
                    listAgeNow,
                  )}
                  troubleshoot={ingressDescribeTroubleshoot}
                  onJumpServices={jumpIngressToServices}
                  onJumpPods={jumpIngressToPods}
                  onCopyName={copyName}
                />
              )}
              {!describeLoading && describeTarget.kind === "service" && (
                <ServiceDescribeContent
                  view={describeServiceData?.view}
                  events={describeServiceData?.events ?? []}
                  ageLabel={formatAgeFromMetadata(
                    { creationTimestamp: describeServiceData?.view?.creationTimestamp },
                    listAgeNow,
                  )}
                  onJumpSelector={jumpIngressToPods}
                  onJumpPods={jumpServiceToPods}
                  onJumpIngress={jumpServiceToIngress}
                  onCopyName={copyName}
                />
              )}
              {!describeLoading && describeTarget.kind === "configmap" && (
                <ConfigMapDescribeContent
                  view={describeConfigMapData?.view}
                  events={describeConfigMapData?.events ?? []}
                  ageLabel={formatAgeFromMetadata(
                    { creationTimestamp: describeConfigMapData?.view?.creationTimestamp },
                    listAgeNow,
                  )}
                  pods={pods}
                  onCopyName={copyName}
                  onJumpPods={jumpServiceToPods}
                />
              )}
              {!describeLoading && describeTarget.kind === "secret" && describeSecretData && (
                <SecretDescribeContent
                  secret={describeSecretData}
                  now={listAgeNow}
                  pods={describeSecretPods}
                  onCopy={copyName}
                  onJumpPod={jumpServiceToPods}
                />
              )}
              {!describeLoading && describeTarget.kind === "pvc" && (
                <PvcDescribeContent
                  view={describePvcData?.view}
                  events={describePvcData?.events ?? []}
                  ageLabel={formatAgeFromMetadata(
                    { creationTimestamp: describePvcData?.view?.creationTimestamp },
                    listAgeNow,
                  )}
                  pods={pods}
                  onCopyName={copyName}
                  onJumpPods={jumpServiceToPods}
                />
              )}
              {!describeLoading && describeTarget.kind === "node" && (
                <NodeDescribeContent
                  view={describeNodeData?.view}
                  events={describeNodeData?.events ?? []}
                  ageLabel={formatAgeFromMetadata(
                    { creationTimestamp: describeNodeData?.view?.creationTimestamp },
                    listAgeNow,
                  )}
                  pods={pods}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const btnStyle: React.CSSProperties = {
  padding: "4px 8px",
  borderRadius: 4,
  border: "1px solid var(--wl-border-subtle)",
  backgroundColor: "var(--wl-bg-elevated)",
  color: "var(--wl-text-primary)",
  cursor: "pointer",
  fontSize: 12,
  marginRight: 6,
};

/** 三点菜单内按钮用此样式，不设 background/color，由 .wl-menu-item 的 CSS 控制悬停高亮 */
const menuItemStyleForDropdown: React.CSSProperties = {
  display: "block",
  width: "100%",
  padding: "8px 12px",
  border: "none",
  cursor: "pointer",
  fontSize: 13,
  textAlign: "left",
};
