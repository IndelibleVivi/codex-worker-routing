# Worker Routing 支持

[English](support.en.md) · [官网](https://indeliblevivi.github.io/codex-worker-routing/zh/) · [隐私](privacy.md) · [使用条款](terms.md)

使用 Worker Routing 遇到问题，可以通过 [GitHub Issues](https://github.com/IndelibleVivi/codex-worker-routing/issues) 联系 Faye & Cove。已有问题可直接浏览，发帖需要 GitHub 账号。

## 按现象排查

- **安装后没看到 worker。** 新开会话，确认插件已启用，再试[第一次派工](first-delegated-task.md)里的只读示例。宿主需要提供并允许调用 worker 工具。只要方案、小改动或明确要求“亲自做”时，主 agent 可以独立完成。
- **找不到外部 ACP worker。** 插件包含这条可选路线的使用说明。请在实际运行 worker 的机器上按 [ACP 接入指南](acp-integration.md)准备本地 runtime、adapter、获准使用的服务商和工作区配置。
- **派工超时。** 在同一工作区再次派工前，先查原会话和对应请求。直接重试可能重复写入。详见[安装与恢复](installation.md)。
- **想查本地保存的数据。** 参阅[派工台记录](dispatch-data.zh-CN.md)和[存储管理](storage-management.md)。平台账号和账单问题由对应的服务商处理。

## 提交问题

[新建 Issue](https://github.com/IndelibleVivi/codex-worker-routing/issues/new) 时，写明插件和宿主版本、操作系统、通道类型（原生或 ACP），附上可复现问题的简短模拟示例、预期结果和实际表现。错误信息通常只需提供脱敏后的错误码。

Issue 公开可见。请勿贴出凭据、私人代码、聊天、账号信息、绝对路径、会话标识、派工台链接、配置或原始日志。敏感问题请只说明受影响的功能，并询问私下跟进的方式。
