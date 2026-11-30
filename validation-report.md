# Token Radar v1 — 独立验证报告（验证组，不参与构建）

- 验证时间：2026-11-30（SGT，下午）
- 验证对象：`~/workspace/makefun/entry-token-radar/` 的 `out/` 成品（`board.json`、`data.js`、`dossier.json`、dashboard、3 张截图），对照 `~/workspace/makefun/token-radar-01-kit/token-radar-01-kit/RULES.txt` 裁判标准原文、赢家手册 `~/workspace/makefun/winner-playbook.md` §6.2、头部三人审计数字 `~/workspace/makefun/token-radar-recon-20261130.md`
- 方法：只读成品 + 标准 + 审计数字，未看构建过程，未问构建者，未改任何代码文件。本报告是验证组唯一产出。
- 底线先说：**gate 层面全过、可复现性全过；裁判层面第 2 条（价值模型）落后头部一个量级，farm 计划模板化严重。建议：作为占位 v1 提交（是），绝不作为终稿。**

## 逐项结论表

| # | 验证项 | 结论 | 一句话依据 |
|---|---|---|---|
| 1 | 裁判标准逐条对照（RULES.txt 五条） | **PARTIAL** | #1、#4、#5 过；#2 价值误差 ×7.15/×7.52 且增长权重为 0；#3 每步虽有成本+耗时，但 4/6 步全榜相同 |
| 2 | 赢家规律逐条对照（playbook §6.2） | **PARTIAL** | 公式+盲测+全量审计有；标题 Brier 数裁判看不见、farm 每行结论模板化、首载 349 KB |
| 3 | 干净环境验证 | **PASS** | 干净目录两次运行字节相同，且与 shipped `out/` 逐字节相同；`validate-board.mjs` 13/13；无 eval/动态执行、无网络、无环境变量程序 |
| 4 | 本地对决 | **未跑通** | kit CLI 的 `judge` 是众裁投票（需 API key + 已提交），不是裁判 superbot 对决；无 superbot 访问、无头部 dossier 文本；改用裁判五条手工逐条打分（见 §4，非裁判分数） |

---

## 1. 裁判标准逐条对照（RULES.txt “The judge” 五条，按重要性排序）

### 1.1  criterion 1 — Working radar：PASS

- **Watchlist 全覆盖**：`out/board.json` 226 行，`scripts/validate-board.mjs --board out/board.json` 13/13 通过，其中 `watchlist fully covered — 40/40 covered`，`ranks are exactly 1..N`，`implied value does not rise`，`no slug repeats`。独立复核：snapshot 758 协议、watchlist 40，缺失 0。
- **超 watchlist 部分**：186 行在 watchlist 之外（40 + 186 = 226），符合“floor 不是 ceiling”。
- **截图与代码一致（已逐项重算）**：
  - 全部 226 行用公式 `10^(4.0199 + 0.3870·log10 TVL) × launch_prob` 重算，**226/226 与 `board.json` 的 `implied_value_usd` 完全一致**（抽查：`steakhouse-financial` $18,177,206、`gauntlet` $14,651,974、`monarq` $1,095,324 均一致）；`out/data.js` 与 `board.json` 的 implied 值差异 0 行、TVL 差异 0 行。
  - 详情截图（`screenshots/2-detail.jpg`）：Steakhouse Financial，TVL $2,753,981,495、Comps value $47,115,620、launch prob 39%、重算值 $18,177,206、board 值 $18,177,206 “✓ matches”，与 `board.json` rank 1 行逐字一致。
  - 审计视图公式真实：`dashboard/app.js` `impliedOf()`（约 L38–47）用 `data.js` 的 `model.constants`（`comps_intercept` 4.0199、`comps_slope` 0.387）实时重算，无拟合常量时直接沿用榜单值、不编公式；`liveChecks()`（约 L93–112）8 项检查中含 “Page recomputation matches board.json — 226/226 rows match”，三张截图眉头均显示 “8/8 live checks pass”。
  - 筛选截图（`screenshots/3-filtered.jpg`）：Verdict=FARM，显示 “Showing 23 of 226 protocols”，前 5 行 Steakhouse $18.2M / Gauntlet $14.7M / Veda $14.6M / USDD $12.5M / Symbiotic $11.3M，全部与 `board.json` rank 1–5 一致，且全部带 FARM 徽章。
