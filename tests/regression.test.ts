// STEP 10：回帰テスト
// - どのモードでも、1プレイの集計（RunStats）がゲームのイベントと食いちがわない
// - ミッションの進み具合が集計と一致する
// - パズル・CPU の動きが変わっていない（同じ乱数なら同じ結果）
// - とくべつルールや冒険の設定が、通常モードに影響しない

import { describe, it, expect } from 'vitest';
import { Match } from '../src/game/match';
import { AiDriver, Difficulty } from '../src/game/ai';
import { makeRng } from '../src/game/core';
import type { Board, GameEvent } from '../src/game/board';
import { soloConfig, cpuConfig, ModeConfig } from '../src/game/modes';
import { STAGES, stageConfig } from '../src/meta/stages';
import { specialConfig } from '../src/meta/specials';
import { generateMissions, MissionRun } from '../src/meta/missions';

function run(cfg: ModeConfig, seed: number, d: Difficulty = 'normal', maxT = 240, withMissions = false) {
  const missions = withMissions
    ? generateMissions({ mode: cfg.cpu ? 'cpu' : 'solo', cpu: cfg.cpu, hasGarbage: true, flavors: 3 }, [], makeRng(seed + 1))
    : [];
  const m = new Match(cfg, missions, seed);
  const tally = { cleared: 0, byFlavor: [0, 0, 0, 0, 0], nigiri: 0, maxChain: 0, garbage: 0, orders: 0, specials: 0, attack: 0, clearScore: 0 };
  m.onBoardEvent = (e: GameEvent, _b: Board, isPlayer: boolean) => {
    if (!isPlayer) return;
    if (e.type === 'clear') {
      tally.cleared += e.res.cells.length - (e.res.nori ? 1 : 0);
      e.res.byFlavor.forEach((v, i) => (tally.byFlavor[i] += v));
      tally.nigiri += e.res.nigiri;
      tally.maxChain = Math.max(tally.maxChain, e.chain);
      tally.garbage += e.res.garbage.length;
      tally.attack += e.attack;
      tally.clearScore += e.score;
    } else if (e.type === 'order') tally.orders++;
    else if (e.type === 'special') tally.specials++;
  };
  const ai = new AiDriver(m.player, d, makeRng(seed + 3));
  m.start();
  while (!m.ended && m.time < maxT) {
    ai.update(1 / 30);
    m.update(1 / 30);
  }
  return { m, tally };
}

const MODES: [string, ModeConfig][] = [
  ['ひとり', soloConfig()],
  ['CPU ふつう', cpuConfig('normal')],
  ['CPU むずかしい', cpuConfig('hard')],
  ['冒険 2-3', stageConfig(STAGES.find((s) => s.id === '2-3')!)],
  ['冒険 4-1（こげ）', stageConfig(STAGES.find((s) => s.id === '4-1')!)],
  ['タイムアタック', specialConfig('time')],
  ['おじゃま地獄', specialConfig('garbage')],
  ['色しばり', specialConfig('color', new Date(2026, 0, 5, 12))],
];

describe('1プレイの集計が正しい（全モード）', () => {
  for (const [name, cfg] of MODES) {
    it(name, () => {
      const { m, tally } = run(cfg, 4242, 'normal', 180);
      const st = m.stats;
      expect(st.score).toBe(m.player.score);
      expect(st.score).toBeGreaterThanOrEqual(tally.clearScore);
      expect(st.cleared).toBe(tally.cleared);
      expect(st.cleared).toBe(st.byFlavor.reduce((a, b) => a + b, 0));
      expect(st.byFlavor).toEqual(tally.byFlavor);
      expect(st.nigiri).toBe(tally.nigiri);
      expect(st.maxChain).toBe(tally.maxChain);
      expect(st.garbage).toBe(tally.garbage);
      expect(st.orders).toBe(tally.orders);
      expect(st.specials).toBe(tally.specials);
      // 攻撃はCPU戦だけ数える
      expect(st.attack).toBe(cfg.cpu ? tally.attack : 0);
      expect(st.time).toBeCloseTo(m.time, 5);
      // 何かしら遊べている
      expect(st.cleared).toBeGreaterThan(10);
    }, 60000);
  }
});

describe('ミッションの進み具合が集計と一致する', () => {
  it('ひとり・CPU戦で、達成したミッションは集計上も目標に届いている', () => {
    for (const cfg of [soloConfig(), cpuConfig('easy')]) {
      for (const seed of [7, 8, 9]) {
        const { m } = run(cfg, seed, 'normal', 200, true);
        expect(m.missions.length).toBe(3);
        for (const r of m.missions as MissionRun[]) {
          const s = m.stats;
          const expected: Record<string, number> = {
            score: s.score,
            timeScore: s.score,
            nigiri: s.nigiri,
            timeNigiri: s.nigiri,
            chain: s.maxChain,
            flavor: s.byFlavor[r.m.flavor ?? 0],
            garbage: s.garbage,
            attack: s.attack,
            orders: s.orders,
            special: s.specials,
            win: s.won ? 1 : 0,
          };
          if (r.m.timeLimit) {
            // 時間つきは、時間内に届いたかどうかだけ
            if (r.done) expect(r.value).toBeGreaterThanOrEqual(r.m.target);
            continue;
          }
          expect(r.value).toBe(Math.min(expected[r.m.type], r.m.target));
          expect(r.done).toBe(expected[r.m.type] >= r.m.target);
          if (m.ended) expect(r.done || r.failed).toBe(true);
        }
      }
    }
  }, 120000);
});

describe('パズル・CPUの動きが変わっていない', () => {
  it('同じ乱数なら毎回まったく同じ結果になる', () => {
    const a = run(soloConfig(), 99, 'hard', 120).m.stats;
    const b = run(soloConfig(), 99, 'hard', 120).m.stats;
    expect(a).toEqual(b);
  }, 60000);

  it('決まった乱数での結果（ルールやCPUを変えたら、ここが変わって気づける）', () => {
    const solo = run(soloConfig(), 2026, 'normal', 150).m;
    const vs = run(cpuConfig('normal'), 2026, 'normal', 400).m;
    expect({
      solo: { score: solo.stats.score, cleared: solo.stats.cleared, nigiri: solo.stats.nigiri, maxChain: solo.stats.maxChain, level: solo.level },
      vs: { ended: vs.ended, won: vs.stats.won, score: vs.stats.score, attack: vs.stats.attack, time: Math.round(vs.time) },
    }).toMatchSnapshot();
  }, 120000);
});

describe('モードの設定はほかのモードに影響しない', () => {
  it('とくべつルールや冒険で遊んだあとも、通常モードの設定と結果は同じ', () => {
    const before = run(soloConfig(), 555, 'normal', 90).m.stats;
    for (const id of ['time', 'garbage', 'color'] as const) run(specialConfig(id), 1, 'normal', 30);
    run(stageConfig(STAGES[10]), 1, 'normal', 30);
    const after = run(soloConfig(), 555, 'normal', 90).m.stats;
    expect(after).toEqual(before);
    expect(soloConfig()).toEqual({ kind: 'solo', key: 'solo', name: 'ひとりでエンドレス', flavors: 'solo', level: 'cleared', rain: 'solo', missions: true });
  }, 120000);
});
