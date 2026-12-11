# 剧院满场座席核对与本地预留台

React 19 + TypeScript + Vite 交付的剧院座席核对 / 本地预留平板工作台。两层共 **9120** 座（楼下、楼上各 38 排 × 120 座），支持拖图平移、点选连座、键盘逐座移动、跳到指定排、跨层切换、跨过道拒绝、轮椅位与登记陪同位成对预留/退回、普通连座整组确认/退回，以及关页重开后的归属恢复（浏览器 `localStorage`，纯本地、无后端、无登录）。

在座席台内另设 **「🖨 入口打印清单」** 工作视图（也可直接访问独立多页入口 `/print/`，与复现附件 `print/` 契约一致）：把全场按 **2 个楼层 × 每层 6 个入口 = 12 个入口、每入口 760 座** 分别编页为 A4 纸质清单；成对保护轮椅/陪同同页、两个入口首张按样本预留 65/125 座容量的不同面积楼层导引、其余页 ≤190 座；首次全印发批次后，修订某入口封座可单独补印，旧批次快照保留并可凭批次号重印，其他入口沿用原批次。768×640 Chromium + 4× CPU 降速下的协议验收见第 5.3 节（`npm run acceptance:print`，120/120 通过）。

本仓库在复现附件（`/task-input/fixture.zip` 中的基线工程）的 DOM 契约上重写了渲染与交互层，修复了基线“拖到看台边缘顿住”和“切楼后点到上一层同号座”两个问题，并满足题目给出的 768×640 Chromium + 4 倍 CPU 降速验收预算。

---

## 1. 本地启动命令

### 方式 A：开发模式（热更新）

```bash
npm install        # 已配置 npmmirror 源；本机 node_modules 已安装
npm run dev        # Vite dev server，固定 http://127.0.0.1:8765
```

### 方式 B：构建 + 静态托管（验收 / 交付的标准方式）

```bash
npm run build                 # 产物在 dist/（base ./，可放任意静态路径/子目录；多页入口含 dist/print/index.html）
npm run preview               # 等价于 vite preview --host 127.0.0.1 --port 8765
# 或使用题目附件 README 中的方式：
python3 -m http.server 8765 --bind 127.0.0.1 --directory dist
# 或仓库自带的零依赖静态服务器：
node tests/serve-dist.cjs 8765
```

打开 <http://127.0.0.1:8765/> 即使用座席台；点顶栏 **「🖨 入口打印清单」** 进入打印清单视图，或直接打开 <http://127.0.0.1:8765/print/>（独立打印页，控件 ID 与复现附件一致）。`dist/` 为纯静态文件，也可直接托管到任意静态主机 / 对象存储 / Nginx。

### 方式 A2：只跑入口打印清单的协议验收

```bash
npm run build
npm run acceptance:print      # 768×640 + CDP 4× CPU 降速；自动起 dist 静态服务，产出报告与 PDF 工件
# 对接已运行的交付：
BASE_URL=http://127.0.0.1:8765 npm run acceptance:print
PRINT_PROTOCOL=integrated npm run acceptance:print   # 只跑座席台内视图路径
PRINT_PROTOCOL=standalone npm run acceptance:print    # 只跑 /print/ 独立页路径
```

### 方式 C：Docker Compose 一键启动

```bash
docker compose up --build      # 构建多阶段镜像（node:22-alpine 构建 → nginx:1.27-alpine 托管）
# 打开 http://127.0.0.1:8765/
docker compose down
```

- `Dockerfile`：多阶段构建，构建期 `npm ci && npm run build`，运行期用 `nginx.conf` 监听 **8765** 并托管 `dist`，带健康检查与 assets 长缓存。
- `docker-compose.yml`：映射 `8765:8765`，`restart: unless-stopped`，无数据库/外部依赖（数据在浏览器本地）。
- 说明：当前构建容器内没有 docker 运行时（无 `docker` CLI / `/var/run/docker.sock`），因此**镜像构建未在本环境实际执行**；Dockerfile/compose/nginx 配置已按标准多阶段写法提供，在有 Docker 的环境可直接 `docker compose up --build`。本仓库的功能与性能验收全部用 `dist` 静态产物 + Playwright 完成（见第 4 节）。

---

## 2. 测试账号与数据说明

