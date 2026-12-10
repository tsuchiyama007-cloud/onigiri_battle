// セーブデータ（ブラウザの localStorage に1つの JSON として保存）
//
// ■ バージョン
//   version を必ず持ち、古い形は MIGRATIONS で1段ずつ新しい形にする。
//   項目を足すときは「SAVE_VERSION を上げる」「defaultSave に初期値を足す」
//   「必要なら MIGRATIONS に変換を足す」の3つだけでよい。
// ■ 壊れにくさ
//   - 書くたびに1つ前の内容を BAK_KEY に残し、本体が読めなければそちらから戻す
//   - どちらも読めない時は、読めなかった文字列を BROKEN_KEY に退避してから初期化する
//   - 数値はすべて検査し、NaN やマイナスは 0 に直す
//   - 新しいバージョンで保存されたデータ（アプリを戻した時など）も、知らない項目を消さずに残す
// ■ 引き継ぎ
//   exportSave / importSave で文字列にして、別の端末（PWA ⇔ Android 版など）に移せる。

import type { MissionType, Tier } from './missions';

export const SAVE_KEY = 'onigiri.save';
export const BAK_KEY = 'onigiri.save.bak';
export const BROKEN_KEY = 'onigiri.save.broken';
export const SAVE_VERSION = 2;
const EXPORT_PREFIX = 'ONIGIRI1:';

/** v1.x（ミッション導入前）が使っていたキー */
export const LEGACY_KEYS = {
  best: 'onigiri.best.solo',
  wins: 'onigiri.wins',
  se: 'onigiri.se',
  bgm: 'onigiri.bgm',
};

export interface MissionRecord {
  /** 遊んだ日時（ms） */
  at: number;
  type: MissionType;
  tier: Tier;
  done: boolean;
}

export interface StageRecord {
  /** クリアした日時 */
  clearedAt: number;
  /** 星（1〜3） */
  stars: number;
  best: number;
}

export interface SaveData {
  version: number;
  /** お米ポイント */
  coins: number;
  settings: { se: boolean; bgm: boolean };
  /** モードごとの自己ベスト（キーは modeKey()） */
  records: {
    bestScore: Record<string, number>;
    bestChain: Record<string, number>;
  };
  /** 通算の記録 */
  totals: {
    plays: number;
    /** 秒 */
    playTime: number;
    nigiri: number;
    cleared: number;
    garbage: number;
    attack: number;
    orders: number;
    specials: number;
    /** CPU 対戦の勝ち・負け（難易度別） */
    wins: Record<string, number>;
    losses: Record<string, number>;
    bestUpdates: number;
  };
  /** 解除した実績（id → 解除した日時 ms） */
  achievements: Record<string, number>;
  /** 付けている称号（実績 id） */
  title: string | null;
  missions: {
    /** 直前のプレイで出た種類（同じものが続かないように） */
    lastTypes: MissionType[];
    /** 達成した数の合計 */
    completed: number;
    /** 最近の記録（最大 100 件） */
    history: MissionRecord[];
  };
  /** 冒険モード（STEP 6）：ステージ id → 記録 */
  stages: Record<string, StageRecord>;
  /** 特殊ルール（STEP 7）：モード名 → 記録 */
  modes: Record<string, { best: number; plays: number; clears: number }>;
  /** コレクション（STEP 8） */
  collection: {
    /** お米と交換したもの（"chara:chef" のように 種類:id） */
    owned: string[];
    /** 条件で手に入って、もう知らせたもの */
    seen: string[];
    /** 使っている職人と背景 */
    chara: string;
    bg: string;
  };
}

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    coins: 0,
    settings: { se: true, bgm: true },
    records: { bestScore: {}, bestChain: {} },
    totals: { plays: 0, playTime: 0, nigiri: 0, cleared: 0, garbage: 0, attack: 0, orders: 0, specials: 0, wins: {}, losses: {}, bestUpdates: 0 },
    achievements: {},
    title: null,
    missions: { lastTypes: [], completed: 0, history: [] },
    stages: {},
    modes: {},
    collection: { owned: [], seen: [], chara: 'default', bg: 'default' },
  };
}

// ---------- 道具 ----------
type Raw = Record<string, unknown>;

