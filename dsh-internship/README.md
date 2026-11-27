# DSH 插件实习项目

本仓库用于招商证券金融科技中心线上实习课题 6。交付 A 项搜索与事件追踪、B2 上下文压缩和 B3 并行研究。DSH 上游源码通过 Git 子模块固定，自定义插件和评测文件放在本仓库。

## 目录

| 路径 | 内容 |
| --- | --- |
| `upstream/deepseek-harness/` | DSH 上游源码，固定在 `d98f5d68519215da48f3002da2cb9c9d2068d81d` |
| `plugins/` | 自定义搜索、事件追踪、压缩和研究插件 |
| `config/` | Web profile 的 Cordis 补丁和实验配置 |
| `experiments/` | 基准输入准备、运行配置与离线测试数据 |
| `artifacts/` | 真实问答与日志、实验数据、视频和实习总结 |
| `.local/` | 本机运行状态和构建日志，由 Git 忽略 |
| `scripts/` | Windows 安装、启动、验收和证据导出脚本 |
| `demo/` | 演示视频的编辑工程 |
| `../WORKFLOW.md` | AI 编程过程与人工验证记录 |

## 从源码启动

需要 Git、PowerShell 7、Node.js 24.9.0 或更新版本，以及可用的 Corepack。Corepack 根据上游 `package.json` 选用 pnpm 11.28.5。运行前阅读上游 [SAFETY.md](./upstream/deepseek-harness/SAFETY.md)。

克隆时递归获取子模块，或在已克隆的仓库根目录运行 `git submodule update --init --recursive`。安装脚本会迁移子模块的本地工作树配置，并以单 worker 和复制模式安装锁文件里的依赖。

```powershell
pwsh -NoProfile -File .\scripts\setup-windows.ps1
$projectRoot = (Get-Location).Path
$env:DSH_HOME = Join-Path $projectRoot '.local/dsh-home'
$env:DSH_AGENTS_HOME = Join-Path $projectRoot '.local/dsh-agents'
Set-Location -LiteralPath (Join-Path $projectRoot 'upstream/deepseek-harness')
$env:DSH_GATE_CONCURRENCY = '1'
corepack pnpm run build
corepack pnpm dsh web --host 127.0.0.1 --port 3080 --no-open
```

用浏览器打开终端打印的本地启动链接。联网运行前，在本机创建 `.local/dsh-home-native/.env`，写入 `DEEPSEEK_API_KEY=你的密钥`。下文的插件启动脚本会读取该文件。

## 导出插件树

在同样设置了 `DSH_HOME` 和 `DSH_AGENTS_HOME` 的 PowerShell 中，从上游源码目录运行。

```powershell
corepack pnpm dsh --profile web --dump-config
```

增加自定义插件后，使用启动所用的同一份 `--patch` 导出配置。下方插件树来自最终工程在 Windows 的实际配置。

## 本机验收

2026-11-22 在本机 WSL Ubuntu 的独立工作目录内验收同一上游提交。pnpm 11.28.5 安装成功，完整源码构建 10 项全部通过，Web 配置已导出。Web 在本地启动后，凭启动链接完成登录，首页、JavaScript 资源和应用清单均返回 HTTP 200。

Windows 原生环境随后在本工程的子模块目录验收通过。依赖与 Git 钩子安装成功，完整构建 10 项通过，Web 配置导出成功。本地登录后，首页、JavaScript 资源和应用清单均返回 HTTP 200。A 项已用真实模型和搜索接口获取三条结果与完整的终端事件链。

## 插件运行

从工程根目录执行。搜索和日志随默认配置加载，压缩与并行研究由参数独立开启。浏览器使用终端打印的启动链接。

```powershell
pwsh -NoProfile -File .\scripts\run-internship.ps1
pwsh -NoProfile -File .\scripts\run-internship.ps1 -Compression
pwsh -NoProfile -File .\scripts\run-internship.ps1 -CompressionStrategy truncate
pwsh -NoProfile -File .\scripts\run-internship.ps1 -Research
pwsh -NoProfile -File .\scripts\run-internship.ps1 -ReviewPlan -Reflect
pwsh -NoProfile -File .\scripts\run-internship.ps1 -Compression -Research -DumpConfig
```