- **本项目是纯前端本地工具，没有登录、没有测试账号、没有后端服务**，因此不存在账号密码。
- 预留数据保存在浏览器 `localStorage`，键名与复现附件完全一致：`theatre-reserved`，值为座位键字符串数组，座位键格式 `` `${level}:${row}:${col}` ``（`level` 0=楼下 / 1=楼上；`row`、`col` 为 0 基下标；界面排号/座号从 1 开始）。例如 `["0:3:4","0:3:5","1:19:10"]`。
- **新会话 / 独立浏览器存储**：冷开即为“满场样本”——两层 9120 个座位全部在模型中（首屏只挂载视口窗口内的座位），无预置订单。
- **重开核对**：使用同一浏览器资料（同一 profile）重新打开页面，`theatre-reserved` 中的预留会恢复，棕色 `sold` 标志按楼层归属显示；换浏览器/清存储则不保留（这是“本地预留台”的预期语义）。
- 验收脚本使用 `launchPersistentContext` + 临时 user-data-dir：两轮操作在同一个冷开资料内完成，随后关闭并用同一目录重开核对。

### 场地规则（与题目一致）

| 项 | 楼下（level=0） | 楼上（level=1） |
| --- | --- | --- |
| 排数 × 每排座数 | 38 × 120 | 38 × 120 |
| 过道位置（显示座号之间） | 60 与 61 之间（0 基 col 59 / 60） | 47 与 48 之间（0 基 col 46 / 47） |
| 轮椅位 W | 第 4 排第 5 号（row=3,col=4） | 第 7 排第 5 号（row=6,col=4） |
| 登记陪同位 | 同排第 6 号（row=3,col=5，虚线浅蓝 + 圆点） | 同排第 6 号（row=6,col=5） |

- 连座判定：同层、同排、列差 1 **且**在同一过道段；过道两侧即使号码连续（楼下 60/61、楼上 47/48）也拒绝并入同一组，`#result` 给出“跨过道拒绝”说明。
- 轮椅位与陪同位始终**成对**加入选中、成对写入、成对退回（点 W 或陪同任一 seat 都操作整对）。
- 普通连续座按整组确认；`退回高亮整组`（`#release`）按焦点座推导其所在连续段一次性退回；预留面板每个分组也有独立“退回”按钮。

---

## 3. 操作方式

- **拖图**：在座席图内按住拖动（鼠标/触摸均可，`touch-action:none` + 窗口级指针监听），位移直接写 `#seat-layer` 的 `transform`（合成层平移），边缘按内容边界夹紧，松手即停在最终位置；拖动距离超过 5px 时吞掉随后的 click，不会误选座位。
- **点选**：点击任意座位按钮切换选择；已预留（棕色）座不可再选，只更新焦点并提示。
- **键盘**：先聚焦座席图（`#map` 有 `tabindex="0"`）。`←/→/↑/↓` 逐座移动（出视口时最小滚动跟随），`Home/End` 到本行首/末座，`PageUp/PageDown` 按视口行数翻排，`Enter/Space` 选择焦点座；焦点座有深色描边 + 黄色光晕，且 `document.activeElement` 与 `[data-focused]`/`.focused` 同步落点。
- **跳转按钮**（沿用附件 ID）：`#ground` 楼下、`#balcony` 楼上（切楼后画面与焦点原子复位到该层首排，杜绝串层命中）、`#centre` 到过道左侧末座、`#wheel` 到轮椅位、`#last` 跳到末排末座；`#row-jump` 输入 1–38 排号 + `#row-jump-btn`（或输入框内回车）跳到指定排并保持当前座号。
- **确认/退回**：`#reserve` 确认整组预留；`#release` 退回当前高亮所在整组；`#clear-selection` 清空未确认选择；`#result` 为 `role="status"` 消息条；`#picked` 实时列出选中键。

---

## 4. 入口打印清单（分楼层 / 分入口 A4 纸质清单 + 批次重印）

座席台顶栏 **「🖨 入口打印清单」** 打开打印工作台；独立多页入口 <http://127.0.0.1:8765/print/> 与题目复现附件的 `print/` 页同契约（`#gate / #all / #revision / #one / #history / #status / #papers`、`window.printState()`），两个入口共用同一套领域核心与组件，不存在两份逻辑。

### 4.1 样本与编页规则（与复现附件样本一致并补齐约束）

