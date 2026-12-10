import { describe, it, expect } from 'vitest';
import { Match } from '../src/game/match';
import { soloConfig, cpuConfig, ModeConfig } from '../src/game/modes';
import { GARBAGE, EMPTY, idx } from '../src/game/core';

const step = (m: Match, sec: number) => {
  for (let t = 0; t < sec && !m.ended; t += 1 / 30) m.update(1 / 30);
};

describe('Match（モード設定で動くゲーム進行）', () => {
  it('ひとりモードは3種類から始まり、CPUはいない', () => {
    const m = new Match(soloConfig(), [], 1);
    m.start();
    expect(m.cpu).toBe(null);
    expect(m.flavorCount).toBe(3);
  });

  it('CPU戦は強さで具の数が決まり、CPUが積み上がると勝ち', () => {
    const m = new Match(cpuConfig('normal'), [], 2);
    m.start();
    expect(m.flavorCount).toBe(4);
    m.cpu!.grid.fill(GARBAGE);
    for (let c = 0; c < 9; c++) m.cpu!.grid[idx(0, c)] = EMPTY;
    m.cpu!.hardDrop();
    step(m, 5);
    expect(m.ended).toBe(true);
    expect(m.end!.reason).toBe('cpuDead');
    expect(m.stats.won).toBe(true);
  });

  it('制限時間で終わる（目標なし＝タイムアタック）', () => {
    const cfg: ModeConfig = { ...soloConfig(), key: 't', timeLimit: 3 };
    const m = new Match(cfg, [], 3);
    m.start();
    step(m, 5);
    expect(m.end).toEqual({ success: true, reason: 'timeUp', stars: 0 });
  });

  it('目標を達成するとクリア、星はタイムで決まる', () => {
    const cfg: ModeConfig = { ...soloConfig(), key: 's', goal: { type: 'score', target: 1 }, par: 100, missions: false };
    const m = new Match(cfg, [], 4);
    m.start();
    m.player.score = 10;
    step(m, 1);
    expect(m.end?.success).toBe(true);
    expect(m.end?.stars).toBe(3);
  });

  it('時間内に目標に届かなければ失敗', () => {
    const cfg: ModeConfig = { ...soloConfig(), key: 's', goal: { type: 'nigiri', target: 99 }, timeLimit: 2, missions: false };
    const m = new Match(cfg, [], 5);
    m.start();
    step(m, 3);
    expect(m.end).toEqual({ success: false, reason: 'timeUp', stars: 0 });
  });

  it('こげの段数を指定でき、最初から消える形にはならない', () => {
    const cfg: ModeConfig = { ...soloConfig(), key: 'g', garbageRows: 4, flavors: 4, goal: { type: 'clearGarbage', target: 1 }, missions: false };
    const m = new Match(cfg, [], 6);
    m.start();
    expect(m.player.garbageCount()).toBeGreaterThan(20);
    const gs = m.goalState()!;
    expect(gs.done).toBe(false);
    expect(gs.value).toBe(0);
  });

  it('色しばり：決めた具しか出てこない', () => {
    const cfg: ModeConfig = { ...soloConfig(), key: 'c', flavors: 2, flavorSet: [1, 3] };
    const m = new Match(cfg, [], 7);
    m.start();
    for (let i = 0; i < 50; i++) {
      const q = m.player.queue[0];
      expect([1, 3]).toContain(q.a);
      expect([1, 3]).toContain(q.b);
      m.player.hardDrop();
      step(m, 1.5);
      if (m.ended) break;
    }
  });
});
