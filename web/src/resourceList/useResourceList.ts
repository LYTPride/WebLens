import axios from "axios";
import { useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { fetchResourceList, watchResourceList, type ResourceKind, type ResourceWatchEvent } from "../api";
import { isK8sAccessDeniedError } from "../utils/k8sAccessErrors";
import { applyK8sNamespacedWatchEvent } from "./watchEventReducer";

interface ListContext {
  cluster: string | null;
  namespace: string;
  scope: string;
  view: ResourceKind;
  pageVisible: boolean;
  syncServerClock: (time?: number) => void;
  setConnection: (value: string) => void;
  setSnapshotIssue: (value: string) => void;
  setError: (value: string | null) => void;
  setApplyingSelection: (value: boolean) => void;
  setToastMessage: (value: string) => void;
}

/** 常规命名空间资源。每个实例独立管理订阅和快照，辅助 Watch 由资源页管理。 */
export function useResourceList<T extends { metadata: { name: string; namespace?: string } }>(
  { cluster, namespace, scope, view, pageVisible, syncServerClock, setConnection, setSnapshotIssue,
    setError, setApplyingSelection, setToastMessage }: ListContext,
  kind: ResourceKind,
  nonce: number,
  manual: MutableRefObject<boolean>,
  setItems: Dispatch<SetStateAction<T[]>>,
  setLoading: (loading: boolean) => void,
) {
  const last = useRef<{ scope: string; nonce: number } | null>(null);
  useEffect(() => {
    if (!cluster || !pageVisible || view !== kind) return;
    const ns = namespace || undefined;
    const controller = new AbortController();
    const { signal } = controller;
    const cached = last.current?.scope === scope && last.current.nonce === nonce;
    setLoading(!cached);
    if (cached) setApplyingSelection(false);
    else setError(null);

    // List 返回之前仍立即应用 Watch，并在快照上重放在途事件。
    let pending: Map<string, ResourceWatchEvent<T>> | null = null;
    const load = async () => {
      if (signal.aborted || pending) return;
      const events = new Map<string, ResourceWatchEvent<T>>();
      pending = events;
      try {
        const result = await fetchResourceList<T>(cluster, kind, ns, signal);
        if (signal.aborted) return;
        syncServerClock(result.serverTimeMs);
        // 这里的列表只属于本次作用域，切换时不保留上一命名空间的数据。
        let snapshot = result.items;
        for (const event of events.values()) snapshot = applyK8sNamespacedWatchEvent(snapshot, event, namespace);
        setItems(snapshot);
        last.current = { scope, nonce };
        setSnapshotIssue("");
        setError(null);
        if (manual.current) setToastMessage("列表已刷新");
      } catch (err) {
        if (signal.aborted) return;
        const denied = isK8sAccessDeniedError(err);
        setSnapshotIssue(denied ? "暂无访问权限" : "同步失败，请刷新");
        if (manual.current) setToastMessage("刷新失败，请稍后重试");
        if (!denied) setError(listErrorMessage(err));
      } finally {
        pending = null;
        if (!signal.aborted) {
          manual.current = false;
          setLoading(false);
          setApplyingSelection(false);
        }
      }
    };
    void load();
    const cancel = watchResourceList<T>(cluster, kind, ns, {
      onConnectionChange: state => { if (!signal.aborted) setConnection(state); },
      onConnectionEstablished: load,
      onEvent: event => {
        if (signal.aborted) return;
        syncServerClock(event.serverTimeMs);
        const meta = event.object?.metadata;
        if (pending && meta && ["ADDED", "MODIFIED", "DELETED"].includes(event.type)) {
          pending.set((meta.namespace ?? "") + "/" + meta.name, event);
        }
        setItems(prev => applyK8sNamespacedWatchEvent(prev, event, namespace));
      },
    });
    return () => {
      controller.abort();
      cancel();
    };
  }, [cluster, namespace, scope, kind, view, pageVisible, nonce, manual, setItems, setLoading,
    syncServerClock, setConnection, setSnapshotIssue, setError, setApplyingSelection, setToastMessage]);
}

function listErrorMessage(err: unknown): string {
  if (!axios.isAxiosError(err)) return "加载失败，请稍后重试";
  const { response, message } = err;
  const data = response?.data;
  const hint: Record<string, string> = {
    CLUSTER_NOT_FOUND: "当前集群不存在，请打开顶栏作用域菜单刷新集群列表",
    RESOURCE_NOT_FOUND: "资源不存在，请刷新列表",
    RESOURCE_VERSION_CONFLICT: "资源版本已变化，请重新加载",
    REQUEST_TIMEOUT: "请求超时，请重试",
    CLUSTER_UNAVAILABLE: "无法连接集群，请检查集群配置和连通性",
  };
  const detail = hint[data?.code] || data?.message || data?.error || message || "加载失败，请稍后重试";
  return data?.requestId ? detail + "（请求编号 " + data.requestId + "）" : detail;
}