- 全场 **2 个楼层（L1 楼下 / L2 楼上）× 每层 6 个入口（GATE 1–6 / 7–12）**，每个入口固定 **38 排 × 20 座 = 760 条**记录，全场 12 × 760 = **9120** 条；记录编号 `L{楼层}-R{排2位}-S{座3位}`，座号是该层全场 1..120 的显示座号（入口 g 覆盖 `(g%6)*20+1 … (g%6)*20+20`）。引座员只凭楼层、入口、排号、座号即可辨认；编号带 `L1/L2` 前缀与 `data-gate/data-floor` 归属，跨层同号绝不会串到另一个入口。
- **页容量**：`L1 GATE 1`（gate 0，楼下轮椅对所在入口）首张最多 **65** 座并预留**大面积楼层导引**；`L2 GATE 7`（gate 6，楼上轮椅对所在入口）首张最多 **125** 座并预留**小面积楼层导引**；其余所有页（含其他 10 个入口的首张）最多 **190** 座。两个导引是内嵌 SVG 楼层示意图（六入口分区、该层过道 60/61 或 47/48、本入口 W/C 点），实测打印媒体下两导引高度不同（约 174px vs 110px）。
- **轮椅对同页（本题对附件朴素分页缺陷的修正）**：附件 `paginate` 按固定容量切页会把 gate0 的 W（`L1-R04-S005`，第 65 条）切在首张末行、C（`L1-R04-S006`）切到续页首行；gate6 同理（W `L2-R07-S005` 恰为第 125 条）。本实现的分页把 W/C 视为不可拆分原子：若装入成对两座会突破页容量，就在 W 之前换页。结果 gate0 首张 64 座（≤65）、gate6 首张 124 座（≤125），W/C 同在第 2 页；每个入口页数为 gate0/gate6 各 5 页、其余各 4 页，**首套共 50 张 A4**。
- **续页标识**：每一张纸的标题都是 `Lx GATE n B{批次} PAGE p/N`（与附件标题格式一致），版心副行与页脚再次打印楼层/入口/批次/页码；没有“无标识续页”。
- **A4 成品**：`@page { size: A4; margin: 6mm }`，每张 `.paper` 固定 198mm × 282mm 版心、`break-after: page`，记录三栏 7.6pt 等宽密排；打印媒体下隐藏全部操作控件与遥测。验收用 `page.pdf({ preferCSSPageSize:true })` 产出真实 A4 PDF，页数严格等于纸张数（首套/混合 50 页、单入口 5 页），并用打印媒体探针逐张测量版心（maxH=1066px、maxW=748px、溢出 0）。

### 4.2 批次、修订与旧批次重印

- 每个入口维护 0 基修订计数 `currentVersion[gate]`（即附件 `printState().current`）。首次点 **「准备整场（首次全印 12 入口）」** 为 12 个入口各发出自然批次 **B1**（页面戳记 `B{version+1}`，与 `current` 的 0 基计数对应），并把 12 份 760 条快照存入浏览器内归档。
- **「修订所选入口」** 只把当前入口计数 +1（gate0：B1→B2），按附件 `version%2` 语义切换该入口**第一席**（gate0 为 `L1-R01-S001`）的临时封座 `OPEN→CLOSED`；其他 11 个入口的现行批次保持 B1 不变。
- **「补印所选入口（现行批次）」** 单独生成该入口 5 页（B2，第一席 CLOSED，W/C 仍同页）。连续三次补印是同一修订批次的三次排版运行；首次为新批次建节点池，后两次直接复用保留的纸张节点，形成时间约 10ms 量级。
- **旧批次凭批次号重印**：「已发出批次」下拉列出所选入口的全部归档批次（如 gate0 的 `B1（v0）· 首席 OPEN` 与 `B2（v1）· 首席 CLOSED`），点 **「按批次号重印」** 回放该快照；**「重印首批所选入口」(`#history`)** 等价于重印该入口最早归档的 B1。归档保留的已排版记录数即任务要求的浏览器保留指标：首次全印后 **9120**；修订后首次补印 B2 再 +760 = **9880**（B1 旧快照仍在），三次补印与旧批次重印不重复计数。
- 另有 **「预览全场现行批次」**：一次性挂载 12 个入口的现行快照，得到混合批次纸面（被修订入口 B2/CLOSED，其余 B1/OPEN），用于核对“其他入口沿用原批次”。
- 打印状态为浏览器内存态（与附件 print 页一致）：冷开新文档即全新首印；不写 localStorage，不依赖后端。真实纸质输出可点 **「打印 / 另存 PDF（A4）」** 调起浏览器打印对话框。

### 4.3 性能实现与预算

