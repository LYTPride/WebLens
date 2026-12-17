import { type Operation } from "../utils/operationProgress";
import React, { Fragment } from "react";
import { Pod, getPodContainerNames, deletePod, restartStatefulSet, deleteStatefulSet } from "../api";
import { ListAgeCell } from "./ListAge";
import { ResourceTableBody, useRowActions } from "./ResourceTableBody";
import { ResizableTh } from "./ResizableTh";
import {
  isStatefulSetSortableColumnKey,
  buildStatefulSetSortStats,
  type ResourceListSortState,
  type StatefulSetSortKey,
  type StatefulSetSortRow,
} from "../utils/resourceListSort";
import {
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
import { DropdownMenuPortal } from "./DropdownMenuPortal";
import { type AuditedActionConfirmRequest } from "./AuditReasonDialog";
import {
  STS_POD_EXPAND_COLUMNS,
  STS_POD_EXPAND_DEFAULTS,
  STS_POD_EXPAND_KEYS,
} from "../resourceList/secondaryExpandTableConfig";
import {
  SecondaryExpandTable,
  secondaryExpandActionsCellStyle,
  secondaryExpandDataCellStyle,
  secondaryExpandTdBase,
} from "./SecondaryExpandTable";
import { trackUsage } from "../utils/usageAnalytics";
import { CopyIcon } from "./icons/CopyIcon";

import {
  STS_COLUMN_KEYS,
  STS_COLUMN_DEFAULTS,
  mergeDeploymentIntoList,
  thStyle,
  tdStyle,
  K8sItem,
  StatefulSetRow,
} from "../resourceList/tableDefinitions";

interface Props {
  stsTableTotalWidth: number;
  stsColumnWidths: Record<string, number>;
  statefulsetsListSort: ResourceListSortState<StatefulSetSortKey>;
  setStatefulsetsListSort: React.Dispatch<React.SetStateAction<ResourceListSortState<StatefulSetSortKey>>>;
  beginResizeSts: (colKey: (typeof STS_COLUMN_KEYS)[number]) => (e: React.MouseEvent) => void;
  statefulsetLoading: boolean;
  statefulsetItems: K8sItem[];
  sortedStatefulSets: StatefulSetSortRow[];
  statefulsetMenuOpenKey: string | null;
  statefulsetRowBusyKey: string | null;
  statefulsetStsStatsByKey: Map<string, { owned: Pod[]; stats: ReturnType<typeof buildStatefulSetSortStats>; }>;
  expandedStatefulSetKeys: Set<string>;
  setExpandedStatefulSetKeys: React.Dispatch<React.SetStateAction<Set<string>>>;
  openDescribeForStatefulSet: (s: StatefulSetRow) => void;
  copyName: (value: string) => void;
  statefulsetMenuTriggerRef: React.RefObject<HTMLButtonElement>;
  effectiveClusterId: string | null;
  setStatefulsetMenuOpenKey: React.Dispatch<React.SetStateAction<string | null>>;
  menuItemStyleForDropdown: React.CSSProperties;
  canResourceWrite: boolean;
  setConfirmZero: React.Dispatch<React.SetStateAction<boolean>>;
  setDeployScaleInput: React.Dispatch<React.SetStateAction<string>>;
  setDeployScaleModal: React.Dispatch<React.SetStateAction<{ clusterId: string; namespace: string; name: string; current: number; resource: "deployment" | "statefulset"; auditReason: string; } | null>>;
  openAuditedActionConfirm: (request: AuditedActionConfirmRequest) => void;
  setStatefulsetRowBusyKey: React.Dispatch<React.SetStateAction<string | null>>;
  usageScopeFields: () => { scope_alias: string; cluster_id: string; namespace: string; };
  setStatefulsetItems: React.Dispatch<React.SetStateAction<K8sItem[]>>;
  setToastMessage: React.Dispatch<React.SetStateAction<string | null>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  openEditStatefulSetTab: (s: StatefulSetRow) => void;
  stsPodExpandColumnWidths: Record<string, number>;
  beginResizeStsPodExpand: (colKey: "pvc" | "node" | "health" | "restarts" | "actions" | "ordinal" | "ready" | "podName") => (e: React.MouseEvent) => void;
  stsPodExpandTotalWidth: number;
  podMenuOpenKey: string | null;
  openDescribeForPod: (pod: Pod) => void;
  podMenuTriggerRef: React.RefObject<HTMLButtonElement>;
  setPodMenuOpenKey: React.Dispatch<React.SetStateAction<string | null>>;
  setPodMenuSubmenu: React.Dispatch<React.SetStateAction<"shell" | "logs" | null>>;
  podMenuSubmenu: "shell" | "logs" | null;
  canPodExec: boolean;
  openEditTab: (pod: Pod) => void;
  trackOperation: (task: Operation | null) => void;
  openForceDelete: (targets: Pod[]) => void;
  openPanelTab: (type: "shell" | "logs", pod: Pod, container: string, previous?: boolean) => void;
}

export function StatefulSetsListTable({
  stsTableTotalWidth, stsColumnWidths, statefulsetsListSort, setStatefulsetsListSort,
  beginResizeSts, statefulsetLoading, statefulsetItems, sortedStatefulSets,
  statefulsetMenuOpenKey, statefulsetRowBusyKey, statefulsetStsStatsByKey,
  expandedStatefulSetKeys, setExpandedStatefulSetKeys, openDescribeForStatefulSet, copyName,
  statefulsetMenuTriggerRef, effectiveClusterId, setStatefulsetMenuOpenKey,
  menuItemStyleForDropdown, canResourceWrite, setConfirmZero, setDeployScaleInput,
  setDeployScaleModal, openAuditedActionConfirm, setStatefulsetRowBusyKey, usageScopeFields,
  setStatefulsetItems, setToastMessage, setError, openEditStatefulSetTab,
  stsPodExpandColumnWidths, beginResizeStsPodExpand, stsPodExpandTotalWidth, podMenuOpenKey,
  openDescribeForPod, podMenuTriggerRef, setPodMenuOpenKey, setPodMenuSubmenu, podMenuSubmenu,
  canPodExec, openEditTab, trackOperation, openForceDelete, openPanelTab,
}: Props) {
  const actions = useRowActions({
    openDescribeForStatefulSet, copyName, openAuditedActionConfirm, usageScopeFields, openEditStatefulSetTab,
    openDescribeForPod, openEditTab, trackOperation, openForceDelete, openPanelTab,
  });

  return (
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
                sort={isStatefulSetSortableColumnKey(key) ? {
                  initialDirection: key === "health" ? "desc" : "asc",
                  direction: statefulsetsListSort?.key === key ? statefulsetsListSort.direction : null,
                  onChange: (direction) => setStatefulsetsListSort({ key, direction }),
                } : undefined}
                width={stsColumnWidths[key] ?? STS_COLUMN_DEFAULTS[key]}
                thBase={thStyle}
                onResizeStart={beginResizeSts(key)}
              />
            ))}
          </tr>
        </thead>
        <ResourceTableBody rows={sortedStatefulSets} sort={statefulsetsListSort}
          inputs={(_row, key) => [
            statefulsetMenuOpenKey === key, statefulsetRowBusyKey === key, statefulsetStsStatsByKey.get(key),
            expandedStatefulSetKeys.has(key), effectiveClusterId, canResourceWrite, stsPodExpandColumnWidths,
            beginResizeStsPodExpand, stsPodExpandTotalWidth, podMenuOpenKey, podMenuSubmenu, canPodExec,
          ]}
          placeholder={<>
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
          </>}
        >
          {(raw) => {
            const s = raw as StatefulSetRow;
            const menuKey = `${s.metadata.namespace ?? ""}/${s.metadata.name}`;
            const isMenuOpen = statefulsetMenuOpenKey === menuKey;
            const rowBusy = statefulsetRowBusyKey === menuKey;
            const owned = statefulsetStsStatsByKey.get(menuKey)?.owned ?? [];
            const baseCell: React.CSSProperties = {
              ...tdStyle,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              maxWidth: 0,
            };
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
                            actions.current.openDescribeForStatefulSet(s);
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
                          actions.current.copyName(s.metadata.name);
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
                  <ListAgeCell metadata={s.metadata} style={baseCell} title />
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
                            const { openAuditedActionConfirm, usageScopeFields } = actions.current;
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
                          onClick={() => actions.current.openEditStatefulSetTab(s)}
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
                            const { openAuditedActionConfirm, usageScopeFields } = actions.current;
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
                  <tr data-detail="" className="wl-table-row">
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
                                          onClick={() => actions.current.openDescribeForPod(p)}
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
                                        onClick={() => actions.current.copyName(p.metadata.name)}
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
                                            onClick={() => actions.current.openEditTab(p)}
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
                                              const { openAuditedActionConfirm, trackOperation, usageScopeFields } = actions.current;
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
                                              onClick={() => actions.current.openForceDelete([p])}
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
                                                  actions.current.openPanelTab(podMenuSubmenu, p, c)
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
          }}
        </ResourceTableBody>
      </table>
    </>
  );
}
