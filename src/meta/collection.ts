// コレクション（STEP 8）：職人の着がえ・背景・称号
//
// 手に入れ方は2つだけにして、むずかしくしない。
// - 条件：実績・冒険・とくべつルールで自然に届く
// - 交換：遊ぶともらえる「お米」と交換（ゲーム内だけのポイント。ガチャやお金は使わない）
// ゲームの強さには関係しない、見た目だけのごほうび。

import type { SaveData } from './save';
import { areaCleared, totalStars, STAGES } from './stages';
import { SPECIALS, specialRank } from './specials';

export type CollectionKind = 'chara' | 'bg';

/** 職人（アライグマ）の見た目 */
export interface CharaLook {
  fur: string;
  furLight: string;
  arm: string;
  line: string;
  mask: string;
  apron: string;
  /** 前かけの文字 */
  mark: string;
  hat: 'hachimaki' | 'chef' | 'leaf' | 'flower' | 'crown' | 'beanie';
}

/** 背景の見た目 */
export interface BgLook {
  top: string;
  bottom: string;
  /** うっすら模様の濃さ */
  alpha: number;
  /** 模様のほかに散らすもの */
  deco?: 'stars' | 'petals' | 'waves' | 'rice';
}

interface Base {
  id: string;
  name: string;
  desc: string;
  /** 条件で手に入る（unlock があるときは price を使わない） */
  unlock?: { text: string; check: (s: SaveData) => boolean };
  /** お米と交換 */
  price?: number;
}
export interface CharaItem extends Base {
  kind: 'chara';
  look: CharaLook;
}
export interface BgItem extends Base {
  kind: 'bg';
  look: BgLook;
}
export type CollectionItem = CharaItem | BgItem;

const RACCOON: CharaLook = {
  fur: '#a89f9b',
  furLight: '#c9c1bd',
  arm: '#958b87',
  line: '#7c716d',
  mask: '#4a3e3c',
  apron: '#5b8fe0',
  mark: '米',
  hat: 'hachimaki',
};

export const CHARAS: CharaItem[] = [
  { kind: 'chara', id: 'default', name: 'いつもの職人', desc: 'はちまきに青い前かけ。今日もにぎるぞ！', look: RACCOON },
  {
    kind: 'chara',
    id: 'chef',
    name: '板前さん',
    desc: '白いコック帽で、きりっと本気モード',
    price: 150,
    look: { ...RACCOON, apron: '#f2f2f2', mark: '寿', hat: 'chef' },
  },
  {
    kind: 'chara',
    id: 'leaf',
    name: 'こんがり職人',
    desc: '日に焼けた毛並みと、頭に葉っぱ',
    unlock: { text: '冒険モードのエリア2をクリア', check: (s) => areaCleared(s, 2) },
    look: { fur: '#c98d5a', furLight: '#e6b98c', arm: '#b67b4a', line: '#8a5a35', mask: '#5a3a22', apron: '#3aa35a', mark: '米', hat: 'leaf' },
  },
  {
    kind: 'chara',
    id: 'snow',
    name: 'ゆきの職人',
    desc: '真っ白な毛並みに、あったかニット帽',
    unlock: { text: '冒険モードで★を30個あつめる', check: (s) => totalStars(s) >= 30 },
    look: { fur: '#eef0f4', furLight: '#ffffff', arm: '#dde0e8', line: '#a7adbb', mask: '#8a91a3', apron: '#ef5a6f', mark: '米', hat: 'beanie' },
  },
  {
    kind: 'chara',
    id: 'sakura',
    name: 'さくら職人',
    desc: '桃色の前かけに、さくらの花かざり',
    price: 300,
    look: { ...RACCOON, apron: '#ff8fb1', mark: '桜', hat: 'flower' },
  },
  {
    kind: 'chara',
    id: 'king',
    name: 'おにぎり王',
    desc: 'おにぎり城の主のしるし、金のおうかん',
    unlock: { text: '冒険モードの25ステージをすべてクリア', check: (s) => STAGES.every((x) => s.stages[x.id]) },
    look: { ...RACCOON, apron: '#7d4fd0', mark: '王', hat: 'crown' },
  },
];

