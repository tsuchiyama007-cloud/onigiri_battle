// 実績と称号
//
// 実績は「通算の記録（totals）」と「自己ベスト（records）」から判定する。
// 一度解除したら save.achievements に日時つきで残る。
// 一部の実績は称号になり、タイトル画面で付け替えられる。

import type { SaveData } from './save';
import { STAGES, areaCleared, totalStars } from './stages';
import { SPECIALS, specialKey, specialRank } from './specials';

export interface Achievement {
  id: string;
  name: string;
  desc: string;
  /** 解除すると名乗れる称号 */
  title?: string;
  /** 解除時にもらえるお米 */
  reward: number;
  /** 進み具合 */
  progress: (s: SaveData) => { value: number; target: number };
}

const totalWins = (s: SaveData) => Object.values(s.totals.wins).reduce((a, b) => a + b, 0);
const bestChainEver = (s: SaveData) => Math.max(0, ...Object.values(s.records.bestChain));
const count = (v: number, target: number) => ({ value: Math.min(v, target), target });

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_play', name: 'いただきます', desc: 'はじめてゲームを遊ぶ', title: 'おにぎり見習い', reward: 10, progress: (s) => count(s.totals.plays, 1) },
  { id: 'first_nigiri', name: 'はじめてのにぎり', desc: 'にぎりを1回つくる', reward: 20, progress: (s) => count(s.totals.nigiri, 1) },
  { id: 'chain2', name: 'はじめての連鎖', desc: '2連鎖を出す', reward: 20, progress: (s) => count(bestChainEver(s), 2) },
  { id: 'chain3', name: '3連鎖', desc: '3連鎖を出す', reward: 30, progress: (s) => count(bestChainEver(s), 3) },
  { id: 'chain5', name: '5連鎖', desc: '5連鎖を出す', title: '連鎖の達人', reward: 100, progress: (s) => count(bestChainEver(s), 5) },
  { id: 'nigiri10', name: 'にぎりの手ごたえ', desc: 'にぎりを通算10回つくる', reward: 30, progress: (s) => count(s.totals.nigiri, 10) },
  { id: 'nigiri100', name: '百にぎり', desc: 'にぎりを通算100回つくる', title: 'にぎり職人', reward: 150, progress: (s) => count(s.totals.nigiri, 100) },
  { id: 'clear1000', name: '千個の具', desc: '具を通算1,000個消す', reward: 50, progress: (s) => count(s.totals.cleared, 1000) },
  { id: 'clear10000', name: '具の山', desc: '具を通算10,000個消す', reward: 200, progress: (s) => count(s.totals.cleared, 10000) },
  { id: 'garbage100', name: 'こげ取り', desc: 'こげを通算100個消す', title: 'おじゃま掃除人', reward: 60, progress: (s) => count(s.totals.garbage, 100) },
  { id: 'special10', name: 'ぜんぶにぎり名人', desc: 'ひっさつを通算10回使う', reward: 50, progress: (s) => count(s.totals.specials, 10) },
  { id: 'orders10', name: '常連さん', desc: 'ご注文を通算10回達成する', reward: 50, progress: (s) => count(s.totals.orders, 10) },
  {
    id: 'best_update',
    name: '自己ベスト更新',
    desc: 'どこかのモードで自己ベストを更新する',
    reward: 20,
    progress: (s) => count(s.totals.bestUpdates, 1),
  },
  {
    id: 'solo20000',
    name: '二万点',
    desc: 'ひとりでエンドレスで 20,000点をとる',
    reward: 80,
    progress: (s) => count(s.records.bestScore.solo ?? 0, 20000),
  },
  { id: 'win1', name: 'はじめての勝利', desc: 'CPUに勝つ', reward: 30, progress: (s) => count(totalWins(s), 1) },
  { id: 'win10', name: '10勝', desc: 'CPUに通算10回勝つ', title: 'CPUハンター', reward: 100, progress: (s) => count(totalWins(s), 10) },
  {
    id: 'win_hard',
    name: '本気の職人に勝つ',
    desc: 'CPU「むずかしい」に勝つ',
    reward: 150,
    progress: (s) => count(s.totals.wins.hard ?? 0, 1),
  },
  { id: 'mission10', name: 'ミッション10', desc: 'ミッションを通算10個達成する', reward: 50, progress: (s) => count(s.missions.completed, 10) },
  {
    id: 'mission50',
    name: 'ミッション50',
    desc: 'ミッションを通算50個達成する',
    title: '頼れる職人',
    reward: 150,
    progress: (s) => count(s.missions.completed, 50),
  },
  { id: 'area1', name: 'おにぎり村を出発', desc: '冒険モードのエリア1をクリアする', reward: 50, progress: (s) => count(areaCleared(s, 1) ? 1 : 0, 1) },
  {
    id: 'castle',
    name: 'おにぎり城の主',
    desc: '冒険モードの25ステージをすべてクリアする',
    title: '冒険の達人',
    reward: 300,
    progress: (s) => count(STAGES.filter((x) => s.stages[x.id]).length, STAGES.length),
  },
  { id: 'stars50', name: '星あつめ', desc: '冒険モードで星を50個集める', reward: 150, progress: (s) => count(totalStars(s), 50) },
  {
    id: 'sp_all',
    name: 'いろんなルール',
    desc: 'とくべつルールを3つとも遊ぶ',
    reward: 30,
    progress: (s) => count(SPECIALS.filter((m) => (s.modes[specialKey(m.id)]?.plays ?? 0) > 0).length, SPECIALS.length),
  },
  {
    id: 'sp_star3',
    name: 'とくべつルール★3',
    desc: 'とくべつルールのどれかで★3をとる',
    reward: 80,
    progress: (s) => count(Math.max(0, ...SPECIALS.map((m) => specialRank(s, m.id))), 3),
  },
  {
    id: 'sp_master',
    name: 'ルールの達人',
    desc: 'とくべつルール3つすべてで★3をとる',
    title: 'ルールの達人',
    reward: 200,
    progress: (s) => count(SPECIALS.filter((m) => specialRank(s, m.id) >= 3).length, SPECIALS.length),
  },
  { id: 'plays50', name: 'おなじみ', desc: '通算50回遊ぶ', reward: 80, progress: (s) => count(s.totals.plays, 50) },
  {
    id: 'master',
    name: 'おにぎりマスター',
    desc: 'ほかの実績を15個解除する',
    title: 'おにぎりマスター',
    reward: 300,
    progress: (s) => count(Object.keys(s.achievements).filter((k) => k !== 'master').length, 15),
  },
];