- 小缺口（不影响 PASS）：榜单截图（`screenshots/1-board.jpg`）表格只露出 rank 1 一行（1280×800 视口 + Top Pick 卡片占位），裁判从截图上只能看到 1 行榜单数据；三张截图合计只露出约 6 行。改法见 §5。

### 1.2  criterion 2 — Value model：PARTIAL（本单最大缺口）

满足的部分：

- 公式写成且非 hardcode 名字：`lib/model.ts` 开头注释 + `README.md` 公式 `conditional_usd = 10^(4.0199 + 0.3870·log10 tvl)`，`launch_prob` 为年龄段发币率（Laplace 平滑 + PAVA 单调），`implied = round(conditional × launch_prob)`；系数在运行时由 OLS 拟合得到（comps n=93，中位 mcap/TVL 0.236）；`lib/model.ts` 与 `main.ts` 中 grep 不到任何协议名（steakhouse/gauntlet/veda/morpho/eigenlayer 均 0 命中）。
- 三个输入都有来源：TVL 进 comps 拟合；年龄进 launch_prob（6 个年龄段，n=66/51/125/66/44/38，合计 390）；7 日增长在盲测中被检验过（见下）。
- 已发币与未发币分开：`board.json` 226 行中记录有币（`gecko_id`/`symbol` 非空）的为 **0 行**、有市值的为 0 行；`data.js` 的 `live` 数组另有 24 个已发币协议只作市场价对照，`app.js` 的 live 检查 “Live tokens are kept apart” 通过；详情页审计行写明 “records no token … 不是 proof it has none”，符合 RULES 的措辞要求。

缺口（两条，都是实锤）：

- **（a）误差比头部大 2 倍以上。** 本模型 LOO ×7.15 / WF ×7.52（RMSE 口径，`model-tests.md` §4、`out/data.js` `model.tests.loo[0]`：`loo_times` 7.1511、`wf_times` 7.5181），头部三人（recon 实测）：kiencx ×3.33/×2.53、beni-1997 ×3.62/×2.81、kevin ×2.99/×2.26。按中位绝对误差口径本模型是 ×3.44/×2.02，与对方标题数同量级，但**对方口径无法核实**（dossier 文本拿不到，`model-tests.md` §5 自己也承认），而本方标题（`README.md` 第 1 行）写的是 RMSE 口径 ×7.15/×7.52——裁判按标题数字读，会直接判本模型差约 2.4 倍。误差重尾是部分解释（LOO p90 ×28.16），不是开脱：RMSE 被极端偏离拉大，说明拟合本身对离群协议无能为力。
- **（b）7 日增长权重为 0，与 RULES 第 2 条字面表述冲突。** RULES 原文：“the implied value follows from … its TVL, its seven-day growth and how long it has run”。本模型 `growth_factor = 1`（`lib/model.ts` L863、`board.json` 每行 `model.growth_factor: 1`），增长只改 farm 步骤措辞（`lib/model.ts` L712–717：> +20% 加 “move promptly before new deposits dilute”，< −20% 加 “start with half the size”；全榜仅 16 行触发，10 行涨、6 行跌）。弃用有盲测依据（+增长：LOO ×7.45、WF ×7.93，均差于 base ×7.15/×7.52），且页面诚实写明了这一点（详情页 “growth factor ×1.0000 (no value effect — it failed both blind tests)”），所以不算造假；但**按裁判五条的裁决顺序，第 2 条是第一个可能分胜负的点**，对手若把增长用进了价值（哪怕只作小权重），裁判按 RULES 字面读会判对方更贴合标准。改法见 §5。

### 1.3  criterion 3 — Farm plans：PARTIAL（形式全过，实质模板化）

满足的部分：

- Gate 形式全过：226 行 × 每行 6 步，每步 136–273 字符（gate 要求 3–12 步、20–600 字符），**1356/1356 步都含 `Cost:` 和 `Time:`**（独立复核：缺 Cost/Time 的行数为 0）；每行有 `farm_verdict`（FARM 23 / MARGINAL 45 / SKIP 158）与 `farm_cost_usd_per_hour`。
- 成本/耗时有统一假设并写明：`FARM_ASSUMPTIONS`（gas $2/笔 ×6 笔 = $12，机会成本 5% 年化，资金档按 TVL 分 $250/$150/$100/$50，持有天数按年龄分 60/45/30 天），`README.md` 与 `model-tests.md` §6 均有说明。