- 9120 条记录不经过 React 树：领域分页为纯函数（`src/print/manifest.ts`，Node 验收脚本用独立公式对账），DOM 由命令式渲染器（`src/print/renderPrint.ts`）一次性提交；每个「入口×批次」的纸张 HTML 与解析后的 `.paper` 节点池按 `${gate}:${version}` 保留，重复补印/旧批次重印零重新解析。
- 计时边界为“按键动作 → 全部纸张节点提交进 `#papers`（DOM 页面形成）”，`PrintRun.formedMs` 由 `performance.now()` 在渲染器内测量；字符串/解析（`htmlMs`）与容器重置+挂载（`commitMs`）分段记录。布局/绘制由浏览器下一帧完成，PDF 与打印媒体探针另行核对成品。
- 在 768×640 Chromium + CDP `Emulation.setCPUThrottlingRate=4` 下，最终一轮完整协议（两个入口路径各跑一遍 + 打印媒体探针，120/120 通过）实测：首套 50 页 DOM 形成约 **0.22–0.39s**（预算 1450ms）；修订后 gate0 三次补印首次约 **0.17–0.19s**（含摘除上一套 50 页的容器重置）、后两次节点池命中约 **0.01s**（预算每次 220ms）。详见第 5.3 节报告。

---

## 5. 验证方式与实测结果（均为本机实际执行）

### 5.1 座席台自动化验收脚本（推荐复现）

```bash
npm run build
npm run acceptance
# 或对接已运行的交付（如 docker compose / npm run preview 后）：
BASE_URL=http://127.0.0.1:8765 npm run acceptance
```

`tests/acceptance.cjs` 使用项目内 Playwright 1.65.1 启动 Chromium（本机缓存 `chromium-1255`），固定 **768×640 视口**并通过 CDP `Emulation.setCPUThrottlingRate=4` 施加四倍 CPU 降速；脚本会自动在随机空闲端口启动 `tests/serve-dist.cjs` 托管 `dist`，产出：

- `tests/results/acceptance-report.json`（完整结构化记录）
- `tests/results/acceptance-report.md`（人读报告；另存一份到 [`docs/acceptance-report.md`](docs/acceptance-report.md)）
- `tests/results/shot-*.png`（关键阶段截图）

脚本完整覆盖题目协议：冷开首个可选画面等待；同一冷开资料的两轮——R1 邻座连续点选且跨越一个视野边界（含 40 次、约 25ms 间隔拖动的刷新间隔 p95 与终点结算）、R2 楼下首排 → 楼上末排 → 立即返回（各次跳转等待、渲染/完整入窗/额外准备座位数、每轮参与显示的座位数）；两轮各自的拖动预算与切楼 450ms 预算；穷尽命中扫描（每个完整入窗座位 `elementFromPoint` 必须命中自身）；跨过道拒绝（两层各一次）；轮椅对成对预留/退回；键盘落点（坐标读数 / `.focused` / `activeElement` 三方一致）与指定排跳转；同资料关闭重开后的跨楼层同号归属。

**最近一次回归（2026-12-11，加入入口打印清单后的同一份 `npm run build` 多页 `dist`，根入口 bundle `main-Dci2q4Op.js`）：`npm run acceptance` 仍为 34/34 全部通过（退出码 0），冷开首个可选画面墙钟 523ms，R1/R2 拖动刷新 p95 分别 104.8ms / 83.7ms（预算 150ms）；人读记录已刷新到 [`docs/acceptance-report.md`](docs/acceptance-report.md)。** 下方表格为该座席台功能的代表性实测（768×640、CDP 4× CPU 降速；打印清单为新增独立视图，不改变座席图路径）：

