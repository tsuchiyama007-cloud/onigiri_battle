import '@fontsource/m-plus-rounded-1c/800.css';
import './style.css';
import { GameScreen, MatchResult, Mode } from './gameScreen';
import type { Difficulty } from './game/ai';
import { sound } from './audio';
import { Board } from './game/board';
import { BoardView } from './render/boardView';
import { getSprite, SQ3, FLAVORS } from './render/sprites';
import { makeRng, idx, NORI, GARBAGE } from './game/core';
import { generateMissions, describeMission, MissionRun, TIER_LABEL, TIER_COLOR, Mission } from './meta/missions';
import { loadSave, writeSave, exportSave, parseExport, lastLoadInfo, requestPersistence } from './meta/save';
import { ModeConfig, soloConfig, cpuConfig, initialFlavors } from './game/modes';
import { renderWorldMap, MapHandle } from './ui/worldMap';
import { AREAS, STAGES, stageById, stageConfig, nextStage, isUnlocked, totalStars, firstClearReward, goalText } from './meta/stages';
import { Raccoon, setDefaultLook } from './render/raccoon';
import { CHARAS, BGS, CollectionItem, BgLook, isOwned, buyItem, equip, currentChara, currentBg, takeNewUnlocks, collectionCount, howToGet } from './meta/collection';
import { SPECIALS, specialById, specialConfig, specialKey, recordSpecial, rankOf, rankText, fmtValue, colorPair, SpecialId, SpecialRecordResult } from './meta/specials';
import { ACHIEVEMENTS, unlockAchievements, nextAchievements, unlockedTitles, currentTitle, Achievement } from './meta/achievements';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const screens = ['title', 'diff', 'howto', 'game', 'records', 'stages', 'specials', 'collection'];
let mapHandle: MapHandle | null = null;
/** いま描いている背景（同じなら描き直さない） */
let lastBgId = '';
function show(id: string) {
  for (const s of screens) $(`#${s}`).classList.toggle('active', s === id);
  if (id !== 'stages') {
    mapHandle?.destroy();
    mapHandle = null;
  }
}
function overlay(id: string, on: boolean) {
  $(`#${id}`).classList.toggle('active', on);
}

// ---------- 設定 ----------
sound.seOn = loadSave().settings.se;
sound.bgmOn = loadSave().settings.bgm;
function saveSettings() {
  const sv = loadSave();
  sv.settings = { se: sound.seOn, bgm: sound.bgmOn };
  writeSave(sv);
}
function refreshToggles() {
  const se = $('#tg-se');
  const bgm = $('#tg-bgm');
  se.textContent = `効果音 ${sound.seOn ? 'ON' : 'OFF'}`;
  bgm.textContent = `BGM ${sound.bgmOn ? 'ON' : 'OFF'}`;
  se.classList.toggle('off', !sound.seOn);
  bgm.classList.toggle('off', !sound.bgmOn);
}
$('#tg-se').addEventListener('click', () => {
  sound.unlock();
  sound.seOn = !sound.seOn;
  saveSettings();
  refreshToggles();
  sound.se('select');
});
$('#tg-bgm').addEventListener('click', () => {
  sound.unlock();
  sound.bgmOn = !sound.bgmOn;
  saveSettings();
  refreshToggles();
});
refreshToggles();

function refreshBest() {
  const best = loadSave().records.bestScore.solo ?? 0;
  const sv0 = loadSave();
  const wins = sv0.totals.wins;
  const parts: string[] = [];
  if (best) parts.push(`ひとりでハイスコア ${best.toLocaleString()}`);
  const w = (wins.easy ?? 0) + (wins.normal ?? 0) + (wins.hard ?? 0);
  if (w) parts.push(`CPUに${w}勝`);
  const coins = loadSave().coins;
  if (coins) parts.push(`お米 ${coins.toLocaleString()}`);
  $('#best').textContent = parts.join('　');
  applyCosmetics(sv0);
  $('#col-dot').hidden = !hasUnseenUnlocks(sv0);
  const t = currentTitle(sv0);
  const tEl = $('#my-title');
  tEl.hidden = !t;
  tEl.textContent = t ? `称号：${t}` : '';
}
refreshBest();

// ---------- 背景 ----------
function drawBg(look: BgLook = currentBg(loadSave()).look) {
  const cv = $<HTMLCanvasElement>('#bg');
  const dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = innerWidth * dpr;
  cv.height = innerHeight * dpr;
  const ctx = cv.getContext('2d')!;
  ctx.scale(dpr, dpr);
  paintBg(ctx, innerWidth, innerHeight, look, dpr);
}

/** 背景を描く（コレクションの見本にも使う） */
function paintBg(ctx: CanvasRenderingContext2D, W: number, H: number, look: BgLook, dpr: number, w = 46) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, look.top);
  g.addColorStop(1, look.bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // ちらす飾り（毎回同じ場所になるよう、決まった乱数で）
  const rng = makeRng(7);
  const n = Math.round((W * H) / 9000);
  ctx.save();
  for (let i = 0; i < n && look.deco; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const k = 0.6 + rng() * 0.8;
    ctx.save();
    ctx.translate(x, y);
    const ang = rng() * Math.PI * 2;
    if (look.deco !== 'waves') ctx.rotate(ang);
    switch (look.deco) {
      case 'stars':
        ctx.fillStyle = i % 3 ? 'rgba(255,214,90,0.7)' : 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        for (let j = 0; j < 8; j++) {
          const r = (j % 2 ? 2 : 6) * k;
          ctx.lineTo(Math.cos((j * Math.PI) / 4) * r, Math.sin((j * Math.PI) / 4) * r);
        }
        ctx.fill();
        break;
      case 'petals':
        ctx.fillStyle = 'rgba(255,150,190,0.45)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 6 * k, 3.6 * k, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'waves':
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-14 * k, 0);
        ctx.quadraticCurveTo(-7 * k, -5 * k, 0, 0);
        ctx.quadraticCurveTo(7 * k, 5 * k, 14 * k, 0);
        ctx.stroke();
        break;
      case 'rice':
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.4 * k, 2 * k, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
    }
    ctx.restore();
  }
  ctx.restore();
  // うっすら三角模様
  const h = w * SQ3;
  ctx.globalAlpha = look.alpha;
  for (let r = 0; r * h < H + h; r++)
    for (let c = -1; (c * w) / 2 < W + w; c++) {
      if ((r * 7 + c * 3) % 5 !== 0) continue;
      const up = ((r + c) & 1) === 0;
      const sp = getSprite((r + c * 2) % 5 < 0 ? 0 : (r + c * 2) % 5, up, w, dpr);
      ctx.drawImage(sp.canvas, (c * w) / 2 - sp.pad, r * h - sp.pad, sp.canvas.width / dpr, sp.canvas.height / dpr);
    }
  ctx.globalAlpha = 1;
}

