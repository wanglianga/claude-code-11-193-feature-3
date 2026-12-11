#!/usr/bin/env node
/**
 * 入口打印清单 —— 题目协议的 Playwright 验收（与 tests/acceptance.cjs 同一环境约定）：
 *
 *  - 768×640 Chromium + CDP Emulation.setCPUThrottlingRate=4（四倍 CPU 降速）+ A4 打印样式；
 *  - 两个入口路径各跑一遍完整协议：
 *      A) 座席台首页点「🖨 入口打印清单」进入（本题主交付路径）；
 *      B) 独立 /print/ 页（复现附件 print/ 契约：#gate/#all/#revision/#one/#history/#status/#papers）；
 *  - 冷开后首次整场全印：按键 → 首套可打印页面形成 ≤ 1450ms；记录等待、进入排版记录数、页数、
 *    浏览器保留供重印的已排版记录数；
 *  - 修订所选入口（gate 0 = L1 GATE 1，第一席封座）后连续三次「补印所选入口」：
 *    每次页面形成 ≤ 220ms，各 760 条进入排版；
 *  - 按批次号重印旧批次 B1（含 #history 首批重印），核对旧状态；
 *  - 预览全场现行批次，核对被修订入口 B2、其余 11 入口仍 B1；
 *  - 按“实际打印件”核对：枚举 #papers 中每张 A4 .paper 的全部座位行，
 *    与附件样本公式独立生成的期望 ID 序列逐一对账（缺席/重复/串入口），
 *    校验续页标识、页容量上限、W/C 同页、两个导引首张 65/125 容量与不同导引面积；
 *  - 用 page.pdf 产出真实 A4 PDF 工件并统计页数（full=50、单入口=5）。
 *
 * 用法:
 *   node tests/print-acceptance.cjs
 *   BASE_URL=http://127.0.0.1:8765 node tests/print-acceptance.cjs
 *   PRINT_PROTOCOL=integrated node tests/print-acceptance.cjs   # 只跑座席台内路径
 */
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const RESULT_DIR = path.join(ROOT, 'tests', 'results');
fs.mkdirSync(RESULT_DIR, { recursive: true });

const VIEWPORT = { width: 768, height: 640 };
const CPU_RATE = 4;
const FULL_BUDGET_MS = 1450;
const GATE_BUDGET_MS = 220;
const GATE_COUNT = 12;
const SEATS_PER_GATE = 760;
const FULL_RECORDS = GATE_COUNT * SEATS_PER_GATE; // 9120
const FIRST_CAP = { 0: 65, 6: 125 };
const REST_CAP = 190;
const EXPECTED_PAGES_PER_GATE = { 0: 5, 6: 5 };
for (let g = 0; g < GATE_COUNT; g += 1) if (!(g in EXPECTED_PAGES_PER_GATE)) EXPECTED_PAGES_PER_GATE[g] = 4;

const BASE_URL = process.env.BASE_URL || '';
const ONLY_PROTOCOL = process.env.PRINT_PROTOCOL || ''; // '' | 'integrated' | 'standalone'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
    srv.on('error', reject);
  });
}

function startStaticServer(port) {
  const proc = spawn(process.execPath, [path.join(ROOT, 'tests', 'serve-dist.cjs'), String(port)], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('static server start timeout')), 8000);
    proc.stdout.on('data', (d) => {
      if (String(d).includes('[serve-dist]')) {
        clearTimeout(timer);
        resolve(proc);
      }
    });
    proc.stderr.on('data', (d) => process.stderr.write(`[serve-dist] ${d}`));
    proc.on('exit', (code) => reject(new Error(`static server exited ${code}`)));
  });
}

/* ---------- 独立于应用代码的样本参考模型（逐字来自复现附件 print/app.js 公式） ---------- */

function refRecord(gate, index) {
  const floor = gate < 6 ? 0 : 1;
  const col = (gate % 6) * 20 + (index % 20) + 1;
  const row = Math.floor(index / 20) + 1;
  const id = `L${floor + 1}-R${String(row).padStart(2, '0')}-S${String(col).padStart(3, '0')}`;
  let mark = 'SEAT';
  if ((gate === 0 && row === 4) || (gate === 6 && row === 7)) {
    if (col === 5) mark = 'W';
    else if (col === 6) mark = 'C';
  }
  return { id, row, col, mark };
}
const refIds = (gate) => Array.from({ length: SEATS_PER_GATE }, (_, i) => refRecord(gate, i).id);
const W_ID = { 0: 'L1-R04-S005', 6: 'L2-R07-S005' };
const C_ID = { 0: 'L1-R04-S006', 6: 'L2-R07-S006' };
const FIRST_ID = (gate) => `${gate < 6 ? 'L1' : 'L2'}-R01-S001`;

/* ---------- 浏览器内枚举当前 #papers 的全部纸张/记录 ---------- */

async function extractSheets(page) {
  return page.evaluate(() => {
    const papers = Array.from(document.querySelectorAll('#papers .paper'));
    return papers.map((p) => {
      const lines = Array.from(p.querySelectorAll('.seat-line'));
      const guideEl = p.querySelector('.floor-guide');
      const r = p.getBoundingClientRect();
      return {
        gate: Number(p.dataset.gate),
        batch: p.dataset.batch,
        version: Number(p.dataset.version),
        page: Number(p.dataset.page),
        pageCount: Number(p.dataset.pageCount),
        capacity: Number(p.dataset.capacity),
        first: p.dataset.first === 'true',
        recordCountAttr: Number(p.dataset.recordCount),
        title: p.querySelector('.paper-title')?.textContent?.trim() || '',
        sub: p.querySelector('.paper-sub')?.textContent?.trim() || '',
        foot: p.querySelector('.paper-foot')?.textContent?.trim() || '',
        guideArea: guideEl?.dataset.guide ?? null,
        guideHeightPx: guideEl ? Math.round(guideEl.getBoundingClientRect().height * 10) / 10 : 0,
        paperHeightPx: Math.round(r.height * 10) / 10,
        paperWidthPx: Math.round(r.width * 10) / 10,
        lineCount: lines.length,
        lines: lines.map((li) => ({
          id: li.dataset.seatId,
          kind: li.dataset.kind,
          mark: li.dataset.mark,
          closed: li.dataset.closed === 'true',
          pairId: li.dataset.pairId ?? null,
          statusText: li.querySelector('.seat-status')?.textContent?.trim() || '',
        })),
      };
    });
  });
}

