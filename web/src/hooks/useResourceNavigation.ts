import { useRef, useState } from "react";
import type { ResourceKind } from "../api";
import type { EventSortRow } from "../utils/resourceListSort";
import type { WorkloadFilter, ResourceTarget } from "../utils/resourceNavigation";
import type { IngressPodFilter } from "../utils/ingressTroubleshoot";
import { V1_HIDDEN_VIEWS } from "../utils/v1HiddenViews";

export function useResourceNavigation(setError: (value: string | null) => void) {
  const [currentView, setCurrentView] = useState<ResourceKind>("events");
  const [podFilter, setPodFilter] = useState<IngressPodFilter | WorkloadFilter | null>(null);
  const [nameFilter, setNameFilter] = useState("");
  const [expandedIngressKeys, setExpandedIngressKeys] = useState<Set<string>>(() => new Set());
  const [expandedStatefulSetKeys, setExpandedStatefulSetKeys] = useState<Set<string>>(() => new Set());
  const [expandedServiceKeys, setExpandedServiceKeys] = useState<Set<string>>(() => new Set());
  const [serviceMenuOpenKey, setServiceMenuOpenKey] = useState<string | null>(null);
  const [ingressMenuOpenKey, setIngressMenuOpenKey] = useState<string | null>(null);
  /** Describe 右侧弹层：Pod 或 Deployment */
  const [describeTarget, setDescribeTarget] = useState<
    | {
        kind: "pod" | "deployment" | "statefulset" | "ingress" | "service" | "pvc" | "configmap" | "secret" | "node";
        clusterId: string;
        namespace: string;
        name: string;
        uid?: string;
      }
    | { kind: "event"; clusterId: string; row: EventSortRow }
    | null
  >(null);
  const [exactTarget, setExactTarget] = useState<ResourceTarget | null>(null);
  const listPane = useRef<HTMLDivElement>(null);
  const restoreScroll = useRef<[number, number] | null>(null);
  const [trail, setTrail] = useState<Array<{
    view: ResourceKind;
    search: string;
    target: ResourceTarget | null;
    selector: IngressPodFilter | WorkloadFilter | null;
    drawer: typeof describeTarget;
    scroll: [number, number];
    restoreSort?: () => void;
    expanded?: Set<string>;
  }>>([]);
  function changeView(restoreSort: (() => void) | undefined, view: ResourceKind, target: ResourceTarget | null, selector: IngressPodFilter | WorkloadFilter | null = null) {
    if (V1_HIDDEN_VIEWS.has(view)) return;
    if (target || selector) {
      setTrail([...trail.slice(-11), {
        view: currentView, search: nameFilter, drawer: describeTarget,
        target: exactTarget, selector: podFilter,
        scroll: [listPane.current?.scrollLeft ?? 0, listPane.current?.scrollTop ?? 0],
        restoreSort,
        expanded: currentView === "ingresses" ? expandedIngressKeys : currentView === "services"
          ? expandedServiceKeys : currentView === "statefulsets" ? expandedStatefulSetKeys : undefined,
      }]);
    } else setTrail([]);
    setError(null);
    setServiceMenuOpenKey(null);
    setIngressMenuOpenKey(null);
    setDescribeTarget(null);
    setNameFilter("");
    setExactTarget(target);
    setPodFilter(selector);
    setCurrentView(view);
    restoreScroll.current = [0, 0];
  }

  function returnTo(index: number) {
    const entry = trail[index];
    setError(null);
    setTrail(trail.slice(0, index));
    setCurrentView(entry.view);
    setNameFilter(entry.search);
    setExactTarget(entry.target);
    setPodFilter(entry.selector);
    setDescribeTarget(entry.drawer);
    entry.restoreSort?.();
    if (entry.expanded) {
      if (entry.view === "ingresses") setExpandedIngressKeys(entry.expanded);
      if (entry.view === "services") setExpandedServiceKeys(entry.expanded);
      if (entry.view === "statefulsets") setExpandedStatefulSetKeys(entry.expanded);
    }
    restoreScroll.current = entry.scroll;
  }


  return {
    currentView, setCurrentView, podFilter, setPodFilter, nameFilter, setNameFilter,
    expandedIngressKeys, setExpandedIngressKeys, expandedServiceKeys, setExpandedServiceKeys,
    expandedStatefulSetKeys, setExpandedStatefulSetKeys, ingressMenuOpenKey, setIngressMenuOpenKey,
    serviceMenuOpenKey, setServiceMenuOpenKey, describeTarget, setDescribeTarget,
    exactTarget, setExactTarget, listPane, restoreScroll, trail, setTrail, changeView, returnTo,
  };
}
