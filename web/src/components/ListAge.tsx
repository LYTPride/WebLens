import React from "react";
import { useNowTick } from "../hooks/useNowTick";
import { formatAgeFromMetadata } from "../utils/k8sCreationTimestamp";
import {
  CLOCK_SKEW_WARN_THRESHOLD_MS, getClockSkewMs, getCurrentServerNow, type ServerClockSnapshot,
} from "../utils/serverClock";

const ListAge = React.createContext(0);

/** 普通列表的秒级更新只通知已挂载的 Age 单元格和时钟提示。详情或动态排序已计时时复用其时间。 */
export function ListAgeProvider({ clock, now, active, children }: {
  clock: ServerClockSnapshot | null;
  now?: number;
  active: boolean;
  children: React.ReactNode;
}) {
  const tick = useNowTick(1000, active && now === undefined);
  const time = React.useMemo(() => now ?? getCurrentServerNow(clock, tick), [clock, now, tick]);
  return <ListAge.Provider value={time}>{children}</ListAge.Provider>;
}

export function ListAgeCell({ metadata, style, title }: {
  metadata?: object;
  style: React.CSSProperties;
  title?: boolean;
}) {
  const age = formatAgeFromMetadata(metadata, React.useContext(ListAge));
  return <td style={style} title={title ? age : undefined}>{age}</td>;
}

export function ClockSkewHint() {
  const skew = Math.abs(Math.round(getClockSkewMs(React.useContext(ListAge))));
  if (skew <= CLOCK_SKEW_WARN_THRESHOLD_MS) return null;
  return (
    <span className="wl-list-inline-warn-accent" title={`本地与服务端时间偏差约 ${skew}ms`}>
      <span aria-hidden style={{ fontSize: 13, lineHeight: 1 }}>⏱</span>
      本地时间与集群时间存在偏差，Age 已按服务端时间校准
    </span>
  );
}
