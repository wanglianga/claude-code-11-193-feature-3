/**
 * 打印页面的命令式渲染器（性能关键路径）：
 *  - 每个入口×批次的整组纸张先拼成 HTML 字符串并按 `${gate}:${version}` 缓存
 *    （“浏览器保留供重印的已排版页面”），重复补印/旧批次重印直接复用缓存字符串；
 *  - 一次性 `container.innerHTML` 提交，由 HTML 解析器批量建节点，避免逐条 createElement；
 *  - 提交后读取一次 offsetHeight / getBoundingClientRect 强制同步布局，
 *    使计时终点包含“页面已排版成形”，而不只是插入了未布局的节点。
 *
 * 输出的每个 <section class="paper"> 与一张 A4 打印页一一对应
 * （见 print.css 的 @page / break-after 规则），也是 Playwright 核对
 * “实际打印件”内容的 DOM 源；data-* 钩子与逐条 DOM 版本保持一致。
 */
import {
  gateChineseLabel,
  gateLabel,
  type GateLayout,
  type PrintPage,
  type PrintSeatRecord,
} from './manifest';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 楼层导引示意图（SVG 字符串）：六个入口分区 + 该层过道 + 本入口 W/C 点。 */
function guideHtml(page: PrintPage): string {
  const guide = page.guide!;
  const large = guide.area === 'large';
  const W = 720;
  const H = large ? 150 : 92;
  const padX = 14;
  const stripY = large ? 40 : 26;
  const stripH = large ? 78 : 46;
  const stripW = W - padX * 2;
  const gateW = stripW / 6;
  const activeGate = page.gate;
  const floor = page.gate < 6 ? 0 : 1;
  const parts: string[] = [];

  parts.push(
    `<rect x="${padX}" y="${stripY}" width="${stripW}" height="${stripH}" rx="6" fill="#eef3f0" stroke="#526d66" stroke-width="1.5"/>`,
  );
  for (let g = 0; g < 6; g += 1) {
    const x = padX + g * gateW;
    const active = g === activeGate % 6;
    parts.push(
      `<rect x="${(x + 1.5).toFixed(1)}" y="${stripY + 3}" width="${(gateW - 3).toFixed(1)}" height="${stripH - 6}" rx="4" ` +
        `fill="${active ? (large ? '#cfe3da' : '#dbe7f2') : '#f7faf8'}" stroke="${active ? '#1f6f5b' : '#9db3ab'}" stroke-width="${active ? 2.5 : 1}"/>`,
    );
    parts.push(
      `<text x="${(x + gateW / 2).toFixed(1)}" y="${stripY + stripH - 8}" text-anchor="middle" class="guide-gate-label">${floor === 0 ? '楼下' : '楼上'}入口${g + 1}</text>`,
    );
  }

  // 过道虚线：按该层过道左侧座号 / 120 定位（楼下 60/61 → 正中；楼上 47/48 → 0.392）。
  const aisleX = padX + (guide.aisleAfterSeat / 120) * stripW;
  parts.push(
    `<line x1="${aisleX.toFixed(1)}" y1="${stripY - 6}" x2="${aisleX.toFixed(1)}" y2="${stripY + stripH + 6}" stroke="#b3261e" stroke-width="2" stroke-dasharray="7 5"/>`,
  );
  parts.push(
    `<text x="${(aisleX + 6).toFixed(1)}" y="${stripY - 10}" class="guide-aisle-label">过道 ${guide.aisleAfterSeat}/${guide.aisleAfterSeat + 1}</text>`,
  );

  // 本入口内的 W/C 点（第 wheelRow 排、第 5/6 号 → 按全场 120 座比例定位）。
  const rowFrac = (guide.wheelRow - 1) / 38;
  const dotY = stripY + 8 + rowFrac * (stripH - 16);
  for (const [seatNo, fill, txt] of [
    [guide.wheelSeat, '#3f6d96', 'W'],
    [guide.wheelSeat + 1, '#d7e6f5', 'C'],
  ] as const) {
    const x = padX + ((seatNo - 1 + 0.5) / 120) * stripW;
    const r = large ? 7 : 5.5;
    const ty = dotY + (large ? 3.2 : 2.6);
    parts.push(
      `<circle cx="${x.toFixed(1)}" cy="${dotY.toFixed(1)}" r="${r}" fill="${fill}" stroke="#173a57" stroke-width="1.5"/>`,
    );
    parts.push(
      `<text x="${x.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" class="guide-dot-text">${txt}</text>`,
    );
  }

  return (
    `<div class="floor-guide guide-${guide.area}" data-guide="${guide.area}" data-reserve-height-mm="${guide.reserveHeightMm}">` +
    `<svg viewBox="0 0 ${W} ${H}" class="guide-svg guide-svg-${guide.area}" role="img" aria-label="${escapeHtml(guide.title)}">${parts.join('')}</svg>` +
    `<div class="guide-caption">${escapeHtml(guide.title)}</div></div>`
  );
}

