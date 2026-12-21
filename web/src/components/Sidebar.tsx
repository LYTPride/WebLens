import React, { useMemo } from "react";
import type { ResourceKind } from "../api";
import { V1_HIDDEN_VIEWS } from "../utils/v1HiddenViews";

export const SIDEBAR_WIDTH = 220;

const resourceIcons: Partial<Record<ResourceKind, string>> = {
  events: "M2 12h5l3-8 4 16 3-8h5",
  pods: "M12 2 3 7v10l9 5 9-5V7L12 2Zm-9 5 9 5 9-5m-9 5v10",
  deployments: "M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM17.5 14v8M14 18h7",
  statefulsets: "m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5",
  services: "M9 3h6v6H9zM2 16h6v5H2zM16 16h6v5h-6zM12 9v3M5 16v-4h14v4",
  ingresses: "M14 4h6v16h-6M2 12h13m-5-5 5 5-5 5",
  persistentvolumeclaims: "M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0",
  configmaps: "M3 7h4m5 0h9M3 17h9m5 0h4M7 4h5v6H7zM12 14h5v6h-5z",
  secrets: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3",
};

const MENU: { title: string; items: { id: ResourceKind; label: string }[] }[] = [
  {
    title: "集群",
    items: [
      { id: "events", label: "Events" },
      { id: "nodes", label: "Nodes" },
    ],
  },
  {
    title: "工作负载",
    items: [
      { id: "pods", label: "Pods" },
      { id: "deployments", label: "Deployments" },
      { id: "statefulsets", label: "Stateful Sets" },
    ],
  },
  {
    title: "网络",
    items: [
      { id: "services", label: "Services" },
      { id: "ingresses", label: "Ingresses" },
    ],
  },
  {
    title: "存储",
    items: [{ id: "persistentvolumeclaims", label: "Persistent Volume Claims" }],
  },
  {
    title: "配置",
    items: [
      { id: "configmaps", label: "ConfigMaps" },
      { id: "secrets", label: "Secrets" },
    ],
  },
];

const sidebarStyle: React.CSSProperties = {
  width: SIDEBAR_WIDTH,
  minWidth: SIDEBAR_WIDTH,
  flexShrink: 0,
  display: "flex",
  flexDirection: "column",
  backgroundColor: "var(--wl-bg-sidebar)",
  borderRight: "1px solid var(--wl-border-sidebar)",
  overflow: "hidden",
};

const sidebarInnerStyle: React.CSSProperties = {
  padding: "12px 0",
  overflowY: "auto",
  overflowX: "hidden",
};

const groupTitleStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  color: "var(--wl-text-muted)",
  padding: "14px 20px 6px",
  textTransform: "uppercase" as const,
};

interface SidebarProps {
  currentView: ResourceKind;
  onSelect: (view: ResourceKind) => void;
  /** 贴在主壳左侧轨道内时去掉右侧分割线，由轨道统一承担 */
  edge?: "standalone" | "rail";
}

export const Sidebar: React.FC<SidebarProps> = ({ currentView, onSelect, edge = "standalone" }) => {
  const navStyle: React.CSSProperties =
    edge === "rail" ? { ...sidebarStyle, borderRight: "none" } : sidebarStyle;
  const innerPad: React.CSSProperties =
    edge === "rail" ? { ...sidebarInnerStyle, paddingRight: 2 } : sidebarInnerStyle;
  const visibleMenu = useMemo(
    () =>
      MENU.map((group) => ({
        ...group,
        items: group.items.filter((item) => !V1_HIDDEN_VIEWS.has(item.id)),
      })).filter((g) => g.items.length > 0),
    [],
  );
  return (
    <nav style={navStyle}>
      <div style={innerPad}>
        {visibleMenu.map((group) => (
          <div key={group.title}>
            <div style={groupTitleStyle}>{group.title}</div>
            {group.items.map((item) => (
              <button
                key={item.id}
                aria-current={currentView === item.id ? "page" : undefined}
                type="button"
                className={`wl-sidebar-resource-item${currentView === item.id ? " wl-sidebar-resource-item--active" : ""}`}
                onClick={() => onSelect(item.id)}
              >
                <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d={resourceIcons[item.id]} />
                </svg>
                {item.label}
              </button>
            ))}
          </div>
        ))}
      </div>
    </nav>
  );
};
