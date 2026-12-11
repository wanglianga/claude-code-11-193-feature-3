/**
 * 入口打印清单 —— 纯领域核心（无 React / 无 DOM 依赖，可在 Node 验收脚本中复用同一套规则）。
 *
 * 样本数据契约与题目复现附件（/task-input/fixture.zip 的 public/print/app.js）逐字一致：
 *  - 全场两个楼层，每层 6 个入口，共 12 个入口（gate 0..11）；
 *  - 每个入口 38 排 × 每入口 20 座 = 760 条记录，全场 12 × 760 = 9120 条；
 *  - 记录编号 `L{楼层1基}-R{排2位}-S{座3位}`，座号是该层全场 1..120 的显示座号；
 *  - gate 0（楼下 L1 的 GATE 1）第 4 排第 5/6 号为轮椅 W / 陪同 C；
 *    gate 6（楼上 L2 的 GATE 1）第 7 排第 5/6 号同为 W / C（与座席台 model/theatre.ts 一致）。
 *
 * 编页规则（本题新增，修正附件朴素分页把 W/C 切到两页的缺陷）：
 *  - gate 0 首张最多 65 座（预留大面积楼层导引）；gate 6 首张最多 125 座（小面积导引）；
 *  - 其余所有页（含其余 10 个入口的首张）最多 190 座；
 *  - 轮椅位与陪同位是不可拆分的原子对：若页容量会把 W 与其 C 分到两页，
 *    则在 W 之前换页，保证 W/C 始终同页，且不突破页容量上限。
 *
 * 批次语义：
 *  - currentVersion[gate] 与附件 window.printState().current 同为 0 基修订计数，
 *    “修订所选入口”使其 +1，并按奇偶切换该入口第一席（Lx-R01-S001）的封座 OPEN/CLOSED；
 *  - 页面上的批次号使用自然批次 `B{version+1}`：首次全印即 B1，修订后补印为 B2；
 *  - 每次发出的 (gate, version) 快照都保留在 archive 中，旧批次可凭批次号随时重印，
 *    其他入口的现行批次不受影响。
 */

export const GATE_COUNT = 12;
export const GATES_PER_FLOOR = 6;
export const ROWS_PER_GATE = 38;
export const SEATS_PER_GATE_ROW = 20;
export const SEATS_PER_GATE = ROWS_PER_GATE * SEATS_PER_GATE_ROW; // 760
export const FULL_SET_RECORDS = GATE_COUNT * SEATS_PER_GATE; // 9120

/** 常规页（以及非导引入口的首张）容量上限。 */
export const REST_PAGE_CAP = 190;
/** 两个预留楼层导引的入口：首张容量（样本指定 65 / 125）。 */
export const GUIDE_FIRST_CAP: Readonly<Record<number, number>> = {
  0: 65, // 楼下 L1 GATE 1：大面积楼层导引
  6: 125, // 楼上 L2 GATE 1：小面积楼层导引
};
/** 带楼层导引的入口及其导引面积档位（用于版面与核对）。 */
export const GUIDE_GATES: ReadonlyArray<{ gate: number; area: 'large' | 'small'; cap: number }> = [
  { gate: 0, area: 'large', cap: GUIDE_FIRST_CAP[0] },
  { gate: 6, area: 'small', cap: GUIDE_FIRST_CAP[6] },
];

export type FloorIndex = 0 | 1;
export type SeatKind = 'normal' | 'wheel' | 'companion';
export type PairMark = 'SEAT' | 'W' | 'C';
export type SeatStatus = 'OPEN' | 'CLOSED';

