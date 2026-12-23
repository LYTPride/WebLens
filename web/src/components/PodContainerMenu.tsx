import React, { useLayoutEffect, useRef, useState } from "react";
import { ResourceRowMenuItem } from "./ResourceRowMenu";

type Action = "shell" | "logs";
type Props = {
  canPodExec: boolean;
  containers: string[];
  onSelect: (kind: Action, container: string) => void;
};

export function PodContainerMenu({ canPodExec, containers, onSelect }: Props) {
  const [active, setActive] = useState<Action | null>(null);
  const group = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<number>();
  const pinned = useRef<Action | null>(null);
  const cancel = () => window.clearTimeout(timer.current);

  function hover(action: Action | null) {
    cancel();
    timer.current = window.setTimeout(() => {
      pinned.current = null;
      setActive(action);
    }, 160);
  }

  useLayoutEffect(() => () => window.clearTimeout(timer.current), []);

  // 二级面板独立定位，不参与一级菜单的宽高测量。
  useLayoutEffect(() => {
    const list = panel.current;
    const button = group.current?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]');
    const menu = group.current?.parentElement;
    if (!list || !button || !menu) return;
    const place = () => {
      const rect = menu.getBoundingClientRect();
      const left = rect.left > window.innerWidth - rect.right;
      const room = left ? rect.left : window.innerWidth - rect.right;
      list.style.setProperty("--wl-menu-room", (room - 12) + "px");
      list.style.left = (left ? rect.left - list.offsetWidth - 4 : rect.right + 4) + "px";
      const top = button.getBoundingClientRect().top - list.clientTop - parseFloat(getComputedStyle(list).paddingTop);
      list.style.top = Math.max(8, Math.min(top, window.innerHeight - list.offsetHeight - 8)) + "px";
      button.dataset.side = left ? "left" : "right";
    };
    place();
    let frame = 0;
    const schedule = (event: Event) => {
      if (event.target === list) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      delete button.dataset.side;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [active, containers.length]);

  const branch = (kind: Action, label: string) => (
    <>
      <ResourceRowMenuItem
        icon={kind}
        aria-expanded={active === kind}
        onPointerEnter={event => {
          if (event.pointerType === "mouse" && active !== kind) hover(kind);
          else cancel();
        }}
        onClick={() => {
          cancel();
          pinned.current = pinned.current === kind ? null : kind;
          setActive(pinned.current);
        }}
      >
        {label}
      </ResourceRowMenuItem>
      {active === kind && (
        <div ref={panel} className="wl-container-menu wl-dropdown-surface--menu" role="group"
          aria-label={label + " 容器"} onPointerEnter={cancel}>
          {containers.map(name => (
            <ResourceRowMenuItem key={name} icon="container" onClick={() => onSelect(kind, name)}>
              {name}
            </ResourceRowMenuItem>
          ))}
        </div>
      )}
    </>
  );

  return (
    <div ref={group} onPointerLeave={event => {
      cancel();
      if (event.pointerType === "mouse" && !pinned.current) hover(null);
    }}>
      {canPodExec && branch("shell", "Shell")}
      {branch("logs", "Logs")}
    </div>
  );
}
