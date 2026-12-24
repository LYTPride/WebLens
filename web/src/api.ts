import axios from "axios";
import { auditReasonHeaders } from "./constants/audit";

export interface ClusterSummary {
  id: string;
  name: string;
  filePath: string;
  context: string;
  /** kubeconfig context 中的默认命名空间，无集群级 list namespaces 权限时可作为唯一选项 */
  defaultNamespace?: string;
}

export interface Pod {
  metadata: {
    name: string;
    namespace: string;
    uid: string;
    creationTimestamp?: string;
    /** 存在时表示 Pod 正在删除，Status 列应展示 Terminating */
    deletionTimestamp?: string;
    ownerReferences?: Array<{ kind: string; name: string; uid?: string; controller?: boolean }>;
    labels?: Record<string, string>;
    annotations?: Record<string, string>;
  };
  status?: {
    phase?: string;
    reason?: string;
    podIP?: string;
    hostIP?: string;
    containerStatuses?: Array<{
      name: string;
      restartCount: number;
      ready: boolean;
      lastState?: { terminated?: { reason?: string; exitCode?: number; finishedAt?: string } };
      state?: {
        running?: { startedAt?: string };
        waiting?: { reason?: string; message?: string };
        terminated?: { reason?: string; message?: string; exitCode?: number; finishedAt?: string };
      };
    }>;
    initContainerStatuses?: Array<{
      name: string;
      restartCount: number;
      ready: boolean;
      lastState?: { terminated?: { reason?: string; exitCode?: number; finishedAt?: string } };
      state?: {
        running?: { startedAt?: string };
        waiting?: { reason?: string; message?: string };
        terminated?: { reason?: string; message?: string; exitCode?: number; finishedAt?: string };
      };
    }>;
  };
  spec?: {
    nodeName?: string;
    imagePullSecrets?: Array<{ name?: string }>;
    containers?: Array<PodContainerEnv & {
      name: string;
      image?: string;
      ports?: Array<{ containerPort?: number; protocol?: string }>;
    }>;
    initContainers?: Array<PodContainerEnv & {
      name: string;
      image?: string;
      ports?: Array<{ containerPort?: number; protocol?: string }>;
    }>;
    ephemeralContainers?: PodContainerEnv[];
    /** 列表接口若带 volumes，可用于展示 Pod 挂载的 PVC 名称 */
    volumes?: Array<{
      name?: string;
      persistentVolumeClaim?: { claimName?: string };
      configMap?: { name?: string; optional?: boolean; items?: Array<{ key?: string; path?: string }> };
      secret?: { secretName?: string };
      projected?: { sources?: Array<{ configMap?: { name?: string }; secret?: { name?: string } }> };
      csi?: { nodePublishSecretRef?: { name?: string } };
    }>;
  };
  // 后端计算得到的健康信息，仅用于前端标签展示与解释
  healthLabel?: "健康" | "关注" | "警告" | "严重";
  healthReasons?: string[];
  healthScore?: number;
}

interface PodContainerEnv {
  envFrom?: Array<{
    configMapRef?: { name?: string; optional?: boolean };
    secretRef?: { name?: string };
  }>;
  env?: Array<{
    name?: string;
    valueFrom?: {
      configMapKeyRef?: { name?: string; key?: string; optional?: boolean };
      secretKeyRef?: { name?: string };
    };
  }>;
}

export interface ContainerFileEntry {
  name: string;
  type: "file" | "dir";
  /** bytes; -1 表示未知 */
  size: number;
  /** 修改时间（Unix 秒），后端 stat 得到；缺省表示未知 */
  mtime?: number;
  group?: string;
  gid?: number;
  permissions?: string;
}

export interface ListContainerFilesResponse {
  path: string;
  items: ContainerFileEntry[];
}

export interface K8sEvent {
  metadata: {
    uid?: string;
    name?: string;
    namespace?: string;
    creationTimestamp?: string;
  };
  type?: string;
  reason?: string;
  message?: string;
  firstTimestamp?: string;
  lastTimestamp?: string;
  count?: number;
  source?: {
    component?: string;
    host?: string;
  };
}

export interface PodDescribe {
  workload?: { kind: string; name: string; uid: string };
  services?: string[];
  servicesUnavailable?: boolean;
  eventsUnavailable?: boolean;
  pod: Pod;
  events: K8sEvent[];
}

/** Deployment Describe 视图块（与后端 DeploymentDescribeView 对齐） */
export interface EnvDescribeView {
  name: string;
  value?: string;
  from?: string;
}

export interface ContainerDescribeView {
  name: string;
  image: string;
  ports?: string[];
  requests?: Record<string, string>;
  limits?: Record<string, string>;
  env?: EnvDescribeView[];
  volumeMounts?: string[];
}

export interface VolumeDescribeView {
  name: string;
  kind: string;
}

export interface K8sTolerationLoose {
  key?: string;
  operator?: string;
  value?: string;
  effect?: string;
  tolerationSeconds?: number;
}

export interface DeploymentReplicaStatusView {
  desired: number;
  updated: number;
  ready: number;
  available: number;
  unavailable: number;
}

export interface RollingUpdateDescribeView {
  maxUnavailable?: string;
  maxSurge?: string;
}

export interface DeploymentConditionView {
  type: string;
  status: string;
  reason?: string;
  message?: string;
  lastTransitionTime?: string;
  lastUpdateTime?: string;
}

export interface DeploymentPodTemplateView {
  containers: ContainerDescribeView[];
  initContainers?: ContainerDescribeView[];
  volumes?: VolumeDescribeView[];
  serviceAccount?: string;
  nodeSelector?: Record<string, string>;
  tolerations?: K8sTolerationLoose[];
}

export interface DeploymentDescribeView {
  uid?: string;
  replicaSetUids?: string[] | null;
  name: string;
  namespace: string;
  creationTimestamp?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  selector?: string;
  replicas: DeploymentReplicaStatusView;
  conditions?: DeploymentConditionView[];
  podTemplate: DeploymentPodTemplateView;
  strategyType: string;
  rollingUpdate?: RollingUpdateDescribeView;
  progressDeadlineSeconds?: number | null;
}

export interface DeploymentDescribe {
  view: DeploymentDescribeView;
  events: K8sEvent[];
}

/** StatefulSet 结构化 Describe（与后端 StatefulSetDescribeView 对齐） */
export interface StatefulSetDescribeView {
  name: string;
  namespace: string;
  serviceName?: string;
  creationTimestamp?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  replicas: number;
  readyReplicas: number;
  currentReplicas: number;
  updatedReplicas: number;
  volumeClaimTemplateNames?: string[];
  strategyType: string;
  rollingPartition?: number | null;
  podManagementPolicy?: string;
}

