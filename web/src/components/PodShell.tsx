import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTheme } from "../theme/ThemeContext";
import { Terminal, type ITheme } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";

interface PodShellProps {
  wsUrl: string;
  podName: string;
  namespace: string;
  onClose: () => void;
  /** 内嵌模式：不占满屏，无遮罩，适合放在底部面板中 */
  inline?: boolean;
}

export const PodShell: React.FC<PodShellProps> = ({ wsUrl, podName, namespace, onClose, inline }) => {
  const { theme } = useTheme();
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const manualCloseRef = useRef(false);
  const [reconnectSeq, setReconnectSeq] = useState(0);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });
  const [hoverMenuItem, setHoverMenuItem] = useState<"copy" | "paste" | null>(null);

  const readShellTermTheme = useCallback((): ITheme => {
    const cs = getComputedStyle(document.documentElement);
    return {
      background: cs.getPropertyValue("--wl-terminal-bg").trim() || "#020617",
      foreground: cs.getPropertyValue("--wl-terminal-fg").trim() || "#e2e8f0",
      cursor: cs.getPropertyValue("--wl-terminal-cursor").trim() || "#f8fafc",
      cursorAccent: cs.getPropertyValue("--wl-terminal-cursor-accent").trim() || "#020617",
      selectionBackground: cs.getPropertyValue("--wl-terminal-selection-bg").trim() || "rgba(56, 189, 248, 0.32)",
    };
  }, []);

  const applyShellThemeToTerm = useCallback(() => {
    const term = termRef.current;
    if (!term) return;
    const termTheme = readShellTermTheme();
    term.options.theme = termTheme;
    // xterm 主题切换后，已渲染行有时不会立即重绘，主动 refresh 避免出现黑白反转残留。
    if (term.rows > 0) term.refresh(0, term.rows - 1);
    const host = containerRef.current;
    if (host) {
      host.style.backgroundColor = termTheme.background ?? "";
      const viewport = host.querySelector(".xterm-viewport") as HTMLElement | null;
      if (viewport) viewport.style.backgroundColor = termTheme.background ?? "";
    }
  }, [readShellTermTheme]);

  // 初始化 xterm 终端
  useEffect(() => {
    const termTheme = readShellTermTheme();
    const term = new Terminal({
      fontFamily:
        "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
      fontSize: 14,
      theme: termTheme,
      cursorBlink: true,
      scrollback: 2000,
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    fitAddonRef.current = fitAddon;
    termRef.current = term;
    if (containerRef.current) {
      term.open(containerRef.current);
      fitAddon.fit();
      term.focus();
    }

    return () => {
      fitAddonRef.current = null;
      term.dispose();
      termRef.current = null;
    };
  }, [readShellTermTheme]);

  useEffect(() => {
    // 主题切换时，ThemeProvider 会在 effect 中更新 data-theme。
    // 这里用双帧应用，确保拿到最新 token，避免偶发取到上一个主题颜色。
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      applyShellThemeToTerm();
      raf2 = requestAnimationFrame(() => {
        applyShellThemeToTerm();
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [theme, applyShellThemeToTerm]);

  // 当容器尺寸变化（包括拖动底部面板高度、浏览器窗口变化）时，自动让终端充满整个黑色区域
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const fit = fitAddonRef.current;
    if (fit) {
      fit.fit();
    }
    const ro = new ResizeObserver(() => {
      const f = fitAddonRef.current;
      if (f) f.fit();
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, []);

  // 建立 WebSocket 与容器内 /bin/sh 的双向连接（支持手动重连，不清空历史输出）
  useEffect(() => {
    manualCloseRef.current = false;
    setConnected(false);

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;
    ws.binaryType = "arraybuffer";

    ws.onopen = () => {
      setConnected(true);
      termRef.current?.writeln("\r\n[已重连，新的会话已开始]");
    };
    ws.onclose = () => {
      const manual = manualCloseRef.current;
      setConnected(false);
      if (!manual) {
        termRef.current?.writeln("\r\n[连接已关闭]");
      }
    };
    ws.onerror = () => {
      if (!manualCloseRef.current) {
        termRef.current?.writeln("\r\n[连接错误]");
      }
    };
    ws.onmessage = (ev) => {
      const data = ev.data;
      let text: string;
      if (data instanceof ArrayBuffer) {
        text = new TextDecoder().decode(data);
      } else if (typeof data === "string") {
        text = data;
      } else {
        return;
      }
      termRef.current?.write(text);
    };

    return () => {
      manualCloseRef.current = true;
      ws.onmessage = ws.onopen = ws.onclose = ws.onerror = null;
      try {
        ws.close();
      } catch {
        // ignore
      }
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
    };
  }, [wsUrl, reconnectSeq]);

  const reconnectNow = useCallback(() => {
    // 先在历史输出末尾插入分隔，让新 prompt 出现在下方
    termRef.current?.writeln("\r\n────────── [手动重连] ──────────");
    // 立刻打断当前连接
    const ws = wsRef.current;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      manualCloseRef.current = true;
      try {
        ws.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    // 触发重新连接（复用同一个 xterm 实例，不清空输出）
    setReconnectSeq((v) => v + 1);
  }, []);

  // 将用户在终端中的键盘输入直接转发到 WebSocket，支持 Tab 补全、方向键历史等
  useEffect(() => {
    const term = termRef.current;
    if (!term) return;

    const disposable = term.onData((data) => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
      wsRef.current.send(data);
    });

    // 自定义按键处理：拦截 Ctrl+V，改为触发浏览器原生粘贴
    const keyHandler = (ev: KeyboardEvent): boolean => {
      if ((ev.ctrlKey || ev.metaKey) && (ev.key === "v" || ev.key === "V")) {
        // 让浏览器处理 Ctrl+V 粘贴，避免发送 ^V 到容器
        return false;
      }
      return true;
    };
    term.attachCustomKeyEventHandler(keyHandler);

    return () => {
      disposable.dispose();
    };
  }, []);

  const panelStyle: React.CSSProperties = {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "var(--wl-overlay-scrim)",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
  };

  const boxStyle: React.CSSProperties = inline
    ? {
        flex: 1,
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        backgroundColor: "var(--wl-terminal-bg)",
      }
    : {
        width: "90%",
        maxWidth: 900,
        height: "70%",
        backgroundColor: "var(--wl-bg-elevated)",
        border: "1px solid var(--wl-border-sidebar)",
        borderRadius: 8,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      };

  const headerStyle: React.CSSProperties = {
    padding: "10px 14px",
    borderBottom: "1px solid var(--wl-border-sidebar)",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    fontSize: 14,
  };

  const terminalStyle: React.CSSProperties = {
    flex: 1,
    minHeight: 0,
    margin: 0,
    padding: 0,
    backgroundColor: "var(--wl-terminal-bg)",
    display: "flex",
  };

  const handleContextMenu: React.MouseEventHandler<HTMLDivElement> = (e) => {
    e.preventDefault();
    const menuWidth = 160;
    const menuHeight = 80;
    let x = e.clientX;
    let y = e.clientY;
    const vw = window.innerWidth || document.documentElement.clientWidth;
    const vh = window.innerHeight || document.documentElement.clientHeight;
    if (x + menuWidth > vw) x = Math.max(0, vw - menuWidth - 4);
    if (y + menuHeight > vh) y = Math.max(0, vh - menuHeight - 4);
    setContextMenu({
      x,
      y,
      visible: true,
    });
  };

  const hideContextMenu = () => {
    setContextMenu((prev) => (prev.visible ? { ...prev, visible: false } : prev));
  };

  const handleCopySelection = async () => {
    const term = termRef.current;
    if (!term) return;
    const text = term.getSelection();
    if (!text) {
      hideContextMenu();
      return;
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand && document.execCommand("copy");
        document.body.removeChild(textarea);
      }
    } finally {
      hideContextMenu();
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      let text = "";
      if (navigator.clipboard && navigator.clipboard.readText) {
        text = await navigator.clipboard.readText();
      }
      if (!text) {
        termRef.current?.writeln("\r\n[粘贴失败：剪贴板为空或浏览器未允许访问，请使用 Ctrl+V 粘贴]");
        hideContextMenu();
        return;
      }
      // 去掉复制时可能带上的换行/空白，避免将独立的换行当作多条命令执行
      text = text.replace(/\r?\n/g, " ").trim();
      if (!text) {
        hideContextMenu();
        return;
      }
      const term = termRef.current;
      if (term) {
        term.focus();
        // 使用 xterm 的 paste：本地立即回显，并通过 onData 管道转发到 WebSocket
        term.paste(text);
      }
    } catch {
      termRef.current?.writeln("\r\n[粘贴失败：浏览器拒绝访问剪贴板，请使用 Ctrl+V 粘贴]");
    } finally {
      hideContextMenu();
    }
  };

  const inner = (
    <div style={boxStyle} onClick={(e) => e.stopPropagation()}>
      <div style={headerStyle}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          <span>
            Shell: {namespace}/{podName} {connected ? "· 已连接" : "· 连接中…"}
          </span>
          <button
            type="button"
            onClick={reconnectNow}
            style={{
              padding: "4px 8px",
              borderRadius: 6,
              border: "1px solid var(--wl-border-strong)",
              backgroundColor: "var(--wl-bg-control)",
              color: "var(--wl-text-heading)",
              cursor: "pointer",
              fontSize: 12,
            }}
            title="立刻断开并重新建立连接（不清空历史输出）"
          >
            重连
          </button>
        </span>
      </div>
      <div
        style={terminalStyle}
        onClick={() => termRef.current?.focus()}
        onContextMenu={handleContextMenu}
      >
        <div
          ref={containerRef}
          className="wl-shell-terminal-host"
          style={{ flex: 1, minHeight: 0, width: "100%", height: "100%" }}
        />
      </div>
      {contextMenu.visible && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1100,
          }}
          onClick={hideContextMenu}
        >
          <div
            style={{
              position: "fixed",
              top: contextMenu.y,
              left: contextMenu.x,
              backgroundColor: "var(--wl-menu-surface)",
              border: "1px solid var(--wl-menu-border)",
              borderRadius: 6,
              boxShadow: "var(--wl-shadow-modal)",
              padding: 4,
              minWidth: 120,
              zIndex: 1101,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={handleCopySelection}
              onMouseEnter={() => setHoverMenuItem("copy")}
              onMouseLeave={() => setHoverMenuItem((v) => (v === "copy" ? null : v))}
              style={{
                display: "block",
                width: "100%",
                padding: "6px 10px",
                border: "none",
                background: hoverMenuItem === "copy" ? "var(--wl-menu-item-hover)" : "transparent",
                color: "var(--wl-text-menu)",
                fontSize: 13,
                textAlign: "left",
                cursor: "pointer",
              }}
            >
              复制
            </button>
            <button
              type="button"
              onClick={handlePasteFromClipboard}
              onMouseEnter={() => setHoverMenuItem("paste")}
              onMouseLeave={() => setHoverMenuItem((v) => (v === "paste" ? null : v))}
              style={{
                display: "block",
                width: "100%",
                padding: "6px 10px",
                border: "none",
                background: hoverMenuItem === "paste" ? "var(--wl-menu-item-hover)" : "transparent",
                color: "var(--wl-text-menu)",
                fontSize: 13,
                textAlign: "left",
                cursor: "pointer",
              }}
            >
              粘贴
            </button>
          </div>
        </div>
      )}
    </div>
  );

  if (inline) return inner;
  return (
    <div style={panelStyle} onClick={(e) => e.target === e.currentTarget && onClose()}>
      {inner}
    </div>
  );
};
