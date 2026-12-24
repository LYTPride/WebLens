import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  deleteInContainer,
  downloadContainerArchiveBlob,
  downloadContainerFilesUrl,
  listContainerFiles,
  mkdirInContainer,
  renameInContainer,
  uploadContainerFile,
  type ContainerFileEntry,
} from "../api";
import {
  FileTransferTasksPanel,
  formatTransferBytes,
  type TransferTask,
} from "./FileTransferTasksPanel";
import { ResizableTh } from "./ResizableTh";
import { ResourceTableBody } from "./ResourceTableBody";
import { sortByState, type ResourceListSortState } from "../utils/resourceListSort";
import { ShellIcon } from "./ShellIcon";
import { WlPortal } from "./portal/WlPortal";
import { ConfirmDialog } from "./ConfirmDialog";
import { InputDialog } from "./InputDialog";
import { trackUsage } from "../utils/usageAnalytics";

type Props = {
  clusterId: string;
  namespace: string;
  pod: string;
  container: string;
  expanded: boolean;
};

type FileSortKey = "name" | "type" | "size" | "group" | "mtime";
const fileCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function fileSortValue(item: ContainerFileEntry, key: FileSortKey) {
  switch (key) {
    case "size": return item.type === "file" && item.size >= 0 ? item.size : undefined;
    case "mtime": return item.mtime != null && item.mtime >= 0 ? item.mtime : undefined;
    case "group": return item.group ?? item.gid?.toString();
    default: return item[key];
  }
}

function joinPath(dir: string, name: string): string {
  if (!dir) return name;
  if (dir === "/") return `/${name}`;
  return `${dir.replace(/\/+$/, "")}/${name}`;
}

function parentPath(p: string): string {
  const clean = (p || "/").replace(/\/+$/, "") || "/";
  if (clean === "/") return "/";
  const idx = clean.lastIndexOf("/");
  if (idx <= 0) return "/";
  return clean.slice(0, idx) || "/";
}

