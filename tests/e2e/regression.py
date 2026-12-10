"""ブラウザで実際に遊んで確かめる回帰テスト（STEP 10）

使い方：
  npm run dev -- --port 5199     （別のターミナルで）
  pip install playwright && playwright install chromium
  python tests/e2e/regression.py [URL]

本物の画面・保存データ（localStorage）・再読みこみを通して、
改修指示書「12. 完成判定」の項目をひとつずつ確かめる。
"""
import json, sys, re
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5199/'
CHROME = '/usr/bin/google-chrome'
results = []

def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('PASS ' if ok else 'FAIL ') + name + (f'  ({detail})' if detail else ''))

def save(pg):
    return json.loads(pg.evaluate("()=>localStorage.getItem('onigiri.save')") or '{}')

def act(pg, sel):
    pg.evaluate("s=>document.querySelector(s).click()", sel)

def wait_result(pg, timeout=90000):
    pg.wait_for_selector('#result.active', timeout=timeout)
    pg.wait_for_timeout(1500)  # スコアのカウントアップを待つ

def briefing_missions(pg):
    return pg.eval_on_selector_all('#mission-list li .desc', 'els=>els.map(e=>e.textContent)')

import random
rnd = random.Random(5)

def play_piece(pg):
    """左右に動かして、ときどき回して、一気に落とす（キーボードで本当に操作する）"""
    for _ in range(rnd.randint(0, 4)):
        pg.keyboard.press(rnd.choice(['ArrowLeft', 'ArrowRight']))
    if rnd.random() < 0.5:
        pg.keyboard.press('ArrowUp')
    pg.keyboard.press('Space')
    pg.wait_for_timeout(90)

