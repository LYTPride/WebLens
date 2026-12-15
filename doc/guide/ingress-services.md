# Ingress 与 Services 使用说明

本文说明 CloudScope 中 **Ingress**、**Services** 资源页的列表、行展开、Describe 面板，以及 **跨资源联动**（跳转到 Services / Pods / Ingress）与 **名称展示** 的交互约定。

## 列表与展开

- **Ingress**：列表支持按当前命名空间加载；行可展开查看规则级诊断行（Host、Path、Backend Service、状态、异常说明等），与 Describe 中 Rules 表使用同一套排障模型（见 `ingressTroubleshoot`）。展开后的 **规则子表** 支持 **表头拖拽调列宽**，窄屏下子表可横向滚动，单元格内长文本换行展示。
- **Services**：列表支持排序、列宽、行展开；展开区展示端口子表与 **Endpoints / 关联后端** 子表（IP、Ready、Pod、Node、说明、联动等）。两张子表均支持 **表头拖拽调列宽**，布局规则见 [资源列表](./resource-lists.md)「表头列宽（主表与行内展开子表）」。

## 如何判断后端状态

| 规则状态 | 含义与下一步 |
| --- | --- |
| 待确认 | 诊断所需的 Service 或 Pod 数据仍在加载、连接中断、加载失败或无权访问。按提示检查权限或连接，再点「刷新列表」重新获取 Ingress、Service 和 Pod 数据。 |
| Service 不存在 | 当前命名空间的 Service 列表已加载，但没有找到规则指定的名称。核对 Ingress 后端配置。 |
| 无 selector | Service 未配置标签选择器。打开 Services 查看 Endpoints，核对实际后端。 |
| 无匹配 Pod | 已加载的 Pod 中没有同命名空间且符合选择器的实例。核对 Service 选择器和工作负载的 Pod 标签。 |

例如，Service 名为 `gateway`，选择器为 `app=api`。点击「Pods」会显示同命名空间内带有该标签的 `api-7`，并排除名称包含 `gateway` 但标签不匹配的 Pod。要核对端点是否就绪，请查看 Service 的 Endpoints。

## Describe 面板

- **Ingress Describe**：基本信息、规则摘要、**Rules**（诊断表或静态规则表）、TLS、Default Backend、后端状态摘要、Events。
- **Service Describe**：基本信息、Ports、Selector、**Endpoints**、**关联资源**（匹配 Pods、引用本 Service 的 Ingress）、Events。

## 资源名称 vs 联动入口（职责分离）

为在长名称下仍可区分后缀、避免「整块可点」与右侧联动重复：

- **资源全名**（Backend Service、Pod、Ingress 名等）以 **普通文本** 展示，支持在单元格内 **换行**（`word-break` / `overflow-wrap`），**点击名称不会跳转**。
- 名称旁提供 **复制** 按钮（与 Pods / Deployments 列表 Name 列同款图标行为），用于复制完整名称。
- **联动** 由独立的轻量胶囊按钮完成（文案如 **Services**、**Pods**、**Ingress**），样式类 `.wl-resource-jump`，宽度随文案收缩，**不撑满整列**。

前端复用组件：

- **`ResourceNameWithCopy`**（`web/src/components/ResourceNameWithCopy.tsx`）：名称 + 复制。
- **`ResourceJumpChip`**（`web/src/components/ResourceJumpChip.tsx`）：短标签跳转；`compact` 用于表格联动列。

样式见 `web/src/global.css`：`.wl-resource-name-with-copy*`、`.wl-resource-jump*`。

## 联动行为（与实现位置）

- Ingress 展开 / Describe：**Services** 按命名空间和完整名称定位对应的 Service；**Pods** 使用跳转时 Service 的命名空间和标签选择器筛选 Pod。没有可用选择器时禁用入口。可叠加名称搜索，点击 Service 筛选标签的 × 取消关联筛选。
- Services 展开 / Describe Endpoints：**Pods** 按命名空间和完整名称定位 Pod。端点提供 UID 时，同时核对实例身份。同名 Pod 重建后，需主动选择查看新实例。
- Service Describe 中引用 Ingress：**Ingress** 按命名空间和完整名称定位 Ingress。

排查访问异常时，从 Ingress 规则进入 Service 详情，先看就绪端点数，再点未就绪端点旁的 Pod 查看容器状态和日志。「查看选择器匹配的 Pods」展示标签匹配的候选实例，实际就绪情况以 Endpoints 为准。无权读取、对象不存在和请求失败会分别提示。ExternalName 的远端可用性需要另行验证。

通过[返回路径](./resource-lists.md#跨资源排障与同步状态)可以回到之前的规则或端点。

具体 API 与数据结构见后端 `ingress_ops.go`、`service_ops.go` 与前端 `api.ts`。

## 相关文档

- [资源列表：筛选、排序与实时更新](./resource-lists.md)
- [开发变更记录](../dev/changelog.md)（Ingress / Services 与 UI 组件条目）
