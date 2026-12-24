import { useLayoutEffect } from "react";

export interface EditorGuard {
  id: string;
  markDirty: (id: string, dirty: boolean) => void;
  requestDiscard: (id: string, proceed: () => void) => void;
}

// 父组件只接收标签 ID 和修改状态，不保存编辑内容。
export function useEditorGuard({ id, markDirty, requestDiscard }: EditorGuard, dirty: boolean) {
  useLayoutEffect(() => {
    markDirty(id, dirty);
    return () => markDirty(id, false);
  }, [id, markDirty, dirty]);
  return (proceed: () => void) => requestDiscard(id, proceed);
}
