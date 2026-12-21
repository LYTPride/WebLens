import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  createAdminScopeGroup,
  createAdminUser,
  deleteAdminScopeGroup,
  deleteAdminUser,
  fetchAdminAuditLogs,
  fetchAdminScopeGroups,
  fetchAdminUserGrants,
  fetchAdminUsers,
  resetAdminUserPassword,
  saveAdminScopeGroupScopes,
  saveAdminUserGrants,
  setAdminUserEnabled,
  updateAdminScopeGroup,
  type AccessRole,
  type AdminUserRow,
  type AuditEntry,
  type ClusterCombo,
  type ClusterSummary,
  type ScopeGroup,
  type UserGrants,
} from "../api";
import { AuditLogDialog } from "../components/AuditLogDialog";
import { ClearableSearchInput } from "../components/ClearableSearchInput";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DropdownMenuPortal } from "../components/DropdownMenuPortal";
import { Z_INDEX } from "../constants/zLayers";
import { CopyIcon } from "../components/icons/CopyIcon";
import { kubeconfigDisplayFileName, WL_SEARCHABLE_DROPDOWN_SCROLL_STYLE } from "../components/SearchableDropdownPrimitives";
import { useAuth } from "./AuthContext";

type PublicTab = "users" | "scopes" | "grants" | "groups" | "audit";
type Tab = "users" | "grants" | "groups" | "audit";
type GrantRole = AccessRole | "none";

const thStyle: React.CSSProperties = {
  padding: "8px 10px",
  borderBottom: "1px solid var(--wl-border-table-row)",
  textAlign: "left",
  fontSize: 12,
  color: "var(--wl-text-muted)",
  fontWeight: 700,
  whiteSpace: "nowrap",
};

const tdStyle: React.CSSProperties = {
  padding: "8px 10px",
  borderBottom: "1px solid var(--wl-border-table-row)",
  fontSize: 13,
  color: "var(--wl-text-primary)",
  verticalAlign: "middle",
};

const buttonStyle: React.CSSProperties = {
  padding: "5px 9px",
  borderRadius: 6,
  border: "1px solid var(--wl-border-subtle)",
  background: "var(--wl-bg-elevated)",
  color: "var(--wl-text-primary)",
  cursor: "pointer",
  fontSize: 12,
  whiteSpace: "nowrap",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "7px 9px",
  borderRadius: 6,
  border: "1px solid var(--wl-border-strong)",
  background: "var(--wl-bg-input)",
  color: "var(--wl-text-heading)",
  fontSize: 13,
  outline: "none",
};

const emptyGrants = (): UserGrants => ({ groupGrants: [], scopeGrants: [] });

function normalizeTab(tab: PublicTab): Tab {
  return tab === "scopes" ? "grants" : tab;
}

function roleLabel(role: GrantRole): string {
  if (role === "viewer") return "只读观察者";
  if (role === "operator") return "读写运维";
  return "未授权";
}

function formatTime(ms: number): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleString("zh-CN", { hour12: false });
}

async function copyTextToClipboard(value: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // HTTP deployments and some browser policies reject Clipboard API access.
    }
  }

  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();

  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
    previousFocus?.focus();
  }
}

function AccessSelect<T extends string | number>({ label, value, options, width, disabled, onChange }: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  width: number;
  disabled?: boolean;
  onChange: (next: T) => void;
}) {
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const listId = React.useId();
  const [active, setActive] = useState<number | null>(null);
  const selected = Math.max(0, options.findIndex(([key]) => key === value));
  const open = active !== null && !disabled;
  const close = () => setActive(null);
  const choose = (next: T) => {
    close();
    onChange(next);
    triggerRef.current?.focus();
  };

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, listId, open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        disabled={disabled}
        onClick={() => setActive(open ? null : selected)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActive(active === null ? selected : (active + step + options.length) % options.length);
          } else if (active !== null && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            choose(options[active][0]);
          } else if (event.key === "Tab") close();
        }}
        style={{ ...inputStyle, width, display: "flex", alignItems: "center", justifyContent: "space-between",
          gap: 6, outline: undefined, cursor: disabled ? "not-allowed" : "pointer" }}
      >
        <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{options[selected][1]}</span>
        <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" style={{ flexShrink: 0 }}>
          <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {open && (
        <DropdownMenuPortal triggerRef={triggerRef} align="left" onClose={close}
          surfaceStyle={{ minWidth: width, maxWidth: "90vw", padding: 4, boxSizing: "border-box" }}>
          <div id={listId} role="listbox" aria-label={label} style={WL_SEARCHABLE_DROPDOWN_SCROLL_STYLE}>
            {options.map(([key, text], index) => (
              <div
                key={key}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={key === value}
                className={`wl-searchable-dropdown-row${index === active ? " wl-searchable-dropdown-row--selected" : ""}`}
                onClick={() => choose(key)}
                style={{
                  padding: "7px 9px",
                  fontSize: 13,
                  borderRadius: 4,
                  cursor: "pointer",
                  overflowWrap: "anywhere",
                  fontWeight: key === value ? 700 : 400,
                  color: key === value ? "var(--wl-text-heading)" : undefined,
                }}
              >
                {text}
              </div>
            ))}
          </div>
        </DropdownMenuPortal>
      )}
    </>
  );
}

const roleOptions = [["none", "未授权"], ["viewer", "只读观察者"], ["operator", "读写运维"]] as const;

const Switch: React.FC<{
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}> = ({ checked, disabled, onChange }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={() => !disabled && onChange(!checked)}
    aria-pressed={checked}
    title={checked ? "已启用" : "已禁用"}
    style={{
      width: 42,
      height: 22,
      padding: 2,
      borderRadius: 999,
      border: `1px solid ${checked ? "var(--wl-pill-success-border)" : "var(--wl-border-strong)"}`,
      background: checked ? "var(--wl-pill-success-bg)" : "var(--wl-bg-input)",
      cursor: disabled ? "not-allowed" : "pointer",
      opacity: disabled ? 0.55 : 1,
      display: "inline-flex",
      justifyContent: checked ? "flex-end" : "flex-start",
      alignItems: "center",
    }}
  >
    <span
      style={{
        width: 16,
        height: 16,
        borderRadius: "50%",
        background: checked ? "var(--wl-pill-success-text)" : "var(--wl-text-muted)",
      }}
    />
  </button>
);