export interface StatefulSetDescribe {
  view: StatefulSetDescribeView;
  events: K8sEvent[];
}

/** Ingress 结构化 Describe（与后端 IngressDescribeView 对齐） */
export interface IngressRuleRowView {
  host: string;
  path: string;
  pathType: string;
  serviceName: string;
  port: string;
  tlsHint: string;
}

export interface IngressTLSView {
  secretName: string;
  hosts?: string[];
}

export interface IngressBackendView {
  serviceName: string;
  port: string;
}

export interface IngressDescribeView {
  name: string;
  namespace: string;
  ingressClassName?: string;
  creationTimestamp?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  hostCount: number;
  pathCount: number;
  tlsConfigured: boolean;
  hasDefaultBackend: boolean;
  rules: IngressRuleRowView[];
  tls: IngressTLSView[];
  defaultBackend?: IngressBackendView;
}

export interface IngressDescribe {
  view: IngressDescribeView;
  events: K8sEvent[];
}

/** Service 结构化 Describe（与后端 ServiceDescribeView 对齐） */
export interface ServicePortView {
  name: string;
  protocol: string;
  port: number;
  targetPort: string;
  nodePort?: number;
}

export interface ServiceEndpointRowView {
  podUid?: string;
  ip: string;
  ports: string;
  ready: boolean;
  nodeName?: string;
  podName?: string;
  podHealth?: string;
  podPhase?: string;
  note?: string;
}

export interface ServiceIngressRefView {
  ingressName: string;
  host: string;
  path: string;
}

export interface ServiceRelatedPodView {
  uid?: string;
  name: string;
  phase: string;
  healthLabel: string;
}

export interface ServiceDescribeView {
  name: string;
  namespace: string;
  creationTimestamp?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  type: string;
  clusterIP: string;
  externalName?: string;
  sessionAffinity: string;
  loadBalancerIngress?: string[];
  ports: ServicePortView[];
  selector?: Record<string, string>;
  endpointIssue?: string;
  relatedPodsUnavailable?: boolean;
  endpointReadyCount: number;
  endpointNotReadyCount: number;
  endpointRows: ServiceEndpointRowView[];
  relatedPods: ServiceRelatedPodView[];
  referencedByIngresses: ServiceIngressRefView[];
}

export interface ServiceDescribe {
  view: ServiceDescribeView;
  events: K8sEvent[];
}

/** PVC 结构化 Describe（与后端 PvcDescribeView 对齐） */
export interface PvcDescribeView {
  name: string;
  namespace: string;
  statusPhase: string;
  volumeName: string;
  storageClass: string;
  creationTimestamp?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  requestedStorage: string;
  capacity: string;
  accessModes: string;
  volumeMode: string;
  isTerminating: boolean;
}

export interface PvcDescribe {
  view: PvcDescribeView;
  events: K8sEvent[];
}

export interface ConfigMap {
  apiVersion?: string;
  kind?: string;
  metadata: {
    name: string;
    namespace?: string;
    uid?: string;
    creationTimestamp?: string;
    resourceVersion?: string;
    labels?: Record<string, string>;
    annotations?: Record<string, string>;
  };
  data?: Record<string, string>;
  binaryData?: Record<string, string>;
}

export interface ConfigMapDescribeView {
  name: string;
  namespace: string;
  uid?: string;
  creationTimestamp?: string;
  resourceVersion?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  data?: Record<string, string>;
  binaryData?: Record<string, string>;
}

export interface ConfigMapDescribe {
  view: ConfigMapDescribeView;
  events: K8sEvent[];
}

/** Node Describe（与后端 NodeDescribeView 对齐） */
export interface NodeConditionRowView {
  type: string;
  status: string;
  reason?: string;
  message?: string;
}

export interface NodeDescribeView {
  name: string;
  statusDisplay: string;
  roles: string;
  kubeletVersion: string;
  creationTimestamp?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  internalIP: string;
  hostname: string;
  otherAddresses?: string[];
  cpuCapacity: string;
  memoryCapacity: string;
  ephemeralStorage: string;
  maxPods: string;
  allocatableCPU: string;
  allocatableMemory: string;
  unschedulable: boolean;
  taints?: string[];
  conditions?: NodeConditionRowView[];
  osImage: string;
  kernelVersion: string;
  containerRuntime: string;
}

export interface NodeDescribe {
  view: NodeDescribeView;
  events: K8sEvent[];
}

export type AccessRole = "viewer" | "operator";

export type ScopeCapability =
  | "resource.read"
  | "resource.write"
  | "pod.logs"
  | "pod.exec"
  | "file.read"
  | "file.write"
  | "platform.manage"
  | "audit.read";

export interface ScopeGroupSummary {
  id: number;
  name: string;
}

export interface ClusterCombo {
  id: string;
  clusterId: string;
  namespace: string;
  alias?: string;
  group?: ScopeGroupSummary;
  accessRole?: AccessRole;
  capabilities?: ScopeCapability[];
}

/** 从 Pod 取容器名列表（用于 Shell/Logs 子菜单），优先 spec.containers，否则 status.containerStatuses */
export function getPodContainerNames(pod: Pod): string[] {
  const fromSpec = pod.spec?.containers?.map((c) => c.name) ?? [];
  const fromStatus = pod.status?.containerStatuses?.map((c) => c.name) ?? [];
  if (fromSpec.length > 0) return fromSpec;
  return fromStatus.length > 0 ? fromStatus : ["default"];
}

// 与后端同源部署时，直接使用当前站点 origin（协议+主机+端口），避免写死 IP/端口。
// 如果前端被独立静态服务器托管到另一个端口，那么需要用反向代理把 /api 转发到后端。
const baseURL = typeof window !== "undefined" ? window.location.origin : "";

const api = axios.create({
  baseURL,
});

export const WEBLENS_AUTH_EVENT = "weblens-auth-state";

export interface AuthUser {
  id: number;
  username: string;
  role: "admin" | "user";
  isRoot: boolean;
  disabled: boolean;
  mustChangePassword: boolean;
  createdAt?: number;
  updatedAt?: number;
}

export interface AuthEnvelope {
  user: AuthUser;
  scopes: ClusterCombo[];
  idleTimeoutMs: number;
  idleWarningMs: number;
  sessionExpiresAt: number;
  mustChangePassword: boolean;
}

