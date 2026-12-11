# 入口打印清单 Playwright 验收记录

- 时间：2026-12-11T07:05:11.650Z → 2026-12-11T07:07:11.200Z
- 环境：v22.14.0 / Playwright 1.65.1，视口 768×640，CPU 降速 4×，A4 @page 样式
- 交付地址：http://127.0.0.1:42855
- 预算：首套整场页面按键后 ≤ 1450ms；单入口每次补印 ≤ 220ms
- 结论：**全部通过**（120/120）

## 协议路径：integrated（/，首页点 #open-print 进入）

- 冷开→打印台就绪墙钟：821ms
### 首次整场全印

| 指标 | 实测 | 预算/期望 |
| --- | --- | --- |
| 按键→DOM 页面形成（应用内 performance） | **291.5ms** | ≤ 1450ms |
| 其中字符串/节点解析 / 容器重置+挂载 | 274.5ms / 17.0ms | 记录 |
| Playwright click 墙钟 / 轮询等待 | 2836.0ms / 10.0ms | 记录 |
| 各次进入排版记录数 | 9120 | 9120 |
| 形成 A4 页数 / DOM 纸张 | 50 / 50 | 50 |
| 浏览器保留供重印的已排版记录 | 9120（12 快照） | 9120 |
| 实际 A4 PDF | `tests/results/print-integrated-full.pdf`（2351568B，页对象 50，/Count [8,8,8,8,8,8,2,50]） | 50 页 |

- 修订后 current 版本数组：`[1,0,0,0,0,0,0,0,0,0,0,0]`（gate0=1=B2，其余 0=B1）；状态：已修订 L1 GATE 1 的临时封座：该入口第一席 L1-R01-S001 切换为 CLOSED（封座）；现行批次 B2（修订版本 v1）。其他入口仍沿用原批次；点击「补印所选入口」单独出页。
### 改版后同入口连续三次补印（gate 0 / B2）

| 次 | DOM 形成 ms（预算≤220） | 挂载提交 ms | click 墙钟 ms | 进入排版记录 | 页数 | 保留记录 | 节点池命中 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **188.4** ✅ | 152.7 | 852.0 | 760 | 5 | 9880 | 否 |
| 2 | **11.2** ✅ | 11.2 | 293.0 | 760 | 5 | 9880 | 是 |
| 3 | **11.0** ✅ | 11.0 | 380.0 | 760 | 5 | 9880 | 是 |
- 补印实际 PDF：`tests/results/print-integrated-reprint-b2.pdf`，页对象 5，/Count [5]

### 旧批次重印

- 批次下拉选 v0(B1) → #reprint-batch：mode=archive，batch=B1，形成 11.6ms
- 旧批次 PDF：`tests/results/print-integrated-old-b1.pdf`，页对象 5

### 全场现行批次预览（混合批次）

- current=[1,0,0,0,0,0,0,0,0,0,0,0]；形成 22.0ms；记录 9120；页 50
- 混合批次 PDF：`tests/results/print-integrated-mixed-current.pdf`，页对象 50，/Count [8,8,8,8,8,8,2,50]

### 浏览器归档（供按批次重印的已排版记录）

- `0:0` L1 GATE 1 B1：760 记录 / 5 页 / 首席 OPEN
- `1:0` L1 GATE 2 B1：760 记录 / 4 页 / 首席 OPEN
- `2:0` L1 GATE 3 B1：760 记录 / 4 页 / 首席 OPEN
- `3:0` L1 GATE 4 B1：760 记录 / 4 页 / 首席 OPEN
- `4:0` L1 GATE 5 B1：760 记录 / 4 页 / 首席 OPEN
- `5:0` L1 GATE 6 B1：760 记录 / 4 页 / 首席 OPEN
- `6:0` L2 GATE 7 B1：760 记录 / 5 页 / 首席 OPEN
- `7:0` L2 GATE 8 B1：760 记录 / 4 页 / 首席 OPEN
- `8:0` L2 GATE 9 B1：760 记录 / 4 页 / 首席 OPEN
- `9:0` L2 GATE 10 B1：760 记录 / 4 页 / 首席 OPEN
- `10:0` L2 GATE 11 B1：760 记录 / 4 页 / 首席 OPEN
- `11:0` L2 GATE 12 B1：760 记录 / 4 页 / 首席 OPEN
- `0:1` L1 GATE 1 B2：760 记录 / 5 页 / 首席 CLOSED

