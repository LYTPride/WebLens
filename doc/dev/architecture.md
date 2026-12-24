# CloudScope 架构设计

## 总体结构

CloudScope 采用前后端分离 + 同源部署模式：

- 前端：React + TypeScript + Vite
- 后端：Go + Gin + client-go
- 部署：后端同时托管 API 与静态资源，避免跨域问题

## 核心链路

1. 浏览器请求 `window.location.origin/api/...`
2. Gin 路由分发到各业务 handler
3. handler 使用 client-go 访问 Kubernetes API
4. 返回 JSON / stream / websocket 到前端

## 数据刷新模式

- 资源列表：**HTTP List** 负责首次进入、应用 cluster+namespace、手动「刷新列表」与异常兜底；**Watch** 负责后续准实时增量（ADDED/MODIFIED/DELETED），客户端断线自动重连。详情见 [资源列表数据流](./resource-list-dataflow.md)。
- 服务端对 **HTTP List** 仅有极短软缓存（约 1s，合并并发请求）；**Watch 流不经此缓存**。
- **List / Watch JSON** 中可携带 **`serverTimeMs`**（服务端 Unix 毫秒），供前端 Age 等相对时间以集群侧时间为锚，见 [`RESOURCE_LIST_ARCHITECTURE.md`](../../web/src/resourceList/RESOURCE_LIST_ARCHITECTURE.md)。
- Logs 使用 follow 流式输出
- Shell 使用 WebSocket + SPDY exec

## 主要模块

- **前端主题**：`web/src/theme/`（`ThemeProvider`、`tokens.css`、`themeStorage`）；顶栏主题切换与界面语义色统一由 `--wl-*` 变量驱动，详见 [主题与顶栏 / 侧栏 UI](./theme-ui.md)
- `server/internal/cluster`：kubeconfig 扫描与多集群注册
- `server/internal/httpapi`：API 路由与资源操作（含 Deployment 的 List/Watch/YAML 更新、Scale、Restart、Delete 等；Ingress / Service 结构化 describe 等见 `ingress_ops.go`、`service_ops.go`）；**可选** v1 使用埋点 `POST /api/analytics/events`（`analytics.go` + `internal/analytics`）
- `web/src/pages/App.tsx`：主页面布局与作用域协调，组合列表、抽屉和工作区
- `web/src/resourceList/watchEventReducer.ts`：Watch 事件归约（Pods 按 uid，其余 namespaced 资源按 namespace/name），与 `RESOURCE_LIST_ARCHITECTURE.md` 中的接入约定一致
- `web/src/components/*`：底部工作区（`BottomPanel`：标签内容区为**纵向 flex** 以横向铺满；`LogsTab` / `PodShell` / `PodYamlEditTab`）、YAML 编辑、可拖拽表头 `ResizableTh`、日志、Shell 等；**`ConfirmDialog` / `InputDialog`** 统一危险确认与单行输入（替代 `window.confirm` / `prompt`，见 `doc/dev/changelog.md`）；**`ResourceJumpChip` / `ResourceNameWithCopy`** 统一跨资源联动与名称+复制展示（见 `doc/guide/ingress-services.md`）
- `web/src/hooks/useColumnResize.ts`：表格列宽拖拽底层逻辑；`web/src/resourceList/useResourceListColumnResize.ts`：资源主表列宽状态封装
- **全局下拉**：`WlPortal`、`DropdownMenuPortal`、`SearchableDropdownPanelPortal`、统一定位与 `Z_INDEX`（见 [portal-dropdown-and-secondary-tables.md](./portal-dropdown-and-secondary-tables.md)）
- **次级展开子表**：`SecondaryExpandTable` + `secondaryExpandTableConfig.ts`，与主表同样支持列宽拖拽，窄屏下格内换行（同上文档）

## 前端 YAML 编辑（Monaco）

- 组件：`web/src/components/YamlMonacoEditor.tsx`，由 `PodYamlEditTab`（Pod / Deployment Edit）复用。
- 初始化顺序：`YamlMonacoEditor.tsx` → `monaco/monacoInit.ts` → 先 `yamlMonacoEnv.ts`（Vite `?worker` 注册 `MonacoEnvironment`）→ 再 `import * as monaco from "monaco-editor"` 与 `@monaco-editor/react` 的 **`loader.config({ monaco })`**，使运行时不再依赖外网 CDN 拉取 Monaco。
- 依赖：`monaco-editor`、`@monaco-editor/react`（见 `web/package.json`）；生产构建会将编辑器打入静态资源，首屏 JS 体积会增大，属预期。



## 资源与工作区边界

