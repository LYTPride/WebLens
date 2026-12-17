import React, { Fragment } from "react";
import { deleteIngress } from "../api";
import { ListAgeCell } from "./ListAge";
import { ResourceTableBody, useRowActions } from "./ResourceTableBody";
import { ResizableTh } from "./ResizableTh";
import {
  isIngressSortableColumnKey,
  type ResourceListSortState,
  type IngressSortKey,
} from "../utils/resourceListSort";
import { deriveIngressListSummary } from "../utils/ingressTable";
import { type IngressPodFilter } from "../utils/ingressTroubleshoot";
import { DropdownMenuPortal } from "./DropdownMenuPortal";
import { ResourceJumpChip } from "./ResourceJumpChip";
import { ResourceNameWithCopy } from "./ResourceNameWithCopy";
import { type AuditedActionConfirmRequest } from "./AuditReasonDialog";
import {
  INGRESS_RULE_EXPAND_COLUMNS,
  INGRESS_RULE_EXPAND_DEFAULTS,
} from "../resourceList/secondaryExpandTableConfig";
import {
  SecondaryExpandTable,
  secondaryExpandActionsCellStyle,
  secondaryExpandBreakAllCellStyle,
  secondaryExpandDataCellStyle,
  secondaryExpandTdBase,
} from "./SecondaryExpandTable";
import { trackUsage } from "../utils/usageAnalytics";
import { CopyIcon } from "./icons/CopyIcon";

import {
  INGRESS_COLUMN_KEYS,
  INGRESS_COLUMN_DEFAULTS,
  INGRESS_COLUMN_LABELS,
  INGRESS_COLUMN_SORT,
  thStyle,
  tdStyle,
  K8sItem,
  IngressRow,
} from "../resourceList/tableDefinitions";
import type { IngressTroubleshootResult } from "../utils/ingressTroubleshoot";

interface Props {
  ingressTableTotalWidth: number;
  ingressColumnWidths: Record<string, number>;
  ingressesListSort: ResourceListSortState<IngressSortKey>;
  setIngressesListSort: React.Dispatch<React.SetStateAction<ResourceListSortState<IngressSortKey>>>;
  beginResizeIngress: (colKey: (typeof INGRESS_COLUMN_KEYS)[number]) => (e: React.MouseEvent) => void;
  ingressLoading: boolean;
  ingressItems: K8sItem[];
  sortedIngresses: IngressRow[];
  expandedIngressKeys: Set<string>;
  ingressMenuOpenKey: string | null;
  ingressRowBusyKey: string | null;
  ingressTroubleshootByKey: Map<string, IngressTroubleshootResult>;
  setExpandedIngressKeys: React.Dispatch<React.SetStateAction<Set<string>>>;
  openDescribeForIngress: (ing: IngressRow) => void;
  copyName: (value: string) => void;
  ingressMenuTriggerRef: React.RefObject<HTMLButtonElement>;
  effectiveClusterId: string | null;
  setIngressMenuOpenKey: React.Dispatch<React.SetStateAction<string | null>>;
  menuItemStyleForDropdown: React.CSSProperties;
  openEditIngressTab: (ing: IngressRow) => void;
  canResourceWrite: boolean;
  openAuditedActionConfirm: (request: AuditedActionConfirmRequest) => void;
  setIngressRowBusyKey: React.Dispatch<React.SetStateAction<string | null>>;
  usageScopeFields: () => { scope_alias: string; cluster_id: string; namespace: string; };
  setIngressItems: React.Dispatch<React.SetStateAction<K8sItem[]>>;
  setToastMessage: React.Dispatch<React.SetStateAction<string | null>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  ingressRuleColumnWidths: Record<string, number>;
  beginResizeIngressRule: (colKey: "status" | "host" | "path" | "pathType" | "backendSvc" | "port" | "tls" | "detail" | "links") => (e: React.MouseEvent) => void;
  ingressRuleExpandTotalWidth: number;
  jumpIngressToServices: (name: string, namespace?: string) => void;
  jumpIngressToPods: (filter: IngressPodFilter) => void;
}

