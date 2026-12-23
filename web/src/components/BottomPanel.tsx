import { useWorkspaceGuard } from "../hooks/useWorkspaceGuard";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTheme } from "../theme/ThemeContext";
import { setPanelInert } from "./PanelTransition";
import { ShellIcon } from "./ShellIcon";
import { ConfirmDialog } from "./ConfirmDialog";
import { WlPortal } from "./portal/WlPortal";
import { podExecWsUrl, type ConfigMap } from "../api";
import type { ConfigMapReferenceSummary } from "../utils/configMapTable";

const PodShell = React.lazy(() => import("./PodShell").then(m => ({ default: m.PodShell })));
const FileManagerPanel = React.lazy(() => import("./FileManagerPanel").then(m => ({ default: m.FileManagerPanel })));
const PodYamlEditTab = React.lazy(() => import("./PodYamlEditTab").then(m => ({ default: m.PodYamlEditTab })));
const ConfigMapEditorTab = React.lazy(() => import("./ConfigMapEditorTab").then(m => ({ default: m.ConfigMapEditorTab })));
const SecretKeyEditor = React.lazy(() => import("./SecretWorkspaceTab").then(m => ({ default: m.SecretKeyEditor })));
const SecretYamlPreview = React.lazy(() => import("./SecretWorkspaceTab").then(m => ({ default: m.SecretYamlPreview })));
const LogsTab = React.lazy(() => import("./LogsTab").then(m => ({ default: m.LogsTab })));

export interface PanelTab {
  id: string;
  type: "shell" | "logs" | "edit" | "config-editor" | "secret-yaml" | "secret-editor";
  clusterId: string;
  namespace: string;
  pod: string;
  container: string;
  title: string;
  /** 该 Pod 的容器列表（用于 Logs 容器下拉） */
  containers: string[];
  logSource?: { previous: boolean };
  /** edit 标签：YAML 资源类型，默认 pod */
  yamlKind?: "pod" | "deployment" | "statefulset" | "ingress" | "service" | "pvc" | "node" | "configmap";
  /** Viewer 打开的 YAML 标签只允许查看。 */
  readOnly?: boolean;
  configMap?: ConfigMap;
  configMapReferences?: ConfigMapReferenceSummary;
  secretUid?: string;
}

interface BottomPanelProps {
  tabs: PanelTab[];
  activeTabId: string | null;
  onActiveTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onCloseAll: () => void;
  heightRatio: number;
  onHeightRatioChange: (r: number) => void;
  minimized: boolean;
  onMinimizedChange: (v: boolean) => void;
  /** YAML 保存成功（Deployment 时带 API 返回体） */
  onEditSaved?: (tab: PanelTab, result?: unknown) => void;
  onToast?: (message: string | null) => void;
}

const MIN_HEIGHT = 0.15;
const MAX_HEIGHT = 0.85;
const DEFAULT_HEIGHT = 0.4;