缺口（实质性）：

- **6 步中有 4 步全榜逐字相同**：step 1（fresh wallet）226/226 相同、step 3（每周一次 qualifying action）226/226 相同、step 5（claim 前查官网 points 页）226/226 相同、step 6（记 farm log）226/226 相同；step 4 只有 7 种不同文本（持有天数 × 资金档）；**只有 step 2 真正按协议区分**（226 种不同，按类别写动作：vault/lend/stake/LP 等，`usdd` 行 step 2 为 “Lend $150 of USDC on USDD (Tron)”）。裁判逐行读会看到“每行计划 2/3 是套话”。
- **成本数字几乎没有区分度**：`farm_cost_usd_per_hour` 全榜只有 7 个不同值（最常见 $9.6106 占 125 行、$6.3646 占 44 行），`farm_total_cost_usd` 只有 5 个不同值；`farm_hours`/`farm_total_cost_usd` 甚至**没有进 `data.js`**（`dashboard/app.js` grep `farm_total`/`farm_hours` 均为 0 命中），详情页只显示 $/hour，不显示总成本与总耗时。
- **没有 T-bill / 机会成本基准对照**：头部最新标题（recon：kevin 11-30 新版）明确写 “10-step costed farm plans with T-bill benchmarks”，kiencx 的 verdict 带 $/h 场景对照；本方 verdict 是相对排名（FARM = 前 10%、MARGINAL = 接下来 20%，`VERDICT_CUTS`），不承诺每人 payout（诚实，但裁判第 3 条看的是“具体到能执行”，相对排名不加分）。

### 1.4  criterion 4 — Dashboard：PASS

- 可排序：6 个排序键（Implied value / TVL / 7-day change / Age / Launch probability / Farm cost per hour），表头按钮可点、升降序切换（`dashboard/app.js` `SORTS` 约 L67–71、`data-sort` 处理约 L350–354），`index.html` 的 Sort by 下拉与表头联动。
- 可筛选：搜索框（name/slug）+ Category + Verdict + Chain 四个控件（`index.html` controls 区），筛选截图证明 Verdict=FARM 真实过滤出 23 行。
- 详情视图：每个协议 `#detail=<slug>`，含模型拆解（TVL、comps 值、年龄段、launch prob、7 日变化、重算值 vs board 值、verdict + $/hour）与完整 6 步计划（`detailHtml` 约 L157–189）。
- 额外视图：Farm roadmap（`?view=roadmap`，30 天 FARM 路线）、Audit & sources（`?view=audit`，live checks + 快照来源 + 模型公式 + 盲测表 + 年龄段表 + TVL 排序与价值排序差异最大的 5 行）、Live tokens（`?view=live`，24 个已发币对照），另有 Export CSV 与 Copy link 按钮。
- 深链：`#detail=<slug>`、`?view=roadmap/audit/live` 均有。

### 1.5  criterion 5 — Looks made：PASS（小瑕疵）

- 自选配色：深 slate + amber（`dashboard/app.css` L1–13：`--bg #0f141b`、`--accent #f0a832`、单套间距 4/8/12/16/24/32、单 radius 对），无框架、无网络（三个 dashboard 文件 grep `http` 均为 0 命中）；字体 system-ui + 等宽数字，可读。
- 瑕疵（不影响 PASS）：三张截图的眉头行都把 “model comps-x-launch-rate v1” 的 “v1” 单独折到第二行（headline 换行 awkward）；榜单截图首屏表格只露 1 行，首屏信息密度低。

---

## 2. 赢家规律逐条对照（winner-playbook §6.2，8 条）

