import {
  COLS,
  ROWS,
  EMPTY,
  GARBAGE,
  NORI,
  FLAVOR_COUNT,
  Grid,
  idx,
  newGrid,
  applyGravity,
  findClear,
  findSpecialClear,
  findGroups,
  scoreClear,
  ClearResult,
  FallMove,
  isUp,
} from './core';

export type PieceKind = 'pair' | 'nori';
export interface Piece {
  kind: PieceKind;
  a: number;
  b: number;
}

/**
 * 操作中のピース。a が軸、b は rot で位置が変わる（ぷよぷよと同じ4方向回転）
 * rot 0: 右 / 1: 下 / 2: 左 / 3: 上
 */
export interface Active extends Piece {
  r: number;
  c: number;
  rot: number;
}

export interface Order {
  flavor: number;
  need: number;
  have: number;
}

export type GameEvent =
  | { type: 'move' }
  | { type: 'rotate' }
  | { type: 'lock'; hard: boolean; dist: number }
  | { type: 'clear'; res: ClearResult; chain: number; score: number; attack: number }
  | { type: 'chainEnd'; chain: number }
  | { type: 'order'; order: Order }
  | { type: 'garbageDrop'; n: number }
  | { type: 'gaugeFull' }
  | { type: 'special' }
  | { type: 'gameover' };

type Phase = 'fall' | 'gravity' | 'clearing' | 'dead' | 'idle';

export const CLEAR_TIME = 0.42;
export const SPAWN_C = 4;
export const GAUGE_MAX = 50;
const LOCK_DELAY = 0.45;
const MAX_LOCK_RESETS = 14;
const MAX_GARBAGE_DROP = 14;
export const ROT_OFFS: [number, number][] = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

export interface CellAnim {
  c: number;
  from: number;
  to: number;
  v: number;
  t: number;
  dur: number;
}

export class Board {
  grid: Grid = newGrid();
  phase: Phase = 'idle';
  active: Active | null = null;
  /** ピースが出るたびに増える番号（描画側で新ピースを検知する用） */
  pieceId = 0;
  queue: Piece[] = [];
  /** 描画用: 落下中のセル（grid には到着後の位置で入っている） */
  anims: CellAnim[] = [];
  /** 描画用: 着地バウンド */
  bounce = new Map<number, number>();
  clearing: ClearResult | null = null;
  clearT = 0;

  fallInterval = 0.75;
  softDrop = false;
  /** 出てくる具の種類数（3〜5）。レベルで増える */
  flavorCount = 3;
  /** 使う具の番号（色しばり用）。null なら 0 から順に */
  flavorSet: number[] | null = null;
  private fallTimer = 0;
  private lockTimer = 0;
  private lockResets = 0;
  grounded = false;
  chain = 0;
  pending = 0; // 受け取る予定のおじゃま
  private garbageDroppedThisTurn = false;
  private noriQueued = false;
  /** 必殺技の間、操作中ピースを預かる */
  private held: Active | null = null;

  gauge = 0;
  score = 0;
  totalCleared = 0;
  maxChain = 0;
  nigiriCount = 0;
  ordersDone = 0;
  specialsUsed = 0;
  order: Order;

  onEvent: (e: GameEvent) => void = () => {};

  constructor(private rng: () => number, private orderRng: () => number) {
    this.order = this.makeOrder();
  }

  start(garbageRows = 0) {
    this.grid = newGrid();
    if (garbageRows > 0) this.fillGarbageRows(garbageRows);
    this.order = this.makeOrder();
    this.queue = [this.randomPiece(), this.randomPiece()];
    this.spawn();
  }

