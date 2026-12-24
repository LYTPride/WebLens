import React from "react";
import type { SortDirection } from "../utils/resourceListSort";
import { ResourceSortArrows } from "./ResourceSortArrows";
import { Z_INDEX } from "../constants/zLayers";

export interface ResizableThProps {
  label: React.ReactNode;
  sort?: { initialDirection?: SortDirection; direction: SortDirection | null; onChange: (direction: SortDirection) => void };
  /** 省略时由表格 CSS 控制列宽和定位。 */
  width?: number;
  /** 表头基础样式（与页面 th 一致） */
  thBase?: React.CSSProperties;
  sticky?: boolean;
  onResizeStart?: (e: React.MouseEvent) => void;
}

/**
 * 可拖拽右边界的表头单元格。
 * 与 `useResourceListColumnResize` + `useColumnResize` 配合，供各资源列表表复用。
 */
export const ResizableTh: React.FC<ResizableThProps> = ({
  label,
  sort,
  width,
  thBase,
  sticky = true,
  onResizeStart,
}) => {
  const Content = sort ? "button" : "div";
  return (
    <th
      aria-sort={!sort ? undefined : sort.direction === "asc" ? "ascending" : sort.direction === "desc" ? "descending" : "none"}
      className={sticky ? "wl-table-sticky-head" : undefined}
      style={width == null ? undefined : {
        ...thBase,
        ...(sticky
          ? {
              position: "sticky" as const,
              top: 0,
              zIndex: Z_INDEX.stickyTableHead,
              backgroundColor: "var(--wl-bg-table-header)",
              boxShadow: "0 1px 0 0 var(--wl-border-table-header)",
            }
          : { position: "relative" as const }),
        width,
        maxWidth: width,
        minWidth: width,
        boxSizing: "border-box",
        verticalAlign: "middle",
        overflow: "hidden",
      }}
    >
      <Content
        type={sort ? "button" : undefined}
        className={sort ? "wl-sort-header wl-btn--no-hover-overlay" : undefined}
        onClick={sort ? () => sort.onChange(sort.direction === null ? sort.initialDirection ?? "asc" : sort.direction === "asc" ? "desc" : "asc") : undefined}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 2,
          minWidth: 0,
          paddingRight: sort ? 2 : 0,
        }}
      >
        <span
          style={{
            flex: 1,
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {label}
        </span>
        {sort && <ResourceSortArrows activeDirection={sort.direction} />}
      </Content>
      {onResizeStart && <div
        role="presentation"
        onMouseDown={onResizeStart}
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          width: 6,
          bottom: 0,
          cursor: "col-resize",
          userSelect: "none",
        }}
        title="拖拽调整列宽"
      />}
    </th>
  );
};
