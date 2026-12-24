# 主题与顶栏 / 侧栏 UI（前端）

本文说明 CloudScope 前端 **浅色 / 深色** 主题切换、顶栏操作区与左侧导航轨道的实现要点，便于后续迭代时保持一致。

## 主题状态与 token

- **入口**：`web/src/main.tsx` 使用 `ThemeProvider` 包裹应用根节点。
- **上下文**：`web/src/theme/ThemeContext.tsx` 提供 `theme`、`setTheme`、`toggleTheme`；`document.documentElement[data-theme]` 与 React 状态同步。
- **持久化**：`web/src/theme/themeStorage.ts`（localStorage 偏好；未保存时可跟随系统 `prefers-color-scheme`）。
- **样式变量**：`web/src/theme/tokens.css` 在 `[data-theme="dark"]` / `[data-theme="light"]` 下定义 `--wl-*` 语义色；业务组件优先使用变量，避免硬编码十六进制。

## Firefox 96 兼容性检查

本次使用 Linux 版 Firefox 96.0.2、前端生产构建和模拟接口验证。Windows 10 实机仍需复测系统字体、显示缩放和滚动条宽度对布局的影响。

- 在「权限配置 → 审计记录」分别打开短列表和带滚动条的长列表。用方向键移动高亮，确认选项与面板左右边缘的距离相同。
- 从 Pod 详情打开日志，最小化工作区并滚动到资源列表底部。确认末行操作按钮可见，收起动画期间焦点无法回到日志控件，展开后仍显示原标签。
- 面板渐变、三点按钮和下拉高亮使用按主题预先计算的颜色。Firefox 96 会接受包含 `color-mix()` 的自定义属性，但在应用到背景、边框时无法解析。检查深浅主题下的实际渲染颜色。
- 「关于系统」通过 `WlPortal` 展示。验证时先选择作用域并过滤资源，重复打开弹窗，用关闭按钮和 Escape 分别关闭，确认筛选条件和触发按钮焦点保留。
- 文件管理用 `ResizeObserver` 读取面板宽度。在 470 px 及以下将类型、大小、修改时间移到第二行。拖动分隔条跨过断点时，检查属组和权限与表头对齐且无横向溢出。

## 认证入口

- **登录 / 首次改密页**：`AuthGate.tsx` 使用固定深色双栏布局，不跟随工作台深浅主题，也不显示主题切换按钮。左侧 `wl-auth-hero` 为视频背景与居中品牌文案；右侧 `wl-auth-panel` 承载登录或首次改密表单。
- **视频加载与舒适度**：登录背景视频作为 Vite 静态资源随 CloudScope 同源发布，避免客户端无法访问外部 CDN 时背景缺失。`wl-auth-hero-video` 只使用固定滤镜与缩放；独立遮罩层通过 `wl-auth-video-breathe` 做 5.2 秒透明度呼吸，避免 Firefox 对实时视频滤镜和缩放逐帧重绘造成抖动或闪烁。
- **表单可读性**：认证页输入框复用 `.wl-auth-input`，显式设置深色表面、白色文字和白色 `caret-color`，避免被全局主题 token 覆盖后光标不可见。

## 顶栏右上角

- **形态**：右上角为 **轻量 icon 操作区**（无大块文字按钮区）。
- **列表动效**按钮位于主题按钮左侧。带速度线的圆点表示增强模式，斜线圆点表示减少模式。`ThemeContext` 在用户手动切换前跟随系统，之后使用本地存储的 `weblens-motion`。自动降级不改写偏好。
- **主题切换**：`web/src/components/ThemeToggleButton.tsx`，太阳 / 月亮线条 icon，交叉淡入淡出。
- **平台配置** 仅管理员可见。悬停时仅齿轮图标提亮。点击后依次显示「kubeconfig目录」「集群设置」「关于系统」。相邻菜单项之间使用 1px 实线分隔，颜色取自 `var(--wl-border-subtle)`，随明暗主题切换。末项不加底线。

## 权限与平台配置

两类弹窗共用 `web/src/theme/settings.css`。输入框和下拉按钮的焦点框向内绘制，避免滚动容器裁掉边缘。下拉列表通过 `scrollbar-gutter: stable both-edges` 在两侧预留等宽空间，使选项高亮保持居中。Firefox 96 不支持该属性，`WlSelect` 按实测滚动条宽度调整选项左侧外边距，避免改动滚动容器自身尺寸而触发重复布局。

## 左侧导航与顶栏对齐

- 顶栏品牌右侧的按钮控制左侧导航展开和收起。按钮的 `aria-expanded` 只表达导航状态，悬停时仅提亮图标。导航右缘仅保留直线分隔，收起后不占宽度。
- 桌面端品牌区宽度取侧栏宽度 `--wl-sidebar-nav-w` 与列表边距 `--wl-list-inset` 之和，使作用域选择器与展开侧栏时的列表标题、表格左边线对齐。窄屏优先保留作用域可用空间。
- 侧栏资源按钮 `button.wl-sidebar-resource-item` 保持单行。选中项用左侧强调线、底色和中等字重区分。调整字号或间距时，检查出现滚动条后 **Persistent Volume Claims** 在悬停、选中和移出时均完整可见，行高保持一致。
- **v1 隐藏入口**：`web/src/utils/v1HiddenViews.ts` 中的 `V1_HIDDEN_VIEWS` 用于侧栏过滤与视图回退；当前 **Nodes** 等入口可按需隐藏，**业务逻辑与 API 仍保留**，恢复时从集合中移除即可。

