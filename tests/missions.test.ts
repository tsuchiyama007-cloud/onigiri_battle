import { describe, it, expect, beforeEach } from 'vitest';
import { generateMissions, missionProgress, MissionRun, describeMission, MissionContext, MissionType } from '../src/meta/missions';
import { RunStats } from '../src/meta/runStats';
import { makeRng } from '../src/game/core';

const SOLO: MissionContext = { mode: 'solo', hasGarbage: true, flavors: 3 };
const cpu = (d: 'easy' | 'normal' | 'hard'): MissionContext => ({ mode: 'cpu', cpu: d, hasGarbage: true, flavors: { easy: 3, normal: 4, hard: 5 }[d] });

describe('ミッションの生成', () => {
  it('かんたん・ふつう・むずかしいが1つずつ、種類はすべて別', () => {
    for (const ctx of [SOLO, cpu('easy'), cpu('normal'), cpu('hard')]) {
      for (let s = 1; s < 300; s++) {
        const ms = generateMissions(ctx, [], makeRng(s));
        expect(ms.map((m) => m.tier)).toEqual(['easy', 'normal', 'hard']);
        expect(new Set(ms.map((m) => m.type)).size).toBe(3);
        for (const m of ms) {
          expect(m.target).toBeGreaterThan(0);
          expect(describeMission(m).length).toBeGreaterThan(0);
        }
        // 時間制限つきは1つまで
        expect(ms.filter((m) => m.timeLimit).length).toBeLessThanOrEqual(1);
      }
    }
  });

  it('ひとりモードでは「CPUに勝つ」「攻撃」は出ない', () => {
    for (let s = 1; s < 500; s++) {
      for (const m of generateMissions(SOLO, [], makeRng(s))) {
        expect(['win', 'attack']).not.toContain(m.type);
        // こげはレベル3からなので、かんたんでは出さない
        if (m.type === 'garbage') expect(m.tier).not.toBe('easy');
      }
    }
  });

  it('CPU戦では「CPUに勝つ」が強さに合った難易度で出る', () => {
    const seen = new Map<string, Set<string>>();
    for (const d of ['easy', 'normal', 'hard'] as const) {
      const tiers = new Set<string>();
      for (let s = 1; s < 500; s++) for (const m of generateMissions(cpu(d), [], makeRng(s))) if (m.type === 'win') tiers.add(m.tier);
      seen.set(d, tiers);
    }
    expect([...seen.get('easy')!]).toEqual(['normal']);
    expect([...seen.get('normal')!]).toEqual(['hard']);
    expect([...seen.get('hard')!]).toEqual(['hard']);
  });

  it('直前に出た種類は避ける', () => {
    for (let s = 1; s < 200; s++) {
      const first = generateMissions(SOLO, [], makeRng(s));
      const recent = first.map((m) => m.type) as MissionType[];
      const next = generateMissions(SOLO, recent, makeRng(s + 1000));
      for (const m of next) expect(recent).not.toContain(m.type);
    }
  });

  it('毎回ちがう組み合わせが出る', () => {
    const combos = new Set<string>();
    let recent: MissionType[] = [];
    for (let s = 1; s <= 30; s++) {
      const ms = generateMissions(SOLO, recent, makeRng(s));
      combos.add(ms.map((m) => `${m.type}${m.flavor ?? ''}`).join(','));
      recent = ms.map((m) => m.type);
    }
    expect(combos.size).toBeGreaterThan(20);
  });

  it('具のミッションは最初から出る3種類（梅・鮭・たくあん）から選ぶ', () => {
    for (let s = 1; s < 500; s++) for (const m of generateMissions(cpu('hard'), [], makeRng(s))) if (m.type === 'flavor') expect(m.flavor).toBeLessThan(3);
  });
});

describe('ミッションの進み具合', () => {
  let st: RunStats;
  beforeEach(() => {
    st = new RunStats();
  });

  it('目標に届いたら達成、届くまでは途中', () => {
    const run = new MissionRun({ type: 'nigiri', tier: 'normal', target: 2, reward: 25 });
    st.nigiri = 1;
    expect(run.update(st)).toBe(false);
    expect(run.ratio).toBe(0.5);
    st.nigiri = 2;
    expect(run.update(st)).toBe(true);
    expect(run.done).toBe(true);
    // 2回目は「新しく達成」にならない（報酬の二重取り防止）
    st.nigiri = 3;
    expect(run.update(st)).toBe(false);
  });

  it('具ごとの数を数える', () => {
    const run = new MissionRun({ type: 'flavor', tier: 'easy', target: 10, flavor: 1, reward: 10 });
    st.byFlavor[0] = 50;
    run.update(st);
    expect(run.done).toBe(false);
    st.byFlavor[1] = 10;
    expect(run.update(st)).toBe(true);
  });

  it('時間制限を過ぎたら失敗', () => {
    const run = new MissionRun({ type: 'timeScore', tier: 'easy', target: 800, timeLimit: 60, reward: 10 });
    st.score = 500;
    st.time = 59;
    run.update(st);
    expect(run.failed).toBe(false);
    st.time = 61;
    run.update(st);
    expect(run.failed).toBe(true);
    // 失敗したあとに届いても達成にはならない
    st.score = 900;
    expect(run.update(st)).toBe(false);
    expect(run.done).toBe(false);
  });

  it('時間内に届けば達成', () => {
    const run = new MissionRun({ type: 'timeNigiri', tier: 'normal', target: 1, timeLimit: 90, reward: 25 });
    st.time = 40;
    st.nigiri = 1;
    expect(run.update(st)).toBe(true);
  });

  it('「CPUに勝つ」は勝って終わった時だけ達成', () => {
    const run = new MissionRun({ type: 'win', tier: 'hard', target: 1, reward: 50 });
    run.update(st);
    expect(run.done).toBe(false);
    st.won = true;
    st.ended = true;
    expect(run.update(st)).toBe(true);
    const lose = new MissionRun({ type: 'win', tier: 'hard', target: 1, reward: 50 });
    st.won = false;
    lose.update(st);
    expect(lose.failed).toBe(true);
  });

  it('ゲームが終わったら未達成は失敗になる', () => {
    const run = new MissionRun({ type: 'score', tier: 'hard', target: 18000, reward: 50 });
    st.score = 100;
    st.ended = true;
    run.update(st);
    expect(run.failed).toBe(true);
  });
});

