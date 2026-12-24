import { PodContainerMenu } from "./PodContainerMenu";
import { type Operation } from "../utils/operationProgress";
import { type ResourceTarget } from "../utils/resourceNavigation";
import React from "react";
import { Pod, getPodContainerNames, deletePod } from "../api";
import { ListAgeCell } from "./ListAge";
import { ResourceTableBody, useRowActions } from "./ResourceTableBody";
import { ResizableTh } from "./ResizableTh";
import { SelectionHeaderCell } from "./SelectionHeaderCell";
import { isPodSortableColumnKey, type ResourceListSortState, type PodSortKey } from "../utils/resourceListSort";
import { getPodStatusInfo } from "../utils/podTableStatus";
import { PodHealthPill, PodListStatusPill } from "./PodStatusPills";
import { ResourceRowMenuItem } from "./ResourceRowMenu";
import { DropdownMenuPortal } from "./DropdownMenuPortal";
import { type AuditedActionConfirmRequest } from "./AuditReasonDialog";
import { formatAgeFromMetadata, readCreationTimestampFromMetadata } from "../utils/k8sCreationTimestamp";
import { trackUsage } from "../utils/usageAnalytics";
import { CopyIcon } from "./icons/CopyIcon";

import {
  loggedPodAgeRowByUid,
  POD_COLUMN_KEYS,
  POD_COLUMN_DEFAULTS,
  nsNameRowKey,
  LIST_SELECT_COL_WIDTH,
  thStyle,
  tdStyle,
} from "../resourceList/tableDefinitions";

interface Props {
  pods: Pod[];
  exactTarget: ResourceTarget | null;
  syncState: string;
  podTableTotalWidth: number;
  podColumnWidths: Record<string, number>;
  canResourceWrite: boolean;
  podTableHeaderSelectRef: React.RefObject<HTMLInputElement>;
  sortedPods: Pod[];
  setSelectedPodKeys: React.Dispatch<React.SetStateAction<Set<string>>>;
  podsListSort: ResourceListSortState<PodSortKey>;
  setPodsListSort: React.Dispatch<React.SetStateAction<ResourceListSortState<PodSortKey>>>;
  beginResizePod: (colKey: (typeof POD_COLUMN_KEYS)[number]) => (e: React.MouseEvent) => void;
  listAgeNow: number;
  podMenuOpenKey: string | null;
  selectedPodKeys: Set<string>;
  openDescribeForPod: (pod: Pod) => void;
  copyName: (value: string) => void;
  podMenuTriggerRef: React.RefObject<HTMLButtonElement>;
  setPodMenuOpenKey: React.Dispatch<React.SetStateAction<string | null>>;
  canPodExec: boolean;
  openEditTab: (pod: Pod) => void;
  effectiveClusterId: string | null;
  openAuditedActionConfirm: (request: AuditedActionConfirmRequest) => void;
  trackOperation: (task: Operation | null) => void;
  usageScopeFields: () => { scope_alias: string; cluster_id: string; namespace: string; };
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  openForceDelete: (targets: Pod[]) => void;
  openPanelTab: (type: "shell" | "logs", pod: Pod, container: string, previous?: boolean) => void;
}

export function PodsListTable({
  pods, exactTarget, syncState, podTableTotalWidth, podColumnWidths, canResourceWrite,
  podTableHeaderSelectRef, sortedPods, setSelectedPodKeys, podsListSort, setPodsListSort,
  beginResizePod, listAgeNow, podMenuOpenKey, selectedPodKeys,
  openDescribeForPod, copyName, podMenuTriggerRef, setPodMenuOpenKey,
  canPodExec, openEditTab, effectiveClusterId,
  openAuditedActionConfirm, trackOperation, usageScopeFields, setError, openForceDelete,
  openPanelTab,
}: Props) {
  const actions = useRowActions({
    openDescribeForPod, copyName, openEditTab, openAuditedActionConfirm, trackOperation, usageScopeFields,
    openForceDelete, openPanelTab,
  });

  return (
    <>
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
                  sort={isPodSortableColumnKey(key) ? {
                    initialDirection: key === "health" ? "desc" : "asc",
                    direction: podsListSort?.key === key ? podsListSort.direction : null,
                    onChange: (direction) => setPodsListSort({ key, direction }),
                  } : undefined}
                  width={w}
                  thBase={thStyle}
                  onResizeStart={beginResizePod(key)}
                />
              );
            })}
          </tr>
        </thead>
        <ResourceTableBody rows={sortedPods} sort={podsListSort}
          placeholder={!pods.length && !exactTarget && syncState === "实时同步" && (
            <tr data-placeholder="" className="wl-table-row">
              <td colSpan={POD_COLUMN_KEYS.length + 1} style={{ ...tdStyle, textAlign: "center", color: "var(--wl-text-secondary)" }}>
                当前作用域暂无 Pod
              </td>
            </tr>
          )}
          inputs={(_row, key) => [
            podMenuOpenKey === key, canResourceWrite, selectedPodKeys.has(key), canPodExec,
            effectiveClusterId,
          ]}
        >
          {(p) => {
            const { text: statusText, restarts } = getPodStatusInfo(p);
            const node = p.spec?.nodeName ?? "-";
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
                  ageLabel: formatAgeFromMetadata(p.metadata, listAgeNow),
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
                className={`wl-table-row${isMenuOpen ? " wl-table-row--menu-open" : ""}`}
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
                        onClick={() => actions.current.openDescribeForPod(p)}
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
                      onClick={() => actions.current.copyName(p.metadata.name)}
                      title="复制 Pod 名称"
                      aria-label={`复制 Pod 名称：${p.metadata.name}`}
                    >
                      <CopyIcon />
                    </button>
                  </span>
                </td>
                <td style={baseCellNoWrap} title={p.metadata.namespace}>{p.metadata.namespace}</td>
                <td style={baseCellNoWrap} title={node}>{node}</td>
                <ListAgeCell metadata={p.metadata} style={baseCellNoWrap} title />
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
                      aria-expanded={isMenuOpen}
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
                      }}
                      triggerRef={podMenuTriggerRef}
                      align="right"
                      surfaceClassName="wl-row-menu"
                    >
                      <PodContainerMenu
                        containers={containers}
                        canPodExec={canPodExec}
                        onSelect={(kind, container) => actions.current.openPanelTab(kind, p, container)}
                      />
                      <ResourceRowMenuItem
                        icon="edit"
                        onClick={() => actions.current.openEditTab(p)}
                      >
                        {canResourceWrite ? "Edit" : "View YAML"}
                      </ResourceRowMenuItem>
                      <ResourceRowMenuItem
                        icon="delete"
                        onClick={() => {
                          setPodMenuOpenKey(null);
                          if (!effectiveClusterId) return;
                          const ns = p.metadata.namespace;
                          const name = p.metadata.name;
                          const { openAuditedActionConfirm, trackOperation, usageScopeFields } = actions.current;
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
                        danger
                        hidden={!canResourceWrite}
                      >
                        Delete
                      </ResourceRowMenuItem>
                      {canResourceWrite && (
                        <ResourceRowMenuItem
                          icon="forceDelete"
                          danger
                          onClick={() => actions.current.openForceDelete([p])}
                        >
                          Force Delete
                        </ResourceRowMenuItem>
                      )}
                    </DropdownMenuPortal>
                    )}
                  </div>
                </td>
              </tr>
              );
          }}
        </ResourceTableBody>
      </table>
    </>
  );
}
