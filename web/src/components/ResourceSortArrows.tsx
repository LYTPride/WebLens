import React from "react";
import type { SortDirection } from "../utils/resourceListSort";

export const ResourceSortArrows: React.FC<{ activeDirection: SortDirection | null }> = ({ activeDirection }) => (
  <span
    aria-hidden="true"
    style={{
      display: "inline-flex", flexDirection: "column", flexShrink: 0, marginLeft: 2,
      fontSize: 9, lineHeight: 0.85, color: "var(--wl-text-muted)",
    }}
  >
    <span style={{ color: activeDirection === "asc" ? "var(--wl-accent-sky)" : undefined }}>▲</span>
    <span style={{ color: activeDirection === "desc" ? "var(--wl-accent-sky)" : undefined }}>▼</span>
  </span>
);
