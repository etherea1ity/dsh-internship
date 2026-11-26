# B3 的 DSH runtime 路径

上游固定版本为 `d98f5d68519215da48f3002da2cb9c9d2068d81d`。本项目通过 Cordis 插件把拆题、调用和聚合放到 `parallel_research` 工具内。以下路径来自固定版本的源码和一次浏览器实测。

## 创建与隔离

1. 根 Agent 调用 `parallel_research`。插件预留唯一的 child ID，登记阶段和可用工具，然后调用 `ctx.subagents.startActivation`。DSH 的 [SubagentService](../upstream/deepseek-harness/packages/subagent/subagent/src/index.ts) 根据 `provider: 'spawn'` 选择本地 provider，检查真实的父 Agent 和结构化输出能力，再交给 continuation manager 启动。
2. [spawn-in-process](../upstream/deepseek-harness/packages/subagent/subagent-spawn-in-process/src/index.ts) 声明 `inheritsParentContext = false`，`prepareContinuable()` 给出空的初始种子。三个研究员共享宿主进程，各自拥有 Session、提示、独立工具记录及输出。插件将用户问题和一个标题显式传给各研究员。
3. 在 `agent/created` 时按 child ID 分配工具。研究员可搜索、读网页并提交 `structured_output`。Planner 与 Reviewer 可以提交结构化结果，Writer 只输出文本。工具的搜索和阅读额度在 `tools/pre-execute` 中执行，实际调用用 `tools/execute` 验证。

## 回传与释放

- 插件设 `delivery: 'caller'`，用 `activation.result` 取得子会话结束结果。与 `delivery: 'parent'` 相比，这条路径直接把结果交给当前工具，少一次注入父会话消息。研究员返回 `summary` 和 `sources[{claim, url}]`。Writer 收到序列化的摘要及来源列表，生成最终 Markdown。
- 三个 `runChild` 同时启动。根工具用 `Promise.allSettled` 等待，保留成功分支并标出失败项。每条子会话用 `try/finally` 调用 activation 的 `dispose()`，释放本次 activation。 [Subagent 生命周期](../upstream/deepseek-harness/docs/subsystems/subagent.md)
- Agent Team 的共享任务板适用于任务认领与成员收件箱。本项目的题目由一个工具分发并收取返回值，使用 subagent 服务即可完成固定扇出。 [Agent Team](../upstream/deepseek-harness/docs/subsystems/agent-team.md)

## 人工交互与复核

- 用户交互由根工具携带根 Agent 调用 `ctx.userQuestions.ask`。实际 Web 在有待回答的大纲时显示表单，提交改动才返回给工具。[User Questions 服务](../upstream/deepseek-harness/packages/interaction/user-questions/README.md)对以子会话身份发起的提问有约束，将等待留在根工具符合这个边界。
- Reviewer 与 Planner 一样使用 DSH 的 `structured_output`。程序先核对草稿链接与证据表能否匹配，Reviewer 对照证据核对陈述。首次退回时开启一个新的 Writer activation 重写一次，随后再复核。
- 现有扩展点覆盖了启动独立 Session、工具限制、大纲确认和证据复核。固定上游工作树保持原样，便于复用同一版本验证。

在 [受控 Web 同轮日志](b3-reviewed-web.trace.jsonl) 中，可依次找到 `research/plan-awaiting`、`research/plan-approved`、三名研究员启动、`research/review` 退回、Writer 重写和第二次通过。原始实测中的子会话重叠见 [并行时间线](b3-research-timeline.png)。
