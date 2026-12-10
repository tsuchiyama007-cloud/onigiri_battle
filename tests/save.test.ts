import { describe, it, expect, beforeEach } from 'vitest';
import {
  loadSave,
  writeSave,
  resetSaveCache,
  migrate,
  exportSave,
  parseExport,
  importSave,
  lastLoadInfo,
  SAVE_KEY,
  BAK_KEY,
  BROKEN_KEY,
  SAVE_VERSION,
} from '../src/meta/save';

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

describe('保存データのバージョンと引き継ぎ', () => {
  it('はじめての人は初期値で、すぐ今の形で保存される', () => {
    const s = loadSave();
    expect(s.version).toBe(SAVE_VERSION);
    expect(s.coins).toBe(0);
    expect(JSON.parse(mem.get(SAVE_KEY)!).version).toBe(SAVE_VERSION);
  });

  it('v1.x（ミッション前）のハイスコア・勝利数・音の設定を引き継ぐ', () => {
    mem.set('onigiri.best.solo', '12000');
    mem.set('onigiri.wins', JSON.stringify({ easy: 3, hard: 1 }));
    mem.set('onigiri.se', 'false');
    mem.set('onigiri.bgm', 'true');
    const s = loadSave();
    expect(s.records.bestScore.solo).toBe(12000);
    expect(s.totals.wins).toEqual({ easy: 3, hard: 1 });
    expect(s.settings).toEqual({ se: false, bgm: true });
    expect(lastLoadInfo.migratedFrom).toBe(0);
    // 古いキーは消さない（前の版に戻しても遊べるように）
    expect(mem.get('onigiri.best.solo')).toBe('12000');
  });

  it('STEP2〜4 の version 1 のデータを version 2 にする', () => {
    mem.set(SAVE_KEY, JSON.stringify({ version: 1, coins: 120, records: { bestScore: { solo: 800 }, bestChain: { solo: 3 } }, missions: { lastTypes: ['score'], completed: 4, history: [] }, achievements: { first_play: 1 } }));
    mem.set('onigiri.bgm', 'false');
    const s = loadSave();
    expect(s.version).toBe(2);
    expect(s.coins).toBe(120);
    expect(s.records.bestChain.solo).toBe(3);
    expect(s.missions.completed).toBe(4);
    expect(s.achievements.first_play).toBe(1);
    expect(s.settings.bgm).toBe(false);
    expect(s.stages).toEqual({});
    expect(s.totals.plays).toBe(0);
  });

  it('読み直しても全部残る（再起動相当）', () => {
    const s = loadSave();
    s.coins = 555;
    s.totals.plays = 7;
    s.totals.playTime = 1234;
    s.records.bestScore['cpu-hard'] = 999;
    s.achievements.win1 = 42;
    s.title = 'first_play';
    s.missions.history.push({ at: 1, type: 'score', tier: 'easy', done: true });
    s.stages['1-1'] = { clearedAt: 1, stars: 2, best: 300 };
    writeSave(s);
    resetSaveCache();
    const t = loadSave();
    expect(t).toEqual(s);
  });
});

describe('壊れにくさ', () => {
  it('本体が壊れていたら予備から戻し、壊れた中身は退避する', () => {
    const s = loadSave();
    s.coins = 10;
    writeSave(s);
    s.coins = 20;
    writeSave(s); // 予備には coins:10 が入る
    mem.set(SAVE_KEY, '{こわれた');
    resetSaveCache();
    const t = loadSave();
    expect(t.coins).toBe(10);
    expect(lastLoadInfo.from).toBe('backup');
    expect(mem.get(BROKEN_KEY)).toBe('{こわれた');
  });

  it('本体も予備も読めなくても起動できる', () => {
    mem.set(SAVE_KEY, 'xxx');
    mem.set(BAK_KEY, 'yyy');
    const s = loadSave();
    expect(s.coins).toBe(0);
    expect(lastLoadInfo.recoveredBroken).toBe(true);
  });

  it('おかしな値（文字・マイナス・NaN）は 0 などに直す', () => {
    const s = migrate({ version: 2, coins: -5, totals: { plays: 'たくさん', nigiri: NaN, wins: { easy: -1, hard: 2 } }, title: 123, missions: { history: 'x' } });
    expect(s.coins).toBe(0);
    expect(s.totals.plays).toBe(0);
    expect(s.totals.nigiri).toBe(0);
    expect(s.totals.wins).toEqual({ easy: 0, hard: 2 });
    expect(s.title).toBe(null);
    expect(s.missions.history).toEqual([]);
  });

  it('新しい版のデータを読んでも、知らない項目を消さない', () => {
    const s = migrate({ version: 99, coins: 7, future: { pets: ['たぬき'] } });
    expect(s.version).toBe(99);
    expect((s as unknown as { future: unknown }).future).toEqual({ pets: ['たぬき'] });
    expect(s.coins).toBe(7);
  });
});

describe('引き継ぎコード', () => {
  it('コードにして戻すと同じデータになる（日本語の称号も）', () => {
    const s = loadSave();
    s.coins = 321;
    s.title = 'nigiri100';
    s.achievements.nigiri100 = 5;
    writeSave(s);
    const code = exportSave();
    expect(code.startsWith('ONIGIRI1:')).toBe(true);
    const back = parseExport(code)!;
    expect(back.coins).toBe(321);
    expect(back.title).toBe('nigiri100');
  });

  it('改行や空白が混ざっても読める', () => {
    const code = exportSave();
    expect(parseExport(' ' + code.slice(0, 20) + '\n' + code.slice(20) + ' ')).not.toBe(null);
  });

  it('間違ったコードではデータを変えない', () => {
    const s = loadSave();
    s.coins = 50;
    writeSave(s);
    expect(importSave('ぜんぜんちがう')).toBe(false);
    expect(importSave('ONIGIRI1:@@@')).toBe(false);
    expect(loadSave().coins).toBe(50);
  });

  it('別の端末のコードで置きかえられる', () => {
    const other = migrate({ version: 2, coins: 999, totals: { plays: 30 } });
    const code = exportSave(other);
    expect(importSave(code)).toBe(true);
    resetSaveCache();
    expect(loadSave().coins).toBe(999);
    expect(loadSave().totals.plays).toBe(30);
  });
});

describe('引き継ぎ直後に本体が壊れても、引き継いだデータが残る（STEP 10 で修正）', () => {
  it('importSave は予備も同じデータにする', async () => {
    const { importSave, exportSave, loadSave, resetSaveCache, defaultSave, SAVE_KEY } = await import('../src/meta/save');
    localStorage.clear();
    resetSaveCache();
    const src = defaultSave();
    src.coins = 777;
    const code = exportSave(src);
    loadSave(); // まっさらで起動（予備は空のデータ）
    expect(importSave(code)).toBe(true);
    localStorage.setItem(SAVE_KEY, '{こわれた');
    resetSaveCache();
    expect(loadSave().coins).toBe(777);
  });
});
