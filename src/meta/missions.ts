// ミッション：1プレイにつき「かんたん・ふつう・むずかしい」を1つずつ出す。
//
// 目標の数値は CPU 同士のシミュレーション（AI「やさしい」を人の代わりにした時の
// 成績分布）を見て、人が十分届く範囲に下げて決めている。
// モードで達成できないもの（ひとりで「CPUに勝つ」等）は出さない。

import type { RunStats } from './runStats';
import type { Difficulty } from '../game/ai';
import { FLAVORS } from '../render/sprites';

export type Tier = 'easy' | 'normal' | 'hard';
export type MissionType =
  | 'score'
  | 'nigiri'
  | 'chain'
  | 'flavor'
  | 'garbage'
  | 'attack'
  | 'win'
  | 'timeScore'
  | 'timeNigiri'
  | 'orders'
  | 'special';

export interface Mission {
  type: MissionType;
  tier: Tier;
  target: number;
  /** flavor ミッションの具 */
  flavor?: number;
  /** 制限時間（秒）つきミッション */
  timeLimit?: number;
  reward: number;
}

export interface MissionContext {
  mode: 'solo' | 'cpu';
  cpu?: Difficulty;
  /** こげが出てくるモードか */
  hasGarbage: boolean;
  /** 最初から出てくる具の種類数 */
  flavors: number;
}

export interface MissionProgress {
  value: number;
  target: number;
  done: boolean;
  failed: boolean;
}

export const TIER_LABEL: Record<Tier, string> = { easy: 'かんたん', normal: 'ふつう', hard: 'むずかしい' };
export const TIER_COLOR: Record<Tier, string> = { easy: '#3cc35a', normal: '#ff8a1f', hard: '#ef3b55' };
export const REWARD: Record<Tier, number> = { easy: 10, normal: 25, hard: 50 };

type Targets = Partial<Record<Tier, number>>;

/** ひとりでエンドレスの目標 */
const SOLO: Partial<Record<MissionType, Targets>> = {
  score: { easy: 3000, normal: 8000, hard: 18000 },
  nigiri: { easy: 1, normal: 2, hard: 4 },
  chain: { easy: 2, normal: 3, hard: 4 },
  flavor: { easy: 20, normal: 45, hard: 90 },
  garbage: { normal: 10, hard: 30 }, // こげはレベル3から降ってくる
  orders: { easy: 1, normal: 3, hard: 6 },
  special: { easy: 1, normal: 2, hard: 4 },
  timeScore: { easy: 800, normal: 1500, hard: 2500 },
  timeNigiri: { normal: 1, hard: 2 },
};

/** CPU 対戦の目標（CPU が強いほど試合が短いので下の倍率で下げる） */
const CPU: Partial<Record<MissionType, Targets>> = {
  score: { easy: 2000, normal: 5000, hard: 12000 },
  nigiri: { easy: 1, normal: 2, hard: 3 },
  chain: { easy: 2, normal: 3, hard: 4 },
  flavor: { easy: 15, normal: 35, hard: 70 },
  garbage: { easy: 5, normal: 20, hard: 50 },
  attack: { easy: 10, normal: 30, hard: 70 },
  orders: { easy: 1, normal: 2, hard: 4 },
  special: { easy: 1, normal: 2, hard: 3 },
  timeScore: { easy: 800, normal: 1500, hard: 2500 },
  timeNigiri: { normal: 1, hard: 2 },
};
const CPU_SCALE: Record<Difficulty, number> = { easy: 1, normal: 0.75, hard: 0.45 };
/** 回数系でも小さすぎると意味がないので、倍率をかけない種類 */
const NO_SCALE: MissionType[] = ['chain', 'timeScore', 'timeNigiri', 'nigiri', 'special', 'orders'];

const TIME_LIMIT: Partial<Record<MissionType, number>> = { timeScore: 60, timeNigiri: 90 };

/** そのモードで出せる（目標, 制限時間）を返す。出せなければ null */
function targetFor(type: MissionType, tier: Tier, ctx: MissionContext): number | null {
  if (type === 'win') {
    if (ctx.mode !== 'cpu' || !ctx.cpu) return null;
    // CPU が強いほど「勝つ」は難しいミッションになる
    const tierOfWin: Record<Difficulty, Tier> = { easy: 'normal', normal: 'hard', hard: 'hard' };
    return tierOfWin[ctx.cpu] === tier ? 1 : null;
  }
  if (type === 'attack' && ctx.mode !== 'cpu') return null;
  if (type === 'garbage' && !ctx.hasGarbage) return null;
  const table = ctx.mode === 'cpu' ? CPU : SOLO;
  const t = table[type]?.[tier];
  if (t === undefined) return null;
  if (ctx.mode === 'cpu' && ctx.cpu && !NO_SCALE.includes(type)) {
    const v = t * CPU_SCALE[ctx.cpu];
    const step = v >= 100 ? 100 : v >= 20 ? 5 : 1;
    return Math.max(1, Math.round(v / step) * step);
  }
  if (ctx.mode === 'cpu' && ctx.cpu === 'hard' && type === 'chain') return Math.max(2, t - 1);
  return t;
}