- `hooks/useWorkspaceTabs.ts` 管理标签复用、激活、收起、关闭及撤权清理。`hooks/useWorkspaceGuard.ts` 管理未保存内容、关闭确认和离页保护。标签身份沿用集群、命名空间、资源 UID、容器及任务类型。
- `hooks/useResourceNavigation.ts` 管理视图、精确目标、关联筛选和返回历史。列表表头、列定义和四类主表分别位于 `ResizableTh`、`resourceList/tableDefinitions.ts` 和 `components/*ListTable.tsx`。
- 登录后加载工作台。Pods、Deployments、StatefulSets、Ingresses 表格按视图加载。管理员授权和审计共用一个延迟加载的管理模块。编辑器、日志、终端和文件管理器按需加载。Shell 默认展开文件面板，因此首次进入时也会加载文件管理器。所有分块及 Worker 随 `web/dist` 一起交付。更新时确保正在使用旧页面的客户端仍能取得对应静态文件。
- `server/internal/httpapi/resources.go` 负责路由组装及共享列表缓存。Pod、Deployment、StatefulSet、批处理工作负载、事件、网络资源、通用 Watch 分别由同包文件实现。授权和审计共用 `permissions.go` 的请求规则和作用域解析。
- JSON 错误保留原状态、`error` 和业务码，补充 `message`、`requestId` 和响应头 `X-Request-ID`。按编号关联服务端日志。平台权限拒绝保留原业务码，集群授权不足使用 `KUBERNETES_FORBIDDEN`，版本冲突使用 `RESOURCE_VERSION_CONFLICT`。已建立的流、WebSocket 和带业务结果的成功响应仍使用原协议。

## 性能与长期运行验证

在 `web/` 使用 Node 24 执行 `node scripts/benchmark-lists.mjs`。脚本针对 100、500、1,000、3,000、5,000 个 Pod，逐一比较扫描和含建索引的选择器查询结果，并单独记录过滤排序耗时。该基准使用高区分度标签，不代表完整页面延迟。共享低区分度标签时仍需检查候选集。

生产构建后，在 `web/` 执行 `node scripts/benchmark-browser.mjs`，通过本地预览和模拟 Events 测量上述五档列表的渲染、Watch 更新、排序、滚动、过滤和 JS 堆占用。包含浏览器帧等待和自动化开销，建议固定机器与浏览器重复采样。两个浏览器命令均支持 `CHROMIUM_PATH` 指向本地 Chromium。执行 `LOG_SOAK=1 npm run test:e2e` 可在跨集群日志用例中延长运行 30 分钟，每分钟采样模拟日志流连接数、堆占用和预览长度。

2026-12-16 使用无头 Chromium 153 和生产构建，对 5,000 条模拟 Events 做了单次对照。优化前后，从应用作用域到显示列表耗时由 1,800 ms 降至 1,481 ms，Watch 更新由 251 ms 降至 185 ms，排序由 217 ms 降至 101 ms。滚动至末行（100 → 97 ms）和过滤（151 → 152 ms）变化较小。过滤后 JS 堆采样值由 125 MiB 降至 61 MiB，该值不代表峰值。单次结果仅供复测参考。

浏览器回归覆盖后台恢复、Watch 断线、在途快照、并行 Shell 清理及编辑器反复挂载。长稳验收在隔离测试集群连续查看日志至少 30 分钟，同时打开多个 Shell、切换作用域和资源、开关 YAML、模拟断线及后台恢复。开始、每 5 分钟和关闭后记录堆内存、连接数、服务端 goroutine、接口耗时和交互延迟。关闭后检查连接释放、停收数据和内存回落。按各档数据规模记录滚动卡顿与 Watch 更新，不用微基准代替页面测量。

### 已知问题：持续 Watch 重排偶发长帧

2026-12-18 的企业线生产构建测试中，**持续 Watch 重排仍偶发约 100 ms 的长帧**。使用无头 Chromium 153，关闭 GPU，视口为 1440 × 810。模拟 Pods 列表开启增强动态效果，按状态标签排序，每 200 ms 通过 Watch 将末行 Pod 在严重与健康之间切换。每档测两轮，每轮推送 16 次，观察约 3.4 秒。

| Pods 行数 | 优化后帧间隔 P95（两轮） | 优化后最大帧间隔 | 超过 50 ms 的次数（两轮合计，优化前 → 后） |
| ---: | ---: | ---: | ---: |
| 100 | 22.0 / 21.7 ms | 102.2 ms | 2 → 1 |
| 500 | 21.3 / 22.6 ms | 57.4 ms | 16 → 1 |
| 1,000 | 21.4 / 21.7 ms | 100.9 ms | 34 → 1 |

帧间隔取相邻 `requestAnimationFrame` 回调的时间差。作为对照，1,000 行点击存活时间表头反转排序时，六次测试的最长帧间隔中位数为 24.0 ms。持续重排的峰值原因尚未定位，复测时应同时记录 P95、最大帧间隔和超过 50 ms 的次数，并采集长帧附近的浏览器性能轨迹。

## 构建信息

`scripts/build-release.sh` 将现有版本参数传给 Vite 的 `CLOUDSCOPE_VERSION`。构建时记录 UTC 时间和当前 Git 短提交号。查看方式见[关于系统](../guide/resource-lists.md#关于系统)，维护步骤见[升级与回滚](./upgrade-rollback.md)。
