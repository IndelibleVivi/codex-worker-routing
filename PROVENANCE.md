# 来源与维护边界

[English](PROVENANCE.en.md) | 中文

这是独立维护的原始 workflow 项目。初始 routing policy 从内部工程 workshop 中
按组件范围抽取，独立仓库成为后续 canonical source；内部 workshop 的 Git 历史、
相邻项目、个人说明和工作记录没有迁入。

仓库包含手写调度/worker 说明、原生 SessionStart 适配脚本、安装器、合成测试和
使用文档，以及基于公开 `acpx/runtime` API 的可选 ACP 接入。Responses 与 ACP
测试事件是本机协议 fixture，没有真实账号、私人请求或模型输出，没有复制 Codex
runtime 或外部 adapter 实现。`acpx` 及其传递依赖保持各自的第三方许可。

猫头标识经历本项目的图像生成探索，折耳猫以原生 SVG 重绘；运行和分发使用
`integrations/acpx/src/brand.mjs` 的矢量实现；概念图不属于运行依赖。相邻主题中的兔、狗、熊为本项目原生 SVG 绘制，
由 `integrations/acpx/src/mascots.mjs` 维护，保留同一家族的造型语言。

目录圆章和输入框图标的 PNG 来自同一只折耳猫。[导出脚本](integrations/plugin/render-icons.cjs)
分别加入针脚边缘和适合小尺寸的浅色描边，插件直接使用导出的文件。

Dispatch 的紧凑工作台、线条产品标识与独立分享排版由本项目提供的 v3 设计候选演进；
候选的合成数据与模拟 runtime 情况没有迁入生产数据路径。实际统计由私有 receipts 投影。

公开产品页与 Banner 由本项目现有猫头、线条标识和手绘装饰组合而来；
`integrations/site/artwork.mjs` 是页面插画与 Banner 的组合真源。网站不使用外部
图片、字体或 analytics；Dispatch 示例与示例分享卡来自独立合成数据，未读取真实
回执。社交预览 PNG 是同源 SVG 的栅格导出。

接口参考 OpenAI 的 [Hooks](https://learn.chatgpt.com/docs/hooks) 和
[Subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents) 文档，
并用本机 binary 独立观察。本项目不是 OpenAI 官方产品或其维护的 fork。

软件与功能材料采用 `SUL-1.0`，文档采用 `CC BY-NC-SA 4.0`；具体文件范围、
外部链接与许可边界见 [LICENSING.md](LICENSING.md)。这是 source-available 项目，
不是 OSI open source；仓库可见性不扩大许可授权。
