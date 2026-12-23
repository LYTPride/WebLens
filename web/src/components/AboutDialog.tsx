import React, { useEffect, useRef } from "react";
import { Z_INDEX } from "../constants/zLayers";
import { CloudScopeLogo } from "./CloudScopeLogo";
import { WlPortal } from "./portal/WlPortal";

export function AboutDialog({ onClose }: { onClose: () => void }) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" && event.key !== "Tab") return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") onClose();
      else closeButton.current?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const { version, builtAt, commit } = __BUILD_INFO__;
  return (
    <WlPortal>
      <div className="wl-about-backdrop" style={{ zIndex: Z_INDEX.modal }}>
        <div role="dialog" aria-modal="true" aria-labelledby="about-title" className="wl-about">
          <h3 id="about-title"><CloudScopeLogo size={32} />云镜智能体 CloudScope</h3>
          <dl>
            <dt>产品线</dt><dd>企业版</dd>
            <dt>版本</dt><dd>{version}</dd>
            <dt>构建时间</dt><dd><time dateTime={builtAt}>{new Date(builtAt).toLocaleString("zh-CN", { timeZoneName: "short" })}</time></dd>
            <dt>提交版本</dt><dd><code>{commit}</code></dd>
          </dl>
          <div className="wl-about-actions">
            <button ref={closeButton} autoFocus type="button" className="wl-confirm-btn-primary" onClick={onClose}>关闭</button>
          </div>
        </div>
      </div>
    </WlPortal>
  );
}