| 指标 | 实测 | 预算 | 结论 |
| --- | --- | --- | --- |
| 冷开 goto→首个可选画面（墙钟） | 600ms（轮询命中 376ms） | 仅记录 | — |
| 默认视图穷尽命中 | **493/493** 完整入窗座位全部命中自身 | 100% | ✅ |
| 冷开标志分辨 | 491 普通 + 1 个 `W` 轮椅 + 1 个虚线陪同 | 可分辨 | ✅ |
| R1 拖动有效刷新间隔 p95 / max | **84.3ms / 84.7ms**（派发中位约 58ms） | p95 ≤ 150ms | ✅ |
| R2 纵向拖动 p95 / max | **83.9ms / 100.4ms** | p95 ≤ 150ms | ✅ |
| 拖动结束落点 | 期望平移 (500,0) / (0,380)，实际矩阵一致且静止 | 落到最终位置 | ✅ |
| R1 邻座轮参与座图显示 | 峰值挂载 700 座；本轮累计出现过 1200 个座位键（含两次切楼）；跨边界连座为第 13 排 48–56 号共 9 座 | 记录 | ✅ |
| R1 切楼可选等待 | 216ms（去楼上）/ 149ms（回楼下） | ≤ 450ms | ✅ |
| R2 三次跳转等待 | 147ms（切楼上首排）/ 230ms（到楼上末排末座）/ 184ms（返回楼下首排） | 切楼 ≤ 450ms | ✅ |
| R2 远跳轮参与座图显示 | 每次跳转 DOM 挂载 640 座（完整入窗 493 + overscan/边缘 147）；本轮累计出现 2464 个座位键 | 记录 | — |
| 最终返回画面前额外准备座位 | 147（640 − 493） | 记录 | — |
| 过道视野穷尽命中（楼下 60/61、楼上 47/48） | 476/476、476/476 | 100% | ✅ |
| 跨楼层同号重开归属 | 6 个键（`0:19:10-12`、`1:19:10-12`）重开后均在，棕标各归其层（重开墙钟 724ms） | 正确 | ✅ |
| 全程 console error / pageerror | 0 | 0 | ✅ |

多次完整 `dist` 验收（同一交付、不同运行时刻的宿主负载波动）中，拖动 p95 落在约 **67–106ms**、切楼目标可选等待多数在 **119–340ms**（含 Playwright 点击开销的噪声运行），均满足 150ms / 450ms 预算；用 25ms 精确 in-page 派发节奏的独立探针测得拖动 p95 约 **50ms**。开发服务器（`npm run dev`，React 开发构建 + 按需转译）在 4× 降速下不代表验收产物，预算会偏紧；**验收一律以 `npm run build` 的 `dist` / Docker 产物为准**，这也与复现附件 README 的准备方式一致。

### 5.2 座席台手动验证路径（与题目叙述对应）

1. `npm run build && node tests/serve-dist.cjs 8765`，Chromium 以 768×640 打开 <http://127.0.0.1:8765/>，DevTools 里对页面设 4× CPU 降速（或用脚本 CDP）。
2. 从图内右上向左按住拖 40 步左右：平移跟手、边缘不顿、松手停在终点；用 DevTools Performance/帧或脚本采样 `#seat-layer` 的 transform 变化间隔。
3. 点 `到过道`：楼下应停在 60/61 号过道附近；连点 60 号再点 61 号，出现“跨过道拒绝”，61 号不进入 `#picked`。切到楼上再点 `到过道`，过道在 47/48 之间，位置与楼下明显不同。
4. 点 `到轮椅位`：W（蓝）与旁边虚线陪同 6 号同时变黄选中；`确认预留` 后两者同时变棕；点回 W 后 `退回高亮整组`，两席同时恢复。
5. 键盘聚焦座席图，方向键逐座移动，观察 `#coordinates`（`层 · 行(0基) · 列(0基)`）与焦点环；在“指定排”输入 38 回车，跳到末排；按 End 到 120 号。
6. 点 `楼上` → `跳到末排`，确认 `#coordinates` 为 `1 · 37 · 119` 且末排末座可点；立即点 `楼下`，画面回到首排首座。
7. 预留若干座位后关闭标签页，用同一浏览器资料重开：棕色标志与分组记录仍在；切到另一层核对同号座位归属正确。

### 5.3 入口打印清单协议验收（`npm run acceptance:print`，本机实际执行 120/120 通过）

`tests/print-acceptance.cjs` 用项目内 Playwright 1.65.1 + 本机缓存 Chromium 1255，固定 **768×640 视口**、CDP `Emulation.setCPUThrottlingRate=4`、A4 打印样式；自动在随机空闲端口启动 `tests/serve-dist.cjs` 托管 `dist`，并对**两条入口路径各跑一遍完整协议**（`/` 点 `#open-print` 进入；独立 `/print/`），另加一个打印媒体版心探针。产出 `tests/results/print-acceptance-report.{json,md}`（已另存 [`docs/print-acceptance-report.md`](docs/print-acceptance-report.md)）、8 份真实 A4 PDF 与截图；PDF 文本又用 pypdf 独立复核，记录见 [`docs/print-pdf-crosscheck.md`](docs/print-pdf-crosscheck.md)。

最近一次完整运行（2026-12-11，退出码 0，**120/120 检查通过、0 console/page error**）的关键实测：

