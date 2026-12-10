// とくべつルール（特殊ルールモード）
//
// ゲームの処理は通常モードと同じ Match / Board をそのまま使い、
// 違いは ModeConfig（ルール設定）と、記録・ランクの付け方だけにしている。
// ここを変えても、ひとりでエンドレス・CPU戦・冒険モードには影響しない。

import type { ModeConfig } from '../game/modes';
import type { MatchEnd } from '../game/match';
import type { SaveData } from './save';
import { FLAVORS } from '../render/sprites';

export type SpecialId = 'time' | 'garbage' | 'color';

export interface SpecialMode {
  id: SpecialId;
  name: string;
  /** メニューに出す一行説明 */
  catch: string;
  /** 開始前に見せるルール */
  rules: string[];
  color: string;
  /** 記録のくらべ方：スコアは大きいほど、タイムは小さいほど良い */
  metric: 'score' | 'time';
  /** ランク（★1/★2/★3）の境目。score は以上、time は以内 */
  ranks: [number, number, number];
  /** はじめてそのランクに届いたときのお米 */
  rankReward: [number, number, number];
}

export const SPECIALS: SpecialMode[] = [
  {
    id: 'time',
    name: 'タイムアタック',
    catch: '2分間でハイスコアをねらえ！',
    rules: ['制限時間は2分', '時間がたつほど落ちるのが速くなる', '具は4種類・こげは降ってこない'],
    color: '#ff8a1f',
    metric: 'score',
    ranks: [3000, 7000, 14000],
    rankReward: [20, 40, 80],
  },
  {
    id: 'garbage',
    name: 'おじゃま地獄',
    catch: 'こげだらけの盤面を立て直せ！',
    rules: ['最初からこげが6段', '盤面のこげを全部消したらクリア', '8秒ごとに、こげが3こ降ってくる'],
    color: '#7a4b2a',
    metric: 'time',
    ranks: [9999, 90, 40],
    rankReward: [30, 50, 100],
  },
  {
    id: 'color',
    name: '色しばり',
    catch: '具は2種類だけ。つながりすぎに注意！',
    rules: ['具は2種類だけ（日がわり）', '制限時間は3分', 'すぐつながるので、連鎖の組み方が変わる'],
    color: '#2f8fd8',
    metric: 'score',
    ranks: [8000, 18000, 35000],
    rankReward: [20, 40, 80],
  },
];

export function specialById(id: string): SpecialMode | undefined {
  return SPECIALS.find((s) => s.id === id);
}

export const specialKey = (id: SpecialId) => `sp-${id}`;

/** 色しばりで使う2種類（日がわり）。日付から決めるので、その日は誰でも同じ組み合わせ */
export function colorPair(date = new Date()): [number, number] {
  const pairs: [number, number][] = [];
  for (let a = 0; a < FLAVORS.length; a++) for (let b = a + 1; b < FLAVORS.length; b++) pairs.push([a, b]);
  const day = Math.floor((date.getTime() - date.getTimezoneOffset() * 60000) / 86400000);
  return pairs[((day % pairs.length) + pairs.length) % pairs.length];
}

export function specialConfig(id: SpecialId, date = new Date()): ModeConfig {
  const base = { kind: 'special' as const, key: specialKey(id), missions: false };
  switch (id) {
    case 'time':
      return { ...base, name: 'タイムアタック', flavors: 4, level: 'time', startLevel: 2, timeLimit: 120 };
    case 'garbage':
      return {
        ...base,
        name: 'おじゃま地獄',
        flavors: 4,
        level: 'time',
        garbageRows: 6,
        rain: { every: 8, amount: 3 },
        goal: { type: 'clearGarbage', target: 0 },
      };
    case 'color':
      return { ...base, name: '色しばり', flavors: 2, flavorSet: colorPair(date), level: 'time', startLevel: 2, timeLimit: 180 };
  }
}

/** このプレイの記録値（記録にならないときは null） */
export function runValue(sp: SpecialMode, end: MatchEnd, score: number, time: number): number | null {
  if (sp.metric === 'time') return end.success ? Math.max(1, Math.floor(time)) : null;
  return score > 0 ? score : null;
}

export function isBetter(sp: SpecialMode, v: number, prev: number | undefined): boolean {
  if (prev === undefined || prev <= 0) return true;
  return sp.metric === 'time' ? v < prev : v > prev;
}

/** 記録値から何つ星か（0〜3） */
export function rankOf(sp: SpecialMode, v: number | null | undefined): number {
  if (v === null || v === undefined || v <= 0) return 0;
  let n = 0;
  for (let i = 0; i < 3; i++) if (sp.metric === 'time' ? v <= sp.ranks[i] : v >= sp.ranks[i]) n = i + 1;
  return n;
}

export function rankText(sp: SpecialMode, i: number): string {
  const v = sp.ranks[i];
  if (sp.metric === 'time' && v >= 9999) return 'クリア';
  if (sp.metric === 'time') return `${Math.floor(v / 60)}:${(v % 60).toString().padStart(2, '0')}以内にクリア`;
  return `${v.toLocaleString()}点以上`;
}

export function fmtValue(sp: SpecialMode, v: number): string {
  return sp.metric === 'time' ? `${Math.floor(v / 60)}:${(v % 60).toString().padStart(2, '0')}` : `${v.toLocaleString()}点`;
}

export interface SpecialRecordResult {
  value: number | null;
  prev?: number;
  newBest: boolean;
  rank: number;
  prevRank: number;
  reward: number;
}

/**
 * 記録を保存データに書きこむ（save.modes を使う：best / plays / clears）。
 * ランクが初めて上がったら、上がった分のお米をわたす。
 */
export function recordSpecial(sv: SaveData, sp: SpecialMode, end: MatchEnd, score: number, time: number): SpecialRecordResult {
  const key = specialKey(sp.id);
  const rec = sv.modes[key] ?? { best: 0, plays: 0, clears: 0 };
  const value = runValue(sp, end, score, time);
  const prev = rec.best > 0 ? rec.best : undefined;
  const prevRank = rankOf(sp, prev);
  rec.plays++;
  if (sp.metric === 'time' ? end.success : end.reason === 'timeUp') rec.clears++;
  const newBest = value !== null && isBetter(sp, value, prev);
  if (newBest) rec.best = value!;
  sv.modes[key] = rec;
  const rank = rankOf(sp, rec.best);
  let reward = 0;
  for (let i = prevRank; i < rank; i++) reward += sp.rankReward[i];
  sv.coins += reward;
  return { value, prev, newBest, rank, prevRank, reward };
}

/** その特殊モードの今までのランク */
export function specialRank(sv: SaveData, id: SpecialId): number {
  const sp = specialById(id)!;
  const rec = sv.modes[specialKey(id)];
  return rankOf(sp, rec?.best);
}
