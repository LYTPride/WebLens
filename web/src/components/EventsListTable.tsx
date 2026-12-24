import React from "react";
import { ListAgeCell } from "./ListAge";
import { ResourceTableBody, useRowActions } from "./ResourceTableBody";
import { ResizableTh } from "./ResizableTh";
import {
  isEventSortableColumnKey,
  type EventSortRow,
  type ResourceListSortState,
  type EventSortKey,
  buildEventSortStats,
} from "../utils/resourceListSort";
import {
  formatEventInvolved,
  involvedKindToView,
  involvedObjectFilterName,
  eventIsWarning,
} from "../utils/eventTable";
import type { ResourceKind } from "../api";
import { ResourceJumpChip } from "./ResourceJumpChip";

export const EVENT_COLUMN_KEYS = [
  "type",
  "reason",
  "message",
  "involved",
  "namespace",
  "count",
  "lastSeen",
  "age",
] as const;

export const EVENT_COLUMN_DEFAULTS: Record<(typeof EVENT_COLUMN_KEYS)[number], number> = {
  type: 100,
  reason: 140,
  message: 320,
  involved: 200,
  namespace: 120,
  count: 64,
  lastSeen: 152,
  age: 88,
};

const EVENT_COLUMN_SORT: Partial<Record<(typeof EVENT_COLUMN_KEYS)[number], EventSortKey>> = {
  type: "type",
  reason: "reason",
  message: "message",
  involved: "involved",
  namespace: "namespace",
  count: "count",
  lastSeen: "lastSeen",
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

function typePillStyle(warning: boolean): React.CSSProperties {
  if (warning) {
    return {
      display: "inline-flex",
      alignItems: "center",
      padding: "2px 10px",
      borderRadius: 999,
      backgroundColor: "var(--wl-pill-danger-bg)",
      border: "1px solid var(--wl-pill-danger-border)",
      color: "var(--wl-pill-danger-text)",
      fontSize: 11,
      fontWeight: 700,
      boxSizing: "border-box" as const,
    };
  }
  return {
    display: "inline-flex",
    alignItems: "center",
    padding: "2px 10px",
    borderRadius: 999,
    backgroundColor: "var(--wl-bg-control)",
    border: "1px solid var(--wl-border-strong)",
    color: "var(--wl-text-secondary)",
    fontSize: 11,
    fontWeight: 600,
    boxSizing: "border-box" as const,
  };
}

function formatLastSeenCell(row: EventSortRow): string {
  const st = buildEventSortStats(row);
  if (st.lastSeenMs) {
    try {
      return new Date(st.lastSeenMs).toLocaleString();
    } catch {
      return "—";
    }
  }
  if (row.lastTimestamp) return row.lastTimestamp;
  if (row.eventTime) return row.eventTime;
  return "—";
}

export type EventsListTableProps = {
  sortedRows: EventSortRow[];
  eventsLoading: boolean;
  listSort: ResourceListSortState<EventSortKey>;
  setListSort: (s: ResourceListSortState<EventSortKey>) => void;
  columnWidths: Partial<Record<(typeof EVENT_COLUMN_KEYS)[number], number>>;
  beginResize: (key: (typeof EVENT_COLUMN_KEYS)[number]) => (e: React.MouseEvent) => void;
  totalWidth: number;
  openDescribe: (row: EventSortRow) => void;
  onJumpToResource: (involvedKind: string | undefined, nameFilter: string, namespace?: string, uid?: string) => void;
  nodesNavBlocked?: boolean;
};

export function EventsListTable({
  sortedRows,
  eventsLoading,
  listSort,
  setListSort,
  columnWidths,
  beginResize,
  totalWidth,
  openDescribe,
  onJumpToResource,
  nodesNavBlocked,
}: EventsListTableProps) {
  const colCount = EVENT_COLUMN_KEYS.length;

  const actions = useRowActions({ openDescribe, onJumpToResource });

  const columnLabel = (k: (typeof EVENT_COLUMN_KEYS)[number]): string => {
    if (k === "type") return "Type";
    if (k === "reason") return "Reason";
    if (k === "message") return "Message";
    if (k === "involved") return "Involved Object";
    if (k === "namespace") return "Namespace";
    if (k === "count") return "Count";
    if (k === "lastSeen") return "Last Seen";
    return "Age";
  };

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
        {EVENT_COLUMN_KEYS.map((k) => (
          <col key={k} style={{ width: columnWidths[k] ?? EVENT_COLUMN_DEFAULTS[k] }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {EVENT_COLUMN_KEYS.map((k) => {
            const sk = EVENT_COLUMN_SORT[k];
            return (
              <ResizableTh
                key={k}
                label={columnLabel(k)}
                sort={sk != null && isEventSortableColumnKey(sk) ? {
                  direction: listSort?.key === sk ? listSort.direction : null,
                  onChange: (direction) => setListSort({ key: sk, direction }),
                } : undefined}
                width={columnWidths[k] ?? EVENT_COLUMN_DEFAULTS[k]}
                thBase={thStyle}
                onResizeStart={beginResize(k)}
              />
            );
          })}
        </tr>
      </thead>
      <ResourceTableBody rows={sortedRows} sort={listSort ?? "default"}
        inputs={() => [
          nodesNavBlocked,
        ]}
        placeholder={<>
          {eventsLoading && sortedRows.length === 0 && (
            <tr className="wl-table-row">
              <td colSpan={colCount} style={{ ...tdStyle, textAlign: "center", color: "var(--wl-text-secondary)" }}>
                加载中…
              </td>
            </tr>
          )}
          {!eventsLoading && sortedRows.length === 0 && (
            <tr className="wl-table-row">
              <td colSpan={colCount} style={{ ...tdStyle, textAlign: "center", color: "var(--wl-text-secondary)" }}>
                当前范围内暂无事件
              </td>
            </tr>
          )}
        </>}
      >
        {(row) => <EventRow row={row} actions={actions} nodesNavBlocked={nodesNavBlocked} />}
      </ResourceTableBody>
    </table>
  );
}

const jumpLabel = (view: ResourceKind): string => {
  if (view === "pods") return "Pods";
  if (view === "persistentvolumeclaims") return "PVC";
  if (view === "services") return "Svc";
  if (view === "ingresses") return "Ing";
  if (view === "nodes") return "Node";
  if (view === "deployments") return "Deploy";
  if (view === "statefulsets") return "STS";
  return "跳转";
};

const EventRow = React.memo(function EventRow({ row, nodesNavBlocked, actions }: {
  row: EventSortRow;
  nodesNavBlocked?: boolean;
  actions: React.MutableRefObject<Pick<EventsListTableProps, "openDescribe" | "onJumpToResource">>;
}) {
  const warn = eventIsWarning(row);
  const view = involvedKindToView(row.involvedObject?.kind);
  const filterName = involvedObjectFilterName(row);
  return (
    <tr
      className="wl-table-row"
      style={{ cursor: "pointer" }}
      onClick={() => actions.current.openDescribe(row)}
    >
      <td style={{ ...tdStyle, verticalAlign: "top" }}>
        <span style={typePillStyle(warn)}>{row.type || "Normal"}</span>
      </td>
      <td
        style={{
          ...tdStyle,
          verticalAlign: "top",
          wordBreak: "break-word",
          whiteSpace: "normal",
        }}
        title={row.reason}
      >
        {row.reason || "—"}
      </td>
      <td
        style={{
          ...tdStyle,
          verticalAlign: "top",
          wordBreak: "break-word",
          whiteSpace: "normal",
        }}
        title={row.message}
      >
        {row.message || "—"}
      </td>
      <td
        style={{ ...tdStyle, verticalAlign: "top", overflow: "visible" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start" }}>
          <span style={{ fontSize: 12, wordBreak: "break-word" }}>
            {formatEventInvolved(row)}
          </span>
          {view && filterName ? (
            <ResourceJumpChip
              label={jumpLabel(view)}
              compact
              disabled={view === "nodes" && nodesNavBlocked}
              title={
                view === "nodes" && nodesNavBlocked
                  ? "当前身份无权查看 Nodes"
                  : `打开 ${jumpLabel(view)} 并过滤「${filterName}」`
              }
              onClick={() => {
                if (view === "nodes" && nodesNavBlocked) return;
                actions.current.onJumpToResource(row.involvedObject?.kind, filterName, row.involvedObject?.namespace ?? row.metadata?.namespace, row.involvedObject?.uid);
              }}
            />
          ) : null}
        </div>
      </td>
      <td style={{ ...tdStyle, verticalAlign: "top" }}>{row.metadata?.namespace || "—"}</td>
      <td style={{ ...tdStyle, verticalAlign: "top" }}>{buildEventSortStats(row).count}</td>
      <td style={{ ...tdStyle, verticalAlign: "top", fontSize: 12, color: "var(--wl-text-secondary)" }}>
        {formatLastSeenCell(row)}
      </td>
      <ListAgeCell metadata={row.metadata} style={{ ...tdStyle, verticalAlign: "top" }} />
    </tr>
  );
});