export interface AdminUserRow extends AuthUser {
  scopeCount: number;
}
export interface ScopeGroup {
  id: number;
  name: string;
  description: string;
  sortOrder: number;
  scopeIds: string[];
  scopeCount: number;
  grantCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ScopeGrant {
  scopeId: string;
  role: AccessRole;
}

export interface GroupGrant {
  groupId: number;
  role: AccessRole;
}

export interface UserGrants {
  groupGrants: GroupGrant[];
  scopeGrants: ScopeGrant[];
}

export interface AuditEntry {
  id: number;
  userId?: number;
  username: string;
  action: string;
  method: string;
  path: string;
  clusterId?: string;
  namespace?: string;
  resourceKind?: string;
  resourceName?: string;
  result: "success" | "failure" | "denied";
  statusCode: number;
  operationLog?: string;
  detail?: string;
  createdAt: number;
}


export function emitAuthEvent(code: string, message: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(WEBLENS_AUTH_EVENT, { detail: { code, message } }));
}

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err?.response?.status;
    const code = err?.response?.data?.code as string | undefined;
    const message = err?.response?.data?.error || err?.message || "会话已失效，请重新登录";
    const url = String(err?.config?.url || "");
    const skip = url.includes("/api/auth/login") || url.includes("/api/auth/change-password");
    if (!skip && status === 401) {
      emitAuthEvent(code || "SESSION_EXPIRED", message);
    } else if (code === "USER_DISABLED" || code === "PASSWORD_CHANGE_REQUIRED") {
      emitAuthEvent(code, message);
    }
    return Promise.reject(err);
  },
);

export async function login(username: string, password: string): Promise<AuthEnvelope> {
  const res = await api.post<AuthEnvelope>("/api/auth/login", { username, password });
  return res.data;
}

export async function fetchAuthMe(): Promise<AuthEnvelope> {
  const res = await api.get<AuthEnvelope>("/api/auth/me");
  return res.data;
}

export async function renewAuthSession(): Promise<AuthEnvelope> {
  const res = await api.post<AuthEnvelope>("/api/auth/renew", {});
  return res.data;
}

export async function logoutApi(): Promise<void> {
  await api.post("/api/auth/logout", {});
}

export async function changeOwnPassword(oldPassword: string, newPassword: string): Promise<AuthEnvelope> {
  const res = await api.post<AuthEnvelope>("/api/auth/change-password", { oldPassword, newPassword });
  return res.data;
}

export async function fetchAdminUsers(): Promise<AdminUserRow[]> {
  const res = await api.get<{ items: AdminUserRow[] }>("/api/auth/admin/users");
  return res.data.items;
}

export async function createAdminUser(username: string, role: AuthUser["role"]): Promise<{ user: AuthUser; temporaryPassword: string }> {
  const res = await api.post<{ user: AuthUser; temporaryPassword: string }>("/api/auth/admin/users", { username, role });
  return res.data;
}

export async function setAdminUserEnabled(id: number, enabled: boolean): Promise<void> {
  await api.patch(`/api/auth/admin/users/${encodeURIComponent(String(id))}/enabled`, { enabled });
}

export async function resetAdminUserPassword(id: number): Promise<{ temporaryPassword: string }> {
  const res = await api.post<{ temporaryPassword: string }>(`/api/auth/admin/users/${encodeURIComponent(String(id))}/reset-password`, {});
  return res.data;
}

export async function deleteAdminUser(id: number): Promise<void> {
  await api.delete(`/api/auth/admin/users/${encodeURIComponent(String(id))}`);
}

export async function fetchAdminUserScopes(id: number): Promise<string[]> {
  const res = await api.get<{ scopeIds: string[] }>(`/api/auth/admin/users/${encodeURIComponent(String(id))}/scopes`);
  return res.data.scopeIds;
}

export async function saveAdminUserScopes(id: number, scopeIds: string[]): Promise<void> {
  await api.put(`/api/auth/admin/users/${encodeURIComponent(String(id))}/scopes`, { scopeIds });
}
export async function fetchAdminScopeGroups(): Promise<ScopeGroup[]> {
  const res = await api.get<{ items: ScopeGroup[] }>("/api/auth/admin/scope-groups");
  return res.data.items;
}

export async function createAdminScopeGroup(name: string, description: string): Promise<ScopeGroup> {
  const res = await api.post<ScopeGroup>("/api/auth/admin/scope-groups", { name, description });
  return res.data;
}

export async function updateAdminScopeGroup(
  id: number,
  input: { name: string; description: string; sortOrder: number },
): Promise<void> {
  await api.patch(`/api/auth/admin/scope-groups/${encodeURIComponent(String(id))}`, input);
}

export async function deleteAdminScopeGroup(id: number): Promise<void> {
  await api.delete(`/api/auth/admin/scope-groups/${encodeURIComponent(String(id))}`);
}

export async function saveAdminScopeGroupScopes(id: number, scopeIds: string[]): Promise<void> {
  await api.put(`/api/auth/admin/scope-groups/${encodeURIComponent(String(id))}/scopes`, { scopeIds });
}

export async function fetchAdminUserGrants(id: number): Promise<UserGrants> {
  const res = await api.get<UserGrants>(`/api/auth/admin/users/${encodeURIComponent(String(id))}/grants`);
  return res.data;
}

export async function saveAdminUserGrants(id: number, grants: UserGrants): Promise<void> {
  await api.put(`/api/auth/admin/users/${encodeURIComponent(String(id))}/grants`, grants);
}

export async function fetchAdminAuditLogs(filters?: {
  userId?: number;
  action?: string;
  result?: AuditEntry["result"] | "";
  limit?: number;
}): Promise<AuditEntry[]> {
  const params = new URLSearchParams();
  if (filters?.userId) params.set("userId", String(filters.userId));
  if (filters?.action) params.set("action", filters.action);
  if (filters?.result) params.set("result", filters.result);
  if (filters?.limit) params.set("limit", String(filters.limit));
  const query = params.toString();
  const res = await api.get<{ items: AuditEntry[] }>(
    `/api/auth/admin/audit-logs${query ? `?${query}` : ""}`,
  );
  return res.data.items;
}


export async function fetchClusters() {
  const res = await api.get<{ items: ClusterSummary[] }>("/api/clusters");
  return res.data.items;
}

/** 重新扫描 kubeconfig 目录并返回最新集群列表（用于「刷新」按钮） */
export async function reloadClustersFromBackend() {
  const res = await api.post<{ items: ClusterSummary[] }>("/api/clusters/reload");
  return res.data.items;
}

/** 获取所有预设的作用域（clusterId + namespace，可选别名） */
export async function fetchClusterCombos(): Promise<ClusterCombo[]> {
  const res = await api.get<{ items: ClusterCombo[] }>("/api/cluster-combos");
  return res.data.items;
}

