import type { IngressPodFilter } from "../../utils/ingressTroubleshoot";
import React, { useState } from "react";
import type { K8sEvent, ServiceDescribeView } from "../../api";
import { DescribeEventsSection } from "./DescribeEventsSection";
import { ResourceJumpChip } from "../ResourceJumpChip";
import { ResourceNameWithCopy } from "../ResourceNameWithCopy";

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

const miniTh: React.CSSProperties = {
  textAlign: "left",
  padding: "6px 8px",
  borderBottom: "1px solid var(--wl-border-table-header)",
  fontSize: 11,
  color: "var(--wl-text-secondary)",
};
const miniTd: React.CSSProperties = {
  padding: "6px 8px",
  borderBottom: "1px solid var(--wl-border-table-row)",
  fontSize: 12,
  color: "var(--wl-text-heading)",
  verticalAlign: "top",
  wordBreak: "break-word",
};

export type ServiceDescribeContentProps = {
  view?: ServiceDescribeView | null;
  events: K8sEvent[];
  ageLabel: string;
  onJumpSelector: (filter: IngressPodFilter) => void;
  onJumpPods?: (podName: string, namespace?: string, uid?: string) => void;
  onJumpIngress?: (ingressName: string) => void;
  onCopyName: (name: string) => void;
};

