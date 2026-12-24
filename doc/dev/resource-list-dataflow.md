# 资源列表数据流（list + watch + 作用域缓存）

本文面向开发者，说明 WebLens 资源表格背后的数据流约定；**规范正文与接入清单**以仓库内源码为准：

→ [`web/src/resourceList/RESOURCE_LIST_ARCHITECTURE.md`](../../web/src/resourceList/RESOURCE_LIST_ARCHITECTURE.md)

## 一句话模型

```
[HTTP list] → scoped raw state（按 cluster + namespace + 资源类型）
[watch 流] → reducer → 同一 raw state（立即合并，无前端节流阻塞）
raw state → 派生（Status / 健康 / 排序键等）→ 筛选 / 排序 / 多选 → UI
```

## 与用户体验的对应关系

- **切页**（如 Pods ⇄ Deployments）：在已应用同一作用域下优先复用内存列表，避免重复全量 list；各资源类型的 watch 按视图挂载策略保持或并行运行（见 `App.tsx` 中 `needsPodsData` 等注释）。
- **刷新列表**：保留排序和筛选，清空批量勾选，重新请求当前列表快照。Ingress 页还会刷新 Pod 列表和诊断用的 Service 数据。Watch 继续负责后续增量。
- **Pod 健康标签**：列表与 **Pods Watch** 均由后端输出 `PodWithHealth`，避免仅用 apiserver 裸 Pod 覆盖后丢失 `healthLabel`。
- **Age 与时间基准**：列表与 watch 响应携带 **`serverTimeMs`**；前端用 `serverClock.ts` 做锚点 + `performance.now()` 推进逻辑「当前集群时间」，Age 与按 Age 排序与之对齐；本机与集群时间差过大时列表区有轻量提示。详见 [`RESOURCE_LIST_ARCHITECTURE.md`](../../web/src/resourceList/RESOURCE_LIST_ARCHITECTURE.md) 中「服务端时间基准」一节。
- **Watch 缺口**：常规命名空间列表由 `useResourceList` 负责恢复订阅和重放在途增量。Pods、Nodes 与 Secrets 各自保留专用策略。
- **访问拒绝（401/403 / forbidden 等）**：对 **Nodes** 等资源，list/watch 若判定为 RBAC 类拒绝，进入 **受限态 UI**，并按 `clusterId + resourceKey` 缓存 **`denied`**，同集群重复进入可减少无效请求；`watchResourceList` 的 `shouldReconnect(err, httpStatus)` 是回调函数。对访问拒绝返回 `false` 可停止自动重连。用户说明见 [资源列表手册 · Nodes 与访问权限](../guide/resource-lists.md)。

## 作用域切换与工作区隔离

- 应用不同集群或命名空间时，`App.tsx` 清空旧列表、展开行和详情，重置列表选择与待确认操作。命名空间不可用时保留用户选定的范围，由用户重新应用作用域。
- [panelTabId](../../web/src/utils/panelTabId.ts) 将任务类型（含资源种类）、集群 ID、命名空间、名称、可用 UID 和容器编码为元组。工作区请求使用标签保存的目标。编辑保存后，仅在目标属于当前作用域时合并返回值。UID 在此用于区分标签，写请求的并发保护取决于各资源接口。
- Pod 初次加载及 Ingress 辅助 Service 快照请求期间，前端立即处理 Watch 增量，并在快照返回时重放这段时间收到的事件。切换作用域后忽略已失效的请求结果。
- Ingress 列表和详情共享 [诊断逻辑](../../web/src/utils/ingressTroubleshoot.ts)。依赖数据不可用时，受影响的规则标为「待确认」，不计入异常规则数。其他规则已确认的异常仍参与总状态计算。

### 回归验证

在 `web/` 下使用 Node 24 运行 `node --test tests/stage01.test.mjs`，检查标签标识、诊断状态和选择器匹配。浏览器联调时可用以下场景复核。

1. 在 A、B 两个集群分别打开同命名空间、同名 Pod 的日志。检查请求中的集群 ID 和标签一致，重复打开同一目标复用标签。
2. 在 B 打开删除确认框，核对目标集群与资源后取消。确认未提交删除请求。
3. 延迟 A 的 Service 响应，切换到 B，等待 A 的响应返回。确认 B 的诊断保持不变。再模拟权限不足，检查受影响的规则显示「待确认」。

## 相关文件速查

| 职责 | 路径 |
|------|------|
| Watch 归约（共享） | `web/src/resourceList/watchEventReducer.ts` |
| 列表与 watch 编排 | `web/src/resourceList/useResourceList.ts`、`web/src/hooks/useSecretsList.ts`、`web/src/pages/App.tsx` |
| Watch 客户端与重连 | `web/src/api.ts`（`watchPods` 和 `watchResourceList`，后者支持 `shouldReconnect` 回调） |
| 资源无权限受限态（通用 UI） | `web/src/components/ResourceAccessDeniedState.tsx` |
| RBAC 拒绝判定与摘要 | `web/src/utils/k8sAccessErrors.ts` |
| 按集群 + 资源键的 granted/denied 缓存 | `web/src/utils/resourceAccessCache.ts` |
| List/Watch 中的 `serverTimeMs` | 后端按资源生成 List 快照，`pods.go` 与 `watch.go` 写入 Watch 时间戳，详见[代码地图](../../web/src/resourceList/RESOURCE_LIST_ARCHITECTURE.md#代码地图) |
| 逻辑服务端 now、时钟偏差阈值 | `web/src/utils/serverClock.ts` |
| Age 格式化与排序用秒数 | `web/src/utils/k8sCreationTimestamp.ts`、`resourceListSort.ts` |
| Watch 缺口 list 合并 | `web/src/resourceList/mergeListSnapshot.ts` |
| Pod 表格 Status 派生 | `web/src/utils/podTableStatus.ts` |
| 服务端 Pods watch 带健康字段 | `server/internal/httpapi/pods.go`（`watchPodsStream`） |
| HTTP list 极短软缓存 | `server/internal/httpapi/resources.go` 的 `listCache`（仅 List，非 Watch） |
| PVC 列表表格与列派生 | `web/src/components/PVCListTable.tsx`、`web/src/utils/pvcTable.ts` |
| PVC describe / 运维 API | `server/internal/httpapi/pvc_ops.go` |
| Events 列表表格与列/Involved 派生 | `web/src/components/EventsListTable.tsx`、`web/src/utils/eventTable.ts` |
| Events 默认/列排序比较 | `web/src/utils/resourceListSort.ts`（`compareEventsDefaultTriage`、`compareEventsForSort`） |
| Events Watch 缺口合并编排 | `web/src/resourceList/useResourceList.ts` |

## 用户向说明

运维可见交互（排序、关键字筛选、与 Watch 的关系）见 [资源列表：筛选、排序与实时更新](../guide/resource-lists.md)。