function drawLogoArt() {
  const cv = $<HTMLCanvasElement>('#logo-art');
  const dpr = Math.min(3, devicePixelRatio || 1);
  cv.width = 320 * dpr;
  cv.height = 140 * dpr;
  const ctx = cv.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const w = 72;
  // ▲▼▲▼▲ の5人ならび
  const order = [0, 1, 2, 3, 4];
  order.forEach((f, i) => {
    const up = i % 2 === 0;
    const sp = getSprite(f, up, w, dpr);
    const x = 160 - w * 1.5 + (i * w) / 2;
    const y = 40 + (i === 2 ? -12 : 0);
    ctx.drawImage(sp.canvas, x - sp.pad, y - sp.pad, sp.canvas.width / dpr, sp.canvas.height / dpr);
  });
}

// ---------- あそびかた ----------
interface Demo {
  title: string;
  text: string;
  cells: [number, number, number][];
  rows: [number, number];
  cols: [number, number];
  labels?: boolean;
}

const DEMOS: Demo[] = [
  {
    title: '① ふたつ組で落ちてくる',
    text:
      '左右にドラッグで移動、タップで回転（縦にも横にもできます）。下にサッとはらうと一気に落下。着地すると1こずつバラけて下に落ちます。' +
      (matchMedia('(hover: hover) and (pointer: fine)').matches ? '（キーボード：←→で移動、↑/Xで回転、↓でゆっくり、スペースで一気に落とす）' : ''),
    cells: [
      [7, 3, 1],
      [7, 4, 2],
      [10, 1, 0],
      [10, 2, 1],
      [10, 3, 2],
      [10, 5, 0],
      [9, 5, 1],
      [10, 6, 2],
    ],
    rows: [6, 10],
    cols: [0, 7],
  },
  {
    title: '② 上下左右で3つつながると消える',
    text: '同じ具が上下左右でとなり合うとつながります。つながった所はくっついて見えるので、ひと目でわかります。3つ以上で消え、落ちてきてまた消えると「れんさ」！',
    cells: [
      [10, 0, 0],
      [10, 1, 0],
      [10, 2, 0],
      [9, 4, 1],
      [10, 4, 1],
      [10, 3, 1],
      [10, 5, 2],
      [10, 6, 2],
      [9, 6, 2],
      [9, 5, 0],
    ],
    rows: [8, 10],
    cols: [0, 7],
  },
  {
    title: '③ 4枚で「にぎり！」',
    text: 'まん中の三角の3辺ぜんぶを同じ具でかこむと、大きな三角おにぎりが完成！大ダメージ＆周りのこげもまとめて消せます。コツ：左右に1こずつ置いておき、同じ具のペアを縦にしてすき間に落とす！',
    cells: [
      [9, 3, 1],
      [10, 2, 1],
      [10, 3, 1],
      [10, 4, 1],
      [10, 1, 2],
      [10, 5, 0],
      [9, 5, 2],
    ],
    rows: [8, 10],
    cols: [0, 7],
  },
  {
    title: '④ ご注文と、のり',
    text: '上の「ご注文」の具を決められた数だけ消すと、黒い「のり」が届きます。のりが乗った（ふれた）具は、盤面にあるぶんぜんぶ消えます！',
    cells: [
      [9, 4, NORI],
      [10, 4, 2],
      [10, 3, 0],
      [10, 5, 1],
      [10, 1, 2],
      [10, 6, 2],
      [9, 6, 0],
    ],
    rows: [8, 10],
    cols: [0, 7],
  },
  {
    title: '⑤ ひっさつ「ぜんぶにぎり」',
    text: '具を消すほど盤面の左のゲージがたまります。満タンになったらゲージをタップ！2つ以上となり合っている具と、こげをまとめて全部消します。そこから連鎖も起きて爽快！（キーボードは C）',
    cells: [
      [10, 0, 0],
      [10, 1, 0],
      [10, 2, 1],
      [9, 2, 1],
      [10, 3, GARBAGE],
      [10, 4, 2],
      [10, 5, 2],
      [9, 5, GARBAGE],
      [10, 6, 3],
      [9, 6, 0],
    ],
    rows: [8, 10],
    cols: [0, 7],
  },
  {
    title: '⑥ こげ（おじゃま）',
    text: 'れんさ・にぎり・のり・ひっさつで相手にこげを送れます。こげはとなりで具を消すといっしょに消えます。届く前に自分も消せば相殺できます。出口がふさがると負け！',
    cells: [
      [10, 1, GARBAGE],
      [10, 2, GARBAGE],
      [10, 3, 2],
      [10, 4, GARBAGE],
      [9, 3, GARBAGE],
      [9, 4, 2],
      [9, 2, 2],
      [10, 5, 1],
    ],
    rows: [8, 10],
    cols: [0, 7],
  },
  {
    title: '⑦ おにぎりの具',
    text: '最初は 梅・鮭・たくあん の3種類。ひとりモードはレベル6で「高菜」、レベル11で「昆布」が加わります。CPU戦は「ふつう」から高菜、「むずかしい」は5種類。長い勝負になると途中で増えていきます。',
    cells: [
      [10, 0, 0],
      [10, 2, 1],
      [10, 4, 2],
      [10, 6, 3],
      [10, 8, 4],
    ],
    rows: [10, 10],
    cols: [0, 8],
    labels: true,
  },
];