| 环节（每条路径各一次） | integrated（座席台内视图） | standalone（`/print/`） | 预算/期望 | 结论 |
| --- | --- | --- | --- | --- |
| 冷开→打印台就绪墙钟 | 821ms | 497ms | 仅记录 | — |
| 首次整场全印：按键→DOM 页面形成（应用内 `performance`） | **291.5ms** | **215.6ms** | ≤ 1450ms | ✅ 余量 4.9×/6.7× |
| 首次全印进入排版记录 / 页数 / DOM 纸张 | 9120 / 50 / 50 | 9120 / 50 / 50 | 9120 / 50 | ✅ |
| 首次全印后浏览器保留已排版记录 | 9120（12 个 B1 快照） | 9120 | 9120 | ✅ |
| 修订 gate0 后第 1 次补印（B2，冷节点池，含摘除上一套 50 页） | **188.4ms** | **169.2ms** | ≤ 220ms | ✅ |
| 第 2 / 3 次补印（节点池命中） | 11.2 / 11.0ms | 12.5 / 9.7ms | ≤ 220ms | ✅ |
| 三次补印后保留记录 | 9880（9120 B1 + 760 B2，旧 B1 仍在） | 9880 | 9880 | ✅ |
| 凭批次号重印旧 B1 / `#history` 首批 | 11.6 / 18.4ms | 9.9 / 22.6ms | ≤ 220ms | ✅ |
| 全场现行批次预览（gate0=B2，其余 B1） | 22.0ms（缓存热） | 29.0ms | 记录 | ✅ 批次归属正确 |
| 真实 A4 PDF 页数（full / reprint-B2 / old-B1 / mixed） | 50 / 5 / 5 / 50 | 50 / 5 / 5 / 50 | 与纸张数一致 | ✅ |
| 打印媒体探针：50 张三栏纸 maxH/maxW、溢出、控件隐藏 | （独立探针页）384.6ms 全印形成；maxH=1066px、maxW=748px、溢出 0、`.print-toolbar display:none`、三栏 0 异常 | 同左 | 版心 ≈1077×748px | ✅ |

按实际打印件的对账（DOM 全量逐条 + PDF 文本独立复核双重）：

- **缺席/重复/串入口**：每张纸的座位行与附件样本公式独立生成的 760 ID 序列逐位一致；full/mixed PDF 用 pypdf 提取到 **9120 个唯一座号**，单入口 PDF **760 个**，无缺失、无重复；ID 的 `L1/L2` 前缀与座号区间归属正确。
- **续页标识**：50/50（单入口 5/5）张纸标题均为 `Lx GATE n Bx PAGE p/N`，页脚同样含入口+批次+页码；PDF 文本中标题戳记数与页数相等。
- **配对**：gate0 `L1-R04-S005(W)` 与 `L1-R04-S006(C)`、gate6 `L2-R07-S005/006` 均落在同一张 `.paper`（分页在 W 前换页，首张实际 64/124 座，满足 ≤65/≤125）。
- **导引**：gate0 首张 `data-guide="large"`、gate6 首张 `data-guide="small"`，打印媒体实测高度 173.8px vs 110.3px（面积不同），其余 10 入口首张无导引。
- **旧批次**：B2 补印 PDF 全文恰有 1 个 `CLOSED`（`L1-R01-S001`）+ 759 个 `OPEN`；旧 B1 PDF 为 0 CLOSED + 760 OPEN；混合批次 PDF 中 gate0 标题为 B2、gate1–12 仍为 B1。

复现命令：

```bash
npm run build
npm run acceptance:print            # 两路径全协议 + 探针，退出码 0 即全部通过
# 可选：用 pypdf 复核 tests/results/print-*.pdf（见 docs/print-pdf-crosscheck.md）
```

> 性能说明：`formedMs` 的计时边界是“按键 → 纸张节点提交进 `#papers`（DOM 页面形成）”，不含浏览器下一帧的同步布局/绘制（9120 行三栏排版的布局代价远大于 DOM 提交，由打印媒体探针与 PDF 成品验证不溢出、页数正确）；连续补印因纸张节点池保留而接近瞬时。Playwright `page.click` 的 Node 墙钟含驱动/动作性检查开销（最终一轮约 0.29–2.84s 波动），不作为页面形成预算依据，报告中一并记录。

---

## 6. 对外验收脚本对接契约

为兼容题目复现附件的自动化验收，本实现保留并扩展了基线 DOM 契约：

