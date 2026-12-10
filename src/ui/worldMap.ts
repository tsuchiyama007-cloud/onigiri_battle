// 冒険モードの地図（オリジナルのイラストを SVG で描く）
//
// 下から上へ進む1本道。エリアごとに景色が変わり、いちばん上におにぎり城。
// ステージのボタンは HTML（押しやすさ・読み上げのため）、景色は SVG。

import { AREAS, STAGES, isUnlocked, StageDef } from '../meta/stages';
import type { SaveData } from '../meta/save';
import { getSprite } from '../render/sprites';
import { Raccoon } from '../render/raccoon';

const W = 400; // 地図の横幅（座標の単位）
const SEG = 600; // 1エリアの高さ
const TOP = 260; // 城のぶん
const BOTTOM = 70; // スタート地点のぶん
const H = TOP + SEG * AREAS.length + BOTTOM;

/** エリア内のステージの位置（x, エリアの下からの y） */
const LOCAL: [number, number][] = [
  [130, 100],
  [278, 190],
  [300, 300],
  [150, 385],
  [210, 485],
];

export function stagePos(st: StageDef): { x: number; y: number } {
  const [lx, ly] = LOCAL[st.no - 1];
  const areaBottom = H - BOTTOM - (st.area - 1) * SEG;
  return { x: lx, y: areaBottom - ly };
}

// ---------- 小さな道具 ----------
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
const f = (n: number) => n.toFixed(1);

/** 点の列をなめらかな曲線（Catmull-Rom）にする */
function smoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length < 2) return '';
  let d = `M${f(pts[0].x)},${f(pts[0].y)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(p2.x)},${f(p2.y)}`;
  }
  return d;
}

// ---------- 景色の部品 ----------
function tree(x: number, y: number, s = 1, c = '#3da35a', c2 = '#2b7d43') {
  return `<g transform="translate(${f(x)},${f(y)}) scale(${s})">
    <ellipse cx="0" cy="4" rx="16" ry="5" fill="rgba(0,0,0,.12)"/>
    <rect x="-3" y="-10" width="6" height="14" rx="2" fill="#8a5a3a"/>
    <circle cx="0" cy="-22" r="16" fill="${c2}"/><circle cx="-8" cy="-26" r="11" fill="${c}"/><circle cx="7" cy="-30" r="10" fill="${c}"/>
    <circle cx="-4" cy="-32" r="4" fill="rgba(255,255,255,.35)"/></g>`;
}

function sakura(x: number, y: number, s = 1) {
  return `<g transform="translate(${f(x)},${f(y)}) scale(${s})">
    <ellipse cx="0" cy="4" rx="18" ry="5" fill="rgba(0,0,0,.12)"/>
    <path d="M-2,4 L-3,-14 L3,-14 L2,4Z" fill="#8a5a3a"/>
    <circle cx="0" cy="-26" r="17" fill="#f7a8c4"/><circle cx="-11" cy="-20" r="10" fill="#fbc2d6"/><circle cx="11" cy="-22" r="11" fill="#f59bbb"/><circle cx="2" cy="-36" r="9" fill="#fcd3e2"/>
    <circle cx="-6" cy="-30" r="2" fill="#fff"/><circle cx="8" cy="-26" r="2" fill="#fff"/></g>`;
}

function pine(x: number, y: number, s = 1, c = '#2f7d4a') {
  return `<g transform="translate(${f(x)},${f(y)}) scale(${s})">
    <ellipse cx="0" cy="3" rx="14" ry="4" fill="rgba(0,0,0,.15)"/>
    <rect x="-3" y="-6" width="6" height="9" fill="#6b4a2f"/>
    <path d="M0,-50 L16,-22 L8,-22 L20,-4 L-20,-4 L-8,-22 L-16,-22Z" fill="${c}"/>
    <path d="M0,-50 L-16,-22 L-8,-22 L-20,-4 L-6,-4Z" fill="rgba(255,255,255,.12)"/></g>`;
}