export function achievementById(id: string) {
  return ACHIEVEMENTS.find((a) => a.id === id);
}

/** 解除できる実績を解除して返す（save を書きかえる。保存は呼ぶ側で） */
export function unlockAchievements(s: SaveData, now = Date.now()): Achievement[] {
  const got: Achievement[] = [];
  // master は他の実績の数で決まるので最後にもう一周
  for (let pass = 0; pass < 2; pass++) {
    for (const a of ACHIEVEMENTS) {
      if (s.achievements[a.id]) continue;
      const p = a.progress(s);
      if (p.value >= p.target) {
        s.achievements[a.id] = now;
        s.coins += a.reward;
        got.push(a);
      }
    }
  }
  // 称号をまだ付けていなければ、最初にとった称号を付ける
  if (!s.title) {
    const t = ACHIEVEMENTS.find((a) => a.title && s.achievements[a.id]);
    if (t) s.title = t.id;
  }
  return got;
}

/** 次に近い実績（まだ解除していない中で、いちばん進んでいるもの） */
export function nextAchievements(s: SaveData, n = 2): { a: Achievement; value: number; target: number }[] {
  return ACHIEVEMENTS.filter((a) => !s.achievements[a.id])
    .map((a) => ({ a, ...a.progress(s) }))
    .sort((x, y) => y.value / y.target - x.value / x.target)
    .slice(0, n);
}

/** 付けられる称号 */
export function unlockedTitles(s: SaveData): Achievement[] {
  return ACHIEVEMENTS.filter((a) => a.title && s.achievements[a.id]);
}

export function currentTitle(s: SaveData): string | null {
  const a = s.title ? achievementById(s.title) : undefined;
  return a?.title ?? null;
}