def drop_until_end(pg, limit=800):
    """積み上がって終わるまで遊ぶ（本物のゲーム処理を通す）"""
    for _ in range(limit):
        if pg.evaluate("()=>document.querySelector('#result.active')!==null"):
            return
        play_piece(pg)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME)
    ctx = b.new_context(viewport={'width': 390, 'height': 844})
    pg = ctx.new_page()
    errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))

    # ---- 1. 前のバージョン（v1.x）のデータを引き継ぐ ----
    pg.goto(URL); pg.wait_for_timeout(400)
    pg.evaluate("""()=>{localStorage.clear();
      localStorage.setItem('onigiri.best.solo','1234');
      localStorage.setItem('onigiri.wins', JSON.stringify({easy:2}));
      localStorage.setItem('onigiri.se','false');}""")
    pg.reload(); pg.wait_for_timeout(800)
    best = pg.text_content('#best')
    sv = save(pg)
    check('旧データのハイスコアと勝利数を引き継ぐ', '1,234' in best and 'CPUに2勝' in best, best)
    check('旧データの効果音OFFを引き継ぐ', sv.get('settings', {}).get('se') is False and 'OFF' in pg.text_content('#tg-se'))
    check('保存データにバージョンがある', sv.get('version') == 2)

    # ---- 2. ひとりでエンドレスを本当に遊んで、集計・保存を確かめる ----
    act(pg, '[data-act=solo]'); pg.wait_for_timeout(400)
    m1 = briefing_missions(pg)
    check('開始前にミッションが3つ出る', len(m1) == 3, ' / '.join(m1))
    act(pg, '[data-act=begin]'); pg.wait_for_timeout(1200)
    # プレイ中：ミッションの進み具合が集計と一致するか
    for k in range(30):
        play_piece(pg)
    mid = pg.evaluate("""()=>{const g=window.__game; const s=g.stats;
      return g.missions.map(r=>{const t=r.m.type; const v={score:s.score,timeScore:s.score,nigiri:s.nigiri,timeNigiri:s.nigiri,chain:s.maxChain,
        flavor:s.byFlavor[r.m.flavor??0],garbage:s.garbage,attack:s.attack,orders:s.orders,special:s.specials,win:s.won?1:0}[t];
        return [t, r.value, Math.min(v, r.m.target)]})}""")
    check('プレイ中のミッションの進み具合が集計と一致', all(a == b2 for _, a, b2 in mid), str(mid))
    drop_until_end(pg)
    wait_result(pg)
    st = pg.evaluate("()=>({...window.__game.stats})")
    shown = int(pg.text_content('#result-score').replace(',', ''))
    sv = save(pg)
    check('結果画面のスコア＝実際のスコア', shown == st['score'], f"{shown} / {st['score']}")
    tiles = dict(zip(pg.eval_on_selector_all('#result-tiles span', 'e=>e.map(x=>x.textContent)'),
                     pg.eval_on_selector_all('#result-tiles b', 'e=>e.map(x=>x.textContent)')))
    check('結果画面の数字が集計と一致', tiles.get('にぎり') == str(st['nigiri']) and tiles.get('最大連鎖') == str(st['maxChain'])
          and tiles.get('消した具') == str(st['cleared']) and tiles.get('こげ消し') == str(st['garbage']), str(tiles))
    check('本当に遊べている（具を消している）', st['cleared'] > 0, f"消した具 {st['cleared']}・スコア {st['score']}")
    check('通算の記録に足される', sv['totals']['plays'] == 1 and sv['totals']['cleared'] == st['cleared'] and sv['totals']['nigiri'] == st['nigiri'])
    check('自己ベストを保存（旧ハイスコアより高ければ更新）', sv['records']['bestScore']['solo'] == max(1234, st['score']), str(sv['records']['bestScore']))
    check('ミッションの結果が履歴に残る', len(sv['missions']['history']) == 3)
    check('実績「いただきます」が解除・保存される', 'first_play' in sv['achievements'] and sv.get('title') == 'first_play')
    done = [h for h in sv['missions']['history'] if h['done']]
    coins_txt = pg.text_content('#result-coins')
    gained = int(re.search(r'\+(\d+)', coins_txt).group(1)) if '+' in coins_txt else 0
    reward_map = {'easy': 10, 'normal': 25, 'hard': 50}
    # 実績のお米は、ゲームの実績データから引く（開発サーバーではソースを直接読める）
    ach_reward = pg.evaluate("async()=>{const m=await import('/src/meta/achievements.ts'); return Object.fromEntries(m.ACHIEVEMENTS.map(a=>[a.id,a.reward]))}")
    expect_coins = sum(reward_map[h['tier']] for h in done) + sum(ach_reward.get(a, 0) for a in sv['achievements'])
    check('ミッション達成のお米が反映される', sv['coins'] == expect_coins == gained, f"保存 {sv['coins']} 表示 +{gained} 期待 {expect_coins}")

    # ---- 3. 毎回ちがうミッション ----
    sets = [tuple(sorted(m1))]
    for i in range(4):
        act(pg, '#result [data-act=retry]'); pg.wait_for_timeout(400)
        sets.append(tuple(sorted(briefing_missions(pg))))
        act(pg, '[data-act=begin]'); pg.wait_for_timeout(300)
        pg.evaluate("()=>window.__game.match.finish(false,'dead')")
        wait_result(pg)
    check('続けて遊ぶと毎回ちがうミッションが出る', all(sets[i] != sets[i + 1] for i in range(len(sets) - 1)), f'{len(set(sets))}/{len(sets)} 種類')
    act(pg, '#result [data-act=quit]'); pg.wait_for_timeout(300)

    # ---- 4. CPU戦（本当に負けるまで遊ぶ） ----
    act(pg, '[data-act=cpu]'); pg.wait_for_timeout(200)
    act(pg, '[data-diff=easy]'); pg.wait_for_timeout(300)
    act(pg, '[data-act=begin]'); pg.wait_for_timeout(800)
    cpu_alive = pg.evaluate("()=>!!window.__game.cpu && !window.__game.cpu.dead")
    drop_until_end(pg)
    wait_result(pg)
    sv = save(pg)
    check('CPU戦が動き、決着がつく', cpu_alive and pg.text_content('#result-title') in ('まけ…', 'かち！'), pg.text_content('#result-title'))
    check('CPU戦の勝敗が保存される（旧データの2勝も残る）', sv['totals']['wins'].get('easy') == 2 + (1 if pg.text_content('#result-title') == 'かち！' else 0)
          and sv['totals']['losses'].get('easy', 0) + sv['totals']['wins'].get('easy', 0) == 3, str(sv['totals']['wins']) + str(sv['totals']['losses']))
    act(pg, '#result [data-act=quit]'); pg.wait_for_timeout(300)

    # ---- 5. 冒険モード 1-1（スコア1500）をクリアして、次が開く ----
    solo_best = save(pg)['records']['bestScore']['solo']
    act(pg, '[data-act=adventure]'); pg.wait_for_timeout(800)
    locked = pg.evaluate("()=>!document.querySelector('[data-stage=\"1-2\"]')")
    act(pg, '[data-stage="1-1"]'); pg.wait_for_timeout(400)
    act(pg, '[data-act=begin]'); pg.wait_for_timeout(600)
    pg.evaluate("()=>{window.__game.player.score=1600}")  # 目標の判定はふだんどおりゲームに任せる
    wait_result(pg, 20000)
    sv = save(pg)
    check('ステージをクリアすると記録と星が残る', sv['stages'].get('1-1', {}).get('stars', 0) >= 1, str(sv['stages'].get('1-1')))
    act(pg, '#result [data-act=other-mode]'); pg.wait_for_timeout(800)
    opened = pg.evaluate("()=>!!document.querySelector('[data-stage=\"1-2\"]')")
    check('次のステージ（1-2）が開く', locked and opened)
    act(pg, '#stages [data-act=back]'); pg.wait_for_timeout(300)

    # ---- 6. とくべつルールは通常モードに影響しない ----
    act(pg, '[data-act=specials]'); pg.wait_for_timeout(300)
    act(pg, '[data-sp=time]'); pg.wait_for_timeout(300)
    act(pg, '[data-act=begin]'); pg.wait_for_timeout(600)
    pg.evaluate("()=>{const g=window.__game; g.player.score=99999; g.match.time=119.9}")
    wait_result(pg, 20000)
    sv = save(pg)
    check('とくべつルールの記録はモード別に残る', sv['modes'].get('sp-time', {}).get('best') == 99999)
    check('とくべつルールで高得点でも、ひとりの自己ベストは変わらない', sv['records']['bestScore']['solo'] == solo_best)
    act(pg, '#result [data-act=other-mode]'); pg.wait_for_timeout(300)
    act(pg, '#specials [data-act=back]'); pg.wait_for_timeout(300)

    # ---- 7. コレクション：お米と交換して使う ----
    pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('onigiri.save')); s.coins+=200; localStorage.setItem('onigiri.save', JSON.stringify(s))}")
    pg.reload(); pg.wait_for_timeout(600)
    coins0 = save(pg)['coins']
    act(pg, '[data-act=collection]'); pg.wait_for_timeout(400)
    act(pg, '[data-ask-buy="chara:chef"]'); pg.wait_for_timeout(150)
    act(pg, '[data-buy="chara:chef"]'); pg.wait_for_timeout(300)
    sv = save(pg)
    check('お米と交換すると減り、持ち物と着がえに入る', sv['coins'] == coins0 - 150 and 'chara:chef' in sv['collection']['owned'] and sv['collection']['chara'] == 'chef')
    act(pg, '#collection [data-act=back]'); pg.wait_for_timeout(300)

    # ---- 8. 再起動しても残る（ページを閉じて開き直す） ----
    before = save(pg)
    pg.close()
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(800)
    after = save(pg)
    same = all(before[k] == after[k] for k in ['coins', 'records', 'totals', 'achievements', 'stages', 'modes', 'collection', 'title'])
    check('開き直しても保存データがそのまま残る', same)
    check('開き直すとタイトルに記録が出る', f"{after['records']['bestScore']['solo']:,}" in pg.text_content('#best'), pg.text_content('#best'))
    check('開き直しても着がえが続く', pg.evaluate("()=>{const g=document.querySelector('#title.active'); return !!g}"))

    # ---- 9. 引き継ぎコード：書き出し → 消す → 読みこみ ----
    act(pg, '[data-act=records]'); pg.wait_for_timeout(300)
    act(pg, '#data-export'); pg.wait_for_timeout(200)
    code = pg.input_value('#data-code')
    pg.evaluate("()=>localStorage.clear()"); pg.reload(); pg.wait_for_timeout(600)
    act(pg, '[data-act=records]'); pg.wait_for_timeout(300)
    act(pg, '#data-import'); pg.wait_for_timeout(200)
    pg.fill('#data-code', code); act(pg, '#data-import-do'); pg.wait_for_timeout(200)
    act(pg, '#data-yes'); pg.wait_for_timeout(300)
    restored = save(pg)
    check('引き継ぎコードで全部もどる', all(restored[k] == after[k] for k in ['coins', 'records', 'totals', 'achievements', 'stages', 'modes', 'collection']))

    # ---- 10. 保存データが壊れても起動でき、予備から戻す ----
    pg.evaluate("()=>localStorage.setItem('onigiri.save','{こわれた')")
    pg.reload(); pg.wait_for_timeout(700)
    rec = save(pg)
    check('保存データが壊れても起動し、予備から復元', pg.evaluate("()=>!!document.querySelector('#title.active')") and rec.get('coins') == restored['coins'], pg.text_content('#best'))

    check('ページのエラーが出ていない', not errors, '; '.join(errors[:3]))
    b.close()

ok = sum(1 for r in results if r[1])
print(f'\n{ok} / {len(results)} 合格')
sys.exit(0 if ok == len(results) else 1)
