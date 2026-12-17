import React, { useState } from "react";
import type { K8sEvent, Pod, PvcDescribeView } from "../../api";
import { ResourceJumpChip } from "../ResourceJumpChip";
import { DescribeEventsSection } from "./DescribeEventsSection";
import { DescribePodReferencesTable } from "./DescribePodReferencesTable";
import {
  describePvcStorageClassNote,
  podIsHealthAbnormal,
  podsUsingPvcClaim,
  type PvcListRow,
} from "../../utils/pvcTable";

const sectionTitle: React.CSSProperties = {
  margin: "0 0 8px",
  fontSize: 13,
  color: "var(--wl-text-primary)",
};

const tagStyle: React.CSSProperties = {
  display: "inline-block",
  margin: "0 6px 6px 0",
  padding: "2px 8px",
  borderRadius: 4,
  backgroundColor: "var(--wl-pill-surface-bg)",
  border: "1px solid var(--wl-pill-surface-border)",
  fontSize: 11,
  color: "var(--wl-pill-surface-text)",
  maxWidth: "100%",
  wordBreak: "break-all",
};

function KeyValueTags({ items }: { items: Record<string, string> | undefined }) {
  if (!items || Object.keys(items).length === 0) return <span style={{ fontSize: 12, color: "var(--wl-text-muted)" }}>—</span>;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 0 }}>
      {Object.entries(items).map(([k, v]) => (
        <span key={k} style={tagStyle} title={`${k}=${String(v)}`}>
          <span style={{ color: "var(--wl-text-secondary)" }}>{k}</span>
          <span style={{ color: "var(--wl-text-muted)", margin: "0 4px" }}>=</span>
          {v == null ? "" : String(v)}
        </span>
      ))}
    </div>
  );
}

function CollapsibleAnnotations({ annotations }: { annotations: Record<string, string> | undefined }) {
  const [open, setOpen] = useState(false);
  if (!annotations || Object.keys(annotations).length === 0) {
    return <span style={{ fontSize: 12, color: "var(--wl-text-muted)" }}>—</span>;
  }
  const keys = Object.keys(annotations);
  const preview = keys.slice(0, 2);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{
          padding: "2px 8px",
          marginBottom: 6,
          borderRadius: 4,
          border: "1px solid var(--wl-border-strong)",
          backgroundColor: "var(--wl-describe-section-bg)",
          color: "var(--wl-text-secondary)",
          cursor: "pointer",
          fontSize: 11,
        }}
      >
        {open ? "收起 Annotations" : `展开 Annotations（${keys.length} 项）`}
      </button>
      {!open && (
        <div style={{ fontSize: 11, color: "var(--wl-text-muted)" }}>
          {preview.map((k) => (
            <div key={k} style={{ marginBottom: 2 }}>
              {k}
            </div>
          ))}
          {keys.length > 2 && <div>…</div>}
        </div>
      )}
      {open && <KeyValueTags items={annotations} />}
    </div>
  );
}

export type PvcDescribeContentProps = {
  view?: PvcDescribeView | null;
  events: K8sEvent[];
  ageLabel: string;
  pods: Pod[];
  onCopyName: (name: string) => void;
  onJumpPods?: (podName: string) => void;
};

