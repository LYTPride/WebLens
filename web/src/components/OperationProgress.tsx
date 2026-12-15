import React, { useEffect, useState } from "react";
import { operationProgress, type Operation } from "../utils/operationProgress";
import { ResourceJumpChip } from "./ResourceJumpChip";

export function OperationProgress({ tasks, rows, synced, clear, locate }: {
  tasks: Operation[];
  rows: Parameters<typeof operationProgress>[1];
  synced: boolean;
  clear: () => void;
  locate: (task: Operation) => void;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);
  return <details className="wl-context" open style={{ maxHeight: "18vh", overflow: "auto" }}>
    <summary>最近操作 · {tasks.length}</summary>
    {tasks.map(task => <div key={task.uid}>
      {new Date(task.started).toLocaleTimeString()} · {task.namespace}/{task.name} · {task.action} · {" "}
      <strong>{synced ? operationProgress(task, rows, now) : "已提交，等待同步"}</strong>{" "}
      <ResourceJumpChip label="定位" onClick={() => locate(task)} />
    </div>)}
    <ResourceJumpChip label="清除记录" onClick={clear} />
  </details>;
}