| §6.2 | 要求 | 结论 | 证据 |
|---|---|---|---|
| 1 | 标题就是审计数字 | **PARTIAL** | `README.md` 第 1 行标题确有审计数字：`226 pre-token protocols · LOO ×7.15 / WF ×7.52 · Brier 0.2113 · 40/40 watchlist covered`。但**Brier 0.2113 裁判看不见**：`out/dossier.json` 的 text（40,707 字节）中 “0.2113”/“brier” 均为 0 命中；`dashboard/app.js` 中 “Brier” 0 命中；三张截图均未出现 Brier。Brier 只在 `lib/model.ts` L548–574（`launch_brier_band` 0.2113，n=390）与 `model-tests.md`/`README.md` 里——这两处都不进 dossier（dossier 只含 `dashboard/` 三文件），裁判读不到。另：实际提交标题不在工作目录中，无法核对提交标题是否与 README 标题一致 |
| 2 | 数据全量 + 逐条可验证 | **PASS** | 226 行全量；审计视图含 live checks 8/8、盲测表、年龄段样本数、TVL 排序 vs 价值排序差异最大的 5 行；`model-tests.md` §8 明写三项局限（截面拟合、误差重尾、发币率是截面代理非 hazard），争议/局限是展示出来的，不是藏起来的 |
| 3 | 模型写成公式且过盲测 | **PARTIAL** | 公式有（`lib/model.ts` 头注释、`README.md`、审计视图 formula 块、详情页重算）；准入规则有（两项盲测都不变差才保留，10 个候选因子成表，9 个被弃用）；LOO + WF 在构建时重跑（`blindTests()`）。缺口：(a) Brier 未进 dashboard 数据流——`main.ts` 只传 `tests: {loo, walkForward}`，`launch_brier_*` 被丢掉；(b) WF 样本小：n=32（2024 年 12 行 + 2025 年 20 行），2023 折因训练仅 17 行被跳过，盲测说服力弱于头部（头部赔率样本 381–442 peers） |
| 4 | 每行有可用结论 | **PARTIAL** | 每行确有 verdict + 6 步成本化计划（见 §1.3 满足部分）。实质缺口同 §1.3：4/6 步全榜相同、$ /hour 仅 7 档、缺 T-bill 基准；与头部 “10-step costed farm plans” 比步骤少且模板化 |
| 5 | 截图 3 张且控件真实工作 | **PASS（带保留）** | 3 张，均为 1280×800 JPEG（gate 要求长边 ≤1440、短边 ≥800）；1-board（110,836 字节）、2-detail（125,020 字节）、3-filtered（94,671 字节），均 ≤512 KiB，dossier 482,871 字节 ≤1.5 MiB；控件真实工作（FARM 过滤出 23 行、详情重算 ✓ matches、搜索/导出/Copy link 按钮可见）。保留两点：(a) 每张 94–125 KB，**远低于 RULES 建议的 300–350 KB/张**，压缩偏重，榜单截图放大后字偏糊；(b) 榜单截图只露 1 行表格（见 §1.1） |
| 6 | 页面结构四件套 + 深链 + 首载小 | **PARTIAL** | 四件套齐：主榜单 + 详情（`#detail=`）+ 路线图（`?view=roadmap`）+ 审计（`?view=audit`），另加 live 视图。首载：dashboard 源码 40,441 字节（<64 KB 上限，dossier text 40,707 字节全量装入，无截断，PASS）；但**首载实际 = index.html 2,776 + app.css 7,928 + app.js 29,737 + data.js 308,437 = 348,878 字节**，与 playbook §6.2.7 的赢家首载（前端 94–280 B、奖杯第 3 名 gzip 后 4,539 字节）不在一个量级。注：token radar 须带 226 行数据，starter 同样写 data.js，结构使然；但 308 KB 的 `data.js` 未压缩/未裁剪字段（每行含全部 farm 步骤文本）仍是可优化点 |
| 7 | 静态离线、零构建 | **PASS** | Node 22 标准库、无网络请求、无构建步骤；dashboard 三文件无 http(s) 地址；`main.ts` 只读 snapshot、只写 /output |
| 8 | 迭代到 v3–v9 再交 | **不适用（v1 现状）** | 当前为 v1（`README.md`、`index.html` 眉头 “TOKEN RADAR · V1”）。按 CONTRACT 时间表，v1 是 12-07 前的占位提交，v2–v4 再迭代——本报告的建议与此一致（见 §5） |

---

## 3. 干净环境验证：PASS