要求明确搜索时，在问题中指定 `custom_search_tool`。要求并行研究时，在问题中指定 `parallel_research`。

省略压缩参数时，`web_fetch` 的正文原样进入会话。用 `-Compression` 或 `-CompressionStrategy deduplicate` 开启连续重复行去重。用 `-CompressionStrategy truncate` 切到首尾截断，最多保留 1,800 个字符，包含省略标记。比较三种模式时，每次启动后新建会话读取同一网页，因为工具结果会写入会话。

可以给以上任一启动命令加上 `-Fixture`，在 Web 新会话发送 `fixture web evidence`，用固定网页测试开关。三种模式依次可看到原始重复正文、重复次数标记、以及中段省略标记。两种压缩生效时，终端的 `compression/applied` 记录会打印策略名和压缩前后字符数。

### DSH Chat 中的 B2 压缩开关

Windows 下双击仓库根目录的 [start-b2-demo.cmd](start-b2-demo.cmd)，启动 DSH 原生 Web，使用已配置的 DeepSeek 模型进行正常对话。在 Chat 的输入框工具栏点选「关闭」「去重」或「截断」，切换会影响当前会话下一次 `web_fetch` 读取。

点「固定任务（12）」进入 B2 评测总览，可查看关闭、连续行去重、首尾截断的严格通过数、平均输入 token、缓存命中率和逐题判分。点问题展开三种策略的实际回答、逐题用量和真实 DSH 运行轨迹。总览沿用两轮已保存的配对实验，截断原配对的关闭组也可在详情核对。点「重跑此题的三种策略」会用 DeepSeek 在同一题上独立执行三种策略，详情随后显示本次结果。复跑前可用 `python experiments/prepare.py` 准备固定输入。离线验收可显式执行 `node scripts/start-b2-web.mjs --fixture`。

同一个启动入口也提供「B3 研究实验」。在 DSH 中可切换「三题对照」「并行轨迹」「人工审纲」和「自动复核」，查看已保存的三组模型实测、逐题回答与引文抽查，以及两个选做功能的事件记录。

```mermaid
flowchart LR
  Web["DSH Web / headless"] --> Loop["原生 Agent loop"]
  Loop --> Tools["ctx.tools"]
  Tools --> Search["A · custom_search_tool"]
  Search --> Provider["ctx.web / DeepSeek Search"]
  Tools --> Post["B2 · tools/post-execute"]
  Post --> Session["原生 tool/result · 持久化与 resume"]
  Tools --> Research["B3 · ctx.tools.register parallel_research"]
  Research --> Plan["Planner · spawn"]
  Plan --> Gate["可选人工审纲 · ctx.userQuestions.ask"]
  Gate --> Workers["三路独立 spawn · tools/pre-execute 限额"]
  Plan -. 默认直接分发 .-> Workers
  Workers -->|structure: summary / sources| Writer["Writer · Markdown 与引用"]
  Writer --> Review["可选 Reviewer · 结构化核验"]
  Review -->|退回一次| Writer
  Review -->|通过| Result["根会话工具结果"]
  Writer -. 默认直接返回 .-> Result
  Loop --> Trace["A · session/event · agent/pre-step · tools/execute"]
```

本机 `--dump-config` 中与课题相关的配置树如下。四个条目均由外部补丁加载。

```text
web profile
├─ dsh-base
│  ├─ web → deepseek-search-api / deepseek-fetch-api
│  ├─ tools、agent-loop、sessions
│  └─ subagents → spawn-in-process
├─ dsh-web-app
├─ internship-search
├─ internship-trace
├─ internship-compression（压缩开关）
└─ internship-research（研究开关）
```

### 人工审纲与报告复核