function pdfPageCount(buf) {
  const s = buf.toString('latin1');
  const pageObjects = (s.match(/\/Type\s*\/Page(?![sA-Za-z])/g) || []).length;
  const pageCountValues = [...s.matchAll(/\/Count\s+(\d+)/g)].map((m) => Number(m[1]));
  return { pageObjects, pageCountValues };
}

/**
 * 对当前纸张集合做全量对账。opts:
 *  - expectBatches: { [gate]: 'B1'|'B2' } 期望每张纸的批次；
 *  - expectOnlyGate: 若提供，则纸张只应包含该入口；
 *  - expectFirstClosed: 每个入口第一席是否应为 CLOSED（按批次快照）；
 *  - label: 审计标签。
 */
function auditSheets(sheets, opts, check) {
  const { expectBatches = null, expectOnlyGate = null, expectFirstClosed = false, label } = opts;
  const tag = `[${label}]`;
  const fail = (name, detail) => check(`${tag} ${name}`, false, detail);
  const pass = (name, detail) => check(`${tag} ${name}`, true, detail);

  // 1) 纸张总数与入口分布
  const byGate = new Map();
  for (const s of sheets) {
    if (!byGate.has(s.gate)) byGate.set(s.gate, []);
    byGate.get(s.gate).push(s);
  }
  const gatesPresent = [...byGate.keys()].sort((a, b) => a - b);
  if (expectOnlyGate !== null) {
    check(`${tag} 纸面只含入口 ${expectOnlyGate}`, sheets.length > 0 && gatesPresent.length === 1 && gatesPresent[0] === expectOnlyGate,
      `sheets=${sheets.length} gates=${gatesPresent.join(',')}`);
  } else {
    check(`${tag} 覆盖全部 12 个入口`, gatesPresent.length === GATE_COUNT && gatesPresent.every((g) => g >= 0 && g < GATE_COUNT),
      `gates=${gatesPresent.join(',')}`);
  }

  let totalRecords = 0;
  const allProblems = [];
  const pairLocations = {};
  const guideInfo = {};
  const guideHeights = {};

  for (const [gate, gateSheets] of byGate) {
    if (expectOnlyGate !== null && gate !== expectOnlyGate) {
      allProblems.push(`gate ${gate} 不应出现`);
      continue;
    }
    const expectedPages = EXPECTED_PAGES_PER_GATE[gate];
    if (gateSheets.length !== expectedPages) {
      allProblems.push(`gate${gate} 页数 ${gateSheets.length} != 期望 ${expectedPages}`);
    }
    // 页码连续 1..n，pageCount 一致，标题/页脚含入口与批次（续页标识）。
    gateSheets.map((s, idx) => {
      const expectedPageNo = idx + 1;
      const titleRe = new RegExp(`^L${gate < 6 ? 1 : 2} GATE ${gate + 1} (B\\d+) PAGE ${expectedPageNo}/${expectedPages}$`);
      if (!titleRe.test(s.title)) allProblems.push(`gate${gate} 第${expectedPageNo}张标题不符: "${s.title}"`);
      if (s.page !== expectedPageNo || s.pageCount !== expectedPages) {
        allProblems.push(`gate${gate} 第${expectedPageNo}张 data-page=${s.page}/${s.pageCount}`);
      }
      const batch = expectBatches ? expectBatches[gate] : s.batch;
      if (s.batch !== batch) allProblems.push(`gate${gate} 第${expectedPageNo}张批次 ${s.batch} != 期望 ${batch}`);
      if (!s.foot.includes(`L${gate < 6 ? 1 : 2} GATE ${gate + 1}`) || !s.foot.includes(batch) || !s.foot.includes(`PAGE ${expectedPageNo}/${expectedPages}`)) {
        allProblems.push(`gate${gate} 第${expectedPageNo}张页脚续页标识缺失`);
      }
      // 容量上限
      const cap = s.first ? FIRST_CAP[gate] ?? REST_CAP : REST_CAP;
      if (s.capacity !== cap) allProblems.push(`gate${gate} p${expectedPageNo} capacity=${s.capacity} 期望 ${cap}`);
      if (s.lineCount > cap) allProblems.push(`gate${gate} p${expectedPageNo} 记录数 ${s.lineCount} 超容量 ${cap}`);
      if (s.recordCountAttr !== s.lineCount) allProblems.push(`gate${gate} p${expectedPageNo} data-record-count 与行数不符`);
      // 导引（仅两个特殊入口的首张）
      if (s.first) {
        if (gate === 0) {
          guideInfo[0] = s.guideArea;
          guideHeights[0] = s.guideHeightPx;
          if (s.guideArea !== 'large') allProblems.push('gate0 首张缺少 large 楼层导引');
        } else if (gate === 6) {
          guideInfo[6] = s.guideArea;
          guideHeights[6] = s.guideHeightPx;
          if (s.guideArea !== 'small') allProblems.push('gate6 首张缺少 small 楼层导引');
        } else if (s.guideArea) {
          allProblems.push(`gate${gate} 非导引入口首张不应有 guide`);
        }
      } else if (s.guideArea) {
        allProblems.push(`gate${gate} 续页不应有 guide`);
      }
      // 收集 W/C 所在页
      for (const ln of s.lines) {
        if (ln.mark === 'W') pairLocations[`${gate}:W`] = { page: s.page, id: ln.id, sheetTitle: s.title };
        if (ln.mark === 'C') pairLocations[`${gate}:C`] = { page: s.page, id: ln.id, sheetTitle: s.title };
      }
      totalRecords += s.lineCount;
    });

    // 与附件样本公式的期望 ID 序列逐一对账（顺序即排版顺序；同时查缺席/重复/串号）。
    const actualIds = gateSheets.flatMap((s) => s.lines.map((l) => l.id));
    const expected = refIds(gate);
    if (actualIds.length !== expected.length) {
      allProblems.push(`gate${gate} 记录总数 ${actualIds.length} != 760`);
    }
    for (let i = 0; i < Math.min(actualIds.length, expected.length); i += 1) {
      if (actualIds[i] !== expected[i]) {
        allProblems.push(`gate${gate} 顺序第 ${i} 条 ${actualIds[i]} != 期望 ${expected[i]}`);
        break;
      }
    }
    const dup = actualIds.filter((id, i) => actualIds.indexOf(id) !== i);
    if (dup.length) allProblems.push(`gate${gate} 重复 ID ${[...new Set(dup)].slice(0, 5).join(',')}`);
    const missing = expected.filter((id) => !actualIds.includes(id));
    if (missing.length) allProblems.push(`gate${gate} 缺席 ${missing.length} 条，例 ${missing.slice(0, 5).join(',')}`);
    // 第一席状态：每个入口的第一记录是其块内第 1 座（gate g 为 S{g%6*20+1}，仅 gate0 是 S001）。
    const firstLine = gateSheets[0]?.lines[0];
    if (firstLine && firstLine.id !== expected[0]) allProblems.push(`gate${gate} 首条不是 ${expected[0]}: ${firstLine.id}`);
    if (firstLine) {
      const shouldClosed = expectFirstClosed && gate === (opts.revisedGate ?? 0);
      if (firstLine.closed !== shouldClosed) {
        allProblems.push(`gate${gate} 第一席 closed=${firstLine.closed} 期望 ${shouldClosed}`);
      }
      if (firstLine.statusText !== (shouldClosed ? 'CLOSED' : 'OPEN')) {
        allProblems.push(`gate${gate} 第一席状态文本=${firstLine.statusText}`);
      }
    }
  }

  // W/C 同页：只核对本次纸面中实际出现的特殊入口（单入口补印时只有 gate0）。
  for (const g of [0, 6]) {
    if (!byGate.has(g)) continue;
    const w = pairLocations[`${g}:W`];
    const c = pairLocations[`${g}:C`];
    if (!w || !c) allProblems.push(`gate${g} 缺少 W/C 标记 (W=${JSON.stringify(w)} C=${JSON.stringify(c)})`);
    else if (w.page !== c.page) allProblems.push(`gate${g} W 在 p${w.page} 而 C 在 p${c.page}（跨页分裂）`);
    else if (w.id !== W_ID[g] || c.id !== C_ID[g]) allProblems.push(`gate${g} W/C 编号不符 ${w.id}/${c.id}`);
  }

  // 导引面积：两个特殊入口都在时比较高度；只有 gate0 时校验 large 存在即可。
  if (guideInfo[0] !== undefined && guideInfo[0] !== 'large') allProblems.push('gate0 导引档位不是 large');
  if (guideInfo[6] !== undefined && guideInfo[6] !== 'small') allProblems.push('gate6 导引档位不是 small');
  if (guideHeights[0] != null && guideHeights[6] != null && guideHeights[0] <= guideHeights[6] + 8) {
    allProblems.push(`两处导引高度未体现不同面积: gate0=${guideHeights[0]}px gate6=${guideHeights[6]}px`);
  }

  const expectedTotal = expectOnlyGate !== null ? SEATS_PER_GATE : FULL_RECORDS;
  check(`${tag} 记录总数=${expectedTotal}（无缺席/重复/串入口，与样本公式逐条一致）`,
    totalRecords === expectedTotal && allProblems.length === 0,
    `actual=${totalRecords} problems=${allProblems.length} ${allProblems.slice(0, 6).join(' | ')}`);
  check(`${tag} 续页标识（标题+页脚均含入口与批次号、页码连续）`,
    !allProblems.some((p) => /标题|页脚|page|批次/.test(p)),
    allProblems.filter((p) => /标题|页脚|page|批次/.test(p)).slice(0, 4).join(' | ') || '每页齐备');
  check(`${tag} 页容量上限（首张 65/125、其余 190）`,
    !allProblems.some((p) => /容量|超容量/.test(p)),
    allProblems.filter((p) => /容量|超容量/.test(p)).slice(0, 4).join(' | ') || '全部满足');
  const pairProblems = allProblems.filter((p) => /W\/C|缺少 W|跨页|编号不符/.test(p));
  check(`${tag} 轮椅 W 与陪同 C 同页且编号正确`,
    pairProblems.length === 0,
    pairProblems.slice(0, 3).join(' | ') || `W/C 位置=${JSON.stringify(pairLocations)}`);
  const guideProblems = allProblems.filter((p) => /导引|面积/.test(p));
  check(`${tag} 楼层导引档位/面积符合样本（gate0 large≤65、gate6 small≤125）`,
    guideProblems.length === 0,
    guideProblems.slice(0, 3).join(' | ') || `areas=${JSON.stringify(guideInfo)} heights=${JSON.stringify(guideHeights)}`);

  return { totalRecords, problems: allProblems, pairLocations, guideHeights, sheetsCount: sheets.length };
}

