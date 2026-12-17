import React, { useRef } from "react";
import { ListAgeCell } from "./ListAge";
import { ResourceTableBody, useRowActions } from "./ResourceTableBody";
import { ResizableTh } from "./ResizableTh";
import {
  isNodeSortableColumnKey,
  type ResourceListSortState,
  type NodeSortKey,
} from "../utils/resourceListSort";
import {
  countPodsOnNode,
  deriveNodeStatusSummary,
  formatNodeCpuMemoryCapacity,
  formatNodeInternalIP,
  formatNodeKubeletVersion,
  formatNodeRoles,
  type NodeListRow,
} from "../utils/nodeTable";
import type { Pod } from "../api";
import { CopyIcon } from "./icons/CopyIcon";
import { DropdownMenuPortal } from "./DropdownMenuPortal";

export const NODE_COLUMN_KEYS = [
  "name",
  "status",
  "roles",
  "version",
  "internalIP",
  "pods",
  "cpuMemory",
  "age",
  "actions",
] as const;

export const NODE_COLUMN_DEFAULTS: Record<(typeof NODE_COLUMN_KEYS)[number], number> = {
  name: 200,
  status: 120,
  roles: 140,
  version: 100,
  internalIP: 120,
  pods: 72,
  cpuMemory: 120,
  age: 80,
  actions: 84,
};

export const NODE_COLUMN_LABELS: Record<(typeof NODE_COLUMN_KEYS)[number], string> = {
  name: "Name",
  status: "Status",
  roles: "Roles",
  version: "Version",
  internalIP: "Internal IP",
  pods: "Pods",
  cpuMemory: "CPU / Memory",
  age: "存活时间",
  actions: "操作",
};

const NODE_COLUMN_SORT: Partial<Record<(typeof NODE_COLUMN_KEYS)[number], NodeSortKey>> = {
  name: "name",
  status: "status",
  roles: "roles",
  version: "version",
  internalIP: "internalIP",
  pods: "pods",
  cpuMemory: "cpuMemory",
  age: "age",
};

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

const menuItemStyleForDropdown: React.CSSProperties = {
  display: "block",
  width: "100%",
  padding: "8px 12px",
  border: "none",
  cursor: "pointer",
  fontSize: 13,
  textAlign: "left",
};

function nodeStatusPillStyle(pill: ReturnType<typeof deriveNodeStatusSummary>["pill"]) {
  let bg = "var(--wl-pill-success-bg)";
  let border = "var(--wl-pill-success-border)";
  let color = "var(--wl-pill-success-text)";
  if (pill === "warn") {
    bg = "var(--wl-pill-attention-bg)";
    border = "var(--wl-pill-attention-border)";
    color = "var(--wl-pill-attention-text)";
  } else if (pill === "danger") {
    bg = "var(--wl-pill-danger-bg)";
    border = "var(--wl-pill-danger-border)";
    color = "var(--wl-pill-danger-text)";
  } else if (pill === "neutral") {
    bg = "var(--wl-pill-neutral-bg)";
    border = "var(--wl-pill-neutral-border)";
    color = "var(--wl-pill-neutral-text)";
  }
  return {
    display: "inline-flex",
    alignItems: "center",
    padding: "2px 8px",
    borderRadius: 999,
    backgroundColor: bg,
    border: `1px solid ${border}`,
    color,
    fontSize: 11,
    fontWeight: 600,
    boxSizing: "border-box" as const,
  };
}

export type NodesListTableProps = {
  sortedRows: NodeListRow[];
  nodesLoading: boolean;
  listSort: ResourceListSortState<NodeSortKey>;
  setListSort: (s: ResourceListSortState<NodeSortKey>) => void;
  columnWidths: Partial<Record<(typeof NODE_COLUMN_KEYS)[number], number>>;
  beginResize: (key: (typeof NODE_COLUMN_KEYS)[number]) => (e: React.MouseEvent) => void;
  totalWidth: number;
  pods: Pod[];
  effectiveClusterId: string | null;
  menuOpenKey: string | null;
  setMenuOpenKey: (k: string | null) => void;
  rowBusyKey: string | null;
  setRowBusyKey: (k: string | null) => void;
  openDescribe: (row: NodeListRow) => void;
  openEditTab: (row: NodeListRow) => void;
  copyName: (name: string) => void;
};

