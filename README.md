# WebLens

WebLens 是一个面向 Kubernetes 运维场景的 Web 控制台。它通过浏览器提供多集群资源查看、Pod 排障与基础运维能力，后端作为 Kubernetes API Proxy 统一处理请求。

首次使用请从[快速开始](#快速开始)选择安装方式。已有账号可直接查看[排障指南](doc/guide/resource-lists.md#快速上手)。

## 核心功能

- **定位异常**。在顶栏搜索作用域别名、集群或命名空间，点击「应用」。从 [Events](doc/guide/events.md) 的 Warning 跳到关联资源，打开 Describe 核对事件、状态和依赖。使用列表上方的返回按钮可恢复之前的筛选、排序和滚动位置。
- **观察实时变化**。列表先加载快照，再通过 Watch 接收增量。标题显示资源类型和命名空间，旁边的数字是筛选后的数量。长列表使用虚拟滚动，请用列表搜索框查找屏幕外的资源。刷新保留排序和筛选。详见[资源列表](doc/guide/resource-lists.md)。
- **排查工作负载**。在 [Pods](doc/guide/pods.md) 查看容器状态、日志和历史输出，通过 [Shell](doc/guide/shell.md) 进入目标容器，或在[文件管理](doc/guide/file-manager.md)中传输文件。底部工作区支持多个标签，切换作用域后已有标签仍指向原目标。
- **管理资源**。Deployment 和 StatefulSet 支持扩缩容、重启与删除。Pod 日志支持实时查看、向上翻阅历史和下载。Nodes、DaemonSets、Jobs 和 CronJobs 默认在侧栏隐藏。
- **核对依赖**。从 Pending Pod 追踪 PVC，或沿 [Ingress、Service 和 Pod](doc/guide/ingress-services.md) 检查流量路径。查看 [ConfigMap](doc/guide/configmaps.md) 的引用范围和 [Secret](doc/guide/secrets.md) 的脱敏预览。
- **跟踪变更**。编辑 YAML 或 ConfigMap 文本键时可在保存前核对差异。Pod 和 [Deployment](doc/guide/deployments.md) 页的「最近操作」可跟踪处理进度。详见[跨资源排障与同步状态](doc/guide/resource-lists.md#跨资源排障与同步状态)。
- **管理访问**。根管理员 `admin` 可创建平台管理员和普通用户。普通用户按作用域获得观察或运维权限，实际操作还受 Kubernetes RBAC 限制。详见[登录、授权与审计](doc/guide/authentication.md)。
- **调整显示**。顶栏可切换深浅主题和[减少或增强动态效果](doc/guide/resource-lists.md#排序位置变化提示)，控制列表排序、文件排序、工作区和 Describe 面板的动效。

## 快速开始

已有发布包可直接跳到[安装发布包](#安装发布包)。从源码开发或打包需要 Go 1.26 及以上，`server/go.mod` 指定 Go 1.26.12，离线环境请预装兼容工具链。前端建议使用 Node.js 24 和 npm。以下命令使用 Bash。

### 源码开发

在仓库根目录打开两个终端。终端一构建本机后端，首次使用时初始化管理员，然后在根目录启动服务。

```bash
mkdir -p server/bin
(cd server && go build -o bin/weblens-server ./cmd/weblens)
./scripts/init.sh
./server/bin/weblens-server
```

终端二启动 Vite。

```bash
cd web
npm ci
npm run dev
```

打开 http://localhost:5173/ 。Vite 默认将 `/api` 和 `/healthz` 代理到 `http://localhost:8080`。后端使用相对路径读取 `data/weblens.db` 和 `web/dist`，请保持初始化与启动的工作目录一致。在 `server/` 内直接执行 `go run` 可能打开另一份数据库。

`npm ci` 会运行 Monaco 兼容补丁。编辑器和 Worker 使用本地资源，若持续显示 Loading，请检查依赖安装日志和静态资源请求。

### 从源码生成发布包

在仓库根目录执行以下命令，示例版本号可替换。省略版本号时默认使用构建当天的日期。

```bash
./scripts/build-release.sh v1.3.0
```

脚本生成 Linux amd64 后端、构建前端并输出 `release/weblens-v1.3.0.tar.gz`。它会替换 `server/bin/weblens-server` 和 `web/dist`。在其他平台继续本地开发前，请重新构建本机后端。

若末尾预览文件清单时退出码为 `141`，请检查构建日志。脚本启用 `pipefail`，`tar -tzf ... | head -20` 中的 `head` 提前退出可能使 `tar` 收到 SIGPIPE。先运行 `tar -tzf release/weblens-v1.3.0.tar.gz >/dev/null` 检查压缩包能否完整读取，再在独立目录验证启动和首页。自动化流程应保留失败信号，不能仅凭压缩包存在就判定发布成功。

### 安装发布包

将压缩包复制到 Linux amd64 主机上的空目录。运行发布包无需安装 Go 或 Node.js。首次安装执行以下命令，按提示设置 `admin` 密码。

```bash
tar -xzf weblens-v1.3.0.tar.gz
cd weblens
./scripts/init.sh
./scripts/weblens-start.sh
```

默认访问 `http://<host>:8080/`，健康检查 `/healthz` 应返回 `ok`。启动日志位于 `logs/weblens.log`，停止服务使用 `./scripts/weblens-stop.sh`。升级已有实例时请先阅读[数据库备份与回滚手册](doc/dev/upgrade-rollback.md)，避免覆盖 `data/` 或初始化空库。

### 配置与首次登录

- 在根目录设置 `config/weblens.env`，或在启动前导出环境变量。默认监听 `0.0.0.0:8080`，可用 `WEBLENS_HTTP_ADDR` 修改。`WEBLENS_DB_PATH` 可指定数据库绝对路径。遗失根管理员密码时，在部署主机的交互终端执行 `./scripts/reset-admin-password.sh`。
- 使用 `WEBLENS_KUBECONFIG_DIR` 指定 kubeconfig 目录的绝对路径，或登录后在「平台配置」中设置。未配置时集群列表为空。支持无后缀、`.config`、`.yaml`、`.yml` 文件，扫描时跳过隐藏文件、临时文件、备份和目录。
- 配置并授权作用域后，在快速上手页点击「选择作用域」，找到目标并点击「应用」。管理员可从「平台配置 → 关于系统」核对版本、构建时间和提交信息。
- 可选的 `WEBLENS_ANALYTICS_LOG` 用于指定[使用行为日志](doc/dev/analytics.md)路径，默认为 `logs/analytics.log`。

### 浏览器兼容性

建议使用近期版本的 Chrome 或 Firefox。项目曾在 Linux Firefox 96.0.2 上使用生产构建和模拟接口做兼容性验证。Windows 10 上使用 Firefox 96 时，请重点检查「关于系统」能否正常打开和关闭、下拉选项是否对齐，以及最小化工作区后能否滚动到最后一行。具体环境与检查项见[兼容性记录](doc/dev/theme-ui.md#firefox-96-兼容性检查)。

## 文档导航

详细文档在 `doc/`：

- 文档二级首页：`doc/README.md`
- 用户手册：`doc/guide/`（含 Pods、Deployments、**ConfigMaps**、**Secrets**、**Events**、Shell、文件管理、**资源列表排序与实时更新**）
- 开发文档：`doc/dev/`（含架构、**资源列表数据流 list + watch + 作用域缓存**、**v1 埋点**、健康标签、Shell/文件管理实现说明）
- 规划：`doc/roadmap.md`

## 技术栈

- Backend: Go, Gin, client-go
- Frontend: React, TypeScript, Vite, Monaco Editor（YAML 编辑）
- Protocols: HTTP API, WebSocket (exec), streaming logs/watch

## License

暂未指定（建议补充 `LICENSE` 文件后在此处更新）。
