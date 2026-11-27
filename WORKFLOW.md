**AI 编程工作记录**

**使用的工具**

我用 Codex 读题、查 DSH 源码、写插件和检查日志。用 Git 固定上游提交，通过 PowerShell、Corepack 和 pnpm 在 Windows 上安装、构建并启动 DSH。实测用 DSH Web、Headless 和 DeepSeek API。复现和跑固定题用项目的 `check-fixtures.mjs`、`run-evaluation.mjs`。视频录了实际 Chrome 操作，再用 FFmpeg 做剪辑。

**仓库指引怎么用**

先读上游 `AGENTS.md`。这个版本的 `CLAUDE.md` 指向 `AGENTS.md`，两者用的是同一套约定。按指引使用 `dsh --profile web` 和 `--profile headless` 这些正式入口，用独立 `--patch` 装配项目插件。Windows 上完成 `pnpm run build` 后，我用项目测试和真实运行分别检查功能及用量。 [AGENTS.md](https://github.com/deepseek-ai/deepseek-harness/blob/d98f5d68519215da48f3002da2cb9c9d2068d81d/AGENTS.md) · [CLAUDE.md](https://github.com/deepseek-ai/deepseek-harness/blob/d98f5d68519215da48f3002da2cb9c9d2068d81d/CLAUDE.md)

- 读 `docs/architecture.md` 的 turn 和 session 流程，弄清 `tool/result` 在哪里写入以及恢复时怎样重建上下文。当时据此确定 A 的追踪顺序，并让 B2 在结果写入会话前处理正文。 [Architecture](https://github.com/deepseek-ai/deepseek-harness/blob/d98f5d68519215da48f3002da2cb9c9d2068d81d/docs/architecture.md)
- 读 `docs/cordis-primer.md` 的 `inject` 与 waterfall。注册插件时先声明需要的服务。A 的观察钩子继续调用 `next()`，B2 拿到下游结果后再转换正文。 [Cordis Primer](https://github.com/deepseek-ai/deepseek-harness/blob/d98f5d68519215da48f3002da2cb9c9d2068d81d/docs/cordis-primer.md)
- 按 `docs/cookbook/extension-cookbook.md` 区分工具注册、执行拦截和子 Agent 服务。搜索和研究工具走 `ctx.tools.register`，B3 的额度在 `tools/pre-execute` 检查，研究子会话交给 `ctx.subagents`。 [Extension Cookbook](https://github.com/deepseek-ai/deepseek-harness/blob/d98f5d68519215da48f3002da2cb9c9d2068d81d/docs/cookbook/extension-cookbook.md)

**关键对话**

1. 「为什么 Windows 有问题，有问题你就看咋解决啊？」AI 起初用 WSL 证明项目能构建，但那时还没有解决我的 Windows 原生安装问题。我要求回到 Windows 定位。后来把故障缩小到 pnpm 重命名 `lefthook` 目录的步骤，用单 worker 和复制模式安装，并处理了子模块的工作树配置。最后在 Windows 上重新跑过构建和 Web 启动。
2. 「你自己判断验证，看看好不好回答，压缩完不应该损失精度啊。」最初的首尾截断确实省了 token，但把一题的唯一编号和另一题的脚注截掉了。我让 AI 用同题前后的实际答案验证。复验改用连续行去重，保留截断作为对照，并把两处丢失的原文位置和回答都记进报告。
3. 「B3 重新写……还有那两个选做的都要做啊？」第一版实验方法只列了性能对照，人工审纲和自动复核写成了功能说明。我要求把它们各自的操作和通过条件写进实验方法。随后分别跑了两个开关，也核对了同一次 Web 会话中的大纲修改、研究员启动、初审退回和重写。
4. 「应该是浏览器的那种录屏啊？」第一版视频把 B2、B3 的截图拼成了演示，我指出评审需要看到真实点击和输入。之后直接录制 Chrome 里切换压缩、打开题库和提交研究问题的过程。A 又补录了一次联网问答，把 DSH 的浏览器和显示同轮事件的 PowerShell 终端录在同一画面，剪掉等待。

**我和 AI 怎么分工**

我确定任务范围和验收标准，要求在 Windows 原生环境跑通，并决定报告和视频用哪些结果。我自己整理 Word，也实际打开 DSH 检查开关和截图是否能说明问题。Codex 负责查源码、实现插件、运行和汇总实验，以及把日志整理成可看的对照表和时间线。最终采用哪种压缩策略、并行结果该怎么解释，根据实际回答和日志判断。

**一次失败的尝试**

B3 的 Planner 第一次用 JSON Schema 的 `minItems`、`maxItems` 限制大纲条数。实际运行返回 `UNSUPPORTED_SCHEMA`，三个研究员都没能启动。查看固定版本的结构化输出实现后，改用三个必填字段。重跑时检查到三个不同会话都有搜索和读取记录，而且运行区间确实重叠。这个问题在读代码时容易漏掉，最终是用一轮真实执行和日志确认修复的。