export function ServiceDescribeContent({
  view,
  events,
  ageLabel,
  onJumpSelector,
  onJumpPods,
  onJumpIngress,
  onCopyName,
}: ServiceDescribeContentProps) {
  if (!view || typeof view !== "object") {
    return <div style={{ fontSize: 12, color: "var(--wl-text-secondary)" }}>暂无 Describe 数据</div>;
  }

  const selector = view.selector;
  const total = view.endpointReadyCount + view.endpointNotReadyCount;
  const diagnosis = view.type === "ExternalName" ? "外部域名，未验证远端可用性"
    : view.endpointIssue || (!total ? "没有端点地址" : !view.endpointReadyCount ? "当前无就绪端点"
      : view.endpointNotReadyCount ? "部分端点未就绪" : "已发现就绪端点");
  const noEndpoints = view.endpointReadyCount === 0 && view.endpointNotReadyCount === 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <section className="wl-context">
        <strong>{view.name} → {diagnosis}</strong>
        {!view.endpointIssue && view.type !== "ExternalName" && <div>Endpoints · {view.endpointReadyCount} / {total} 就绪</div>}
        {selector && Object.keys(selector).length > 0 && (
          <ResourceJumpChip label="查看选择器匹配的 Pods" onClick={() =>
            onJumpSelector({ serviceName: view.name, namespace: view.namespace, selector })} />
        )}
        {view.endpointRows?.filter(row => !row.ready && row.podName).map(row => (
          <div key={row.ip}>未就绪 · {row.ip} {onJumpPods &&
            <ResourceJumpChip label={row.podName!} onClick={() => onJumpPods(row.podName!, view.namespace, row.podUid)} />}</div>
        ))}
      </section>
      <section>
        <h4 style={sectionTitle}>基本信息</h4>
        <div style={{ fontSize: 12, color: "var(--wl-text-secondary)", lineHeight: 1.6 }}>
          <div>Name：{view.name ?? "—"}</div>
          <div>Namespace：{view.namespace ?? "—"}</div>
          <div>Type：{view.type || "—"}</div>
          <div>Cluster IP：{view.clusterIP || "None"}</div>
          {view.externalName ? <div>ExternalName：{view.externalName}</div> : null}
          {view.loadBalancerIngress && view.loadBalancerIngress.length > 0 ? (
            <div>LoadBalancer Ingress：{view.loadBalancerIngress.join(", ")}</div>
          ) : null}
          <div>Session Affinity：{view.sessionAffinity || "—"}</div>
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
        <h4 style={sectionTitle}>Ports</h4>
        {!view.ports?.length ? (
          <div style={{ fontSize: 12, color: "var(--wl-text-muted)" }}>无端口定义</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", backgroundColor: "var(--wl-describe-table-bg)", minWidth: 480 }}>
              <thead>
                <tr>
                  <th style={miniTh}>Name</th>
                  <th style={miniTh}>Protocol</th>
                  <th style={miniTh}>Port</th>
                  <th style={miniTh}>TargetPort</th>
                  <th style={miniTh}>NodePort</th>
                </tr>
              </thead>
              <tbody>
                {view.ports.map((p, i) => (
                  <tr key={i}>
                    <td style={miniTd}>{p.name || "—"}</td>
                    <td style={miniTd}>{p.protocol || "TCP"}</td>
                    <td style={miniTd}>{p.port}</td>
                    <td style={miniTd}>{p.targetPort || "—"}</td>
                    <td style={miniTd}>{p.nodePort && p.nodePort > 0 ? p.nodePort : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h4 style={sectionTitle}>Selector</h4>
        {!view.selector || Object.keys(view.selector).length === 0 ? (
          <div style={{ fontSize: 12, color: "var(--wl-text-muted)" }}>无 selector</div>
        ) : (
          <KeyValueTags items={view.selector} />
        )}
      </section>

      <section>
        <h4 style={sectionTitle}>Endpoints</h4>
        <div style={{ fontSize: 12, color: "var(--wl-text-secondary)", marginBottom: 8, lineHeight: 1.5 }}>
          {view.endpointIssue || (noEndpoints && view.type !== "ExternalName" ? "请检查 Pod、选择器及端点配置" : null)}
        </div>
        {!view.endpointRows?.length && !noEndpoints ? (
          <div style={{ fontSize: 12, color: "var(--wl-text-muted)" }}>暂无地址行</div>
        ) : view.endpointRows?.length ? (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", backgroundColor: "var(--wl-describe-table-bg)", minWidth: 560 }}>
              <thead>
                <tr>
                  <th style={miniTh}>IP</th>
                  <th style={miniTh}>Ports</th>
                  <th style={miniTh}>Ready</th>
                  <th style={miniTh}>Pod</th>
                  <th style={miniTh}>健康</th>
                  <th style={miniTh}>Node</th>
                  <th style={miniTh}>说明</th>
                  <th style={miniTh}>联动</th>
                </tr>
              </thead>
              <tbody>
                {view.endpointRows.map((r, i) => (
                  <tr
                    key={i}
                    style={
                      !r.ready
                        ? { backgroundColor: "var(--wl-row-warning-tint)" }
                        : r.podHealth && r.podHealth !== "健康"
                          ? { backgroundColor: "var(--wl-row-attention-tint)" }
                          : undefined
                    }
                  >
                    <td style={miniTd}>{r.ip}</td>
                    <td style={{ ...miniTd, fontSize: 11 }}>{r.ports}</td>
                    <td style={miniTd}>{r.ready ? "是" : "否"}</td>
                    <td style={miniTd}>
                      {r.podName ? (
                        <ResourceNameWithCopy
                          name={r.podName}
                          onCopy={onCopyName}
                          fontSize={12}
                          copyButtonTitle="复制 Pod 名称"
                        />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td style={miniTd}>{r.podHealth || "—"}</td>
                    <td style={{ ...miniTd, fontSize: 11 }}>{r.nodeName || "—"}</td>
                    <td style={{ ...miniTd, fontSize: 11, color: "var(--wl-text-secondary)" }}>{r.note || "—"}</td>
                    <td style={miniTd}>
                      {r.podName && onJumpPods ? (
                        <ResourceJumpChip
                          label="Pods"
                          compact
                          onClick={() => onJumpPods(r.podName!, view.namespace, r.podUid)}
                          title="打开 Pods 并过滤"
                        />
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <section>
        <h4 style={sectionTitle}>关联资源</h4>
        <div style={{ fontSize: 11, color: "var(--wl-text-secondary)", marginBottom: 8 }}>
          关联 Pods（selector 命中，健康标签与列表一致）
        </div>
        {!view.relatedPods?.length ? (
          <div style={{ fontSize: 12, color: "var(--wl-text-muted)" }}>{view.relatedPodsUnavailable ? "关联 Pod 数据不可用" : "无匹配 Pod 或当前无 selector"}</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", backgroundColor: "var(--wl-describe-table-bg)" }}>
              <thead>
                <tr>
                  <th style={miniTh}>Pod</th>
                  <th style={miniTh}>Phase</th>
                  <th style={miniTh}>健康</th>
                  <th style={miniTh}>联动</th>
                </tr>
              </thead>
              <tbody>
                {view.relatedPods.map((p) => (
                  <tr key={p.name}>
                    <td style={miniTd}>
                      <ResourceNameWithCopy
                        name={p.name}
                        onCopy={onCopyName}
                        fontSize={12}
                        copyButtonTitle="复制 Pod 名称"
                      />
                    </td>
                    <td style={miniTd}>{p.phase}</td>
                    <td style={miniTd}>{p.healthLabel}</td>
                    <td style={miniTd}>
                      {onJumpPods ? (
                        <ResourceJumpChip
                          label="Pods"
                          compact
                          onClick={() => onJumpPods(p.name, view.namespace, p.uid)}
                          title="打开 Pods 并过滤"
                        />
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div style={{ fontSize: 11, color: "var(--wl-text-secondary)", margin: "12px 0 8px" }}>
          引用本 Service 的 Ingress（同命名空间扫描）
        </div>
        {!view.referencedByIngresses?.length ? (
          <div style={{ fontSize: 12, color: "var(--wl-text-muted)" }}>未发现引用（或列表规则未指向此 Service）</div>
        ) : (
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--wl-text-heading)", lineHeight: 1.6 }}>
            {view.referencedByIngresses.map((ing, i) => (
              <li key={`${ing.ingressName}-${i}`} style={{ marginBottom: 6 }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: "6px 8px" }}>
                  <ResourceNameWithCopy
                    name={ing.ingressName}
                    onCopy={onCopyName}
                    fontSize={12}
                    copyButtonTitle="复制 Ingress 名称"
                  />
                  {onJumpIngress ? (
                    <ResourceJumpChip
                      label="Ingress"
                      compact
                      onClick={() => onJumpIngress(ing.ingressName)}
                      title="打开 Ingress 列表并过滤"
                    />
                  ) : null}
                </div>
                <span style={{ color: "var(--wl-text-secondary)", fontSize: 11, display: "block", marginTop: 2 }}>
                  {ing.host} {ing.path}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <DescribeEventsSection events={Array.isArray(events) ? events.filter(Boolean) : []} />
    </div>
  );
}