function house(x: number, y: number, s = 1, roof = '#c98a3d') {
  return `<g transform="translate(${f(x)},${f(y)}) scale(${s})">
    <ellipse cx="0" cy="3" rx="30" ry="6" fill="rgba(0,0,0,.12)"/>
    <rect x="-22" y="-22" width="44" height="25" rx="3" fill="#fff4e0" stroke="#a9825c" stroke-width="2"/>
    <rect x="-6" y="-14" width="12" height="17" rx="2" fill="#8a5a3a"/>
    <rect x="-17" y="-16" width="8" height="7" fill="#9fd3ff" stroke="#a9825c"/><rect x="9" y="-16" width="8" height="7" fill="#9fd3ff" stroke="#a9825c"/>
    <path d="M-30,-20 L0,-44 L30,-20 Z" fill="${roof}" stroke="#7a5326" stroke-width="2" stroke-linejoin="round"/>
    <path d="M-12,-34 L0,-44 L12,-34" fill="none" stroke="rgba(255,255,255,.4)" stroke-width="3"/></g>`;
}

function paddy(x: number, y: number, w = 90, h = 50) {
  let rows = '';
  for (let i = 1; i < 5; i++) rows += `<line x1="${f(x + 6)}" y1="${f(y + (h * i) / 5)}" x2="${f(x + w - 6)}" y2="${f(y + (h * i) / 5)}" stroke="#7cc26a" stroke-width="3" stroke-dasharray="4 5" stroke-linecap="round"/>`;
  return `<rect x="${f(x)}" y="${f(y)}" width="${w}" height="${h}" rx="6" fill="#a9dcf0" stroke="#8fb86a" stroke-width="4"/>${rows}`;
}