export interface PrintSeatRecord {
  /** 打印件上的唯一座号，如 L1-R04-S005。 */
  id: string;
  /** 全局入口下标 0..11。 */
  gate: number;
  /** 楼层 0=楼下（L1），1=楼上（L2）。 */
  floor: FloorIndex;
  /** 层内入口序号 0..5。 */
  gateInFloor: number;
  /** 全局入口号 1..12（附件 GATE n）。 */
  globalGateNo: number;
  /** 层内入口号 1..6。 */
  floorGateNo: number;
  /** 显示排号 1..38。 */
  row: number;
  /** 该层全场显示座号 1..120。 */
  seatNo: number;
  /** 入口块内列下标 0..19。 */
  localCol: number;
  kind: SeatKind;
  /** 附件原始标记：'W' 轮椅、'C' 陪同、'SEAT' 普通。 */
  mark: PairMark;
  /** 同对另一座的记录 id；普通座为 null。 */
  pairId: string | null;
  /** 排版快照时该座是否处于临时封座状态。 */
  closed: boolean;
  status: SeatStatus;
}

export interface FloorGuideSpec {
  area: 'large' | 'small';
  /** 导引块在 A4 版面中的预留高度档位（mm，仅样式/核对用）。 */
  reserveHeightMm: number;
  title: string;
  aisleAfterSeat: number; // 该层过道左侧最后一个显示座号
  wheelRow: number; // 轮椅显示排号
  wheelSeat: number; // 轮椅显示座号
}

export interface PrintPage {
  gate: number;
  pageNo: number; // 1 基
  pageCount: number; // 总页数（分页完成后回填）
  /** 本页容量上限（首张可能是 65/125，其余 190）。 */
  capacity: number;
  /** 是否为该入口首张（承载楼层导引）。 */
  firstOfGate: boolean;
  guide: FloorGuideSpec | null;
  records: PrintSeatRecord[];
}

export interface GateLayout {
  gate: number;
  /** 0 基修订计数（= 附件 current[gate]）。 */
  version: number;
  /** 页面批次号，自然编号 B{version+1}。 */
  batchToken: string;
  /** 该批次快照的第一席封座状态（version 奇数=封座，与附件 version%2 语义一致）。 */
  firstSeatClosed: boolean;
  records: PrintSeatRecord[];
  pages: PrintPage[];
  recordCount: number;
  pageCount: number;
}

export type PrintRunMode = 'full' | 'gate' | 'archive' | 'current-all';

export interface PrintRun {
  seq: number;
  at: number; // performance.now() 时间戳（页内时钟）
  isoAt: string;
  mode: PrintRunMode;
  gates: number[];
  /** 本次每个入口实际使用的 version。 */
  versions: Record<number, number>;
  batchTokens: Record<number, string>;
  /** 按键动作入口 → 页面 DOM 提交并强制布局完成的页内耗时（ms）。 */
  formedMs: number;
  /** 纯数据分页 + DOM 构建耗时（ms）。 */
  buildMs: number;
  /** HTML 字符串准备/缓存读取耗时（ms）。 */
  htmlMs?: number;
  /** 容器重置 + 节点挂载提交耗时（ms）。 */
  commitMs?: number;
  /** 本次渲染的纸张节点是否全部来自保留节点池（无重新解析）。 */
  renderCacheHit?: boolean;
  /** 本次进入排版管线的记录数（各入口全量 760/9120）。 */
  recordsEnteredLayout: number;
  /** 本次形成的 A4 页数。 */
  pagesFormed: number;
  /** 提交后 #papers 内实际 .paper 节点数。 */
  sheetsInDom: number;
  /** 本次完成后浏览器归档中保留、可供按批次重印的已排版记录总数。 */
  retainedRecordsAfter: number;
  /** 归档快照（入口×批次）数量。 */
  archiveSnapshotsAfter: number;
  /** 本次布局是否直接复用归档快照（旧批次/连续补印）。 */
  reusedArchive: boolean;
  note: string;
}

/** 附件 window.printState() 的兼容形状（扩展字段一并挂出）。 */
export interface PrintStateCompat {
  current: number[];
  issued: boolean;
  prepared: { records: number; ms: number; gates: number[] };
  selected: number;
  batchOfGate: string[];
  retainedRecords: number;
  runs: PrintRun[];
}

export function gateFloor(gate: number): FloorIndex {
  return gate < GATES_PER_FLOOR ? 0 : 1;
}

/** 与附件完全相同的入口标题：`L1 GATE 1` … `L2 GATE 12`。 */
export function gateLabel(gate: number): string {
  return `L${1 + Math.floor(gate / GATES_PER_FLOOR)} GATE ${gate + 1}`;
}

