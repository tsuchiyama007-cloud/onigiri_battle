// モード設定：通常モード・冒険のステージ・特殊ルールを、すべてこの1つの形で表す。
// パズルの処理（Board / AI）は共通で、違いはこの設定だけにする。

import type { Difficulty } from './ai';

export type GoalType =
  | 'score'
  | 'nigiri'
  | 'chain'
  | 'flavor'
  | 'orders'
  | 'special'
  | 'garbage'
  /** 最初に置かれたこげを全部消す */
  | 'clearGarbage'
  /** CPU に勝つ */
  | 'win'
  /** 制限時間まで生き残る */
  | 'survive';

export interface Goal {
  type: GoalType;
  target: number;
  flavor?: number;
}

export interface ModeConfig {
  kind: 'solo' | 'cpu' | 'stage' | 'special';
  /** 記録を分けるための名前 */
  key: string;
  name: string;
  /** CPU の相手（いなければ undefined） */
  cpu?: Difficulty;
  /**
   * 具の種類
   * - 'solo'：レベルで 3→4→5 種類
   * - 'cpu'：CPU の強さで 3/4/5 種類、長期戦で増える
   * - 数：ずっとその数
   */
  flavors: 'solo' | 'cpu' | number;
  /** 使う具の番号（色しばり用）。なければ 0 から順に */
  flavorSet?: number[];
  /** レベルの上がり方：消した数 / 時間 */
  level: 'cleared' | 'time';
  startLevel?: number;
  /** 制限時間（秒） */
  timeLimit?: number;
  /** 最初からこげが入っている段数 */
  garbageRows?: number;
  /** CPU の盤面だけの段数（指定がなければ garbageRows と同じ） */
  cpuGarbageRows?: number;
  /** こげが降ってくる：'solo' はひとりモードの降り方 */
  rain?: 'solo' | { every: number; amount: number };
  /** クリア条件（ステージなど） */
  goal?: Goal;
  /** ランダムのミッションを出すか */
  missions: boolean;
  /** 星2つの目安タイム（秒）。0.6倍以内で星3つ */
  par?: number;
}

export const DIFF_NAME: Record<Difficulty, string> = { easy: 'やさしい', normal: 'ふつう', hard: 'むずかしい' };

export function soloConfig(): ModeConfig {
  return { kind: 'solo', key: 'solo', name: 'ひとりでエンドレス', flavors: 'solo', level: 'cleared', rain: 'solo', missions: true };
}

export function cpuConfig(d: Difficulty): ModeConfig {
  return { kind: 'cpu', key: `cpu-${d}`, name: `CPU ${DIFF_NAME[d]}`, cpu: d, flavors: 'cpu', level: 'time', missions: true };
}

/** 最初に出てくる具の種類数 */
export function initialFlavors(cfg: ModeConfig): number {
  if (typeof cfg.flavors === 'number') return cfg.flavors;
  if (cfg.flavors === 'cpu') return { easy: 3, normal: 4, hard: 5 }[cfg.cpu ?? 'normal'];
  return 3;
}