function pond(x: number, y: number, rx = 42, ry = 22) {
  return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${rx}" ry="${ry}" fill="#7fcdf0" stroke="#5fb0d6" stroke-width="3"/>
    <ellipse cx="${f(x - rx * 0.3)}" cy="${f(y - ry * 0.3)}" rx="${rx * 0.35}" ry="${ry * 0.2}" fill="rgba(255,255,255,.5)"/>`;
}

function mushroom(x: number, y: number, s = 1, c = '#ef3b55') {
  return `<g transform="translate(${f(x)},${f(y)}) scale(${s})">
    <rect x="-4" y="-10" width="8" height="12" rx="3" fill="#fff4e0"/>
    <path d="M-13,-9 Q0,-30 13,-9 Z" fill="${c}"/><circle cx="-5" cy="-16" r="2.5" fill="#fff"/><circle cx="4" cy="-19" r="2" fill="#fff"/></g>`;
}

function rock(x: number, y: number, s = 1, c = '#8e8478') {
  return `<g transform="translate(${f(x)},${f(y)}) scale(${s})">
    <ellipse cx="0" cy="2" rx="22" ry="5" fill="rgba(0,0,0,.18)"/>
    <path d="M-20,2 L-14,-16 L-2,-24 L12,-18 L20,2 Z" fill="${c}" stroke="#5e554c" stroke-width="2" stroke-linejoin="round"/>
    <path d="M-14,-16 L-2,-24 L2,-10 Z" fill="rgba(255,255,255,.2)"/></g>`;
}

function cave(x: number, y: number) {
  return `<g transform="translate(${f(x)},${f(y)})">
    <path d="M-60,10 Q-55,-60 0,-66 Q55,-60 60,10 Z" fill="#7a6b5e" stroke="#4e443b" stroke-width="3"/>
    <path d="M-30,10 Q-28,-34 0,-38 Q28,-34 30,10 Z" fill="#2b2420"/>
    <circle cx="-10" cy="-14" r="3" fill="#ffd21a"/><circle cx="8" cy="-14" r="3" fill="#ffd21a"/></g>`;
}

function crystal(x: number, y: number, s = 1, c = '#9cc2ff') {
  return `<g transform="translate(${f(x)},${f(y)}) scale(${s})">
    <path d="M0,-30 L8,-8 L0,2 L-8,-8Z" fill="${c}" stroke="#5a7fc0" stroke-width="1.5"/>
    <path d="M12,-16 L17,-4 L12,2 L7,-4Z" fill="${c}" stroke="#5a7fc0" stroke-width="1.5"/>
    <path d="M0,-30 L-3,-8 L0,2Z" fill="rgba(255,255,255,.5)"/></g>`;
}

function tent(x: number, y: number, c = '#ef3b55') {
  return `<g transform="translate(${f(x)},${f(y)})">
    <ellipse cx="0" cy="3" rx="30" ry="6" fill="rgba(0,0,0,.12)"/>
    <rect x="-24" y="-18" width="48" height="21" fill="#fff4e0" stroke="#a9825c" stroke-width="2"/>
    <path d="M-30,-16 L-24,-34 L24,-34 L30,-16 Z" fill="${c}"/>
    <path d="M-18,-34 L-14,-16 M-6,-34 L-4,-16 M6,-34 L4,-16 M18,-34 L14,-16" stroke="#fff" stroke-width="5"/>
    <circle cx="-10" cy="-6" r="5" fill="#ef3b55"/><circle cx="2" cy="-6" r="5" fill="#ff8a1f"/><circle cx="13" cy="-6" r="5" fill="#ffd21a"/></g>`;
}

function bigUme(x: number, y: number) {
  return `<g transform="translate(${f(x)},${f(y)})">
    <ellipse cx="0" cy="18" rx="30" ry="7" fill="rgba(0,0,0,.15)"/>
    <circle cx="0" cy="0" r="24" fill="#e8384f" stroke="#8f1428" stroke-width="3"/>
    <ellipse cx="-8" cy="-9" rx="7" ry="4" fill="rgba(255,255,255,.5)"/>
    <path d="M-6,-22 Q0,-34 10,-28" stroke="#3cc35a" stroke-width="5" fill="none" stroke-linecap="round"/></g>`;
}

function takuan(x: number, y: number) {
  return `<g transform="translate(${f(x)},${f(y)})">
    <ellipse cx="0" cy="10" rx="28" ry="6" fill="rgba(0,0,0,.12)"/>
    <ellipse cx="-10" cy="0" rx="16" ry="10" fill="#ffd21a" stroke="#946f00" stroke-width="2"/>
    <ellipse cx="10" cy="-4" rx="16" ry="10" fill="#ffe25a" stroke="#946f00" stroke-width="2"/>
    <ellipse cx="10" cy="-4" rx="8" ry="4" fill="none" stroke="#e6b800" stroke-width="2"/></g>`;
}

function flag(x: number, y: number, c = '#ff8a1f', label = '') {
  return `<g transform="translate(${f(x)},${f(y)})">
    <rect x="-1.5" y="-46" width="3" height="48" fill="#7a5326"/>
    <path d="M1,-46 L30,-40 L1,-30 Z" fill="${c}"/>${label ? `<text x="12" y="-36" font-size="8" font-weight="900" fill="#fff" text-anchor="middle">${label}</text>` : ''}</g>`;
}

function lantern(x: number, y: number) {
  return `<g transform="translate(${f(x)},${f(y)})">
    <rect x="-2" y="-8" width="4" height="10" fill="#6b6b6b"/>
    <rect x="-9" y="-28" width="18" height="20" rx="3" fill="#cfcfcf" stroke="#6b6b6b" stroke-width="2"/>
    <rect x="-5" y="-24" width="10" height="10" fill="#ffd96a"/>
    <path d="M-13,-28 L0,-38 L13,-28Z" fill="#8a8a8a"/></g>`;
}

function cloud(x: number, y: number, s = 1) {
  return `<g transform="translate(${f(x)},${f(y)}) scale(${s})" opacity=".95">
    <ellipse cx="0" cy="0" rx="34" ry="14" fill="#fff"/><circle cx="-14" cy="-8" r="14" fill="#fff"/><circle cx="10" cy="-12" r="17" fill="#fff"/></g>`;
}

function castle(x: number, y: number) {
  // 石垣の上に三層の天守、屋根のてっぺんにおにぎり
  const roof = (w: number, yy: number) =>
    `<path d="M${-w},${yy} Q${-w * 0.5},${yy - 6} ${-w * 0.62},${yy - 20} L${w * 0.62},${yy - 20} Q${w * 0.5},${yy - 6} ${w},${yy} Z" fill="#3b5ea8" stroke="#22386a" stroke-width="2.5" stroke-linejoin="round"/>`;
  const wall = (w: number, yy: number, h: number) =>
    `<rect x="${-w}" y="${yy}" width="${w * 2}" height="${h}" fill="#fffaf0" stroke="#b9a58a" stroke-width="2"/>` +
    [-0.5, 0, 0.5].map((k) => `<rect x="${w * k - 5}" y="${yy + 6}" width="10" height="${h - 12}" fill="#3a2c23"/>`).join('');
  return `<g transform="translate(${f(x)},${f(y)})">
    <ellipse cx="0" cy="6" rx="120" ry="16" fill="rgba(0,0,0,.12)"/>
    <path d="M-110,6 L-92,-50 L92,-50 L110,6 Z" fill="#9b9183" stroke="#5e554c" stroke-width="3"/>
    ${Array.from({ length: 6 }, (_, i) => `<line x1="${-104 + i * 2}" y1="${-6 - i * 8}" x2="${104 - i * 2}" y2="${-6 - i * 8}" stroke="#7c7366" stroke-width="2"/>`).join('')}
    ${wall(64, -86, 36)}${roof(80, -84)}
    ${wall(48, -126, 32)}${roof(62, -124)}
    ${wall(32, -160, 28)}${roof(46, -158)}
    <path d="M-12,-178 L0,-196 L12,-178 Q0,-172 -12,-178Z" fill="#fffcf7" stroke="#8a7a6a" stroke-width="2"/>
    <rect x="-5" y="-182" width="10" height="4" fill="#20382a"/>
    <path d="M-40,-178 Q-46,-196 -34,-200" stroke="#ffd21a" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M40,-178 Q46,-196 34,-200" stroke="#ffd21a" stroke-width="4" fill="none" stroke-linecap="round"/>
    <rect x="-14" y="-50" width="28" height="30" rx="14" fill="#3a2c23"/></g>`;
}

function onigiriImg(x: number, y: number, flavor: number, size = 34) {
  const sp = getSprite(flavor, true, size, 2);
  const url = sp.canvas.toDataURL();
  const w = sp.canvas.width / 2;
  const h = sp.canvas.height / 2;
  return `<image href="${url}" x="${f(x - w / 2)}" y="${f(y - h + sp.pad)}" width="${f(w)}" height="${f(h)}"/>`;
}

function grassTufts(seed: number, y0: number, y1: number, c: string, n = 26) {
  const r = rng(seed);
  let out = '';
  for (let i = 0; i < n; i++) {
    const x = r() * W;
    const y = y0 + r() * (y1 - y0);
    out += `<path d="M${f(x - 5)},${f(y)} q2,-8 4,0 q2,-10 4,0 q2,-7 4,0" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round"/>`;
  }
  return out;
}