/** 本地时间，与产品内常见展示一致：YYYY-MM-DD HH:mm */
function formatFileMtimeUnix(sec: number | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return "-";
  const d = new Date(sec * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const h = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${day} ${h}:${min}`;
}

export const FileManagerPanel: React.FC<Props> = ({
  clusterId,
  namespace,
  pod,
  container,
  expanded,
}) => {
  const [currentPath, setCurrentPath] = useState("/");
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((n) => n + 1);
  const [pathInput, setPathInput] = useState(currentPath);
  const [addressBarMode, setAddressBarMode] = useState<"breadcrumb" | "edit">("breadcrumb");
  const [items, setItems] = useState<ContainerFileEntry[]>([]);
  const [sort, setSort] = useState<ResourceListSortState<FileSortKey>>(null);
  const sortedItems = useMemo(() => sortByState(items, sort, (a, b, key) => {
    const left = fileSortValue(a, key);
    const right = fileSortValue(b, key);
    // sortByState 会反转降序比较结果，始终把显示为「-」的条目留在末尾。
    if (left == null || right == null) {
      return (Number(left == null) - Number(right == null)) * (sort?.direction === "desc" ? -1 : 1);
    }
    return typeof left === "number" && typeof right === "number"
      ? left - right : fileCollator.compare(String(left), String(right));
  }), [items, sort]);
  const sortHeader = (key: FileSortKey, label: string) => (
    <ResizableTh label={label} sort={{
      direction: sort?.key === key ? sort.direction : null,
      onChange: direction => setSort({ key, direction }),
    }} />
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState(new Set<string>());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fileTableHeaderSelectRef = useRef<HTMLInputElement | null>(null);
  const addressInputRef = useRef<HTMLInputElement | null>(null);
  const [transferTasks, setTransferTasks] = useState<TransferTask[]>([]);
  const skipAddressBlurRef = useRef(false);
  const [deletePaths, setDeletePaths] = useState<string[]>([]);
  const [deleteError, setDeleteError] = useState("");
  const [inputDialog, setInputDialog] = useState<
    | null
    | {
        kind: "rename" | "mkdir";
        title: string;
        label?: string;
        initialValue: string;
        placeholder?: string;
      }
  >(null);
  const crumbsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const crumbs = crumbsRef.current;
    if (crumbs) crumbs.scrollLeft = crumbs.scrollWidth;
  }, [currentPath, addressBarMode, expanded]);

  const enterAddressEditMode = useCallback(() => {
    setPathInput(currentPath);
    setAddressBarMode("edit");
  }, [currentPath]);

  useEffect(() => {
    if (addressBarMode !== "edit") return;
    const id = requestAnimationFrame(() => {
      const el = addressInputRef.current;
      if (!el) return;
      el.focus();
      el.select();
    });
    return () => cancelAnimationFrame(id);
  }, [addressBarMode]);

  const commitPathFromAddressInput = useCallback(() => {
    skipAddressBlurRef.current = true;
    const next = pathInput.trim() || "/";
    const parts: string[] = [];
    for (const part of (next.startsWith("/") ? next : joinPath(currentPath, next)).split("/")) {
      if (part === "..") parts.pop();
      else if (part && part !== ".") parts.push(part);
    }
    const destination = "/" + parts.join("/");
    if (destination === currentPath) refresh();
    else setCurrentPath(destination);
    setAddressBarMode("breadcrumb");
    queueMicrotask(() => {
      skipAddressBlurRef.current = false;
    });
  }, [pathInput, currentPath]);

  const cancelAddressEdit = useCallback(() => {
    setPathInput(currentPath);
    setAddressBarMode("breadcrumb");
  }, [currentPath]);

  const onAddressBarBlur = useCallback(() => {
    if (skipAddressBlurRef.current) return;
    cancelAddressEdit();
  }, [cancelAddressEdit]);

  useLayoutEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    const { signal } = controller;
    setItems([]);
    setSelected(new Set());
    setLoading(true);
    setError(null);
    listContainerFiles(clusterId, namespace, pod, container, currentPath, signal)
      .then((res) => {
        if (!signal.aborted) setItems(res.items || []);
      })
      .catch((e) => {
        if (!signal.aborted) setError(e?.response?.data?.error ?? e?.message ?? "加载目录失败");
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [clusterId, namespace, pod, container, currentPath, expanded, revision]);

  const selectedPaths = useMemo(
    () => Array.from(selected, (name) => joinPath(currentPath, name)),
    [selected, currentPath],
  );
  const canRename = selected.size === 1;

  const breadcrumbs = useMemo(() => {
    const clean = (currentPath || "/").replace(/\/+$/, "") || "/";
    if (clean === "/") return [{ name: "/", path: "/" }];
    const parts = clean.split("/").filter(Boolean);
    const crumbs: Array<{ name: string; path: string }> = [{ name: "/", path: "/" }];
    let acc = "";
    parts.forEach((p) => {
      acc += `/${p}`;
      crumbs.push({ name: p, path: acc });
    });
    return crumbs;
  }, [currentPath]);

  const allSelected = items.length > 0 && selected.size === items.length;
  useEffect(() => {
    const el = fileTableHeaderSelectRef.current;
    if (el) el.indeterminate = selected.size > 0 && !allSelected;
  }, [allSelected, selected]);

  const sizeText = (n: number) => {
    if (n == null || n < 0) return "-";
    if (n < 1024) return `${n}B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)}KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)}MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(1)}GB`;
  };

  const removeTransferTask = useCallback((id: string) => {
    setTransferTasks((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const scheduleRemoveTransferTask = useCallback(
    (id: string) => {
      window.setTimeout(() => removeTransferTask(id), 12000);
    },
    [removeTransferTask],
  );

  const newTaskId = () =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  const doDownload = async () => {
    if (selectedPaths.length === 0) return;
    const entries = items.filter((entry) => selected.has(entry.name));
    const estimateBytes = entries.every((entry) => entry.type === "file" && entry.size >= 0)
      ? entries.reduce((sum, entry) => sum + entry.size, 0) : 0;
    const label =
      selectedPaths.length === 1
        ? selectedPaths[0].replace(/^.*\//, "") || "download.tar"
        : `打包 ${selectedPaths.length} 项 → cloudscope-files-${pod}.tar`;
    const id = newTaskId();
    const initialBasis = estimateBytes > 0 ? "estimated" : "unknown";
    setTransferTasks((prev) => [
      ...prev,
      {
        id,
        kind: "download",
        label,
        status: "running",
        percent: estimateBytes > 0 ? 0 : null,
        loaded: 0,
        total: null,
        downloadBasis: initialBasis,
        estimateTotalBytes: estimateBytes > 0 ? estimateBytes : undefined,
        detail:
          estimateBytes > 0
            ? `列表原始总大小 ${formatTransferBytes(estimateBytes)}，将用于估算进度\ntar 流式响应通常无 Content-Length`
            : "正在连接…\n流式打包，无总大小可用于估算（勾选项含未知大小或总大小为 0）",
      },
    ]);
    const url = downloadContainerFilesUrl(clusterId, namespace, pod, container, selectedPaths);
    try {
      const blob = await downloadContainerArchiveBlob(url, {
        onProgress: ({ loaded, total: clTotal }) => {
          if (clTotal != null && clTotal > 0) {
            const pct = Math.min(99, Math.round((loaded / clTotal) * 100));
            setTransferTasks((prev) =>
              prev.map((t) =>
                t.id === id
                  ? {
                      ...t,
                      downloadBasis: "exact",
                      total: clTotal,
                      loaded,
                      percent: pct,
                      estimateTotalBytes: undefined,
                      detail: `真实进度（HTTP Content-Length：${formatTransferBytes(clTotal)}）`,
                    }
                  : t,
              ),
            );
            return;
          }
          if (estimateBytes > 0) {
            const raw = loaded / estimateBytes;
            const barPct = raw >= 1 ? 97 : Math.min(97, Math.round(raw * 100));
            setTransferTasks((prev) =>
              prev.map((t) =>
                t.id === id
                  ? {
                      ...t,
                      downloadBasis: "estimated",
                      estimateTotalBytes: estimateBytes,
                      loaded,
                      total: null,
                      percent: barPct,
                      detail: `已接收 ${formatTransferBytes(loaded)} / ${formatTransferBytes(estimateBytes)}（估算）\n流式打包中，按原始文件大小估算`,
                    }
                  : t,
              ),
            );
            return;
          }
          setTransferTasks((prev) =>
            prev.map((t) =>
              t.id === id
                ? {
                    ...t,
                    downloadBasis: "unknown",
                    loaded,
                    total: null,
                    percent: null,
                    estimateTotalBytes: undefined,
                    detail: `已接收 ${loaded.toLocaleString()} 字节\n流式打包，无总大小`,
                  }
                : t,
            ),
          );
        },
      });
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = `cloudscope-files-${pod}.tar`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(href);
      setTransferTasks((prev) =>
        prev.map((t) => {
          if (t.id !== id) return t;
          const basis = t.downloadBasis;
          let detail: string;
          if (basis === "exact") {
            detail = "已触发浏览器保存（真实进度 · Content-Length）";
          } else if (basis === "estimated") {
            detail =
              "已触发浏览器保存。tar 实际体积可能大于或小于列表估算（压缩、头信息、目录条目等）";
          } else {
            detail = "已触发浏览器保存（流式打包，无总大小）";
          }
          return {
            ...t,
            status: "success",
            loaded: blob.size,
            total: blob.size,
            percent: basis === "unknown" ? null : 100,
            detail,
          };
        }),
      );
      trackUsage({
        event: "download_file",
        resource: "pod",
        cluster_id: clusterId,
        namespace,
        target: `${namespace}/${pod}/${container}`,
      });
      scheduleRemoveTransferTask(id);
    } catch (e: any) {
      const msg = e?.message ?? "下载失败";
      setTransferTasks((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                status: "error",
                percent: null,
                detail: msg,
              }
            : t,
        ),
      );
    }
  };

  const requestDelete = () => {
    if (selectedPaths.length === 0) return;
    setDeleteError("");
    setDeletePaths(selectedPaths);
  };

  const executeDelete = async () => {
    if (!deletePaths.length) return;
    setDeleteError("");
    try {
      await deleteInContainer(clusterId, namespace, pod, container, deletePaths);
      refresh();
    } catch (e: any) {
      setDeleteError(e?.response?.data?.error ?? e?.message ?? "删除失败");
      throw e;
    }
  };

  const requestRename = () => {
    const one = Array.from(selected)[0];
    if (!one) return;
    setInputDialog({
      kind: "rename",
      title: "重命名",
      label: "新名称",
      initialValue: one,
      placeholder: one,
    });
  };

  const requestMkdir = () => {
    setInputDialog({
      kind: "mkdir",
      title: "新建文件夹",
      label: "文件夹名称",
      initialValue: "new-folder",
      placeholder: "new-folder",
    });
  };

  const doUpload = async (file: File) => {
    const id = newTaskId();
    const knownTotal = file.size > 0 ? file.size : null;
    setTransferTasks((prev) => [
      ...prev,
      {
        id,
        kind: "upload",
        label: file.name,
        status: "running",
        percent: knownTotal ? 0 : null,
        loaded: 0,
        total: knownTotal,
      },
    ]);
    try {
      const dst = joinPath(currentPath, file.name);
      await uploadContainerFile(clusterId, namespace, pod, container, dst, file, {
        onUploadProgress: ({ loaded, total }) => {
          const effTotal = total != null && total > 0 ? total : knownTotal;
          const pct =
            effTotal != null && effTotal > 0
              ? Math.min(99, Math.round((loaded / effTotal) * 100))
              : null;
          setTransferTasks((prev) =>
            prev.map((x) =>
              x.id === id && x.status === "running"
                ? { ...x, loaded, total: effTotal, percent: pct,
                    detail: effTotal && loaded >= effTotal ? "正在写入容器…" : undefined }
                : x,
            ),
          );
        },
      });
      setTransferTasks((prev) =>
        prev.map((x) =>
          x.id === id
            ? {
                ...x,
                status: "success",
                percent: x.percent != null ? 100 : null,
                loaded: file.size,
                total: file.size,
                detail: undefined,
              }
            : x,
        ),
      );
      trackUsage({
        event: "upload_file",
        resource: "pod",
        cluster_id: clusterId,
        namespace,
        target: `${namespace}/${pod}/${container}`,
        extra: { file: file.name },
      });
      refresh();
      scheduleRemoveTransferTask(id);
    } catch (e: any) {
      const msg = e?.response?.data?.error ?? e?.message ?? "上传失败";
      setTransferTasks((prev) =>
        prev.map((x) => (x.id === id ? { ...x, status: "error", percent: null, detail: msg } : x)),
      );
    }
  };

  return (
    <div className="wl-files">
      <div className="wl-file-navigation">
        <button type="button" className="wl-shell-button" title="上一级" disabled={currentPath === "/"}
          onClick={() => setCurrentPath(parentPath(currentPath))}><ShellIcon name="up" /></button>
        <div role="group" aria-label="路径地址栏" className="wl-file-address"
          onDoubleClick={(e) => {
            if (!(e.target as HTMLElement).closest("button[data-crumb]")) enterAddressEditMode();
          }}>
          {addressBarMode === "breadcrumb" ? (
            <div ref={crumbsRef} className="wl-file-crumbs">
              {breadcrumbs.map((b, idx) => (
                <React.Fragment key={b.path}>
                  <button
                    type="button"
                    data-crumb
                    onClick={() => setCurrentPath(b.path)}
                    aria-current={idx === breadcrumbs.length - 1 ? "location" : undefined}
                    title={b.path}
                  >
                    {b.name}
                  </button>
                  {idx < breadcrumbs.length - 1 && (
                    <span aria-hidden>
                      ›
                    </span>
                  )}
                </React.Fragment>
              ))}
              <div
                role="presentation"
                tabIndex={-1}
                onClick={enterAddressEditMode}
                style={{
                  flex: 1,
                  minWidth: 12,
                  alignSelf: "stretch",
                  cursor: "text",
                }}
                title="点击输入完整路径"
              />
            </div>
          ) : (
            <input
              ref={addressInputRef}
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              onBlur={onAddressBarBlur}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  commitPathFromAddressInput();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  skipAddressBlurRef.current = true;
                  cancelAddressEdit();
                  queueMicrotask(() => {
                    skipAddressBlurRef.current = false;
                  });
                }
              }}
              placeholder="/app/logs"
              spellCheck={false}
              autoComplete="off"
              aria-label="目录路径"
            />
          )}
          {addressBarMode === "breadcrumb" && (
            <button type="button" className="wl-shell-button" title="输入完整路径" onClick={enterAddressEditMode}>
              <ShellIcon name="edit" />
            </button>
          )}
        </div>
        <button type="button" className="wl-shell-button" onClick={refresh} title="刷新"><ShellIcon name="refresh" /></button>
      </div>

      <div className="wl-file-tools">
        <button type="button" onClick={() => fileInputRef.current?.click()} disabled={loading || !!error}>
          <ShellIcon name="upload" />上传
        </button>
        <button type="button" onClick={doDownload} disabled={!selected.size}>
          <ShellIcon name="download" />下载
        </button>
        <button type="button" onClick={requestMkdir} disabled={loading || !!error}>
          <ShellIcon name="plus" />新建文件夹
        </button>
        <button type="button" onClick={requestRename} disabled={!canRename}>
          <ShellIcon name="edit" />重命名
        </button>
        <button type="button" onClick={requestDelete} disabled={!selected.size} className="wl-file-delete">
          <ShellIcon name="delete" />删除
        </button>
        {selected.size > 0 && <span>已选 {selected.size} 项</span>}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          style={{ display: "none" }}
          onChange={(e) => {
            const list = e.target.files;
            if (list?.length) Array.from(list).forEach((f) => void doUpload(f));
            e.currentTarget.value = "";
          }}
        />
      </div>

      <FileTransferTasksPanel tasks={transferTasks} onDismissTask={removeTransferTask} />

      <div className="wl-file-list">
        <table aria-label="容器文件" aria-busy={loading}>
          <thead>
            <tr>
              <th>
                <input
                  ref={fileTableHeaderSelectRef}
                  type="checkbox"
                  aria-label="全选当前可见文件与文件夹"
                  disabled={!items.length}
                  checked={allSelected}
                  onChange={() => setSelected(new Set(allSelected ? [] : items.map((it) => it.name)))}
                />
              </th>
              {sortHeader("name", "名称")}
              {sortHeader("type", "类型")}
              {sortHeader("size", "大小")}
              {sortHeader("group", "属组")}
              <th>权限</th>
              {sortHeader("mtime", "修改时间")}
            </tr>
          </thead>
          <ResourceTableBody rows={sortedItems} sort={sort} inputs={it => [selected.has(it.name)]}
            placeholder={!items.length && (
              <tr data-placeholder=""><td colSpan={7} className="wl-file-message">
                {loading ? "加载中…" : error ? <span role="alert">{error}</span> : "空目录"}
              </td></tr>
            )}>
            {it => (
              <tr className="wl-table-row" data-selected={selected.has(it.name)}>
                <td>
                  <input type="checkbox" checked={selected.has(it.name)} aria-label={"选择 " + it.name}
                    onChange={() => setSelected((prev) => {
                      const next = new Set(prev);
                      if (!next.delete(it.name)) next.add(it.name);
                      return next;
                    })} />
                </td>
                <td>
                  {it.type === "dir" ? (
                    <button type="button" className="wl-file-name" title={it.name}
                      onClick={() => setCurrentPath(joinPath(currentPath, it.name))}>
                      <ShellIcon name="folder" /><span>{it.name}</span>
                    </button>
                  ) : (
                    <span className="wl-file-name" title={it.name}><ShellIcon name="file" /><span>{it.name}</span></span>
                  )}
                </td>
                <td>{it.type}</td>
                <td>{it.type === "dir" ? "-" : sizeText(it.size)}</td>
                <td className="wl-file-group" title={it.group && it.gid != null ? `${it.group} (GID ${it.gid})` : it.group || it.gid?.toString()}>
                  {it.group ?? it.gid ?? "-"}
                </td>
                <td className="wl-file-permissions">{it.permissions || "-"}</td>
                <td>{formatFileMtimeUnix(it.mtime)}</td>
              </tr>
            )}
          </ResourceTableBody>
        </table>
      </div>

      <WlPortal>
        <ConfirmDialog
          clusterId={clusterId}
          open={deletePaths.length > 0}
          title={`确认删除 ${deletePaths.length} 项？`}
          description={`将从 ${namespace}/${pod} 的容器 ${container} 永久删除所选路径，请谨慎操作。`}
          items={deletePaths}
          variant="danger"
          onClose={() => setDeletePaths([])}
          onConfirm={executeDelete}
        >
          {deleteError && <span role="alert" style={{ color: "var(--wl-status-error-text)", overflowWrap: "anywhere" }}>{deleteError}</span>}
        </ConfirmDialog>
        <InputDialog
          open={!!inputDialog}
          title={inputDialog?.title ?? ""}
          label={inputDialog?.label}
          initialValue={inputDialog?.initialValue ?? ""}
          placeholder={inputDialog?.placeholder}
          onClose={() => setInputDialog(null)}
          onConfirm={async (value) => {
            if (!inputDialog) return false;
            if (!value || value === "." || value === ".." || value.includes("/")) {
              throw new Error("请输入单个有效名称，不能使用 .、.. 或包含 /");
            }
            const destination = joinPath(currentPath, value);
            if (inputDialog.kind === "rename") {
              if (value === inputDialog.initialValue) return;
              await renameInContainer(clusterId, namespace, pod, container,
                joinPath(currentPath, inputDialog.initialValue), destination);
            } else {
              await mkdirInContainer(clusterId, namespace, pod, container, destination);
            }
            refresh();
          }}
        />
      </WlPortal>
    </div>
  );
};