  /** 下から n 段をこげで埋める（ところどころに具をまぜて、崩すきっかけを作る） */
  private fillGarbageRows(n: number) {
    const rows = Math.min(n, ROWS - 4);
    for (let r = ROWS - rows; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const mix = this.orderRng() < 0.3;
        const set = this.flavorSet;
        const f = set && set.length ? set[Math.floor(this.orderRng() * set.length)] : Math.floor(this.orderRng() * this.flavorCount);
        this.grid[idx(r, c)] = mix ? f : GARBAGE;
      }
    }
    // 最初から消えてしまう組み合わせは、こげに置きかえる
    for (let guard = 0; guard < 20; guard++) {
      const groups = findGroups(this.grid);
      if (!groups.length) break;
      for (const g of groups) this.grid[g[0]] = GARBAGE;
    }
  }

  /** 盤面に残っているこげの数 */
  garbageCount(): number {
    let n = 0;
    for (let i = 0; i < this.grid.length; i++) if (this.grid[i] === GARBAGE) n++;
    return n;
  }

  get dead() {
    return this.phase === 'dead';
  }

  get gaugeFull() {
    return this.gauge >= GAUGE_MAX;
  }

  private randomPiece(): Piece {
    const n = Math.min(FLAVOR_COUNT, Math.max(1, this.flavorCount));
    // 乱数は常に2回引く（種類数が違っても両者の並びがずれないように）
    const x = this.rng();
    const y = this.rng();
    const set = this.flavorSet;
    if (set && set.length) return { kind: 'pair', a: set[Math.floor(x * set.length)], b: set[Math.floor(y * set.length)] };
    return { kind: 'pair', a: Math.floor(x * n), b: Math.floor(y * n) };
  }

  private makeOrder(): Order {
    const need = Math.min(18, 8 + this.ordersDone * 2);
    const set = this.flavorSet;
    const r = this.orderRng();
    return { flavor: set && set.length ? set[Math.floor(r * set.length)] : Math.floor(r * this.flavorCount), need, have: 0 };
  }

  activeCells(p: Active | null = this.active): { r: number; c: number; v: number; dr: number; dc: number }[] {
    if (!p) return [];
    if (p.kind === 'nori') return [{ r: p.r, c: p.c, v: NORI, dr: 0, dc: 0 }];
    const [dr, dc] = ROT_OFFS[p.rot & 3];
    return [
      { r: p.r, c: p.c, v: p.a, dr: 0, dc: 0 },
      { r: p.r + dr, c: p.c + dc, v: p.b, dr, dc },
    ];
  }

  private fits(p: Active): boolean {
    for (const cell of this.activeCells(p)) {
      if (cell.c < 0 || cell.c >= COLS || cell.r < 0 || cell.r >= ROWS) return false;
      if (this.grid[idx(cell.r, cell.c)] !== EMPTY) return false;
    }
    return true;
  }

  private spawn() {
    if (this.noriQueued) {
      this.noriQueued = false;
      this.queue.unshift({ kind: 'nori', a: NORI, b: NORI });
    }
    const next = this.queue.shift()!;
    while (this.queue.length < 2) this.queue.push(this.randomPiece());
    const p: Active = { ...next, r: 0, c: SPAWN_C, rot: 0 };
    this.active = p;
    this.pieceId++;
    this.resetFallState();
    this.garbageDroppedThisTurn = false;
    if (!this.fits(p)) {
      this.active = null;
      this.phase = 'dead';
      this.onEvent({ type: 'gameover' });
      return;
    }
    this.phase = 'fall';
  }

  private resetFallState() {
    this.fallTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.grounded = false;
  }

  /** 落下の途中（0〜1）。なめらかに描くために使う */
  fallFrac(): number {
    if (this.phase !== 'fall' || !this.active || this.grounded) return 0;
    const interval = this.softDrop ? Math.min(this.fallInterval, 0.035) : this.fallInterval;
    return Math.min(0.999, this.fallTimer / interval);
  }

  // ---------- 入力 ----------
  move(dc: number): boolean {
    if (this.phase !== 'fall' || !this.active) return false;
    const p = { ...this.active, c: this.active.c + dc };
    if (!this.fits(p)) return false;
    this.active = p;
    this.afterManipulate();
    this.onEvent({ type: 'move' });
    return true;
  }

  /** 列を直接指定（ドラッグ操作用）。途中の壁は越えない */
  moveTo(c: number) {
    if (!this.active) return;
    const step = Math.sign(c - this.active.c);
    while (step && this.active && this.active.c !== c) {
      if (!this.move(step)) break;
    }
  }

  /** 回転（dir: 1 = 時計回り, -1 = 反時計回り）。壁や床に当たったら軸をずらす */
  rotate(dir = 1) {
    if (this.phase !== 'fall' || !this.active || this.active.kind !== 'pair') return;
    const cur = this.active;
    const rot = (cur.rot + dir + 4) & 3;
    const [dr, dc] = ROT_OFFS[rot];
    const kicks: [number, number][] = [
      [0, 0],
      [-dr, -dc],
      [-1, 0],
    ];
    for (const [kr, kc] of kicks) {
      const p: Active = { ...cur, rot, r: cur.r + kr, c: cur.c + kc };
      if (this.fits(p)) {
        this.active = p;
        this.afterManipulate();
        this.onEvent({ type: 'rotate' });
        return;
      }
    }
    // 縦向きで左右がふさがっている時は上下入れかえ（クイックターン）
    if (cur.rot === 1 || cur.rot === 3) {
      this.active = { ...cur, a: cur.b, b: cur.a };
      this.afterManipulate();
      this.onEvent({ type: 'rotate' });
    }
  }

  hardDrop() {
    if (this.phase !== 'fall' || !this.active) return;
    let dist = 0;
    let cur: Active = this.active;
    for (;;) {
      const p: Active = { ...cur, r: cur.r + 1 };
      if (!this.fits(p)) break;
      cur = p;
      dist++;
    }
    this.active = cur;
    this.lock(true, dist);
  }

  /** 必殺技「ぜんぶにぎり」 */
  special(): boolean {
    if (!this.gaugeFull || this.phase !== 'fall' || !this.active) return false;
    const res = findSpecialClear(this.grid);
    this.gauge = 0;
    this.specialsUsed++;
    this.held = this.active;
    this.active = null;
    this.chain = 0;
    this.onEvent({ type: 'special' });
    if (!res.cells.length && !res.garbage.length) {
      this.restoreHeld();
      return true;
    }
    this.startClear(res);
    return true;
  }

  private restoreHeld() {
    const h = this.held!;
    this.held = null;
    let p = { ...h };
    // 下に何かが落ちてきて重なったら上へ逃がす
    while (!this.fits(p) && p.r > 0) p = { ...p, r: p.r - 1 };
    if (!this.fits(p)) {
      this.phase = 'dead';
      this.onEvent({ type: 'gameover' });
      return;
    }
    this.active = p;
    this.resetFallState();
    this.phase = 'fall';
  }

  private afterManipulate() {
    if (this.grounded && this.lockResets < MAX_LOCK_RESETS) {
      this.lockTimer = 0;
      this.lockResets++;
    }
  }

  /** 着地予想（ちぎり後の各セル位置） */
  ghost(): { r: number; c: number; v: number }[] {
    if (!this.active) return [];
    // 下にあるセルから順に置いていく（結果は activeCells と同じ並び）
    const cells = this.activeCells();
    const order = cells.map((_, i) => i).sort((x, y) => cells[y].r - cells[x].r);
    const used = new Set<number>();
    const out: { r: number; c: number; v: number }[] = new Array(cells.length);
    for (const i of order) {
      const cell = cells[i];
      let r = cell.r;
      while (r + 1 < ROWS && this.grid[idx(r + 1, cell.c)] === EMPTY && !used.has(idx(r + 1, cell.c))) r++;
      used.add(idx(r, cell.c));
      out[i] = { r, c: cell.c, v: cell.v };
    }
    return out;
  }

  // ---------- 進行 ----------
  update(dt: number) {
    for (const [k, t] of this.bounce) {
      const nt = t + dt;
      if (nt > 0.2) this.bounce.delete(k);
      else this.bounce.set(k, nt);
    }
    switch (this.phase) {
      case 'fall':
        return this.updateFall(dt);
      case 'gravity': {
        let done = true;
        for (const a of this.anims) {
          if (a.t < a.dur) {
            a.t += dt;
            if (a.t >= a.dur) this.bounce.set(idx(a.to, a.c), 0);
            else done = false;
          }
        }
        if (done) {
          this.anims = [];
          this.afterGravity();
        }
        return;
      }
      case 'clearing':
        this.clearT += dt;
        if (this.clearT >= CLEAR_TIME * (this.clearing?.special ? 1.6 : 1)) {
          const res = this.clearing!;
          for (const i of res.cells) this.grid[i] = EMPTY;
          for (const i of res.garbage) this.grid[i] = EMPTY;
          this.clearing = null;
          this.startGravity();
        }
        return;
    }
  }

  private updateFall(dt: number) {
    const p = this.active!;
    const interval = this.softDrop ? Math.min(this.fallInterval, 0.035) : this.fallInterval;
    const below = { ...p, r: p.r + 1 };
    if (this.fits(below)) {
      this.grounded = false;
      this.fallTimer += dt;
      while (this.fallTimer >= interval) {
        this.fallTimer -= interval;
        const cur = this.active!;
        const nb = { ...cur, r: cur.r + 1 };
        if (!this.fits(nb)) {
          this.fallTimer = 0;
          break;
        }
        this.active = nb;
        if (this.softDrop) this.score += 1;
      }
    } else {
      this.grounded = true;
      this.fallTimer = 0;
      this.lockTimer += dt * (this.softDrop ? 3 : 1);
      if (this.lockTimer >= LOCK_DELAY) this.lock(false, 0);
    }
  }

  private lock(hard: boolean, dist: number) {
    const cells = this.activeCells();
    for (const cell of cells) this.grid[idx(cell.r, cell.c)] = cell.v;
    for (const cell of cells) this.bounce.set(idx(cell.r, cell.c), 0);
    this.active = null;
    this.chain = 0;
    this.onEvent({ type: 'lock', hard, dist });
    this.startGravity();
  }

  private startGravity() {
    const moves: FallMove[] = applyGravity(this.grid);
    if (!moves.length) {
      this.afterGravity();
      return;
    }
    this.anims = moves.map((m) => ({
      c: m.c,
      from: m.from,
      to: m.to,
      v: m.v,
      t: 0,
      dur: 0.06 + 0.045 * Math.sqrt(m.to - m.from) * 1.6,
    }));
    this.phase = 'gravity';
  }

  private startClear(res: ClearResult) {
    this.chain++;
    this.maxChain = Math.max(this.maxChain, this.chain);
    const { score, attack } = scoreClear(res, this.chain);
    this.score += score;
    this.totalCleared += res.cells.length;
    this.nigiriCount += res.nigiri;
    // 必殺ゲージ
    if (!res.special) {
      const before = this.gaugeFull;
      this.gauge = Math.min(GAUGE_MAX, this.gauge + res.cells.length + (this.chain - 1) * 4 + res.nigiri * 12 + res.garbage.length * 0.5);
      if (!before && this.gaugeFull) this.onEvent({ type: 'gaugeFull' });
    }
    // 注文
    const got = res.byFlavor[this.order.flavor] ?? 0;
    if (got > 0 && !res.nori) {
      this.order.have = Math.min(this.order.need, this.order.have + got);
      if (this.order.have >= this.order.need) {
        this.ordersDone++;
        this.noriQueued = true;
        this.score += 300 * this.ordersDone;
        this.onEvent({ type: 'order', order: { ...this.order } });
        this.order = this.makeOrder();
      }
    }
    this.clearing = res;
    this.clearT = 0;
    this.phase = 'clearing';
    this.onEvent({ type: 'clear', res, chain: this.chain, score, attack });
  }

  private afterGravity() {
    const res = findClear(this.grid);
    if (res) {
      this.startClear(res);
      return;
    }
    if (this.chain > 0) {
      this.onEvent({ type: 'chainEnd', chain: this.chain });
      this.chain = 0;
    }
    if (this.held) {
      this.restoreHeld();
      return;
    }
    if (this.pending > 0 && !this.garbageDroppedThisTurn) {
      this.garbageDroppedThisTurn = true;
      this.dropGarbage();
      return;
    }
    this.spawn();
  }

  private dropGarbage() {
    const n = Math.min(this.pending, MAX_GARBAGE_DROP);
    this.pending -= n;
    const cols = [...Array(COLS).keys()].sort(() => this.orderRng() - 0.5);
    const perCol = new Array(COLS).fill(0);
    let placed = 0;
    let k = 0;
    while (placed < n && k < COLS * ROWS) {
      const c = cols[k % COLS];
      k++;
      let r = -1;
      for (let rr = ROWS - 1; rr >= 0; rr--)
        if (this.grid[idx(rr, c)] === EMPTY) {
          r = rr;
          break;
        }
      if (r < 0) continue;
      this.grid[idx(r, c)] = GARBAGE;
      const from = -2 - perCol[c] * 1.2;
      perCol[c]++;
      this.anims.push({ c, from, to: r, v: GARBAGE, t: 0, dur: 0.22 + 0.025 * (r - from) });
      placed++;
    }
    this.onEvent({ type: 'garbageDrop', n: placed });
    if (this.anims.length) this.phase = 'gravity';
    else this.afterGravity();
  }

  /** 危険度（出現位置付近の高さ） 0〜1 */
  danger(): number {
    let top = ROWS;
    for (const c of [SPAWN_C - 1, SPAWN_C, SPAWN_C + 1, SPAWN_C + 2]) {
      for (let r = 0; r < ROWS; r++)
        if (this.grid[idx(r, c)] !== EMPTY) {
          top = Math.min(top, r);
          break;
        }
    }
    return top >= 4 ? 0 : (4 - top) / 4;
  }
}

export { isUp, ROWS, COLS };
