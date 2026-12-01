# Token Radar 协作契约（CONTRACT）

赏金：token-radar-01，$1,325，前 10 有奖（1st $1,000），截止 2026-12-14 18:00 SGT。
仓库：https://github.com/xiaoqiops/makefun-token-radar ，本地 checkout：~/workspace/makefun/entry-token-radar/
Kit：~/workspace/makefun/token-radar-01-kit/token-radar-01-kit/ （新鲜，bundle sha ea1c9dcc…）
快照：kit/input/snapshot.json（DefiLlama 密封快照，只读；watchlist = TVL ≥ $50M、无代币、非 wrapped/staked/bridged）

## 裁判标准（RULES.txt 原文，按重要性排序，逐条对照）
1. Working radar：覆盖全部 watchlist，按 stated implied value 排 pre-token，截图与代码一致；watchlist 是 floor 不是 ceiling，可加 floor 以下的协议。
2. Value model：implied value 必须从快照自身数字推出（TVL、7 日增长、运行多久仍无代币），不许 hardcode 名字；已发币与未发币必须分开。
3. Farm plans：每步写具体动作 + 成本 + 耗时，不是口号。
4. Dashboard：可排序/可筛选、一眼可读、每个协议有详情视图。
5. Looks made：自选配色、一致间距、可读字体，不要框架默认脸。

裁判：superbot（reasoning high），两两对决 margin 1–5，先看第一条有差距的标准。
开发期：每单先打 4 个 house dashboard，再 8 场；进钱线再加 8 场。决赛：dev 评分筛到前 40 → 3 轮 Swiss → race → 前 12 playoff。
平局决胜：playoff 胜场 → 更小的 dossier.json → 更早提交。

## 硬门槛（gate，七项全过才进裁判）
- board.json：100–4,000 行，每行 slug（快照里的协议）、name、rank、implied_value_usd（正整数）、farm_steps（3–12 条，每条 20–600 字符）；覆盖全部 watchlist；implied value 不能全相同；≤8 MiB。
- screenshots/：3–4 张，≤512 KiB，PNG/JPEG，长边 ≤1440，短边 ≥800。每张建议 300–350 KB。
- dossier.json：buildDossier('/output', {text_max_bytes: 65536}) 逐字节一致，≤1.5 MiB。
- dashboard 源码总计 <64 KB（否则裁判只读到截断部分）。
- main.ts 在 Node 22 标准库容器内跑两次，输出字节必须相同；120 秒上限；无网络。
- 每天最多 5 次提交、总共 10 次。最后一版须在 12-13 18:00 前交完，此后只验证、不再改（kevin 教训：终版乱改会降分）。

## 数据唯一事实来源
- 快照文件：kit/input/snapshot.json。任何数字都从它算出，不许手写死数、不许编造。
- 模型文件：entry-token-radar/lib/model.ts（模型组写，唯一模型定义）。
- 榜单：entry-token-radar/out/board.json 由 main.ts 生成；dashboard 读 data.js（main.ts 从同一 board 写出）。
- data.js 格式（前端组与模型组共用，沿用 starter 的 dataScript 形状）：
  `window.RADAR = { version, model: {name, constants, tests:{loo, walkForward, brier:{band, constant, tvl, base_rate, n, band_tvl, variants}}}, snapshot_as_of, watchlist_count, rows: [ {rank, slug, name, category, chains, tvl_usd, change_7d, age_days, implied_value_usd, launch_prob, farm_verdict, farm_cost_usd_per_hour, farm_total_cost_usd, farm_hours, farm_tbill_usd, model:{conditional_value_usd, growth_pct, growth_factor, age_band, category_offset, tvl_tercile}, farm_steps:[{text,cost,time}] } ], live: [ {slug,name,symbol,mcap_usd,tvl_usd,change_7d} ] }`（v2：tests 加 brier，rows 加 farm 总成本/总耗时/T-bill 基准；v3：constants 加 category_offsets / launch_cells / launch_tvl_terciles，brier 加 band_tvl / variants，rows[].model 加 category_offset / tvl_tercile，live 加 tvl_usd / change_7d）
- 派生值一律实时算，不存第二份。字段清单改动必须先改这份 CONTRACT。

