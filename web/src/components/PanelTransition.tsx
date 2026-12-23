import React, { useLayoutEffect, useRef, useState } from "react";
import { useTheme } from "../theme/ThemeContext";

function blurPanelControl(event: FocusEvent) {
  if (event.target instanceof HTMLElement) event.target.blur();
}

export function setPanelInert(panel: HTMLElement, inactive: boolean) {
  panel.toggleAttribute("inert", inactive);
  if ("inert" in HTMLElement.prototype) return;
  // Firefox 96 在退场动画结束前仍允许控件接收焦点。
  if (inactive) {
    panel.addEventListener("focus", blurPanelControl, true);
    const active = document.activeElement;
    if (active instanceof HTMLElement && panel.contains(active)) active.blur();
  } else {
    panel.removeEventListener("focus", blurPanelControl, true);
  }
}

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
      // 首次挂载先计算收起位置，Firefox 96 不支持 @starting-style。
      if (!reducedMotion) void host.current?.offsetWidth;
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
    setPanelInert(panel, true);
    const surface = panel.querySelector(".wl-workspace-panel, .wl-describe-drawer");
    const slide = surface?.getAnimations().find(a => a instanceof CSSTransition && a.transitionProperty === "transform");
    let cancelled = false;
    if (slide) {
      const done = () => { if (!cancelled) finish(); };
      slide.finished.then(done, done);
    } else finish();
    return () => {
      setPanelInert(panel, false);
      cancelled = true;
    };
  }, [visible, reducedMotion]);

  if (!visible && (exited || reducedMotion)) return null;
  return (
    <div ref={host} className={reducedMotion ? undefined : "wl-panel-motion"}
      data-closing={!visible || exited} aria-hidden={!visible} style={{ display: "contents" }}>
      {current || last.current}
    </div>
  );
}
