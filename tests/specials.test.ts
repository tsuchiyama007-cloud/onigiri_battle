import { describe, it, expect } from 'vitest';
import { SPECIALS, specialConfig, colorPair, rankOf, recordSpecial, specialById, SpecialId } from '../src/meta/specials';
import { soloConfig, cpuConfig } from '../src/game/modes';
import { Match } from '../src/game/match';
import { AiDriver, Difficulty } from '../src/game/ai';
import { makeRng, GARBAGE, NORI } from '../src/game/core';
import { defaultSave, migrate } from '../src/meta/save';
import { unlockAchievements } from '../src/meta/achievements';

function play(id: SpecialId, d: Difficulty, seed: number) {
  const m = new Match(specialConfig(id), [], seed);
  const ai = new AiDriver(m.player, d, makeRng(seed + 3));
  m.start();
  while (!m.ended && m.time < 900) {
    ai.update(1 / 30);
    m.update(1 / 30);
  }
  return m;
}

describe('とくべつルールの設定', () => {
  it('3つのモードがあり、通常モードと記録が分かれている', () => {
    expect(SPECIALS.map((s) => s.id)).toEqual(['time', 'garbage', 'color']);
    for (const s of SPECIALS) {
      const cfg = specialConfig(s.id);
      expect(cfg.kind).toBe('special');
      expect(cfg.key).toBe(`sp-${s.id}`);
      expect(cfg.missions).toBe(false);
    }
    // 通常モードの設定は変わっていない
    expect(soloConfig()).toMatchObject({ kind: 'solo', key: 'solo', flavors: 'solo', rain: 'solo', missions: true });
    expect(cpuConfig('hard')).toMatchObject({ kind: 'cpu', key: 'cpu-hard', flavors: 'cpu', missions: true });
  });

  it('タイムアタックは2分、おじゃま地獄はこげ6段から', () => {
    expect(specialConfig('time').timeLimit).toBe(120);
    expect(specialConfig('garbage').garbageRows).toBe(6);
    expect(specialConfig('garbage').goal?.type).toBe('clearGarbage');
  });

  it('色しばりは日がわりの2種類で、10日で全部の組み合わせが出る', () => {
    const seen = new Set<string>();
    for (let d = 0; d < 10; d++) {
      const p = colorPair(new Date(2026, 0, 1 + d, 12));
      expect(p[0]).not.toBe(p[1]);
      seen.add(p.join());
    }
    expect(seen.size).toBe(10);
    // 同じ日なら時刻が違っても同じ
    expect(colorPair(new Date(2026, 4, 3, 0, 5))).toEqual(colorPair(new Date(2026, 4, 3, 23, 55)));
  });

  it('色しばりでは、決まった2種類の具しか出てこない', () => {
    const cfg = specialConfig('color', new Date(2026, 2, 3, 12));
    const set = cfg.flavorSet!;
    const m = new Match(cfg, [], 42);
    const ai = new AiDriver(m.player, 'normal', makeRng(1));
    m.start();
    const seen = new Set<number>();
    while (m.time < 60 && !m.ended) {
      ai.update(1 / 30);
      m.update(1 / 30);
      for (const v of m.player.grid) if (v >= 0 && v !== GARBAGE && v !== NORI) seen.add(v);
      for (const c of m.player.activeCells()) if (c.v !== NORI) seen.add(c.v);
    }
    for (const f of seen) expect(set).toContain(f);
  });
});

