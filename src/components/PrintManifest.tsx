import { useEffect, useRef, useState } from 'react';
import '../print/print.css';
import {
  GATE_COUNT,
  FULL_SET_RECORDS,
  PrintManifestStore,
  batchTokenForVersion,
  buildGateRecords,
  gateChineseLabel,
  gateFloor,
  gateLabel,
  printStore,
  type GateLayout,
  type PrintRun,
  type PrintRunMode,
  type PrintStateCompat,
} from '../print/manifest';
import { collectPaperDtos, renderLayouts } from '../print/renderPrint';

/** 题目性能预算（768×640 Chromium + 4× CPU 降速，A4 样式）。 */
export const FULL_PRINT_BUDGET_MS = 1450;
export const GATE_REPRINT_BUDGET_MS = 220;

export interface PrintDeskApi {
  /** 附件契约：{ current, issued, prepared, selected }（含扩展字段）。 */
  printState: () => PrintStateCompat;
  getState: () => PrintStateCompat & { gateLabels: string[] };
  getRuns: () => PrintRun[];
  getLastRun: () => PrintRun | null;
  getArchive: () => ReturnType<PrintManifestStore['archiveSummary']>;
  getSheets: () => Array<Record<string, string>>;
  expectedGateIds: (gate: number) => string[];
  selectGate: (gate: number) => void;
  reviseGate: (gate?: number) => number;
  printAll: () => PrintRun;
  reprintGate: (gate?: number) => PrintRun;
  reprintHistory: (gate?: number) => PrintRun | null;
  reprintBatch: (gate: number, version: number) => PrintRun | null;
  showCurrentAll: () => PrintRun;
}

declare global {
  interface Window {
    __PRINT_DESK__?: PrintDeskApi;
    printState?: () => PrintStateCompat;
  }
}

interface PrintManifestProps {
  /** 独立 /print/ 页模式：不显示返回座席台按钮。 */
  standalone?: boolean;
  onBack?: () => void;
}

interface RunRequest {
  mode: PrintRunMode;
  layouts: GateLayout[];
  gates: number[];
  note: string;
  reusedArchive: boolean;
}

function budgetForMode(mode: PrintRunMode): number | null {
  if (mode === 'full' || mode === 'current-all') return FULL_PRINT_BUDGET_MS;
  return GATE_REPRINT_BUDGET_MS;
}