打开 `-ReviewPlan` 后，Planner 先生成三个标题。Web 会显示待确认的大纲，可选「按此大纲继续」，也可在「其他」中每行输入一个标题，提交三个修改后的标题。提交前没有研究员启动。选「取消研究」结束这次研究。

`-Reflect` 启用 Reviewer。它读研究员的证据清单和草稿，核对论点及引用。程序同时核对 Markdown URL 是否位于证据清单。初审退回时，Writer 根据具体问题改写一次，再由 Reviewer 复核。第二次仍退回时，工具返回未通过的理由。两个启动参数可分别开启，也可一起使用。

受控 Web 演示可在工程根目录运行 `pwsh -NoProfile -File .\scripts\run-internship.ps1 -Fixture -ReviewPlan -Reflect`，新会话输入 `fixture research [fixture-review]`。在大纲「其他」输入三行 `Microsoft`、`Alphabet`、`Amazon AWS` 并提交。测试模型会先输出一份有故意错误且缺少引用的草稿，便于稳定梳理退回过程。实际的 [Web 大纲画面](artifacts/b3-plan-review.png) 和 [同轮事件](artifacts/b3-reviewed-web.trace.jsonl) 可直接查看。

三个研究员是同一进程内彼此隔离的子会话。父工具向每个会话传入自己的标题，通过 `delivery: 'caller'` 收取结构化证据。Writer 只接收摘要和来源列表。详见 [B3 runtime 路径](artifacts/b3-runtime.md)。

## 验证与实验

```powershell
node scripts/check-fixtures.mjs
python experiments/prepare.py
node scripts/run-evaluation.mjs --list
node scripts/run-evaluation.mjs compression-dedup
node scripts/run-evaluation.mjs compression   # 首轮截断基线
node scripts/run-evaluation.mjs compression-three stress-number
node scripts/run-evaluation.mjs research-budget cloud-finance
node scripts/run-evaluation.mjs research-budget drb-17 drb-70
node scripts/run-evaluation.mjs research-native
node scripts/export-results.mjs
```

- [真实问答](artifacts/a-live.json) 与 [完整事件链](artifacts/a-live.trace.jsonl)。
- `artifacts/offline-fixture/` 是脚本化集成测试的输出。它验证工具、事件、恢复与并发，正式模型指标来自 DeepSeek 实际运行。
- 基准输入由固定数据集版本生成。冻结的长文上下文保存在 `.local/`，论文和数据集 ID 记录在实验报告中。
- B2 在工具结果落盘前投影文本，保留原生调用身份与持久化格式。B3 每次启动一个规划者、三个相互隔离的研究者和一个撰写者。研究员各有两次搜索和两次阅读额度，执行前计数。撰写者只接收研究者的摘要和来源，当前阶段不提供工具。单 Agent 复验用执行层相同总上限。
- 原生单 Agent 对照使用原生 `web_search` 和 `web_fetch`，不挂研究编排与限额。报告同时列出它和同额度的两个实验组。[原生对照日志](artifacts/b3-native.trace.jsonl) · [引文核验](artifacts/b3-native-citation-audit.json)

## 交付材料

- [最终浏览器录屏](../dsh-demo.mp4)（约 1 分 48 秒。0:00 看 A 实录，0:16 看 B2 模式切换和两道压力题，0:54 看 B3 实跑，1:21 看正式对照，1:32 看审纲和复核）
- [实验报告](artifacts/experiment-report.md)与[逐题结果](artifacts/experiment-results.json)
- [B2 逐题输入节省量](artifacts/b2-token-savings.png)及[B3 子任务时间线](artifacts/b3-research-timeline.png)
- [云财报复验原始报告](artifacts/b3-cloud-budget.md)、[并行与额度事件](artifacts/b3-cloud-budget.trace.jsonl)和[逐条引文核验](artifacts/b3-budget-citation-audit.json)
- [实习总结](artifacts/实习总结.md)与 [AI 编程工作记录](../WORKFLOW.md)