function isObj(v: unknown): v is Raw {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** 初期値に保存値を重ねる。保存値にしかない項目（新しい版の項目）も残す */
function merge<T>(base: T, v: unknown): T {
  if (!isObj(base) || !isObj(v)) return v === undefined || v === null ? base : (v as T);
  const out: Raw = { ...base };
  for (const [k, val] of Object.entries(v)) {
    const b = (base as Raw)[k];
    if (val === undefined) continue;
    out[k] = isObj(b) && isObj(val) ? merge(b, val) : val;
  }
  return out as T;
}

function readLegacy<T>(key: string): T | undefined {
  try {
    const v = localStorage.getItem(key);
    return v === null ? undefined : (JSON.parse(v) as T);
  } catch {
    return undefined;
  }
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
function numMap(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (isObj(v)) for (const [k, x] of Object.entries(v)) out[k] = num(x);
  return out;
}

/** 型と範囲を整える（手で書きかえられた値や壊れた値への備え） */
function sanitize(s: SaveData): SaveData {
  s.coins = num(s.coins);
  s.settings.se = s.settings.se !== false;
  s.settings.bgm = s.settings.bgm !== false;
  s.records.bestScore = numMap(s.records.bestScore);
  s.records.bestChain = numMap(s.records.bestChain);
  const t = s.totals;
  for (const k of ['plays', 'playTime', 'nigiri', 'cleared', 'garbage', 'attack', 'orders', 'specials', 'bestUpdates'] as const) t[k] = num(t[k]);
  t.wins = numMap(t.wins);
  t.losses = numMap(t.losses);
  s.achievements = numMap(s.achievements);
  if (typeof s.title !== 'string') s.title = null;
  s.missions.completed = num(s.missions.completed);
  if (!Array.isArray(s.missions.lastTypes)) s.missions.lastTypes = [];
  if (!Array.isArray(s.missions.history)) s.missions.history = [];
  s.missions.history = s.missions.history.filter(isObj).slice(-100) as unknown as MissionRecord[];
  if (!isObj(s.stages)) s.stages = {};
  if (!isObj(s.modes)) s.modes = {};
  const col = (isObj(s.collection) ? s.collection : {}) as Raw;
  const strs = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : []);
  s.collection = {
    owned: strs(col.owned),
    seen: strs(col.seen),
    chara: typeof col.chara === 'string' ? col.chara : 'default',
    bg: typeof col.bg === 'string' ? col.bg : 'default',
  };
  for (const k of Object.keys(s.modes)) {
    const m = s.modes[k] as unknown;
    if (!isObj(m)) delete s.modes[k];
    else s.modes[k] = { best: num(m.best), plays: num(m.plays), clears: num(m.clears) };
  }
  return s;
}

// ---------- 変換（古い形 → 新しい形） ----------
/** MIGRATIONS[n] は version n のデータを n+1 にする */
const MIGRATIONS: Record<number, (d: Raw) => void> = {
  // 0 → 1：セーブデータがなかった頃（v1.x）。ハイスコアと勝利数を取りこむ
  0: (d) => {
    const best = readLegacy<number>(LEGACY_KEYS.best);
    if (best !== undefined) d.records = { bestScore: { solo: num(Number(best)) }, bestChain: {} };
    const wins = readLegacy<Record<string, number>>(LEGACY_KEYS.wins);
    if (wins) d.totals = { wins: numMap(wins) };
  },
  // 1 → 2：音の設定をまとめる。STEP 2〜4 の途中のデータで欠けがちな項目も補う
  1: (d) => {
    const se = readLegacy<boolean>(LEGACY_KEYS.se);
    const bgm = readLegacy<boolean>(LEGACY_KEYS.bgm);
    d.settings = { se: se !== false, bgm: bgm !== false, ...(isObj(d.settings) ? d.settings : {}) };
    const rec = isObj(d.records) ? d.records : {};
    const bs = isObj(rec.bestScore) ? rec.bestScore : {};
    if (bs.solo === undefined) {
      const best = readLegacy<number>(LEGACY_KEYS.best);
      if (best !== undefined) d.records = { ...rec, bestScore: { ...bs, solo: num(Number(best)) } };
    }
    const tot = isObj(d.totals) ? d.totals : {};
    if (!isObj(tot.wins) || !Object.keys(tot.wins).length) {
      const wins = readLegacy<Record<string, number>>(LEGACY_KEYS.wins);
      if (wins) d.totals = { ...tot, wins: numMap(wins) };
    }
  },
};

/** どの版のデータでも、今の形にして返す */
export function migrate(raw: unknown): SaveData {
  const d: Raw = isObj(raw) ? { ...raw } : {};
  let v = typeof d.version === 'number' && Number.isFinite(d.version) ? Math.max(0, Math.floor(d.version)) : 0;
  const newer = v > SAVE_VERSION;
  while (v < SAVE_VERSION) {
    MIGRATIONS[v]?.(d);
    v++;
  }
  const s = sanitize(merge(defaultSave(), d));
  // 新しい版で保存されたものは version を下げない（その版に戻った時に読めるように）
  s.version = newer ? (d.version as number) : SAVE_VERSION;
  return s;
}

// ---------- 読み書き ----------
let cache: SaveData | null = null;
/** 直前の読み込みで何があったか（画面やテストで確認用） */
export let lastLoadInfo: { from: 'main' | 'backup' | 'new'; migratedFrom: number | null; recoveredBroken: boolean } = {
  from: 'new',
  migratedFrom: null,
  recoveredBroken: false,
};

function tryParse(raw: string | null): unknown {
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return null; // 壊れている
  }
}