/** 新增或更新一个作用域预设 */
export async function addClusterCombo(
  clusterId: string,
  namespace: string,
  alias: string,
): Promise<ClusterCombo[]> {
  const res = await api.post<{ items: ClusterCombo[] }>("/api/cluster-combos", {
    clusterId,
    namespace,
    alias,
  });
  return res.data.items;
}

/** 更新作用域别名 */
export async function updateClusterComboAlias(id: string, alias: string): Promise<ClusterCombo[]> {
  const res = await api.put<{ items: ClusterCombo[] }>(`/api/cluster-combos/${encodeURIComponent(id)}`, {
    alias,
  });
  return res.data.items;
}

/** 删除一个作用域预设 */
export async function deleteClusterComboApi(id: string): Promise<ClusterCombo[]> {
  const res = await api.delete<{ items: ClusterCombo[] }>(`/api/cluster-combos/${encodeURIComponent(id)}`);
  return res.data.items;
}

/** 测试作用域可用性（返回 ok + 可选错误信息） */
export async function testClusterCombo(id: string): Promise<{ ok: boolean; error?: string }> {
  const res = await api.post<{ ok: boolean; error?: string }>(
    `/api/cluster-combos/${encodeURIComponent(id)}/test`,
    {},
  );
  return res.data;
}

/** 获取平台配置（当前 kubeconfig 目录） */
export async function fetchConfig(): Promise<{ kubeconfigDir: string }> {
  const res = await api.get<{ kubeconfigDir: string }>("/api/config");
  return res.data;
}

/** 设置 kubeconfig 存放目录并重载集群；目录不存在时后端返回 400 */
export async function saveConfig(kubeconfigDir: string): Promise<{ kubeconfigDir: string; items: ClusterSummary[] }> {
  const res = await api.post<{ kubeconfigDir: string; items: ClusterSummary[] }>("/api/config", {
    kubeconfigDir: kubeconfigDir.trim(),
  });
  return res.data;
}

/** 获取指定集群下的命名空间列表（用于命名空间下拉框） */
export async function fetchNamespaces(clusterId: string): Promise<string[]> {
  const res = await api.get<{ items: Array<{ metadata: { name: string } }> }>(
    `/api/clusters/${encodeURIComponent(clusterId)}/namespaces`,
  );
  return (res.data.items || []).map((n) => n.metadata.name).sort();
}

export async function fetchPods(clusterId: string, namespace?: string): Promise<ListWithServerTime<Pod>> {
  const res = await api.get<ListWithServerTime<Pod>>(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods`,
    {
      params: namespace ? { namespace } : {},
      headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
    },
  );
  return { items: res.data.items || [], serverTimeMs: res.data.serverTimeMs };
}

export async function listContainerFiles(
  clusterId: string,
  namespace: string,
  pod: string,
  container: string,
  path: string,
  signal?: AbortSignal,
): Promise<ListContainerFilesResponse> {
  const res = await api.get<ListContainerFilesResponse>(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(pod)}/files`,
    {
      signal,
      params: { container, path },
    },
  );
  return res.data;
}

export async function mkdirInContainer(
  clusterId: string,
  namespace: string,
  pod: string,
  container: string,
  path: string,
): Promise<void> {
  await api.post(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(pod)}/files/mkdir`,
    { path },
    { params: { container } },
  );
}

export async function renameInContainer(
  clusterId: string,
  namespace: string,
  pod: string,
  container: string,
  from: string,
  to: string,
): Promise<void> {
  await api.post(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(pod)}/files/rename`,
    { from, to },
    { params: { container } },
  );
}

export async function deleteInContainer(
  clusterId: string,
  namespace: string,
  pod: string,
  container: string,
  paths: string[],
): Promise<void> {
  await api.post(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(pod)}/files/delete`,
    { paths },
    { params: { container } },
  );
}

export function downloadContainerFilesUrl(
  clusterId: string,
  namespace: string,
  pod: string,
  container: string,
  paths: string[],
): string {
  const base = typeof window !== "undefined" ? window.location.origin : "";
  const url = new URL(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(pod)}/files/download`,
    base,
  );
  url.searchParams.set("container", container);
  url.searchParams.set("completion", "v1");
  paths.forEach((p) => url.searchParams.append("path", p));
  return url.toString();
}