// ---------- エリアごとの景色 ----------
const GROUND = ['#c8ec9e', '#8fd18a', '#f8df8e', '#c8b29a', '#dfe7f3'];
const TUFT = ['#8fcf6a', '#5aa85e', '#e0b84a', '#9c8571', '#b9c6da'];

function areaScenery(a: number, yb: number): string {
  // yb = エリアの下端。座標はエリアの下からの距離 ly → y = yb - ly
  const P = (lx: number, ly: number) => [lx, yb - ly] as const;
  const o: string[] = [];
  const r = rng(a * 977 + 13);
  switch (a) {
    case 1: {
      // おにぎり村：田んぼ、家、桜、池
      o.push(paddy(...P(300, 110), 80, 46), paddy(...P(18, 360), 70, 44));
      o.push(pond(...P(205, 255), 40, 20));
      o.push(house(...P(345, 350), 0.95, '#d9883a'), house(...P(55, 470), 0.9, '#c46a3a'), house(...P(330, 480), 0.8, '#b8773a'));
      o.push(sakura(...P(40, 250), 1), sakura(...P(370, 250), 0.9), sakura(...P(260, 560), 0.85));
      o.push(onigiriImg(...P(230, 60), 1, 28), onigiriImg(...P(355, 40), 2, 24));
      break;
    }
    case 2: {
      // のりの森：川、針葉樹、きのこ
      for (let i = 0; i < 9; i++) {
        const spots = [
          [40, 90],
          [345, 80],
          [380, 160],
          [30, 330],
          [70, 400],
          [350, 390],
          [375, 470],
          [40, 520],
          [330, 560],
        ][i];
        o.push(pine(...P(spots[0], spots[1]), 0.9 + r() * 0.4, i % 2 ? '#2f7d4a' : '#246b3d'));
      }
      o.push(mushroom(...P(215, 70), 1), mushroom(...P(235, 60), 0.7, '#ff8a1f'), mushroom(...P(90, 300), 0.9));
      o.push(onigiriImg(...P(330, 280), 3, 26));
      break;
    }
    case 3: {
      // 具材の王国：屋台、大きな梅、たくあん、旗
      o.push(tent(...P(345, 120), '#ef3b55'), tent(...P(55, 330), '#3cc35a'), tent(...P(350, 420), '#ff8a1f'));
      o.push(bigUme(...P(215, 250)), takuan(...P(50, 470)), takuan(...P(330, 560)));
      o.push(flag(...P(30, 120), '#ff8a1f', '鮭'), flag(...P(370, 260), '#ef3b55', '梅'), flag(...P(80, 560), '#3cc35a', '菜'));
      o.push(onigiriImg(...P(240, 60), 0, 28), onigiriImg(...P(270, 52), 1, 22));
      break;
    }
    case 4: {
      // おじゃま洞窟：岩、ほら穴、結晶、こげ
      o.push(cave(...P(330, 250)));
      o.push(rock(...P(40, 100), 1.2), rock(...P(350, 90), 1), rock(...P(60, 330), 1.1), rock(...P(350, 420), 1.3), rock(...P(40, 520), 1));
      o.push(crystal(...P(225, 230), 1.1), crystal(...P(330, 560), 0.9, '#d3b3ff'), crystal(...P(80, 420), 0.8));
      o.push(onigiriImg(...P(230, 70), 8, 28), onigiriImg(...P(258, 58), 8, 22), onigiriImg(...P(380, 330), 8, 24));
      break;
    }
    case 5: {
      // おにぎり城の城下：石畳、灯ろう、松、雲
      o.push(`<path d="M0,${yb - 40} Q200,${yb - 80} 400,${yb - 40}" stroke="#c8d2e2" stroke-width="10" fill="none"/>`);
      o.push(lantern(...P(60, 120)), lantern(...P(340, 110)), lantern(...P(360, 420)), lantern(...P(50, 420)));
      o.push(pine(...P(30, 260), 1.1, '#2d6b52'), pine(...P(370, 250), 1.2, '#2d6b52'), pine(...P(80, 520), 1, '#2d6b52'), pine(...P(330, 540), 1, '#2d6b52'));
      o.push(pond(...P(215, 250), 34, 16));
      o.push(cloud(...P(330, 330), 0.8), cloud(...P(60, 200), 0.7));
      o.push(onigiriImg(...P(240, 60), 4, 26));
      break;
    }
  }
  return o.join('');
}

