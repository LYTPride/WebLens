# Shell 实现说明

## 目标

在浏览器内提供接近 `kubectl exec -it` 的交互体验。

## 前端实现

- 组件：`PodShell.tsx`
- 终端：xterm + fit addon
- **主题同步**使用 `--wl-terminal-bg`、`--wl-terminal-fg`、光标和选区颜色变量。切换主题后连续两帧应用配色并刷新 xterm，避免读取到旧主题。
- 输入输出：
  - `term.onData` -> WebSocket send
  - WebSocket message -> `term.write`
- 粘贴行为：
  - 拦截 `Ctrl+V` 防止发送 `^V`
  - 使用浏览器原生粘贴/Clipboard API

## 后端实现

- 路由：`GET /api/clusters/:id/pods/:namespace/:pod/exec`
- 机制：`remotecommand.NewSPDYExecutor`
- 流转发：
  - 默认连接沿用 200 列、40 行，输入帧直接进入 stdin。
  - 新客户端请求 `?resize=v1`，收到服务端 `resize-v1` 文本确认后才发送尺寸。键盘输入走文本帧，尺寸走 4 字节二进制帧，由两个大端 uint16 依次表示列、行。隐藏标签不发送尺寸。服务端仅保留最新尺寸，连接结束时停止队列。
  - stdout/stderr 通过二进制帧交给 xterm 流式解码，避免跨帧中文乱码。
  - exec 正常结束发送 1000，异常结束发送 1011，权限或登录失效发送 1008。

## 重连机制

前端提供“重连”按钮：

- 主动关闭当前 ws
- 不销毁 xterm 实例
- 重新建立 ws
- 历史输出保留，新的 prompt 继续附加显示

