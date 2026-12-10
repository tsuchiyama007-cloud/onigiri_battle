// 1回のゲーム（ひとり・CPU戦・ステージ・特殊ルール）の進行。
// 描画や音は持たず、ルールだけを扱う。画面（GameScreen）とテストの両方から使う。

import { Board, GameEvent } from './board';
import { AiDriver } from './ai';
import { makeRng, rowOf, colOf } from './core';
import { ModeConfig, Goal, initialFlavors } from './modes';
import { RunStats } from '../meta/runStats';
import { Mission, MissionRun } from '../meta/missions';

export type EndReason = 'dead' | 'cpuDead' | 'goal' | 'timeUp';

export interface GoalState {
  value: number;
  target: number;
  done: boolean;
}

export interface MatchEnd {
  /** 勝った・ステージをクリアした・最後まで遊びきった */
  success: boolean;
  reason: EndReason;
  /** ステージの星（クリア時のみ 1〜3） */
  stars: number;
}

export class Match {
  readonly player: Board;
  readonly cpu: Board | null = null;
  readonly ai: AiDriver | null = null;
  readonly stats = new RunStats();
  readonly missions: MissionRun[];
  time = 0;
  level: number;
  flavorCount: number;
  ended = false;
  end: MatchEnd | null = null;
  private rainTimer = 0;
  private startGarbage = 0;

  /** 盤面のイベント（画面の演出用）。stats 等を更新したあとに呼ばれる */
  onBoardEvent: (e: GameEvent, b: Board, isPlayer: boolean) => void = () => {};
  /**
   * 攻撃を相手に届ける。既定ではすぐに届く。
   * 画面では、たまが飛んでいく演出のあとに届けるため差しかえる。
   * from は攻撃の中心（行・列）。
   */
  deliverAttack: (to: Board, amount: number, from: { r: number; c: number; board: Board }) => void = (to, amount) => {
    to.pending += amount;
  };
  onLevel: (level: number, prev: number) => void = () => {};
  onFlavors: (n: number, added: boolean) => void = () => {};
  onMissionDone: (m: MissionRun) => void = () => {};
  onGoalDone: () => void = () => {};
  onEnd: (end: MatchEnd) => void = () => {};

  constructor(
    readonly cfg: ModeConfig,
    missions: Mission[] = [],
    seed = (Math.random() * 1e9) | 0,
  ) {
    this.missions = missions.map((m) => new MissionRun(m));
    this.level = cfg.startLevel ?? 1;
    this.player = new Board(makeRng(seed), makeRng(seed ^ 0x5bd1e995));
    this.player.onEvent = (e) => this.handle(e, this.player, true);
    if (cfg.cpu) {
      this.cpu = new Board(makeRng(seed), makeRng(seed ^ 0x1234567));
      this.cpu.onEvent = (e) => this.handle(e, this.cpu!, false);
      this.ai = new AiDriver(this.cpu, cfg.cpu, makeRng(seed ^ 0xabcdef));
    }
    this.flavorCount = this.targetFlavors();
    for (const b of this.boards()) {
      b.flavorCount = this.flavorCount;
      b.flavorSet = cfg.flavorSet ?? null;
    }
    this.applySpeed();
  }

  private boards(): Board[] {
    return this.cpu ? [this.player, this.cpu] : [this.player];
  }

  start() {
    this.player.start(this.cfg.garbageRows ?? 0);
    this.cpu?.start(this.cfg.cpuGarbageRows ?? this.cfg.garbageRows ?? 0);
    this.startGarbage = this.player.garbageCount();
  }

  get isVersus() {
    return !!this.cpu;
  }

  // ---------- ルール ----------
  private targetFlavors(): number {
    const f = this.cfg.flavors;
    if (typeof f === 'number') return f;
    if (f === 'solo') return this.level <= 5 ? 3 : this.level <= 10 ? 4 : 5;
    return Math.min(5, initialFlavors(this.cfg) + (this.level >= 5 ? 1 : 0) + (this.level >= 9 ? 1 : 0));
  }

  private applySpeed() {
    const interval = Math.max(0.06, 0.72 * Math.pow(0.86, this.level - 1));
    for (const b of this.boards()) b.fallInterval = interval;
  }

  private handle(e: GameEvent, b: Board, isPlayer: boolean) {
    if (e.type === 'clear') {
      const res = e.res;
      if (isPlayer) {
        const st = this.stats;
        st.cleared += res.cells.length - (res.nori ? 1 : 0);
        for (let i = 0; i < res.byFlavor.length; i++) st.byFlavor[i] += res.byFlavor[i];
        st.nigiri += res.nigiri;
        st.maxChain = Math.max(st.maxChain, e.chain);
        st.garbage += res.garbage.length;
        if (this.isVersus) st.attack += e.attack;
      }
      // 攻撃：まず自分に来ている分を相殺、残りを相手へ
      if (this.isVersus && e.attack > 0) {
        let atk = e.attack;
        const off = Math.min(b.pending, atk);
        b.pending -= off;
        atk -= off;
        const opp = b === this.player ? this.cpu! : this.player;
        if (atk > 0) {
          let sr = 0;
          let sc = 0;
          for (const i of res.cells) {
            sr += rowOf(i);
            sc += colOf(i);
          }
          const n = Math.max(1, res.cells.length);
          this.deliverAttack(opp, atk, { r: Math.round(sr / n), c: Math.round(sc / n), board: b });
        }
      }
    } else if (e.type === 'order' && isPlayer) {
      this.stats.orders++;
    } else if (e.type === 'special' && isPlayer) {
      this.stats.specials++;
    }
    this.onBoardEvent(e, b, isPlayer);
    if (e.type === 'gameover') {
      if (isPlayer) this.finish(false, 'dead');
      else this.finish(true, 'cpuDead');
    }
  }