/** 道より下に敷くもの（川など） */
function areaUnder(a: number, yb: number): string {
  if (a !== 2) return '';
  const ry = yb - 245;
  return `<path d="M-10,${ry + 20} C80,${ry - 20} 140,${ry + 40} 220,${ry} S350,${ry - 30} 420,${ry + 10} L420,${ry + 40} C350,${ry} 300,${ry + 50} 220,${ry + 30} S80,${ry + 10} -10,${ry + 50}Z" fill="#7fcdf0" stroke="#5fb0d6" stroke-width="3"/>
    <path d="M10,${ry + 26} C90,${ry - 4} 150,${ry + 40} 220,${ry + 12}" stroke="rgba(255,255,255,.55)" stroke-width="3" fill="none" stroke-dasharray="10 14"/>`;
}

function areaSign(a: number, yb: number, stars: number, max: number, open: boolean) {
  const area = AREAS[a - 1];
  const x = 70;
  const y = yb - 175;
  return `<g transform="translate(${x},${y})" ${open ? '' : 'opacity=".75"'}>
    <rect x="-3" y="-4" width="6" height="34" fill="#7a5326"/>
    <rect x="-58" y="-40" width="116" height="40" rx="8" fill="#fff8ea" stroke="${area.color}" stroke-width="4"/>
    <text x="0" y="-24" font-size="10" font-weight="900" fill="${area.color}" text-anchor="middle">エリア${a}</text>
    <text x="0" y="-9" font-size="13" font-weight="900" fill="#5a3a2a" text-anchor="middle">${area.name}</text>
    <text x="0" y="16" font-size="10" font-weight="900" fill="#e0a000" text-anchor="middle" stroke="#fff" stroke-width="3" paint-order="stroke">★${stars}/${max}</text></g>`;
}