## 协议路径：standalone（/print/）

- 冷开→打印台就绪墙钟：497ms
### 首次整场全印

| 指标 | 实测 | 预算/期望 |
| --- | --- | --- |
| 按键→DOM 页面形成（应用内 performance） | **215.6ms** | ≤ 1450ms |
| 其中字符串/节点解析 / 容器重置+挂载 | 200.3ms / 15.3ms | 记录 |
| Playwright click 墙钟 / 轮询等待 | 2230.0ms / 6.0ms | 记录 |
| 各次进入排版记录数 | 9120 | 9120 |
| 形成 A4 页数 / DOM 纸张 | 50 / 50 | 50 |
| 浏览器保留供重印的已排版记录 | 9120（12 快照） | 9120 |
| 实际 A4 PDF | `tests/results/print-standalone-full.pdf`（2359377B，页对象 50，/Count [8,8,8,8,8,8,2,50]） | 50 页 |

- 修订后 current 版本数组：`[1,0,0,0,0,0,0,0,0,0,0,0]`（gate0=1=B2，其余 0=B1）；状态：已修订 L1 GATE 1 的临时封座：该入口第一席 L1-R01-S001 切换为 CLOSED（封座）；现行批次 B2（修订版本 v1）。其他入口仍沿用原批次；点击「补印所选入口」单独出页。
### 改版后同入口连续三次补印（gate 0 / B2）

| 次 | DOM 形成 ms（预算≤220） | 挂载提交 ms | click 墙钟 ms | 进入排版记录 | 页数 | 保留记录 | 节点池命中 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | **169.2** ✅ | 140.0 | 541.0 | 760 | 5 | 9880 | 否 |
| 2 | **12.5** ✅ | 12.5 | 345.0 | 760 | 5 | 9880 | 是 |
| 3 | **9.7** ✅ | 9.7 | 366.0 | 760 | 5 | 9880 | 是 |
- 补印实际 PDF：`tests/results/print-standalone-reprint-b2.pdf`，页对象 5，/Count [5]

### 旧批次重印

- 批次下拉选 v0(B1) → #reprint-batch：mode=archive，batch=B1，形成 9.9ms
- 旧批次 PDF：`tests/results/print-standalone-old-b1.pdf`，页对象 5

### 全场现行批次预览（混合批次）

- current=[1,0,0,0,0,0,0,0,0,0,0,0]；形成 29.0ms；记录 9120；页 50
- 混合批次 PDF：`tests/results/print-standalone-mixed-current.pdf`，页对象 50，/Count [8,8,8,8,8,8,2,50]

### 浏览器归档（供按批次重印的已排版记录）

- `0:0` L1 GATE 1 B1：760 记录 / 5 页 / 首席 OPEN
- `1:0` L1 GATE 2 B1：760 记录 / 4 页 / 首席 OPEN
- `2:0` L1 GATE 3 B1：760 记录 / 4 页 / 首席 OPEN
- `3:0` L1 GATE 4 B1：760 记录 / 4 页 / 首席 OPEN
- `4:0` L1 GATE 5 B1：760 记录 / 4 页 / 首席 OPEN
- `5:0` L1 GATE 6 B1：760 记录 / 4 页 / 首席 OPEN
- `6:0` L2 GATE 7 B1：760 记录 / 5 页 / 首席 OPEN
- `7:0` L2 GATE 8 B1：760 记录 / 4 页 / 首席 OPEN
- `8:0` L2 GATE 9 B1：760 记录 / 4 页 / 首席 OPEN
- `9:0` L2 GATE 10 B1：760 记录 / 4 页 / 首席 OPEN
- `10:0` L2 GATE 11 B1：760 记录 / 4 页 / 首席 OPEN
- `11:0` L2 GATE 12 B1：760 记录 / 4 页 / 首席 OPEN
- `0:1` L1 GATE 1 B2：760 记录 / 5 页 / 首席 CLOSED