  /** クリア条件の進み具合 */
  goalState(): GoalState | null {
    const g = this.cfg.goal;
    if (!g) return null;
    return goalProgress(g, this.stats, {
      garbageLeft: this.player.garbageCount(),
      startGarbage: this.startGarbage,
      won: this.end?.reason === 'cpuDead',
    });
  }

  private finish(success: boolean, reason: EndReason) {
    if (this.ended) return;
    this.ended = true;
    this.player.softDrop = false;
    // ステージ：CPU に勝ったら、それがクリア
    const goal = this.cfg.goal;
    if (goal && reason === 'cpuDead' && goal.type !== 'win') success = this.goalState()?.done ?? false;
    let stars = 0;
    if (success && goal) {
      if (goal.type === 'survive') {
        // 生き残りは、どれだけこげを片づけたかで星を決める
        stars = this.stats.garbage >= 30 ? 3 : this.stats.garbage >= 15 ? 2 : 1;
      } else {
        const par = this.cfg.par ?? 9999;
        stars = this.time <= par * 0.6 ? 3 : this.time <= par ? 2 : 1;
      }
    }
    this.end = { success, reason, stars };
    this.stats.won = reason === 'cpuDead';
    this.stats.ended = true;
    // 決着したフレームの分も、集計の時間とスコアにそろえる
    this.stats.time = this.time;
    this.stats.score = this.player.score;
    this.updateMissions();
    this.onEnd(this.end);
  }

  private updateMissions() {
    for (const m of this.missions) if (m.update(this.stats)) this.onMissionDone(m);
  }

  update(dt: number) {
    if (this.ended) return;
    this.time += dt;
    const p = this.player;
    // レベル
    const prev = this.level;
    const start = this.cfg.startLevel ?? 1;
    this.level = this.cfg.level === 'cleared' ? start + Math.floor(p.totalCleared / 30) : start + Math.floor(this.time / 35);
    if (this.level !== prev) {
      this.applySpeed();
      const n = this.targetFlavors();
      if (n !== this.flavorCount) {
        const added = n > this.flavorCount;
        this.flavorCount = n;
        for (const b of this.boards()) b.flavorCount = n;
        this.onFlavors(n, added);
      }
      this.onLevel(this.level, prev);
    }
    // こげの雨
    const rain = this.cfg.rain;
    if (rain) {
      this.rainTimer += dt;
      if (rain === 'solo') {
        if (this.level >= 3 && this.rainTimer > 24) {
          this.rainTimer = 0;
          p.pending += Math.min(8, this.level - 1);
        }
      } else if (this.rainTimer > rain.every) {
        this.rainTimer = 0;
        p.pending += rain.amount;
      }
    }
    // 盤面
    p.update(dt);
    if (this.cpu && !this.ended) {
      this.ai!.update(dt);
      this.cpu.update(dt);
    }
    if (this.ended) return;
    // 集計・ミッション・クリア条件
    this.stats.score = p.score;
    this.stats.time = this.time;
    this.updateMissions();
    const gs = this.goalState();
    if (gs?.done && this.cfg.goal!.type !== 'survive') {
      this.onGoalDone();
      // 盤面が落ち着いてから（連鎖の途中で止めない）終わる
      if (p.phase === 'fall') this.finish(true, 'goal');
    }
    // 時間切れ
    const lim = this.cfg.timeLimit;
    if (lim && this.time >= lim && !this.ended) {
      const g = this.cfg.goal;
      if (!g) this.finish(true, 'timeUp');
      else if (g.type === 'survive') this.finish(true, 'goal');
      else this.finish(false, 'timeUp');
    }
  }

  /** 残り時間（制限なしなら null） */
  timeLeft(): number | null {
    return this.cfg.timeLimit ? Math.max(0, this.cfg.timeLimit - this.time) : null;
  }
}

/** クリア条件の進み具合（テストでも使う） */
export function goalProgress(g: Goal, s: RunStats, extra: { garbageLeft: number; startGarbage: number; won: boolean }): GoalState {
  let value = 0;
  let target = g.target;
  switch (g.type) {
    case 'score':
      value = s.score;
      break;
    case 'nigiri':
      value = s.nigiri;
      break;
    case 'chain':
      value = s.maxChain;
      break;
    case 'flavor':
      value = s.byFlavor[g.flavor ?? 0];
      break;
    case 'orders':
      value = s.orders;
      break;
    case 'special':
      value = s.specials;
      break;
    case 'garbage':
      value = s.garbage;
      break;
    case 'clearGarbage':
      // 最初にあったこげのうち、消えた数（後から降ってきた分は数えない）
      target = Math.max(1, extra.startGarbage);
      value = extra.garbageLeft === 0 ? target : Math.max(0, Math.min(target - 1, extra.startGarbage - extra.garbageLeft));
      return { value, target, done: extra.garbageLeft === 0 };
    case 'win':
      value = extra.won ? 1 : 0;
      break;
    case 'survive':
      value = Math.floor(s.time);
      break;
  }
  return { value: Math.min(value, target), target, done: value >= target };
}
