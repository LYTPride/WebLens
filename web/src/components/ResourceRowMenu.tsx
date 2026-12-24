import React, { useRef } from "react";
import { DropdownMenuPortal } from "./DropdownMenuPortal";
import { WlMenuItemButton, type WlMenuItemButtonProps } from "./portal/WlMenuItemButton";

type ResourceRowMenuProps = {
  label: string;
  open: boolean;
  busy?: boolean;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
};

export function ResourceRowMenu({ label, open, busy, disabled, onOpenChange, children }: ResourceRowMenuProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <div style={{ position: "relative" }}>
      <button
        ref={triggerRef}
        type="button"
        className="wl-table-menu-trigger"
        title="操作"
        aria-label={label}
        aria-expanded={open}
        disabled={disabled || busy}
        onClick={() => onOpenChange(!open)}
        style={{
          width: 28,
          height: 28,
          borderRadius: "50%",
          cursor: busy ? "not-allowed" : "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 16,
          lineHeight: 1,
          opacity: busy ? 0.5 : 1,
        }}
      >
        ⋮
      </button>
      {open && (
        <DropdownMenuPortal
          triggerRef={triggerRef}
          onClose={() => onOpenChange(false)}
          align="right"
          surfaceClassName="wl-row-menu"
        >
          {children}
        </DropdownMenuPortal>
      )}
    </div>
  );
}

const icons = {
  shell: "M4 5l7 7-7 7M13 19h7",
  logs: "M4 5h16M4 10h16M4 15h10M4 20h13",
  edit: "M13 6l5 5M4 20l5-1L21 7l-5-5L4 14z",
  delete: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7",
  forceDelete: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M9 11l6 6m0-6-6 6",
  scale: "M7 20V4L3 8m4-4 4 4M17 4v16l4-4m-4 4-4-4",
  restart: "M3 11a9 9 0 1 1 2 7M3 4v7h7",
  settings: "M3 8h4m4 0h10M3 16h10m4 0h4M7 6h4v4H7zM13 14h4v4h-4z",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  container: "M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5m-9 5v10",
};

export function ResourceRowMenuItem({ icon, children, ...props }: WlMenuItemButtonProps & { icon: keyof typeof icons }) {
  return (
    <WlMenuItemButton {...props}>
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none"
        stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d={icons[icon]} />
      </svg>
      {children}
    </WlMenuItemButton>
  );
}