## 打印媒体版心探针（独立页面）

- 首次全印形成（应用内）：384.6ms（预算 ≤1450）
- 纸张数 50；打印媒体下 maxH=1066px（版心 ≈1077px）、maxW=748px（≈748px）；溢出 0；非三栏页 0；控件 display=none
- 最高的 5 张：[{"gate":0,"page":1,"h":1066,"w":748,"columns":"3","lines":64},{"gate":0,"page":2,"h":1066,"w":748,"columns":"3","lines":190},{"gate":0,"page":3,"h":1066,"w":748,"columns":"3","lines":190},{"gate":0,"page":4,"h":1066,"w":748,"columns":"3","lines":190},{"gate":0,"page":5,"h":1066,"w":748,"columns":"3","lines":126}]

## 检查项

| 结果 | 检查 | 细节 |
| --- | --- | --- |
| ✅ | integrated 冷开后打印台就绪且入口下拉 12 项 | cold=821ms options=12 |
| ✅ | integrated 独立契约钩子 window.printState 可用 |  |
| ✅ | integrated 首次全印首套页面 DOM 形成按键后 ≤ 1450ms | DOM形成=291.5ms（字符串/解析274.5ms、容器重置+挂载17.0ms） clickWall=2836ms poll=10ms |
| ✅ | integrated 首次全印进入排版 9120 条、形成 50 页 | records=9120 pages=50 dom=50 |
| ✅ | integrated 首次全印后浏览器保留 9120 条已排版记录（12 个 B1 快照） | retained=9120 snapshots=12 issued=true prepared={"records":9120,"ms":292,"gates":[0,1,2,3,4,5,6,7,8,9,10,11]} |
| ✅ | [integrated-full] 覆盖全部 12 个入口 | gates=0,1,2,3,4,5,6,7,8,9,10,11 |
| ✅ | [integrated-full] 记录总数=9120（无缺席/重复/串入口，与样本公式逐条一致） | actual=9120 problems=0  |
| ✅ | [integrated-full] 续页标识（标题+页脚均含入口与批次号、页码连续） | 每页齐备 |
| ✅ | [integrated-full] 页容量上限（首张 65/125、其余 190） | 全部满足 |
| ✅ | [integrated-full] 轮椅 W 与陪同 C 同页且编号正确 | W/C 位置={"0:W":{"page":2,"id":"L1-R04-S005","sheetTitle":"L1 GATE 1 B1 PAGE 2/5"},"0:C":{"page":2,"id":"L1-R04-S006","sheetTitle":"L1 GATE 1 B1 PAGE 2/5"},"6:W":{"page":2,"id":"L2-R07-S005","sheetTitle":"L2 GATE 7 B1 PAGE 2/5"},"6:C":{"page":2,"id":"L2-R07-S006","sheetTitle":"L2 GATE 7 B1 PAGE 2/5"}} |
| ✅ | [integrated-full] 楼层导引档位/面积符合样本（gate0 large≤65、gate6 small≤125） | areas={"0":"large","6":"small"} heights={"0":173.8,"6":110.6} |
| ✅ | integrated 实际打印件 PDF 生成且页数=50 | {"file":"tests/results/print-integrated-full.pdf","bytes":2351568,"pageObjects":50,"pageCountValues":[8,8,8,8,8,8,2,50]} |
| ✅ | integrated 点击一次修订后仅所选入口 current[0]=1（页面批次 B2、首席 CLOSED），其余 11 入口仍为 0（B1） | current=[1,0,0,0,0,0,0,0,0,0,0,0] clickWall=1312ms status="已修订 L1 GATE 1 的临时封座：该入口第一席 L1-R01-S001 切换为 CLOSED（封座）；现行批次 B2（修订版本 v1）。其他入口仍沿用原批次；点击「补印所选入口」单独出页。" |
| ✅ | [integrated-reprint1] 纸面只含入口 0 | sheets=5 gates=0 |
| ✅ | [integrated-reprint1] 记录总数=760（无缺席/重复/串入口，与样本公式逐条一致） | actual=760 problems=0  |
| ✅ | [integrated-reprint1] 续页标识（标题+页脚均含入口与批次号、页码连续） | 每页齐备 |
| ✅ | [integrated-reprint1] 页容量上限（首张 65/125、其余 190） | 全部满足 |
| ✅ | [integrated-reprint1] 轮椅 W 与陪同 C 同页且编号正确 | W/C 位置={"0:W":{"page":2,"id":"L1-R04-S005","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"},"0:C":{"page":2,"id":"L1-R04-S006","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"}} |
| ✅ | [integrated-reprint1] 楼层导引档位/面积符合样本（gate0 large≤65、gate6 small≤125） | areas={"0":"large"} heights={"0":173.8} |
| ✅ | [integrated-reprint2] 纸面只含入口 0 | sheets=5 gates=0 |
| ✅ | [integrated-reprint2] 记录总数=760（无缺席/重复/串入口，与样本公式逐条一致） | actual=760 problems=0  |
| ✅ | [integrated-reprint2] 续页标识（标题+页脚均含入口与批次号、页码连续） | 每页齐备 |
| ✅ | [integrated-reprint2] 页容量上限（首张 65/125、其余 190） | 全部满足 |
| ✅ | [integrated-reprint2] 轮椅 W 与陪同 C 同页且编号正确 | W/C 位置={"0:W":{"page":2,"id":"L1-R04-S005","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"},"0:C":{"page":2,"id":"L1-R04-S006","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"}} |
| ✅ | [integrated-reprint2] 楼层导引档位/面积符合样本（gate0 large≤65、gate6 small≤125） | areas={"0":"large"} heights={"0":173.8} |
| ✅ | [integrated-reprint3] 纸面只含入口 0 | sheets=5 gates=0 |
| ✅ | [integrated-reprint3] 记录总数=760（无缺席/重复/串入口，与样本公式逐条一致） | actual=760 problems=0  |
| ✅ | [integrated-reprint3] 续页标识（标题+页脚均含入口与批次号、页码连续） | 每页齐备 |
| ✅ | [integrated-reprint3] 页容量上限（首张 65/125、其余 190） | 全部满足 |
| ✅ | [integrated-reprint3] 轮椅 W 与陪同 C 同页且编号正确 | W/C 位置={"0:W":{"page":2,"id":"L1-R04-S005","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"},"0:C":{"page":2,"id":"L1-R04-S006","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"}} |
| ✅ | [integrated-reprint3] 楼层导引档位/面积符合样本（gate0 large≤65、gate6 small≤125） | areas={"0":"large"} heights={"0":173.8} |
| ✅ | integrated 第 1 次单入口补印 DOM 页面形成 ≤ 220ms | DOM形成=188.4ms（解析35.7ms、重置+挂载152.7ms，节点池命中=false）wall=852ms |
| ✅ | integrated 第 1 次补印进入排版 760 条 / 5 页 | records=760 pages=5 batch=B2 retained=9880 reused=false |
| ✅ | integrated 第 2 次单入口补印 DOM 页面形成 ≤ 220ms | DOM形成=11.2ms（解析0.0ms、重置+挂载11.2ms，节点池命中=true）wall=293ms |
| ✅ | integrated 第 2 次补印进入排版 760 条 / 5 页 | records=760 pages=5 batch=B2 retained=9880 reused=true |
| ✅ | integrated 第 3 次单入口补印 DOM 页面形成 ≤ 220ms | DOM形成=11.0ms（解析0.0ms、重置+挂载11.0ms，节点池命中=true）wall=380ms |
| ✅ | integrated 第 3 次补印进入排版 760 条 / 5 页 | records=760 pages=5 batch=B2 retained=9880 reused=true |
| ✅ | integrated 三次补印后浏览器保留记录数=9880（首印 9120 + 修订批次 760，旧 B1 仍在） | retained=9880 各次=9880/9880/9880 |
| ✅ | integrated 补印实际 PDF 页数=5 | {"file":"tests/results/print-integrated-reprint-b2.pdf","pageObjects":5,"pageCountValues":[5],"batch":"B2"} |
| ✅ | integrated 按批次号重印 gate0 旧批次 B1（v0）成功且 ≤220ms | {"formedMs":11.600000001490116,"mode":"archive","version":0,"batch":"B1"} |
| ✅ | [integrated-old-b1] 纸面只含入口 0 | sheets=5 gates=0 |
| ✅ | [integrated-old-b1] 记录总数=760（无缺席/重复/串入口，与样本公式逐条一致） | actual=760 problems=0  |
| ✅ | [integrated-old-b1] 续页标识（标题+页脚均含入口与批次号、页码连续） | 每页齐备 |
| ✅ | [integrated-old-b1] 页容量上限（首张 65/125、其余 190） | 全部满足 |
| ✅ | [integrated-old-b1] 轮椅 W 与陪同 C 同页且编号正确 | W/C 位置={"0:W":{"page":2,"id":"L1-R04-S005","sheetTitle":"L1 GATE 1 B1 PAGE 2/5"},"0:C":{"page":2,"id":"L1-R04-S006","sheetTitle":"L1 GATE 1 B1 PAGE 2/5"}} |
| ✅ | [integrated-old-b1] 楼层导引档位/面积符合样本（gate0 large≤65、gate6 small≤125） | areas={"0":"large"} heights={"0":173.8} |
| ✅ | integrated 旧批次 B1 实际 PDF 页数=5 | {"file":"tests/results/print-integrated-old-b1.pdf","pageObjects":5,"pageCountValues":[5]} |
| ✅ | integrated #history「重印首批所选入口」回到 B1 快照 | mode=archive v=0 batch=B1 formed=14.8ms |
| ✅ | integrated 全场现行批次预览 9120 条/50 页，gate0=B2 其余=B1（其他入口沿用原批次） | current=[1,0,0,0,0,0,0,0,0,0,0,0] formed=22.0ms |
| ✅ | [integrated-mixed-current] 覆盖全部 12 个入口 | gates=0,1,2,3,4,5,6,7,8,9,10,11 |
| ✅ | [integrated-mixed-current] 记录总数=9120（无缺席/重复/串入口，与样本公式逐条一致） | actual=9120 problems=0  |
| ✅ | [integrated-mixed-current] 续页标识（标题+页脚均含入口与批次号、页码连续） | 每页齐备 |
| ✅ | [integrated-mixed-current] 页容量上限（首张 65/125、其余 190） | 全部满足 |
| ✅ | [integrated-mixed-current] 轮椅 W 与陪同 C 同页且编号正确 | W/C 位置={"0:W":{"page":2,"id":"L1-R04-S005","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"},"0:C":{"page":2,"id":"L1-R04-S006","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"},"6:W":{"page":2,"id":"L2-R07-S005","sheetTitle":"L2 GATE 7 B1 PAGE 2/5"},"6:C":{"page":2,"id":"L2-R07-S006","sheetTitle":"L2 GATE 7 B1 PAGE 2/5"}} |
| ✅ | [integrated-mixed-current] 楼层导引档位/面积符合样本（gate0 large≤65、gate6 small≤125） | areas={"0":"large","6":"small"} heights={"0":173.8,"6":110.6} |
| ✅ | integrated 混合批次实际 PDF 页数=50 | {"file":"tests/results/print-integrated-mixed-current.pdf","pageObjects":50,"pageCountValues":[8,8,8,8,8,8,2,50]} |
| ✅ | integrated 归档保留 gate0 的 B1(OPEN) 与 B2(CLOSED) 两个快照，其余 11 入口各 B1 | archive=13 gate0=B1(v0,closed=false,760rec) B2(v1,closed=true,760rec) |
| ✅ | integrated 全程无 console error / pageerror | clean |
| ✅ | standalone 冷开后打印台就绪且入口下拉 12 项 | cold=497ms options=12 |
| ✅ | standalone 独立契约钩子 window.printState 可用 |  |
| ✅ | standalone 首次全印首套页面 DOM 形成按键后 ≤ 1450ms | DOM形成=215.6ms（字符串/解析200.3ms、容器重置+挂载15.3ms） clickWall=2230ms poll=6ms |
| ✅ | standalone 首次全印进入排版 9120 条、形成 50 页 | records=9120 pages=50 dom=50 |
| ✅ | standalone 首次全印后浏览器保留 9120 条已排版记录（12 个 B1 快照） | retained=9120 snapshots=12 issued=true prepared={"records":9120,"ms":216,"gates":[0,1,2,3,4,5,6,7,8,9,10,11]} |
| ✅ | [standalone-full] 覆盖全部 12 个入口 | gates=0,1,2,3,4,5,6,7,8,9,10,11 |
| ✅ | [standalone-full] 记录总数=9120（无缺席/重复/串入口，与样本公式逐条一致） | actual=9120 problems=0  |
| ✅ | [standalone-full] 续页标识（标题+页脚均含入口与批次号、页码连续） | 每页齐备 |
| ✅ | [standalone-full] 页容量上限（首张 65/125、其余 190） | 全部满足 |
| ✅ | [standalone-full] 轮椅 W 与陪同 C 同页且编号正确 | W/C 位置={"0:W":{"page":2,"id":"L1-R04-S005","sheetTitle":"L1 GATE 1 B1 PAGE 2/5"},"0:C":{"page":2,"id":"L1-R04-S006","sheetTitle":"L1 GATE 1 B1 PAGE 2/5"},"6:W":{"page":2,"id":"L2-R07-S005","sheetTitle":"L2 GATE 7 B1 PAGE 2/5"},"6:C":{"page":2,"id":"L2-R07-S006","sheetTitle":"L2 GATE 7 B1 PAGE 2/5"}} |
| ✅ | [standalone-full] 楼层导引档位/面积符合样本（gate0 large≤65、gate6 small≤125） | areas={"0":"large","6":"small"} heights={"0":173.8,"6":110.3} |
| ✅ | standalone 实际打印件 PDF 生成且页数=50 | {"file":"tests/results/print-standalone-full.pdf","bytes":2359377,"pageObjects":50,"pageCountValues":[8,8,8,8,8,8,2,50]} |
| ✅ | standalone 点击一次修订后仅所选入口 current[0]=1（页面批次 B2、首席 CLOSED），其余 11 入口仍为 0（B1） | current=[1,0,0,0,0,0,0,0,0,0,0,0] clickWall=717ms status="已修订 L1 GATE 1 的临时封座：该入口第一席 L1-R01-S001 切换为 CLOSED（封座）；现行批次 B2（修订版本 v1）。其他入口仍沿用原批次；点击「补印所选入口」单独出页。" |
| ✅ | [standalone-reprint1] 纸面只含入口 0 | sheets=5 gates=0 |
| ✅ | [standalone-reprint1] 记录总数=760（无缺席/重复/串入口，与样本公式逐条一致） | actual=760 problems=0  |
| ✅ | [standalone-reprint1] 续页标识（标题+页脚均含入口与批次号、页码连续） | 每页齐备 |
| ✅ | [standalone-reprint1] 页容量上限（首张 65/125、其余 190） | 全部满足 |
| ✅ | [standalone-reprint1] 轮椅 W 与陪同 C 同页且编号正确 | W/C 位置={"0:W":{"page":2,"id":"L1-R04-S005","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"},"0:C":{"page":2,"id":"L1-R04-S006","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"}} |
| ✅ | [standalone-reprint1] 楼层导引档位/面积符合样本（gate0 large≤65、gate6 small≤125） | areas={"0":"large"} heights={"0":173.8} |
| ✅ | [standalone-reprint2] 纸面只含入口 0 | sheets=5 gates=0 |
| ✅ | [standalone-reprint2] 记录总数=760（无缺席/重复/串入口，与样本公式逐条一致） | actual=760 problems=0  |
| ✅ | [standalone-reprint2] 续页标识（标题+页脚均含入口与批次号、页码连续） | 每页齐备 |
| ✅ | [standalone-reprint2] 页容量上限（首张 65/125、其余 190） | 全部满足 |
| ✅ | [standalone-reprint2] 轮椅 W 与陪同 C 同页且编号正确 | W/C 位置={"0:W":{"page":2,"id":"L1-R04-S005","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"},"0:C":{"page":2,"id":"L1-R04-S006","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"}} |
| ✅ | [standalone-reprint2] 楼层导引档位/面积符合样本（gate0 large≤65、gate6 small≤125） | areas={"0":"large"} heights={"0":173.8} |
| ✅ | [standalone-reprint3] 纸面只含入口 0 | sheets=5 gates=0 |
| ✅ | [standalone-reprint3] 记录总数=760（无缺席/重复/串入口，与样本公式逐条一致） | actual=760 problems=0  |
| ✅ | [standalone-reprint3] 续页标识（标题+页脚均含入口与批次号、页码连续） | 每页齐备 |
| ✅ | [standalone-reprint3] 页容量上限（首张 65/125、其余 190） | 全部满足 |
| ✅ | [standalone-reprint3] 轮椅 W 与陪同 C 同页且编号正确 | W/C 位置={"0:W":{"page":2,"id":"L1-R04-S005","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"},"0:C":{"page":2,"id":"L1-R04-S006","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"}} |
| ✅ | [standalone-reprint3] 楼层导引档位/面积符合样本（gate0 large≤65、gate6 small≤125） | areas={"0":"large"} heights={"0":173.8} |
| ✅ | standalone 第 1 次单入口补印 DOM 页面形成 ≤ 220ms | DOM形成=169.2ms（解析29.2ms、重置+挂载140.0ms，节点池命中=false）wall=541ms |
| ✅ | standalone 第 1 次补印进入排版 760 条 / 5 页 | records=760 pages=5 batch=B2 retained=9880 reused=false |
| ✅ | standalone 第 2 次单入口补印 DOM 页面形成 ≤ 220ms | DOM形成=12.5ms（解析0.0ms、重置+挂载12.5ms，节点池命中=true）wall=345ms |
| ✅ | standalone 第 2 次补印进入排版 760 条 / 5 页 | records=760 pages=5 batch=B2 retained=9880 reused=true |
| ✅ | standalone 第 3 次单入口补印 DOM 页面形成 ≤ 220ms | DOM形成=9.7ms（解析0.0ms、重置+挂载9.7ms，节点池命中=true）wall=366ms |
| ✅ | standalone 第 3 次补印进入排版 760 条 / 5 页 | records=760 pages=5 batch=B2 retained=9880 reused=true |
| ✅ | standalone 三次补印后浏览器保留记录数=9880（首印 9120 + 修订批次 760，旧 B1 仍在） | retained=9880 各次=9880/9880/9880 |
| ✅ | standalone 补印实际 PDF 页数=5 | {"file":"tests/results/print-standalone-reprint-b2.pdf","pageObjects":5,"pageCountValues":[5],"batch":"B2"} |
| ✅ | standalone 按批次号重印 gate0 旧批次 B1（v0）成功且 ≤220ms | {"formedMs":9.899999998509884,"mode":"archive","version":0,"batch":"B1"} |
| ✅ | [standalone-old-b1] 纸面只含入口 0 | sheets=5 gates=0 |
| ✅ | [standalone-old-b1] 记录总数=760（无缺席/重复/串入口，与样本公式逐条一致） | actual=760 problems=0  |
| ✅ | [standalone-old-b1] 续页标识（标题+页脚均含入口与批次号、页码连续） | 每页齐备 |
| ✅ | [standalone-old-b1] 页容量上限（首张 65/125、其余 190） | 全部满足 |
| ✅ | [standalone-old-b1] 轮椅 W 与陪同 C 同页且编号正确 | W/C 位置={"0:W":{"page":2,"id":"L1-R04-S005","sheetTitle":"L1 GATE 1 B1 PAGE 2/5"},"0:C":{"page":2,"id":"L1-R04-S006","sheetTitle":"L1 GATE 1 B1 PAGE 2/5"}} |
| ✅ | [standalone-old-b1] 楼层导引档位/面积符合样本（gate0 large≤65、gate6 small≤125） | areas={"0":"large"} heights={"0":173.8} |
| ✅ | standalone 旧批次 B1 实际 PDF 页数=5 | {"file":"tests/results/print-standalone-old-b1.pdf","pageObjects":5,"pageCountValues":[5]} |
| ✅ | standalone #history「重印首批所选入口」回到 B1 快照 | mode=archive v=0 batch=B1 formed=12.7ms |
| ✅ | standalone 全场现行批次预览 9120 条/50 页，gate0=B2 其余=B1（其他入口沿用原批次） | current=[1,0,0,0,0,0,0,0,0,0,0,0] formed=29.0ms |
| ✅ | [standalone-mixed-current] 覆盖全部 12 个入口 | gates=0,1,2,3,4,5,6,7,8,9,10,11 |
| ✅ | [standalone-mixed-current] 记录总数=9120（无缺席/重复/串入口，与样本公式逐条一致） | actual=9120 problems=0  |
| ✅ | [standalone-mixed-current] 续页标识（标题+页脚均含入口与批次号、页码连续） | 每页齐备 |
| ✅ | [standalone-mixed-current] 页容量上限（首张 65/125、其余 190） | 全部满足 |
| ✅ | [standalone-mixed-current] 轮椅 W 与陪同 C 同页且编号正确 | W/C 位置={"0:W":{"page":2,"id":"L1-R04-S005","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"},"0:C":{"page":2,"id":"L1-R04-S006","sheetTitle":"L1 GATE 1 B2 PAGE 2/5"},"6:W":{"page":2,"id":"L2-R07-S005","sheetTitle":"L2 GATE 7 B1 PAGE 2/5"},"6:C":{"page":2,"id":"L2-R07-S006","sheetTitle":"L2 GATE 7 B1 PAGE 2/5"}} |
| ✅ | [standalone-mixed-current] 楼层导引档位/面积符合样本（gate0 large≤65、gate6 small≤125） | areas={"0":"large","6":"small"} heights={"0":173.8,"6":110.3} |
| ✅ | standalone 混合批次实际 PDF 页数=50 | {"file":"tests/results/print-standalone-mixed-current.pdf","pageObjects":50,"pageCountValues":[8,8,8,8,8,8,2,50]} |
| ✅ | standalone 归档保留 gate0 的 B1(OPEN) 与 B2(CLOSED) 两个快照，其余 11 入口各 B1 | archive=13 gate0=B1(v0,closed=false,760rec) B2(v1,closed=true,760rec) |
| ✅ | standalone 全程无 console error / pageerror | clean |
| ✅ | print 媒体下控件隐藏（.print-toolbar display:none） | display=none |
| ✅ | print 媒体下 50 张纸均为三栏且尺寸落在 A4 版心（≤1080×752px） | {"count":50,"maxH":1066,"maxW":748,"overflowCount":0,"chromeDisplay":"none","badColumns":0,"worst":[{"gate":0,"page":1,"h":1066,"w":748,"columns":"3","lines":64},{"gate":0,"page":2,"h":1066,"w":748,"columns":"3","lines":190},{"gate":0,"page":3,"h":1066,"w":748,"columns":"3","lines":190},{"gate":0,"p |
| ✅ | 打印媒体探针首次全印形成 ≤1450ms（优化后渲染） | formed=384.6ms |
| ✅ | 打印媒体探针无页面脚本错误 | clean |