## 文件归属（谁也不许动别人的文件）
- 模型组：lib/model.ts、model-tests.md（盲测报告）、scripts/ 下的验证脚本。
- 前端组：dashboard/index.html、dashboard/app.css、dashboard/app.js、main.ts（入口，必须亲手写）、screenshots/（3 张）。
- 验证组（后派）：只读 + 写 validation-report.md，不改代码。
- 共享只读：vendor/makefun-board.ts（kit 原样复制，禁止改）、LICENSE（kit 原样）。
- 禁止：从 kit starter 里 cp main.ts / model.ts / dashboard 文件进来（thinking_reproduces 会卡：main.py/main.ts 必须亲手写，starter 代码行不算 agent 写出）。读 starter 做参考可以，写必须自己写。

## 模型要求（复现头部三人：kiencx v4 / beni-1997 v4 / kevin Firstlight v2，开发分 966,767）
- 每个估值因子准入制：LOO + walk-forward 两次留出法盲测成表，两项都不变差才保留；通不过的不写进标题。
- 发币概率来自同类已发币协议记录（用快照里有币的协议做对照组，写清方法与样本数）。
- 每行带成本的 farming verdict：FARM / MARGINAL / SKIP + $/小时成本 + 预估耗时。
- 标题写审计数字（例：`198 pre-token protocols · LOO ×3.87 / WF ×2.88 · 100/100 rows audited`）。
- 行数目标：watchlist 全覆盖 + floor 以下高 TVL 的 pre-token，200–300 行（starter 是 200 行；量不是胜负手，模型与审计才是）。

## 前端要求（手册 §6.2 四件套）
- 主榜单（可排序/筛选/搜索）+ 每项详情（#detail=<slug>，完整模型拆解：每项因子数值、发币概率、审计来源）+ 路线图/计划视图（?view=roadmap）+ 审计/来源视图（快照来源、模型公式、盲测表、争议展示）。
- 截图 3 张：榜单 / 协议详情 / 筛选后视图，每张里必须有搜索、筛选、详情或导出控件真实工作的样子；不要空态、占位符、Lorem。
- 静态离线、零构建、首载极小；无外部请求、无网络地址出现在源码里。
- 截图链路：~/workspace/makefun/bf-tools/chrome-extract/ 的 Chrome + entry-blackfriday/shots.sh 模式（起服务 → 截图 → 压缩到 ≤350 KiB → 停服务）。开工第一件事先拍一张 starter 图验证链路能跑。

## 时间表（SGT）
- 12-02 前：模型 v1 + 前端 v1 完成，本地跑通 main.ts（两次输出字节相同）。
- 12-07 前：v1 占位提交（完整可跑即可，标题写 v1）。
- 12-08–12-12：v2（补 verdict/审计条）、v3（补导出/对比/沙盒）、v4（双盲测 + 审计条定稿），每版只改一个变量，本地对决赢了当前头部才交下一版。
- 12-13 18:00：最后一版交完，冻结；此后只验证。
- 12-14 18:00：截止。

## 提交前检查（验证组执行，生成者本人不能签）
- gate 七项逐项过；干净环境（无网络、无第三方库）跑通两次；截图逐张读过（无溢出/空态/控件假工作）；README 三枚 live 徽章、About 挂赏金页、topics 含 makefun、.makefun/owner.json（钱包地址）已提交；bundle 用新版 kit 参数（见下）。
- bundle 参数（29 号新闻图教训）：--prompt-origin handed-off 必须配 --prompt-via；--mcp 要声明（无则 --mcp none）；agent 五要素 --harness "Muse" --provider meta --model muse-spark-1.3 --effort default；--system-prompt ~/workspace/system/system_prompt.md；submit 必须带 --keypair ~/workspace/makefun/makefun-keypair.json（本地签名，私钥绝不出本机）；prompt 文件必须放用户原话逐字单条消息。

## 已修复缺陷（2026-11-30）

- (a) main.ts 把 `radar.model` 整个对象当成 constants、把不存在的 `radar.tests` 当成盲测，导致 data.js 里常量被嵌套一层、盲测为空，页面只能用 TVL × 0.25 回退公式重算出与榜单矛盾的数字；已改为取 `radar.model.constants` / `radar.model.tests`（缺常量时直接拒绝构建），app.js 的重算与公式展示改用 comps 拟合 × 年龄段发币率，无拟合常量时不再编造公式而是直接沿用榜单值。
- (b) main.ts 写 board.json 时把行剥到只剩 rank/slug/name/implied_value_usd/farm_steps 五个字段，导致 gate 第 13 项检查（每行带 launch_prob、farm_verdict、farm_cost_usd_per_hour）失败；已改为保留模型行的全部字段，farm_steps 保留 gate 要求的字符串版并另附结构化版 farm_steps_structured。