在 `/tmp/clean-radar/`（干净目录，只拷 `main.ts`、`lib/`、`vendor/`、`dashboard/`、`screenshots/`、`scripts/`、`LICENSE`、`README.md`、`CONTRACT.md`、`model-tests.md`，**未带 `out/`**）执行：

```
mkdir -p out1 out2
MAKEFUN_OUTPUT_DIR=out1 node main.ts --input <kit>/input/snapshot.json   # exit 0
MAKEFUN_OUTPUT_DIR=out2 node main.ts --input <kit>/input/snapshot.json   # exit 0
diff -r out1 out2        # 无差异，两次输出字节相同
diff -r out1 <工作目录>/out   # 无差异，与 shipped out/ 逐字节相同
node scripts/validate-board.mjs --board out1/board.json   # 13/13 checks passed
```

- 两次运行输出：`758 protocols, 40 on the watchlist, 226 rows scored (24 live set aside)`，两次完全一致；`board.json` sha256 `05e59226…`、`data.js` `e09820a9…`、`dossier.json` `8a416af2…`，两次相同且与 shipped `out/` 相同——即 **dossier_matches 自洽**（`buildDossier` 从同一输出重建出同一 dossier）。
- Gate 自检：`main.ts` 内置 `boardIssue()` 在写入前自查（watchlist、rank 1–N、单调、farm 步数/长度），坏板拒绝构建；独立脚本 `scripts/validate-board.mjs` 13/13 通过。
- thinking_own_work（代码不跑环境变量里的程序）：
  - 全仓 grep `eval(`、`new Function`、`vm`、`import(`、`child_process`、`execSync`、`spawn`、`fetch(`、`http://`/`https://`：**0 命中**（唯一命中是 `vendor/makefun-board.ts:177` 的类型注解 `import('node:fs').Stats`，不是动态 import）。
  - `process.env` 全仓只有 1 处：`main.ts:38` 的 `process.env.MAKEFUN_OUTPUT_DIR ?? '/output'`——**只是输出目录**，不是程序；无任何从环境变量读代码并执行的路径。
  - import 只有 `node:fs`、`node:path`、`node:url`、`node:crypto`（vendor）与相对路径 `./lib/model.ts`、`./vendor/makefun-board.ts`，标准库 only，无网络。
- 保留说明：本机 Node 为 v24.22.1（非 grader 的 Node 22.23.4），TypeScript 直接运行通过；`main.ts` 无 22 专属语法，降级风险低，但严格意义上的 Node 22 复现未在本机跑过——建议提交前在 Node 22 环境再跑一次两次输出对比（见 §5）。

---

## 4. 本地对决：未跑通 + 手工逐条打分（非裁判分数）

**未跑通的原因（已验证）：**

- `node cli/makefun.mjs judge --help`（kit CLI）：`judge` 命令是**众裁投票**（crowd-ranked bounty 的 blind pairs 投票），用法为 `makefun judge [<slug>] [--submission <id>] --answers 1=A,2=B,... --by human|agent`，需要 API key 与已提交的 submission，**不是用裁判同款模型（superbot）做本地两两对决的工具**；CLI 全文 grep `superbot` 仅出现在 transcript/superbot 会话见证相关说明中，无本地 judge 调用入口。
- 无 superbot 模型访问、无头部三人的 dossier 文本（recon 已确认 `artifact.txt` 404、`source_withheld`，审计数字只来自标题 + board 截图），无法把双方 dossier 喂给同一模型。
- 因此**没有任何本地对决分数**——以下手工打分是按 RULES 五条标准、仅用双方公开审计数字做的逐条比较，供 parent 判断，不冒充裁判 verdict。

**手工逐条对比（我方 vs 头部三人，RULES 顺序，先分胜负的条目决定）：**