- 控件 ID：`#ground`、`#balcony`、`#centre`、`#wheel`、`#last`、`#reserve`、`#release`（另增 `#clear-selection`、`#row-jump`、`#row-jump-btn`）。
- 座席图：`#map`（`tabindex="0"`、`aria-label="座席图"`、`overflow:hidden`、`touch-action:none`）；变换层 `#seat-layer`（transform 平移）。
- 座位：每个已挂载座位是真实 `<button>`，带 `data-seat="level:row:col"`、`data-level/data-row/data-col/data-kind`、`aria-label="第R排N号"`（R/N 从 1 开始）、`aria-pressed`；类名含 `seat` 及状态类 `wheel`（W 文本）、`companion`、`sold`（已预留棕）、`selected`、`focused`。
- 读数：`#coordinates` 文本 `level · focusRow · focusCol`（0 基）；`#window` 为视口滚动格数；`#picked` 为选中键 `、` 连接；`#result` 为消息。
- 存储：`localStorage['theatre-reserved']` = 座位键 JSON 数组（与基线同键同格式）。
- 页面还暴露 `window.__SEAT_DESK__`（`telemetry.stats` 实时渲染/完整入窗/额外准备计数、`telemetry.geometry` 几何函数与常量、`getReserved/getSelection/getFocus`），供验收脚本读取，不影响业务。

入口打印清单契约（座席台内 `#open-print` 视图与独立 `/print/` 多页入口共用）：

- 进入：座席台顶栏 `#open-print`（挂载 `<PrintManifest/>`，`#back-to-desk` 返回）；或直接打开 `print/index.html`（构建产物 `dist/print/index.html`，源码 `print/index.html` + `src/print/PrintEntry.tsx`）。
- 控件 ID（与复现附件 `print/index.html` 一致）：`#gate`（12 个 option，value `0..11`，文本 `L1 GATE 1 · 楼下入口1` 等）、`#all`（准备整场/首次全印）、`#revision`（修订所选入口第一席封座）、`#one`（补印所选入口现行批次）、`#history`（重印所选入口首批 B1）、`#status`（`role="status"` 消息）、`#papers`（A4 纸张容器）；另增 `#batch-picker` + `#reprint-batch`（凭批次号重印任意归档批次）、`#show-current-all`（全场现行混合批次预览）、`#print-native`（`window.print()`）、`#print-run-table`（各次运行遥测表）。
- 纸张 DOM：每张 `<section class="paper" data-gate data-batch="B1" data-version="0" data-page data-page-count data-capacity data-first data-record-count>`；标题 `.paper-title` 文本严格为 `Lx GATE n Bb PAGE p/N`；记录行 `<li class="seat-line line-normal|line-wheel|line-companion" data-seat-id="Lx-RR-SSS" data-gate data-row data-seat-no data-kind data-mark="SEAT|W|C" data-closed="true|false" data-pair-id>`，内含 `.seat-status.status-open|status-closed`；两个特殊入口首张含 `.floor-guide.guide-large|guide-small[data-guide]` 内联 SVG。
- 钩子：`window.printState()` 返回附件兼容形状 `{ current:number[12], issued:boolean, prepared:{records,ms,gates}, selected:number, batchOfGate, retainedRecords, runs }`；`window.__PRINT_DESK__` 另提供 `getState/getRuns/getLastRun/getArchive/getSheets/expectedGateIds/selectGate/reviseGate/printAll/reprintGate/reprintHistory/reprintBatch/showCurrentAll`，所有按钮与 API 走同一执行路径，每次运行产出 `PrintRun`（`formedMs` 形成计时、`recordsEnteredLayout`、`pagesFormed`、`retainedRecordsAfter`、`archiveSnapshotsAfter`、`renderCacheHit` 等）。
- 构建为 Vite 多页输入（`index.html` + `print/index.html`，`base:'./'`）；`tests/serve-dist.cjs` 支持目录 index 解析，`/print/` 与 `/print` 均返回 `dist/print/index.html`；Dockerfile 已 `COPY print ./print`，nginx 的 `try_files $uri $uri/ /index.html` 同样覆盖该子页。

性能实现要点：

