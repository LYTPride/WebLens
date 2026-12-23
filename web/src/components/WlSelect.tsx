import React, { useEffect, useId, useRef, useState } from "react";
import { DropdownMenuPortal } from "./DropdownMenuPortal";
import { WL_SEARCHABLE_DROPDOWN_SCROLL_STYLE } from "./SearchableDropdownPrimitives";

type Props<T> = {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  width: number;
  disabled?: boolean;
  onChange: (next: T) => void;
};

export function WlSelect<T extends string | number>({ label, value, options, width, disabled, onChange }: Props<T>) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const [active, setActive] = useState<number | null>(null);
  const selected = Math.max(0, options.findIndex(([key]) => key === value));
  const text = options[selected]?.[1] ?? "—";
  const unavailable = disabled || !options.length;
  const open = active !== null && active < options.length && !unavailable;
  const close = () => setActive(null);
  const choose = (next: T) => {
    close();
    triggerRef.current?.focus({ preventScroll: true });
    if (next !== value) onChange(next);
  };

  React.useLayoutEffect(() => {
    if (!open || CSS.supports("scrollbar-gutter: stable both-edges")) return;
    const list = document.getElementById(listId)!;
    // 旧版 Firefox 仅在滚动条所在侧占位，另一侧按实测宽度补齐。
    const observer = new ResizeObserver(() => {
      list.style.setProperty("--wl-scrollbar-width", list.offsetWidth - list.clientWidth + "px");
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [open, listId]);

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
    else setActive(null);
  }, [active, listId, open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="wl-select"
        role="combobox"
        title={text}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        disabled={unavailable}
        style={{ width }}
        onClick={() => setActive(open ? null : selected)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActive(open ? (active + step + options.length) % options.length : selected);
          } else if (event.key === "Home" || event.key === "End") {
            event.preventDefault();
            setActive(event.key === "Home" ? 0 : options.length - 1);
          } else if (open && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            choose(options[active][0]);
          } else if (event.key === "Tab") close();
        }}
      >
        <span>{text}</span>
        <svg aria-hidden width="12" height="12" viewBox="0 0 12 12">
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {open && (
        <DropdownMenuPortal triggerRef={triggerRef} align="left" onClose={close}
          surfaceClassName="wl-select-panel" repositionKey={options.length}
          surfaceStyle={{ minWidth: width, overflow: "hidden" }}>
          <div id={listId} role="listbox" aria-label={label} style={WL_SEARCHABLE_DROPDOWN_SCROLL_STYLE}>
            {options.map(([key, name], index) => (
              <div
                key={key}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={key === value}
                className="wl-select-option"
                data-active={active === index}
                onMouseDown={event => event.preventDefault()}
                onClick={() => choose(key)}
              >
                {name}
              </div>
            ))}
          </div>
        </DropdownMenuPortal>
      )}
    </>
  );
}