export function loadSave(): SaveData {
  if (cache) return cache;
  let mainRaw: string | null = null;
  let bakRaw: string | null = null;
  try {
    mainRaw = localStorage.getItem(SAVE_KEY);
    bakRaw = localStorage.getItem(BAK_KEY);
  } catch {
    /* 使えない環境 */
  }
  const main = tryParse(mainRaw);
  const bak = tryParse(bakRaw);
  let src: unknown;
  let from: 'main' | 'backup' | 'new' = 'new';
  let recoveredBroken = false;
  if (isObj(main)) {
    src = main;
    from = 'main';
  } else {
    if (main === null && mainRaw) {
      // 読めない本体は捨てずに退避
      recoveredBroken = true;
      try {
        localStorage.setItem(BROKEN_KEY, mainRaw);
      } catch {
        /* なし */
      }
    }
    if (isObj(bak)) {
      src = bak;
      from = 'backup';
    }
  }
  const ver = isObj(src) && typeof src.version === 'number' ? src.version : 0;
  cache = migrate(src);
  lastLoadInfo = { from, migratedFrom: ver < SAVE_VERSION ? ver : null, recoveredBroken };
  // 変換したら、すぐ新しい形で書き戻しておく
  if (from !== 'main' || ver < SAVE_VERSION) writeSave(cache);
  return cache;
}

/**
 * 保存する。ふだんは「ひとつ前のデータ」を予備に残す。
 * 引き継ぎのように全体を置きかえたときは replaceAll で予備も同じにする
 * （予備に置きかえ前の古いデータが残ると、本体が壊れたときに引き継ぎが消えてしまうため）。
 */
export function writeSave(s: SaveData, replaceAll = false) {
  cache = s;
  try {
    const prev = localStorage.getItem(SAVE_KEY);
    const text = JSON.stringify(s);
    if (replaceAll) localStorage.setItem(BAK_KEY, text);
    else if (prev && isObj(tryParse(prev))) localStorage.setItem(BAK_KEY, prev);
    localStorage.setItem(SAVE_KEY, text);
  } catch {
    /* 保存できない環境（シークレットモード・容量いっぱい等）でも遊べるようにする */
  }
}

/** ブラウザに「このデータは消さないで」とお願いする（PWA 用。対応していなければ何もしない） */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch {
    /* 非対応 */
  }
  return false;
}

// ---------- 引き継ぎコード ----------
function toBase64(text: string) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}
function fromBase64(b64: string) {
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** 今のデータを、別の端末に持っていける文字列にする */
export function exportSave(s: SaveData = loadSave()): string {
  return EXPORT_PREFIX + toBase64(JSON.stringify(s));
}

/** 引き継ぎコードを読む。正しくなければ null（データは変えない） */
export function parseExport(code: string): SaveData | null {
  const c = code.trim().replace(/\s+/g, '');
  if (!c.startsWith(EXPORT_PREFIX)) return null;
  try {
    const raw = JSON.parse(fromBase64(c.slice(EXPORT_PREFIX.length)));
    if (!isObj(raw)) return null;
    return migrate(raw);
  } catch {
    return null;
  }
}

/** 引き継ぎコードで今のデータを置きかえる */
export function importSave(code: string): boolean {
  const s = parseExport(code);
  if (!s) return false;
  writeSave(s, true);
  return true;
}

/** 自己ベストを分けて持つためのモード名 */
export function modeKey(mode: string, cpu?: string): string {
  return mode === 'cpu' ? `cpu-${cpu ?? 'normal'}` : mode;
}

/** テスト用：キャッシュを捨てる */
export function resetSaveCache() {
  cache = null;
}