// Shell 标签按 tab.id 挂载。收起文件窗口保留传输任务，关闭标签时一起释放。
function ShellWorkspace({ tab, active, onClose }: { tab: PanelTab; active: boolean; onClose: () => void }) {
  const [expanded, setExpanded] = useState(true);
  const [width, setWidth] = useState(520);
  const { reducedMotion } = useTheme();
  const [intro, setIntro] = useState(!reducedMotion);
  const drag = useRef(0);
  const filePanel = useRef<HTMLElement>(null);

  // 按实际可用宽度切换列布局，兼容没有 CSS 容器查询的浏览器。
  React.useLayoutEffect(() => {
    const panel = filePanel.current!;
    const observer = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width;
      panel.classList.toggle("wl-file-wide", w > 610);
      panel.classList.toggle("wl-file-narrow", w <= 470);
      panel.classList.toggle("wl-file-compact", w <= 399);
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="wl-shell-workspace">
      <PodShell
        wsUrl={podExecWsUrl(tab.clusterId, tab.namespace, tab.pod, tab.container)}
        podName={tab.pod}
        namespace={tab.namespace}
        container={tab.container}
        active={active}
        onClose={onClose}
        inline
      />
      <div
        hidden={!expanded}
        className="wl-file-divider"
        title="拖拽调整 Shell / 文件窗口宽度"
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = e.clientX + filePanel.current!.getBoundingClientRect().width;
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            setWidth(Math.max(300, Math.min(780, drag.current - e.clientX)));
          }
        }}
      />
      <section ref={filePanel} className="wl-file-panel" hidden={!expanded} style={{ width }} aria-label="文件管理">
        <div
          className={intro ? "wl-shell-header wl-file-panel-header-intro" : "wl-shell-header"}
          onAnimationEnd={() => setIntro(false)}
        >
          <ShellIcon name="folder" />
          <strong>文件管理</strong>
          <span className="wl-shell-target">{intro && "支持上传 / 下载与目录操作"}</span>
          <button type="button" className="wl-shell-button" title="收起文件窗口"
            onClick={() => { setExpanded(false); setIntro(false); }}>
            <ShellIcon name="collapse" />
          </button>
        </div>
        <FileManagerPanel clusterId={tab.clusterId} namespace={tab.namespace}
          pod={tab.pod} container={tab.container} expanded={expanded} />
      </section>
      {!expanded && (
        <button type="button" className="wl-file-expand" title="展开文件窗口" onClick={() => setExpanded(true)}>
          <ShellIcon name="expand" /><ShellIcon name="folder" />文件管理
        </button>
      )}
    </div>
  );
}