let howtoPage = 0;
function renderHowto() {
  const d = DEMOS[howtoPage];
  const host = $('#howto-pages');
  host.innerHTML = '';
  const cv = document.createElement('canvas');
  host.appendChild(cv);
  const h3 = document.createElement('h3');
  h3.textContent = d.title;
  const p = document.createElement('p');
  p.textContent = d.text;
  host.append(h3, p);
  const dpr = Math.min(3, devicePixelRatio || 1);
  const w = 64;
  const colsW = ((d.cols[1] - d.cols[0] + 2) / 2) * w;
  const rowsH = (d.rows[1] - d.rows[0] + 1) * w * SQ3 + (d.labels ? 26 : 0);
  const pad = 14;
  cv.width = (colsW + pad * 2) * dpr;
  cv.height = (rowsH + pad * 2) * dpr;
  cv.style.maxWidth = `${colsW + pad * 2}px`;
  const ctx = cv.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const board = new Board(makeRng(1), makeRng(2));
  for (const [r, c, v] of d.cells) board.grid[idx(r, c)] = v;
  const view = new BoardView(board);
  view.showGhost = false;
  view.layout(pad - (d.cols[0] * w) / 2, pad - d.rows[0] * w * SQ3, w);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, colsW + pad * 2, rowsH + pad * 2, 18);
  ctx.clip();
  ctx.fillStyle = '#fff6ea';
  ctx.fillRect(0, 0, colsW + pad * 2, rowsH + pad * 2);
  view.draw(ctx, dpr, 0);
  ctx.restore();
  if (d.labels) {
    ctx.font = `800 15px 'M PLUS Rounded 1c', sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#5a3a2a';
    for (const [r, c, v] of d.cells) {
      const p = view.centroid(r, c);
      ctx.fillText(FLAVORS[v].name, view.x + p.x, view.y + (r + 1) * w * SQ3 + 20);
    }
  }
  if (howtoPage === 0) {
    // 矢印
    ctx.strokeStyle = '#ef3b55';
    ctx.fillStyle = '#ef3b55';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    const y = pad + w * SQ3 * 1.5;
    const cx = pad + ((3 - d.cols[0]) * w) / 2 + w / 2 + w / 4;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + s * w * 0.75, y);
      ctx.lineTo(cx + s * w * 1.25, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + s * w * 1.4, y);
      ctx.lineTo(cx + s * w * 1.2, y - 8);
      ctx.lineTo(cx + s * w * 1.2, y + 8);
      ctx.fill();
    }
  }
  const dots = $('#howto-dots');
  dots.innerHTML = DEMOS.map((_, i) => `<span class="${i === howtoPage ? 'on' : ''}"></span>`).join('');
}
$('#howto-prev').addEventListener('click', () => {
  howtoPage = (howtoPage + DEMOS.length - 1) % DEMOS.length;
  renderHowto();
  sound.se('move');
});
$('#howto-next').addEventListener('click', () => {
  howtoPage = (howtoPage + 1) % DEMOS.length;
  renderHowto();
  sound.se('move');
});

// ---------- ゲーム ----------
let game: GameScreen | null = null;
let lastCfg: ModeConfig = cpuConfig('normal');

function startGame(mode: Mode, diff: Difficulty = 'normal', preset?: Mission[]) {
  startPlay(mode === 'cpu' ? cpuConfig(diff) : soloConfig(), preset);
}

function startPlay(cfg: ModeConfig, preset?: Mission[]) {
  sound.unlock();
  game?.destroy();
  lastCfg = cfg;
  overlay('pause', false);
  overlay('result', false);
  show('game');
  // ミッションを決める（直前と同じ種類はなるべく避ける）
  const save = loadSave();
  let missions: Mission[] = [];
  if (cfg.missions) {
    missions = preset ?? generateMissions(missionCtx(cfg), save.missions.lastTypes, Math.random);
    save.missions.lastTypes = missions.map((m) => m.type);
    writeSave(save);
  }
  coinsThisRun = 0;

  const canvas = $<HTMLCanvasElement>('#game-canvas');
  game = new GameScreen(canvas, cfg, missions);
  game.onEnd = onEnd;
  game.onFlavors = renderLegend;
  game.onMissionDone = (m) => {
    const sv = loadSave();
    sv.coins += m.m.reward;
    sv.missions.completed++;
    writeSave(sv);
    coinsThisRun += m.m.reward;
  };
  renderLegend(game.flavorCount);
  if (import.meta.env.DEV) (window as unknown as { __game: GameScreen }).__game = game;
  // はじめに目標（ミッション／ステージの条件）を見せてから始める
  renderBriefing(cfg, missions);
  for (const b of document.querySelectorAll<HTMLElement>('#mission [data-act="quit"], #pause [data-act="quit"]')) {
    b.textContent = cfg.kind === 'stage' ? 'ステージ選択へ' : cfg.kind === 'special' ? 'とくべつルールへ' : 'タイトルへ';
  }
  overlay('mission', true);
}

/** 開始前の画面：ミッションか、ステージのクリア条件 */
function renderBriefing(cfg: ModeConfig, missions: Mission[]) {
  const head = $('#mission-head');
  const note = $('#mission-note');
  if (cfg.kind === 'stage' && cfg.goal) {
    const st = stageById(cfg.key.replace('stage-', ''))!;
    const area = AREAS[st.area - 1];
    head.textContent = `${area.name} ${st.id}`;
    const rec = loadSave().stages[st.id];
    const par = cfg.par ?? 0;
    const starLines =
      cfg.goal.type === 'survive'
        ? ['クリア', 'こげを15こ以上消してクリア', 'こげを30こ以上消してクリア']
        : ['クリア', `${fmtTime(par)}以内にクリア`, `${fmtTime(Math.floor(par * 0.6))}以内にクリア`];
    const extras: string[] = [];
    if (cfg.garbageRows) extras.push(`最初からこげが${cfg.garbageRows}段`);
    if (cfg.rain) extras.push('こげが降ってくる');
    if (cfg.cpuGarbageRows) extras.push(`CPUは最初からこげ${cfg.cpuGarbageRows}段（ハンデ）`);
    extras.push(`具は${cfg.flavors}種類`);
    $('#mission-list').innerHTML =
      `<li class="goal" style="--tier:${area.color}"><span class="tier">目標</span><span class="desc">${goalText(cfg.goal, cfg.timeLimit)}</span><span></span><span class="state">${extras.join('・')}</span></li>` +
      starLines.map((t, i) => `<li class="star-row ${rec && rec.stars > i ? 'done' : ''}" style="--tier:#ffb31a"><span class="stars">${'★'.repeat(i + 1)}</span><span class="desc">${t}</span><span></span></li>`).join('');
    note.textContent = rec ? `これまでの記録：${'★'.repeat(rec.stars)}${'☆'.repeat(3 - rec.stars)}` : `はじめてクリアすると +${firstClearReward(st)} お米`;
  } else if (cfg.kind === 'special') {
    const sp = specialById(cfg.key.replace('sp-', ''))!;
    const rec = loadSave().modes[cfg.key];
    const have = rankOf(sp, rec?.best);
    head.textContent = sp.name;
    $('#mission-list').innerHTML =
      `<li class="goal" style="--tier:${sp.color}"><span class="tier">ルール</span><span class="desc">${sp.catch}</span><span></span><span class="state">${sp.rules.join('・')}</span></li>` +
      sp.ranks
        .map((_, i) => `<li class="star-row ${have > i ? 'done' : ''}" style="--tier:#ffb31a"><span class="stars">${'★'.repeat(i + 1)}</span><span class="desc">${rankText(sp, i)}</span><span class="reward">${have > i ? '' : `+${sp.rankReward[i]} お米`}</span></li>`)
        .join('');
    note.textContent = rec && rec.best > 0 ? `自己ベスト：${fmtValue(sp, rec.best)}` : 'はじめての挑戦！';
  } else {
    head.textContent = '今回のミッション';
    renderMissions($('#mission-list'), missions);
    note.textContent = 'プレイ中は、スコアの横の丸で進み具合が見られます';
  }
}

function fmtTime(sec: number) {
  return `${Math.floor(sec / 60)}:${(sec % 60).toString().padStart(2, '0')}`;
}

let coinsThisRun = 0;

function beginGame() {
  overlay('mission', false);
  game?.start();
}

/** ミッションの一覧（進み具合つき）を描く */
function renderMissions(el: HTMLElement, list: (Mission | MissionRun)[]) {
  el.innerHTML = list
    .map((x) => {
      const run = x instanceof MissionRun ? x : null;
      const m = run ? run.m : (x as Mission);
      const cls = run?.done ? 'done' : run?.failed ? 'failed' : '';
      const state = run
        ? run.done
          ? '<span class="state">達成！</span>'
          : run.failed
            ? '<span class="state">ざんねん…</span>'
            : `<span class="bar"><i style="width:${Math.round(run.ratio * 100)}%"></i></span><span class="state">${run.value.toLocaleString()} / ${m.target.toLocaleString()}</span>`
        : '';
      return `<li class="${cls}" style="--tier:${TIER_COLOR[m.tier]}"><span class="tier">${TIER_LABEL[m.tier]}</span><span class="desc">${describeMission(m)}</span><span class="reward">+${m.reward} お米</span>${state}</li>`;
    })
    .join('');
}

/** プレイ画面上部の「具の名前」一覧 */
const legendIcons = new Map<number, string>();
function legendIcon(f: number): string {
  let url = legendIcons.get(f);
  if (!url) {
    const sp = getSprite(f, true, 36, 1);
    url = sp.canvas.toDataURL();
    legendIcons.set(f, url);
  }
  return url;
}
function renderLegend(n: number) {
  const set = lastCfg.flavorSet?.length ? lastCfg.flavorSet : FLAVORS.slice(0, n).map((_, i) => i);
  $('#legend').innerHTML = set.map((i) => `<span><img src="${legendIcon(i)}" alt="">${FLAVORS[i].name}</span>`).join('');
}

// ---------- リザルト ----------
let nextMissions: Mission[] | null = null;
let resultRaf = 0;

function missionCtx(cfg: ModeConfig) {
  return { mode: cfg.cpu ? ('cpu' as const) : ('solo' as const), cpu: cfg.cpu, hasGarbage: true, flavors: initialFlavors(cfg) };
}

function onEnd(r: MatchResult) {
  const st = r.stats;
  const cfg = r.cfg;
  const key = cfg.key;
  const sv = loadSave();
  // ステージの記録
  const isStage = cfg.kind === 'stage';
  const stage = isStage ? stageById(key.replace('stage-', '')) : undefined;
  let stageReward = 0;
  let firstClear = false;
  let starsUp = false;
  if (stage && r.end.success) {
    const prev = sv.stages[stage.id];
    firstClear = !prev;
    starsUp = !!prev && r.end.stars > prev.stars;
    if (firstClear) {
      stageReward = firstClearReward(stage);
      sv.coins += stageReward;
    }
    sv.stages[stage.id] = {
      clearedAt: prev?.clearedAt ?? Date.now(),
      stars: Math.max(prev?.stars ?? 0, r.end.stars),
      best: Math.max(prev?.best ?? 0, r.score),
    };
  }

  // 自己ベスト
  const prevBest = sv.records.bestScore[key] ?? 0;
  const prevChain = sv.records.bestChain[key] ?? 0;
  const newBest = r.score > prevBest && r.score > 0;
  const newChain = st.maxChain > prevChain && prevChain > 0;
  if (newBest) sv.records.bestScore[key] = r.score;
  if (st.maxChain > prevChain) sv.records.bestChain[key] = st.maxChain;
  // 通算の記録
  const tt = sv.totals;
  tt.plays++;
  tt.playTime += r.time;
  tt.nigiri += st.nigiri;
  tt.cleared += st.cleared;
  tt.garbage += st.garbage;
  tt.attack += st.attack;
  tt.orders += st.orders;
  tt.specials += st.specials;
  if (newBest && prevBest > 0) tt.bestUpdates++;
  if (cfg.cpu) {
    const d = cfg.cpu;
    if (r.win) tt.wins[d] = (tt.wins[d] ?? 0) + 1;
    else tt.losses[d] = (tt.losses[d] ?? 0) + 1;
  }
  const special = cfg.kind === 'special' ? specialById(key.replace('sp-', '')) : undefined;
  const spRes: SpecialRecordResult | null = special ? recordSpecial(sv, special, r.end, r.score, r.time) : null;
  const coinsBeforeAch = sv.coins;
  const unlocked = unlockAchievements(sv);
  const newItems = takeNewUnlocks(sv);
  const achCoins = sv.coins - coinsBeforeAch;

  // ミッションの記録と、次のプレイのミッション
  for (const m of r.missions) sv.missions.history.push({ at: Date.now(), type: m.m.type, tier: m.m.tier, done: m.done });
  sv.missions.history = sv.missions.history.slice(-100);
  nextMissions = cfg.missions ? generateMissions(missionCtx(cfg), r.missions.map((m) => m.m.type), Math.random) : null;
  writeSave(sv);

  // 見出し
  const modeName = stage ? `${AREAS[stage.area - 1].name} ${stage.id}` : cfg.name;
  $('#result-title').textContent = special
    ? special.metric === 'time'
      ? r.end.success
        ? `クリア！ ${'★'.repeat(spRes!.rank)}${'☆'.repeat(3 - spRes!.rank)}`
        : 'しっぱい…'
      : r.end.reason === 'timeUp'
        ? 'タイムアップ！'
        : 'おしまい！'
    : isStage
    ? r.end.success
      ? `クリア！ ${'★'.repeat(r.end.stars)}${'☆'.repeat(3 - r.end.stars)}`
      : 'しっぱい…'
    : cfg.cpu
      ? r.win
        ? 'かち！'
        : 'まけ…'
      : 'おつかれさま！';
  $('#result-mode').textContent = `${modeName}のスコア`;

  // スコアはカウントアップ、そのあと自己ベスト
  const scoreEl = $('#result-score');
  const bestEl = $('#result-best');
  bestEl.className = 'best-line';
  bestEl.textContent = '';
  const t0 = performance.now();
  const dur = Math.min(900, 300 + r.score / 40);
  const tick = (now: number) => {
    const k = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - k, 3);
    scoreEl.textContent = Math.round(r.score * e).toLocaleString();
    if (k < 1) requestAnimationFrame(tick);
    else if (special && spRes) {
      // とくべつルールは、モードごとの記録（おじゃま地獄はクリアタイム）でくらべる
      if (spRes.value === null) bestEl.textContent = spRes.prev ? `自己ベスト ${fmtValue(special, spRes.prev)}` : 'クリアすると記録が残ります';
      else if (spRes.newBest) {
        bestEl.className = 'best-line new';
        bestEl.textContent = spRes.prev ? `新記録 ${fmtValue(special, spRes.value)}！（前回 ${fmtValue(special, spRes.prev)}）` : `初めての記録！ ${fmtValue(special, spRes.value)}`;
        if (spRes.prev) {
          confetti();
          sound.se('win');
        }
      } else bestEl.textContent = `今回 ${fmtValue(special, spRes.value)}　自己ベスト ${fmtValue(special, spRes.prev!)}`;
    } else if (newBest) {
      bestEl.className = 'best-line new';
      bestEl.textContent = prevBest ? `自己ベスト更新！（前回 ${prevBest.toLocaleString()}）` : '初めての記録！';
      if (prevBest) {
        confetti();
        sound.se('win');
      }
    } else {
      bestEl.textContent = `自己ベスト ${prevBest.toLocaleString()}（あと ${(prevBest - r.score + 1).toLocaleString()}）`;
    }
  };
  requestAnimationFrame(tick);

  // 数字のタイル
  const mm = Math.floor(r.time / 60);
  const ss = Math.floor(r.time % 60)
    .toString()
    .padStart(2, '0');
  const tiles: [string, string, boolean][] = [
    ['にぎり', `${st.nigiri}`, false],
    ['最大連鎖', `${st.maxChain}`, newChain],
    ['消した具', `${st.cleared}`, false],
    ['こげ消し', `${st.garbage}`, false],
    cfg.cpu ? ['攻撃', `${st.attack}`, false] : ['ご注文', `${st.orders}`, false],
    ['タイム', `${mm}:${ss}`, false],
  ];
  $('#result-tiles').innerHTML = tiles
    .map(([label, val, rec], i) => `<div class="tile${rec ? ' rec' : ''}" style="animation-delay:${0.15 + i * 0.06}s"><b>${val}</b><span>${label}</span></div>`)
    .join('');

  // ミッション
  const doneN = r.missions.filter((m) => m.done).length;
  $('#result-mission-sec').hidden = !r.missions.length && !isStage && !special;
  if (special && spRes) {
    $('#result-mission-title').textContent = 'ランク';
    $('#result-missions').innerHTML = special.ranks
      .map((_, i) => {
        const got = spRes.rank > i;
        const fresh = got && spRes.prevRank <= i;
        return `<li class="${got ? 'done' : ''}" style="--tier:${special.color}"><span class="tier">${'★'.repeat(i + 1)}</span><span class="desc">${rankText(special, i)}</span><span class="reward">${fresh ? `+${special.rankReward[i]} お米` : ''}</span><span class="state">${fresh ? 'はじめて達成！' : got ? '達成ずみ' : 'まだ'}</span></li>`;
      })
      .join('');
  } else if (isStage) {
    const msg = r.end.success
      ? firstClear
        ? `はじめてクリア！ +${stageReward} お米`
        : starsUp
          ? `星の記録を更新！`
          : 'クリア！'
      : r.end.reason === 'timeUp'
        ? '時間切れ… もう一度！'
        : 'つみあがってしまった… もう一度！';
    $('#result-mission-title').textContent = 'ステージ';
    $('#result-missions').innerHTML = `<li class="${r.end.success ? 'done' : 'failed'}" style="--tier:${AREAS[stage!.area - 1].color}"><span class="tier">目標</span><span class="desc">${goalText(cfg.goal!, cfg.timeLimit)}</span><span></span><span class="state">${msg}</span></li>`;
  } else {
    $('#result-mission-title').textContent = 'ミッション';
    renderMissions($('#result-missions'), r.missions);
  }
  const gained = coinsThisRun + achCoins + stageReward + (spRes?.reward ?? 0);
  $('#result-coins').textContent = r.missions.length
    ? `${doneN}/${r.missions.length} 達成　+${gained} お米（合計 ${sv.coins.toLocaleString()}）`
    : gained
      ? `+${gained} お米（合計 ${sv.coins.toLocaleString()}）`
      : '';
  // ボタン：ステージなら「次のステージ」「ステージ選択へ」
  const next = stage ? nextStage(stage.id) : undefined;
  const nextBtn = $('[data-act="peek-next"]');
  const otherBtn = $('[data-act="other-mode"]');
  if (isStage) {
    nextBtn.dataset.act2 = 'next-stage';
    nextBtn.textContent = next && isUnlocked(sv, next.id) ? '次のステージへ' : 'ステージ選択へ';
    nextBtn.hidden = false;
    otherBtn.textContent = 'ステージ選択へ';
    otherBtn.dataset.act2 = 'stage-select';
    nextStageId = next && isUnlocked(sv, next.id) ? next.id : null;
  } else if (special) {
    delete nextBtn.dataset.act2;
    nextBtn.hidden = true;
    otherBtn.textContent = 'とくべつルールへ';
    otherBtn.dataset.act2 = 'special-select';
  } else {
    delete nextBtn.dataset.act2;
    delete otherBtn.dataset.act2;
    nextBtn.hidden = !cfg.missions;
    otherBtn.textContent = '別のモードへ';
  }
  renderNewAchievements(unlocked, newItems);
  renderNextAchievements($('#result-goal-list'), sv);
  if (unlocked.length) setTimeout(() => sound.se('order'), 900);
  $('#result-next').hidden = true;
  if (!isStage) $('[data-act="peek-next"]').textContent = '次のミッション';

  overlay('result', true);
  startResultArt(spRes?.newBest || newBest || r.win || r.end.success || (!cfg.cpu && doneN > 0) ? 'cheer' : 'tired');
  refreshBest();
  ($('#result .panel') as HTMLElement).scrollTop = 0;
}

function renderNewAchievements(list: Achievement[], items: CollectionItem[] = []) {
  const box = $('#result-ach');
  box.hidden = !list.length && !items.length;
  $('#result-ach-list').innerHTML =
    list
      .map(
        (a, i) =>
          `<li style="animation-delay:${0.6 + i * 0.15}s"><span class="medal">★</span><b>${a.name}</b><span class="rw">+${a.reward} お米</span><small>${a.desc}</small>${a.title ? `<span class="ttl">称号「${a.title}」をゲット！</span>` : ''}</li>`,
      )
      .join('') +
    items
      .map(
        (it, i) =>
          `<li class="col-new" style="animation-delay:${0.6 + (list.length + i) * 0.15}s"><span class="medal">新</span><b>${it.kind === 'chara' ? '職人' : '背景'}「${it.name}」</b><span class="rw">コレクションに追加</span><small>${howToGet(it)}で手に入れた！ コレクション画面で使えます</small></li>`,
      )
      .join('');
}

function renderNextAchievements(el: HTMLElement, sv: ReturnType<typeof loadSave>) {
  const next = nextAchievements(sv, 2);
  $('#result-goal').hidden = !next.length;
  el.innerHTML = next
    .map(
      (x) =>
        `<li><b>${x.a.name}</b><span class="num">${x.value.toLocaleString()} / ${x.target.toLocaleString()}</span><small>${x.a.desc}${x.a.title ? `（称号「${x.a.title}」）` : ''}</small><span class="bar"><i style="width:${Math.round((x.value / x.target) * 100)}%"></i></span></li>`,
    )
    .join('');
}

// ---------- 冒険モード：ステージ選択 ----------
let nextStageId: string | null = null;

function renderStageSelect() {
  const sv = loadSave();
  $('#stages-head').textContent = `★ ${totalStars(sv)}/${STAGES.length * 3}`;
  mapHandle?.destroy();
  mapHandle = renderWorldMap($('#world-map'), sv);
}

function goalShort(t: string) {
  return (
    { score: 'スコア', nigiri: 'にぎり', chain: '連鎖', flavor: '具', orders: '注文', special: 'ひっさつ', garbage: 'こげ', clearGarbage: 'こげ全消し', win: 'VS CPU', survive: '生き残り' } as Record<string, string>
  )[t];
}

document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('[data-stage]') as HTMLElement | null;
  if (!b) return;
  const st = stageById(b.dataset.stage!);
  if (st) {
    sound.se('select');
    startPlay(stageConfig(st));
  }
});

// ---------- とくべつルールの一覧 ----------
function renderSpecials() {
  const sv = loadSave();
  const pair = colorPair();
  $('#sp-list').innerHTML = SPECIALS.map((sp) => {
    const rec = sv.modes[specialKey(sp.id as SpecialId)];
    const rank = rankOf(sp, rec?.best);
    const recText = rec && rec.plays ? `自己ベスト ${rec.best > 0 ? fmtValue(sp, rec.best) : 'なし'}　遊んだ回数 ${rec.plays}` : 'まだ遊んでいません';
    const icons = sp.id === 'color' ? `<span class="sp-icons">${pair.map((f) => `<img src="${legendIcon(f)}" alt="${FLAVORS[f].name}">`).join('')}<small>今日は${pair.map((f) => FLAVORS[f].name).join('と')}</small></span>` : '';
    return `<button class="sp-card" data-act="sp-play" data-sp="${sp.id}" style="--c:${sp.color}"><span class="sp-name">${sp.name}</span><span class="sp-stars">${'★'.repeat(rank)}<i>${'★'.repeat(3 - rank)}</i></span><span class="sp-catch">${sp.catch}</span><span class="sp-rec">${recText}</span>${icons}</button>`;
  }).join('');
}

// ---------- コレクション ----------
/** 選んでいる職人と背景を反映する */
function applyCosmetics(sv = loadSave()) {
  setDefaultLook(currentChara(sv).look);
  const bg = currentBg(sv);
  if (bg.id !== lastBgId) {
    lastBgId = bg.id;
    drawBg(bg.look);
  }
}

/** 条件で手に入ったのに、まだコレクション画面で見ていないものがあるか */
function hasUnseenUnlocks(sv: ReturnType<typeof loadSave>) {
  return [...CHARAS, ...BGS].some((it) => it.unlock && it.unlock.check(sv) && !sv.collection.seen.includes(`${it.kind}:${it.id}`));
}

let colTab: 'chara' | 'bg' | 'title' = 'chara';
let colConfirm: string | null = null;
let colMsg = '';

function renderCollection() {
  const sv = loadSave();
  // 画面を開いたら「新しく手に入った」印は消す
  if (takeNewUnlocks(sv).length) writeSave(sv);
  $('#col-dot').hidden = true;
  const cnt = collectionCount(sv);
  const titles = ACHIEVEMENTS.filter((a) => a.title);
  const tHave = titles.filter((a) => sv.achievements[a.id]).length;
  $('#col-head').textContent = `お米 ${sv.coins.toLocaleString()}　職人・背景 ${cnt.have}/${cnt.total}　称号 ${tHave}/${titles.length}`;
  for (const b of document.querySelectorAll<HTMLElement>('[data-coltab]')) b.classList.toggle('on', b.dataset.coltab === colTab);
  const list = $('#col-list');
  if (colTab === 'title') {
    list.className = 'col-list titles';
    list.innerHTML = titles
      .map((a) => {
        const got = !!sv.achievements[a.id];
        const on = sv.title === a.id;
        const btn = !got ? '' : on ? '<span class="col-state on">使用中</span>' : `<button class="col-btn" data-ctitle="${a.id}">つける</button>`;
        return `<div class="col-item ${got ? '' : 'locked'}"><b>${got ? a.title : '？？？'}</b><small>${got ? `実績「${a.name}」` : `${a.desc}で手に入る`}</small>${btn}</div>`;
      })
      .join('');
  } else {
    list.className = 'col-list';
    const items: CollectionItem[] = colTab === 'chara' ? CHARAS : BGS;
    const using = colTab === 'chara' ? currentChara(sv).id : currentBg(sv).id;
    list.innerHTML = items
      .map((it) => {
        const owned = isOwned(sv, it);
        const key = `${it.kind}:${it.id}`;
        let action: string;
        if (owned) action = it.id === using ? '<span class="col-state on">使用中</span>' : `<button class="col-btn" data-equip="${key}">使う</button>`;
        else if (it.price && !it.unlock) {
          const short = sv.coins < it.price;
          action =
            colConfirm === key
              ? `<span class="col-confirm"><button class="col-btn buy" data-buy="${key}">交換する</button><button class="col-btn sub" data-buy-cancel="1">やめる</button></span>`
              : `<button class="col-btn price" data-ask-buy="${key}" ${short ? 'disabled' : ''}>${it.price} お米${short ? `（あと${it.price - sv.coins}）` : 'で交換'}</button>`;
        } else action = `<span class="col-state">${howToGet(it)}</span>`;
        return `<div class="col-item ${owned ? '' : 'locked'}"><canvas class="col-prev" data-prev="${key}"></canvas><b>${it.name}</b><small>${it.desc}</small>${action}</div>`;
      })
      .join('');
    drawCollectionPreviews();
  }
  const msg = $('#col-list').insertAdjacentElement('afterbegin', document.createElement('p')) as HTMLElement;
  msg.className = 'col-msg';
  msg.textContent = colMsg;
  msg.hidden = !colMsg;
}

function drawCollectionPreviews() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  for (const cv of document.querySelectorAll<HTMLCanvasElement>('canvas[data-prev]')) {
    const [kind, id] = cv.dataset.prev!.split(':');
    const W = 132;
    const H = 96;
    cv.width = W * dpr;
    cv.height = H * dpr;
    const ctx = cv.getContext('2d')!;
    ctx.scale(dpr, dpr);
    if (kind === 'bg') {
      const it = BGS.find((x) => x.id === id)!;
      paintBg(ctx, W, H, it.look, dpr, 30);
    } else {
      const it = CHARAS.find((x) => x.id === id)!;
      ctx.fillStyle = '#fff6ee';
      ctx.fillRect(0, 0, W, H);
      const rc = new Raccoon();
      rc.look = it.look;
      rc.draw(ctx, W / 2, H - 6, 68);
    }
  }
}

document.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest('[data-coltab],[data-equip],[data-ask-buy],[data-buy],[data-buy-cancel],[data-ctitle]') as HTMLElement | null;
  if (!t) return;
  sound.unlock();
  const sv = loadSave();
  const find = (key: string) => {
    const [kind, id] = key.split(':');
    return (kind === 'chara' ? CHARAS : BGS).find((x) => x.id === id) as CollectionItem | undefined;
  };
  colMsg = '';
  if (t.dataset.coltab) {
    sound.se('move');
    colTab = t.dataset.coltab as typeof colTab;
    colConfirm = null;
  } else if (t.dataset.equip) {
    const it = find(t.dataset.equip);
    if (it && equip(sv, it)) {
      writeSave(sv);
      applyCosmetics(sv);
      sound.se('select');
    }
  } else if (t.dataset.askBuy) {
    sound.se('move');
    colConfirm = t.dataset.askBuy;
  } else if (t.dataset.buy) {
    const it = find(t.dataset.buy);
    colConfirm = null;
    if (it) {
      const r = buyItem(sv, it);
      if (r === 'ok') {
        equip(sv, it);
        writeSave(sv);
        applyCosmetics(sv);
        refreshBest();
        sound.se('order');
        colMsg = `「${it.name}」と交換しました！`;
      } else if (r === 'short') colMsg = 'お米が足りません';
    }
  } else if (t.dataset.buyCancel) {
    colConfirm = null;
  } else if (t.dataset.ctitle) {
    sv.title = t.dataset.ctitle;
    writeSave(sv);
    refreshBest();
    sound.se('select');
  }
  renderCollection();
});

// ---------- 実績・称号の画面 ----------
function renderRecords() {
  const sv = loadSave();
  const n = Object.keys(sv.achievements).length;
  const wins = Object.values(sv.totals.wins).reduce((a, b) => a + b, 0);
  const losses = Object.values(sv.totals.losses).reduce((a, b) => a + b, 0);
  const mins = Math.floor(sv.totals.playTime / 60);
  $('#records-head').innerHTML = `解除 ${n} / ${ACHIEVEMENTS.length}　お米 ${sv.coins.toLocaleString()}<br>遊んだ回数 ${sv.totals.plays}　プレイ時間 ${mins}分　CPU戦 ${wins}勝${losses}敗`;
  const titles = unlockedTitles(sv);
  $('#title-picker').innerHTML = titles.length
    ? titles.map((a) => `<button data-title="${a.id}" class="${sv.title === a.id ? 'on' : ''}">${a.title}</button>`).join('')
    : '<span class="records-head">実績を解除すると称号が付けられます</span>';
  $('#ach-list').innerHTML = ACHIEVEMENTS.map((a) => {
    const got = !!sv.achievements[a.id];
    const p = a.progress(sv);
    const bar = got ? '' : `<span class="bar"><i style="width:${Math.round((p.value / p.target) * 100)}%"></i></span>`;
    return `<li class="${got ? '' : 'locked'}"><span class="medal">${got ? '★' : '？'}</span><b>${a.name}</b><span class="rw">${got ? '解除' : `${p.value.toLocaleString()}/${p.target.toLocaleString()}`}</span><small>${a.desc}${a.title ? `（称号「${a.title}」）` : ''}</small>${bar}</li>`;
  }).join('');
}

// ---------- データの引き継ぎ ----------
let pendingImport: ReturnType<typeof parseExport> = null;
function dataMsg(text: string, ok = true) {
  const el = $('#data-msg');
  el.textContent = text;
  el.className = ok ? 'data-msg ok' : 'data-msg ng';
}
$('#data-export').addEventListener('click', () => {
  const ta = $<HTMLTextAreaElement>('#data-code');
  ta.value = exportSave();
  ta.hidden = false;
  $('#data-copy').hidden = false;
  $('#data-import-do').hidden = true;
  $('#data-confirm').hidden = true;
  ta.select();
  dataMsg('このコードを、引き継ぎたい端末の「コードを入れる」に貼り付けてください。');
});
$('#data-copy').addEventListener('click', async () => {
  const ta = $<HTMLTextAreaElement>('#data-code');
  try {
    await navigator.clipboard.writeText(ta.value);
    dataMsg('コピーしました。');
  } catch {
    ta.select();
    dataMsg('自動でコピーできませんでした。選択されている文字をコピーしてください。', false);
  }
});
$('#data-import').addEventListener('click', () => {
  const ta = $<HTMLTextAreaElement>('#data-code');
  ta.value = '';
  ta.hidden = false;
  ta.placeholder = 'ここに引き継ぎコードを貼り付け';
  $('#data-copy').hidden = true;
  $('#data-import-do').hidden = false;
  $('#data-confirm').hidden = true;
  ta.focus();
  dataMsg('');
});
$('#data-import-do').addEventListener('click', () => {
  pendingImport = parseExport($<HTMLTextAreaElement>('#data-code').value);
  if (!pendingImport) {
    dataMsg('コードが正しくありません。最初から最後まで貼り付けたか確認してください。', false);
    return;
  }
  const p = pendingImport;
  dataMsg(`読み込むデータ：お米 ${p.coins.toLocaleString()}・実績 ${Object.keys(p.achievements).length}個・遊んだ回数 ${p.totals.plays}回。今のデータは置きかわります。`);
  $('#data-confirm').hidden = false;
});
$('#data-yes').addEventListener('click', () => {
  if (!pendingImport) return;
  writeSave(pendingImport, true);
  pendingImport = null;
  sound.seOn = loadSave().settings.se;
  sound.bgmOn = loadSave().settings.bgm;
  refreshToggles();
  renderRecords();
  refreshBest();
  $('#data-confirm').hidden = true;
  $<HTMLTextAreaElement>('#data-code').hidden = true;
  $('#data-import-do').hidden = true;
  dataMsg('引き継ぎました。');
});
$('#data-no').addEventListener('click', () => {
  pendingImport = null;
  $('#data-confirm').hidden = true;
  dataMsg('やめました。データは変わっていません。');
});

document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('[data-title]') as HTMLElement | null;
  if (!b) return;
  const sv = loadSave();
  sv.title = b.dataset.title ?? null;
  writeSave(sv);
  sound.se('select');
  renderRecords();
  refreshBest();
});

/** リザルトのアライグマ（喜ぶ・疲れる） */
function startResultArt(mood: 'cheer' | 'tired') {
  cancelAnimationFrame(resultRaf);
  const cv = $<HTMLCanvasElement>('#result-art');
  const dpr = Math.min(3, devicePixelRatio || 1);
  cv.width = 150 * dpr;
  cv.height = 100 * dpr;
  const ctx = cv.getContext('2d')!;
  const rc = new Raccoon();
  rc.hold(mood);
  let last = performance.now();
  const loop = (now: number) => {
    if (!$('#result').classList.contains('active')) return;
    rc.update(Math.min(0.05, (now - last) / 1000));
    last = now;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, 150, 100);
    rc.draw(ctx, 62, 96, 84);
    resultRaf = requestAnimationFrame(loop);
  };
  resultRaf = requestAnimationFrame(loop);
}

function confetti() {
  const host = $('#confetti');
  host.innerHTML = '';
  const colors = ['#ef3b55', '#ff8a1f', '#ffd21a', '#3cc35a', '#3b7be8', '#ff3fa4'];
  for (let i = 0; i < 40; i++) {
    const el = document.createElement('i');
    el.style.left = `${Math.random() * 100}%`;
    el.style.background = colors[i % colors.length];
    el.style.animationDelay = `${Math.random() * 0.5}s`;
    el.style.animationDuration = `${1.3 + Math.random() * 0.9}s`;
    host.appendChild(el);
  }
  setTimeout(() => (host.innerHTML = ''), 3000);
}

function pause(p: boolean) {
  if (!game) return;
  if ($('#mission').classList.contains('active')) return;
  if (p) renderMissions($('#pause-missions'), game.missions);
  game.setPaused(p);
  overlay('pause', p);
}

// ボタン類
document.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest('[data-act],[data-diff]') as HTMLElement | null;
  if (!t) return;
  sound.unlock();
  const act = t.dataset.act;
  const diff = t.dataset.diff as Difficulty | undefined;
  if (diff) {
    sound.se('select');
    startGame('cpu', diff);
    return;
  }
  switch (act) {
    case 'cpu':
      sound.se('select');
      show('diff');
      break;
    case 'solo':
      sound.se('select');
      startGame('solo');
      break;
    case 'records':
      sound.se('select');
      renderRecords();
      show('records');
      break;
    case 'howto':
      sound.se('select');
      howtoPage = 0;
      show('howto');
      renderHowto();
      break;
    case 'back':
      sound.se('move');
      show('title');
      break;
    case 'resume':
      pause(false);
      break;
    case 'begin':
      beginGame();
      break;
    case 'retry': {
      // リザルトで見せた「次のミッション」をそのまま使う
      const preset = $('#result').classList.contains('active') ? nextMissions ?? undefined : undefined;
      nextMissions = null;
      startPlay(lastCfg, preset);
      break;
    }
    case 'collection':
      sound.se('select');
      colTab = 'chara';
      colConfirm = null;
      colMsg = '';
      renderCollection();
      show('collection');
      break;
    case 'specials':
      sound.se('select');
      renderSpecials();
      show('specials');
      break;
    case 'sp-play': {
      const sp = specialById(t.dataset.sp ?? '');
      if (sp) {
        sound.se('select');
        startPlay(specialConfig(sp.id));
      }
      break;
    }
    case 'adventure':
      sound.se('select');
      renderStageSelect();
      show('stages');
      break;
    case 'peek-next': {
      if (t.dataset.act2 === 'next-stage') {
        const st = nextStageId ? stageById(nextStageId) : undefined;
        if (st) startPlay(stageConfig(st));
        else {
          game?.destroy();
          game = null;
          overlay('result', false);
          renderStageSelect();
          show('stages');
        }
        break;
      }
      const box = $('#result-next');
      if (nextMissions) renderMissions($('#next-missions'), nextMissions);
      box.hidden = !box.hidden;
      t.textContent = box.hidden ? '次のミッション' : 'とじる';
      if (!box.hidden) box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      break;
    }
    case 'other-mode':
      game?.destroy();
      game = null;
      overlay('result', false);
      refreshBest();
      if (t.dataset.act2 === 'stage-select') {
        renderStageSelect();
        show('stages');
      } else if (t.dataset.act2 === 'special-select') {
        renderSpecials();
        show('specials');
      } else show('title');
      break;
    case 'quit':
      game?.destroy();
      game = null;
      overlay('pause', false);
      overlay('result', false);
      overlay('mission', false);
      refreshBest();
      if (lastCfg.kind === 'stage') {
        renderStageSelect();
        show('stages');
      } else if (lastCfg.kind === 'special') {
        renderSpecials();
        show('specials');
      } else show('title');
      break;
  }
});
$('#pause-btn').addEventListener('click', () => pause(!game?.isPaused));

// ---------- タッチ操作 ----------
{
  const canvas = $<HTMLCanvasElement>('#game-canvas');
  let id: number | null = null;
  let sx = 0;
  let sy = 0;
  let st = 0;
  let anchorX = 0;
  let anchorCol = 0;
  let lastActive: unknown = null;
  let moved = false;
  let soft = false;
  const hist: { y: number; t: number }[] = [];

  canvas.addEventListener('pointerdown', (e) => {
    if (!game || game.isPaused) return;
    sound.unlock();
    if (game.hitSpecial(e.clientX, e.clientY)) return;
    id = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    sx = anchorX = e.clientX;
    sy = e.clientY;
    st = performance.now();
    moved = false;
    soft = false;
    hist.length = 0;
    lastActive = game.player.active;
    anchorCol = game.player.active?.c ?? 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!game || e.pointerId !== id) return;
    const w = game.cellW;
    const p = game.player;
    if (p.active !== lastActive && p.active && (!lastActive || (lastActive as { r: number }).r > p.active.r)) {
      // 新しいピースが出たら基準を取り直す
      anchorX = e.clientX;
      anchorCol = p.active.c;
    }
    lastActive = p.active;
    const dx = e.clientX - anchorX;
    const dy = e.clientY - sy;
    hist.push({ y: e.clientY, t: performance.now() });
    while (hist.length > 6) hist.shift();
    if (Math.abs(e.clientX - sx) > w * 0.3 || Math.abs(dy) > w * 0.3) moved = true;
    if (p.active) {
      const target = anchorCol + Math.round(dx / (w * 0.5));
      if (target !== p.active.c) game.moveTo(target);
    }
    const wantSoft = dy > w * 0.9 && Math.abs(dy) > Math.abs(e.clientX - sx) * 1.2;
    if (wantSoft !== soft) {
      soft = wantSoft;
      game.input(soft ? 'softOn' : 'softOff');
    }
  });
  const end = (e: PointerEvent) => {
    if (!game || e.pointerId !== id) return;
    id = null;
    const w = game.cellW;
    const dt = performance.now() - st;
    const dy = e.clientY - sy;
    const dx = e.clientX - sx;
    let vy = 0;
    if (hist.length >= 2) {
      const a = hist[0];
      const b = hist[hist.length - 1];
      vy = (b.y - a.y) / Math.max(1, b.t - a.t);
    }
    if (soft) game.input('softOff');
    if (!moved && dt < 300) game.input('rotR');
    else if (dy > w * 1.1 && vy > 0.9 && Math.abs(dy) > Math.abs(dx)) game.input('hard');
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
}

// ---------- キーボード ----------
{
  const held = new Map<string, number>();
  let rep: number | null = null;
  const dirKey = (k: string) => (k === 'ArrowLeft' || k === 'a' ? 'left' : k === 'ArrowRight' || k === 'd' ? 'right' : null);
  addEventListener('keydown', (e) => {
    if (!game || !$('#game').classList.contains('active')) return;
    if ($('#mission').classList.contains('active')) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        beginGame();
      }
      return;
    }
    if (e.key === 'Escape' || e.key === 'p') {
      pause(!game.isPaused);
      return;
    }
    if (e.repeat) {
      e.preventDefault();
      return;
    }
    const d = dirKey(e.key);
    if (d) {
      game.input(d);
      held.set(d, performance.now());
      if (rep) clearInterval(rep);
      const start = performance.now();
      rep = window.setInterval(() => {
        if (!held.has(d)) return;
        if (performance.now() - start > 150) game?.input(d);
      }, 40);
      e.preventDefault();
      return;
    }
    switch (e.key) {
      case 'ArrowUp':
      case 'x':
      case 'w':
        game.input('rotR');
        break;
      case 'z':
        game.input('rotL');
        break;
      case 'c':
      case 'Shift':
      case 'Enter':
        game.input('special');
        break;
      case 'ArrowDown':
      case 's':
        game.input('softOn');
        break;
      case ' ':
        game.input('hard');
        break;
      default:
        return;
    }
    e.preventDefault();
  });
  addEventListener('keyup', (e) => {
    const d = dirKey(e.key);
    if (d) {
      held.delete(d);
      if (!held.size && rep) {
        clearInterval(rep);
        rep = null;
      }
    }
    if (e.key === 'ArrowDown' || e.key === 's') game?.input('softOff');
  });
}

// ---------- 画面サイズ・バックグラウンド ----------
addEventListener('resize', () => {
  drawBg();
  game?.resize();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game && !game.isPaused && $('#game').classList.contains('active')) pause(true);
});

// Android の戻るボタン（Capacitor 実行時のみ）
void (async () => {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return;
    const { App } = await import('@capacitor/app');
    App.addListener('backButton', () => {
      if ($('#game').classList.contains('active')) {
        if ($('#result').classList.contains('active')) $<HTMLButtonElement>('#result [data-act="quit"]').click();
        else pause(!game?.isPaused);
      } else if (!$('#title').classList.contains('active')) show('title');
      else void App.exitApp();
    });
  } catch {
    /* Web では何もしない */
  }
})();

drawBg();
drawLogoArt();
void requestPersistence();
if (lastLoadInfo.from === 'backup' || lastLoadInfo.recoveredBroken) {
  $('#best').textContent = lastLoadInfo.from === 'backup' ? '保存データを予備から復元しました' : '保存データが読めなかったため、新しく始めます';
}
document.fonts?.ready.then(() => {
  drawBg();
});