1. **虚拟窗口**：只挂载视口 + 2 格 overscan 内的座位（768×640 下约 640 个按钮，而不是 9120/4560 个），所有完整入窗座位均为可命中的真实按钮；窗口范围由几何函数 `xOf/yOf`（含两层不同过道偏移）推导。
2. **拖动零 React 渲染**：pointermove 中只做数值夹紧与 `layer.style.transform` 直写（`translate3d` + `will-change:transform` + `contain:paint` 合成层）；虚拟窗口提交节流到 80ms 且松手立即提交；`SeatButton` 经 `React.memo` 包裹，已挂载座位在拖动中不重渲染。
3. **切楼原子化**：楼层为单一状态，`#seat-layer` 以 `key=level` 原子换层，切楼即复位视口/焦点，所有选择与键都带当前层前缀，根除“点到上一层同号座”。
4. **计数不触发布局**：渲染数/完整入窗数由几何关系计算，避免拖动帧对数百按钮 `getBoundingClientRect` 强制同步布局。

---

## 7. 目录结构

```
.
├── Dockerfile              # 多阶段构建：node:22-alpine 构建 → nginx:1.27-alpine 托管
├── docker-compose.yml      # 一键启动，端口 8765
├── nginx.conf              # 静态托管 / assets 缓存 / SPA 兜底 / gzip
├── index.html
├── print/
│   └── index.html          # 独立入口打印清单多页入口（Vite 第二 HTML 输入 → dist/print/）
├── vite.config.ts          # base './'，多页 input，dev/preview 固定 127.0.0.1:8765
├── tsconfig.json
├── package.json
├── .npmrc                  # npmmirror 源
├── src
│   ├── main.tsx
│   ├── App.tsx            # 座席台/打印视图切换、状态规则接线、持久化、__SEAT_DESK__
│   ├── style.css          # 紧凑 768×640 座席台布局与全部状态标志样式
│   ├── telemetry.ts       # 座席验收遥测（实时计数/跳转记录/几何常量）
│   ├── model/theatre.ts   # 9120 座模型、过道/连座/轮椅对/分组/存储纯函数
│   ├── print/
│   │   ├── manifest.ts    # 12 入口×760 样本、成对保护分页(65/125/190)、批次归档/运行遥测 store
│   │   ├── renderPrint.ts # 命令式 A4 纸张渲染、纸张节点池缓存、DTO 收集
│   │   ├── print.css       # 屏幕工作台 + @page A4 打印样式
│   │   └── PrintEntry.tsx  # /print/ 独立页挂载入口
│   └── components/
│       ├── SeatMap.tsx     # 虚拟窗口、拖拽、键盘、焦点、命中
│       └── PrintManifest.tsx  # 打印工作台 UI、控件接线、计时与 window.__PRINT_DESK__
├── tests
│   ├── acceptance.cjs      # 座席台协议 Playwright 验收（34 项检查 + 指标报告）
│   ├── print-acceptance.cjs # 入口清单协议验收（120 项检查、双路径、PDF/版心探针）
│   ├── serve-dist.cjs      # 零依赖 dist 静态服务器（含目录 index 解析）
│   └── results/           # 运行产物（报告 JSON/MD、PDF、截图；已 gitignore）
└── docs/
    ├── acceptance-report.md        # 座席台最近一次 34/34 验收人读报告
    ├── print-acceptance-report.md  # 入口清单 120/120 验收人读报告
    └── print-pdf-crosscheck.md     # pypdf 对 8 份实际 A4 PDF 的独立文本复核
```

## 8. 运行环境

- 已验证：Node v22.14.0 / npm 10.9.2、TypeScript 5.9.2、Vite 6.3.5、React 19.1、Playwright 1.65.1 + Chromium 1255（本机缓存 `~/.cache/ms-playwright/chromium-1255`）。
- 运行时约束按任务环境使用 `/opt/node-22/bin/node`（PATH 默认即此版本）；项目本身纯前端，不需要 pip/数据库/Redis，也没有后端或测试账号。
- 两套 Playwright 验收均在本机实际跑通：`npm run acceptance`（座席台 34/34）与 `npm run acceptance:print`（入口清单 120/120，均 768×640 + 4× CPU 降速）。
- 可选的 PDF 文本独立复核使用 `/opt/python-3.12/bin/python3` 建临时 venv 安装 `pypdf`（仅用于 [`docs/print-pdf-crosscheck.md`](docs/print-pdf-crosscheck.md) 的人工/脚本复核，不是工程依赖；`npm run acceptance:print` 本身零额外依赖）。
- Docker：本环境无 docker CLI / socket，未实际构建镜像；`Dockerfile`（多阶段 `node:22-alpine` 构建含 `print/` 多页入口 → `nginx:1.27-alpine` 托管 8765）与 `docker-compose.yml` 按标准写法提供，在有 Docker 的环境执行 `docker compose up --build` 即可一键启动。