export const AdminAccessModal: React.FC<{
  open: boolean;
  initialTab: PublicTab;
  onClose: () => void;
  clusterCombos: ClusterCombo[];
  clusters: ClusterSummary[];
}> = ({ open, initialTab, onClose, clusterCombos, clusters }) => {
  const { auth } = useAuth();
  const [tab, setTab] = useState<Tab>(() => normalizeTab(initialTab));
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [groups, setGroups] = useState<ScopeGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageIsError, setMessageIsError] = useState(false);

  const [newUsername, setNewUsername] = useState("");
  const [newUserRole, setNewUserRole] = useState<"admin" | "user">("user");
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [userManagementSearch, setUserManagementSearch] = useState("");
  const [grantUserSearch, setGrantUserSearch] = useState("");

  const [grants, setGrants] = useState<UserGrants>(emptyGrants);
  const [initialGrants, setInitialGrants] = useState<UserGrants>(emptyGrants);
  const [groupGrantSearch, setGroupGrantSearch] = useState("");
  const [directScopeSearch, setDirectScopeSearch] = useState("");
  const [grantsLoading, setGrantsLoading] = useState(false);

  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [groupName, setGroupName] = useState("");
  const [groupDescription, setGroupDescription] = useState("");
  const [groupScopeIDs, setGroupScopeIDs] = useState<Set<string>>(() => new Set());
  const [groupScopeSearch, setGroupScopeSearch] = useState("");
  const [groupListSearch, setGroupListSearch] = useState("");
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupDescription, setNewGroupDescription] = useState("");

  const [auditItems, setAuditItems] = useState<AuditEntry[]>([]);
  const [selectedAuditLog, setSelectedAuditLog] = useState<string | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditUserId, setAuditUserId] = useState<number | "">("");
  const [auditAction, setAuditAction] = useState("");
  const [auditResult, setAuditResult] = useState<AuditEntry["result"] | "">("");

  const [confirm, setConfirm] = useState<{
    title: string;
    description?: string;
    items: string[];
    variant: "danger" | "primary";
    onConfirm: () => Promise<void>;
  } | null>(null);

  const clusterById = useMemo(() => new Map(clusters.map((item) => [item.id, item])), [clusters]);
  const normalUsers = useMemo(() => users.filter((item) => item.role === "user"), [users]);
  const selectedUser = useMemo(
    () => normalUsers.find((item) => item.id === selectedUserId) ?? null,
    [normalUsers, selectedUserId],
  );
  const selectedGroup = useMemo(
    () => groups.find((item) => item.id === selectedGroupId) ?? null,
    [groups, selectedGroupId],
  );

  const comboLabel = useCallback(
    (combo: ClusterCombo) => {
      const cluster = clusterById.get(combo.clusterId);
      const fileName = cluster ? kubeconfigDisplayFileName(cluster.filePath) : combo.clusterId;
      const clusterName = cluster?.name ?? combo.clusterId;
      const base = `${fileName} · ${clusterName} · ${combo.namespace}`;
      return combo.alias ? `${combo.alias}（${base}）` : base;
    },
    [clusterById],
  );

  const showMessage = useCallback((text: string, isError = false) => {
    setMessage(text);
    setMessageIsError(isError);
  }, []);

  const switchTab = (nextTab: Tab) => {
    if (nextTab === tab) return;
    setTab(nextTab);
    setMessage(null);
    setTemporaryPassword(null);
  };

  const reloadUsers = useCallback(async () => {
    const items = await fetchAdminUsers();
    setUsers(items);
    setSelectedUserId((current) => {
      if (current && items.some((item) => item.id === current && item.role === "user")) return current;
      return items.find((item) => item.role === "user")?.id ?? null;
    });
  }, []);

  const reloadGroups = useCallback(async () => {
    const items = await fetchAdminScopeGroups();
    setGroups(items);
    setSelectedGroupId((current) => {
      if (current && items.some((item) => item.id === current)) return current;
      return items[0]?.id ?? null;
    });
  }, []);

  const reloadBaseData = useCallback(async () => {
    setLoading(true);
    setMessage(null);
    try {
      await Promise.all([reloadUsers(), reloadGroups()]);
    } catch (error: any) {
      showMessage(error?.response?.data?.error ?? error?.message ?? "加载权限配置失败", true);
    } finally {
      setLoading(false);
    }
  }, [reloadGroups, reloadUsers, showMessage]);

  useEffect(() => {
    if (!open) return;
    setTab(normalizeTab(initialTab));
    setSelectedAuditLog(null);
    setTemporaryPassword(null);
    setUserManagementSearch("");
    setGrantUserSearch("");
    setGroupGrantSearch("");
    setDirectScopeSearch("");
    setGroupListSearch("");
    setCreatingGroup(false);
    setGroupScopeSearch("");
    void reloadBaseData();
  }, [initialTab, open, reloadBaseData]);

  useEffect(() => {
    if (!selectedGroup) {
      setGroupName("");
      setGroupDescription("");
      setGroupScopeIDs(new Set());
      return;
    }
    setGroupName(selectedGroup.name);
    setGroupDescription(selectedGroup.description);
    setGroupScopeIDs(new Set(selectedGroup.scopeIds));
  }, [selectedGroup]);

  const loadUserGrants = useCallback(async () => {
    if (!selectedUserId) {
      setGrants(emptyGrants());
      setInitialGrants(emptyGrants());
      return;
    }
    setGrantsLoading(true);
    try {
      const next = await fetchAdminUserGrants(selectedUserId);
      setGrants(next);
      setInitialGrants(next);
    } catch (error: any) {
      showMessage(error?.response?.data?.error ?? error?.message ?? "加载授权失败", true);
    } finally {
      setGrantsLoading(false);
    }
  }, [selectedUserId, showMessage]);

  useEffect(() => {
    if (!open || tab !== "grants") return;
    void loadUserGrants();
  }, [loadUserGrants, open, tab]);

  const loadAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      const items = await fetchAdminAuditLogs({
        userId: auditUserId || undefined,
        action: auditAction || undefined,
        result: auditResult,
        limit: 200,
      });
      setAuditItems(items);
    } catch (error: any) {
      showMessage(error?.response?.data?.error ?? error?.message ?? "加载审计记录失败", true);
    } finally {
      setAuditLoading(false);
    }
  }, [auditAction, auditResult, auditUserId, showMessage]);

  useEffect(() => {
    if (!open || tab !== "audit") return;
    void loadAudit();
  }, [loadAudit, open, tab]);

  const groupRole = useCallback(
    (groupId: number): GrantRole => grants.groupGrants.find((item) => item.groupId === groupId)?.role ?? "none",
    [grants.groupGrants],
  );
  const scopeRole = useCallback(
    (scopeId: string): GrantRole => grants.scopeGrants.find((item) => item.scopeId === scopeId)?.role ?? "none",
    [grants.scopeGrants],
  );

  const setGroupRole = (groupId: number, role: GrantRole) => {
    setGrants((current) => ({
      ...current,
      groupGrants:
        role === "none"
          ? current.groupGrants.filter((item) => item.groupId !== groupId)
          : [...current.groupGrants.filter((item) => item.groupId !== groupId), { groupId, role }],
    }));
  };

  const setScopeRole = (scopeId: string, role: GrantRole) => {
    setGrants((current) => ({
      ...current,
      scopeGrants:
        role === "none"
          ? current.scopeGrants.filter((item) => item.scopeId !== scopeId)
          : [...current.scopeGrants.filter((item) => item.scopeId !== scopeId), { scopeId, role }],
    }));
  };

  const grantDiffItems = useMemo(() => {
    const items: string[] = [];
    const initialGroupRoles = new Map(initialGrants.groupGrants.map((item) => [item.groupId, item.role]));
    const nextGroupRoles = new Map(grants.groupGrants.map((item) => [item.groupId, item.role]));
    for (const group of groups) {
      const before = initialGroupRoles.get(group.id) ?? "none";
      const after = nextGroupRoles.get(group.id) ?? "none";
      if (before !== after) items.push(`${group.name}：${roleLabel(before)} → ${roleLabel(after)}`);
    }
    const initialScopeRoles = new Map(initialGrants.scopeGrants.map((item) => [item.scopeId, item.role]));
    const nextScopeRoles = new Map(grants.scopeGrants.map((item) => [item.scopeId, item.role]));
    for (const combo of clusterCombos) {
      const before = initialScopeRoles.get(combo.id) ?? "none";
      const after = nextScopeRoles.get(combo.id) ?? "none";
      if (before !== after) items.push(`${combo.alias || combo.namespace}：${roleLabel(before)} → ${roleLabel(after)}`);
    }
    return items;
  }, [clusterCombos, grants, groups, initialGrants]);

  const filteredAllUsers = useMemo(() => {
    const term = userManagementSearch.trim().toLowerCase();
    if (!term) return users;
    return users.filter((item) => item.username.toLowerCase().includes(term));
  }, [userManagementSearch, users]);

  const filteredUsers = useMemo(() => {
    const term = grantUserSearch.trim().toLowerCase();
    if (!term) return normalUsers;
    return normalUsers.filter((item) => item.username.toLowerCase().includes(term));
  }, [grantUserSearch, normalUsers]);

  const filteredGroups = useMemo(() => {
    const term = groupListSearch.trim().toLowerCase();
    if (!term) return groups;
    return groups.filter((group) =>
      [group.name, group.description].some((text) => text.toLowerCase().includes(term)),
    );
  }, [groupListSearch, groups]);

  const filteredGrantGroups = useMemo(() => {
    const term = groupGrantSearch.trim().toLowerCase();
    if (!term) return groups;
    return groups.filter((group) =>
      [group.name, group.description].some((text) => text.toLowerCase().includes(term)),
    );
  }, [groupGrantSearch, groups]);

  const filteredCombos = useMemo(() => {
    const term = directScopeSearch.trim().toLowerCase();
    if (!term) return clusterCombos;
    return clusterCombos.filter((combo) =>
      [combo.alias ?? "", combo.clusterId, combo.namespace, comboLabel(combo)]
        .some((text) => text.toLowerCase().includes(term)),
    );
  }, [clusterCombos, comboLabel, directScopeSearch]);

  const groupByScopeID = useMemo(() => {
    const map = new Map<string, ScopeGroup>();
    for (const group of groups) {
      for (const scopeID of group.scopeIds) map.set(scopeID, group);
    }
    return map;
  }, [groups]);

  const groupScopeCandidates = useMemo(() => {
    const term = groupScopeSearch.trim().toLowerCase();
    return clusterCombos.filter((combo) => {
      const owner = groupByScopeID.get(combo.id);
      if (owner && owner.id !== selectedGroupId) return false;
      if (!term) return true;
      return [combo.alias ?? "", combo.clusterId, combo.namespace, comboLabel(combo)]
        .some((text) => text.toLowerCase().includes(term));
    });
  }, [clusterCombos, comboLabel, groupByScopeID, groupScopeSearch, selectedGroupId]);

  const performCreateUser = async (rethrow = false) => {
    const username = newUsername.trim();
    if (!username) return;
    setBusy(true);
                                        setTemporaryPassword(null);
    try {
      const result = await createAdminUser(username, newUserRole);
      setNewUsername("");
      setTemporaryPassword(result.temporaryPassword);
      showMessage(`用户 ${result.user.username} 已创建，请安全交付一次性临时密码；首次登录必须修改。`);
      await reloadUsers();
    } catch (error: any) {
      showMessage(error?.response?.data?.error ?? error?.message ?? "创建用户失败", true);
      if (rethrow) throw error;
    } finally {
      setBusy(false);
    }
  };

  const createUser = () => {
    const username = newUsername.trim();
    if (!username) return;
    if (newUserRole === "admin") {
      setConfirm({
        title: `创建平台管理员 ${username}？`,
        description: "平台管理员可管理用户、平台配置和审计，并可在全部已添加作用域执行读写运维操作。",
        items: [username, "平台身份：平台管理员"],
        variant: "primary",
        onConfirm: () => performCreateUser(true),
      });
      return;
    }
    void performCreateUser();
  };

  const saveGrants = async () => {
    if (!selectedUserId || !selectedUser) return;
    if (grantDiffItems.length === 0) {
      showMessage("授权没有变化");
      return;
    }
    setConfirm({
      title: `确认修改 ${selectedUser.username} 的授权？`,
      description: "组授权与单独作用域授权会立即影响后续请求；同一作用域取较高角色。",
      items: grantDiffItems,
      variant: "primary",
      onConfirm: async () => {
        setBusy(true);
        try {
          await saveAdminUserGrants(selectedUserId, grants);
          setInitialGrants(grants);
          await reloadUsers();
          showMessage("授权已保存");
        } catch (error: any) {
          showMessage(error?.response?.data?.error ?? error?.message ?? "保存授权失败", true);
          throw error;
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const saveGroup = async () => {
    if (!selectedGroup) return;
    setBusy(true);
    try {
      await updateAdminScopeGroup(selectedGroup.id, {
        name: groupName,
        description: groupDescription,
        sortOrder: selectedGroup.sortOrder,
      });
      await saveAdminScopeGroupScopes(selectedGroup.id, Array.from(groupScopeIDs));
      await reloadGroups();
      showMessage("作用域分组已保存");
    } catch (error: any) {
      showMessage(error?.response?.data?.error ?? error?.message ?? "保存分组失败", true);
    } finally {
      setBusy(false);
    }
  };

  const createGroup = async () => {
    if (!newGroupName.trim()) return;
    setBusy(true);
    try {
      const item = await createAdminScopeGroup(newGroupName, newGroupDescription);
      setNewGroupName("");
      setNewGroupDescription("");
      await reloadGroups();
      setSelectedGroupId(item.id);
      showMessage("作用域分组已创建");
      setCreatingGroup(false);
    } catch (error: any) {
      showMessage(error?.response?.data?.error ?? error?.message ?? "创建分组失败", true);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  const tabItems: Array<{ id: Tab; label: string }> = [
    { id: "users", label: "用户管理" },
    { id: "grants", label: "角色授权" },
    { id: "groups", label: "作用域分组" },
    { id: "audit", label: "审计记录" },
  ];

  return (
    <>
      <div
        role="presentation"
        style={{
          position: "fixed",
          inset: 0,
          zIndex: Z_INDEX.dropdownBackdrop - 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "var(--wl-overlay-scrim)",
        }}
        onClick={() => {
          if (!busy) onClose();
        }}
      >
        <div
          role="dialog"
          aria-modal
          aria-labelledby="wl-access-title"
          style={{
            width: "min(1120px, 96vw)",
            height: "min(760px, 92vh)",
            display: "flex",
            flexDirection: "column",
            padding: 20,
            borderRadius: 8,
            border: "1px solid var(--wl-border-sidebar)",
            backgroundColor: "var(--wl-bg-elevated)",
            boxShadow: "var(--wl-shadow-modal)",
            boxSizing: "border-box",
          }}
          onClick={(event) => event.stopPropagation()}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
            <div>
              <h3 id="wl-access-title" style={{ margin: 0, color: "var(--wl-text-heading)", fontSize: 16 }}>
                权限配置
              </h3>
              <div style={{ marginTop: 3, color: "var(--wl-text-muted)", fontSize: 12 }}>
                平台身份与作用域角色分离；最终权限同时受 Kubernetes RBAC 限制。
              </div>
            </div>
            <button type="button" onClick={onClose} disabled={busy} style={{ ...buttonStyle, marginLeft: "auto" }}>
              关闭
            </button>
          </div>

          <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
            {tabItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                style={{
                  ...buttonStyle,
                  background: tab === item.id ? "var(--wl-bg-control)" : "var(--wl-bg-elevated)",
                  color: tab === item.id ? "var(--wl-text-heading)" : "var(--wl-text-secondary)",
                  fontWeight: tab === item.id ? 700 : 500,
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          {message && (
            <div
              style={{
                marginBottom: 12,
                padding: "8px 10px",
                borderRadius: 6,
                background: messageIsError ? "var(--wl-event-warning-bg)" : "var(--wl-pill-info-bg)",
                border: `1px solid ${messageIsError ? "var(--wl-event-warning-border)" : "var(--wl-pill-info-border)"}`,
                color: messageIsError ? "var(--wl-event-warning-title)" : "var(--wl-pill-info-text)",
                fontSize: 12,
                display: "flex",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <span>{message}</span>
              {temporaryPassword && (
                <code
                  style={{
                    padding: "3px 7px",
                    borderRadius: 4,
                    background: "var(--wl-bg-input)",
                    color: "var(--wl-text-heading)",
                    fontSize: 12,
                  }}
                >
                  {temporaryPassword}
                </code>
              )}
              {temporaryPassword && (
                <button
                  type="button"
                  onClick={async () => {
                    const copied = await copyTextToClipboard(temporaryPassword);
                    showMessage(copied ? "临时密码已复制" : "复制临时密码失败", !copied);
                  }}
                  style={{ ...buttonStyle, display: "inline-flex", alignItems: "center", gap: 4 }}
                >
                  <CopyIcon size={14} />
                  复制临时密码
                </button>
              )}
            </div>
          )}

          <div style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
            {loading ? (
              <div style={{ color: "var(--wl-text-muted)", fontSize: 13 }}>加载权限配置中…</div>
            ) : tab === "users" ? (
              <div style={{ height: "100%", display: "flex", flexDirection: "column", minHeight: 0 }}>
                <div style={{ display: "flex", gap: 8, marginBottom: 12, alignItems: "center" }}>
                  <input
                    value={newUsername}
                    onChange={(event) => setNewUsername(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") createUser();
                    }}
                    placeholder="用户名"
                    style={{ ...inputStyle, width: 210 }}
                  />
                  <AccessSelect<"admin" | "user">
                    label="平台身份"
                    width={140}
                    value={newUserRole}
                    onChange={setNewUserRole}
                    disabled={busy}
                    options={[["user", "普通用户"], ["admin", "平台管理员"]]}
                  />
                  <button type="button" disabled={busy || !newUsername.trim()} onClick={createUser} style={buttonStyle}>
                    创建用户
                  </button>
                  <span style={{ color: "var(--wl-text-muted)", fontSize: 12, alignSelf: "center" }}>
                    自动生成一次性临时密码，首次登录强制修改
                  </span>
                  <ClearableSearchInput
                    value={userManagementSearch}
                    onChange={setUserManagementSearch}
                    placeholder="搜索用户名"
                    style={{ width: 260, marginLeft: "auto" }}
                    inputStyle={inputStyle}
                  />
                </div>
                <div style={{ overflow: "auto", border: "1px solid var(--wl-border-sidebar)", borderRadius: 8 }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
                    <thead style={{ background: "var(--wl-bg-table)" }}>
                      <tr>
                        <th style={thStyle}>用户名</th>
                        <th style={thStyle}>平台身份</th>
                        <th style={thStyle}>状态</th>
                        <th style={thStyle}>有效作用域</th>
                        <th style={thStyle}>操作</th>
                      </tr>
                    </thead>
                    <tbody className="wl-table-body">
                      {filteredAllUsers.map((user) => (
                        <tr key={user.id} className="wl-table-row">
                          <td style={tdStyle}>{user.username}</td>
                          <td style={tdStyle}>{user.isRoot ? "根管理员" : user.role === "admin" ? "平台管理员" : "普通用户"}</td>
                          <td style={tdStyle}>
                            <Switch
                              checked={!user.disabled}
                              disabled={user.isRoot || user.id === auth?.user.id || busy}
                              onChange={async (enabled) => {
                                setBusy(true);
                                try {
                                  await setAdminUserEnabled(user.id, enabled);
                                  await reloadUsers();
                                  showMessage(enabled ? "用户已启用" : "用户已禁用");
                                } catch (error: any) {
                                  showMessage(error?.response?.data?.error ?? error?.message ?? "更新用户状态失败", true);
                                } finally {
                                  setBusy(false);
                                }
                              }}
                            />
                          </td>
                          <td style={tdStyle}>{user.role === "admin" ? (user.isRoot ? "全部（root）" : "全部已添加") : user.scopeCount}</td>
                          <td style={tdStyle}>
                            {!user.isRoot && user.id !== auth?.user.id ? (
                              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                {user.role === "user" && (
                                  <button
                                    type="button"
                                    style={buttonStyle}
                                    onClick={() => {
                                      setSelectedUserId(user.id);
                                      switchTab("grants");
                                    }}
                                  >
                                    配置角色
                                  </button>
                                )}
                                <button
                                  type="button"
                                  style={buttonStyle}
                                  onClick={() =>
                                    setConfirm({
                                      title: `重置 ${user.username} 的密码？`,
                                      description: "现有会话将失效，下次登录必须修改临时密码。",
                                      items: [user.username],
                                      variant: "primary",
                                      onConfirm: async () => {
                                        setTemporaryPassword(null);
                                        const result = await resetAdminUserPassword(user.id);
                                        setTemporaryPassword(result.temporaryPassword);
                                        showMessage("密码已重置");
                                      },
                                    })
                                  }
                                >
                                  重置密码
                                </button>
                                <button
                                  type="button"
                                  disabled={!user.disabled}
                                  style={{ ...buttonStyle, color: "var(--wl-pill-danger-text)" }}
                                  title={user.disabled ? "删除用户" : "请先禁用用户"}
                                  onClick={() =>
                                    setConfirm({
                                      title: `删除用户 ${user.username}？`,
                                      description: "用户、会话和授权将被删除，操作不可恢复。",
                                      items: [user.username],
                                      variant: "danger",
                                      onConfirm: async () => {
                                        await deleteAdminUser(user.id);
                                        await reloadUsers();
                                        showMessage("用户已删除");
                                      },
                                    })
                                  }
                                >
                                  删除
                                </button>
                              </div>
                            ) : (
                              <span style={{ color: "var(--wl-text-muted)", fontSize: 12 }}>
                                {user.isRoot ? "root 账号受保护，仅支持本人修改密码或本机恢复" : "当前账号请通过个人设置修改密码"}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                      {filteredAllUsers.length === 0 && (
                        <tr>
                          <td colSpan={5} style={{ ...tdStyle, padding: 14, color: "var(--wl-text-muted)" }}>没有匹配的用户</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : tab === "grants" ? (
              <div style={{ display: "grid", gridTemplateColumns: "230px minmax(0, 1fr)", gap: 12, height: "100%", minHeight: 0 }}>
                <div style={{ border: "1px solid var(--wl-border-sidebar)", borderRadius: 8, overflow: "hidden", display: "flex", flexDirection: "column" }}>
                  <div style={{ padding: 10, borderBottom: "1px solid var(--wl-border-table-row)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                      <strong style={{ color: "var(--wl-text-heading)", fontSize: 13 }}>授权用户</strong>
                      <span style={{ marginLeft: "auto", color: "var(--wl-text-muted)", fontSize: 11 }}>{filteredUsers.length} / {normalUsers.length}</span>
                    </div>
                    <ClearableSearchInput value={grantUserSearch} onChange={setGrantUserSearch} placeholder="按用户名搜索" style={{ width: "100%" }} inputStyle={inputStyle} />
                  </div>
                  <div style={{ overflow: "auto" }}>
                    {filteredUsers.map((user) => (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() => setSelectedUserId(user.id)}
                        style={{
                          width: "100%",
                          padding: "9px 10px",
                          border: "none",
                          borderBottom: "1px solid var(--wl-border-table-row)",
                          background: selectedUserId === user.id ? "var(--wl-bg-control)" : "transparent",
                          color: "var(--wl-text-primary)",
                          textAlign: "left",
                          cursor: "pointer",
                        }}
                      >
                        <div style={{ fontSize: 13, fontWeight: 700 }}>{user.username}</div>
                        <div style={{ marginTop: 2, fontSize: 11, color: "var(--wl-text-muted)" }}>
                          {user.disabled ? "已禁用" : `有效作用域 ${user.scopeCount} 个`}
                        </div>
                      </button>
                    ))}
                    {filteredUsers.length === 0 && (
                      <div style={{ padding: 12, color: "var(--wl-text-muted)", fontSize: 12 }}>没有匹配的用户</div>
                    )}
                  </div>
                </div>

                <div style={{ border: "1px solid var(--wl-border-sidebar)", borderRadius: 8, overflow: "hidden", display: "flex", flexDirection: "column", minWidth: 0 }}>
                  {!selectedUser ? (
                    <div style={{ padding: 14, color: "var(--wl-text-muted)", fontSize: 13 }}>请选择普通用户</div>
                  ) : (
                    <>
                      <div style={{ padding: 12, borderBottom: "1px solid var(--wl-border-table-row)", flexShrink: 0 }}>
                        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                          <div>
                            <div style={{ color: "var(--wl-text-heading)", fontSize: 14, fontWeight: 700 }}>{selectedUser.username}</div>
                            <div style={{ color: "var(--wl-text-muted)", fontSize: 12 }}>
                              同一作用域同时存在组授权和直授时，读写高于只读。
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busy || grantsLoading || grantDiffItems.length === 0}
                            onClick={() => void saveGrants()}
                            style={{ ...buttonStyle, marginLeft: "auto" }}
                          >
                            保存授权{grantDiffItems.length > 0 ? `（${grantDiffItems.length}）` : ""}
                          </button>
                        </div>
                        <div style={{ display: "flex", gap: 8, marginTop: 9, fontSize: 11 }}>
                          <span style={{ padding: "3px 7px", borderRadius: 999, background: "var(--wl-pill-info-bg)", color: "var(--wl-pill-info-text)" }}>
                            只读：查看资源、Logs、只读 YAML
                          </span>
                          <span style={{ padding: "3px 7px", borderRadius: 999, background: "var(--wl-pill-success-bg)", color: "var(--wl-pill-success-text)" }}>
                            读写：编辑、删除、重启、扩缩容、Shell、文件读写
                          </span>
                        </div>
                      </div>
                      <div style={{ flex: 1, minHeight: 0, overflow: "hidden", padding: 12, display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
                        {grantsLoading ? (
                          <div style={{ gridColumn: "1 / -1", color: "var(--wl-text-muted)", fontSize: 13 }}>加载授权中…</div>
                        ) : (
                          <>
                            <section style={{ minWidth: 0, minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column", border: "1px solid var(--wl-border-sidebar)", borderRadius: 8, background: "var(--wl-bg-table)" }}>
                              <div style={{ padding: 10, borderBottom: "1px solid var(--wl-border-table-row)", background: "var(--wl-bg-elevated)" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  <strong style={{ color: "var(--wl-text-heading)", fontSize: 13 }}>作用域组授权</strong>
                                  <span style={{ marginLeft: "auto", color: "var(--wl-text-muted)", fontSize: 11 }}>{filteredGrantGroups.length} / {groups.length}</span>
                                </div>
                                <div style={{ marginTop: 3, color: "var(--wl-text-muted)", fontSize: 11 }}>按分组批量授予，适合团队或环境的常规权限。</div>
                                <ClearableSearchInput value={groupGrantSearch} onChange={setGroupGrantSearch} placeholder="搜索作用域组" style={{ width: "100%", marginTop: 8 }} inputStyle={inputStyle} />
                              </div>
                              <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: 8, display: "grid", alignContent: "start", gap: 6 }}>
                                {filteredGrantGroups.length === 0 ? (
                                  <div style={{ padding: 6, color: "var(--wl-text-muted)", fontSize: 12 }}>暂无匹配的作用域分组</div>
                                ) : filteredGrantGroups.map((group) => (
                                  <div key={group.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 9px", border: "1px solid var(--wl-border-subtle)", borderRadius: 6, background: "var(--wl-bg-elevated)" }}>
                                    <div style={{ minWidth: 0, flex: 1 }}>
                                      <div style={{ color: "var(--wl-text-primary)", fontSize: 13, fontWeight: 700 }}>{group.name}</div>
                                      <div style={{ color: "var(--wl-text-muted)", fontSize: 11 }}>{group.scopeCount} 个作用域 · {group.description || "无说明"}</div>
                                    </div>
                                    <AccessSelect<GrantRole> label={`${group.name} 组角色`} width={132} options={roleOptions} value={groupRole(group.id)} disabled={busy} onChange={(role) => setGroupRole(group.id, role)} />
                                  </div>
                                ))}
                              </div>
                            </section>

                            <section style={{ minWidth: 0, minHeight: 0, overflow: "hidden", display: "flex", flexDirection: "column", border: "1px solid var(--wl-border-sidebar)", borderRadius: 8, background: "var(--wl-bg-table)" }}>
                              <div style={{ padding: 10, borderBottom: "1px solid var(--wl-border-table-row)", background: "var(--wl-bg-elevated)" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  <strong style={{ color: "var(--wl-text-heading)", fontSize: 13 }}>单独作用域授权</strong>
                                  <span style={{ marginLeft: "auto", color: "var(--wl-text-muted)", fontSize: 11 }}>{filteredCombos.length} / {clusterCombos.length}</span>
                                </div>
                                <div style={{ marginTop: 3, color: "var(--wl-text-muted)", fontSize: 11 }}>只用于个别例外；与组授权同时存在时取较高角色。</div>
                                <ClearableSearchInput value={directScopeSearch} onChange={setDirectScopeSearch} placeholder="搜索集群、命名空间或别名" style={{ width: "100%", marginTop: 8 }} inputStyle={inputStyle} />
                              </div>
                              <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: 8, display: "grid", alignContent: "start", gap: 6 }}>
                                {filteredCombos.length === 0 ? (
                                  <div style={{ padding: 6, color: "var(--wl-text-muted)", fontSize: 12 }}>暂无匹配的作用域</div>
                                ) : filteredCombos.map((combo) => {
                                  const owner = groupByScopeID.get(combo.id);
                                  return (
                                    <div key={combo.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 9px", border: "1px solid var(--wl-border-subtle)", borderRadius: 6, background: "var(--wl-bg-elevated)" }}>
                                      <div style={{ minWidth: 0, flex: 1 }}>
                                        <div style={{ color: "var(--wl-text-primary)", fontSize: 13 }}>{comboLabel(combo)}</div>
                                        <div style={{ color: "var(--wl-text-muted)", fontSize: 11 }}>{owner ? `所属分组：${owner.name}` : "未分组作用域"}</div>
                                      </div>
                                      <AccessSelect<GrantRole> label={`${comboLabel(combo)} 作用域角色`} width={132} options={roleOptions} value={scopeRole(combo.id)} disabled={busy} onChange={(role) => setScopeRole(combo.id, role)} />
                                    </div>
                                  );
                                })}
                              </div>
                            </section>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : tab === "groups" ? (
              <div style={{ display: "grid", gridTemplateColumns: "250px minmax(0, 1fr)", gap: 12, height: "100%", minHeight: 0 }}>
                <div style={{ border: "1px solid var(--wl-border-sidebar)", borderRadius: 8, overflow: "hidden", display: "flex", flexDirection: "column" }}>
                  <div style={{ padding: 10, borderBottom: "1px solid var(--wl-border-table-row)", background: "var(--wl-bg-table)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong style={{ color: "var(--wl-text-heading)", fontSize: 13 }}>作用域分组</strong>
                      <span style={{ color: "var(--wl-text-muted)", fontSize: 11 }}>{filteredGroups.length} / {groups.length}</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setCreatingGroup(true);
                          setNewGroupName("");
                          setNewGroupDescription("");
                          setGroupScopeSearch("");
                        }}
                        style={{ ...buttonStyle, marginLeft: "auto" }}
                      >
                        新建
                      </button>
                    </div>
                    <ClearableSearchInput value={groupListSearch} onChange={setGroupListSearch} placeholder="搜索分组名称或说明" style={{ width: "100%", marginTop: 8 }} inputStyle={inputStyle} />
                  </div>
                  <div style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
                    {filteredGroups.map((group) => (
                      <button
                        key={group.id}
                        type="button"
                        onClick={() => {
                          setCreatingGroup(false);
                          setSelectedGroupId(group.id);
                          setGroupScopeSearch("");
                        }}
                        style={{
                          width: "100%",
                          padding: "10px",
                          border: "none",
                          borderBottom: "1px solid var(--wl-border-table-row)",
                          background: !creatingGroup && selectedGroupId === group.id ? "var(--wl-bg-control)" : "transparent",
                          color: "var(--wl-text-primary)",
                          textAlign: "left",
                          cursor: "pointer",
                        }}
                      >
                        <div style={{ fontSize: 13, fontWeight: 700 }}>{group.name}</div>
                        <div style={{ marginTop: 3, fontSize: 11, color: "var(--wl-text-muted)" }}>
                          {group.scopeCount} 个作用域 · {group.grantCount} 名授权用户
                        </div>
                        {group.description && <div style={{ marginTop: 3, fontSize: 11, color: "var(--wl-text-secondary)" }}>{group.description}</div>}
                      </button>
                    ))}
                    {filteredGroups.length === 0 && (
                      <div style={{ padding: 12, color: "var(--wl-text-muted)", fontSize: 12 }}>没有匹配的作用域分组</div>
                    )}
                  </div>
                </div>

                <div style={{ border: "1px solid var(--wl-border-sidebar)", borderRadius: 8, overflow: "hidden", display: "flex", flexDirection: "column", minWidth: 0 }}>
                  {creatingGroup ? (
                    <div style={{ padding: 18, maxWidth: 620 }}>
                      <div style={{ color: "var(--wl-text-heading)", fontSize: 15, fontWeight: 700 }}>新建作用域分组</div>
                      <div style={{ marginTop: 4, color: "var(--wl-text-muted)", fontSize: 12 }}>先创建分组，再从详情页加入集群作用域并配置用户角色。</div>
                      <label style={{ display: "block", marginTop: 18, color: "var(--wl-text-label)", fontSize: 12, fontWeight: 700 }}>
                        分组名称
                        <input value={newGroupName} onChange={(event) => setNewGroupName(event.target.value)} placeholder="例如：生产环境" style={{ ...inputStyle, marginTop: 6 }} autoFocus />
                      </label>
                      <label style={{ display: "block", marginTop: 12, color: "var(--wl-text-label)", fontSize: 12, fontWeight: 700 }}>
                        分组说明
                        <input value={newGroupDescription} onChange={(event) => setNewGroupDescription(event.target.value)} placeholder="描述团队、项目或环境（可选）" style={{ ...inputStyle, marginTop: 6 }} />
                      </label>
                      <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
                        <button type="button" disabled={busy || !newGroupName.trim()} onClick={() => void createGroup()} style={buttonStyle}>创建分组</button>
                        <button type="button" disabled={busy} onClick={() => setCreatingGroup(false)} style={buttonStyle}>取消</button>
                      </div>
                    </div>
                  ) : !selectedGroup ? (
                    <div style={{ padding: 18, color: "var(--wl-text-muted)", fontSize: 13 }}>请选择一个作用域分组，或新建分组。</div>
                  ) : (
                    <>
                      <div style={{ padding: 12, borderBottom: "1px solid var(--wl-border-table-row)", background: "var(--wl-bg-table)" }}>
                        <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                          <div>
                            <div style={{ color: "var(--wl-text-heading)", fontSize: 14, fontWeight: 700 }}>分组详情</div>
                            <div style={{ marginTop: 3, color: "var(--wl-text-muted)", fontSize: 11 }}>管理分组信息和所包含的集群作用域。</div>
                          </div>
                          <div style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
                            <button type="button" disabled={busy || !groupName.trim()} onClick={() => void saveGroup()} style={buttonStyle}>保存变更</button>
                            <button
                              type="button"
                              disabled={busy || selectedGroup.scopeCount > 0}
                              title={selectedGroup.scopeCount > 0 ? "请先移出分组中的全部作用域" : "删除分组"}
                              style={{ ...buttonStyle, color: "var(--wl-pill-danger-text)" }}
                              onClick={() =>
                                setConfirm({
                                  title: `删除分组 ${selectedGroup.name}？`,
                                  description: "该分组的用户组授权会一并删除。",
                                  items: [selectedGroup.name],
                                  variant: "danger",
                                  onConfirm: async () => {
                                    await deleteAdminScopeGroup(selectedGroup.id);
                                    await reloadGroups();
                                    showMessage("作用域分组已删除");
                                  },
                                })
                              }
                            >
                              删除
                            </button>
                          </div>
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "minmax(180px, 1fr) minmax(240px, 2fr)", gap: 10, marginTop: 12 }}>
                          <label style={{ color: "var(--wl-text-label)", fontSize: 11, fontWeight: 700 }}>
                            分组名称
                            <input value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="分组名称" style={{ ...inputStyle, marginTop: 5 }} />
                          </label>
                          <label style={{ color: "var(--wl-text-label)", fontSize: 11, fontWeight: 700 }}>
                            分组说明
                            <input value={groupDescription} onChange={(event) => setGroupDescription(event.target.value)} placeholder="分组说明（可选）" style={{ ...inputStyle, marginTop: 5 }} />
                          </label>
                        </div>
                      </div>
                      <div style={{ padding: "10px 12px", borderBottom: "1px solid var(--wl-border-table-row)" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <strong style={{ color: "var(--wl-text-heading)", fontSize: 13 }}>分组内作用域</strong>
                          <span style={{ color: "var(--wl-text-muted)", fontSize: 11 }}>{groupScopeIDs.size} 个已选</span>
                          <span style={{ marginLeft: "auto", color: "var(--wl-text-muted)", fontSize: 11 }}>{selectedGroup.grantCount} 名用户通过该组获得授权</span>
                        </div>
                        <ClearableSearchInput value={groupScopeSearch} onChange={setGroupScopeSearch} placeholder="搜索未分组或当前分组作用域" style={{ width: "100%", marginTop: 8 }} inputStyle={inputStyle} />
                      </div>
                      <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: 10, display: "grid", alignContent: "start", gap: 6 }}>
                        {groupScopeCandidates.length === 0 ? (
                          <div style={{ padding: 4, color: "var(--wl-text-muted)", fontSize: 12 }}>没有匹配的可用作用域</div>
                        ) : groupScopeCandidates.map((combo) => (
                          <label key={combo.id} style={{ display: "flex", alignItems: "flex-start", gap: 9, padding: "9px 10px", borderRadius: 6, border: "1px solid var(--wl-border-subtle)", background: groupScopeIDs.has(combo.id) ? "var(--wl-bg-control)" : "var(--wl-bg-table)", color: "var(--wl-text-primary)", fontSize: 13 }}>
                            <input
                              type="checkbox"
                              checked={groupScopeIDs.has(combo.id)}
                              onChange={(event) => {
                                setGroupScopeIDs((current) => {
                                  const next = new Set(current);
                                  if (event.target.checked) next.add(combo.id);
                                  else next.delete(combo.id);
                                  return next;
                                });
                              }}
                            />
                            <span style={{ minWidth: 0 }}>
                              <span style={{ display: "block" }}>{comboLabel(combo)}</span>
                              <span style={{ display: "block", marginTop: 2, color: "var(--wl-text-muted)", fontSize: 11 }}>{groupScopeIDs.has(combo.id) ? "当前分组" : "未分组"}</span>
                            </span>
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div style={{ height: "100%", display: "flex", flexDirection: "column", minHeight: 0 }}>
                <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                  <AccessSelect<typeof auditUserId>
                    label="审计用户"
                    width={180}
                    value={auditUserId}
                    onChange={setAuditUserId}
                    options={[
                      ["", "全部用户"],
                      ...users.map((user) => [user.id, user.username] as const),
                    ]}
                  />
                  <AccessSelect<typeof auditAction>
                    label="审计操作"
                    width={180}
                    value={auditAction}
                    onChange={setAuditAction}
                    options={[
                      ["", "全部操作"],
                      ["access.manage", "权限管理"],
                      ["account.password.change", "本人修改密码"],
                      ["root.password.recovery", "root 本机恢复"],
                      ["scope.config", "作用域配置"],
                      ["platform.config", "平台配置"],
                      ["resource.write", "资源写入"],
                      ["resource.delete", "资源删除"],
                      ["resource.restart", "资源重启"],
                      ["resource.scale", "资源扩缩容"],
                      ["pod.exec", "Shell"],
                      ["file.write", "文件写入"],
                      ["access.denied", "权限拒绝"],
                    ]}
                  />
                  <AccessSelect<typeof auditResult>
                    label="审计结果"
                    width={150}
                    value={auditResult}
                    onChange={setAuditResult}
                    options={[
                      ["", "全部结果"],
                      ["success", "成功"],
                      ["failure", "失败"],
                      ["denied", "拒绝"],
                    ]}
                  />
                  <button type="button" disabled={auditLoading} onClick={() => void loadAudit()} style={buttonStyle}>
                    {auditLoading ? "刷新中…" : "刷新"}
                  </button>
                </div>
                <div style={{ flex: 1, minHeight: 0, overflow: "auto", border: "1px solid var(--wl-border-sidebar)", borderRadius: 8 }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 980 }}>
                    <thead style={{ background: "var(--wl-bg-table)", position: "sticky", top: 0 }}>
                      <tr>
                        <th style={thStyle}>时间</th>
                        <th style={thStyle}>用户</th>
                        <th style={thStyle}>操作</th>
                        <th style={thStyle}>作用域 / 资源</th>
                        <th style={{ ...thStyle, width: 92 }}>结果</th>
                        <th style={{ ...thStyle, width: 72 }}>日志</th>
                      </tr>
                    </thead>
                    <tbody className="wl-table-body">
                      {auditItems.map((item) => (
                        <tr key={item.id} className="wl-table-row">
                          <td style={tdStyle}>{formatTime(item.createdAt)}</td>
                          <td style={tdStyle}>{item.username}</td>
                          <td style={tdStyle}>
                            <div>{item.action}</div>
                            <div style={{ color: "var(--wl-text-muted)", fontSize: 11 }}>{item.method} {item.path}</div>
                            {item.detail ? <div style={{ color: "var(--wl-text-muted)", fontSize: 11, overflowWrap: "anywhere" }}>{item.detail}</div> : null}
                          </td>
                          <td style={tdStyle}>
                            {[item.clusterId, item.namespace].filter(Boolean).join(" / ") || "平台"}
                            {item.resourceName ? <div style={{ color: "var(--wl-text-muted)", fontSize: 11 }}>{item.resourceKind}/{item.resourceName}</div> : null}
                          </td>
                          <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                whiteSpace: "nowrap",
                                padding: "2px 6px",
                                borderRadius: 999,
                                background: item.result === "success" ? "var(--wl-pill-success-bg)" : "var(--wl-event-warning-bg)",
                                color: item.result === "success" ? "var(--wl-pill-success-text)" : "var(--wl-event-warning-title)",
                              }}
                            >
                              {item.result === "success" ? "成功" : item.result === "denied" ? "拒绝" : "失败"} · {item.statusCode}
                            </span>
                          </td>
                          <td style={tdStyle}>
                            {item.operationLog ? (
                              <button
                                type="button"
                                onClick={() => setSelectedAuditLog(item.operationLog ?? null)}
                                style={{ ...buttonStyle, color: "var(--wl-pill-info-text)" }}
                              >
                                查看
                              </button>
                            ) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!auditLoading && auditItems.length === 0 && (
                    <div style={{ padding: 14, color: "var(--wl-text-muted)", fontSize: 13 }}>暂无匹配的审计记录</div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        items={confirm?.items ?? []}
        variant={confirm?.variant ?? "danger"}
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          if (!confirm) return;
          await confirm.onConfirm();
          setConfirm(null);
        }}
      />
      <AuditLogDialog
        open={selectedAuditLog !== null}
        content={selectedAuditLog ?? ""}
        onClose={() => setSelectedAuditLog(null)}
      />
    </>
  );
};
