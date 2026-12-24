import React from "react";
import type { SortDirection } from "../utils/resourceListSort";

export const ResourceSortArrows: React.FC<{ activeDirection: SortDirection | null }> = ({ activeDirection }) => (
  <svg aria-hidden="true" width="12" height="16" viewBox="0 0 12 16" fill="none"
    stroke="var(--wl-ink)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"
    style={{ flexShrink: 0, marginLeft: 2 }}>
    <path d="m3 6 3-3 3 3" opacity={activeDirection === "asc" ? 1 : 0.4} />
    <path d="m3 10 3 3 3-3" opacity={activeDirection === "desc" ? 1 : 0.4} />
  </svg>
);