export function IngressesListTable({
  ingressTableTotalWidth, ingressColumnWidths, ingressesListSort, setIngressesListSort,
  beginResizeIngress, ingressLoading, ingressItems, sortedIngresses, expandedIngressKeys,
  ingressMenuOpenKey, ingressRowBusyKey, ingressTroubleshootByKey, setExpandedIngressKeys, openDescribeForIngress, copyName,
  ingressMenuTriggerRef, effectiveClusterId, setIngressMenuOpenKey, menuItemStyleForDropdown,
  openEditIngressTab, canResourceWrite, openAuditedActionConfirm, setIngressRowBusyKey,
  usageScopeFields, setIngressItems, setToastMessage, setError, ingressRuleColumnWidths,
  beginResizeIngressRule, ingressRuleExpandTotalWidth, jumpIngressToServices, jumpIngressToPods,
}: Props) {
  const actions = useRowActions({
    openDescribeForIngress, copyName, openEditIngressTab, openAuditedActionConfirm, usageScopeFields,
    jumpIngressToServices, jumpIngressToPods,
  });

  return (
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
                  sort={sk != null && isIngressSortableColumnKey(sk) ? {
                    initialDirection: sk === "health" ? "desc" : "asc",
                    direction: ingressesListSort?.key === sk ? ingressesListSort.direction : null,
                    onChange: (direction) => setIngressesListSort({ key: sk, direction }),
                  } : undefined}
                  width={ingressColumnWidths[k] ?? INGRESS_COLUMN_DEFAULTS[k]}
                  thBase={thStyle}
                  onResizeStart={beginResizeIngress(k)}
                />
              );
            })}
          </tr>
        </thead>
        <ResourceTableBody rows={sortedIngresses} sort={ingressesListSort}
          inputs={(_row, key) => [
            expandedIngressKeys.has(key), ingressMenuOpenKey === key, ingressRowBusyKey === key,
            ingressTroubleshootByKey.get(key), effectiveClusterId, canResourceWrite, ingressRuleColumnWidths,
            beginResizeIngressRule, ingressRuleExpandTotalWidth,
          ]}
          placeholder={<>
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
          </>}
        >
          {(raw) => {
            const ing = raw as IngressRow;
            const menuKey = `${ing.metadata.namespace ?? ""}/${ing.metadata.name}`;
            const expanded = expandedIngressKeys.has(menuKey);
            const isMenuOpen = ingressMenuOpenKey === menuKey;
            const rowBusy = ingressRowBusyKey === menuKey;
            const summ = deriveIngressListSummary(ing);
            const diag = ingressTroubleshootByKey.get(menuKey)!;
            const expandRows = diag.ruleRows;
            const baseCell: React.CSSProperties = {
              ...tdStyle,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              maxWidth: 0,
            };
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
                            actions.current.openDescribeForIngress(ing);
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
                          actions.current.copyName(iname);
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
                  <ListAgeCell metadata={ing.metadata} style={baseCell} title />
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
                          onClick={() => actions.current.openEditIngressTab(ing)}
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
                            const { openAuditedActionConfirm, usageScopeFields } = actions.current;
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
                  <tr data-detail="" className="wl-table-row">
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
                                    onCopy={actions.current.copyName}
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
                                      onClick={() => actions.current.jumpIngressToServices(r.serviceName, ing.metadata.namespace)}
                                      title="打开 Services 列表并过滤此名称"
                                    />
                                    <ResourceJumpChip
                                      label="Pods"
                                      compact
                                      disabled={!r.podFilter}
                                      onClick={() => r.podFilter && actions.current.jumpIngressToPods(r.podFilter)}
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
          }}
        </ResourceTableBody>
      </table>
    </>
  );
}
