import { useCallback, useEffect, useState } from "react";

export function useWorkspaceGuard() {
  const [dirtyIds, setDirtyIds] = useState(() => new Set<string>());
  const [discard, setDiscard] = useState<{ ids: string[]; proceed: () => void } | null>(null);
  const markDirty = useCallback((id: string, dirty: boolean) => {
    setDirtyIds((prev) => {
      if (prev.has(id) === dirty) return prev;
      const next = new Set(prev);
      if (dirty) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const requestDiscard = (id: string | null, proceed: () => void) => {
    const ids = id === null ? [...dirtyIds] : dirtyIds.has(id) ? [id] : [];
    if (ids.length) setDiscard({ ids, proceed });
    else proceed();
  };
  useEffect(() => {
    if (discard?.ids.some((id) => !dirtyIds.has(id))) setDiscard(null);
    if (!dirtyIds.size) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyIds, discard]);

  return { dirtyIds, markDirty, discard, setDiscard, requestDiscard };
}