// ---------- 地図を組み立てる ----------
export interface MapHandle {
  destroy(): void;
}

export function renderWorldMap(host: HTMLElement, save: SaveData): MapHandle {
  const pts = STAGES.map(stagePos);
  const start = { x: 110, y: H - 20 };
  const all = [start, ...pts];
  // どこまで進んだか（クリア済みの最後）
  let lastCleared = -1;
  STAGES.forEach((s, i) => {
    if (save.stages[s.id]) lastCleared = i;
  });
  const current = STAGES.findIndex((s) => isUnlocked(save, s.id) && !save.stages[s.id]);

  // 背景：エリアの地面を下から塗り、境目はぼかす
  let bg = '';
  let defs = '';
  for (let a = 1; a <= AREAS.length; a++) {
    const yb = H - BOTTOM - (a - 1) * SEG + (a === 1 ? BOTTOM : 0);
    const yt = H - BOTTOM - a * SEG;
    bg += `<rect x="0" y="${yt}" width="${W}" height="${yb - yt}" fill="${GROUND[a - 1]}"/>`;
    if (a < AREAS.length) {
      defs += `<linearGradient id="blend${a}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${GROUND[a - 1]}"/><stop offset="1" stop-color="${GROUND[a]}"/></linearGradient>`;
      bg += `<rect x="0" y="${yt - 50}" width="${W}" height="100" fill="url(#blend${a})"/>`;
    }
    bg += grassTufts(a * 31, yt + 20, yb - 10, TUFT[a - 1]);
  }
  // 城の空
  defs += `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd7ff"/><stop offset="1" stop-color="${GROUND[4]}"/></linearGradient>`;
  bg += `<rect x="0" y="0" width="${W}" height="${TOP + 30}" fill="url(#sky)"/>`;
  bg += cloud(70, 60, 1.1) + cloud(330, 40, 0.9) + cloud(250, 120, 0.6);

  // 川など（道の下）
  for (let a = 1; a <= AREAS.length; a++) bg += areaUnder(a, H - BOTTOM - (a - 1) * SEG);
  // 景色
  let scenery = '';
  for (let a = 1; a <= AREAS.length; a++) {
    const yb = H - BOTTOM - (a - 1) * SEG;
    scenery += areaScenery(a, yb);
  }
  scenery += castle(W / 2, TOP - 10);
  // スタート地点
  scenery += `<g transform="translate(${start.x},${start.y})"><rect x="-26" y="-14" width="52" height="20" rx="6" fill="#fff8ea" stroke="#3cc35a" stroke-width="3"/><text x="0" y="1" font-size="11" font-weight="900" fill="#3a8a4a" text-anchor="middle">スタート</text></g>`;

  // 道：全体（土色）→ 進んだところ（金色）
  const fullD = smoothPath(all);
  const doneD = lastCleared >= 0 ? smoothPath(all.slice(0, lastCleared + 2)) : '';
  // 城までの最後の道
  const castleD = smoothPath([pts[pts.length - 1], { x: W / 2, y: TOP - 40 }]);
  let road = `
    <path d="${fullD}" fill="none" stroke="rgba(90,60,30,.18)" stroke-width="30" stroke-linecap="round" transform="translate(0,4)"/>
    <path d="${fullD}" fill="none" stroke="#f2dfb8" stroke-width="26" stroke-linecap="round"/>
    <path d="${castleD}" fill="none" stroke="#f2dfb8" stroke-width="26" stroke-linecap="round"/>
    <path d="${fullD}" fill="none" stroke="#e4c891" stroke-width="3" stroke-dasharray="2 12" stroke-linecap="round"/>
    ${doneD ? `<path d="${doneD}" fill="none" stroke="#ffd36b" stroke-width="10" stroke-linecap="round" opacity=".9"/><path d="${doneD}" fill="none" stroke="#fff6c8" stroke-width="3" stroke-dasharray="1 10" stroke-linecap="round"/>` : ''}`;

  // 川をまたぐところに橋の欄干
  {
    const yb2 = H - BOTTOM - SEG;
    const ry = yb2 - 230;
    // 2-3 と 2-2 のあいだ（x ≈ 290 付近）を道が通る
    // 道の両側に、縦向きの欄干（道に沿わせて少し斜め）
    const rail = (x: number) =>
      `<g transform="translate(${x},${ry + 12}) rotate(-6)"><rect x="-2" y="-20" width="5" height="38" rx="2" fill="#a0683a"/>${[-18, -6, 6].map((yy) => `<rect x="-4" y="${yy}" width="9" height="3" rx="1" fill="#7a4a2a"/>`).join('')}</g>`;
    road += rail(286) + rail(322);
  }
  // 看板
  let signs = '';
  for (let a = 1; a <= AREAS.length; a++) {
    const yb = H - BOTTOM - (a - 1) * SEG;
    const list = STAGES.filter((s) => s.area === a);
    const stars = list.reduce((n, s) => n + (save.stages[s.id]?.stars ?? 0), 0);
    signs += areaSign(a, yb, stars, list.length * 3, isUnlocked(save, list[0].id));
  }

  const svg = `<svg class="map-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin meet" aria-hidden="true">
    <defs>${defs}</defs>${bg}${road}${scenery}${signs}</svg>`;

  // ステージのボタン
  const nodes = STAGES.map((st, i) => {
    const p = pts[i];
    const rec = save.stages[st.id];
    const unlocked = isUnlocked(save, st.id);
    const cls = ['map-node', st.cpu ? 'boss' : '', rec ? 'cleared' : '', unlocked ? '' : 'locked', i === current ? 'current' : ''].join(' ');
    const stars = rec ? `<span class="node-stars">${'★'.repeat(rec.stars)}<i>${'★'.repeat(3 - rec.stars)}</i></span>` : '';
    const label = unlocked ? (st.cpu ? 'VS' : `${st.no}`) : '🔒';
    return `<button class="${cls}" style="left:${((p.x / W) * 100).toFixed(2)}%;top:${((p.y / H) * 100).toFixed(3)}%;--area:${AREAS[st.area - 1].color}" ${unlocked ? `data-stage="${st.id}"` : 'disabled'} aria-label="ステージ${st.id}">${stars}<b>${label}</b><small>${st.id}</small></button>`;
  }).join('');

  host.innerHTML = `<div class="map-inner" style="aspect-ratio:${W}/${H}">${svg}${nodes}<canvas class="map-raccoon" width="90" height="90"></canvas></div>`;

  // アライグマを「いま挑戦するステージ」の横に立たせる
  const idx = current >= 0 ? current : STAGES.length - 1;
  const rp = pts[idx];
  const cv = host.querySelector<HTMLCanvasElement>('.map-raccoon')!;
  const side = rp.x > W / 2 ? -1 : 1;
  cv.style.left = `${(((rp.x + side * 52) / W) * 100).toFixed(2)}%`;
  cv.style.top = `${((rp.y / H) * 100).toFixed(3)}%`;
  const dpr = Math.min(3, devicePixelRatio || 1);
  cv.width = 90 * dpr;
  cv.height = 90 * dpr;
  const ctx = cv.getContext('2d')!;
  const rc = new Raccoon();
  rc.hold(current < 0 ? 'cheer' : 'cheer');
  let last = performance.now();
  let raf = 0;
  let alive = true;
  let mood = 0;
  const loop = (now: number) => {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    mood += dt;
    // 跳ねたり、ひと休みしたり
    if (mood > 4) {
      mood = 0;
      rc.hold(Math.random() < 0.6 ? 'cheer' : 'yawn');
    }
    rc.update(dt);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, 90, 90);
    rc.draw(ctx, 45, 86, 70);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  // いまのステージが真ん中に来るようにスクロール
  requestAnimationFrame(() => {
    const scroller = host.closest('.map-scroll') as HTMLElement | null;
    const inner = host.querySelector('.map-inner') as HTMLElement;
    if (scroller && inner) {
      const y = (rp.y / H) * inner.clientHeight;
      scroller.scrollTop = Math.max(0, y - scroller.clientHeight * 0.55);
    }
  });

  return {
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
    },
  };
}