describe('ランクと記録', () => {
  it('スコアは大きいほど、タイムは短いほど上のランク', () => {
    const t = specialById('time')!;
    expect(rankOf(t, 0)).toBe(0);
    expect(rankOf(t, t.ranks[0])).toBe(1);
    expect(rankOf(t, t.ranks[2] + 1)).toBe(3);
    const g = specialById('garbage')!;
    expect(rankOf(g, null)).toBe(0);
    expect(rankOf(g, 300)).toBe(1);
    expect(rankOf(g, g.ranks[1])).toBe(2);
    expect(rankOf(g, 10)).toBe(3);
  });

  it('記録はモードごとに残り、ランクのお米は初回だけもらえる', () => {
    const sv = defaultSave();
    const t = specialById('time')!;
    const r1 = recordSpecial(sv, t, { success: true, reason: 'timeUp', stars: 0 }, t.ranks[1] + 10, 120);
    expect(r1.newBest).toBe(true);
    expect(r1.rank).toBe(2);
    expect(r1.reward).toBe(t.rankReward[0] + t.rankReward[1]);
    const r2 = recordSpecial(sv, t, { success: true, reason: 'timeUp', stars: 0 }, t.ranks[1] + 50, 120);
    expect(r2.reward).toBe(0);
    const r3 = recordSpecial(sv, t, { success: true, reason: 'timeUp', stars: 0 }, 100, 120);
    expect(r3.newBest).toBe(false);
    expect(sv.modes['sp-time']).toEqual({ best: t.ranks[1] + 50, plays: 3, clears: 3 });
    // 通常モードの記録には触らない
    expect(sv.records.bestScore).toEqual({});
  });

  it('おじゃま地獄は、クリアしたときだけタイムが残る', () => {
    const sv = defaultSave();
    const g = specialById('garbage')!;
    const lose = recordSpecial(sv, g, { success: false, reason: 'dead', stars: 0 }, 5000, 30);
    expect(lose.value).toBeNull();
    expect(sv.modes['sp-garbage'].best).toBe(0);
    const win = recordSpecial(sv, g, { success: true, reason: 'goal', stars: 0 }, 1000, 70.2);
    expect(win.value).toBe(70);
    expect(win.rank).toBe(2);
    const faster = recordSpecial(sv, g, { success: true, reason: 'goal', stars: 0 }, 1000, 35);
    expect(faster.newBest).toBe(true);
    expect(sv.modes['sp-garbage']).toEqual({ best: 35, plays: 3, clears: 2 });
  });

  it('壊れた記録は直して読みこむ（古いデータにはモード記録がない）', () => {
    const s = migrate({ version: 2, modes: { 'sp-time': { best: 'x', plays: -3 }, bad: 5 } });
    expect(s.modes['sp-time']).toEqual({ best: 0, plays: 0, clears: 0 });
    expect(s.modes.bad).toBeUndefined();
    expect(migrate({ version: 1 }).modes).toEqual({});
  });

  it('とくべつルールの実績', () => {
    const sv = defaultSave();
    for (const s of SPECIALS) sv.modes[`sp-${s.id}`] = { best: s.metric === 'time' ? 20 : 99999, plays: 1, clears: 1 };
    const got = unlockAchievements(sv).map((a) => a.id);
    expect(got).toEqual(expect.arrayContaining(['sp_all', 'sp_star3', 'sp_master']));
  });
});

describe('遊べる難しさになっている（AI で確認）', () => {
  it('タイムアタック：AI「ふつう」は★1以上、「むずかしい」は★3に届く', () => {
    const t = specialById('time')!;
    for (let k = 0; k < 3; k++) {
      expect(rankOf(t, play('time', 'normal', 500 + k * 31).stats.score)).toBeGreaterThanOrEqual(1);
    }
    expect(rankOf(t, play('time', 'hard', 77).stats.score)).toBe(3);
  }, 120000);

  it('おじゃま地獄：AI「やさしい」でもほとんどクリアでき、「ふつう」は必ずクリア', () => {
    let easy = 0;
    for (let k = 0; k < 6; k++) {
      if (play('garbage', 'easy', 900 + k * 31).end?.success) easy++;
      expect(play('garbage', 'normal', 900 + k * 31).end?.success).toBe(true);
    }
    expect(easy).toBeGreaterThanOrEqual(5);
  }, 180000);

  it('色しばり：AI「ふつう」は★1以上', () => {
    const c = specialById('color')!;
    for (let k = 0; k < 3; k++) expect(rankOf(c, play('color', 'normal', 300 + k * 17).stats.score)).toBeGreaterThanOrEqual(1);
  }, 120000);
});