// ---- 実際のゲームで届くかの確認（CPU「やさしい」に人の代わりをさせる） ----
import { Board } from '../src/game/board';
import { AiDriver } from '../src/game/ai';

function playSoloWithMissions(seed: number) {
  const b = new Board(makeRng(seed), makeRng(seed + 1));
  const st = new RunStats();
  const runs = generateMissions(SOLO, [], makeRng(seed + 9)).map((m) => new MissionRun(m));
  b.onEvent = (e) => {
    if (e.type === 'clear') {
      st.cleared += e.res.cells.length;
      for (let i = 0; i < 5; i++) st.byFlavor[i] += e.res.byFlavor[i];
      st.nigiri += e.res.nigiri;
      st.maxChain = Math.max(st.maxChain, e.chain);
      st.garbage += e.res.garbage.length;
    }
    if (e.type === 'order') st.orders++;
    if (e.type === 'special') st.specials++;
  };
  const ai = new AiDriver(b, 'easy', makeRng(seed + 2));
  b.start();
  let t = 0;
  let rain = 0;
  const dt = 1 / 30;
  while (!b.dead && t < 240) {
    const level = 1 + Math.floor(b.totalCleared / 30);
    b.flavorCount = level <= 5 ? 3 : level <= 10 ? 4 : 5;
    b.fallInterval = Math.max(0.06, 0.72 * Math.pow(0.86, level - 1));
    rain += dt;
    if (level >= 3 && rain > 24) {
      rain = 0;
      b.pending += Math.min(8, level - 1);
    }
    ai.update(dt);
    b.update(dt);
    t += dt;
    st.time = t;
    st.score = b.score;
    for (const r of runs) r.update(st);
  }
  st.ended = true;
  for (const r of runs) r.update(st);
  return runs;
}

describe('ミッションが実際に届く範囲か', () => {
  it('4分間のひとりプレイで、かんたんはほぼ達成でき、むずかしいは簡単すぎない', () => {
    const rate = { easy: [0, 0], normal: [0, 0], hard: [0, 0] } as Record<string, number[]>;
    for (let s = 1; s <= 16; s++) {
      for (const r of playSoloWithMissions(s * 13)) {
        rate[r.m.tier][1]++;
        if (r.done) rate[r.m.tier][0]++;
      }
    }
    const pct = (k: string) => rate[k][0] / rate[k][1];
    console.log('達成率', Object.fromEntries(Object.keys(rate).map((k) => [k, Math.round(pct(k) * 100) + '%'])));
    expect(pct('easy')).toBeGreaterThanOrEqual(0.8);
    expect(pct('easy')).toBeGreaterThanOrEqual(pct('hard'));
  }, 300000);
});

// ---- 保存データ（自己ベストの引き継ぎ） ----
import { loadSave, writeSave, resetSaveCache, modeKey } from '../src/meta/save';

describe('自己ベストの保存', () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
      clear: () => mem.clear(),
      key: () => null,
      length: 0,
    } as Storage;
    resetSaveCache();
  });

  it('前のバージョンのハイスコアを引き継ぐ', () => {
    mem.set('onigiri.best.solo', '5000');
    expect(loadSave().records.bestScore.solo).toBe(5000);
  });

  it('モードごとに分けて保存し、読み直しても残る', () => {
    const s = loadSave();
    s.records.bestScore[modeKey('cpu', 'hard')] = 1234;
    s.records.bestScore[modeKey('solo')] = 999;
    writeSave(s);
    resetSaveCache();
    const t = loadSave();
    expect(t.records.bestScore['cpu-hard']).toBe(1234);
    expect(t.records.bestScore.solo).toBe(999);
  });

  it('壊れたデータでも初期値で起動できる', () => {
    mem.set('onigiri.save', '{壊れた');
    expect(loadSave().coins).toBe(0);
  });
});