| 准则 | 我方 | 头部三人 | 谁赢 / 差距 |
|---|---|---|---|
| 1. Working radar | 40/40，226 行，226/226 重算一致，8/8 live checks | 198 / 198 / 192 行（kevin v2 少 6 行），758 协议全账；开发分同为 96.68%（20 战全胜对 house） | **约平手，我方行数略多、live checks 可见是小优；但榜单截图只露 1 行是小劣** |
| 2. Value model | LOO ×7.15 / WF ×7.52（RMSE）；Brier 0.2113（base rate 0.497，常数对照 0.2500，改进 0.0387）；总额 $806.9M（期望值口径）；增长权重 0 | kiencx ×3.33/×2.53，Brier 0.215；beni ×3.62/×2.81，Brier 0.193（base 0.350，改进 0.0345）；kevin ×2.99/×2.26，Brier 0.240；总额 $888.6M–$1,521.8M；第 1 名三人中有两人是 Steakhouse（与我方同为 Steakhouse $18.18M vs kiencx $68.7M / beni $24.1M，口径不同） | **头部赢，差距大**：标题 miss 数我方约 2.2–2.4 倍差；Brier 一项我方居中（好于 kiencx/kevin，差于 beni），但 Brier 不在准则 2 的主项；总额口径不同不可直接比。按 RULES “先看第一条有差距的标准”，准则 1 平手、准则 2 大差距 → **预测裁判判头部赢，margin 约 3（手工估计，非裁判分数）** |
| 3. Farm plans | 6 步/行，4 步全榜相同，$/h 仅 7 档，无 T-bill 基准 | kevin 新版标题 “10-step costed farm plans with T-bill benchmarks”；kiencx FARM 14 行带 $/h 场景；beni $5k 票场景 | **头部赢**：步数、区分度、基准对照三项都落后 |
| 4. Dashboard | 6 排序键 + 4 筛选 + 详情 + 路线图 + 审计 + live + 导出 | 未见其 dossier，只能从 board 截图看榜单形态；无证据显示其弱于我方 | **无法判定，暂按平手** |
| 5. Looks | 深 slate + amber、单间距体系 | 未见其截图全貌，无法判定 | **无法判定，暂按平手** |

结论：本地对决未跑通；手工对照预测我方对头部三人**输在准则 2（价值模型误差）**，且准则 3 也不占优。不要把 “20 战全胜对 house” 的开发分当成对头部能赢的证据——recon 已说明开发分只是对 house 的 20 战，决赛全部重判。

---

## 5. 最大的 3 个缺口（按对裁判结果的影响排序）

### 缺口 1 — 价值模型误差 ×7.15/×7.52，约为头部的 2.4 倍（准则 2，决定性）
- 证据：`model-tests.md` §4 盲测表 base 行（LOO 0.8544 → ×7.15；WF 0.8761 → ×7.52）；recon 头部表（kiencx ×3.33/×2.53、beni ×3.62/×2.81、kevin ×2.99/×2.26）；`README.md` 第 1 行标题把这两个数写在最前面。
- 怎么改：改 `lib/model.ts` 的拟合（模型组文件），不是改标题措辞。方向：(a) 查重尾来源——LOO p90 误差 ×28.16，试稳健拟合（中位/Huber）或剔除极端 comps 再报告双口径；(b) 试头部可能用的改进——分段拟合（按 TVL 段或类别分段斜率）、更好的对照组筛查（当前 comps n=93，153 个有币无市值被直接排除）；(c) 任何新因子仍须过 LOO+WF 双盲测准入（`model-tests.md` §4 规则不变），通过后才进公式与标题。**不要只改标题口径**（例如改报中位 ×3.44/×2.02）：口径不明时裁判可能按最差口径读，且 `model-tests.md` §5 自己已写明不挑好看的报。
- 附带：增长权重为 0 与 RULES 第 2 条字面冲突——若盲测仍不通过，至少在审计视图与详情页保留现有诚实说明（已做到），并在标题/审计中把 “增长已检验、未通过” 写成可验证的审计行，而不是只在详情页小字里出现。

### 缺口 2 — farm 计划 4/6 步全榜相同，成本只有 7 档（准则 3）
- 证据：`out/board.json` 统计——step 1/3/5/6 各只有 1 种文本（226/226 相同），step 4 只有 7 种，`farm_cost_usd_per_hour` 只有 7 个不同值；`data.js` 未带 `farm_total_cost_usd`/`farm_hours`。
- 怎么改：改 `lib/model.ts` 的 `farmSteps()`（约 L708 起）与 `main.ts` 的 `radarOut` 行映射（把 `farm_total_cost_usd`、`farm_hours` 写进 `data.js`，并在 `dashboard/app.js` 详情页显示总成本/总耗时）。内容上：按类别写不同的动作链（不止 step 2 一句：借贷类写抵押率/清算线、LP 类写区间/无常损失、质押类写解锁期），按 TVL/年龄/增长把持有天数与资金档拉开（现在只有 3 档持有天数 × 4 档资金），并加 T-bill 基准行（例如 “同样资金放 T-bill X 天得 $Y，对比 farming 的期望成本”——kevin 新版标题已有的对照项）。