export async function uploadContainerFile(
  clusterId: string,
  namespace: string,
  pod: string,
  container: string,
  dstPath: string,
  file: File,
  opts?: {
    onUploadProgress?: (ev: { loaded: number; total: number | null }) => void;
  },
): Promise<void> {
  const form = new FormData();
  form.set("path", dstPath);
  form.set("file", file);
  await api.post(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(pod)}/files/upload`,
    form,
    {
      params: { container },
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: (e) => {
        const loaded = e.loaded;
        const total =
          typeof e.total === "number" && e.total > 0 ? e.total : file.size > 0 ? file.size : null;
        opts?.onUploadProgress?.({ loaded, total });
      },
    },
  );
}

/**
 * 通过 fetch 拉取容器文件打包（tar），便于统计已接收字节。
 * 后端为流式响应时通常无 Content-Length，此时 total 为 null，仅 loaded 递增，不做假百分比。
 */
export async function downloadContainerArchiveBlob(
  url: string,
  opts?: {
    signal?: AbortSignal;
    onProgress?: (ev: { loaded: number; total: number | null }) => void;
  },
): Promise<Blob> {
  const res = await fetch(url, { credentials: "same-origin", signal: opts?.signal });
  const cl = res.headers.get("content-length");
  const parsed = cl ? parseInt(cl, 10) : NaN;
  const total = !Number.isNaN(parsed) && parsed > 0 ? parsed : null;

  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const text = await res.text();
      try {
        const j = JSON.parse(text) as { error?: string };
        if (j?.error) msg = j.error;
      } catch {
        if (text) msg = text.slice(0, 200);
      }
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }

  let blob: Blob;
  if (!res.body) {
    blob = await res.blob();
  } else {
    const reader = res.body.getReader();
    let loaded = 0;
    const chunks: BlobPart[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value?.byteLength) {
        loaded += value.byteLength;
        chunks.push(value);
        opts?.onProgress?.({ loaded, total });
      }
    }
    blob = new Blob(chunks);
  }
  if (res.headers.get("X-CloudScope-Completion") === "v1") {
    const marker = "CloudScope-Tar-Complete";
    if (await blob.slice(-marker.length).text() !== marker) {
      throw new Error("打包未完成，请检查文件是否可读后重试");
    }
    blob = blob.slice(0, -marker.length);
  }
  if (!blob.size) throw new Error("未收到文件，请检查容器内是否可用 tar");
  return blob;
}

export type PodWatchEventType = "ADDED" | "MODIFIED" | "DELETED" | "ERROR" | "BOOKMARK";

export interface PodWatchEvent {
  type: PodWatchEventType;
  object: Pod;
  serverTimeMs?: number;
}

export interface ResourceWatchEvent<T = any> {
  type: PodWatchEventType;
  object: T;
  serverTimeMs?: number;
}

export interface ListWithServerTime<T> {
  items: T[];
  serverTimeMs?: number;
  resourceVersion?: string;
}

/**
 * 使用后端封装的 Kubernetes Watch API 做 Pod 实时变更监听。
 * 基于 fetch + ReadableStream 逐行读取 JSON 事件。
 */
/** 消费 watch 行流；流正常结束或断开后由外层负责重连 */
async function readWatchLineStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onLine: (line: string) => void,
): Promise<void> {
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (line) onLine(line);
    }
  }
}

export function watchPods(
  clusterId: string,
  namespace: string | undefined,
  opts: {
    onEvent: (ev: PodWatchEvent) => void;
    onError?: (err: Error) => void;
    /** 每次建立新 HTTP 连接并开始读流时调用（含首次与断线重连），用于 list 合并补齐 watch 缺口 */
    onConnectionEstablished?: () => void;
    onConnectionChange?: (state: "实时同步" | "正在重连" | "暂无访问权限") => void;
  },
): () => void {
  const base = typeof window !== "undefined" ? window.location.origin : "";
  const url = new URL(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods/watch`,
    base,
  );
  if (namespace && namespace !== "") {
    url.searchParams.set("namespace", namespace);
  }

  let cancelled = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let fetchAbort: AbortController | null = null;
  const clearReconnect = () => {
    if (reconnectTimer != null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const connect = () => {
    if (cancelled) return;
    fetchAbort = new AbortController();
    let denied = false;
    const sig = fetchAbort.signal;
    fetch(url.toString(), { credentials: "same-origin", signal: sig })
      .then(async (res) => {
        denied = res.status === 403;
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) emitAuthEvent(res.status === 401 ? "SESSION_EXPIRED" : "SCOPE_FORBIDDEN", res.statusText || `HTTP ${res.status}`);
          throw new Error(`HTTP ${res.status}`);
        }
        const reader = res.body?.getReader();
        if (!reader) throw new Error("No response body");
        if (cancelled) return;
        opts.onConnectionChange?.("实时同步");
        opts.onConnectionEstablished?.();
        await readWatchLineStream(reader, (line) => {
          try {
            const ev = JSON.parse(line) as PodWatchEvent;
            if (ev && ev.object && ev.object.metadata) {
              if (
                typeof localStorage !== "undefined" &&
                localStorage.getItem("weblens_debug_pod_age") === "1"
              ) {
                const o = ev.object;
                // eslint-disable-next-line no-console
                console.debug("[weblens watchPods]", ev.type, {
                  name: o.metadata?.name,
                  uid: o.metadata?.uid,
                  creationTimestamp: o.metadata?.creationTimestamp,
                });
              }
              opts.onEvent(ev);
            }
          } catch (e) {
            // eslint-disable-next-line no-console
            console.warn("Failed to parse pods watch event:", e);
          }
        });
      })
      .catch((err: Error) => {
        if (err?.name === "AbortError" || cancelled) return;
        opts.onError?.(err);
      })
      .finally(() => {
        if (cancelled) return;
        opts.onConnectionChange?.(denied ? "暂无访问权限" : "正在重连");
        clearReconnect();
        reconnectTimer = setTimeout(connect, 600);
      });
  };

  connect();

  return () => {
    cancelled = true;
    clearReconnect();
    fetchAbort?.abort();
    fetchAbort = null;
  };
}

/**
 * 通用资源 Watch：基于 `/api/clusters/:id/:resourcePath/watch` 的 JSON 行流。
 * 用于 Deployments / StatefulSets / ... 等列表。
 */
export function watchResourceList<T = any>(
  clusterId: string,
  kind: ResourceKind,
  namespace: string | undefined,
  opts: {
    onEvent: (ev: ResourceWatchEvent<T>) => void;
    onError?: (err: Error) => void;
    onConnectionEstablished?: () => void;
    onConnectionChange?: (state: "实时同步" | "正在重连" | "暂无访问权限") => void;
    resourceVersion?: string;
    /** 接管重连，适用于需要重新 List 获取新版本的资源。 */
    onDisconnect?: (httpStatus?: number) => void;
    /**
     * 返回 false 时不自动重连（用于 401/403 等永久型失败，避免刷屏重试）。
     * httpStatus 来自响应或 Error.message 中的 HTTP nnn（无则 undefined）。
     */
    shouldReconnect?: (err: Error, httpStatus: number | undefined) => boolean;
  },
): () => void {
  const base = typeof window !== "undefined" ? window.location.origin : "";
  const path = resourcePath(kind);
  const url = new URL(
    `/api/clusters/${encodeURIComponent(clusterId)}/${path}/watch`,
    base,
  );
  if (namespace && namespace !== "") {
    url.searchParams.set("namespace", namespace);
  }
  if (opts.resourceVersion) url.searchParams.set("resourceVersion", opts.resourceVersion);

  let cancelled = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let fetchAbort: AbortController | null = null;
  const clearReconnect = () => {
    if (reconnectTimer != null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const connect = () => {
    if (cancelled) return;
    let suppressReconnect = false;
    let httpStatus: number | undefined;
    fetchAbort = new AbortController();
    fetch(url.toString(), { credentials: "same-origin", signal: fetchAbort.signal })
      .then(async (res) => {
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) emitAuthEvent(res.status === 401 ? "SESSION_EXPIRED" : "SCOPE_FORBIDDEN", res.statusText || `HTTP ${res.status}`);
          throw new Error(`HTTP ${res.status}`);
        }
        const reader = res.body?.getReader();
        if (!reader) throw new Error("No response body");
        if (cancelled) return;
        opts.onConnectionChange?.("实时同步");
        opts.onConnectionEstablished?.();
        await readWatchLineStream(reader, (line) => {
          try {
            const ev = JSON.parse(line) as ResourceWatchEvent<T>;
            if (ev && ev.object) {
              opts.onEvent(ev);
            }
          } catch (e) {
            // eslint-disable-next-line no-console
            console.warn("Failed to parse resource watch event:", e);
          }
        });
      })
      .catch((err: Error) => {
        if (err?.name === "AbortError" || cancelled) return;
        opts.onError?.(err);
        const httpMatch = /HTTP (\d{3})/.exec(err.message || "");
        httpStatus = httpMatch ? parseInt(httpMatch[1], 10) : undefined;
        if (opts.shouldReconnect && opts.shouldReconnect(err, httpStatus) === false) {
          suppressReconnect = true;
        }
      })
      .finally(() => {
        if (cancelled) return;
        clearReconnect();
        opts.onConnectionChange?.(httpStatus === 403 ? "暂无访问权限" : "正在重连");
        if (suppressReconnect) return;
        if (opts.onDisconnect) {
          opts.onDisconnect(httpStatus);
          return;
        }
        reconnectTimer = setTimeout(connect, 600);
      });
  };

  connect();

  return () => {
    cancelled = true;
    clearReconnect();
    fetchAbort?.abort();
    fetchAbort = null;
  };
}

