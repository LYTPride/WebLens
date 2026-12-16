import React, { useEffect, useMemo, useRef, useState } from "react";
import { appendLogs, prependHistory, type LogBuffer } from "../utils/logBuffer";
import { fetchPodLogs, podLogsUrl, streamPodLogs } from "../api";
import { ClearableSearchInput } from "./ClearableSearchInput";
import { DropdownMenuPortal } from "./DropdownMenuPortal";

interface LogsTabProps {
  clusterId: string;
  namespace: string;
  podName: string;
  container: string;
  containers: string[];
  source?: { previous: boolean };
  onClose?: () => void;
  /** 仅当标签激活时才建立日志流，避免与 Watch 等长连接争抢导致长时间等待 */
  isActive?: boolean;
}

export const LogsTab: React.FC<LogsTabProps> = ({
  clusterId,
  namespace,
  podName,
  container,
  containers,
  source,
  isActive = true,
}) => {
  const [buffer, setBuffer] = useState<LogBuffer>({ content: "", truncated: false });
  const { content, truncated } = buffer;
  const history = useRef<AbortController | null>(null);
  const [tailLines, setTailLines] = useState(500);
  const [historyNotice, setHistoryNotice] = useState("");
  const [search, setSearch] = useState("");
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);
  const [currentContainer, setCurrentContainer] = useState(container);
  const [error, setError] = useState<string | null>(null);
  const [showPrevious, setShowPrevious] = useState(source?.previous ?? false);
  useEffect(() => {
    setCurrentContainer(container);
    setShowPrevious(source?.previous ?? false);
  }, [source, container]);
  const [showTimestamps, setShowTimestamps] = useState(false);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [loadedAllHistory, setLoadedAllHistory] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sinceTime, setSinceTime] = useState<string | null>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const currentMatchRef = useRef<HTMLSpanElement>(null);
  const downloadMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);

  useEffect(() => {
    if (!isActive) return;
    const controller = new AbortController();
    history.current = controller;
    setBuffer({ content: "", truncated: false });
    setTailLines(500);
    setLoadedAllHistory(false);
    setLoadingOlder(false);
    setHistoryNotice("");
    setAutoScroll(true);
    setError(null);
    setCurrentMatchIndex(0);
    const nowIso = new Date().toISOString();
    setSinceTime(nowIso);
    // 合并短时间内的网络分片，限制全文搜索和渲染频率。
    let pending: LogBuffer = { content: "", truncated: false };
    let timer: number | undefined;
    const flush = () => {
      const chunk = pending;
      pending = { content: "", truncated: false };
      timer = undefined;
      setBuffer((prev) => chunk.truncated ? chunk : appendLogs(prev, chunk.content));
    };
    const cancel = streamPodLogs(clusterId, namespace, podName, {
      container: currentContainer || undefined,
      tailLines: 500,
      previous: showPrevious,
      timestamps: showTimestamps,
      onChunk: (text) => {
        if (controller.signal.aborted) return;
        pending = appendLogs(pending, text);
        timer ??= window.setTimeout(flush, 100);
      },
      onError: (err) => {
        if (!controller.signal.aborted) setError(err.message === "HTTP 413" ? "预览超出上限，请下载完整日志" : err.message);
      },
    });
    return () => {
      window.clearTimeout(timer);
      controller.abort();
      cancel();
    };
  }, [isActive, clusterId, namespace, podName, currentContainer, showPrevious, showTimestamps]);

  useEffect(() => {
    if (!autoScroll) return;
    if (preRef.current) preRef.current.scrollTop = preRef.current.scrollHeight;
  }, [content, autoScroll]);

  const keyword = search.trim();
  const { matches, total } = useMemo(() => {
    if (!keyword) return { matches: [] as { start: number; end: number }[], total: 0 };
    const re = new RegExp(keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    const list: { start: number; end: number }[] = [];
    let m: RegExpExecArray | null;
    while (list.length < 1000 && (m = re.exec(content)) !== null) {
      list.push({ start: m.index, end: m.index + m[0].length });
    }
    return { matches: list, total: list.length };
  }, [content, keyword]);

  const safeIndex = total > 0 ? ((currentMatchIndex % total) + total) % total : 0;
  useEffect(() => {
    if (total > 0 && currentMatchRef.current) {
      currentMatchRef.current.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [safeIndex, total]);

  const goPrev = () => {
    if (total === 0) return;
    setCurrentMatchIndex((i) => (i - 1 + total) % total);
  };
  const goNext = () => {
    if (total === 0) return;
    setCurrentMatchIndex((i) => (i + 1) % total);
  };
  const toBottom = () => {
    if (preRef.current) {
      preRef.current.scrollTop = preRef.current.scrollHeight;
    }
  };

  const logOptions = { container: currentContainer, previous: showPrevious, timestamps: showTimestamps };
  const downloadAsFile = (mode: "visible" | "all") => {
    const a = document.createElement("a");
    if (mode === "all") {
      a.href = podLogsUrl(clusterId, namespace, podName, { ...logOptions, download: true }).toString();
    } else {
      const blob = new Blob([content.replace(/\r?\n/g, "\r\n")], { type: "text/plain;charset=utf-8" });
      a.href = URL.createObjectURL(blob);
    }
    a.download = `${podName}-${currentContainer}-${mode}-logs.txt`;
    a.click();
    if (mode === "visible") URL.revokeObjectURL(a.href);
  };

  const segments = useMemo(() => {
    if (!keyword || matches.length === 0) {
      return [{ type: "text" as const, value: content }];
    }
    const list: { type: "text" | "match"; value: string; matchIndex?: number }[] = [];
    let last = 0;
    matches.forEach(({ start, end }, i) => {
      if (start > last) list.push({ type: "text", value: content.slice(last, start) });
      list.push({ type: "match", value: content.slice(start, end), matchIndex: i });
      last = end;
    });
    if (last < content.length) list.push({ type: "text", value: content.slice(last) });
    return list;
  }, [content, keyword, matches]);

  const handleScroll = async () => {
    const el = preRef.current;
    const signal = history.current?.signal;
    if (!el || !signal || signal.aborted || !content || truncated || loadedAllHistory || loadingOlder || el.scrollTop > 40) return;
    setAutoScroll(false);
    setHistoryNotice("");
    setLoadingOlder(true);
    const height = el.scrollHeight;
    const top = el.scrollTop;
    const next = tailLines * 2;
    try {
      const url = podLogsUrl(clusterId, namespace, podName, { ...logOptions, tailLines: next });
      const { text: snapshot, truncated: limited } = await fetchPodLogs(url, signal);
      if (signal.aborted) return;
      if (prependHistory(buffer, content, snapshot) === buffer) {
        setHistoryNotice("无法可靠拼接历史，已保留当前日志。可下载完整日志。");
        setLoadedAllHistory(true);
        return;
      }
      setBuffer((current) => prependHistory(current, content, snapshot));
      setTailLines(next);
      const lines = snapshot.trimEnd().split("\n", next).length;
      if (limited || lines < next || next >= 8000) {
        setLoadedAllHistory(true);
        if (limited || lines === next) setHistoryNotice("已达到历史预览上限，可下载完整日志。");
      }
      requestAnimationFrame(() => {
        if (!signal.aborted && el.scrollTop === top) el.scrollTop = top + el.scrollHeight - height;
      });
    } catch (err: any) {
      if (signal.aborted) return;
      if (err.response?.status === 413) {
        setLoadedAllHistory(true);
        setHistoryNotice("历史预览超过 4 MiB，请下载完整日志。");
      } else {
        setHistoryNotice("历史加载失败，请重新上翻。");
      }
    } finally {
      if (!signal.aborted) setLoadingOlder(false);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        width: "100%",
        alignSelf: "stretch",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "6px 10px",
          borderBottom: "1px solid var(--wl-border-sidebar)",
          flexShrink: 0,
          minWidth: 0,
          width: "100%",
          boxSizing: "border-box",
        }}
      >
        <label style={{ fontSize: 12, color: "var(--wl-text-secondary)" }}>容器：</label>
        <select
          value={currentContainer}
          onChange={(e) => setCurrentContainer(e.target.value)}
          style={{
            padding: "4px 8px",
            borderRadius: 4,
            border: "1px solid var(--wl-border-strong)",
            backgroundColor: "var(--wl-bg-elevated)",
            color: "var(--wl-text-heading)",
            fontSize: 12,
            cursor: "pointer",
          }}
        >
          {containers.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {sinceTime && (
          <span style={{ fontSize: 12, color: "var(--wl-text-muted)", marginLeft: 8, whiteSpace: "nowrap" }}>
            开始查看{" "}
            {(() => {
              const d = new Date(sinceTime);
              if (Number.isNaN(d.getTime())) return sinceTime;
              return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(
                d.getDate(),
              ).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(
                d.getMinutes(),
              ).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
            })()}
          </span>
        )}
        <div style={{ flex: 1, minWidth: 0 }} />
        <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--wl-text-secondary)" }}>
          <input
            type="checkbox"
            checked={showPrevious}
            onChange={(e) => setShowPrevious(e.target.checked)}
            style={{ margin: 0 }}
          />
          上次实例日志
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--wl-text-secondary)" }}>
          <input
            type="checkbox"
            checked={showTimestamps}
            onChange={(e) => setShowTimestamps(e.target.checked)}
            style={{ margin: 0 }}
          />
          显示时间戳
        </label>
        <button
          type="button"
          onClick={() => {
            setSearch("error");
            setCurrentMatchIndex(0);
          }}
          style={navBtnStyle}
          title="快速匹配 error"
        >
          error
        </button>
        <button
          type="button"
          onClick={() => {
            setSearch("warn");
            setCurrentMatchIndex(0);
          }}
          style={navBtnStyle}
          title="快速匹配 warn"
        >
          warn
        </button>
        <button
          type="button"
          onClick={() => setAutoScroll((v) => !v)}
          style={navBtnStyle}
          title={autoScroll ? "暂停自动滚动" : "恢复自动滚动"}
        >
          {autoScroll ? "暂停滚动" : "自动滚动"}
        </button>
        <ClearableSearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setCurrentMatchIndex(0);
          }}
          placeholder="搜索关键字"
          style={{ width: 140 }}
          inputStyle={{
            padding: "4px 8px",
            borderRadius: 4,
            border: "1px solid var(--wl-border-strong)",
            backgroundColor: "var(--wl-bg-input)",
            color: "var(--wl-text-heading)",
            fontSize: 12,
          }}
        />
        {keyword && (
          <>
            <span style={{ fontSize: 12, color: "var(--wl-text-secondary)", whiteSpace: "nowrap" }}>
              × {total === 1000 && "前 1000 项 "}{total > 0 ? `${safeIndex + 1}/${total}` : "0/0"}
            </span>
            <button
              type="button"
              onClick={goPrev}
              title="上一处匹配"
              style={navBtnStyle}
            >
              ▲
            </button>
            <button
              type="button"
              onClick={goNext}
              title="下一处匹配"
              style={navBtnStyle}
            >
              ▼
            </button>
          </>
        )}
        <button
          type="button"
          onClick={toBottom}
          title="滚到底部"
          style={{ ...navBtnStyle, padding: "4px 8px" }}
        >
          To bottom ▼
        </button>
        <div style={{ position: "relative" }}>
          <button
            ref={downloadMenuOpen ? downloadMenuTriggerRef : undefined}
            type="button"
            onClick={() => setDownloadMenuOpen((v) => !v)}
            title="下载日志"
            style={{ ...navBtnStyle, padding: "4px 10px", marginLeft: 4 }}
          >
            Download
          </button>
          {downloadMenuOpen && (
          <DropdownMenuPortal
            onClose={() => setDownloadMenuOpen(false)}
            triggerRef={downloadMenuTriggerRef}
            align="right"
            surfaceStyle={{ padding: 0, minWidth: 140 }}
          >
            <button
              type="button"
              className="wl-menu-item"
              onClick={() => {
                setDownloadMenuOpen(false);
                downloadAsFile("visible");
              }}
              style={{
                display: "block",
                width: "100%",
                padding: "8px 12px",
                border: "none",
                cursor: "pointer",
                fontSize: 13,
                textAlign: "left",
              }}
            >
              Visible logs
            </button>
            <button
              type="button"
              className="wl-menu-item"
              onClick={() => {
                setDownloadMenuOpen(false);
                downloadAsFile("all");
              }}
              style={{
                display: "block",
                width: "100%",
                padding: "8px 12px",
                border: "none",
                borderTop: "1px solid var(--wl-border-strong)",
                cursor: "pointer",
                fontSize: 13,
                textAlign: "left",
              }}
            >
              All logs
            </button>
          </DropdownMenuPortal>
          )}
        </div>
      </div>
      {(error || truncated || historyNotice || loadingOlder) && (
        <div role="status" style={{ padding: "4px 10px", fontSize: 12, color: "var(--wl-text-secondary)" }}>
          {error && <span style={{ color: "var(--wl-status-error-text)" }}>{error} </span>}
          {truncated ? "预览仅保留最近约 52 万字符，可下载完整日志。" : loadingOlder ? "加载更早日志…" : historyNotice}
        </div>
      )}
      <pre
        ref={preRef}
        onScroll={handleScroll}
        style={{
          flex: 1,
          minWidth: 0,
          width: "100%",
          margin: 0,
          padding: 10,
          overflow: "auto",
          boxSizing: "border-box",
          fontSize: 13,
          fontFamily:
            "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
          color: "var(--wl-text-heading)",
          backgroundColor: "var(--wl-describe-table-bg)",
          whiteSpace: "pre-wrap",
          wordBreak: "break-all",
          minHeight: 0,
        }}
      >
        {content === "" ? (
          error ? "" : "(等待日志…)"
        ) : (
          segments.map((seg, i) =>
            seg.type === "text" ? (
              <span key={i}>{seg.value}</span>
            ) : (
              <span
                key={i}
                ref={seg.matchIndex === safeIndex ? currentMatchRef : undefined}
                style={{
                  backgroundColor:
                    seg.matchIndex === safeIndex ? "var(--wl-log-match-active-bg)" : "var(--wl-log-match-inactive-bg)",
                  color:
                    seg.matchIndex === safeIndex
                      ? "var(--wl-log-match-active-text)"
                      : "var(--wl-log-match-inactive-text)",
                }}
              >
                {seg.value}
              </span>
            ),
          )
        )}
      </pre>
    </div>
  );
};

const navBtnStyle: React.CSSProperties = {
  padding: "2px 6px",
  borderRadius: 4,
  border: "1px solid var(--wl-border-strong)",
  backgroundColor: "var(--wl-bg-control)",
  color: "var(--wl-text-heading)",
  cursor: "pointer",
  fontSize: 12,
  lineHeight: 1.2,
};
