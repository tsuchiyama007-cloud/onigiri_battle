import { describe, it, expect } from 'vitest';
import { STAGES, stageConfig, isUnlocked, goalText } from '../src/meta/stages';
import { Match } from '../src/game/match';
import { AiDriver, Difficulty } from '../src/game/ai';
import { makeRng } from '../src/game/core';
import { defaultSave } from '../src/meta/save';

export function playStage(id: string, player: Difficulty, seed: number, maxT = 300) {
  const st = STAGES.find((s) => s.id === id)!;
  const m = new Match(stageConfig(st), [], seed);
  const ai = new AiDriver(m.player, player, makeRng(seed + 7));
  m.start();
  const dt = 1 / 30;
  while (!m.ended && m.time < maxT) {
    ai.update(dt);
    m.update(dt);
  }
  return { cleared: !!m.end?.success, time: m.time, stars: m.end?.stars ?? 0 };
}

describe('ステージのデータ', () => {
  it('5エリア×5ステージ、各エリアの最後はCPU戦', () => {
    expect(STAGES.length).toBe(25);
    for (let a = 1; a <= 5; a++) {
      const list = STAGES.filter((s) => s.area === a);
      expect(list.length).toBe(5);
      expect(list[4].goal.type).toBe('win');
    }
  });

  it('同じエリアの中でクリア条件が重ならない（CPU戦以外）', () => {
    for (let a = 1; a <= 5; a++) {
      const goals = STAGES.filter((s) => s.area === a && !s.cpu).map((s) => `${s.goal.type}${s.timeLimit ? 't' : ''}`);
      expect(new Set(goals).size).toBe(goals.length);
    }
  });

  it('最初は1-1だけ遊べて、クリアすると次が開く', () => {
    const s = defaultSave();
    expect(isUnlocked(s, '1-1')).toBe(true);
    expect(isUnlocked(s, '1-2')).toBe(false);
    s.stages['1-1'] = { clearedAt: 1, stars: 1, best: 0 };
    expect(isUnlocked(s, '1-2')).toBe(true);
    expect(isUnlocked(s, '2-1')).toBe(false);
  });

  it('説明文がすべて作れる', () => {
    for (const s of STAGES) expect(goalText(s.goal, s.timeLimit).length).toBeGreaterThan(3);
  });
});

describe('すべてのステージがクリアできる', () => {
  it('CPU「ふつう」に遊ばせると全ステージをクリアでき、「やさしい」でも大半をクリアできる', () => {
    const rows: string[] = [];
    const fails: string[] = [];
    let easyTotal = 0;
    for (const st of STAGES) {
      const res: Record<string, { c: number; t: number[]; s: number[] }> = {};
      for (const d of ['easy', 'normal'] as Difficulty[]) {
        res[d] = { c: 0, t: [], s: [] };
        for (let k = 0; k < 4; k++) {
          const r = playStage(st.id, d, 1000 + k * 97, st.cpu || !st.timeLimit ? 700 : 300);
          if (r.cleared) {
            res[d].c++;
            res[d].t.push(Math.round(r.time));
            res[d].s.push(r.stars);
          }
        }
      }
      easyTotal += res.easy.c;
      rows.push(`${st.id} ${st.goal.type}: easy ${res.easy.c}/4 [${res.easy.t}] ★${res.easy.s} | normal ${res.normal.c}/4 [${res.normal.t}] ★${res.normal.s}`);
      // CPU 戦は AI 同士だと長引いて引き分けが多いので、1回でも勝てればよしとする
      if (res.normal.c < (st.cpu ? 1 : 3)) fails.push(st.id);
    }
    console.log(rows.join('\n'));
    expect(fails).toEqual([]);
    expect(easyTotal / (STAGES.length * 4)).toBeGreaterThan(0.6);
  }, 900000);
});