export const BGS: BgItem[] = [
  { kind: 'bg', id: 'default', name: 'いつもの', desc: 'ほんのりあたたかい、ごはんの色', look: { top: '#ffe3d1', bottom: '#fff3e6', alpha: 0.18 } },
  {
    kind: 'bg',
    id: 'field',
    name: '田んぼ',
    desc: 'おにぎり村のみどりの田んぼ',
    unlock: { text: '冒険モードのエリア1をクリア', check: (s) => areaCleared(s, 1) },
    look: { top: '#dff3c8', bottom: '#f6fbe9', alpha: 0.16, deco: 'rice' },
  },
  {
    kind: 'bg',
    id: 'sea',
    name: '海べ',
    desc: '潮風がきもちいい、青い海',
    unlock: { text: '冒険モードのエリア3をクリア', check: (s) => areaCleared(s, 3) },
    look: { top: '#cdeaff', bottom: '#f0f9ff', alpha: 0.16, deco: 'waves' },
  },
  {
    kind: 'bg',
    id: 'sunset',
    name: '夕やけ',
    desc: 'あかね色の空。今日もおつかれさま',
    price: 200,
    look: { top: '#ffc9a3', bottom: '#ffe9d6', alpha: 0.15 },
  },
  {
    kind: 'bg',
    id: 'sakura',
    name: 'さくら',
    desc: '花びらがひらひら舞う春の日',
    price: 300,
    look: { top: '#ffdbe8', bottom: '#fff4f8', alpha: 0.14, deco: 'petals' },
  },
  {
    kind: 'bg',
    id: 'night',
    name: '星空',
    desc: 'とくべつルールの達人だけが見られる空',
    unlock: { text: 'とくべつルールのどれかで★3をとる', check: (s) => SPECIALS.some((m) => specialRank(s, m.id) >= 3) },
    look: { top: '#d9d6ff', bottom: '#f4f2ff', alpha: 0.14, deco: 'stars' },
  },
];

export const ALL_ITEMS: CollectionItem[] = [...CHARAS, ...BGS];

export function itemById(kind: CollectionKind, id: string): CollectionItem | undefined {
  return (kind === 'chara' ? CHARAS : BGS).find((x) => x.id === id);
}

/** 持っているか（はじめからある・条件を満たした・交換した） */
export function isOwned(s: SaveData, item: CollectionItem): boolean {
  if (item.id === 'default') return true;
  if (item.unlock) return item.unlock.check(s);
  return s.collection.owned.includes(`${item.kind}:${item.id}`);
}

export type BuyResult = 'ok' | 'owned' | 'notForSale' | 'short';

/** お米と交換する（save を書きかえる。保存は呼ぶ側で） */
export function buyItem(s: SaveData, item: CollectionItem): BuyResult {
  if (isOwned(s, item)) return 'owned';
  if (!item.price || item.unlock) return 'notForSale';
  if (s.coins < item.price) return 'short';
  s.coins -= item.price;
  s.collection.owned.push(`${item.kind}:${item.id}`);
  return 'ok';
}

/** 使う（持っていないものは選べない） */
export function equip(s: SaveData, item: CollectionItem): boolean {
  if (!isOwned(s, item)) return false;
  if (item.kind === 'chara') s.collection.chara = item.id;
  else s.collection.bg = item.id;
  return true;
}

/** いま使っている見た目（持っていない・消えたものなら、いつもの） */
export function currentChara(s: SaveData): CharaItem {
  const it = CHARAS.find((x) => x.id === s.collection.chara);
  return it && isOwned(s, it) ? it : CHARAS[0];
}
export function currentBg(s: SaveData): BgItem {
  const it = BGS.find((x) => x.id === s.collection.bg);
  return it && isOwned(s, it) ? it : BGS[0];
}

/**
 * 条件で新しく手に入ったもの（まだ見せていないもの）を返し、見せたことにする。
 * はじめからあるものと、交換したものはふくめない。
 */
export function takeNewUnlocks(s: SaveData): CollectionItem[] {
  const out: CollectionItem[] = [];
  for (const it of ALL_ITEMS) {
    if (!it.unlock || !it.unlock.check(s)) continue;
    const key = `${it.kind}:${it.id}`;
    if (s.collection.seen.includes(key)) continue;
    s.collection.seen.push(key);
    out.push(it);
  }
  return out;
}

/** コレクションの集まり具合 */
export function collectionCount(s: SaveData): { have: number; total: number } {
  return { have: ALL_ITEMS.filter((x) => isOwned(s, x)).length, total: ALL_ITEMS.length };
}

/** 手に入れ方の説明 */
export function howToGet(item: CollectionItem): string {
  if (item.id === 'default') return 'はじめから';
  if (item.unlock) return item.unlock.text;
  return `${item.price} お米と交換`;
}
