// 冒険モード：5エリア × 5ステージ
// ステージごとにクリア条件を変え、ただ難しくするだけにしない。
// 各エリアの5つ目は CPU との勝負。

import type { ModeConfig, Goal } from '../game/modes';
import type { Difficulty } from '../game/ai';
import type { SaveData } from './save';
import { FLAVORS } from '../render/sprites';

export interface Area {
  id: number;
  name: string;
  desc: string;
  color: string;
}

export const AREAS: Area[] = [
  { id: 1, name: 'おにぎり村', desc: 'まずは基本。のんびり3種類の具で', color: '#3cc35a' },
  { id: 2, name: 'のりの森', desc: 'ご注文とのりで一気に消そう', color: '#1f6b46' },
  { id: 3, name: '具材の王国', desc: '具が4種類に。にぎりとひっさつを使いこなせ', color: '#ff8a1f' },
  { id: 4, name: 'おじゃま洞窟', desc: '最初からこげだらけ。立て直せるか', color: '#7a6658' },
  { id: 5, name: 'おにぎり城', desc: '5種類・速い流れ。最後は本気の職人と勝負', color: '#ef3b55' },
];

export interface StageDef {
  id: string; // "1-3"
  area: number;
  no: number;
  goal: Goal;
  flavors: number;
  startLevel: number;
  timeLimit?: number;
  garbageRows?: number;
  rain?: { every: number; amount: number };
  cpu?: Difficulty;
  /** CPU だけ最初からこげを持つ（ハンデ） */
  cpuGarbageRows?: number;
  par: number;
}

const S = (d: StageDef) => d;

export const STAGES: StageDef[] = [
  // エリア1 おにぎり村
  S({ id: '1-1', area: 1, no: 1, goal: { type: 'score', target: 1500 }, flavors: 3, startLevel: 1, par: 90 }),
  S({ id: '1-2', area: 1, no: 2, goal: { type: 'chain', target: 2 }, flavors: 3, startLevel: 1, par: 90 }),
  S({ id: '1-3', area: 1, no: 3, goal: { type: 'flavor', target: 15, flavor: 1 }, flavors: 3, startLevel: 1, par: 100 }),
  S({ id: '1-4', area: 1, no: 4, goal: { type: 'nigiri', target: 1 }, flavors: 3, startLevel: 1, par: 120 }),
  S({ id: '1-5', area: 1, no: 5, goal: { type: 'win', target: 1 }, flavors: 3, startLevel: 1, cpu: 'easy', par: 180 }),
  // エリア2 のりの森
  S({ id: '2-1', area: 2, no: 1, goal: { type: 'orders', target: 1 }, flavors: 3, startLevel: 1, par: 120 }),
  S({ id: '2-2', area: 2, no: 2, goal: { type: 'score', target: 3000 }, flavors: 3, startLevel: 2, timeLimit: 90, par: 60 }),
  S({ id: '2-3', area: 2, no: 3, goal: { type: 'orders', target: 2 }, flavors: 3, startLevel: 2, timeLimit: 240, par: 180 }),
  S({ id: '2-4', area: 2, no: 4, goal: { type: 'flavor', target: 25, flavor: 2 }, flavors: 3, startLevel: 2, timeLimit: 120, par: 80 }),
  S({ id: '2-5', area: 2, no: 5, goal: { type: 'win', target: 1 }, flavors: 4, startLevel: 1, cpu: 'easy', par: 200 }),
  // エリア3 具材の王国
  S({ id: '3-1', area: 3, no: 1, goal: { type: 'flavor', target: 30, flavor: 0 }, flavors: 4, startLevel: 2, par: 150 }),
  S({ id: '3-2', area: 3, no: 2, goal: { type: 'nigiri', target: 2 }, flavors: 4, startLevel: 2, par: 200 }),
  S({ id: '3-3', area: 3, no: 3, goal: { type: 'score', target: 5000 }, flavors: 4, startLevel: 3, timeLimit: 120, par: 90 }),
  S({ id: '3-4', area: 3, no: 4, goal: { type: 'special', target: 2 }, flavors: 4, startLevel: 2, par: 200 }),
  S({ id: '3-5', area: 3, no: 5, goal: { type: 'win', target: 1 }, flavors: 4, startLevel: 1, cpu: 'normal', cpuGarbageRows: 2, par: 240 }),
  // エリア4 おじゃま洞窟
  S({ id: '4-1', area: 4, no: 1, goal: { type: 'clearGarbage', target: 1 }, flavors: 4, startLevel: 2, garbageRows: 3, par: 120 }),
  S({ id: '4-2', area: 4, no: 2, goal: { type: 'survive', target: 120 }, flavors: 4, startLevel: 3, timeLimit: 120, rain: { every: 12, amount: 4 }, par: 120 }),
  S({ id: '4-3', area: 4, no: 3, goal: { type: 'garbage', target: 30 }, flavors: 4, startLevel: 2, garbageRows: 2, rain: { every: 15, amount: 4 }, par: 150 }),
  S({ id: '4-4', area: 4, no: 4, goal: { type: 'clearGarbage', target: 1 }, flavors: 4, startLevel: 3, garbageRows: 4, timeLimit: 180, par: 150 }),
  S({ id: '4-5', area: 4, no: 5, goal: { type: 'win', target: 1 }, flavors: 4, startLevel: 2, cpu: 'normal', garbageRows: 2, par: 240 }),
  // エリア5 おにぎり城
  S({ id: '5-1', area: 5, no: 1, goal: { type: 'orders', target: 4 }, flavors: 5, startLevel: 3, par: 240 }),
  S({ id: '5-2', area: 5, no: 2, goal: { type: 'nigiri', target: 2 }, flavors: 5, startLevel: 1, par: 180 }),
  S({ id: '5-3', area: 5, no: 3, goal: { type: 'score', target: 10000 }, flavors: 5, startLevel: 4, par: 240 }),
  S({ id: '5-4', area: 5, no: 4, goal: { type: 'clearGarbage', target: 1 }, flavors: 5, startLevel: 4, garbageRows: 4, timeLimit: 240, par: 180 }),
  S({ id: '5-5', area: 5, no: 5, goal: { type: 'win', target: 1 }, flavors: 5, startLevel: 2, cpu: 'hard', cpuGarbageRows: 5, par: 300 }),
];

