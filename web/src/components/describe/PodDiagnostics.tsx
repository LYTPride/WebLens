import React from "react";
import type { PodDescribe } from "../../api";
import { containerRows, podReferences, podTimeline, eventReferences } from "../../utils/podDiagnostics";
import { resolveInvolvedKindToListView } from "../../utils/v1HiddenViews";
import { DescribeEventsSection } from "./DescribeEventsSection";
import { ResourceJumpChip } from "../ResourceJumpChip";

export function PodDiagnostics({ data, canExec, open, jump }: {
  data: PodDescribe;
  canExec: boolean;
  open: (type: "logs" | "shell", container: string, previous?: boolean) => void;
  jump: (kind: string, name: string, namespace: string, uid?: string) => void;
}) {
  const { pod } = data;
  const rows = containerRows(pod);
  const refs = podReferences(data);
  const statuses = pod.status?.containerStatuses ?? [];
  return <>
    {data.eventsUnavailable && <div>关联事件不可用，仅显示容器时间线</div>}
    <DescribeEventsSection title="事件与容器时间线" events={podTimeline(data)} actions={event => {
      const targets = eventReferences(pod, refs, event).filter(ref => resolveInvolvedKindToListView(ref.kind));
      if (!targets.length) return null;
      return <div className="wl-diagnostic-actions">
        {targets.length > 1 ? "建议逐一核对" : "建议查看"}
        {targets.map(({ kind, name }) => <span key={kind + name}>
          {kind} <ResourceJumpChip label={name} onClick={() => jump(kind, name, pod.metadata.namespace)} />
        </span>)}
      </div>;
    }} />
    <section className="wl-context">
      <strong>{pod.status?.reason ?? pod.status?.phase ?? "待确认"} · 就绪 {statuses.filter(s => s.ready).length}/{pod.spec?.containers?.length ?? 0}</strong>
      {rows.map(c => (
        <div className="wl-diagnostic-row" key={c.name}>
          <strong>{c.name} · {c.reason}</strong> · 重启 {c.status?.restartCount ?? 0} 次
          <div>{c.image} {c.ports?.map(p => `${p.containerPort}/${p.protocol ?? "TCP"}`).join(", ")}</div>
          {c.exit && <div>最近退出 · {c.exit.reason} · ExitCode {c.exit.exitCode ?? "—"}</div>}
          {c.status?.state?.waiting?.message && <div>{c.status.state.waiting.message}</div>}
          <div className="wl-diagnostic-actions">
            {!!c.status?.restartCount && <ResourceJumpChip label="上次实例日志" onClick={() => open("logs", c.name, true)} />}
            <ResourceJumpChip label="当前日志" onClick={() => open("logs", c.name)} />
            {canExec && c.status?.state?.running && <ResourceJumpChip label="Shell" onClick={() => open("shell", c.name)} />}
          </div>
        </div>
      ))}
      {(refs.length > 0 || data.servicesUnavailable) && <div className="wl-diagnostic-row">
        <strong>关联资源</strong>
        {refs.map(({ kind, name, uid }) => <div key={kind + name}>
          {kind === "Service" ? "Service（选择器匹配）" : kind} {" "}
          {resolveInvolvedKindToListView(kind)
            ? <ResourceJumpChip label={name} onClick={() => jump(kind, name, pod.metadata.namespace, uid)} />
            : name}
        </div>)}
        {data.servicesUnavailable && <div>Service 关联数据不可用</div>}
      </div>}
    </section>
  </>;
}