/** 中文引座口径：楼层 + 层内入口号（引座员只凭楼层/入口/排/座辨认）。 */
export function gateChineseLabel(gate: number): string {
  const floor = gateFloor(gate);
  const inFloor = (gate % GATES_PER_FLOOR) + 1;
  return `${floor === 0 ? '楼下' : '楼上'}（L${floor + 1}）· 入口 ${inFloor}/${GATES_PER_FLOOR}（${gateLabel(gate)}）`;
}

export function batchTokenForVersion(version: number): string {
  return `B${version + 1}`;
}

export function firstPageCap(gate: number): number {
  return GUIDE_FIRST_CAP[gate] ?? REST_PAGE_CAP;
}

export function floorGuideSpec(gate: number): FloorGuideSpec | null {
  const special = GUIDE_GATES.find((g) => g.gate === gate);
  if (!special) return null;
  const floor = gateFloor(gate);
  return {
    area: special.area,
    reserveHeightMm: special.area === 'large' ? 46 : 24,
    title:
      special.area === 'large'
        ? `${floor === 0 ? '楼下' : '楼上'}楼层导引 · 大面积预留版（首张上限 ${special.cap} 座）`
        : `${floor === 0 ? '楼下' : '楼上'}楼层导引 · 小面积预留版（首张上限 ${special.cap} 座）`,
    aisleAfterSeat: floor === 0 ? 60 : 47,
    wheelRow: floor === 0 ? 4 : 7,
    wheelSeat: 5,
  };
}

/**
 * 生成一个入口的 760 条样本记录。公式与附件 record() 一致；
 * firstClosed 仅作用于该入口第一席（修订按钮切换的就是它）。
 */
export function buildGateRecords(gate: number, firstClosed = false): PrintSeatRecord[] {
  if (!Number.isInteger(gate) || gate < 0 || gate >= GATE_COUNT) {
    throw new Error(`非法入口下标: ${gate}`);
  }
  const floor = gateFloor(gate);
  const gateInFloor = gate % GATES_PER_FLOOR;
  const records: PrintSeatRecord[] = new Array(SEATS_PER_GATE);
  for (let index = 0; index < SEATS_PER_GATE; index += 1) {
    const localIndex = index % SEATS_PER_GATE_ROW;
    const row = Math.floor(index / SEATS_PER_GATE_ROW) + 1; // 1..38
    const seatNo = gateInFloor * SEATS_PER_GATE_ROW + localIndex + 1; // 1..120
    const id = `L${floor + 1}-R${String(row).padStart(2, '0')}-S${String(seatNo).padStart(3, '0')}`;

    // 附件的轮椅/陪同标记位置（与座席模型 WHEELCHAIR 一致）。
    const isWheelAnchor = (gate === 0 && row === 4) || (gate === 6 && row === 7);
    let mark: PairMark = 'SEAT';
    let kind: SeatKind = 'normal';
    if (isWheelAnchor && seatNo === 5) {
      mark = 'W';
      kind = 'wheel';
    } else if (isWheelAnchor && seatNo === 6) {
      mark = 'C';
      kind = 'companion';
    }

    const closed = index === 0 ? firstClosed : false;
    records[index] = {
      id,
      gate,
      floor,
      gateInFloor,
      globalGateNo: gate + 1,
      floorGateNo: gateInFloor + 1,
      row,
      seatNo,
      localCol: localIndex,
      kind,
      mark,
      pairId: null,
      closed,
      status: closed ? 'CLOSED' : 'OPEN',
    };
  }

  // 回填成对 id（W ↔ C 相邻两条）。
  for (let i = 0; i < records.length; i += 1) {
    const r = records[i];
    if (r.kind === 'wheel' && records[i + 1]?.kind === 'companion') {
      r.pairId = records[i + 1].id;
      records[i + 1].pairId = r.id;
    }
  }
  return records;
}

/**
 * 成对保护的 A4 分页。返回的每页 records 顺序与样本顺序一致；
 * 同页记录数严格不超过该页容量，且 W/C 永不同页分裂。
 */
