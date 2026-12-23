import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTheme } from "../theme/ThemeContext";
import { Terminal, type ITheme } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WlPortal } from "./portal/WlPortal";
import { Z_INDEX } from "../constants/zLayers";
import { ShellIcon } from "./ShellIcon";
import "./shell.css";
import "@xterm/xterm/css/xterm.css";

interface PodShellProps {
  wsUrl: string;
  podName: string;
  namespace: string;
  container: string;
  active: boolean;
  onClose: () => void;
  /** 内嵌模式：不占满屏，无遮罩，适合放在底部面板中 */
  inline?: boolean;
}

export const PodShell: React.FC<PodShellProps> = ({ wsUrl, podName, namespace, container, active, onClose, inline }) => {
  const { theme } = useTheme();
  const [status, setStatus] = useState<"连接中" | "已连接" | "已断开" | "连接异常">("连接中");
  const target = [namespace, podName, container].filter(Boolean).join(" / ");
  const wsRef = useRef<WebSocket | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [reconnectSeq, setReconnectSeq] = useState(0);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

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

  // 隐藏标签没有可测量的宽高，保留最后一次有效尺寸和滚动历史。
  useEffect(() => {
    const el = containerRef.current;
    if (!active || !el) {
      setContextMenu(null);
      return;
    }
    let frame = 0;
    const scheduleFit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (el.clientWidth && el.clientHeight) fitAddonRef.current?.fit();
      });
    };
    const ro = new ResizeObserver(scheduleFit);
    ro.observe(el);
    if (el.clientWidth && el.clientHeight) fitAddonRef.current?.fit();
    termRef.current?.focus();
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [active]);

  useEffect(() => {
    const term = termRef.current!;
    setStatus("连接中");
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;
    ws.binaryType = "arraybuffer";
    let resizeEnabled = false;
    const sendSize = () => {
      if (!resizeEnabled || ws.readyState !== WebSocket.OPEN) return;
      const size = new DataView(new ArrayBuffer(4));
      size.setUint16(0, term.cols);
      size.setUint16(2, term.rows);
      ws.send(size.buffer);
    };
    const subscription = term.onResize(sendSize);
    ws.onopen = () => {
      setStatus("已连接");
      if (reconnectSeq) term.writeln("\r\n[已重连，新的会话已开始]");
    };
    ws.onclose = ({ code }) => {
      setStatus(code === 1000 ? "已断开" : "连接异常");
      const message = code === 1008 ? "登录状态或 Shell 权限已失效"
        : code === 1000 ? "会话已结束" : "连接异常，请检查容器状态或重连";
      term.writeln("\r\n[" + message + "]");
    };
    ws.onmessage = ({ data }) => {
      // 服务端输出始终为二进制，交给 xterm 流式解码跨帧 UTF-8。
      if (data === "resize-v1") {
        resizeEnabled = true;
        sendSize();
      } else if (data instanceof ArrayBuffer) term.write(new Uint8Array(data));
      else if (typeof data === "string") term.write(data);
    };
    return () => {
      subscription.dispose();
      ws.onmessage = ws.onopen = ws.onclose = null;
      ws.close();
      wsRef.current = null;
    };
  }, [wsUrl, reconnectSeq]);

  const reconnectNow = () => {
    termRef.current?.focus();
    setReconnectSeq((v) => v + 1);
  };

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
    zIndex: Z_INDEX.podShell,
  };

  const boxStyle: React.CSSProperties = inline
    ? {
        flex: 1,
        minWidth: 0,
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

  const hideContextMenu = () => setContextMenu(null);

  useEffect(() => {
    if (!contextMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        hideContextMenu();
        termRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [contextMenu]);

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
    } catch {
      term.writeln("\r\n[复制失败，请检查剪贴板权限]");
    } finally {
      term.focus();
      hideContextMenu();
    }
  };

  const handlePasteFromClipboard = async () => {
    const session = wsRef.current;
    try {
      let text = "";
      if (navigator.clipboard && navigator.clipboard.readText) {
        text = await navigator.clipboard.readText();
      }
      if (session !== wsRef.current || !containerRef.current?.clientWidth || containerRef.current.closest("[inert]")) return;
      if (!text) {
        termRef.current?.writeln("\r\n[粘贴失败：剪贴板为空或浏览器未允许访问，请使用 Ctrl+V 粘贴]");
        hideContextMenu();
        return;
      }
      // 去掉复制时可能带上的换行/空白，避免将独立的换行当作多条命令执行
      text = text.replace(/[\r\n]+/g, " ").trim();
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
      <div className="wl-shell-header">
        <ShellIcon name="shell" />
        <strong>Shell</strong>
        <span className="wl-shell-target" title={target}>{target}</span>
        <span role="status" className="wl-shell-status" data-state={status}>{status}</span>
        <button type="button" className="wl-shell-button" onClick={reconnectNow}
          title="断开并重新建立连接，保留历史输出">
          <ShellIcon name="refresh" />重连
        </button>
      </div>
      <div
        className="wl-shell-screen"
        onClick={() => termRef.current?.focus()}
        onContextMenu={(e) => {
          e.preventDefault();
          setContextMenu({ x: e.clientX, y: e.clientY });
        }}
      >
        <div ref={containerRef} className="wl-shell-terminal-host" />
      </div>
      {active && contextMenu && (
        <WlPortal>
          <div
            style={{ position: "fixed", inset: 0, zIndex: inline ? Z_INDEX.dropdownSurface : Z_INDEX.podShell + 1 }}
            onClick={hideContextMenu}
            onContextMenu={(e) => { e.preventDefault(); hideContextMenu(); }}
          >
            <div
              className="wl-row-menu wl-dropdown-surface--menu"
              style={{
                position: "fixed",
                left: `min(${contextMenu.x}px, 100vw - 180px)`,
                top: `min(${contextMenu.y}px, 100vh - 90px)`,
              }}
              onMouseDown={(e) => e.preventDefault()}
            >
              <button className="wl-menu-item" type="button" disabled={!termRef.current?.hasSelection()} onClick={handleCopySelection}>
                <ShellIcon name="copy" />复制
              </button>
              <button className="wl-menu-item" type="button" disabled={status !== "已连接"} onClick={handlePasteFromClipboard}>
                <ShellIcon name="paste" />粘贴
              </button>
            </div>
          </div>
        </WlPortal>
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