export function stageById(id: string) {
  return STAGES.find((s) => s.id === id);
}

export function nextStage(id: string): StageDef | undefined {
  const i = STAGES.findIndex((s) => s.id === id);
  return i >= 0 ? STAGES[i + 1] : undefined;
}

/** 遊べるか：最初のステージ、または1つ前をクリア済み */
export function isUnlocked(s: SaveData, id: string): boolean {
  const i = STAGES.findIndex((x) => x.id === id);
  if (i <= 0) return i === 0;
  return !!s.stages[STAGES[i - 1].id];
}

export function totalStars(s: SaveData): number {
  return Object.values(s.stages).reduce((a, r) => a + (r.stars ?? 0), 0);
}

export function areaCleared(s: SaveData, area: number): boolean {
  return STAGES.filter((x) => x.area === area).every((x) => !!s.stages[x.id]);
}

/** 初クリアのお米 */
export function firstClearReward(st: StageDef) {
  return 20 + st.area * 10 + (st.cpu ? 20 : 0);
}

export function goalText(g: Goal, timeLimit?: number): string {
  const n = g.target.toLocaleString();
  const lim = timeLimit && g.type !== 'survive' ? `${timeLimit}秒以内に ` : '';
  switch (g.type) {
    case 'score':
      return `${lim}スコア ${n} をとる`;
    case 'nigiri':
      return `${lim}にぎりを ${n}回 つくる`;
    case 'chain':
      return `${lim}${n}れんさ を出す`;
    case 'flavor':
      return `${lim}${FLAVORS[g.flavor ?? 0].name}を ${n}こ 消す`;
    case 'orders':
      return `${lim}ご注文を ${n}回 達成する`;
    case 'special':
      return `${lim}ひっさつを ${n}回 使う`;
    case 'garbage':
      return `${lim}こげを ${n}こ 消す`;
    case 'clearGarbage':
      return `${lim}最初のこげを ぜんぶ消す`;
    case 'win':
      return `${lim}CPUに勝つ`;
    case 'survive':
      return `降ってくるこげに負けず ${g.target}秒 生き残る`;
  }
}

/** プレイ中の目標欄に出す短い言葉 */
export function goalHud(g: Goal): string {
  switch (g.type) {
    case 'score':
      return 'スコア';
    case 'nigiri':
      return 'にぎり';
    case 'chain':
      return `${g.target}れんさ`;
    case 'flavor':
      return `${FLAVORS[g.flavor ?? 0].name}を消す`;
    case 'orders':
      return 'ご注文';
    case 'special':
      return 'ひっさつ';
    case 'garbage':
      return 'こげ消し';
    case 'clearGarbage':
      return 'こげ全消し';
    case 'win':
      return 'CPUに勝つ';
    case 'survive':
      return '生き残る';
  }
}

export function stageConfig(st: StageDef): ModeConfig {
  return {
    kind: 'stage',
    key: `stage-${st.id}`,
    name: `ステージ ${st.id}`,
    cpu: st.cpu,
    flavors: st.flavors,
    level: st.cpu ? 'time' : 'cleared',
    startLevel: st.startLevel,
    timeLimit: st.timeLimit,
    garbageRows: st.garbageRows,
    cpuGarbageRows: st.cpuGarbageRows,
    rain: st.rain,
    goal: st.goal,
    missions: false,
    par: st.par,
  };
}