export function paginateGate(gate: number, records: PrintSeatRecord[]): PrintPage[] {
  const pages: PrintPage[] = [];
  let i = 0;
  let pageIndex = 0;
  while (i < records.length) {
    const firstOfGate = pageIndex === 0;
    const capacity = firstOfGate ? firstPageCap(gate) : REST_PAGE_CAP;
    const pageRecords: PrintSeatRecord[] = [];
    let count = 0;
    while (i < records.length && count < capacity) {
      const r = records[i];
      // 原子对保护：若当前页再装 W+C 会超过容量，则在 W 之前换页。
      if (r.kind === 'wheel' && records[i + 1]?.kind === 'companion' && count + 2 > capacity) {
        break;
      }
      pageRecords.push(r);
      count += 1;
      i += 1;
      if (r.kind === 'wheel' && records[i]?.kind === 'companion') {
        pageRecords.push(records[i]);
        count += 1;
        i += 1;
      }
    }
    pages.push({
      gate,
      pageNo: pages.length + 1,
      pageCount: 0, // 下方回填
      capacity,
      firstOfGate,
      guide: firstOfGate ? floorGuideSpec(gate) : null,
      records: pageRecords,
    });
    pageIndex += 1;
  }
  const total = pages.length;
  for (const p of pages) p.pageCount = total;
  return pages;
}

/** 构建某个入口某个版本的完整排版快照（记录 + 分页）。 */
export function buildGateLayout(gate: number, version: number): GateLayout {
  if (!Number.isInteger(version) || version < 0) throw new Error(`非法批次版本: ${version}`);
  const firstSeatClosed = version % 2 === 1;
  const records = buildGateRecords(gate, firstSeatClosed);
  const pages = paginateGate(gate, records);
  return {
    gate,
    version,
    batchToken: batchTokenForVersion(version),
    firstSeatClosed,
    records,
    pages,
    recordCount: records.length,
    pageCount: pages.length,
  };
}

/** 全量 12 入口、指定各入口版本的布局（纯数据）。 */
export function buildFullLayout(versions: number[]): GateLayout[] {
  return Array.from({ length: GATE_COUNT }, (_, gate) =>
    buildGateLayout(gate, versions[gate] ?? 0),
  );
}

export interface ArchiveKey {
  gate: number;
  version: number;
  key: string;
}

export const archiveKey = (gate: number, version: number): string => `${gate}:${version}`;

type Listener = () => void;

/**
 * 打印批次归档 + 运行遥测存储（单例，React 组件与 window API 共用）。
 * 所有状态都在浏览器内存中（与附件 print 页一致：冷开即全新首印状态）。
 */
export class PrintManifestStore {
  /** 与附件 current 同义：每个入口的 0 基修订计数。 */
  readonly currentVersion: number[] = new Array(GATE_COUNT).fill(0);
  selectedGate = 0;
  /** 首次整场全印是否已发出（附件 issued）。 */
  issued = false;
  /** 附件 prepared 兼容字段：最近一次 create 的汇总。 */
  prepared: { records: number; ms: number; gates: number[] } = { records: 0, ms: 0, gates: [] };

  /** 归档：`${gate}:${version}` -> 当时的完整排版快照（供旧批次重印）。 */
  private readonly archive = new Map<string, GateLayout>();
  /** 归档键的插入顺序（用于“首批批次”等查找）。 */
  private readonly archiveOrder: string[] = [];
  readonly runs: PrintRun[] = [];
  private runSeq = 0;
  private listeners = new Set<Listener>();

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  setSelectedGate(gate: number): void {
    if (gate !== this.selectedGate) {
      this.selectedGate = gate;
      this.emit();
    }
  }

  /** 修订所选入口：版本 +1（切换第一席封座），返回新版本号。 */
  reviseSelected(): number {
    const g = this.selectedGate;
    this.currentVersion[g] += 1;
    this.emit();
    return this.currentVersion[g];
  }