const ALL_TYPES: MissionType[] = ['score', 'nigiri', 'chain', 'flavor', 'garbage', 'attack', 'win', 'timeScore', 'timeNigiri', 'orders', 'special'];

/**
 * 3つのミッションを作る。
 * - かんたん・ふつう・むずかしいを1つずつ
 * - 3つとも種類が違う
 * - 直前のプレイで出た種類はできるだけ避ける
 */
export function generateMissions(ctx: MissionContext, recent: MissionType[], rand: () => number): Mission[] {
  const used = new Set<MissionType>();
  const out: Mission[] = [];
  for (const tier of ['easy', 'normal', 'hard'] as Tier[]) {
    const candidates = ALL_TYPES.filter((t) => !used.has(t) && targetFor(t, tier, ctx) !== null);
    // 時間制限つきは1プレイに1つまで
    const pool0 = candidates.filter((t) => !((t === 'timeScore' || t === 'timeNigiri') && (used.has('timeScore') || used.has('timeNigiri'))));
    const fresh = pool0.filter((t) => !recent.includes(t));
    const pool = fresh.length ? fresh : pool0.length ? pool0 : candidates;
    if (!pool.length) continue;
    const type = pool[Math.floor(rand() * pool.length)];
    used.add(type);
    const m: Mission = { type, tier, target: targetFor(type, tier, ctx)!, reward: REWARD[tier] };
    if (type === 'flavor') m.flavor = Math.floor(rand() * Math.min(ctx.flavors, 3));
    if (TIME_LIMIT[type]) m.timeLimit = TIME_LIMIT[type];
    out.push(m);
  }
  return out;
}

export function describeMission(m: Mission): string {
  const n = m.target.toLocaleString();
  switch (m.type) {
    case 'score':
      return `スコア ${n} をとる`;
    case 'nigiri':
      return `にぎりを ${n}回 つくる`;
    case 'chain':
      return `${n}れんさ を出す`;
    case 'flavor':
      return `${FLAVORS[m.flavor ?? 0].name}を ${n}こ 消す`;
    case 'garbage':
      return `こげを ${n}こ 消す`;
    case 'attack':
      return `相手にこげを ${n}こ 送る`;
    case 'win':
      return 'CPUに勝つ';
    case 'timeScore':
      return `${m.timeLimit}秒以内に スコア ${n}`;
    case 'timeNigiri':
      return `${m.timeLimit}秒以内に にぎり ${n}回`;
    case 'orders':
      return `ご注文を ${n}回 達成する`;
    case 'special':
      return `ひっさつを ${n}回 使う`;
  }
}

/** 進み具合。done は一度なったら戻らないよう、呼ぶ側で保持すること */
export function missionProgress(m: Mission, s: RunStats): MissionProgress {
  let value = 0;
  switch (m.type) {
    case 'score':
    case 'timeScore':
      value = s.score;
      break;
    case 'nigiri':
    case 'timeNigiri':
      value = s.nigiri;
      break;
    case 'chain':
      value = s.maxChain;
      break;
    case 'flavor':
      value = s.byFlavor[m.flavor ?? 0];
      break;
    case 'garbage':
      value = s.garbage;
      break;
    case 'attack':
      value = s.attack;
      break;
    case 'win':
      value = s.won ? 1 : 0;
      break;
    case 'orders':
      value = s.orders;
      break;
    case 'special':
      value = s.specials;
      break;
  }
  const done = value >= m.target;
  const failed = !done && ((m.timeLimit !== undefined && s.time > m.timeLimit) || (s.ended && !done));
  return { value: Math.min(value, m.target), target: m.target, done, failed };
}

/** プレイ中に追いかける1つ分 */
export class MissionRun {
  done = false;
  failed = false;
  value = 0;
  constructor(public m: Mission) {}

  /** 今回の更新で新しく達成したら true */
  update(s: RunStats): boolean {
    if (this.done || this.failed) return false;
    const p = missionProgress(this.m, s);
    this.value = p.value;
    if (p.done) {
      this.done = true;
      return true;
    }
    if (p.failed) this.failed = true;
    return false;
  }

  get ratio() {
    return this.done ? 1 : Math.min(1, this.value / this.m.target);
  }
}