export default function PrintManifest({ standalone = false, onBack }: PrintManifestProps) {
  const papersRef = useRef<HTMLDivElement | null>(null);
  const [gate, setGate] = useState<number>(printStore.selectedGate);
  const [batchVersion, setBatchVersion] = useState<number | ''>('');
  const [statusText, setStatusText] = useState('就绪：先点「准备整场」生成首套 12 入口 A4 清单；修订后可单入口补印或按批次号重印旧批次。');
  const [statusError, setStatusError] = useState(false);
  const [, setTick] = useState(0);
  const actionsRef = useRef<{
    run: (req: RunRequest) => PrintRun;
    printAll: () => PrintRun;
    revise: () => number;
    reprintGate: (g?: number) => PrintRun;
    reprintHistory: (g?: number) => PrintRun | null;
    reprintBatch: (g: number, v: number) => PrintRun | null;
    showCurrentAll: () => PrintRun;
  } | null>(null);

  // 存储变化（运行记录/归档/修订）驱动遥测面板与批次下拉刷新。
  useEffect(() => printStore.subscribe(() => setTick((t) => t + 1)), []);

  const batchVersions = printStore.archivedVersionsForGate(gate);
  useEffect(() => {
    if (batchVersion === '' || !batchVersions.includes(batchVersion)) {
      setBatchVersion(batchVersions.length ? batchVersions[batchVersions.length - 1] : '');
    }
  }, [gate, batchVersions.length, batchVersion]);

  // 挂载时若已有上次输出（在座席台内切走再切回），从归档快照恢复纸面，不新增运行记录。
  useEffect(() => {
    const container = papersRef.current;
    const last = printStore.getLastRun();
    if (!container || !last || container.children.length > 0) return;
    const layouts = last.gates
      .map((g) => printStore.archivedLayout(g, last.versions[g] ?? printStore.currentVersion[g]))
      .filter((l): l is GateLayout => l !== null);
    if (layouts.length) renderLayouts(container, layouts);
    // 仅在挂载时恢复一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 统一执行：按键时刻起算 → 纸张节点从保留池/首次解析后提交到 #papers（DOM 形成）→ 记运行遥测；
   *  计时终点为节点提交（页面已形成、可被查询/打印），全树布局/绘制由浏览器后续帧与打印管线完成。 */
  const runRequest = (req: RunRequest): PrintRun => {
    const container = papersRef.current;
    if (!container) throw new Error('打印纸面容器 #papers 尚未挂载');
    const rendered = renderLayouts(container, req.layouts);
    const formedMs = rendered.formedMs;
    const versions: Record<number, number> = {};
    const batchTokens: Record<number, string> = {};
    for (const l of req.layouts) {
      versions[l.gate] = l.version;
      batchTokens[l.gate] = l.batchToken;
    }
    const run = printStore.recordRun({
      mode: req.mode,
      gates: req.gates,
      versions,
      batchTokens,
      formedMs,
      buildMs: rendered.buildMs,
      htmlMs: rendered.htmlMs,
      commitMs: rendered.commitMs,
      renderCacheHit: rendered.cacheHit,
      recordsEnteredLayout: rendered.records,
      pagesFormed: rendered.sheets,
      sheetsInDom: rendered.sheets,
      reusedArchive: req.reusedArchive,
      note: req.note,
    });
    const budget = budgetForMode(req.mode);
    const over = budget !== null && formedMs > budget;
    setStatusError(over);
    setStatusText(
      `已形成 ${req.gates.length} 个入口、${run.pagesFormed} 张 A4 页：${req.note}；按键后 DOM 页面形成 ${formedMs.toFixed(1)}ms` +
        `（预算 ${budget ?? '—'}ms${over ? '，已超预算！' : '，达标'}）；本次进入排版 ${run.recordsEnteredLayout} 条记录；` +
        `浏览器保留供重印的已排版记录 ${run.retainedRecordsAfter} 条（${run.archiveSnapshotsAfter} 个入口×批次快照）。`,
    );
    return run;
  };

  const resolveCurrent = (gates: number[]): { layouts: GateLayout[]; reused: boolean } => {
    let reused = true;
    const layouts = gates.map((g) => {
      const v = printStore.currentVersion[g];
      if (!printStore.archivedLayout(g, v)) reused = false;
      return printStore.obtainLayout(g, v);
    });
    return { layouts, reused };
  };

  const handlePrintAll = (): PrintRun => {
    const existed = Array.from({ length: GATE_COUNT }, (_, g) =>
      printStore.archivedLayout(g, printStore.currentVersion[g]) !== null,
    );
    const layouts = printStore.issueFullSet();
    return runRequest({
      mode: 'full',
      layouts,
      gates: layouts.map((l) => l.gate),
      note: `首次整场全印 ${GATE_COUNT} 个入口（每层 6 入口）`,
      reusedArchive: existed.every(Boolean),
    });
  };

  const handleRevise = (): number => {
    const v = printStore.reviseSelected();
    const closed = v % 2 === 1;
    const firstId = `${gateFloor(gate) === 0 ? 'L1' : 'L2'}-R01-S001`;
    setStatusError(false);
    setStatusText(
      `已修订 ${gateLabel(gate)} 的临时封座：该入口第一席 ${firstId} ` +
        `切换为 ${closed ? 'CLOSED（封座）' : 'OPEN（开放）'}；现行批次 ${batchTokenForVersion(v)}（修订版本 v${v}）。` +
        `其他入口仍沿用原批次；点击「补印所选入口」单独出页。`,
    );
    return v;
  };

  const handleReprintGate = (g: number = gate): PrintRun => {
    printStore.setSelectedGate(g);
    setGate(g);
    const v = printStore.currentVersion[g];
    const existed = printStore.archivedLayout(g, v) !== null;
    const layout = printStore.obtainLayout(g, v);
    return runRequest({
      mode: 'gate',
      layouts: [layout],
      gates: [g],
      note: `单独补印 ${gateLabel(g)} 现行批次 ${layout.batchToken}（第一席 ${layout.firstSeatClosed ? 'CLOSED' : 'OPEN'}）`,
      reusedArchive: existed,
    });
  };

  const handleReprintHistory = (g: number = gate): PrintRun | null => {
    printStore.setSelectedGate(g);
    setGate(g);
    const layout = printStore.earliestArchivedLayout(g);
    if (!layout) {
      setStatusError(true);
      setStatusText(`${gateLabel(g)} 还没有已发出的批次：请先点击「准备整场」完成首次全印。`);
      return null;
    }
    return runRequest({
      mode: 'archive',
      layouts: [layout],
      gates: [g],
      note: `凭首批批次号重印 ${gateLabel(g)} ${layout.batchToken}（旧批次快照，第一席 ${layout.firstSeatClosed ? 'CLOSED' : 'OPEN'}）`,
      reusedArchive: true,
    });
  };

  const handleReprintBatch = (g: number, v: number): PrintRun | null => {
    printStore.setSelectedGate(g);
    setGate(g);
    const layout = printStore.archivedLayout(g, v);
    if (!layout) {
      setStatusError(true);
      setStatusText(`归档中找不到 ${gateLabel(g)} 的批次 ${batchTokenForVersion(v)}（v${v}），请先全印或补印该批次。`);
      return null;
    }
    return runRequest({
      mode: 'archive',
      layouts: [layout],
      gates: [g],
      note: `凭批次号重印 ${gateLabel(g)} ${layout.batchToken}（v${v} 归档快照）`,
      reusedArchive: true,
    });
  };

  const handleShowCurrentAll = (): PrintRun => {
    const { layouts, reused } = resolveCurrent(Array.from({ length: GATE_COUNT }, (_, i) => i));
    const mixed = layouts
      .map((l) => `${l.gate}:${l.batchToken}`)
      .filter((v, i, a) => a.indexOf(v) === i);
    return runRequest({
      mode: 'current-all',
      layouts,
      gates: layouts.map((l) => l.gate),
      note: `预览全场现行批次（混合批次：${mixed.join('、')}）`,
      reusedArchive: reused,
    });
  };

  // 供 window.__PRINT_DESK__ 调用（验收脚本/控制台），始终走与按钮完全相同的路径。
  actionsRef.current = {
    run: runRequest,
    printAll: handlePrintAll,
    revise: handleRevise,
    reprintGate: handleReprintGate,
    reprintHistory: handleReprintHistory,
    reprintBatch: handleReprintBatch,
    showCurrentAll: handleShowCurrentAll,
  };

  useEffect(() => {
    const api: PrintDeskApi = {
      printState: () => printStore.printStateCompat(),
      getState: () => ({
        ...printStore.printStateCompat(),
        gateLabels: Array.from({ length: GATE_COUNT }, (_, g) => gateLabel(g)),
      }),
      getRuns: () => [...printStore.runs],
      getLastRun: () => printStore.getLastRun(),
      getArchive: () => printStore.archiveSummary(),
      getSheets: () => (papersRef.current ? collectPaperDtos(papersRef.current) : []),
      expectedGateIds: (g) => buildGateRecords(g).map((r) => r.id),
      selectGate: (g) => {
        printStore.setSelectedGate(g);
        setGate(g);
      },
      reviseGate: (g) => {
        if (g !== undefined) {
          printStore.setSelectedGate(g);
          setGate(g);
        }
        return printStore.reviseSelected();
      },
      printAll: () => actionsRef.current?.printAll() ?? (() => {
        throw new Error('print actions not ready');
      })(),
      reprintGate: (g) => actionsRef.current?.reprintGate(g ?? printStore.selectedGate) ?? (() => {
        throw new Error('print actions not ready');
      })(),
      reprintHistory: (g) => actionsRef.current?.reprintHistory(g ?? printStore.selectedGate) ?? null,
      reprintBatch: (g, v) => actionsRef.current?.reprintBatch(g, v) ?? null,
      showCurrentAll: () => actionsRef.current?.showCurrentAll() ?? (() => {
        throw new Error('print actions not ready');
      })(),
    };
    window.__PRINT_DESK__ = api;
    window.printState = () => printStore.printStateCompat();
    return () => {
      if (window.__PRINT_DESK__ === api) delete window.__PRINT_DESK__;
      if (window.printState) delete window.printState;
    };
  }, []);

  const lastRun = printStore.getLastRun();
  const archive = printStore.archiveSummary();
  const runs = [...printStore.runs].reverse();
  const lastBudget = lastRun ? budgetForMode(lastRun.mode) : null;
  const lastOver = lastRun && lastBudget !== null && lastRun.formedMs > lastBudget;

  return (
    <div className="print-desk" data-testid="print-desk">
      <header className="print-head print-chrome">
        {onBack ? (
          <button id="back-to-desk" type="button" onClick={onBack}>
            ← 返回座席台
          </button>
        ) : null}
        <div className="print-title-wrap">
          <h1>入口打印清单（两层 · 每层 6 入口 · A4 编页）</h1>
          <span className="print-subtitle">
            引座员只凭楼层 / 入口 / 排号 / 座号辨认；每入口 760 座，全场 {FULL_SET_RECORDS} 座；续页与首页同样印入口和批次号。
          </span>
        </div>
      </header>

      <section className="print-toolbar print-chrome" aria-label="入口清单操作">
        <div className="tool-row">
          <label htmlFor="gate">
            入口
            <select
              id="gate"
              value={String(gate)}
              onChange={(e) => {
                const g = Number(e.target.value);
                setGate(g);
                printStore.setSelectedGate(g);
                setStatusError(false);
                setStatusText(`已选择 ${gateChineseLabel(g)}。`);
              }}
            >
              {Array.from({ length: GATE_COUNT }, (_, g) => (
                <option key={g} value={String(g)}>
                  {gateLabel(g)} · {g < 6 ? '楼下' : '楼上'}入口{(g % 6) + 1}
                </option>
              ))}
            </select>
          </label>

          <label htmlFor="batch-picker">
            已发出批次
            <select
              id="batch-picker"
              value={batchVersion === '' ? '' : String(batchVersion)}
              onChange={(e) => setBatchVersion(e.target.value === '' ? '' : Number(e.target.value))}
            >
              {batchVersions.length === 0 ? (
                <option value="">（暂无归档批次）</option>
              ) : (
                batchVersions.map((v) => {
                  const l = printStore.archivedLayout(gate, v);
                  return (
                    <option key={v} value={String(v)}>
                      {batchTokenForVersion(v)}（v{v}）{l?.firstSeatClosed ? '· 首席 CLOSED' : '· 首席 OPEN'}
                    </option>
                  );
                })
              )}
            </select>
          </label>
          <button
            id="reprint-batch"
            type="button"
            onClick={() => batchVersion !== '' && handleReprintBatch(gate, batchVersion)}
          >
            按批次号重印
          </button>
          <button id="history" type="button" onClick={() => handleReprintHistory()}>
            重印首批所选入口
          </button>
        </div>

        <div className="tool-row">
          <button id="all" type="button" className="btn-primary" onClick={handlePrintAll}>
            准备整场（首次全印 12 入口）
          </button>
          <button id="revision" type="button" className="btn-warn" onClick={handleRevise}>
            修订所选入口（切换第一席封座）
          </button>
          <button id="one" type="button" className="btn-primary" onClick={() => handleReprintGate()}>
            补印所选入口（现行批次）
          </button>
          <button id="show-current-all" type="button" onClick={handleShowCurrentAll}>
            预览全场现行批次
          </button>
          <button id="print-native" type="button" className="btn-print" onClick={() => window.print()}>
            打印 / 另存 PDF（A4）
          </button>
        </div>

        <p id="status" className={statusError ? 'status-error' : ''} role="status" aria-live="polite">
          {statusText}
        </p>
        <p className="print-hint">
          编页：入口 {0}（{gateLabel(0)}）首张≤65 座并预留大面积楼层导引；入口 6（{gateLabel(6)}）首张≤125 座、小面积导引；其余页≤190 座。
          轮椅 W 与陪同 C 始终同页（容量边界自动前移换页）；跨层同号分属不同入口，编号带 L1/L2 前缀不会串页。
          性能预算：首套页面按键后 ≤{FULL_PRINT_BUDGET_MS}ms；单入口每次补印 ≤{GATE_REPRINT_BUDGET_MS}ms（768×640、4× CPU 降速）。
        </p>
      </section>

      <section className="print-telemetry print-chrome" aria-label="排版遥测">
        <div className="telemetry-grid" id="print-telemetry-grid">
          <span className="metric">
            最近运行：<b id="tm-mode">{lastRun ? `${lastRun.seq}# ${lastRun.mode} [${lastRun.gates.join(',')}]` : '—'}</b>
          </span>
          <span className={`metric ${lastOver ? 'over-budget' : ''}`}>
            按键→DOM页面形成：<b id="tm-formed">{lastRun ? `${lastRun.formedMs.toFixed(1)}ms` : '—'}</b>
            {lastBudget !== null ? ` / 预算 ${lastBudget}ms` : ''}
          </span>
          <span className="metric">
            字符串/挂载：<b id="tm-phase">{lastRun ? `${(lastRun.htmlMs ?? 0).toFixed(0)} / ${(lastRun.commitMs ?? 0).toFixed(0)}ms` : '—'}</b>
          </span>
          <span className="metric">
            进入排版记录：<b id="tm-layout-records">{lastRun ? lastRun.recordsEnteredLayout : '—'}</b>
          </span>
          <span className="metric">
            形成 A4 页：<b id="tm-pages">{lastRun ? lastRun.pagesFormed : '—'}</b>
          </span>
          <span className="metric">
            DOM 纸张：<b id="tm-sheets">{lastRun ? lastRun.sheetsInDom : '—'}</b>
          </span>
          <span className="metric">
            浏览器保留供重印记录：<b id="tm-retained">{lastRun ? lastRun.retainedRecordsAfter : printStore.retainedRecords()}</b>
          </span>
          <span className="metric">
            归档快照：<b id="tm-archive">{archive.length}</b>
          </span>
        </div>
        <details open={runs.length <= 2}>
          <summary>各次排版等待 / 记录数 / 保留数（{runs.length} 次运行）</summary>
          <table className="print-run-table" id="print-run-table">
            <thead>
              <tr>
                <th>#</th>
                <th>模式/入口</th>
                <th>DOM形成 ms</th>
                <th>挂载 ms</th>
                <th>进入排版</th>
                <th>页数</th>
                <th>保留记录</th>
                <th>归档快照</th>
                <th>渲染来源</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => {
                const budget = budgetForMode(r.mode);
                const over = budget !== null && r.formedMs > budget;
                return (
                  <tr key={r.seq} className={over ? 'run-over' : ''} data-run-seq={r.seq}>
                    <td>{r.seq}</td>
                    <td>{r.mode} [{r.gates.join(',')}] {Object.values(r.batchTokens).join('/')}</td>
                    <td>{r.formedMs.toFixed(1)}</td>
                    <td>{(r.commitMs ?? r.buildMs).toFixed(1)}</td>
                    <td>{r.recordsEnteredLayout}</td>
                    <td>{r.pagesFormed}</td>
                    <td>{r.retainedRecordsAfter}</td>
                    <td>{r.archiveSnapshotsAfter}</td>
                    <td>{r.renderCacheHit ? '节点池' : r.reusedArchive ? '归档' : '新排'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </details>
        <details>
          <summary>浏览器保留的批次归档（凭批次号重印）</summary>
          <div id="archive-summary" style={{ fontSize: 11.5, lineHeight: 1.7, marginTop: 4 }}>
            {archive.length === 0
              ? '暂无归档。'
              : archive.map((a) => (
                  <span key={a.key} style={{ display: 'inline-block', marginRight: 12 }} data-archive-key={a.key}>
                    {gateLabel(a.gate)} {a.batchToken}（v{a.version}）：{a.recordCount} 记录 / {a.pageCount} 页 / 首席
                    {a.firstSeatClosed ? ' CLOSED' : ' OPEN'}
                  </span>
                ))}
          </div>
        </details>
      </section>

      <div id="papers" ref={papersRef} className="papers" aria-label="入口打印清单 A4 页面" />
    </div>
  );
}
