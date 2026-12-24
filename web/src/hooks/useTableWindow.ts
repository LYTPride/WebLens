import { useLayoutEffect, useMemo, useRef, useState } from "react";

const BUFFER = 6;
const ESTIMATE = 44;

function indexAt(offsets: number[], y: number) {
  let lo = 0, hi = offsets.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (offsets[mid + 1] <= y) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function mountedRows(body: HTMLTableSectionElement) {
  return Array.from(body.rows).filter(row => !row.hasAttribute("data-spacer") && !row.hasAttribute("data-placeholder"));
}

/** 主行和紧随其后的展开行共享一个逻辑位置。只缓存已测量的资源，释放被替换的对象。 */
export function useTableWindow(rows: object[]) {
  const body = useRef<HTMLTableSectionElement>(null);
  const heights = useRef(new WeakMap<object, number>());
  const estimate = useRef(ESTIMATE);
  const pinnedToEnd = useRef(false);
  const [revision, refresh] = useState(0);
  const [viewport, setViewport] = useState({ top: 0, height: 720 });
  const offsets = useMemo(() => {
    const result = [0];
    for (const row of rows) result.push(result[result.length - 1] + (heights.current.get(row) ?? estimate.current));
    return result;
  }, [rows, revision]);

  const start = Math.max(0, indexAt(offsets, viewport.top) - BUFFER);
  const end = Math.min(rows.length, indexAt(offsets, viewport.top + viewport.height) + BUFFER + 1);

  useLayoutEffect(() => {
    const section = body.current!;
    const table = section.closest("table")!;
    const pane = table.parentElement!;
    const sync = () => {
      const top = pane.scrollTop;
      const height = pane.clientHeight;
      pinnedToEnd.current = top > 0 && top + height >= pane.scrollHeight - 1;
      setViewport(old => old.top === top && old.height === height ? old : { top, height });
    };
    const observer = new ResizeObserver(sync);
    observer.observe(pane);
    pane.addEventListener("scroll", sync);
    sync();
    return () => {
      observer.disconnect();
      pane.removeEventListener("scroll", sync);
    };
  }, []);

  useLayoutEffect(() => {
    if (!rows.length) return;
    const section = body.current!;
    const pane = section.closest("table")!.parentElement!;
    // 拖动滚动条至末端时，最后一批多行消息的实测高度可能超过估值。
    if (end === rows.length && pinnedToEnd.current) pane.scrollTop = pane.scrollHeight;
    const measure = () => {
      const nodes = mountedRows(section);
      let measured = 0;
      let i = start;
      let changed = false;
      let adjustment = 0;
      for (let j = 0; j < nodes.length && i < end; j++, i++) {
        const main = nodes[j].getBoundingClientRect().height;
        if (!main) return;
        measured += main;
        const detail = nodes[j + 1]?.hasAttribute("data-detail") ? nodes[++j].getBoundingClientRect().height : 0;
        const height = main + detail;
        heights.current.set(rows[i], height);
        const diff = height - (offsets[i + 1] - offsets[i]);
        if (!diff) continue;
        changed = true;
        if (offsets[i + 1] <= pane.scrollTop) adjustment += diff;
      }
      if (changed) {
        // 首屏消息长度可能相差很大，初始估值采用主行均值，排除展开区。
        if (revision === 0 && i > start) estimate.current = measured / (i - start);
        // 补偿视口上方新测得的高度，避免换行消息或展开区挤动当前阅读位置。
        if (adjustment && !pinnedToEnd.current) pane.scrollTop += adjustment;
        refresh(value => value + 1);
      }
    };
    const observer = new ResizeObserver(measure);
    observer.observe(section);
    return () => observer.disconnect();
  }, [rows, offsets, start, end, revision]);

  return { body, start, end, above: offsets[start], below: offsets[rows.length] - offsets[end] };
}
