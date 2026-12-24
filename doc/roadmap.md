# Roadmap

## 短期

- 文件管理：完善多文件上传时的冲突处理与错误提示，现有操作见[文件管理手册](guide/file-manager.md)
- Shell：会话稳定性与重连提示优化
- Pods：状态标签规则迭代与可配置化

## 中期

- 认证增强：JWT / OIDC
- 权限模型：平台用户与 Kubernetes RBAC 映射
- 观测能力：Prometheus / Metrics Server 集成（当前已有可选 **v1 使用埋点 NDJSON**，见 `doc/dev/analytics.md`，可后续对接集中分析）

## 长期

- 多租户与审计能力扩展
- 可扩展插件化能力（资源视图、运维动作）