  /**
   * 取得（必要时归档）某入口某版本的布局快照。
   * 同一 gate+version 的连续补印复用同一份已排版记录，不重复占用归档。
   */
  obtainLayout(gate: number, version: number): GateLayout {
    const key = archiveKey(gate, version);
    let layout = this.archive.get(key);
    if (!layout) {
      layout = buildGateLayout(gate, version);
      this.archive.set(key, layout);
      this.archiveOrder.push(key);
    }
    return layout;
  }

  /** 首次全印：把 12 个入口的现行（初始均 v0=B1）快照全部归档。 */
  issueFullSet(): GateLayout[] {
    this.issued = true;
    return Array.from({ length: GATE_COUNT }, (_, gate) =>
      this.obtainLayout(gate, this.currentVersion[gate]),
    );
  }

  /** 所选入口现行版本布局（补印按钮）。 */
  currentLayoutForSelected(): GateLayout {
    return this.obtainLayout(this.selectedGate, this.currentVersion[this.selectedGate]);
  }

  /** 某入口最早发出的归档批次（附件“重印首批所选入口”）。 */
  earliestArchivedLayout(gate: number): GateLayout | null {
    for (const key of this.archiveOrder) {
      const [gStr] = key.split(':');
      if (Number(gStr) === gate) return this.archive.get(key) ?? null;
    }
    return null;
  }

  archivedLayout(gate: number, version: number): GateLayout | null {
    return this.archive.get(archiveKey(gate, version)) ?? null;
  }

  /** 某入口已归档的批次版本列表（升序）。 */
  archivedVersionsForGate(gate: number): number[] {
    return this.archiveOrder
      .filter((k) => Number(k.split(':')[0]) === gate)
      .map((k) => Number(k.split(':')[1]))
      .sort((a, b) => a - b);
  }

  /** 浏览器保留供重印的已排版记录总数（所有归档快照的记录数之和）。 */
  retainedRecords(): number {
    let sum = 0;
    for (const layout of this.archive.values()) sum += layout.recordCount;
    return sum;
  }

  archiveSnapshotCount(): number {
    return this.archive.size;
  }

  archiveSummary(): Array<{
    key: string;
    gate: number;
    version: number;
    batchToken: string;
    recordCount: number;
    pageCount: number;
    firstSeatClosed: boolean;
  }> {
    return this.archiveOrder.map((key) => {
      const l = this.archive.get(key)!;
      return {
        key,
        gate: l.gate,
        version: l.version,
        batchToken: l.batchToken,
        recordCount: l.recordCount,
        pageCount: l.pageCount,
        firstSeatClosed: l.firstSeatClosed,
      };
    });
  }

  recordRun(
    run: Omit<PrintRun, 'seq' | 'at' | 'isoAt' | 'retainedRecordsAfter' | 'archiveSnapshotsAfter'>,
  ): PrintRun {
    const full: PrintRun = {
      ...run,
      seq: (this.runSeq += 1),
      at: performance.now(),
      isoAt: new Date().toISOString(),
      retainedRecordsAfter: this.retainedRecords(),
      archiveSnapshotsAfter: this.archiveSnapshotCount(),
    };
    this.runs.push(full);
    if (this.runs.length > 200) this.runs.shift();
    this.prepared = {
      records: full.recordsEnteredLayout,
      ms: Math.round(full.formedMs),
      gates: [...full.gates],
    };
    this.emit();
    return full;
  }

  getLastRun(): PrintRun | null {
    return this.runs[this.runs.length - 1] ?? null;
  }

  /** 附件 window.printState() 兼容形状。 */
  printStateCompat(): PrintStateCompat {
    return {
      current: [...this.currentVersion],
      issued: this.issued,
      prepared: { ...this.prepared, gates: [...this.prepared.gates] },
      selected: this.selectedGate,
      batchOfGate: this.currentVersion.map((v) => batchTokenForVersion(v)),
      retainedRecords: this.retainedRecords(),
      runs: [...this.runs],
    };
  }
}

/** 进程级单例：主座席台视图与 /print/ 独立页在各自文档内共享同一模块实例。 */
export const printStore = new PrintManifestStore();
