import { useEffect, useState } from "react";
import type { PanelTab } from "../components/BottomPanel";
import { useAuth } from "../auth/AuthContext";
import { canInScope } from "../auth/permissions";

export function useWorkspaceTabs() {
  const { auth } = useAuth();
  /** 底部面板：Shell/Logs 多标签 */
  const [panelTabs, setPanelTabs] = useState<PanelTab[]>([]);
  const [activePanelTabId, setActivePanelTabId] = useState<string | null>(null);
  const [panelHeightRatio, setPanelHeightRatio] = useState(0.4);
  const [panelMinimized, setPanelMinimized] = useState(false);
  useEffect(() => {
    if (!auth || auth.user.role !== "user") return;
    const scopes = auth.scopes || [];
    setPanelTabs((current) => {
      let changed = false;
      const next = current.flatMap((tab) => {
        const scope = scopes.find(
          (item) => item.clusterId === tab.clusterId && item.namespace === tab.namespace,
        );
        if (!scope) {
          changed = true;
          return [];
        }
        if (tab.type === "shell" && !canInScope(auth, scope.id, "pod.exec")) {
          changed = true;
          return [];
        }
        if ((tab.type === "config-editor" || tab.type === "secret-editor") && !canInScope(auth, scope.id, "resource.write")) {
          changed = true;
          return [];
        }
        if (tab.type === "edit") {
          const readOnly = !canInScope(auth, scope.id, "resource.write");
          if (tab.readOnly !== readOnly) {
            changed = true;
            return [{ ...tab, readOnly }];
          }
        }
        return [tab];
      });
      return changed ? next : current;
    });
  }, [auth]);

  useEffect(() => {
    if (activePanelTabId && !panelTabs.some((tab) => tab.id === activePanelTabId)) {
      setActivePanelTabId(panelTabs[0]?.id ?? null);
    }
  }, [activePanelTabId, panelTabs]);

  const activatePanelTab = (id: string) => {
    setActivePanelTabId(id);
    setPanelMinimized(false);
  };

  const openTab = (tab: PanelTab) => {
    setPanelTabs(current => {
      if (!current.some(item => item.id === tab.id)) return [...current, tab];
      return tab.type === "logs"
        ? current.map(item => item.id === tab.id ? { ...item, logSource: tab.logSource } : item)
        : current;
    });
    activatePanelTab(tab.id);
  };

  const closePanelTab = (id: string) => setPanelTabs(current => current.filter(tab => tab.id !== id));
  const closeAllTabs = () => {
    setPanelTabs([]);
    setActivePanelTabId(null);
  };
  return {
    panelTabs, activePanelTabId, panelHeightRatio, setPanelHeightRatio, panelMinimized, setPanelMinimized,
    openTab, activatePanelTab, closePanelTab, closeAllTabs,
  };
}