### 缺口 3 — Brier 0.2113 与盲测数裁判看不见（playbook §6.2.1/§6.2.3）
- 证据：Brier 在 `lib/model.ts` L548–574 已算出（`launch_brier_band` 0.2113），但 `main.ts` 只传 `tests: {loo, walkForward}`，`dashboard/app.js` 的 `auditHtml()` 无 Brier 行，`out/dossier.json` text 中 “0.2113”/“brier” 0 命中，三张截图均无 Brier；LOO/WF 数虽在审计视图里，但三张截图没有一张是审计视图，裁判只读截图+源码时须自己从 `data.js` 逻辑里推——而 `data.js` 本身不进 dossier text。
- 怎么改：(a) `main.ts`：把 `launch_brier_*` 写进 `data.js` 的 `model.tests`；(b) `dashboard/app.js`：`auditHtml()` 加 Brier 行（常数对照 0.2500 → 年龄段 0.2113，n=390），并把盲测表（含 Brier）放进详情页或榜单截图可见处；(c) 截图：把审计视图的关键数字（LOO/WF/Brier/40/40）做到榜单页眉头 strip 或详情页首屏（已部分有：详情页有公式与重算，缺 Brier 一行），不要依赖裁判去翻源码。

### 其他应改（小项，不单列为大缺口）
- 截图：每张 94–125 KB，低于 RULES 建议的 300–350 KB/张——提高 JPEG 质量重拍（`screenshots/` 3 张，`shots.sh` 链路），并把榜单截图改为露出 8–10 行表格（缩小 Top Pick 卡片或截取更长的视口，仍保持 1280×800）；眉头 “model comps-x-launch-rate v1” 换行把 “v1” 孤立在第二行，改 `dashboard/app.js` headline 排版（缩短或允许不断行）。
- 首载：`out/data.js` 308,437 字节——可裁剪字段（例如 farm 步骤文本只在详情页需要时再展开，或去掉重复的 `farm_steps_structured` 冗余）以压首载；dashboard 源码本身 40,441 字节已合规，不动。
- 复现：本机 Node v24.22.1，提交前在 Node 22 环境重跑一次两次输出对比（grader 用 Node 22.23.4）。

---

## 6. 是否建议提交 v1：是（作为占位 v1，不是终稿）

- **是的理由**：gate 七项本地全过（`validate-board.mjs` 13/13、watchlist 40/40、截图与 dossier 尺寸合规）、干净环境两次运行字节相同且与 shipped `out/` 一致、无 thinking_own_work 违规（无 eval/动态执行、无网络、环境变量只作输出目录）、模型诚实（局限与弃用因子都写明了）。按 CONTRACT 时间表，v1 的定位就是 12-07 前的占位提交，占住提交位、拿到开发期 dev 评分反馈，再用 v2–v4 迭代——现在交 v1 消耗 1 次提交额度（每天 ≤5 次、总共 ≤10 次），符合计划。
- **不是终稿的理由**：按 §4 手工对照，当前 v1 对头部三人大概率输在准则 2（价值误差约 2.4 倍）与准则 3（farm 模板化），进不了前 10（第 1 名 $1,000 是赢家通吃结构）。§5 的三个缺口须在 12-13 18:00 冻结前通过 v2–v4 逐个改掉、每版本地复核后再交；不要在终版前夜大改（kevin v9 自己把自己打下去的教训，见 recon）。
- **提交前最后核对**：Node 22 下两次运行对比一次；确认提交标题与 `README.md` 第 1 行审计数字一致（226 / LOO ×7.15 / WF ×7.52 / Brier 0.2113 / 40/40），且标题数字在修复缺口 3 后裁判可见。
