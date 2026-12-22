import React, { useLayoutEffect, useRef, useState } from "react";
import { useTheme } from "../theme/ThemeContext";

// 收起时短暂保留最后一帧，业务层仍可立即清空目标。重新打开会取消卸载。
export function PanelTransition({ children }: { children: React.ReactElement | null | false }) {
  const { reducedMotion } = useTheme();
  const host = useRef<HTMLDivElement>(null);
  const last = useRef<React.ReactElement | null>(null);
  const [session, setSession] = useState(0);
  const [exited, setExited] = useState(true);
  const visible = !!children;
  const current = children && <React.Fragment key={session}>{children}</React.Fragment>;

  useLayoutEffect(() => {
    if (current) last.current = current;
  }, [current]);

  useLayoutEffect(() => {
    if (visible) {
      setExited(false);
      return;
    }
    const finish = () => {
      last.current = null;
      setExited(true);
    };
    if (!host.current) return finish();
    // 在退场结束前重开也必须创建新会话，不能恢复已经放弃的草稿。
    setSession(n => n + 1);
    const panel = host.current;
    panel.inert = true;
    const surface = panel.querySelector(".wl-workspace-panel, .wl-describe-drawer");
    const slide = surface?.getAnimations().find(a => a instanceof CSSTransition && a.transitionProperty === "transform");
    let cancelled = false;
    if (slide) {
      const done = () => { if (!cancelled) finish(); };
      slide.finished.then(done, done);
    } else finish();
    return () => {
      panel.inert = false;
      cancelled = true;
    };
  }, [visible, reducedMotion]);

  if (!visible && (exited || reducedMotion)) return null;
  return (
    <div ref={host} className={reducedMotion ? undefined : "wl-panel-motion"}
      data-closing={!visible} style={{ display: "contents" }}>
      {current || last.current}
    </div>
  );
}