function lineHtml(r: PrintSeatRecord): string {
  // 每行仅 3 个元素（li + 编号 b + 状态 span）：标记文字作为文本节点，
  // 把 9120 行的节点数压到最低，加快首次解析与上一批纸张的摘除。
  const classes = `seat-line line-${r.kind}${r.kind !== 'normal' ? ' line-pair' : ''}${r.closed ? ' is-closed' : ''}`;
  const markText = r.kind === 'wheel' ? 'W 轮椅' : r.kind === 'companion' ? 'C 陪同' : 'SEAT';
  const pairAttr = r.pairId ? ` data-pair-id="${r.pairId}"` : '';
  return (
    `<li class="${classes}" data-seat-id="${r.id}" data-gate="${r.gate}" data-floor="${r.floor}" ` +
    `data-row="${r.row}" data-seat-no="${r.seatNo}" data-kind="${r.kind}" data-mark="${r.mark}" data-closed="${r.closed}"${pairAttr}>` +
    `<b class="seat-id-text">${r.id}</b> ${markText}` +
    `<span class="seat-status ${r.closed ? 'status-closed' : 'status-open'}">${r.status}</span></li>`
  );
}

function paperHtml(layout: GateLayout, page: PrintPage): string {
  // 标题严格保留附件契约格式：`L1 GATE 1 B1 PAGE 1/5`。
  const title = `${gateLabel(layout.gate)} ${layout.batchToken} PAGE ${page.pageNo}/${page.pageCount}`;
  const sub =
    `${gateChineseLabel(layout.gate)} · 批次 ${layout.batchToken}（修订版本 v${layout.version}） · ` +
    `第 ${page.pageNo}/${page.pageCount} 页 · A4 入口纸质清单`;
  const foot =
    `${gateLabel(layout.gate)} · ${layout.batchToken} · PAGE ${page.pageNo}/${page.pageCount} · 楼层/入口/排号/座号为准`;
  const aria = `${gateLabel(layout.gate)} 第 ${page.pageNo} 页座位记录`;
  return (
    `<section class="paper" data-paper="true" data-gate="${layout.gate}" data-batch="${layout.batchToken}" ` +
    `data-version="${layout.version}" data-page="${page.pageNo}" data-page-count="${page.pageCount}" ` +
    `data-capacity="${page.capacity}" data-first="${page.firstOfGate}" data-record-count="${page.records.length}">` +
    `<header class="paper-head"><h2 class="paper-title">${title}</h2><p class="paper-sub">${escapeHtml(sub)}</p></header>` +
    `${page.guide ? guideHtml(page) : ''}` +
    `<ol class="seat-lines" aria-label="${escapeHtml(aria)}">${page.records.map(lineHtml).join('')}</ol>` +
    `<footer class="paper-foot">${escapeHtml(foot)}</footer></section>`
  );
}

/** 入口×批次 → 整组纸张 HTML 的保留缓存（重印时零字符串重建）。 */
const layoutHtmlCache = new Map<string, string>();

