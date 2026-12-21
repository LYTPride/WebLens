import React, { useEffect, useRef } from "react";
import { CloudScopeLogo } from "./CloudScopeLogo";
import { WlPortal } from "./portal/WlPortal";

export function AboutDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const { version, builtAt, commit } = __BUILD_INFO__;
  return (
    <WlPortal>
      <dialog ref={dialog} aria-labelledby="about-title" onClose={onClose} className="wl-about">
        <h3 id="about-title"><CloudScopeLogo size={32} />云镜智能体 CloudScope</h3>
        <dl>
          <dt>产品线</dt><dd>企业版</dd>
          <dt>版本</dt><dd>{version}</dd>
          <dt>构建时间</dt><dd><time dateTime={builtAt}>{new Date(builtAt).toLocaleString("zh-CN", { timeZoneName: "short" })}</time></dd>
          <dt>提交版本</dt><dd><code>{commit}</code></dd>
        </dl>
        <form method="dialog"><button type="submit" className="wl-confirm-btn-primary">关闭</button></form>
      </dialog>
    </WlPortal>
  );
}
