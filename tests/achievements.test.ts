import { describe, it, expect, beforeEach } from 'vitest';
import { ACHIEVEMENTS, unlockAchievements, nextAchievements, unlockedTitles, currentTitle } from '../src/meta/achievements';
import { defaultSave, loadSave, writeSave, resetSaveCache } from '../src/meta/save';

describe('実績', () => {
  it('idは重複しない', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });

  it('はじめて遊ぶと「いただきます」と称号「おにぎり見習い」', () => {
    const s = defaultSave();
    s.totals.plays = 1;
    const got = unlockAchievements(s);
    expect(got.map((a) => a.id)).toContain('first_play');
    expect(currentTitle(s)).toBe('おにぎり見習い');
    expect(s.coins).toBe(10);
  });

  it('一度解除した実績は二度目は出ない（お米も1回だけ）', () => {
    const s = defaultSave();
    s.totals.plays = 1;
    unlockAchievements(s);
    const coins = s.coins;
    expect(unlockAchievements(s)).toEqual([]);
    expect(s.coins).toBe(coins);
  });

  it('連鎖・にぎり・勝利・ミッションの数で解除される', () => {
    const s = defaultSave();
    s.records.bestChain['cpu-normal'] = 5;
    s.totals.nigiri = 100;
    s.totals.wins = { easy: 9, hard: 1 };
    s.missions.completed = 10;
    const ids = unlockAchievements(s).map((a) => a.id);
    for (const id of ['chain2', 'chain3', 'chain5', 'first_nigiri', 'nigiri10', 'nigiri100', 'win1', 'win10', 'win_hard', 'mission10']) expect(ids).toContain(id);
    expect(ids).not.toContain('mission50');
    const names = unlockedTitles(s).map((a) => a.title);
    expect(names).toContain('連鎖の達人');
    expect(names).toContain('にぎり職人');
  });

  it('15個解除で「おにぎりマスター」（同じ判定の中でも）', () => {
    const s = defaultSave();
    s.totals = { ...s.totals, plays: 50, nigiri: 100, cleared: 10000, garbage: 100, specials: 10, orders: 10, bestUpdates: 1, wins: { normal: 10, hard: 1 } };
    s.records.bestChain.solo = 5;
    s.missions.completed = 10;
    const ids = unlockAchievements(s).map((a) => a.id);
    expect(ids).toContain('master');
  });

  it('次の実績はいちばん進んでいるものから', () => {
    const s = defaultSave();
    s.totals.plays = 1;
    unlockAchievements(s);
    s.totals.nigiri = 9;
    const next = nextAchievements(s, 1);
    // 解除判定の前なので first_nigiri（9/1 で100%）が先頭
    expect(next[0].a.id).toBe('first_nigiri');
  });
});

describe('実績の保存', () => {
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

  it('解除と称号は読み直しても残る', () => {
    const s = loadSave();
    s.totals.plays = 1;
    unlockAchievements(s);
    writeSave(s);
    resetSaveCache();
    const t = loadSave();
    expect(t.achievements.first_play).toBeGreaterThan(0);
    expect(t.title).toBe('first_play');
  });

  it('STEP2/3 の古い形式（totals なし）を読んでも欠けない', () => {
    mem.set('onigiri.save', JSON.stringify({ version: 1, coins: 85, records: { bestScore: { solo: 100 }, bestChain: {} }, missions: { lastTypes: [], completed: 3, history: [] } }));
    mem.set('onigiri.wins', JSON.stringify({ easy: 2 }));
    const s = loadSave();
    expect(s.coins).toBe(85);
    expect(s.totals.plays).toBe(0);
    expect(s.totals.wins.easy).toBe(2);
    expect(s.achievements).toEqual({});
  });
});