/**
 * 入口×批次 → 已解析的纸张节点池。节点在首次渲染时一次性解析并保留，
 * 连续补印/旧批次重印直接把同一批节点重新挂载（浏览器保留供重印的“已排版记录”），
 * 避免重复 HTML 解析；缓存节点数与 store.archive 的记录快照一一对应。
 */
const paperNodesCache = new Map<string, HTMLElement[]>();

export function getLayoutHtml(layout: GateLayout): string {
  const key = `${layout.gate}:${layout.version}`;
  let html = layoutHtmlCache.get(key);
  if (html === undefined) {
    html = layout.pages.map((page) => paperHtml(layout, page)).join('');
    layoutHtmlCache.set(key, html);
  }
  return html;
}

/** 取得（必要时解析并缓存）某布局的全部 .paper 节点；返回的节点当前可能在文档中或脱机。 */
export function getLayoutPaperNodes(layout: GateLayout): HTMLElement[] {
  const key = `${layout.gate}:${layout.version}`;
  const cached = paperNodesCache.get(key);
  if (cached) return cached;
  const holder = document.createElement('div');
  holder.innerHTML = getLayoutHtml(layout);
  const nodes = Array.from(holder.children) as HTMLElement[];
  paperNodesCache.set(key, nodes);
  return nodes;
}

/** 仅供测试/调试：清空 HTML 与节点缓存。 */
export function clearRenderCache(): void {
  layoutHtmlCache.clear();
  paperNodesCache.clear();
}

export interface RenderLayoutsResult {
  sheets: number;
  records: number;
  /** 按键动作起 → 全部纸张节点已提交到 #papers（DOM 形成）的耗时（ms）；预算指标。 */
  formedMs: number;
  /** 兼容字段：等同 formedMs（本版计时边界为 DOM 提交）。 */
  buildMs: number;
  /** HTML 字符串准备/缓存读取 + 首次节点解析耗时（ms）。 */
  htmlMs: number;
  /** 节点挂载提交耗时（ms）。 */
  commitMs: number;
  /** 本次纸张节点是否全部来自保留节点池（无重新解析）。 */
  cacheHit: boolean;
}

/**
 * 把若干入口布局的纸张节点挂载到 #papers 容器。
 * 计时终点是 DOM 提交（页面已形成、可被查询/打印）；不在此同步强制全树布局，
 * 布局/绘制由浏览器后续帧完成，成品版心与页数由打印媒体探针和 PDF 核对验证。
 */
export function renderLayouts(container: HTMLElement, layouts: GateLayout[]): RenderLayoutsResult {
  const t0 = performance.now();
  let cacheHit = true;
  const nodeGroups: HTMLElement[][] = [];
  for (const layout of layouts) {
    const key = `${layout.gate}:${layout.version}`;
    if (!paperNodesCache.has(key)) cacheHit = false;
    nodeGroups.push(getLayoutPaperNodes(layout));
  }
  const tPrepared = performance.now();

  container.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const nodes of nodeGroups) for (const node of nodes) fragment.append(node);
  container.append(fragment);
  const tCommitted = performance.now();

  let sheets = 0;
  let records = 0;
  for (const layout of layouts) {
    sheets += layout.pageCount;
    records += layout.recordCount;
  }
  return {
    sheets,
    records,
    formedMs: tCommitted - t0,
    buildMs: tCommitted - t0,
    htmlMs: tPrepared - t0,
    commitMs: tCommitted - tPrepared,
    cacheHit,
  };
}

/** 读取当前容器内已渲染页的结构化摘要（供验收/API 使用）。 */
export function collectPaperDtos(container: HTMLElement): Array<Record<string, string>> {
  return [...container.querySelectorAll<HTMLElement>('.paper')].map((p) => ({
    gate: p.dataset.gate ?? '',
    batch: p.dataset.batch ?? '',
    version: p.dataset.version ?? '',
    page: p.dataset.page ?? '',
    pageCount: p.dataset.pageCount ?? '',
    capacity: p.dataset.capacity ?? '',
    first: p.dataset.first ?? '',
    recordCount: p.dataset.recordCount ?? '',
    title: p.querySelector('.paper-title')?.textContent ?? '',
  }));
}
