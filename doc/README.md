# WebLens 文档导航

欢迎使用 WebLens 文档中心。本文档用于快速定位用户手册、开发文档与规划信息。

[源码开发与部署](../README.md#快速开始) · [浏览器兼容性](../README.md#浏览器兼容性) · [开发变更记录](./dev/changelog.md)

## 如何阅读

- 首次使用可从[选择作用域与定位异常](guide/resource-lists.md#快速上手)开始。
- 开发前先看[架构设计](dev/architecture.md)和[资源列表数据流](dev/resource-list-dataflow.md)。
- 后续方向见[路线规划](roadmap.md)。

## 用户手册（guide）

- [跨资源排障、列表同步与操作进度](./guide/resource-lists.md#跨资源排障与同步状态)
- [Pods 使用手册](./guide/pods.md)
- [登录、用户与作用域权限](./guide/authentication.md)
- [Deployments 使用手册](./guide/deployments.md)
- [Events（事件）使用手册](./guide/events.md)（list/watch、Describe、关联资源跳转与 v1 隐藏视图约定）
- [资源列表：筛选、排序与实时更新](./guide/resource-lists.md)（含 **平台配置作用域**、**PVC**、**Events**、**Nodes 与 RBAC 受限态**、**多选批量操作**、**行尾菜单行高亮**、刷新重探测说明）
- [Ingress 与 Services（列表、Describe、跨资源联动）](./guide/ingress-services.md)
- [ConfigMaps 使用手册](./guide/configmaps.md)
- [Secrets 使用手册](./guide/secrets.md)
- [Shell 使用手册](./guide/shell.md)
- [文件管理面板使用手册](./guide/file-manager.md)

## 开发文档（dev）

- [架构设计](./dev/architecture.md)
- [个人版升级、SQLite 一致性备份与回滚演练](./dev/upgrade-rollback.md)
- [Permissions V2 实现说明](./dev/permissions-v2.md)（平台角色、作用域角色、分组授权、后端拦截与审计）
- [主题与顶栏 / 侧栏 UI](./dev/theme-ui.md)（`ThemeProvider`、`tokens.css`、顶栏 icon 区、侧栏轨道与 `V1_HIDDEN_VIEWS`）
- [资源列表数据流（list / watch / 缓存）](./dev/resource-list-dataflow.md)（规范正文见仓库 [`web/src/resourceList/RESOURCE_LIST_ARCHITECTURE.md`](../web/src/resourceList/RESOURCE_LIST_ARCHITECTURE.md)，含 **serverTimeMs**、Age、Watch 缺口 list 合并）
- [Pod 日志上翻与 HTTP 413 排查](./dev/pod-logs.md)
- [Pod 状态标签模型](./dev/health-label-model.md)
- [Shell 实现说明](./dev/shell-implementation.md)
- [文件管理面板设计说明](./dev/file-manager-design.md)（含与列表共用的 **`ConfirmDialog` / `InputDialog`** 说明）
- [v1 使用行为埋点（可选）](./dev/analytics.md)（`WEBLENS_ANALYTICS_LOG`、`POST /api/analytics/events`、`trackUsage`）
- [开发变更记录](./dev/changelog.md)
- [全局下拉 Portal 与次级展开表格](./dev/portal-dropdown-and-secondary-tables.md)（`WlPortal`、统一定位与 z-index、Ingress/STS/Services 子表列宽）

## 路线规划

- [Roadmap](./roadmap.md)

## 维护建议

- 新增“用户可见行为”优先写入 `guide/`
- 新增“实现细节/协议/数据结构”优先写入 `dev/`
- 版本迭代节点在 `dev/changelog.md` 追加记录
