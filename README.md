# 招商证券线上实习课题 6 · DSH 插件

完成必选 A，以及 B2 上下文压缩和 B3 并行研究。B3 同时验证了人工审纲与自动复核。项目在 Windows 原生环境运行，固定的 DSH 上游提交为 `d98f5d68519215da48f3002da2cb9c9d2068d81d`。

[实验报告 Word](DSH%20插件实验报告.docx) · [演示视频 MP4](dsh-demo.mp4) · [AI 编程工作记录](WORKFLOW.md) · [题目 PDF](题目6：DSH插件.pdf)

## 架构与插件挂载点

![DSH 启动装配、Agent 循环、模型适配、工具执行、持久化与项目插件挂载点](dsh-internship/artifacts/dsh-architecture.png)

图中把 DSH 拆成配置装配、核心运行时和子会话三个部分。Web 与 Headless 共用 `dsh-base` 核心服务。A 通过工具注册和事件钩子接入。B2 在 `tools/post-execute` 转换返回文本，随后才写入 `tool/result`。B3 通过 `ctx.subagents.startActivation` 创建隔离的子会话。章节与扩展点按固定版本的上游文档核对。[Architecture](https://github.com/deepseek-ai/deepseek-harness/blob/d98f5d68519215da48f3002da2cb9c9d2068d81d/docs/architecture.md) · [Cordis Primer](https://github.com/deepseek-ai/deepseek-harness/blob/d98f5d68519215da48f3002da2cb9c9d2068d81d/docs/cordis-primer.md) · [Extension Cookbook](https://github.com/deepseek-ai/deepseek-harness/blob/d98f5d68519215da48f3002da2cb9c9d2068d81d/docs/cookbook/extension-cookbook.md)

## 演示视频看点

| 时间 | 演示内容 |
| --- | --- |
| 0:00 | A 的联网问答。左侧 DSH 输入问题并返回回答和官方链接，右侧 PowerShell 显示同一轮搜索的实际事件，剪去了中途等待。 |
| 0:16 | 在 DSH 切换关闭、去重和截断，打开 12 题总览，再核对两道压力题在三种条件下的已保存回答与轨迹。 |
| 0:54 | B3 从提交并行研究 Query 到查看对比报告。 |
| 1:21 | B3 的三组评测、人工审纲和自动复核。 |

## A 真实搜索与事件日志

**问题**　截至 2026 年 11 月 25 日，微软最近一次发布的季度财报是哪一财季，哪天发布？

**模型回答**　微软 2027 财年第一季度（FY27 Q1），对应截至 2026 年 9 月 30 日的季度，发布于 2026 年 10 月 28 日。自定义工具返回三条搜索结果，模型继续读取微软投资者关系页面核对日期。[微软原文](https://www.microsoft.com/en-us/Investor/earnings/FY-2027-Q1/press-release-webcast)

```text
turn/start → agent/pre-step → step/start → tool/call → tools/execute → tool/result → turn/end
```

上面为主事件顺序。原始日志可按 `sessionId` 对应整轮、按 `callId` 对应单次工具调用。[完整问答和三条搜索结果](dsh-internship/artifacts/a-live.json) · [原始事件日志](dsh-internship/artifacts/a-live.trace.jsonl)

## B2 上下文压缩

| 策略 | 12 题严格通过 | 恢复轮平均输入 token | 前缀缓存命中率 |
| --- | ---: | ---: | ---: |
| 关闭压缩 | 9/12 | 15,506 | 98.78% |
| 连续行去重 | 9/12 | 14,308 | 98.63% |
| 首尾截断 | 3/12 | 13,938 | 98.57% |

去重输入减少 7.7%，严格通过数持平。首尾截断的原配对关闭组为 9/12、15,524 token、98.81%。截断删除了压力题中的唯一编号与融资租赁脚注。[两例信息损失与缓存分析](dsh-internship/artifacts/experiment-report.md#b2-首轮基线--首尾截断) · [逐题结果和恢复轨迹](dsh-internship/artifacts/experiment-results.json)

## B3 并行研究

云财报题的三个研究员共同运行 17.9 秒。与同额度单 Agent 相比，三路并行的去重引用由 3 条增至 4 条，耗时由 37.2 秒增至 68.9 秒。三题完整对照包括 DSH 原生单 Agent。[三组对照与引文核验](dsh-internship/artifacts/experiment-report.md#b3-复验--原生单-agent-与同题三组对照)

![真实运行中三个研究员的重叠时间](dsh-internship/artifacts/b3-research-timeline.png)

[真实规划、搜索和写作日志](dsh-internship/artifacts/b3-cloud-budget.trace.jsonl) · [人工审纲和复核验证日志](dsh-internship/artifacts/b3-reviewed-web.trace.jsonl) · [真实模型复核日志](dsh-internship/artifacts/b3-reflection-live.trace.jsonl)

## 实际启动树与源码

以下是本机运行 `pwsh -NoProfile -File .\scripts\run-internship.ps1 -Compression -Research -DumpConfig` 导出的 Web 插件树简化版。

```text
web profile
├─ dsh-base
│  ├─ web · deepseek-search-api / deepseek-fetch-api
│  ├─ tools / agent-loop / sessions
│  └─ subagents · spawn-in-process
├─ dsh-web-app
├─ internship-search
├─ internship-trace
├─ internship-compression · B2 开关
└─ internship-research · B3 开关
```

| 内容 | 入口 |
| --- | --- |
| 搜索与日志 | [search.mjs](dsh-internship/plugins/search.mjs) · [trace.mjs](dsh-internship/plugins/trace.mjs) |
| 压缩与子 Agent | [compression.mjs](dsh-internship/plugins/compression.mjs) · [research.mjs](dsh-internship/plugins/research.mjs) |
| 完整源码与实验配置 | [项目目录](dsh-internship) · [配置补丁](dsh-internship/config) |
| 集成测试与评测 | [确定性测试](dsh-internship/scripts/check-fixtures.mjs) · [评测脚本](dsh-internship/scripts/run-evaluation.mjs) |

## 运行与验证

需要 Git、PowerShell 7、Node.js 24.9 或更新版本与 Corepack。首次在仓库最外层执行：

```powershell
git submodule update --init --recursive
cd .\dsh-internship
pwsh -NoProfile -File .\scripts\setup-windows.ps1
Push-Location .\upstream\deepseek-harness
$env:DSH_GATE_CONCURRENCY = '1'
corepack pnpm run build
Pop-Location
node scripts/check-fixtures.mjs
```

`check-fixtures.mjs` 验证 A 的完整事件链、B2 压缩与跨进程恢复，以及 B3 的并行、工具限额、人工审纲和退回重写。

联网演示前，在项目目录的 `.local/dsh-home-native/.env` 配置 `DEEPSEEK_API_KEY`。运行下面的命令打开 DSH，Chat 输入框下方可以进入 B2 固定任务和 B3 研究实验。要用真实模型现场运行 B3，使用第二条命令，在新会话中指定 `parallel_research`。

```powershell
.\start-b2-demo.cmd
pwsh -NoProfile -File .\scripts\run-internship.ps1 -Research
```

要复现视频中的人工审纲和自动复核，运行 `pwsh -NoProfile -File .\scripts\run-internship.ps1 -Fixture -ReviewPlan -Reflect`，在新会话输入 `fixture research [fixture-review]`。

[完整运行说明与复跑命令](dsh-internship/README.md) · [实习总结表](实习总结表（蒋仕捷）.docx)