/** 获取 Pod Describe 数据（Pod + Events） */
export async function fetchPodDescribe(
  clusterId: string,
  namespace: string,
  pod: string,
): Promise<PodDescribe> {
  const res = await api.get<PodDescribe>(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(pod)}/describe`,
  );
  return res.data;
}

export async function fetchDeploymentDescribe(
  clusterId: string,
  namespace: string,
  name: string,
): Promise<DeploymentDescribe> {
  const res = await api.get<DeploymentDescribe>(
    `/api/clusters/${encodeURIComponent(clusterId)}/deployments/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/describe`,
  );
  return res.data;
}

export function podLogsUrl(clusterId: string, namespace: string, pod: string, opts: {
  container?: string;
  tailLines?: number;
  previous?: boolean;
  timestamps?: boolean;
  download?: boolean;
}) {
  const url = new URL(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(pod)}/logs`,
    window.location.origin,
  );
  if (opts.container) url.searchParams.set("container", opts.container);
  if (opts.tailLines != null) url.searchParams.set("tailLines", String(opts.tailLines));
  if (opts.previous) url.searchParams.set("previous", "true");
  if (opts.timestamps) url.searchParams.set("timestamps", "true");
  if (opts.download) url.searchParams.set("download", "true");
  return url;
}

export async function fetchPodLogs(url: URL, signal: AbortSignal) {
  const res = await api.get<string>(url.toString(), { responseType: "text", signal });
  return { text: res.data, truncated: res.headers["x-log-truncated"] === "true" };
}

/**
 * 实时 follow Pod 日志流；返回取消函数，组件卸载时调用。
 */
export function streamPodLogs(
  clusterId: string,
  namespace: string,
  pod: string,
  opts: {
    container?: string;
    tailLines?: number;
    previous?: boolean;
    timestamps?: boolean;
    sinceTime?: string;
    onChunk: (text: string) => void;
    onError?: (err: Error) => void;
  },
): () => void {
  const ac = new AbortController();
  const url = podLogsUrl(clusterId, namespace, pod, opts);
  if (!opts.previous) url.searchParams.set("follow", "true");
  if (opts.sinceTime) url.searchParams.set("sinceTime", opts.sinceTime);

  fetch(url.toString(), { credentials: "same-origin", signal: ac.signal })
    .then(async (res) => {
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) emitAuthEvent(res.status === 401 ? "SESSION_EXPIRED" : "SCOPE_FORBIDDEN", res.statusText || `HTTP ${res.status}`);
        throw new Error(`HTTP ${res.status}`);
      }
      const reader = res.body?.getReader();
      if (!reader) throw new Error("No body");
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          const tail = decoder.decode();
          if (tail) opts.onChunk(tail);
          break;
        }
        opts.onChunk(decoder.decode(value, { stream: true }));
      }
    })
    .catch((err) => {
      if (err?.name === "AbortError") return;
      opts.onError?.(err);
    });

  return () => ac.abort();
}

/** 获取 Pod 原始 YAML（用于编辑） */
export async function fetchPodYaml(
  clusterId: string,
  namespace: string,
  pod: string,
): Promise<string> {
  const res = await api.get<string>(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(pod)}/yaml`,
    { responseType: "text" },
  );
  return res.data;
}

/** 应用 Pod YAML 更新 */
export async function applyPodYaml(
  clusterId: string,
  namespace: string,
  pod: string,
  yamlBody: string,
  auditReason: string,
): Promise<void> {
  await api.put(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(pod)}`,
    yamlBody,
    { headers: { "Content-Type": "text/yaml", ...auditReasonHeaders(auditReason) } },
  );
}

/** 删除 Pod */
export async function deletePod(clusterId: string, namespace: string, pod: string, auditReason: string): Promise<void> {
  await api.delete(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(pod)}`,
    { headers: auditReasonHeaders(auditReason) },
  );
}

/** 强制删除指定 UID 的 Pod，避免删到同名替代实例。 */
export async function forceDeletePod(
  clusterId: string,
  namespace: string,
  pod: string,
  uid: string,
  auditReason: string,
): Promise<void> {
  await api.delete(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(pod)}/force-delete`,
    { params: { uid }, headers: auditReasonHeaders(auditReason) },
  );
}

/** Deployment YAML（编辑） */
export async function fetchDeploymentYaml(
  clusterId: string,
  namespace: string,
  name: string,
): Promise<string> {
  const res = await api.get<string>(
    `/api/clusters/${encodeURIComponent(clusterId)}/deployments/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/yaml`,
    { responseType: "text" },
  );
  return res.data;
}

/** 应用 Deployment YAML，返回更新后的对象（JSON） */
export async function applyDeploymentYaml(
  clusterId: string,
  namespace: string,
  name: string,
  yamlBody: string,
  auditReason: string,
): Promise<unknown> {
  const res = await api.put(
    `/api/clusters/${encodeURIComponent(clusterId)}/deployments/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
    yamlBody,
    { headers: { "Content-Type": "text/yaml", ...auditReasonHeaders(auditReason) } },
  );
  return res.data;
}

export async function scaleDeployment(
  clusterId: string,
  namespace: string,
  name: string,
  replicas: number,
  auditReason: string,
): Promise<unknown> {
  const res = await api.patch(
    `/api/clusters/${encodeURIComponent(clusterId)}/deployments/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/scale`,
    { replicas },
    { headers: auditReasonHeaders(auditReason) },
  );
  return res.data;
}

export async function restartDeployment(
  clusterId: string,
  namespace: string,
  name: string,
  auditReason: string,
): Promise<unknown> {
  const res = await api.post(
    `/api/clusters/${encodeURIComponent(clusterId)}/deployments/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/restart`,
    undefined,
    { headers: auditReasonHeaders(auditReason) },
  );
  return res.data;
}

export async function deleteDeployment(
  clusterId: string,
  namespace: string,
  name: string,
  auditReason: string,
): Promise<void> {
  await api.delete(
    `/api/clusters/${encodeURIComponent(clusterId)}/deployments/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
    { headers: auditReasonHeaders(auditReason) },
  );
}

