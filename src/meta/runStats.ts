// 1プレイ分の集計。ゲームのイベントから数えるだけで、ゲームのルールには手を出さない。

import { FLAVOR_COUNT } from '../game/core';

export class RunStats {
  score = 0;
  /** 消した具の数（のりで消えた分も含む） */
  cleared = 0;
  byFlavor: number[] = new Array(FLAVOR_COUNT).fill(0);
  nigiri = 0;
  maxChain = 0;
  /** 消したこげの数 */
  garbage = 0;
  /** 相手に送った攻撃（こげ）の量。相殺した分も含む */
  attack = 0;
  orders = 0;
  specials = 0;
  /** 経過秒 */
  time = 0;
  won = false;
  ended = false;
}
