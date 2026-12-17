import { deploymentOperation, type Operation } from "../utils/operationProgress";
import React from "react";
import { restartDeployment, deleteDeployment } from "../api";
import { ListAgeCell } from "./ListAge";
import { ResourceTableBody, useRowActions } from "./ResourceTableBody";
import { ResizableTh } from "./ResizableTh";
import { SelectionHeaderCell } from "./SelectionHeaderCell";
import {
  isDeploymentSortableColumnKey,
  type ResourceListSortState,
  type DeploymentSortKey,
} from "../utils/resourceListSort";
import { DropdownMenuPortal } from "./DropdownMenuPortal";
import { type AuditedActionConfirmRequest } from "./AuditReasonDialog";
import { trackUsage } from "../utils/usageAnalytics";
import { CopyIcon } from "./icons/CopyIcon";

import {
  nsNameRowKey,
  LIST_SELECT_COL_WIDTH,
  DEPLOY_COLUMN_KEYS,
  DEPLOY_COLUMN_DEFAULTS,
  mergeDeploymentIntoList,
  thStyle,
  tdStyle,
  K8sItem,
  DeploymentRow,
} from "../resourceList/tableDefinitions";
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

interface Props {
  deployTableTotalWidth: number;
  deployColumnWidths: Record<string, number>;
  canResourceWrite: boolean;
  deployTableHeaderSelectRef: React.RefObject<HTMLInputElement>;
  sortedDeployments: K8sItem[];
  setSelectedDeploymentKeys: React.Dispatch<React.SetStateAction<Set<string>>>;
  deploymentsListSort: ResourceListSortState<DeploymentSortKey>;
  setDeploymentsListSort: React.Dispatch<React.SetStateAction<ResourceListSortState<DeploymentSortKey>>>;
  beginResizeDeploy: (colKey: (typeof DEPLOY_COLUMN_KEYS)[number]) => (e: React.MouseEvent) => void;
  deploymentLoading: boolean;
  deploymentItems: K8sItem[];
  deploymentMenuOpenKey: string | null;
  deploymentRowBusyKey: string | null;
  selectedDeploymentKeys: Set<string>;
  openDescribeForDeployment: (d: DeploymentRow) => void;
  copyName: (value: string) => void;
  deploymentMenuTriggerRef: React.RefObject<HTMLButtonElement>;
  effectiveClusterId: string | null;
  setDeploymentMenuOpenKey: React.Dispatch<React.SetStateAction<string | null>>;
  menuItemStyleForDropdown: React.CSSProperties;
  setConfirmZero: React.Dispatch<React.SetStateAction<boolean>>;
  setDeployScaleInput: React.Dispatch<React.SetStateAction<string>>;
  setDeployScaleModal: React.Dispatch<React.SetStateAction<{ clusterId: string; namespace: string; name: string; current: number; resource: "deployment" | "statefulset"; auditReason: string; } | null>>;
  openAuditedActionConfirm: (request: AuditedActionConfirmRequest) => void;
  setDeploymentRowBusyKey: React.Dispatch<React.SetStateAction<string | null>>;
  trackOperation: (task: Operation | null) => void;
  usageScopeFields: () => { scope_alias: string; cluster_id: string; namespace: string; };
  isCurrentScope: () => boolean;
  setDeploymentItems: React.Dispatch<React.SetStateAction<K8sItem[]>>;
  setToastMessage: React.Dispatch<React.SetStateAction<string | null>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  openEditDeploymentTab: (d: DeploymentRow) => void;
}

export function DeploymentsListTable({
  deployTableTotalWidth, deployColumnWidths, canResourceWrite, deployTableHeaderSelectRef,
  sortedDeployments, setSelectedDeploymentKeys, deploymentsListSort, setDeploymentsListSort,
  beginResizeDeploy, deploymentLoading, deploymentItems, deploymentMenuOpenKey,
  deploymentRowBusyKey, selectedDeploymentKeys,
  openDescribeForDeployment, copyName, deploymentMenuTriggerRef, effectiveClusterId,
  setDeploymentMenuOpenKey, menuItemStyleForDropdown, setConfirmZero, setDeployScaleInput,
  setDeployScaleModal, openAuditedActionConfirm, setDeploymentRowBusyKey, trackOperation,
  usageScopeFields, isCurrentScope, setDeploymentItems, setToastMessage, setError,
  openEditDeploymentTab,
}: Props) {
  const actions = useRowActions({
    openDescribeForDeployment, copyName, openAuditedActionConfirm, trackOperation, usageScopeFields,
    isCurrentScope, openEditDeploymentTab,
  });

  return (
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
                sort={isDeploymentSortableColumnKey(key) ? {
                  direction: deploymentsListSort?.key === key ? deploymentsListSort.direction : null,
                  onChange: (direction) => setDeploymentsListSort({ key, direction }),
                } : undefined}
                width={deployColumnWidths[key] ?? DEPLOY_COLUMN_DEFAULTS[key]}
                thBase={thStyle}
                onResizeStart={beginResizeDeploy(key)}
              />
            ))}
          </tr>
        </thead>
        <ResourceTableBody rows={sortedDeployments} sort={deploymentsListSort}
          inputs={(_row, key) => [
            deploymentMenuOpenKey === key, deploymentRowBusyKey === key, canResourceWrite,
            selectedDeploymentKeys.has(key), effectiveClusterId,
          ]}
          placeholder={<>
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
          </>}
        >
          {(raw) => {
            const d = raw as DeploymentRow;
            const menuKey = `${d.metadata.namespace ?? ""}/${d.metadata.name}`;
            const isMenuOpen = deploymentMenuOpenKey === menuKey;
            const rowBusy = deploymentRowBusyKey === menuKey;
            const baseCell: React.CSSProperties = {
              ...tdStyle,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              maxWidth: 0,
            };
            const ns = d.metadata.namespace ?? "";
            const dname = d.metadata.name;
            const deployRowSelectKey = nsNameRowKey(ns, dname);
            return (
              <tr
                key={(d.metadata.uid as string) || menuKey}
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
                        onClick={() => actions.current.openDescribeForDeployment(d)}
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
                      onClick={() => actions.current.copyName(d.metadata.name)}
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
                <ListAgeCell metadata={d.metadata} style={baseCell} title />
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
                          const { openAuditedActionConfirm, trackOperation, isCurrentScope, usageScopeFields } = actions.current;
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
                        onClick={() => actions.current.openEditDeploymentTab(d)}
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
                          const { openAuditedActionConfirm, usageScopeFields } = actions.current;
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
          }}
        </ResourceTableBody>
      </table>
    </>
  );
}