export async function fetchStatefulSetDescribe(
  clusterId: string,
  namespace: string,
  name: string,
): Promise<StatefulSetDescribe> {
  const res = await api.get<StatefulSetDescribe>(
    `/api/clusters/${encodeURIComponent(clusterId)}/statefulsets/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/describe`,
  );
  return res.data;
}

export async function fetchStatefulSetYaml(
  clusterId: string,
  namespace: string,
  name: string,
): Promise<string> {
  const res = await api.get<string>(
    `/api/clusters/${encodeURIComponent(clusterId)}/statefulsets/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/yaml`,
    { responseType: "text" },
  );
  return res.data;
}

export async function applyStatefulSetYaml(
  clusterId: string,
  namespace: string,
  name: string,
  yamlBody: string,
  auditReason: string,
): Promise<unknown> {
  const res = await api.put(
    `/api/clusters/${encodeURIComponent(clusterId)}/statefulsets/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
    yamlBody,
    { headers: { "Content-Type": "text/yaml", ...auditReasonHeaders(auditReason) } },
  );
  return res.data;
}

export async function scaleStatefulSet(
  clusterId: string,
  namespace: string,
  name: string,
  replicas: number,
  auditReason: string,
): Promise<unknown> {
  const res = await api.patch(
    `/api/clusters/${encodeURIComponent(clusterId)}/statefulsets/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/scale`,
    { replicas },
    { headers: auditReasonHeaders(auditReason) },
  );
  return res.data;
}

export async function restartStatefulSet(
  clusterId: string,
  namespace: string,
  name: string,
  auditReason: string,
): Promise<unknown> {
  const res = await api.post(
    `/api/clusters/${encodeURIComponent(clusterId)}/statefulsets/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/restart`,
    undefined,
    { headers: auditReasonHeaders(auditReason) },
  );
  return res.data;
}

export async function deleteStatefulSet(
  clusterId: string,
  namespace: string,
  name: string,
  auditReason: string,
): Promise<void> {
  await api.delete(
    `/api/clusters/${encodeURIComponent(clusterId)}/statefulsets/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
    { headers: auditReasonHeaders(auditReason) },
  );
}

export async function fetchIngressDescribe(
  clusterId: string,
  namespace: string,
  name: string,
): Promise<IngressDescribe> {
  const res = await api.get<IngressDescribe>(
    `/api/clusters/${encodeURIComponent(clusterId)}/ingresses/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/describe`,
  );
  return res.data;
}

export async function fetchIngressYaml(
  clusterId: string,
  namespace: string,
  name: string,
): Promise<string> {
  const res = await api.get<string>(
    `/api/clusters/${encodeURIComponent(clusterId)}/ingresses/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/yaml`,
    { responseType: "text" },
  );
  return res.data;
}

export async function applyIngressYaml(
  clusterId: string,
  namespace: string,
  name: string,
  yamlBody: string,
  auditReason: string,
): Promise<unknown> {
  const res = await api.put(
    `/api/clusters/${encodeURIComponent(clusterId)}/ingresses/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
    yamlBody,
    { headers: { "Content-Type": "text/yaml", ...auditReasonHeaders(auditReason) } },
  );
  return res.data;
}

export async function deleteIngress(
  clusterId: string,
  namespace: string,
  name: string,
  auditReason: string,
): Promise<void> {
  await api.delete(
    `/api/clusters/${encodeURIComponent(clusterId)}/ingresses/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
    { headers: auditReasonHeaders(auditReason) },
  );
}

export async function fetchServiceDescribe(
  clusterId: string,
  namespace: string,
  name: string,
): Promise<ServiceDescribe> {
  const res = await api.get<ServiceDescribe>(
    `/api/clusters/${encodeURIComponent(clusterId)}/services/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/describe`,
  );
  return res.data;
}

export async function fetchServiceYaml(
  clusterId: string,
  namespace: string,
  name: string,
): Promise<string> {
  const res = await api.get<string>(
    `/api/clusters/${encodeURIComponent(clusterId)}/services/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/yaml`,
    { responseType: "text" },
  );
  return res.data;
}

export async function applyServiceYaml(
  clusterId: string,
  namespace: string,
  name: string,
  yamlBody: string,
  auditReason: string,
): Promise<unknown> {
  const res = await api.put(
    `/api/clusters/${encodeURIComponent(clusterId)}/services/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
    yamlBody,
    { headers: { "Content-Type": "text/yaml", ...auditReasonHeaders(auditReason) } },
  );
  return res.data;
}

export async function deleteService(
  clusterId: string,
  namespace: string,
  name: string,
  auditReason: string,
): Promise<void> {
  await api.delete(
    `/api/clusters/${encodeURIComponent(clusterId)}/services/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
    { headers: auditReasonHeaders(auditReason) },
  );
}

export async function fetchPvcDescribe(
  clusterId: string,
  namespace: string,
  name: string,
): Promise<PvcDescribe> {
  const res = await api.get<PvcDescribe>(
    `/api/clusters/${encodeURIComponent(clusterId)}/persistentvolumeclaims/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/describe`,
  );
  return res.data;
}

export async function fetchPvcYaml(clusterId: string, namespace: string, name: string): Promise<string> {
  const res = await api.get<string>(
    `/api/clusters/${encodeURIComponent(clusterId)}/persistentvolumeclaims/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/yaml`,
    { responseType: "text" },
  );
  return res.data;
}

export async function applyPvcYaml(
  clusterId: string,
  namespace: string,
  name: string,
  yamlBody: string,
  auditReason: string,
): Promise<unknown> {
  const res = await api.put(
    `/api/clusters/${encodeURIComponent(clusterId)}/persistentvolumeclaims/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
    yamlBody,
    { headers: { "Content-Type": "text/yaml", ...auditReasonHeaders(auditReason) } },
  );
  return res.data;
}

export async function deletePvc(clusterId: string, namespace: string, name: string, auditReason: string): Promise<void> {
  await api.delete(
    `/api/clusters/${encodeURIComponent(clusterId)}/persistentvolumeclaims/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
    { headers: auditReasonHeaders(auditReason) },
  );
}

export async function fetchConfigMapDescribe(
  clusterId: string,
  namespace: string,
  name: string,
): Promise<ConfigMapDescribe> {
  const res = await api.get<ConfigMapDescribe>(
    `/api/clusters/${encodeURIComponent(clusterId)}/configmaps/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/describe`,
  );
  return res.data;
}

