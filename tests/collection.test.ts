import { describe, it, expect } from 'vitest';
import { CHARAS, BGS, ALL_ITEMS, isOwned, buyItem, equip, currentChara, currentBg, takeNewUnlocks, collectionCount, howToGet } from '../src/meta/collection';
import { defaultSave, migrate } from '../src/meta/save';
import { STAGES } from '../src/meta/stages';

const chara = (id: string) => CHARAS.find((x) => x.id === id)!;
const bg = (id: string) => BGS.find((x) => x.id === id)!;
const clearArea = (s: ReturnType<typeof defaultSave>, area: number) => {
  for (const st of STAGES.filter((x) => x.area === area)) s.stages[st.id] = { clearedAt: 1, stars: 1, best: 0 };
};

describe('コレクションのデータ', () => {
  it('職人と背景がそれぞれ6つ、どれも手に入れ方が1つだけ決まっている', () => {
    expect(CHARAS.length).toBe(6);
    expect(BGS.length).toBe(6);
    for (const it of ALL_ITEMS) {
      if (it.id === 'default') continue;
      expect(!!it.unlock !== !!it.price).toBe(true);
      expect(howToGet(it).length).toBeGreaterThan(2);
    }
    expect(new Set(CHARAS.map((x) => x.id)).size).toBe(CHARAS.length);
    expect(new Set(BGS.map((x) => x.id)).size).toBe(BGS.length);
  });

  it('はじめは「いつもの」だけ持っている', () => {
    const s = defaultSave();
    expect(collectionCount(s)).toEqual({ have: 2, total: 12 });
    expect(currentChara(s).id).toBe('default');
    expect(currentBg(s).id).toBe('default');
  });
});

describe('手に入れる・使う', () => {
  it('条件を満たすと手に入り、知らせは1回だけ', () => {
    const s = defaultSave();
    expect(isOwned(s, bg('field'))).toBe(false);
    clearArea(s, 1);
    expect(isOwned(s, bg('field'))).toBe(true);
    expect(takeNewUnlocks(s).map((x) => x.id)).toEqual(['field']);
    expect(takeNewUnlocks(s)).toEqual([]);
    clearArea(s, 2);
    expect(takeNewUnlocks(s).map((x) => `${x.kind}:${x.id}`)).toEqual(['chara:leaf']);
  });

  it('お米と交換：足りないと交換できず、交換すると減る。2回は買えない', () => {
    const s = defaultSave();
    s.coins = 100;
    expect(buyItem(s, chara('chef'))).toBe('short');
    expect(s.coins).toBe(100);
    s.coins = 400;
    expect(buyItem(s, chara('chef'))).toBe('ok');
    expect(s.coins).toBe(250);
    expect(isOwned(s, chara('chef'))).toBe(true);
    expect(buyItem(s, chara('chef'))).toBe('owned');
    expect(s.coins).toBe(250);
    // 条件で手に入るものは交換できない
    expect(buyItem(s, chara('king'))).toBe('notForSale');
  });

  it('持っていないものは使えず、消えたものは「いつもの」にもどる', () => {
    const s = defaultSave();
    expect(equip(s, chara('sakura'))).toBe(false);
    expect(s.collection.chara).toBe('default');
    s.coins = 1000;
    buyItem(s, chara('sakura'));
    expect(equip(s, chara('sakura'))).toBe(true);
    expect(currentChara(s).id).toBe('sakura');
    s.collection.bg = 'nanika';
    expect(currentBg(s).id).toBe('default');
    // 条件のもの（星空）を選んでいても、条件を満たさなければいつもの
    s.collection.bg = 'night';
    expect(currentBg(s).id).toBe('default');
  });
});

describe('保存データ', () => {
  it('STEP 7 までのデータには collection がなく、初期値で読める', () => {
    const s = migrate({ version: 2, coins: 50, stages: {} });
    expect(s.collection).toEqual({ owned: [], seen: [], chara: 'default', bg: 'default' });
    expect(s.coins).toBe(50);
  });

  it('壊れた値は直す', () => {
    const s = migrate({ version: 2, collection: { owned: ['chara:chef', 3, 'chara:chef'], seen: 'x', chara: 5 } });
    expect(s.collection).toEqual({ owned: ['chara:chef'], seen: [], chara: 'default', bg: 'default' });
  });
});