## 可排序表头

资源列表和文件管理共用 `ResizableTh`。带 `aria-sort` 的表头支持整格点击，鼠标悬停时使用 `--wl-bg-table-header-hover`。深色模式下，表头文字同时提亮为 `--wl-text-heading`。移出后恢复原有配色，排序方向保持不变。文件管理的「权限」列和全选列不显示排序高亮。

## 行操作按钮与卡片滚动条

- 资源主表和展开子表共用 `.wl-table-menu-trigger`。默认显示浅色填充和圆形边框，悬停时加深轮廓，键盘聚焦时显示外圈。菜单展开期间，`.wl-table-row--menu-open` 让按钮保持主题强调色填充，鼠标移入菜单后仍可辨认操作行。
- `web/src/global.css` 将滚动轨道设为透明。支持 `::-webkit-scrollbar` 的浏览器在横纵轨道两端各留出 6px，避免滑块碰到卡片圆角。其他浏览器使用标准细滚动条。检查深浅主题时，将长列表分别滚动到顶部和底部，确认两侧圆角完整。

## 全局按钮与底栏标签 hover

- **原生 `button` 默认 hover**：`global.css` 对绝大多数未单独设计 hover 的按钮使用 **`inset` 叠层**，颜色变量 **`--wl-btn-overlay-hover`**（在 `tokens.css` 中按主题定义）；已有专用样式的按钮通过选择器排除（如 `.wl-menu-item`、`.wl-sidebar-resource-item`、`.wl-pod-menu-trigger`、**`.wl-bulk-btn`** 等）。需关闭叠层时可加 class **`wl-btn--no-hover-overlay`**。确认/输入弹窗主操作按钮使用 **`wl-confirm-btn-primary` / `wl-confirm-btn-danger`** 等单独提亮，避免叠层压在饱和色上发灰。
- **面板动效**由 `PanelTransition.tsx` 和 `global.css` 管理。工作区沿纵轴、Describe 沿横轴移动。挂载时先计算收起位置，再切换到展开位置。关闭时通过 `inert` 禁止退场内容继续响应输入，动画结束后卸载。Firefox 96 通过 CSS 阻止指针操作，并在退场期间移除控件焦点。最小化保留标签实例和 Shell 连接。开启「减少动态效果」时跳过滑动。
- **底部标签栏（Shell / Logs / YAML）**：`BottomPanel.tsx` 中每个标签为 **`div.wl-bottom-panel-tab`**，激活为 **`wl-bottom-panel-tab--active`**；hover 与全局按钮共用 **`--wl-btn-overlay-hover`** 叠层，激活态使用 **`var(--wl-bg-control)`**，层次为 active > hover > normal，不改变边框宽度以免布局抖动。
- **底部标签「内容区」布局**：每个标签对应的内容容器为 **纵向 flex**（`flexDirection: "column"` + `minWidth: 0`），使 Shell / Logs / YAML 等在**横向**上被 stretch 铺满底栏宽度；若误用默认横向 flex，Logs 等子树会只占据内容宽度而出现右侧留白（修复说明见 `doc/dev/changelog.md`「底部工作区：Logs 标签页横向铺满」）。

## 事件 / 告警语义色

- **Describe Events**：`DescribeEventsSection.tsx` 使用 `--wl-event-normal-*` 与 `--wl-event-warning-*` token 区分 Normal 与 Warning / Failed 类事件；token 覆盖背景、边框、左侧强调线、标题、正文和时间/次数等辅助信息，避免浅色主题复用深色浅红文字导致低对比。
- **Events 页面详情**：`EventDescribeContent.tsx` 的 Message 区域在 Warning 事件下复用同一套 event token，保持列表页与 Describe 面板语义一致。
- **异常行底色**：Ingress 规则诊断、Service Endpoints、StatefulSet 实例等行级异常提示使用 `--wl-row-danger-tint`、`--wl-row-warning-tint`、`--wl-row-attention-tint` 与 `--wl-row-*accent`，新增同类行高亮时优先复用这些变量，不再直接写深色主题透明红/橙色。

## 受限态卡片

- **组件**：`ResourceAccessDeniedState.tsx` 使用 `--wl-access-denied-card-*` 等 token，深浅主题下均为卡片式说明，而非固定深色面板。

## 资源列表：批量操作条与行菜单关联 token

- **批量操作条**（`App.tsx` 中 Pods / Deployments 多选条）：样式变量在 **`tokens.css`** 的 **`--wl-bulk-bar-*`**、**`--wl-bulk-label-*`**、**`--wl-bulk-btn-danger|secondary|ghost-*`**、**`--wl-bulk-btn-hover-overlay`**；浅色下危险按钮与 **pill 危险色**（`--wl-pill-danger-*`）对齐，避免沿用仅适合深色的硬编码前景色。
- **类名**：**`.wl-bulk-action-bar`**、**`.wl-bulk-btn`**（**`--danger` / `--secondary` / `--ghost`**）、数量 **`.wl-bulk-action-bar__count`**、补充说明 **`.wl-bulk-action-bar__hint`**，定义见 **`global.css`**。
- **行尾菜单打开时的行高亮**：主表 **`wl-table-row--menu-open`** 在排序换位时保持菜单关联态，见 **`global.css`** 中 `.wl-table-body tr.wl-table-row` 相关规则。

## 相关记录

- 变更流水：`doc/dev/changelog.md` 中「主题系统收敛、导航入口调整与 Shell 主题切换修复」小节。