export function PvcDescribeContent({
  view,
  events,
  ageLabel,
  pods,
  onCopyName,
  onJumpPods,
}: PvcDescribeContentProps) {
  if (!view || typeof view !== "object") {
    return <div style={{ fontSize: 12, color: "var(--wl-text-secondary)" }}>暂无 Describe 数据</div>;
  }

  const statusText = view.isTerminating ? "Terminating" : view.statusPhase || "—";
  const mountingPods = podsUsingPvcClaim(pods, view.namespace, view.name);
  const abnormalPods = mountingPods.filter(podIsHealthAbnormal);
  const scNoteRow: PvcListRow = {
    spec: {
      storageClassName:
        view.storageClass != null && view.storageClass !== "" && view.storageClass !== "—"
          ? view.storageClass
          : undefined,
    },
  };
  const storageClassNote = describePvcStorageClassNote(scNoteRow);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <DescribeEventsSection events={Array.isArray(events) ? events.filter(Boolean) : []} />
      {onJumpPods && abnormalPods.length > 0 && (
        <div className="wl-context">
          <strong>使用此 PVC 的异常 Pod（{abnormalPods.length}）</strong>
          <div className="wl-diagnostic-actions">
            {abnormalPods.slice(0, 3).map(({ metadata }) => (
              <ResourceJumpChip key={metadata.name} label={metadata.name} onClick={() => onJumpPods(metadata.name)} />
            ))}
          </div>
          {abnormalPods.length > 3 && <div>其余见下方「关联资源」。</div>}
        </div>
      )}
      <section>
        <h4 style={sectionTitle}>基本信息</h4>
        <div style={{ fontSize: 12, color: "var(--wl-text-secondary)", lineHeight: 1.6 }}>
          <div>Name：{view.name ?? "—"}</div>
          <div>Namespace：{view.namespace ?? "—"}</div>
          <div>Status：{statusText}</div>
          <div>Volume：{view.volumeName || "—"}</div>
          <div>StorageClass：{view.storageClass || "—"}</div>
          <div style={{ fontSize: 11, color: "var(--wl-text-secondary)", marginTop: 4, lineHeight: 1.5 }}>{storageClassNote}</div>
          <div>存活时间：{ageLabel}</div>
        </div>
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 11, color: "var(--wl-text-secondary)", marginBottom: 4 }}>Labels</div>
          <KeyValueTags items={view.labels} />
        </div>
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 11, color: "var(--wl-text-secondary)", marginBottom: 4 }}>Annotations</div>
          <CollapsibleAnnotations annotations={view.annotations} />
        </div>
      </section>

      <section>
        <h4 style={sectionTitle}>容量与访问模式</h4>
        <div style={{ fontSize: 12, color: "var(--wl-text-secondary)", lineHeight: 1.6 }}>
          <div>Requested Storage：{view.requestedStorage || "—"}</div>
          <div>Capacity：{view.capacity || "—"}</div>
          <div>Access Modes：{view.accessModes || "—"}</div>
          <div>VolumeMode：{view.volumeMode || "—"}</div>
        </div>
      </section>

      <section>
        <h4 style={sectionTitle}>绑定信息</h4>
        <div style={{ fontSize: 12, color: "var(--wl-text-secondary)", lineHeight: 1.6 }}>
          <div>PV Name：{view.volumeName && view.volumeName !== "—" ? view.volumeName : "未绑定"}</div>
          <div style={{ marginTop: 6, color: "var(--wl-text-secondary)", fontSize: 11 }}>
            绑定关系以 PVC status 为准；PV 详情页后续版本可扩展联动。
          </div>
        </div>
      </section>

      <section>
        <h4 style={sectionTitle}>关联资源</h4>
        <div style={{ fontSize: 11, color: "var(--wl-text-secondary)", marginBottom: 8 }}>
          使用本 PVC 的 Pod（由当前作用域 Pods 列表推导 claimName 挂载）
        </div>
        {mountingPods.length === 0 && (
          <div style={{ fontSize: 12, color: "#fbbf24", marginBottom: 8 }}>
            当前列表范围内无同命名空间 Pod 挂载此卷；若实际有负载，请确认命名空间与列表作用域。
          </div>
        )}
        {mountingPods.length === 0 ? (
          <div style={{ fontSize: 12, color: "var(--wl-text-muted)" }}>无关联 Pod</div>
        ) : (
          <DescribePodReferencesTable pods={mountingPods} onCopyName={onCopyName} onJumpPods={onJumpPods} />
        )}
      </section>
    </div>
  );
}