export function NodesListTable({
  sortedRows,
  nodesLoading,
  listSort,
  setListSort,
  columnWidths,
  beginResize,
  totalWidth,
  pods,
  effectiveClusterId,
  menuOpenKey,
  setMenuOpenKey,
  rowBusyKey,
  setRowBusyKey,
  openDescribe,
  openEditTab,
  copyName,
}: NodesListTableProps) {
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const colCount = NODE_COLUMN_KEYS.length;
  const actions = useRowActions({
    openDescribe, copyName, openEditTab,
  });

  return (
    <table
      style={{
        width: totalWidth,
        minWidth: "100%",
        borderCollapse: "collapse",
        backgroundColor: "var(--wl-bg-table)",
        tableLayout: "fixed",
      }}
    >
      <colgroup>
        {NODE_COLUMN_KEYS.map((k) => (
          <col key={k} style={{ width: columnWidths[k] ?? NODE_COLUMN_DEFAULTS[k] }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {NODE_COLUMN_KEYS.map((k) => {
            const sk = NODE_COLUMN_SORT[k];
            return (
              <ResizableTh
                key={k}
                label={NODE_COLUMN_LABELS[k]}
                sort={sk != null && isNodeSortableColumnKey(sk) ? {
                  initialDirection: sk === "status" ? "desc" : "asc",
                  direction: listSort?.key === sk ? listSort.direction : null,
                  onChange: (direction) => setListSort({ key: sk, direction }),
                } : undefined}
                width={columnWidths[k] ?? NODE_COLUMN_DEFAULTS[k]}
                thBase={thStyle}
                onResizeStart={beginResize(k)}
              />
            );
          })}
        </tr>
      </thead>
      <ResourceTableBody rows={sortedRows} sort={listSort}
        inputs={(row) => [
          menuOpenKey === row.metadata?.name, rowBusyKey === row.metadata?.name, pods, effectiveClusterId,
        ]}
        placeholder={<>
          {nodesLoading && sortedRows.length === 0 && (
            <tr className="wl-table-row">
              <td colSpan={colCount} style={{ ...tdStyle, textAlign: "center", color: "var(--wl-text-secondary)" }}>
                加载中…
              </td>
            </tr>
          )}
          {!nodesLoading && sortedRows.length === 0 && (
            <tr className="wl-table-row">
              <td colSpan={colCount} style={{ ...tdStyle, textAlign: "center", color: "var(--wl-text-secondary)" }}>
                暂无 Node
              </td>
            </tr>
          )}
        </>}
      >
        {(raw) => {
          const row = raw as NodeListRow;
          const nname = row.metadata?.name ?? "";
          const menuKey = nname;
          const isMenuOpen = menuOpenKey === menuKey;
          const rowBusy = rowBusyKey === menuKey;
          const st = deriveNodeStatusSummary(row);
          const baseCell: React.CSSProperties = {
            ...tdStyle,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            maxWidth: 0,
          };
          const podCount = countPodsOnNode(pods, nname);
          return (
            <tr
              key={(row.metadata as { uid?: string })?.uid || menuKey}
              className={`wl-table-row${isMenuOpen ? " wl-table-row--menu-open" : ""}`}
            >
              <td style={baseCell} title={nname}>
                <span className="wl-table-hover-copy">
                  <span className="wl-table-hover-copy__main">
                    <button
                      type="button"
                      className="wl-table-hover-copy__truncate"
                      onClick={() => actions.current.openDescribe(row)}
                      style={{
                        padding: 0,
                        margin: 0,
                        border: "none",
                        background: "none",
                        color: "inherit",
                        cursor: "pointer",
                      }}
                    >
                      {nname}
                    </button>
                  </span>
                  <button
                    type="button"
                    className="wl-table-hover-copy__btn"
                    onClick={() => actions.current.copyName(nname)}
                    title="复制 Node 名称"
                    aria-label={`复制 Node 名称：${nname}`}
                  >
                    <CopyIcon />
                  </button>
                </span>
              </td>
              <td style={baseCell}>
                <span style={nodeStatusPillStyle(st.pill)} title={st.display}>
                  {st.display}
                </span>
              </td>
              <td style={baseCell} title={formatNodeRoles(row)}>
                {formatNodeRoles(row)}
              </td>
              <td style={baseCell} title={formatNodeKubeletVersion(row)}>
                {formatNodeKubeletVersion(row)}
              </td>
              <td style={baseCell} title={formatNodeInternalIP(row)}>
                {formatNodeInternalIP(row)}
              </td>
              <td style={baseCell}>{podCount}</td>
              <td style={baseCell} title={formatNodeCpuMemoryCapacity(row)}>
                {formatNodeCpuMemoryCapacity(row)}
              </td>
              <ListAgeCell metadata={row.metadata} style={baseCell} />
              <td style={{ ...tdStyle, overflow: "visible" }} onClick={(e) => e.stopPropagation()}>
                <div style={{ position: "relative" }}>
                  <button
                    ref={isMenuOpen ? menuTriggerRef : undefined}
                    type="button"
                    className="wl-table-menu-trigger"
                    disabled={rowBusy || !effectiveClusterId}
                    onClick={() => setMenuOpenKey(isMenuOpen ? null : menuKey)}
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
                    onClose={() => setMenuOpenKey(null)}
                    triggerRef={menuTriggerRef}
                    align="right"
                    surfaceStyle={{ padding: "4px 0", minWidth: 160 }}
                  >
                    <button
                      type="button"
                      className="wl-menu-item"
                      style={menuItemStyleForDropdown}
                      disabled={rowBusy}
                      onClick={() => {
                        setMenuOpenKey(null);
                        actions.current.openEditTab(row);
                      }}
                    >
                      <span style={{ marginRight: 8 }}>✎</span> Edit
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
  );
}