async function waitRunSeq(page, prevSeq, timeoutMs = 5000) {
  const t0 = Date.now();
  await page.waitForFunction(
    (prev) => Boolean(window.__PRINT_DESK__ && window.__PRINT_DESK__.getLastRun() && window.__PRINT_DESK__.getLastRun().seq === prev + 1),
    prevSeq,
    { timeout: timeoutMs, polling: 16 },
  );
  return Date.now() - t0;
}

async function runProtocol(browser, base, protocolName, spec, report, check) {
  const pr = {
    name: protocolName,
    entry: spec.url,
    startedAt: new Date().toISOString(),
    timing: {},
    audits: {},
    pdf: {},
    consoleErrors: [],
    pageErrors: [],
  };
  report.protocols.push(pr);
  const context = await browser.newContext({ viewport: VIEWPORT });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });
  page.on('console', (m) => {
    if (m.type() === 'error') pr.consoleErrors.push(m.text().slice(0, 300));
  });
  page.on('pageerror', (e) => pr.pageErrors.push(String(e).slice(0, 300)));

  try {
    // ---------------- 冷开 ----------------
    const tCold0 = Date.now();
    await page.goto(base + spec.url, { waitUntil: 'load', timeout: 30000 });
    if (spec.openPrintTab) {
      await page.waitForSelector('#open-print', { timeout: 8000 });
      await page.click('#open-print');
    }
    await page.waitForSelector('#all', { timeout: 8000 });
    await page.waitForFunction(() => Boolean(window.__PRINT_DESK__), { timeout: 5000 });
    const optionCount = await page.$$eval('#gate option', (os) => os.length);
    pr.timing.coldToPrintReadyMs = Date.now() - tCold0;
    check(`${protocolName} 冷开后打印台就绪且入口下拉 12 项`, optionCount === GATE_COUNT,
      `cold=${pr.timing.coldToPrintReadyMs}ms options=${optionCount}`);
    check(`${protocolName} 独立契约钩子 window.printState 可用`,
      await page.evaluate(() => typeof window.printState === 'function'));

    // ---------------- 首次整场全印（预算 1450ms） ----------------
    const seq0 = (await page.evaluate(() => window.__PRINT_DESK__.getLastRun()?.seq ?? 0));
    const tAllWall0 = Date.now();
    await page.click('#all');
    const allClickWallMs = Date.now() - tAllWall0;
    const allPollMs = await waitRunSeq(page, seq0);
    const fullRun = await page.evaluate(() => window.__PRINT_DESK__.getLastRun());
    const fullState = await page.evaluate(() => window.printState());
    pr.timing.full = {
      clickWallMs: allClickWallMs,
      pollWaitMs: allPollMs,
      formedMs: fullRun.formedMs,
      buildMs: fullRun.buildMs,
      htmlMs: fullRun.htmlMs ?? null,
      commitMs: fullRun.commitMs ?? null,
      recordsEnteredLayout: fullRun.recordsEnteredLayout,
      pagesFormed: fullRun.pagesFormed,
      retainedRecordsAfter: fullRun.retainedRecordsAfter,
      archiveSnapshotsAfter: fullRun.archiveSnapshotsAfter,
    };
    check(`${protocolName} 首次全印首套页面 DOM 形成按键后 ≤ ${FULL_BUDGET_MS}ms`,
      fullRun.formedMs <= FULL_BUDGET_MS,
      `DOM形成=${fullRun.formedMs.toFixed(1)}ms（字符串/解析${(fullRun.htmlMs ?? 0).toFixed(1)}ms、容器重置+挂载${(fullRun.commitMs ?? 0).toFixed(1)}ms） clickWall=${allClickWallMs}ms poll=${allPollMs}ms`);
    check(`${protocolName} 首次全印进入排版 9120 条、形成 50 页`,
      fullRun.recordsEnteredLayout === FULL_RECORDS && fullRun.pagesFormed === 50 && fullRun.sheetsInDom === 50,
      `records=${fullRun.recordsEnteredLayout} pages=${fullRun.pagesFormed} dom=${fullRun.sheetsInDom}`);
    check(`${protocolName} 首次全印后浏览器保留 9120 条已排版记录（12 个 B1 快照）`,
      fullRun.retainedRecordsAfter === FULL_RECORDS && fullRun.archiveSnapshotsAfter === 12 && fullState.issued === true,
      `retained=${fullRun.retainedRecordsAfter} snapshots=${fullRun.archiveSnapshotsAfter} issued=${fullState.issued} prepared=${JSON.stringify(fullState.prepared)}`);

    // 全量打印件对账（屏幕媒体下先做结构/内容审计）
    let sheets = await extractSheets(page);
    pr.audits.full = auditSheets(sheets, { label: `${protocolName}-full`, expectBatches: Object.fromEntries(Array.from({ length: 12 }, (_, g) => [g, 'B1'])) }, check);

    // 注：不在本页调用 emulateMedia——残留的媒体覆盖会让 page.pdf() 误用屏幕样式
    // （工具栏进 PDF、窄屏两栏导致页数膨胀）。打印媒体版心测量由独立探针
    // printMediaFitProbe 在专用页面完成；PDF 页数本身就是最直接的实际打印件核对。

    // 真实 A4 PDF 工件 + 页数统计（page.pdf 默认走 @media print 与 @page A4）
    const fullPdfPath = path.join(RESULT_DIR, `print-${protocolName}-full.pdf`);
    await page.pdf({ path: fullPdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
    const fullPdfBuf = fs.readFileSync(fullPdfPath);
    const fullPdfInfo = pdfPageCount(fullPdfBuf);
    pr.pdf.full = { file: path.relative(ROOT, fullPdfPath), bytes: fullPdfBuf.length, ...fullPdfInfo };
    check(`${protocolName} 实际打印件 PDF 生成且页数=50`, fullPdfInfo.pageObjects === 50 || fullPdfInfo.pageCountValues.includes(50),
      JSON.stringify(pr.pdf.full));
    await page.screenshot({ path: path.join(RESULT_DIR, `shot-print-${protocolName}-full.png`) });

    // ---------------- 修订 gate 0（L1 GATE 1）第一席封座：严格只点击一次 #revision ----------------
    await page.selectOption('#gate', '0');
    await sleep(80);
    const tRevWall0 = Date.now();
    await page.click('#revision');
    const revClickWallMs = Date.now() - tRevWall0;
    const stateAfterRev = await page.evaluate(() => window.printState());
    const revStatus = await page.textContent('#status');
    pr.timing.revision = { clickWallMs: revClickWallMs, current: stateAfterRev.current, status: (revStatus || '').slice(0, 400) };
    check(`${protocolName} 点击一次修订后仅所选入口 current[0]=1（页面批次 B2、首席 CLOSED），其余 11 入口仍为 0（B1）`,
      stateAfterRev.current[0] === 1 && stateAfterRev.current.slice(1).every((v) => v === 0),
      `current=${JSON.stringify(stateAfterRev.current)} clickWall=${revClickWallMs}ms status="${(revStatus || '').slice(0, 160)}"`);

    // ---------------- 连续三次补印（每次 ≤220ms） ----------------
    const reprints = [];
    for (let i = 1; i <= 3; i += 1) {
      const prevSeq = await page.evaluate(() => window.__PRINT_DESK__.getLastRun().seq);
      const t0 = Date.now();
      await page.click('#one');
      const wallMs = Date.now() - t0;
      const pollMs = await waitRunSeq(page, prevSeq);
      const run = await page.evaluate(() => window.__PRINT_DESK__.getLastRun());
      reprints.push({
        i,
        clickWallMs: wallMs,
        pollWaitMs: pollMs,
        formedMs: run.formedMs,
        buildMs: run.buildMs,
        htmlMs: run.htmlMs ?? null,
        commitMs: run.commitMs ?? null,
        recordsEnteredLayout: run.recordsEnteredLayout,
        pagesFormed: run.pagesFormed,
        retainedRecordsAfter: run.retainedRecordsAfter,
        reusedArchive: run.reusedArchive,
        renderCacheHit: run.renderCacheHit ?? null,
        batch: run.batchTokens[0],
        version: run.versions[0],
        seq: run.seq,
      });
      sheets = await extractSheets(page);
      auditSheets(sheets, {
        label: `${protocolName}-reprint${i}`,
        expectOnlyGate: 0,
        expectBatches: { 0: run.batchTokens[0] },
        expectFirstClosed: run.versions[0] % 2 === 1,
        revisedGate: 0,
      }, check);
    }
    pr.timing.reprints = reprints;
    for (const r of reprints) {
      check(`${protocolName} 第 ${r.i} 次单入口补印 DOM 页面形成 ≤ ${GATE_BUDGET_MS}ms`,
        r.formedMs <= GATE_BUDGET_MS,
        `DOM形成=${r.formedMs.toFixed(1)}ms（解析${(r.htmlMs ?? 0).toFixed(1)}ms、重置+挂载${(r.commitMs ?? 0).toFixed(1)}ms，节点池命中=${r.renderCacheHit}）wall=${r.clickWallMs}ms`);
      check(`${protocolName} 第 ${r.i} 次补印进入排版 760 条 / 5 页`,
        r.recordsEnteredLayout === SEATS_PER_GATE && r.pagesFormed === EXPECTED_PAGES_PER_GATE[0],
        `records=${r.recordsEnteredLayout} pages=${r.pagesFormed} batch=${r.batch} retained=${r.retainedRecordsAfter} reused=${r.reusedArchive}`);
    }
    check(`${protocolName} 三次补印后浏览器保留记录数=9880（首印 9120 + 修订批次 760，旧 B1 仍在）`,
      reprints[2].retainedRecordsAfter === FULL_RECORDS + SEATS_PER_GATE,
      `retained=${reprints[2].retainedRecordsAfter} 各次=${reprints.map((r) => r.retainedRecordsAfter).join('/')}`);

    const reprintPdfPath = path.join(RESULT_DIR, `print-${protocolName}-reprint-b${reprints[0].version + 1}.pdf`);
    await page.pdf({ path: reprintPdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
    const reprintPdfInfo = pdfPageCount(fs.readFileSync(reprintPdfPath));
    pr.pdf.reprint = { file: path.relative(ROOT, reprintPdfPath), ...reprintPdfInfo, batch: reprints[0].batch };
    check(`${protocolName} 补印实际 PDF 页数=5`, reprintPdfInfo.pageObjects === 5 || reprintPdfInfo.pageCountValues.includes(5), JSON.stringify(pr.pdf.reprint));

    // ---------------- 凭批次号重印旧批次 B1 ----------------
    // 批次下拉中 v0=B1（首印快照，第一席 OPEN）。
    await page.selectOption('#batch-picker', '0');
    await sleep(50);
    const prevSeqOld = await page.evaluate(() => window.__PRINT_DESK__.getLastRun().seq);
    await page.click('#reprint-batch');
    await waitRunSeq(page, prevSeqOld);
    const oldRun = await page.evaluate(() => window.__PRINT_DESK__.getLastRun());
    pr.timing.oldBatchReprint = { formedMs: oldRun.formedMs, mode: oldRun.mode, version: oldRun.versions[0], batch: oldRun.batchTokens[0] };
    check(`${protocolName} 按批次号重印 gate0 旧批次 B1（v0）成功且 ≤220ms`,
      oldRun.mode === 'archive' && oldRun.versions[0] === 0 && oldRun.batchTokens[0] === 'B1' && oldRun.formedMs <= GATE_BUDGET_MS,
      JSON.stringify(pr.timing.oldBatchReprint));
    sheets = await extractSheets(page);
    pr.audits.oldBatch = auditSheets(sheets, {
      label: `${protocolName}-old-b1`,
      expectOnlyGate: 0,
      expectBatches: { 0: 'B1' },
      expectFirstClosed: false,
    }, check);
    const oldPdfPath = path.join(RESULT_DIR, `print-${protocolName}-old-b1.pdf`);
    await page.pdf({ path: oldPdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
    pr.pdf.oldB1 = { file: path.relative(ROOT, oldPdfPath), ...pdfPageCount(fs.readFileSync(oldPdfPath)) };
    check(`${protocolName} 旧批次 B1 实际 PDF 页数=5`, pr.pdf.oldB1.pageObjects === 5 || pr.pdf.oldB1.pageCountValues.includes(5), JSON.stringify(pr.pdf.oldB1));

    // #history 按钮契约：重印所选入口的首批（最早归档 = B1）
    const prevSeqHist = await page.evaluate(() => window.__PRINT_DESK__.getLastRun().seq);
    await page.click('#history');
    await waitRunSeq(page, prevSeqHist);
    const histRun = await page.evaluate(() => window.__PRINT_DESK__.getLastRun());
    check(`${protocolName} #history「重印首批所选入口」回到 B1 快照`,
      histRun.mode === 'archive' && histRun.versions[0] === 0 && histRun.batchTokens[0] === 'B1',
      `mode=${histRun.mode} v=${histRun.versions[0]} batch=${histRun.batchTokens[0]} formed=${histRun.formedMs.toFixed(1)}ms`);

    // ---------------- 预览全场现行批次：gate0=B2(若只修订一次) / 其余 B1 ----------------
    // 注意：本脚本严格只点击一次 #revision（见下方重构后的流程），故 gate0 现行 v1=B2、首席 CLOSED。
    const prevSeqAll = await page.evaluate(() => window.__PRINT_DESK__.getLastRun().seq);
    await page.click('#show-current-all');
    await waitRunSeq(page, prevSeqAll);
    const mixedRun = await page.evaluate(() => window.__PRINT_DESK__.getLastRun());
    const stateFinal = await page.evaluate(() => window.printState());
    const expectedMixedBatches = Object.fromEntries(Array.from({ length: GATE_COUNT }, (_, g) => [g, g === 0 ? 'B2' : 'B1']));
    pr.timing.currentAll = { formedMs: mixedRun.formedMs, records: mixedRun.recordsEnteredLayout, pages: mixedRun.pagesFormed, current: stateFinal.current };
    check(`${protocolName} 全场现行批次预览 9120 条/50 页，gate0=B2 其余=B1（其他入口沿用原批次）`,
      mixedRun.recordsEnteredLayout === FULL_RECORDS && mixedRun.pagesFormed === 50 &&
      stateFinal.current[0] === 1 && stateFinal.current.slice(1).every((v) => v === 0),
      `current=${JSON.stringify(stateFinal.current)} formed=${mixedRun.formedMs.toFixed(1)}ms`);
    sheets = await extractSheets(page);
    pr.audits.mixed = auditSheets(sheets, {
      label: `${protocolName}-mixed-current`,
      expectBatches: expectedMixedBatches,
      expectFirstClosed: true,
      revisedGate: 0,
    }, check);
    const mixedPdfPath = path.join(RESULT_DIR, `print-${protocolName}-mixed-current.pdf`);
    await page.pdf({ path: mixedPdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
    const mixedPdfInfo = pdfPageCount(fs.readFileSync(mixedPdfPath));
    pr.pdf.mixed = { file: path.relative(ROOT, mixedPdfPath), ...mixedPdfInfo };
    check(`${protocolName} 混合批次实际 PDF 页数=50`, mixedPdfInfo.pageObjects === 50 || mixedPdfInfo.pageCountValues.includes(50), JSON.stringify(pr.pdf.mixed));

    // 归档清单核对
    const archive = await page.evaluate(() => window.__PRINT_DESK__.getArchive());
    pr.archive = archive;
    const g0Keys = archive.filter((a) => a.gate === 0).map((a) => `${a.batchToken}(v${a.version},closed=${a.firstSeatClosed},${a.recordCount}rec)`);
    check(`${protocolName} 归档保留 gate0 的 B1(OPEN) 与 B2(CLOSED) 两个快照，其余 11 入口各 B1`,
      archive.length === 13 &&
      archive.some((a) => a.key === '0:0' && a.batchToken === 'B1' && a.firstSeatClosed === false && a.recordCount === 760) &&
      archive.some((a) => a.key === '0:1' && a.batchToken === 'B2' && a.firstSeatClosed === true && a.recordCount === 760) &&
      archive.filter((a) => a.gate !== 0).length === 11,
      `archive=${archive.length} gate0=${g0Keys.join(' ')}`);

    await page.screenshot({ path: path.join(RESULT_DIR, `shot-print-${protocolName}-mixed.png`), fullPage: false });
    check(`${protocolName} 全程无 console error / pageerror`,
      pr.consoleErrors.length === 0 && pr.pageErrors.length === 0,
      [...pr.consoleErrors, ...pr.pageErrors].slice(0, 3).join(' | ') || 'clean');
  } catch (err) {
    pr.fatal = String(err && err.stack ? err.stack : err);
    report.fatal = report.fatal || pr.fatal;
    console.error(`[${protocolName}] PROTOCOL FATAL:`, pr.fatal);
  } finally {
    await context.close().catch(() => {});
  }
  return pr;
}

/**
 * 独立探针：在专用页面上切到 print 媒体，测量 50 张 A4 纸的实际版心尺寸，
 * 并确认操作控件在打印媒体下隐藏。不触碰主协议页面，避免媒体覆盖污染 page.pdf。
 */
async function printMediaFitProbe(browser, base, report, check) {
  const probe = { name: 'print-media-fit', startedAt: new Date().toISOString() };
  report.printFitProbe = probe;
  const context = await browser.newContext({ viewport: VIEWPORT });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  try {
    await page.goto(base + '/print/', { waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('#all', { timeout: 8000 });
    await page.waitForFunction(() => Boolean(window.__PRINT_DESK__), { timeout: 5000 });
    await page.click('#all');
    await page.waitForFunction(() => window.__PRINT_DESK__.getLastRun()?.seq === 1, { timeout: 5000 });
    const run = await page.evaluate(() => window.__PRINT_DESK__.getLastRun());
    probe.fullFormedMs = run.formedMs;
    await page.emulateMedia({ media: 'print' });
    const measurements = await page.evaluate(() => {
      const chrome = document.querySelector('.print-toolbar');
      const cs = chrome ? getComputedStyle(chrome).display : null;
      const papers = [...document.querySelectorAll('#papers .paper')];
      const rows = papers.map((p) => {
        const r = p.getBoundingClientRect();
        const ol = p.querySelector('.seat-lines');
        return {
          gate: Number(p.dataset.gate),
          page: Number(p.dataset.page),
          h: Math.round(r.height),
          w: Math.round(r.width),
          columns: ol ? getComputedStyle(ol).columnCount : null,
          lines: p.querySelectorAll('.seat-line').length,
        };
      });
      return { chromeDisplay: cs, count: papers.length, rows };
    });
    await page.emulateMedia({ media: 'screen' });
    const maxH = Math.max(...measurements.rows.map((r) => r.h));
    const maxW = Math.max(...measurements.rows.map((r) => r.w));
    const overflow = measurements.rows.filter((r) => r.h > 1080 || r.w > 752);
    const badColumns = measurements.rows.filter((r) => r.columns !== '3' && r.columns !== 3);
    probe.measurements = { count: measurements.count, maxH, maxW, overflowCount: overflow.length, chromeDisplay: measurements.chromeDisplay, badColumns: badColumns.length, worst: measurements.rows.slice().sort((a, b) => b.h - a.h).slice(0, 5) };
    check('print 媒体下控件隐藏（.print-toolbar display:none）', measurements.chromeDisplay === 'none', `display=${measurements.chromeDisplay}`);
    check('print 媒体下 50 张纸均为三栏且尺寸落在 A4 版心（≤1080×752px）',
      measurements.count === 50 && overflow.length === 0 && badColumns.length === 0,
      JSON.stringify(probe.measurements).slice(0, 600));
    check('打印媒体探针首次全印形成 ≤1450ms（优化后渲染）', run.formedMs <= FULL_BUDGET_MS, `formed=${run.formedMs.toFixed(1)}ms`);
    check('打印媒体探针无页面脚本错误', errors.length === 0, errors.join(' | ') || 'clean');
  } catch (err) {
    probe.fatal = String(err && err.stack ? err.stack : err);
    report.fatal = report.fatal || probe.fatal;
    console.error('[print-fit-probe] FATAL:', probe.fatal);
  } finally {
    await context.close().catch(() => {});
  }
  return probe;
}

async function main() {
  const report = {
    task: 'theatre entrance print manifest acceptance',
    startedAt: new Date().toISOString(),
    env: {
      node: process.version,
      playwright: require('playwright/package.json').version,
      viewport: VIEWPORT,
      cpuRate: CPU_RATE,
      budgets: { fullFirstSetMs: FULL_BUDGET_MS, gateReprintMs: GATE_BUDGET_MS },
      base: BASE_URL || '(spawned dist server)',
      onlyProtocol: ONLY_PROTOCOL || 'all',
    },
    protocols: [],
    checks: [],
    fatal: null,
  };
  const check = (name, pass, detail = '') => {
    report.checks.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 700) });
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${String(detail).slice(0, 220)}` : ''}`);
  };

  let serverProc = null;
  let base = BASE_URL;
  if (!base) {
    const port = await getFreePort();
    serverProc = await startStaticServer(port);
    base = `http://127.0.0.1:${port}`;
    report.env.base = base;
  }

  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
  try {
    if (!ONLY_PROTOCOL || ONLY_PROTOCOL === 'integrated') {
      await runProtocol(browser, base, 'integrated', { url: '/', openPrintTab: true }, report, check);
    }
    if (!ONLY_PROTOCOL || ONLY_PROTOCOL === 'standalone') {
      await runProtocol(browser, base, 'standalone', { url: '/print/', openPrintTab: false }, report, check);
    }
    if (!ONLY_PROTOCOL) {
      await printMediaFitProbe(browser, base, report, check);
    }
  } finally {
    await browser.close().catch(() => {});
    if (serverProc) serverProc.kill();
  }

  const passed = report.checks.filter((c) => c.pass).length;
  const failed = report.checks.length - passed;
  report.summary = { total: report.checks.length, passed, failed, allPass: failed === 0 && !report.fatal };
  report.finishedAt = new Date().toISOString();

  fs.writeFileSync(path.join(RESULT_DIR, 'print-acceptance-report.json'), JSON.stringify(report, null, 2));
  writeMarkdown(report);
  console.log(`\n==== 入口清单验收: ${passed}/${report.checks.length} 通过${report.fatal ? '（含致命错误）' : ''} ====`);
  console.log(`报告: ${path.join(RESULT_DIR, 'print-acceptance-report.json')}`);
  process.exit(report.summary.allPass ? 0 : 1);
}

function fmt(v, digits = 1) {
  return v == null ? '—' : `${Number(v).toFixed(digits)}`;
}

function writeMarkdown(r) {
  const lines = [];
  lines.push('# 入口打印清单 Playwright 验收记录');
  lines.push('');
  lines.push(`- 时间：${r.startedAt} → ${r.finishedAt}`);
  lines.push(`- 环境：${r.env.node} / Playwright ${r.env.playwright}，视口 ${r.env.viewport.width}×${r.env.viewport.height}，CPU 降速 ${r.env.cpuRate}×，A4 @page 样式`);
  lines.push(`- 交付地址：${r.env.base}`);
  lines.push(`- 预算：首套整场页面按键后 ≤ ${r.env.budgets.fullFirstSetMs}ms；单入口每次补印 ≤ ${r.env.budgets.gateReprintMs}ms`);
  lines.push(`- 结论：**${r.summary.allPass ? '全部通过' : '存在失败'}**（${r.summary.passed}/${r.summary.total}）`);
  lines.push('');

  for (const p of r.protocols) {
    lines.push(`## 协议路径：${p.name}（${p.entry}${p.name === 'integrated' ? '，首页点 #open-print 进入' : ''}）`);
    lines.push('');
    if (p.fatal) lines.push(`> ⚠️ 协议致命错误：${p.fatal.split('\n')[0]}`);
    const t = p.timing;
    if (t.coldToPrintReadyMs != null) lines.push(`- 冷开→打印台就绪墙钟：${t.coldToPrintReadyMs}ms`);
    if (t.full) {
      lines.push('### 首次整场全印');
      lines.push('');
      lines.push('| 指标 | 实测 | 预算/期望 |');
      lines.push('| --- | --- | --- |');
      lines.push(`| 按键→DOM 页面形成（应用内 performance） | **${fmt(t.full.formedMs)}ms** | ≤ ${FULL_BUDGET_MS}ms |`);
      lines.push(`| 其中字符串/节点解析 / 容器重置+挂载 | ${fmt(t.full.htmlMs)}ms / ${fmt(t.full.commitMs)}ms | 记录 |`);
      lines.push(`| Playwright click 墙钟 / 轮询等待 | ${fmt(t.full.clickWallMs)}ms / ${fmt(t.full.pollWaitMs)}ms | 记录 |`);
      lines.push(`| 各次进入排版记录数 | ${t.full.recordsEnteredLayout} | 9120 |`);
      lines.push(`| 形成 A4 页数 / DOM 纸张 | ${t.full.pagesFormed} / ${t.full.pagesFormed} | 50 |`);
      lines.push(`| 浏览器保留供重印的已排版记录 | ${t.full.retainedRecordsAfter}（${t.full.archiveSnapshotsAfter} 快照） | 9120 |`);
      if (p.pdf.full) lines.push(`| 实际 A4 PDF | \`${p.pdf.full.file}\`（${p.pdf.full.bytes}B，页对象 ${p.pdf.full.pageObjects}，/Count ${JSON.stringify(p.pdf.full.pageCountValues)}） | 50 页 |`);
      lines.push('');
    }
    if (t.revision) lines.push(`- 修订后 current 版本数组：\`${JSON.stringify(t.revision.current)}\`（gate0=1=B2，其余 0=B1）；状态：${String(t.revision.status).slice(0, 160)}`);
    if (Array.isArray(t.reprints)) {
      lines.push('### 改版后同入口连续三次补印（gate 0 / B2）');
      lines.push('');
      lines.push('| 次 | DOM 形成 ms（预算≤220） | 挂载提交 ms | click 墙钟 ms | 进入排版记录 | 页数 | 保留记录 | 节点池命中 |');
      lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
      for (const rp of t.reprints) {
        const ok = rp.formedMs <= GATE_BUDGET_MS;
        lines.push(`| ${rp.i} | **${fmt(rp.formedMs)}** ${ok ? '✅' : '❌'} | ${fmt(rp.commitMs)} | ${fmt(rp.clickWallMs)} | ${rp.recordsEnteredLayout} | ${rp.pagesFormed} | ${rp.retainedRecordsAfter} | ${rp.renderCacheHit ? '是' : '否'} |`);
      }
      if (p.pdf.reprint) lines.push(`- 补印实际 PDF：\`${p.pdf.reprint.file}\`，页对象 ${p.pdf.reprint.pageObjects}，/Count ${JSON.stringify(p.pdf.reprint.pageCountValues)}`);
      lines.push('');
    }
    if (t.oldBatchReprint) {
      lines.push('### 旧批次重印');
      lines.push('');
      lines.push(`- 批次下拉选 v0(B1) → #reprint-batch：mode=${t.oldBatchReprint.mode}，batch=${t.oldBatchReprint.batch}，形成 ${fmt(t.oldBatchReprint.formedMs)}ms`);
      if (p.pdf.oldB1) lines.push(`- 旧批次 PDF：\`${p.pdf.oldB1.file}\`，页对象 ${p.pdf.oldB1.pageObjects}`);
      lines.push('');
    }
    if (t.currentAll) {
      lines.push('### 全场现行批次预览（混合批次）');
      lines.push('');
      lines.push(`- current=${JSON.stringify(t.currentAll.current)}；形成 ${fmt(t.currentAll.formedMs)}ms；记录 ${t.currentAll.records}；页 ${t.currentAll.pages}`);
      if (p.pdf.mixed) lines.push(`- 混合批次 PDF：\`${p.pdf.mixed.file}\`，页对象 ${p.pdf.mixed.pageObjects}，/Count ${JSON.stringify(p.pdf.mixed.pageCountValues)}`);
      lines.push('');
    }
    if (p.archive) {
      lines.push('### 浏览器归档（供按批次重印的已排版记录）');
      lines.push('');
      for (const a of p.archive) {
        lines.push(`- \`${a.key}\` ${gateLabelText(a.gate)} ${a.batchToken}：${a.recordCount} 记录 / ${a.pageCount} 页 / 首席 ${a.firstSeatClosed ? 'CLOSED' : 'OPEN'}`);
      }
      lines.push('');
    }
    if (p.consoleErrors.length || p.pageErrors.length) {
      lines.push('### 浏览器错误');
      lines.push('');
      lines.push([...p.consoleErrors, ...p.pageErrors].slice(0, 10).map((e) => `- ${e}`).join('\n'));
      lines.push('');
    }
  }

  if (r.printFitProbe) {
    const p = r.printFitProbe;
    lines.push('## 打印媒体版心探针（独立页面）');
    lines.push('');
    if (p.fatal) lines.push(`> ⚠️ ${p.fatal.split('\n')[0]}`);
    if (p.measurements) {
      const m = p.measurements;
      lines.push(`- 首次全印形成（应用内）：${fmt(p.fullFormedMs)}ms（预算 ≤${FULL_BUDGET_MS}）`);
      lines.push(`- 纸张数 ${m.count}；打印媒体下 maxH=${m.maxH}px（版心 ≈1077px）、maxW=${m.maxW}px（≈748px）；溢出 ${m.overflowCount}；非三栏页 ${m.badColumns}；控件 display=${m.chromeDisplay}`);
      lines.push(`- 最高的 5 张：${JSON.stringify(m.worst)}`);
    }
    lines.push('');
  }

  lines.push('## 检查项');
  lines.push('');
  lines.push('| 结果 | 检查 | 细节 |');
  lines.push('| --- | --- | --- |');
  for (const c of r.checks) lines.push(`| ${c.pass ? '✅' : '❌'} | ${c.name.replace(/\|/g, '\\|')} | ${String(c.detail || '').replace(/\|/g, '\\|').slice(0, 300)} |`);
  lines.push('');
  fs.writeFileSync(path.join(RESULT_DIR, 'print-acceptance-report.md'), lines.join('\n'));
}

function gateLabelText(gate) {
  return `L${1 + Math.floor(gate / 6)} GATE ${gate + 1}`;
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
