# 入口清单「实际打印件」PDF 文本独立复核（pypdf）

- 复核时间：2026-12-11（本机容器，Node v22.14.0 / Playwright 1.65.1 产出的同一批 `dist` 与 PDF）
- 工具：Python 3.12.10 虚拟环境 `/tmp/pdfvenv` + `pypdf 7.3.1`（`/opt/python-3.12/bin/python3 -m venv`，pip 走清华镜像）
- 对象：`tests/results/print-{integrated,standalone}-{full,reprint-b2,old-b1,mixed-current}.pdf`，由 `tests/print-acceptance.cjs` 的 `page.pdf({ format:'A4', printBackground:true, preferCSSPageSize:true })` 在 768×640 视口、CDP 4× CPU 降速的同一轮协议中生成。
- 说明：Playwright 的 DOM 对账（`docs/print-acceptance-report.md` 的 120/120）核对的是打印源 DOM；本复核直接解析浏览器写出的 PDF 成品文本，是对“按实际打印件核对”的独立第二道检查。

## 1. 逐文件结果（实际命令输出）

| PDF | PDF 页数 | 提取到的唯一座号数 | 标题戳记数 | 控件串泄漏 | gate0 W/C | gate6 W/C |
| --- | --- | --- | --- | --- | --- | --- |
| print-integrated-full.pdf | 50 | 9120 | 50 | 无 | ✅ `L1-R04-S005/006` | ✅ `L2-R07-S005/006` |
| print-integrated-mixed-current.pdf | 50 | 9120 | 50 | 无 | ✅ | ✅ |
| print-integrated-reprint-b2.pdf | 5 | 760 | 5 | 无 | ✅ | 不在该入口（正确） |
| print-integrated-old-b1.pdf | 5 | 760 | 5 | 无 | ✅ | 不在该入口（正确） |
| print-standalone-full.pdf | 50 | 9120 | 50 | 无 | ✅ | ✅ |
| print-standalone-mixed-current.pdf | 50 | 9120 | 50 | 无 | ✅ | ✅ |
| print-standalone-reprint-b2.pdf | 5 | 760 | 5 | 无 | ✅ | 不在该入口（正确） |
| print-standalone-old-b1.pdf | 5 | 760 | 5 | 无 | ✅ | 不在该入口（正确） |

- 标题戳记正则 `L[12] GATE \d+ B\d+ PAGE \d+/\d+` 命中数与 PDF 页数一致；首/尾样例：
  - full：`L1 GATE 1 B1 PAGE 1/5` … `L2 GATE 12 B1 PAGE 4/4`
  - mixed：`L1 GATE 1 B2 PAGE 1/5`（被修订入口）… `L2 GATE 12 B1 PAGE 4/4`（其他入口沿用 B1）
  - reprint-b2：5 张全部 `L1 GATE 1 B2 PAGE p/5`
  - old-b1：5 张全部 `L1 GATE 1 B1 PAGE p/5`
- “控件串泄漏”检查 `准备整场` / `入口打印清单（两层` / `按批次号重印` 均为 False：`@media print` 下操作控件与遥测已隐藏，PDF 只含纸张。

## 2. 封座状态落在打印件上

对 integrated 两份 gate0 PDF 全文计数：

| PDF | `CLOSED` 出现次数 | `OPEN` 出现次数 | 第一席上下文（pypdf 提取，列序可能重排） |
| --- | --- | --- | --- |
| print-integrated-reprint-b2.pdf（修订后补印 B2） | **1** | 759 | `L1-R01-S001 SEAT CLOSED L1-R01-S002 SEAT OPEN L1-R01-S003 SEAT OPEN …` |
| print-integrated-old-b1.pdf（凭批次重印旧 B1） | **0** | 760 | `L1-R01-S001 SEAT OPEN L1-R01-S002 SEAT OPEN …` |

即：修订只把该入口第一席改为封座并出现在 B2 成品上；已发出的 B1 旧批次成品仍保持全部 OPEN，旧批次可凭批次号重印且内容不被后续修订污染。

## 3. 结论

PDF 成品层面与 DOM 对账完全一致：无缺席（9120/760 个唯一座号全部可从 PDF 文本提取）、无重复（唯一数=应到数）、续页标题/页脚标识齐备、W/C 同入口同套页、两个特殊入口导引版面不溢出（探针 maxH=1066px ≤ A4 版心 1077px）、修订 B2 与旧批次 B1 的状态正确分离、其他入口在混合批次 PDF 中仍为 B1。
