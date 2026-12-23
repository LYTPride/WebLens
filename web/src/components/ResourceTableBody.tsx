import React from "react";
import { mountedRows, useTableWindow } from "../hooks/useTableWindow";
import { useTheme } from "../theme/ThemeContext";
import type { ResourceListSortState } from "../utils/resourceListSort";

type Row = { name?: string; metadata?: { uid?: string; namespace?: string; name?: string } };
type Props<T extends Row> = {
  rows: T[];
  sort: ResourceListSortState<string> | "default";
  placeholder?: React.ReactNode;
  /** 除资源对象外影响行展示的输入。事件回调通过 useRowActions 读取。 */
  inputs: (row: T, key: string) => unknown[];
  children: (row: T) => React.ReactNode;
};

function rowKey({ metadata, name }: Row) {
  return metadata?.uid || `${metadata?.namespace ?? ""}/${metadata?.name ?? name}`;
}

export function useRowActions<T>(actions: T) {
  const ref = React.useRef(actions);
  React.useLayoutEffect(() => { ref.current = actions; });
  return ref;
}

function RowContent<T>({ row, render }: { row: T; render: (row: T) => React.ReactNode; inputs: unknown[] }) {
  return render(row);
}

const CachedRow = React.memo(RowContent, (a, b) =>
  a.row === b.row && a.inputs.length === b.inputs.length && a.inputs.every((v, i) => Object.is(v, b.inputs[i]))
) as typeof RowContent;

function spacer(height: number) {
  return height > 0 && (
    <tr aria-hidden="true" data-spacer=""><td style={{ height, padding: 0, border: 0 }} /></tr>
  );
}

export function ResourceTableBody<T extends Row>({ rows, sort, placeholder, inputs, children }: Props<T>) {
  const { reducedMotion } = useTheme();
  const { body, start, end, above, below } = useTableWindow(rows);
  return (
    <TableRows {...{ body, rows, sort, reducedMotion, start }}>
      {placeholder}
      {spacer(above)}
      {rows.slice(start, end).map(row => {
        const key = `${row.metadata?.namespace ?? ""}/${row.metadata?.name ?? row.name ?? ""}`;
        return <CachedRow key={rowKey(row)} row={row} inputs={inputs(row, key)} render={children} />;
      })}
      {spacer(below)}
    </TableRows>
  );
}

type BodyProps = Pick<Props<Row>, "rows" | "sort"> & {
  body: React.RefObject<HTMLTableSectionElement>;
  start: number;
  reducedMotion: boolean;
  children: React.ReactNode;
};
type Snapshot = {
  positions: Map<string, number>;
  rects: Map<HTMLTableRowElement, DOMRect> | null;
} | "cancel" | null;

const MOVE_MS = 280;
const STAGGER_MS = 12;
const STAGGER_GROUP = 5;
const BURST_MS = MOVE_MS + (STAGGER_GROUP - 1) * STAGGER_MS;
const MAX_MOVING_ROWS = 40;

class TableRows extends React.Component<BodyProps, {}, Snapshot> {
  private moves = new Set<Animation>();
  private lastUpdate = -Infinity;
  private inBurst = false;

  getSnapshotBeforeUpdate(prev: BodyProps): Snapshot {
    const { rows, sort, reducedMotion } = this.props;
    const manual = sort !== prev.sort;
    const reset = reducedMotion !== prev.reducedMotion || rows.length !== prev.rows.length;
    if (manual || reset) {
      this.lastUpdate = -Infinity;
      this.inBurst = false;
    }
    if (reset) return "cancel";
    if ((!sort && !manual) || rows.length < 2) return null;
    if (rows === prev.rows || rows.every((row, i) => rowKey(row) === rowKey(prev.rows[i]))) {
      return manual ? "cancel" : null;
    }
    const positions = new Map(prev.rows.map((row, i) => [rowKey(row), i]));
    if (rows.some(row => !positions.has(rowKey(row)))) return "cancel";

    // 连续实时重排只提示一次，不延迟数据。手动排序和恢复默认始终响应。
    if (!manual) {
      const now = performance.now();
      const frequent = now - this.lastUpdate < BURST_MS;
      this.lastUpdate = now;
      if (frequent && this.inBurst) return "cancel";
      this.inBurst = frequent;
    }
    const nodes = mountedRows(this.props.body.current!);
    const light = reducedMotion || this.inBurst || nodes.length > MAX_MOVING_ROWS;
    return { positions, rects: light ? null : new Map(nodes.map(row => [row, row.getBoundingClientRect()])) };
  }

  componentDidUpdate(_prev: BodyProps, _: {}, before: Snapshot) {
    if (!before) return;
    this.cancelMoves();
    if (before === "cancel") return;

    const table = this.props.body.current!.closest("table")!;
    const pane = table.parentElement!.getBoundingClientRect();
    const top = pane.top + table.tHead!.offsetHeight;
    const visible = (rect: DOMRect) => rect.bottom > top && rect.top < pane.bottom;
    const nodes = mountedRows(this.props.body.current!);
    const after = nodes.map(row => row.getBoundingClientRect());
    let index = this.props.start - 1;
    nodes.forEach((row, i) => {
      if (!row.hasAttribute("data-detail")) index++;
      const item = this.props.rows[index];
      if (!item) return;
      const previous = before.positions.get(rowKey(item))!;
      const to = after[i];
      const isVisible = visible(to);
      if (!before.rects || nodes.length > MAX_MOVING_ROWS) {
        if (isVisible && previous !== index) this.highlight(row);
        return;
      }

      const from = before.rects.get(row);
      const wasVisible = from && visible(from);
      if (!wasVisible && !isVisible) return;
      // 窗口外的来源没有 DOM 坐标，按原逻辑位置判断入场方向。
      const dy = from ? from.top - to.top : (previous - index) * to.height;
      if (!dy) return;
      const travel = Math.sign(dy) * Math.min(Math.abs(dy), to.height * 2);
      const start = wasVisible ? dy : travel;
      const end = isVisible ? 0 : dy - travel;
      this.track(row.animate(
        [
          { transform: `translateY(${start}px)`, opacity: wasVisible ? 1 : 0 },
          { transform: `translateY(${end}px)`, opacity: isVisible ? 1 : 0 },
        ],
        {
          duration: MOVE_MS, delay: (i % STAGGER_GROUP) * STAGGER_MS,
          fill: "backwards", easing: "cubic-bezier(0.22, 0.75, 0.25, 1)",
        },
      ));
    });
  }

  private highlight(row: HTMLTableRowElement) {
    this.track(row.animate([
      { backgroundColor: "var(--wl-sort-pulse-bg)", boxShadow: "inset 3px 0 var(--wl-sort-pulse-line)", offset: 0.2 },
      { backgroundColor: "var(--wl-bg-table)", boxShadow: "inset 3px 0 transparent" },
    ], { id: "wl-sort-highlight", duration: 1500, easing: "steps(10, end)" }));
  }

  private track(move: Animation) {
    this.moves.add(move);
    move.onfinish = () => this.moves.delete(move);
  }

  private cancelMoves() {
    this.moves.forEach(move => move.cancel());
    this.moves.clear();
  }

  componentWillUnmount() {
    this.cancelMoves();
  }

  render() {
    return <tbody ref={this.props.body} style={{ overflowAnchor: "none" }} className="wl-table-body wl-resource-table-body">{this.props.children}</tbody>;
  }
}