export const BottomPanel: React.FC<BottomPanelProps> = ({
  tabs,
  activeTabId,
  onActiveTab,
  onCloseTab,
  onCloseAll,
  heightRatio,
  onHeightRatioChange,
  minimized,
  onMinimizedChange,
  onEditSaved,
  onToast,
}) => {
  const [dragging, setDragging] = useState(false);
  const dragStartY = useRef(0);
  const dragStartRatio = useRef(0);

  const handleDragStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setDragging(true);
      dragStartY.current = e.clientY;
      dragStartRatio.current = heightRatio;
    },
    [heightRatio],
  );

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      const deltaY = dragStartY.current - e.clientY;
      const deltaRatio = deltaY / window.innerHeight;
      let next = dragStartRatio.current + deltaRatio;
      next = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, next));
      onHeightRatioChange(next);
    };
    const onUp = () => setDragging(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [dragging, onHeightRatioChange]);

  const slotRef = useRef<HTMLDivElement>(null);
  const tabBarRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const content = contentRef.current;
    const slot = slotRef.current;
    const tabBar = tabBarRef.current;
    if (!content || !slot || !tabBar) return;
    setPanelInert(content, minimized);
    if (!minimized) return;

    // 顶栏占位与面板位移共用实测高度，包含拖拽条、边框和标签滚动条。
    const panel = content.parentElement!;
    const measure = () => {
      slot.style.setProperty("--wl-workspace-bar", (content.offsetTop + panel.clientTop) + "px");
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(tabBar);
    return () => observer.disconnect();
  }, [minimized]);

  const activeTabRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeTabId]);

  const { dirtyIds, markDirty, discard, setDiscard, requestDiscard } = useWorkspaceGuard();

  if (tabs.length === 0) return null;

  const panel = (
    <div
      className="wl-workspace-panel"
      data-minimized={minimized}
      style={{
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        width: "100%",
        maxWidth: "100%",
        height: `${heightRatio * 100}vh`,
        display: "flex",
        flexDirection: "column",
        backgroundColor: "var(--wl-bg-elevated)",
        borderTop: "1px solid var(--wl-border-sidebar)",
        zIndex: 100,
        boxShadow: "var(--wl-shadow-bottom-panel)",
        /* 防止宽标签把 fixed 层撑出视口，避免视口级横向滚动与标签条 scrollbar 混淆 */
        overflowX: "hidden",
        overflowY: "hidden",
        boxSizing: "border-box",
      }}
    >
      {discard && (
        <WlPortal>
          <ConfirmDialog
            open
            title="放弃未保存的修改？"
            description="继续后，下列编辑内容将丢失。"
            items={tabs.filter((t) => discard.ids.includes(t.id)).map((t) => {
              const task = t.type === "edit" ? `${t.yamlKind ?? "pod"} YAML` : t.type === "config-editor" ? "ConfigMap 键" : "Secret 键";
              return `${t.clusterId} / ${t.namespace || "集群级"} · ${task} / ${t.pod}`;
            })}
            confirmText="放弃修改"
            cancelText="保留修改"
            onClose={() => setDiscard(null)}
            onConfirm={discard.proceed}
          />
        </WlPortal>
      )}
      {/* 拖拽条 */}
      <div
        role="button"
        tabIndex={0}
        onMouseDown={minimized ? undefined : handleDragStart}
        onClick={() => minimized && onMinimizedChange(false)}
        onKeyDown={e => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onMinimizedChange(!minimized);
          }
        }}
        style={{
          height: 8,
          cursor: minimized ? "pointer" : "ns-resize",
          background: dragging
            ? "var(--wl-bg-control)"
            : "linear-gradient(180deg, var(--wl-border-sidebar) 0%, var(--wl-bg-elevated) 100%)",
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
        title={minimized ? "点击展开" : "拖拽调整高度"}
      >
        {!minimized && (
          <span
            style={{ width: 40, height: 3, borderRadius: 2, backgroundColor: "var(--wl-bottom-resize-handle)", fontSize: 0 }}
          />
        )}
      </div>

      {/* 标签栏 + 最小化/关闭全部 */}
      <div
        ref={tabBarRef}
        style={{
          display: "flex",
          alignItems: "center",
          borderBottom: "1px solid var(--wl-border-sidebar)",
          flexShrink: 0,
          minHeight: 36,
          /* 作为列 flex 子项时须可窄于内容，否则整行 min-width 会变成所有标签宽度之和 */
          minWidth: 0,
          width: "100%",
          maxWidth: "100%",
          overflow: "hidden",
        }}
      >
        <div
          className="wl-bottom-panel-tabs-scroll"
          style={{
            display: "flex",
            flex: 1,
            flexBasis: 0,
            alignItems: "center",
            overflowX: "auto",
            overflowY: "hidden",
            minWidth: 0,
            maxWidth: "100%",
            overscrollBehaviorX: "contain",
            WebkitOverflowScrolling: "touch",
            /* 为横向 scrollbar 留出独立带区，避免悬停/拖动时压住标签标题 */
            paddingBottom: 12,
            boxSizing: "border-box",
          }}
        >
          {tabs.map((t) => (
            <div
              key={t.id}
              ref={activeTabId === t.id ? activeTabRef : undefined}
              className={`wl-bottom-panel-tab${activeTabId === t.id ? " wl-bottom-panel-tab--active" : ""}`}
            >
              <button type="button" aria-pressed={activeTabId === t.id} onClick={() => onActiveTab(t.id)}
                style={{ border: 0, background: "none", padding: 0, font: "inherit", color: "inherit", cursor: "pointer" }}>
                {dirtyIds.has(t.id) && <span title="未保存">● </span>}
                {t.clusterId} / {t.namespace || "集群级"} · {t.type === "shell"
                  ? `Shell: ${t.title}`
                  : t.type === "logs"
                    ? `Logs: ${t.title}`
                    : t.type === "edit"
                      ? `${t.yamlKind === "deployment" ? "Deployment" : t.yamlKind === "statefulset" ? "StatefulSet" : t.yamlKind === "ingress" ? "Ingress" : t.yamlKind === "service" ? "Service" : t.yamlKind === "pvc" ? "PVC" : t.yamlKind === "node" ? "Node" : t.yamlKind === "configmap" ? "ConfigMap" : "Pod"}: ${t.pod}`
                      : t.type === "config-editor"
                        ? `Config Editor: ${t.pod}`
                      : t.title}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  requestDiscard(t.id, () => onCloseTab(t.id));
                }}
                style={{
                  padding: 0,
                  border: "none",
                  background: "none",
                  color: "var(--wl-text-muted)",
                  cursor: "pointer",
                  fontSize: 14,
                  lineHeight: 1,
                }}
                title="关闭此标签"
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 4, padding: "4px 8px", flexShrink: 0, alignItems: "center" }}>
          <button
            type="button"
            onClick={() => onMinimizedChange(!minimized)}
            style={panelBtnStyle}
            title={minimized ? "展开" : "最小化"}
          >
            {minimized ? "▴" : "▾"}
          </button>
          <button type="button" onClick={() => requestDiscard(null, onCloseAll)} style={panelBtnStyle} title="关闭全部">
            关闭全部
          </button>
        </div>
      </div>

      {/* 内容区：所有标签常驻 DOM 仅隐藏，避免切换/最小化时 Shell 重连清空输出 */}
      {tabs.length > 0 && (
        <div
          ref={contentRef}
          className="wl-workspace-content"
          aria-hidden={minimized}
          style={{
            flex: 1,
            minHeight: 0,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {tabs.map((tab) => (
            <div
              key={tab.id}
              style={{
                display: activeTabId !== tab.id ? "none" : "flex",
                /* 必须是 column：默认 row 时子项在主轴（横向）上 flex-grow 为 0，Logs/YAML 等会缩成内容宽导致右侧大片留白 */
                flexDirection: "column",
                flex: 1,
                minHeight: 0,
                minWidth: 0,
                overflow: "hidden",
                backgroundColor: tab.type === "shell" ? "var(--wl-terminal-bg)" : undefined,
              }}
            >
              <React.Suspense fallback="正在加载工作区…">
                {tab.type === "shell" ? (
                  <ShellWorkspace tab={tab} active={activeTabId === tab.id && !minimized} onClose={() => onCloseTab(tab.id)} />
                ) : tab.type === "logs" ? (
                  <LogsTab
                    clusterId={tab.clusterId}
                    namespace={tab.namespace}
                    podName={tab.pod}
                    container={tab.container}
                    containers={tab.containers}
                    source={tab.logSource}
                    onClose={() => onCloseTab(tab.id)}
                    isActive={activeTabId === tab.id}
                  />
                ) : tab.type === "edit" ? (
                  <PodYamlEditTab
                    key={tab.readOnly ? "view" : "edit"}
                    guard={{ id: tab.id, markDirty, requestDiscard }}
                    clusterId={tab.clusterId}
                    namespace={tab.namespace}
                    podName={tab.pod}
                    yamlKind={tab.yamlKind ?? "pod"}
                    onClose={() => onCloseTab(tab.id)}
                    onSaved={(result) => onEditSaved?.(tab, result)}
                    isActive={activeTabId === tab.id}
                    readOnly={tab.readOnly}
                  />
                ) : tab.type === "secret-yaml" ? (
                  <SecretYamlPreview clusterId={tab.clusterId} namespace={tab.namespace} name={tab.pod} />
                ) : tab.type === "secret-editor" && tab.secretUid ? (
                  <SecretKeyEditor
                    guard={{ id: tab.id, markDirty, requestDiscard }}
                    clusterId={tab.clusterId}
                    namespace={tab.namespace}
                    name={tab.pod}
                    uid={tab.secretUid}
                    onSaved={() => {
                      onEditSaved?.(tab);
                      onToast?.("Secret 键值已更新");
                    }}
                  />
                ) : tab.configMap && tab.configMapReferences ? (
                  <ConfigMapEditorTab
                    guard={{ id: tab.id, markDirty, requestDiscard }}
                    clusterId={tab.clusterId}
                    configMap={tab.configMap}
                    references={tab.configMapReferences}
                    onClose={() => onCloseTab(tab.id)}
                    onSaved={(result) => onEditSaved?.(tab, result)}
                    setToastMessage={onToast}
                  />
                ) : (
                  <div style={{ padding: 16, color: "var(--wl-text-secondary)", fontSize: 12 }}>ConfigMap 编辑器缺少资源数据</div>
                )}
              </React.Suspense>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div ref={slotRef} style={{ flexShrink: 0, height: minimized ? "var(--wl-workspace-bar)" : 0 }}>
      {panel}
    </div>
  );
};

const panelBtnStyle: React.CSSProperties = {
  padding: "4px 8px",
  borderRadius: 4,
  border: "1px solid var(--wl-border-strong)",
  backgroundColor: "var(--wl-bg-control)",
  color: "var(--wl-text-secondary)",
  cursor: "pointer",
  fontSize: 12,
};