export async function fetchConfigMapYaml(clusterId: string, namespace: string, name: string): Promise<string> {
  const res = await api.get<string>(
    `/api/clusters/${encodeURIComponent(clusterId)}/configmaps/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/yaml`,
    { responseType: "text" },
  );
  return res.data;
}

export async function applyConfigMapYaml(
  clusterId: string,
  namespace: string,
  name: string,
  yamlBody: string,
  auditReason: string,
): Promise<ConfigMap> {
  const res = await api.put<ConfigMap>(
    `/api/clusters/${encodeURIComponent(clusterId)}/configmaps/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
    yamlBody,
    { headers: { "Content-Type": "text/yaml", ...auditReasonHeaders(auditReason) } },
  );
  return res.data;
}

export async function deleteConfigMap(clusterId: string, namespace: string, name: string, auditReason: string): Promise<void> {
  await api.delete(
    `/api/clusters/${encodeURIComponent(clusterId)}/configmaps/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`,
    { headers: auditReasonHeaders(auditReason) },
  );
}

export type ConfigMapBatchItem = { namespace: string; name: string };

export async function batchDeleteConfigMaps(clusterId: string, items: ConfigMapBatchItem[], auditReason: string): Promise<void> {
  await api.post(
    `/api/clusters/${encodeURIComponent(clusterId)}/configmaps/batch-delete`,
    { items },
    { headers: auditReasonHeaders(auditReason) },
  );
}

export async function exportConfigMapsYaml(clusterId: string, items: ConfigMapBatchItem[]): Promise<string> {
  const res = await api.post<string>(
    `/api/clusters/${encodeURIComponent(clusterId)}/configmaps/export`,
    { items },
    { responseType: "text" },
  );
  return res.data;
}

export interface SecretSummary {
  metadata: {
    name: string;
    namespace: string;
    uid: string;
    creationTimestamp?: string;
    resourceVersion: string;
  };
  type: string;
  immutable: boolean;
  keyCount: number;
}

export interface SecretKeys {
  secret: SecretSummary;
  keys: string[];
}

export type SecretValueEncoding = "text" | "base64";

function secretUrl(clusterId: string, namespace: string, name: string): string {
  return `/api/clusters/${encodeURIComponent(clusterId)}/secrets/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`;
}

export async function fetchSecretDescribe(
  clusterId: string, namespace: string, name: string, signal: AbortSignal,
): Promise<SecretSummary> {
  const res = await api.get<SecretSummary>(`${secretUrl(clusterId, namespace, name)}/describe`, { signal });
  return res.data;
}

export async function fetchSecretYaml(clusterId: string, namespace: string, name: string, signal: AbortSignal): Promise<string> {
  const res = await api.get<string>(`${secretUrl(clusterId, namespace, name)}/yaml`, { responseType: "text", signal });
  return res.data;
}

export async function fetchSecretKeys(clusterId: string, namespace: string, name: string, signal: AbortSignal): Promise<SecretKeys> {
  const res = await api.get<SecretKeys>(`${secretUrl(clusterId, namespace, name)}/keys`, { signal });
  return res.data;
}

export async function updateSecretKey(
  clusterId: string,
  { metadata }: SecretSummary,
  key: string,
  value: string,
  encoding: SecretValueEncoding,
  auditReason: string,
): Promise<SecretSummary> {
  const { namespace, name, uid, resourceVersion } = metadata;
  const res = await api.patch<SecretSummary>(
    secretUrl(clusterId, namespace, name),
    { uid, resourceVersion, key, value, encoding },
    { headers: auditReasonHeaders(auditReason) },
  );
  return res.data;
}

export async function deleteSecret(clusterId: string, { metadata }: SecretSummary, auditReason: string): Promise<void> {
  await api.delete(secretUrl(clusterId, metadata.namespace, metadata.name), {
    params: { uid: metadata.uid },
    headers: auditReasonHeaders(auditReason),
  });
}

export async function fetchNodeDescribe(clusterId: string, name: string): Promise<NodeDescribe> {
  const res = await api.get<NodeDescribe>(
    `/api/clusters/${encodeURIComponent(clusterId)}/nodes/${encodeURIComponent(name)}/describe`,
  );
  return res.data;
}

export async function fetchNodeYaml(clusterId: string, name: string): Promise<string> {
  const res = await api.get<string>(
    `/api/clusters/${encodeURIComponent(clusterId)}/nodes/${encodeURIComponent(name)}/yaml`,
    { responseType: "text" },
  );
  return res.data;
}

export async function applyNodeYaml(clusterId: string, name: string, yamlBody: string, auditReason: string): Promise<unknown> {
  const res = await api.put(
    `/api/clusters/${encodeURIComponent(clusterId)}/nodes/${encodeURIComponent(name)}`,
    yamlBody,
    { headers: { "Content-Type": "text/yaml", ...auditReasonHeaders(auditReason) } },
  );
  return res.data;
}

/** 通用：按资源路径拉取 items（用于 Deployments / StatefulSets / ...） */
export async function fetchResourceList<T = unknown>(
  clusterId: string,
  resourcePath: string,
  namespace?: string,
  signal?: AbortSignal,
): Promise<ListWithServerTime<T>> {
  const res = await api.get<ListWithServerTime<T>>(
    `/api/clusters/${encodeURIComponent(clusterId)}/${resourcePath}`,
    { params: namespace ? { namespace } : {}, signal },
  );
  const { items, serverTimeMs, resourceVersion } = res.data;
  return { items: items || [], serverTimeMs, resourceVersion };
}

export type ResourceKind =
  | "pods"
  | "deployments"
  | "statefulsets"
  | "daemonsets"
  | "jobs"
  | "cronjobs"
  | "events"
  | "configmaps"
  | "secrets"
  | "services"
  | "ingresses"
  | "persistentvolumeclaims"
  /** 仅内部用于 Services 页关联 watch，不出现在侧栏 */
  | "endpoints"
  | "nodes";

/** 返回某资源的 API 路径（不含 /api/clusters/:id/） */
export function resourcePath(kind: ResourceKind): string {
  return kind;
}

/** 构建 Pod Exec WebSocket URL（同源） */
export function podExecWsUrl(
  clusterId: string,
  namespace: string,
  pod: string,
  container?: string,
): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const u = new URL(
    `/api/clusters/${encodeURIComponent(clusterId)}/pods/${encodeURIComponent(namespace)}/${encodeURIComponent(pod)}/exec`,
    origin,
  );
  if (container) u.searchParams.set("container", container);
  u.searchParams.set("resize", "v1");
  return (u.protocol === "https:" ? "wss:" : "ws:") + "//" + u.host + u.pathname + u.search;
}

