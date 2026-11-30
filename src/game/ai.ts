import { COLS, ROWS, EMPTY, Grid, idx, neighbors, isFlavor, resolveAll, columnHeight, NORI, rowOf, colOf, isUp } from './core';
import { SPAWN_C, ROT_OFFS } from './board';
import type { Board, Piece } from './board';

export type Difficulty = 'easy' | 'normal' | 'hard';

interface Plan {
  c: number; // 軸の列
  rot: number;
  value: number;
}

const SETTINGS: Record<Difficulty, { think: number; step: number; noise: number; ply2: boolean; hard: boolean; patience: number }> = {
  easy: { think: 0.65, step: 0.22, noise: 35, ply2: false, hard: false, patience: 0.3 },
  normal: { think: 0.35, step: 0.11, noise: 10, ply2: false, hard: false, patience: 0.8 },
  hard: { think: 0.25, step: 0.09, noise: 2, ply2: true, hard: true, patience: 1 },
};

/** 置いた時の (列, 行オフセット, 具) を返す */
function cellsOf(piece: Piece, c: number, rot: number): { c: number; dr: number; v: number }[] {
  if (piece.kind === 'nori') return [{ c, dr: 0, v: NORI }];
  const [dr, dc] = ROT_OFFS[rot];
  return [
    { c, dr: 0, v: piece.a },
    { c: c + dc, dr, v: piece.b },
  ];
}

function place(g: Grid, piece: Piece, c: number, rot: number): Grid | null {
  const out = g.slice() as Grid;
  const cells = cellsOf(piece, c, rot);
  const minDr = Math.min(...cells.map((x) => x.dr));
  for (const cell of cells) {
    if (cell.c < 0 || cell.c >= COLS) return null;
    const r = cell.dr - minDr; // 0 or 1
    if (out[idx(r, cell.c)] !== EMPTY) return null;
    out[idx(r, cell.c)] = cell.v;
  }
  return out;
}

function reachable(g: Grid, piece: Piece, c: number, rot: number): boolean {
  const cols = cellsOf(piece, c, rot).map((x) => x.c);
  const lo = Math.min(SPAWN_C, ...cols);
  const hi = Math.max(SPAWN_C + 1, ...cols);
  for (let cc = lo; cc <= hi; cc++) if (g[idx(0, cc)] !== EMPTY || g[idx(1, cc)] !== EMPTY) return false;
  return true;
}

function placements(piece: Piece): [number, number][] {
  const out: [number, number][] = [];
  const rots = piece.kind === 'nori' ? [0] : piece.a === piece.b ? [0, 1] : [0, 1, 2, 3];
  for (const rot of rots) for (let c = 0; c < COLS; c++) out.push([c, rot]);
  return out;
}

/** 盤面の「伸びしろ」評価 */
function evaluate(g: Grid, patience: number): number {
  let v = 0;
  let maxH = 0;
  let bump = 0;
  let prevH = -1;
  for (let c = 0; c < COLS; c++) {
    const h = columnHeight(g, c);
    maxH = Math.max(maxH, h);
    if (prevH >= 0) bump += Math.abs(h - prevH);
    prevH = h;
    if (c >= 4 && c <= 7 && h > ROWS - 4) v -= 400 * (h - (ROWS - 4));
  }
  v -= maxH * maxH * 1.2;
  v -= bump * 1.5;
  // 2つ組・にぎり予備軍
  for (let i = 0; i < g.length; i++) {
    const f = g[i];
    if (!isFlavor(f)) continue;
    const ns = neighbors(rowOf(i), colOf(i));
    let same = 0;
    let empty = 0;
    for (const n of ns) {
      if (g[n] === f) same++;
      else if (g[n] === EMPTY) empty++;
    }
    v += same * 3 * patience + (same === 2 && empty >= 1 ? 6 * patience : 0);
    // 上が空いている ▲ の上に同じ具を置けば伸びる
    if (isUp(rowOf(i), colOf(i)) === false && empty) v += 0.5;
  }
  return v;
}

export function bestPlans(board: Board, diff: Difficulty, rand: () => number): Plan[] {
  const st = SETTINGS[diff];
  const cur = board.active;
  if (!cur) return [];
  const piece: Piece = { kind: cur.kind, a: cur.a, b: cur.b };
  const next = board.queue[0];
  const plans: Plan[] = [];
  const danger = board.danger();
  for (const [c, rot] of placements(piece)) {
    if (!reachable(board.grid, piece, c, rot)) continue;
    const g = place(board.grid, piece, c, rot);
    if (!g) continue;
    const sim = resolveAll(g);
    // 危ない時ほど即消しを重視、余裕がある時は大きい攻撃を狙う
    const atk = sim.attack;
    let value = atk >= 4 || danger > 0.3 ? atk * 60 + sim.chain * 40 : atk * 30 * (1 - st.patience * 0.5) + sim.cleared * 4;
    value += sim.nigiri * 50;
    value += evaluate(sim.grid, st.patience);
    if (st.ply2 && next) {
      let best = -1e9;
      for (const [c2, r2] of placements(next)) {
        if (r2 >= 2) continue; // 先読みは半分だけ（速度優先）
        const g2 = place(sim.grid, next, c2, r2);
        if (!g2) continue;
        const sim2 = resolveAll(g2);
        const v2 = sim2.attack * 50 + sim2.nigiri * 40 + evaluate(sim2.grid, st.patience);
        if (v2 > best) best = v2;
      }
      if (best > -1e9) value += best * 0.6;
    }
    value += (rand() - 0.5) * st.noise * 2;
    plans.push({ c, rot, value });
  }
  plans.sort((a, b) => b.value - a.value);
  return plans;
}

/** CPU の手を実際の入力に変換して少しずつ操作する */
export class AiDriver {
  private plan: Plan | null = null;
  private timer = 0;
  private lastActive: unknown = null;
  private rotTries = 0;
  constructor(private board: Board, public diff: Difficulty, private rand: () => number) {}

  update(dt: number) {
    const b = this.board;
    if (b.phase !== 'fall' || !b.active) {
      this.plan = null;
      this.lastActive = null;
      b.softDrop = false;
      return;
    }
    const st = SETTINGS[this.diff];
    if (b.gaugeFull && (b.danger() > 0 || this.rand() < dt * (this.diff === 'easy' ? 0.15 : 0.4))) {
      b.special();
      return;
    }
    if (this.lastActive !== b.queue[0]) {
      // 新しいピース
      this.lastActive = b.queue[0];
      this.plan = null;
      b.softDrop = false;
      this.timer = -st.think;
    }
    this.timer += dt;
    if (!this.plan && this.timer >= 0) {
      const plans = bestPlans(b, this.diff, this.rand);
      if (this.diff === 'easy' && plans.length > 3 && this.rand() < 0.35) this.plan = plans[Math.floor(this.rand() * 3)];
      else this.plan = plans[0] ?? { c: b.active.c, rot: b.active.rot, value: 0 };
      this.rotTries = 0;
    }
    if (!this.plan) return;
    while (this.timer >= st.step) {
      this.timer -= st.step;
      const p = b.active!;
      if (p.kind === 'pair' && p.rot !== this.plan.rot && this.rotTries < 4) {
        b.rotate(((this.plan.rot - p.rot + 4) & 3) === 3 ? -1 : 1);
        this.rotTries++;
      } else if (p.c !== this.plan.c) {
        if (!b.move(Math.sign(this.plan.c - p.c))) this.plan.c = p.c;
      } else {
        if (st.hard) b.hardDrop();
        else b.softDrop = true;
        return;
      }
      if (!b.active) return;
    }
  }
}
