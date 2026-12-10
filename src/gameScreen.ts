import { Board, GameEvent, Piece, GAUGE_MAX } from './game/board';
import type { Difficulty } from './game/ai';
import { rowOf, colOf, NORI, GARBAGE, ROWS, COLS } from './game/core';
import { Match, MatchEnd } from './game/match';
import { ModeConfig, DIFF_NAME } from './game/modes';
import { goalHud } from './meta/stages';
import { BoardView } from './render/boardView';
import { Raccoon } from './render/raccoon';
import type { RunStats } from './meta/runStats';
import { Mission, MissionRun, TIER_COLOR } from './meta/missions';
import { FLAVORS, SQ3, getSprite } from './render/sprites';
import { sound, vibrate } from './audio';

/** マウスとキーボードの PC か（タッチの端末ならタッチ操作の説明を出す） */
const KEYBOARD_FIRST = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;

export type Mode = 'solo' | 'cpu';

export interface MatchResult {
  cfg: ModeConfig;
  end: MatchEnd;
  mode: Mode;
  win: boolean;
  score: number;
  maxChain: number;
  nigiri: number;
  orders: number;
  time: number;
  difficulty?: Difficulty;
  stats: RunStats;
  missions: MissionRun[];
}

const FONT = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", "Arial Rounded MT Bold", sans-serif';
const CHAIN_COLORS = ['#ef3b55', '#ef3b55', '#ff8a1f', '#e0a800', '#2fb34f', '#2e8bf0', '#9b5cf0', '#ff3fa4'];

interface Shot {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dur: number;
  amount: number;
  to: Board;
}

export class GameScreen {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private cw = 0;
  private ch = 0;
  readonly match: Match;
  private pv: BoardView;
  private cv: BoardView | null = null;
  private paused = false;
  private endTimer = -1;
  private raf = 0;
  private last = 0;
  private shots: Shot[] = [];
  private hdr = { y: 0, h: 0, x: 0, w: 0 };
  private dangerBeep = 0;
  private banner: { text: string; t: number; color: string } | null = null;

  private gaugeRect = { x: 0, y: 0, w: 0, h: 0 };
  private raccoon = new Raccoon();
  private lastPieceId = -1;
  private flightFrom = { x: 0, y: 0 };
  private raccoonPos = { x: 0, y: 0, s: 0 };
  onFlavors: (n: number) => void = () => {};
  onMissionDone: (m: MissionRun) => void = () => {};
  onEnd: (r: MatchResult) => void = () => {};
  onPauseRequest: () => void = () => {};

  constructor(
    private canvas: HTMLCanvasElement,
    readonly cfg: ModeConfig,
    missions: Mission[] = [],
  ) {
    this.ctx = canvas.getContext('2d')!;
    const m = new Match(cfg, missions);
    this.match = m;
    this.pv = new BoardView(m.player);
    if (m.cpu) {
      this.cv = new BoardView(m.cpu);
      this.cv.showGhost = false;
    }
    m.onBoardEvent = (e, b, isPlayer) => this.handle(e, b, isPlayer ? this.pv : this.cv!, isPlayer);
    m.deliverAttack = (to, amount, from) => {
      // たまが相手に届いてから、おじゃまが加わる
      const v = from.board === m.player ? this.pv : this.cv!;
      const tv = to === m.player ? this.pv : this.cv!;
      const p0 = v.centroid(from.r, from.c);
      this.shots.push({ x0: v.x + p0.x, y0: v.y + p0.y, x1: tv.x + tv.width / 2, y1: tv.y + tv.cellH, t: 0, dur: 0.5, amount, to });
    };
    m.onFlavors = (n, added) => {
      this.onFlavors(n);
      if (added) this.banner = { text: `新しい具「${FLAVORS[n - 1].name}」登場！`, t: 0, color: FLAVORS[n - 1].dark };
    };
    m.onLevel = (lv) => {
      sound.setTempo(128 + lv * 3);
      if (cfg.level === 'cleared') this.banner = { text: `レベル ${lv}`, t: 0, color: '#2e8bf0' };
    };
    m.onMissionDone = (run) => {
      this.onMissionDone(run);
      if (!m.ended) {
        this.missionToast = { text: 'ミッション達成！', reward: run.m.reward, color: TIER_COLOR[run.m.tier], t: 0 };
        sound.se('order');
        vibrate([20, 30, 20]);
        this.raccoon.cheer();
      }
    };
    m.onGoalDone = () => {
      if (!this.goalCheered) {
        this.goalCheered = true;
        this.raccoon.cheer();
      }
    };
    m.onEnd = (end) => this.finish(end);
    this.resize();
  }

  private goalCheered = false;

  // ゲームの状態は Match が持つ（画面からは読むだけ）
  get player() {
    return this.match.player;
  }
  get cpu() {
    return this.match.cpu;
  }
  get time() {
    return this.match.time;
  }
  get level() {
    return this.match.level;
  }
  get stats(): RunStats {
    return this.match.stats;
  }
  get missions(): MissionRun[] {
    return this.match.missions;
  }
  get flavorCount() {
    return this.match.flavorCount;
  }
  get ended() {
    return this.match.ended;
  }
  get mode(): Mode {
    return this.cfg.cpu ? 'cpu' : 'solo';
  }
  get difficulty(): Difficulty {
    return this.cfg.cpu ?? 'normal';
  }

  start() {
    this.match.start();
    this.banner = { text: 'スタート！', t: 0, color: '#ef3b55' };
    sound.startBgm(128);
    this.last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.update(dt);
      this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    sound.stopBgm();
    this.player.softDrop = false;
  }

  setPaused(p: boolean) {
    this.paused = p;
    if (p) sound.stopBgm();
    else {
      sound.startBgm(128 + this.level * 3);
      this.last = performance.now();
    }
  }

  get isPaused() {
    return this.paused;
  }

  // ---------- レイアウト ----------
  resize() {
    // 3倍の画面でも2倍で描く（見た目はほぼ同じで、描く量が半分以下になり軽い）
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    const rect = this.canvas.getBoundingClientRect();
    this.cw = rect.width;
    this.ch = rect.height;
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    const top = 56; // HTML のトップバー分
    const bottom = 10;
    const cols = (COLS + 1) / 2; // 盤面の幅（三角の一辺何個分か）
    const gw = Math.max(18, Math.min(28, this.cw * 0.06));
    const side = gw + 30; // 左のゲージぶんの余白
    const AW = this.cw - side * 2;
    const AH = this.ch - top - bottom;
    const HDR = 3.45; // ヘッダー＋スコア行＋おじゃま予告
    const w = Math.floor(Math.min(AW / cols, AH / (ROWS * SQ3 + HDR)) * 2) / 2;
    const bw = cols * w;
    const x = Math.max(side, (this.cw - bw) / 2);
    this.hdr = { x, y: top, w: bw, h: w * 2.4 };
    const by = top + w * HDR;
    this.pv.layout(x, by, w);
    this.gaugeRect = { x: x - gw - 24, y: by + w * 0.3, w: gw, h: ROWS * SQ3 * w - w * 0.9 };
    if (this.cv) {
      const mw = Math.floor(w * 0.22 * 4) / 4;
      this.cv.layout(x + bw - mw * cols - w * 0.04, top + w * 0.02, mw);
    }
  }

  /** 必殺ゲージを押したか */
  hitSpecial(px: number, py: number): boolean {
    const g = this.gaugeRect;
    const pad = 16;
    if (px >= g.x - pad && px <= g.x + g.w + pad && py >= g.y - pad && py <= g.y + g.h + pad) {
      this.input('special');
      return true;
    }
    return false;
  }

  // ---------- 入力 ----------
  input(action: 'left' | 'right' | 'rotR' | 'rotL' | 'hard' | 'softOn' | 'softOff' | 'special') {
    if (this.paused || this.ended) return;
    sound.unlock();
    const b = this.player;
    switch (action) {
      case 'left':
        b.move(-1);
        break;
      case 'right':
        b.move(1);
        break;
      case 'rotR':
        b.rotate(1);
        break;
      case 'rotL':
        b.rotate(-1);
        break;
      case 'special':
        b.special();
        break;
      case 'hard':
        b.hardDrop();
        break;
      case 'softOn':
        b.softDrop = true;
        break;
      case 'softOff':
        b.softDrop = false;
        break;
    }
  }

  moveTo(c: number) {
    if (this.paused || this.ended) return;
    this.player.moveTo(c);
  }

  get cellW() {
    return this.pv.w;
  }

  // ---------- イベント ----------
  private handle(e: GameEvent, b: Board, v: BoardView, isPlayer: boolean) {
    switch (e.type) {
      case 'move':
        if (isPlayer) sound.se('move');
        break;
      case 'rotate':
        if (isPlayer) sound.se('swap');
        break;
      case 'gaugeFull':
        if (isPlayer) {
          sound.se('order');
          v.popup('ひっさつ OK!', 2, 4, '#ff3fa4', 0.8);
        }
        break;
      case 'special':
        if (isPlayer) this.raccoon.cheer();
        v.flash = 1.2;
        v.shake = 1;
        v.popup('ぜんぶにぎり!!', 4, 4, '#ff3fa4', 1.25, 'となりあう2つ＋こげを全部消す');
        if (isPlayer) {
          sound.se('nori');
          sound.clear(6, true);
          vibrate([30, 40, 60]);
        } else sound.se('nori');
        break;
      case 'lock':
        if (isPlayer) {
          sound.se(e.hard ? 'hard' : 'lock');
          if (e.hard && e.dist > 2) v.shake = Math.max(v.shake, 0.25);
        }
        break;
      case 'clear': {
        const res = e.res;
        const all = [...res.cells, ...res.garbage];
        v.burst(all, b.grid, res.nigiri > 0 || e.chain >= 3 || res.nori);
        // 中心位置
        let sr = 0;
        let sc = 0;
        for (const i of res.cells) {
          sr += rowOf(i);
          sc += colOf(i);
        }
        const r = sr / res.cells.length;
        const c = sc / res.cells.length;
        const rr = Math.round(r);
        const cc = Math.round(c);
        if (res.nori) {
          v.popup('のり巻き！', rr, cc, '#1f6b46', 1.15, res.flavors.length ? `${FLAVORS[res.flavors[0]].name}をぜんぶ！` : undefined);
          v.flash = 0.8;
          if (isPlayer) sound.se('nori');
        }
        if (res.nigiri > 0) {
          v.popup(res.nigiri > 1 ? `にぎり×${res.nigiri}!!` : 'にぎり!!', rr - 1, cc, '#ff5a1f', 1.35, 'でっかいおにぎり完成');
          v.flash = Math.max(v.flash, 1);
          v.shake = Math.max(v.shake, 0.8);
        }
        if (e.chain >= 2) {
          v.popup(`${e.chain}れんさ!`, rr + (res.nigiri ? 1 : 0), cc, CHAIN_COLORS[Math.min(e.chain, CHAIN_COLORS.length - 1)], 1 + Math.min(0.6, e.chain * 0.08));
          v.shake = Math.max(v.shake, Math.min(1, 0.2 + e.chain * 0.15));
        }
        v.popup(`+${e.score}`, rr + 1, cc, '#7a4a2a', 0.55);
        if (isPlayer && (e.chain >= 3 || res.nigiri > 0 || res.nori)) this.raccoon.cheer();
        if (isPlayer || !this.cv) {
          sound.clear(e.chain, res.nigiri > 0);
          vibrate(res.nigiri ? [20, 30, 40] : 15 + e.chain * 5);
        } else {
          sound.clear(Math.max(1, e.chain - 2), false);
        }
        break;
      }
      case 'chainEnd':
        break;
      case 'order':
        if (isPlayer) {
          sound.se('order');
          this.banner = { text: '注文達成！のりが来るよ', t: 0, color: '#1f6b46' };
        }
        break;
      case 'garbageDrop':
        if (e.n > 0) {
          v.shake = Math.max(v.shake, 0.5 + Math.min(0.5, e.n / 20));
          if (isPlayer) {
            sound.se('garbage');
            vibrate(60);
          }
        }
        break;
      case 'gameover':
        break;
    }
  }

  private missionToast: { text: string; reward: number; color: string; t: number } | null = null;

  private finish(end: MatchEnd) {
    this.endTimer = 0;
    sound.stopBgm();
    const kind = this.cfg.kind;
    let text: string;
    let good = end.success;
    if (kind === 'stage') text = end.success ? 'クリア！' : end.reason === 'timeUp' ? 'タイムアップ…' : 'しっぱい…';
    else if (this.cfg.cpu) text = end.reason === 'cpuDead' ? 'かち！' : 'まけ…';
    else if (kind === 'special') {
      // とくべつルール：時間いっぱい遊べた・こげを全部消せたら成功
      text = end.reason === 'goal' ? 'クリア！' : end.reason === 'timeUp' ? 'タイムアップ！' : 'おしまい！';
      good = end.reason !== 'dead';
    }
    else {
      text = end.reason === 'timeUp' ? 'タイムアップ！' : 'おしまい！';
      good = false;
    }
    sound.se(good ? 'win' : 'lose');
    this.banner = { text, t: 0, color: good ? '#ef3b55' : '#5a6b8a' };
  }

  // ---------- 更新 ----------
  private update(dt: number) {
    if (this.paused) return;
    const p = this.player;
    if (!this.ended) {
      this.match.update(dt);
    } else {
      this.endTimer += dt;
      if (this.endTimer > 1.6 && this.endTimer - dt <= 1.6) {
        const end = this.match.end!;
        this.onEnd({
          cfg: this.cfg,
          end,
          mode: this.mode,
          win: end.reason === 'cpuDead',
          score: p.score,
          maxChain: p.maxChain,
          nigiri: p.nigiriCount,
          orders: p.ordersDone,
          time: this.time,
          difficulty: this.cfg.cpu,
          stats: this.stats,
          missions: this.missions,
        });
      }
    }
    if (this.missionToast) {
      this.missionToast.t += dt;
      if (this.missionToast.t > 2.2) this.missionToast = null;
    }
    // アライグマ
    if (p.pieceId !== this.lastPieceId) {
      if (this.lastPieceId >= 0 && !this.ended) {
        const r = this.raccoonPos;
        this.flightFrom = this.raccoon.handsPos(r.x, r.y, r.s);
        this.raccoon.toss();
      }
      this.lastPieceId = p.pieceId;
    }
    this.raccoon.danger = this.ended ? 0 : p.danger();
    this.raccoon.level = this.level;
    if (!this.paused) this.raccoon.update(dt);
    this.pv.update(dt);
    this.cv?.update(dt);
    for (const s of this.shots) {
      s.t += dt;
      if (s.t >= s.dur && s.amount > 0) {
        s.to.pending += s.amount;
        s.amount = 0;
      }
    }
    this.shots = this.shots.filter((s) => s.t < s.dur + 0.01);
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t > 1.4) this.banner = null;
    }
    const d = p.danger();
    if (d > 0.4 && !this.ended) {
      this.dangerBeep += dt;
      if (this.dangerBeep > 0.6) {
        this.dangerBeep = 0;
        sound.se('danger');
      }
    }
  }

  // ---------- 描画 ----------
  private draw() {
    const ctx = this.ctx;
    const dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.cw, this.ch);
    const w = this.pv.w;

    this.drawHeader(ctx);
    this.drawPending(ctx, this.pv, this.player.pending);
    this.pv.draw(ctx, dpr, this.time);
    if (this.cv && this.cpu) {
      this.cv.draw(ctx, dpr, this.time);
      const label = `CPU ${DIFF_NAME[this.difficulty]}`;
      ctx.font = `800 ${w * 0.24}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = this.cpu.pending > 0 ? '#c0392b' : '#c0703f';
      ctx.fillText(this.cpu.pending > 0 ? `おじゃま ${this.cpu.pending}` : label, this.cv.x + this.cv.width / 2, this.cv.y + this.cv.height + w * 0.3);
      if (this.cpu.dead) {
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.fillRect(this.cv.x, this.cv.y, this.cv.width, this.cv.height);
      }
    }

    // 攻撃のたま
    for (const s of this.shots) {
      const k = Math.min(1, s.t / s.dur);
      const e = 1 - Math.pow(1 - k, 2);
      const x = s.x0 + (s.x1 - s.x0) * e;
      const y = s.y0 + (s.y1 - s.y0) * e - Math.sin(k * Math.PI) * w * 2;
      const rad = w * (0.25 + Math.min(0.35, s.amount * 0.03));
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad * 2);
      g.addColorStop(0, 'rgba(255,255,220,1)');
      g.addColorStop(0.4, 'rgba(255,180,60,0.9)');
      g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rad * 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // バナー
    if (this.banner) {
      const b = this.banner;
      const k = b.t / 1.4;
      const sc = k < 0.12 ? 0.5 + (k / 0.12) * 0.6 : k < 0.2 ? 1.1 - ((k - 0.12) / 0.08) * 0.1 : 1;
      const alpha = k > 0.8 ? 1 - (k - 0.8) / 0.2 : 1;
      const cx = this.pv.x + this.pv.width / 2;
      const cy = this.pv.y + this.pv.height * 0.4;
      ctx.save();
      ctx.globalAlpha = this.ended ? 1 : alpha;
      ctx.translate(cx, cy);
      ctx.scale(sc, sc);
      const fs = Math.min(w * 0.85, (this.pv.width * 0.9) / Math.max(4, b.text.length));
      ctx.font = `900 ${fs}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = fs * 0.25;
      ctx.strokeStyle = '#fff';
      ctx.strokeText(b.text, 0, 0);
      ctx.fillStyle = b.color;
      ctx.fillText(b.text, 0, 0);
      ctx.restore();
      if (this.ended) b.t = Math.min(b.t, 0.5);
    }
    this.drawMissionToast(ctx);
  }

  private drawPiece(ctx: CanvasRenderingContext2D, piece: Piece, x: number, y: number, w: number) {
    // x,y はピース外接矩形の左上
    const dpr = this.dpr;
    const draw = (v: number, up: boolean, px: number) => {
      const sp = getSprite(v, up, w, dpr);
      ctx.drawImage(sp.canvas, px - sp.pad, y - sp.pad, sp.canvas.width / dpr, sp.canvas.height / dpr);
    };
    if (piece.kind === 'nori') {
      draw(NORI, true, x + w * 0.25);
    } else {
      draw(piece.a, true, x);
      draw(piece.b, false, x + w / 2);
    }
  }

  private roundBox(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }

  private drawHeader(ctx: CanvasRenderingContext2D) {
    const w = this.pv.w;
    const { x, y } = this.hdr;
    const p = this.player;
    const nh = w * 2.4;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'center';

    // つぎ（アライグマの屋台）
    const nx = x;
    const nw = w * 2.45;
    this.roundBox(ctx, nx, y, nw, nh, w * 0.22, '#ffffff', '#f0c9a8');
    const slotCx = nx + w * 1.78;
    ctx.fillStyle = '#c0703f';
    ctx.font = `800 ${w * 0.26}px ${FONT}`;
    ctx.fillText('つぎ', slotCx, y + w * 0.32);
    const pw = w * 0.72;
    const slot = { x: slotCx - pw * 0.75, y: y + w * 0.62 };
    // 置き台（おぼん）
    ctx.fillStyle = '#e9c9a6';
    ctx.beginPath();
    ctx.roundRect(slotCx - w * 0.62, slot.y + pw * 0.866 + w * 0.02, w * 1.24, w * 0.12, w * 0.06);
    ctx.fill();
    const rc = this.raccoon;
    const S = w * 1.95;
    const rx0 = nx + w * 0.62;
    const ry0 = y + nh - w * 0.1;
    this.raccoonPos = { x: rx0, y: ry0, s: S };
    if (p.queue[0]) {
      if (rc.mood === 'toss' && rc.tossK < 0.55) {
        const f = rc.tossK / 0.55;
        const e = 1 - (1 - f) * (1 - f);
        const sc = 0.6 + 0.4 * e;
        const px = this.flightFrom.x + (slot.x + pw * 0.75 - this.flightFrom.x) * e;
        const py = this.flightFrom.y + (slot.y + pw * 0.43 - this.flightFrom.y) * e - Math.sin(f * Math.PI) * w * 0.45;
        this.drawPiece(ctx, p.queue[0], px - pw * sc * 0.75, py - pw * sc * 0.43, pw * sc);
      } else {
        const land = rc.mood === 'toss' ? Math.min(1, (rc.tossK - 0.55) / 0.2) : 1;
        const bounce = 1 + Math.sin(land * Math.PI) * 0.12;
        ctx.save();
        ctx.translate(slot.x + pw * 0.75, slot.y + pw * 0.86);
        ctx.scale(bounce, 2 - bounce);
        this.drawPiece(ctx, p.queue[0], -pw * 0.75, -pw * 0.86, pw);
        ctx.restore();
      }
    }
    // アライグマ（手には「つぎのつぎ」）
    const held = p.queue[1];
    rc.draw(ctx, rx0, ry0, S, held ? (cx, cy, size, sx, sy, rot) => {
      const hp = size * 0.78;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.scale(sx, sy);
      this.drawPiece(ctx, held, -hp * 0.75, -hp * 0.43, hp);
      ctx.restore();
    } : undefined);

    // 注文チケット
    const ox = nx + nw + w * 0.1;
    const rightW = this.cv ? this.cv.width + w * 0.08 : w * 1.2;
    const ow = x + this.hdr.w - rightW - w * 0.1 - ox;
    this.roundBox(ctx, ox, y, ow, nh, w * 0.22, '#fffbe8', '#e6c46a');
    ctx.fillStyle = '#a0741a';
    ctx.font = `800 ${w * 0.26}px ${FONT}`;
    ctx.fillText('ご注文', ox + ow / 2, y + w * 0.32);
    const o = p.order;
    const sw = w * 0.75;
    const sp = getSprite(o.flavor, true, sw, this.dpr);
    ctx.drawImage(sp.canvas, ox + ow / 2 - sw / 2 - sp.pad, y + w * 0.42 - sp.pad, sp.canvas.width / this.dpr, sp.canvas.height / this.dpr);
    ctx.fillStyle = '#5a3a2a';
    this.fitFont(ctx, FLAVORS[o.flavor].name, ow - 8, w * 0.28, 900);
    ctx.fillText(`${FLAVORS[o.flavor].name}`, ox + ow / 2, y + w * 1.4);
    const bx = ox + w * 0.15;
    const bw2 = ow - w * 0.3;
    const by = y + w * 1.58;
    this.roundBox(ctx, bx, by, bw2, w * 0.22, w * 0.11, '#f3e3b5');
    const k = o.have / o.need;
    if (k > 0) this.roundBox(ctx, bx, by, Math.max(w * 0.22, bw2 * k), w * 0.22, w * 0.11, FLAVORS[o.flavor].base);
    ctx.fillStyle = '#7a5a2a';
    const rest = `あと ${o.need - o.have}こ`;
    this.fitFont(ctx, rest, ow - 8, w * 0.22, 800);
    ctx.fillText(rest, ox + ow / 2, by + w * 0.52);

    // 右側：目標のあるモードは目標、ひとりモードはレベル
    const gs = this.match.goalState();
    if (!this.cv && gs && this.cfg.goal) {
      const rx = x + this.hdr.w - rightW;
      const rw = rightW;
      this.roundBox(ctx, rx, y, rw, nh, w * 0.22, gs.done ? '#fff4c4' : '#ffffff', gs.done ? '#ffb31a' : '#f0c9a8');
      ctx.fillStyle = '#c0703f';
      ctx.font = `800 ${w * 0.24}px ${FONT}`;
      ctx.fillText('目標', rx + rw / 2, y + w * 0.32);
      // 何を集めるか（短く）
      ctx.fillStyle = '#5a3a2a';
      const label = goalHud(this.cfg.goal);
      this.fitFont(ctx, label, rw - 10, w * 0.24, 900);
      ctx.fillText(label, rx + rw / 2, y + w * 0.95);
      if (this.cfg.goal.type === 'survive') {
        ctx.font = `800 ${w * 0.17}px ${FONT}`;
        ctx.fillStyle = '#a07050';
        ctx.fillText('秒', rx + rw / 2, y + w * 1.25);
      }
      ctx.fillStyle = gs.done ? '#e08a00' : '#2e8bf0';
      ctx.font = `900 ${w * 0.34}px ${FONT}`;
      this.fitFont(ctx, gs.done ? 'OK!' : `${gs.value}/${gs.target}`, rw - 8, w * 0.34, 900);
      ctx.fillText(gs.done ? 'OK!' : `${gs.value.toLocaleString()}/${gs.target.toLocaleString()}`, rx + rw / 2, y + nh - w * 0.18);
    } else if (!this.cv) {
      const rx = x + this.hdr.w - rightW;
      const rw = rightW;
      this.roundBox(ctx, rx, y, rw, nh, w * 0.22, '#ffffff', '#f0c9a8');
      ctx.fillStyle = '#c0703f';
      ctx.font = `800 ${w * 0.24}px ${FONT}`;
      ctx.fillText('レベル', rx + rw / 2, y + w * 0.32);
      ctx.fillStyle = '#2e8bf0';
      ctx.font = `900 ${w * 0.62}px ${FONT}`;
      ctx.fillText(`${this.level}`, rx + rw / 2, y + w * 0.98);
      ctx.fillStyle = '#c0703f';
      const lines = [`最大連鎖 ${p.maxChain}`, `にぎり ${p.nigiriCount}`, `注文 ${p.ordersDone}`];
      let fs = w * 0.2;
      ctx.font = `800 ${fs}px ${FONT}`;
      const widest = Math.max(...lines.map((t) => ctx.measureText(t).width));
      if (widest > rw - 8) fs *= (rw - 8) / widest;
      ctx.font = `800 ${fs}px ${FONT}`;
      lines.forEach((t, i) => ctx.fillText(t, rx + rw / 2, y + w * (1.45 + i * 0.32)));
    }

    // スコア行
    const sy = y + nh + w * 0.42;
    ctx.textAlign = 'left';
    ctx.font = `800 ${w * 0.2}px ${FONT}`;
    ctx.fillStyle = '#c0703f';
    ctx.fillText('スコア', x + w * 0.05, sy);
    const lw = ctx.measureText('スコア').width;
    ctx.font = `900 ${w * 0.34}px ${FONT}`;
    ctx.fillStyle = '#5a3a2a';
    ctx.fillText(`${p.score.toLocaleString()}`, x + w * 0.05 + lw + w * 0.1, sy);
    ctx.textAlign = 'right';
    ctx.font = `800 ${w * 0.24}px ${FONT}`;
    ctx.fillStyle = '#c0703f';
    const mm = Math.floor(this.time / 60);
    const ss = Math.floor(this.time % 60)
      .toString()
      .padStart(2, '0');
    const left = this.match.timeLeft();
    if (left !== null) {
      const lm = Math.floor(Math.ceil(left) / 60);
      const ls = (Math.ceil(left) % 60).toString().padStart(2, '0');
      ctx.fillStyle = left <= 10 ? '#ef3b55' : '#c0703f';
      if (left <= 10) ctx.font = `900 ${w * 0.3}px ${FONT}`;
      ctx.fillText(`残り ${lm}:${ls}`, x + this.hdr.w - w * 0.05, sy);
    } else ctx.fillText(this.mode === 'cpu' ? `Lv${this.level}  ${mm}:${ss}` : `${mm}:${ss}`, x + this.hdr.w - w * 0.05, sy);

    this.drawGauge(ctx);
    this.drawMissionPips(ctx, sy);

    // 操作ヒント（はじめの数秒だけ、盤面のすぐ上にうっすら）
    if (this.time < 7 && !this.ended) {
      const a = this.time < 5.5 ? 0.6 : 0.6 * (1 - (this.time - 5.5) / 1.5);
      ctx.save();
      ctx.globalAlpha = Math.max(0, a);
      ctx.textAlign = 'center';
      let fs = w * 0.2;
      const text = KEYBOARD_FIRST ? '←→＝移動　↑＝回転　↓＝ゆっくり　スペース＝落とす' : 'ドラッグ＝移動　タップ＝回転　下にはらう＝落とす';
      ctx.font = `800 ${fs}px ${FONT}`;
      const tw = ctx.measureText(text).width;
      if (tw > this.pv.width - 8) fs *= (this.pv.width - 8) / tw;
      ctx.font = `800 ${fs}px ${FONT}`;
      ctx.fillStyle = '#7a4a2a';
      ctx.fillText(text, this.pv.x + this.pv.width / 2, this.pv.y - w * 0.3);
      ctx.restore();
    }
  }

  /** スコア行の中央に、ミッションの進み具合を小さな丸で表示 */
  private drawMissionPips(ctx: CanvasRenderingContext2D, baseline: number) {
    if (!this.missions.length) return;
    const w = this.pv.w;
    const r = w * 0.15;
    const gap = w * 0.08;
    const n = this.missions.length;
    const total = n * r * 2 + (n - 1) * gap;
    // スコアと時間の間に置く
    const cx0 = this.hdr.x + this.hdr.w * 0.56 - total / 2 + r;
    const cy = baseline - w * 0.11;
    ctx.save();
    this.missions.forEach((m, i) => {
      const x = cx0 + i * (r * 2 + gap);
      const col = TIER_COLOR[m.m.tier];
      ctx.beginPath();
      ctx.arc(x, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = m.done ? col : '#ffffff';
      ctx.globalAlpha = m.failed ? 0.45 : 1;
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, w * 0.035);
      ctx.strokeStyle = '#f0dccb';
      ctx.stroke();
      if (!m.done && m.ratio > 0) {
        ctx.beginPath();
        ctx.arc(x, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * m.ratio);
        ctx.strokeStyle = col;
        ctx.stroke();
      }
      ctx.strokeStyle = m.done ? '#ffffff' : m.failed ? '#9a8a80' : col;
      ctx.lineWidth = Math.max(1.5, w * 0.03);
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (m.done) {
        ctx.moveTo(x - r * 0.45, cy);
        ctx.lineTo(x - r * 0.1, cy + r * 0.38);
        ctx.lineTo(x + r * 0.5, cy - r * 0.35);
      } else if (m.failed) {
        ctx.moveTo(x - r * 0.35, cy - r * 0.35);
        ctx.lineTo(x + r * 0.35, cy + r * 0.35);
        ctx.moveTo(x + r * 0.35, cy - r * 0.35);
        ctx.lineTo(x - r * 0.35, cy + r * 0.35);
      } else {
        ctx.arc(x, cy, r * 0.18, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
    ctx.restore();
  }

  private drawMissionToast(ctx: CanvasRenderingContext2D) {
    const t = this.missionToast;
    if (!t) return;
    const w = this.pv.w;
    const k = t.t / 2.2;
    const slide = k < 0.1 ? 1 - k / 0.1 : k > 0.85 ? (k - 0.85) / 0.15 : 0;
    const bw = this.pv.width * 0.86;
    const bh = w * 1.15;
    const x = this.pv.x + (this.pv.width - bw) / 2;
    const y = this.pv.y + w * 0.4 - slide * w * 1.6;
    ctx.save();
    ctx.globalAlpha = 1 - Math.max(0, (k - 0.85) / 0.15);
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, w * 0.3);
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(120,60,20,0.3)';
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3;
    ctx.strokeStyle = t.color;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = t.color;
    this.fitFont(ctx, '★ ' + t.text, bw - bh * 0.6, w * 0.34, 900);
    ctx.fillText('★ ' + t.text, x + bw / 2, y + bh * 0.36);
    ctx.fillStyle = '#a0741a';
    ctx.font = `900 ${w * 0.26}px ${FONT}`;
    ctx.fillText(`+${t.reward} お米`, x + bw / 2, y + bh * 0.72);
    ctx.restore();
  }

  private fitFont(ctx: CanvasRenderingContext2D, text: string, maxW: number, size: number, weight: number) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    const tw = ctx.measureText(text).width;
    if (tw > maxW) ctx.font = `${weight} ${(size * maxW) / tw}px ${FONT}`;
  }

  /** 必殺ゲージ（盤面の左） */
  private drawGauge(ctx: CanvasRenderingContext2D) {
    const g = this.gaugeRect;
    const p = this.player;
    const k = Math.min(1, p.gauge / GAUGE_MAX);
    const full = k >= 1;
    const r = g.w / 2;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(g.x, g.y, g.w, g.h, r);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = full ? '#ff3fa4' : '#f0c9a8';
    ctx.stroke();
    if (k > 0) {
      const fh = Math.max(g.w, (g.h - 4) * k);
      ctx.beginPath();
      ctx.roundRect(g.x + 2, g.y + g.h - 2 - fh, g.w - 4, fh, r - 2);
      const grad = ctx.createLinearGradient(0, g.y + g.h, 0, g.y);
      grad.addColorStop(0, '#ff8a1f');
      grad.addColorStop(1, '#ff3fa4');
      ctx.fillStyle = grad;
      if (full) ctx.globalAlpha = 0.75 + 0.25 * Math.sin(this.time * 8);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // 縦書きラベル（「ー」は縦棒になるよう回転）
    ctx.fillStyle = full ? '#ffffff' : '#c0703f';
    ctx.font = `900 ${g.w * 0.58}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = full ? 'ひっさつ' : 'ひっさつゲージ';
    const step = g.w * 0.68;
    const sy = g.y + g.h / 2 - ((label.length - 1) * step) / 2;
    const ch = (t: string, cx: number, cy: number, stroke: boolean) => {
      ctx.save();
      ctx.translate(cx, cy);
      if (t === 'ー') ctx.rotate(Math.PI / 2);
      if (stroke) ctx.strokeText(t, 0, 0);
      else ctx.fillText(t, 0, 0);
      ctx.restore();
    };
    // オレンジのゲージの上でも読めるよう、白いふちどりを付ける
    ctx.strokeStyle = full ? '#c2185b' : '#ffffff';
    ctx.lineWidth = full ? 3 : 4;
    for (let i = 0; i < label.length; i++) ch(label[i], g.x + g.w / 2, sy + i * step, true);
    ctx.fillStyle = full ? '#ffffff' : '#7a3a12';
    for (let i = 0; i < label.length; i++) ch(label[i], g.x + g.w / 2, sy + i * step, false);
    if (full) {
      ctx.font = `800 ${g.w * 0.42}px ${FONT}`;
      ctx.fillStyle = '#ff3fa4';
      ctx.fillText('タップ', g.x + g.w / 2, g.y + g.h + g.w * 0.6);
    }
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
  }

  /** おじゃま予告（盤面の上） */
  private drawPending(ctx: CanvasRenderingContext2D, v: BoardView, n: number) {
    if (n <= 0) return;
    const w = v.w;
    const icons: number[] = [];
    let rest = n;
    const units = [30, 6, 1];
    while (rest > 0 && icons.length < 7) {
      const u = units.find((u) => rest >= u) ?? 1;
      icons.push(u);
      rest -= u;
    }
    let x = v.x + v.width / 2 - (icons.length * w * 0.5) / 2;
    const y = v.y - w * 0.62;
    for (const u of icons) {
      const s = u === 30 ? w * 0.6 : u === 6 ? w * 0.5 : w * 0.34;
      const sp = getSprite(u === 30 ? GARBAGE : GARBAGE, true, s, this.dpr);
      const yy = y + (w * 0.55 - s * SQ3);
      ctx.drawImage(sp.canvas, x + (w * 0.5 - s) / 2 - sp.pad, yy - sp.pad, sp.canvas.width / this.dpr, sp.canvas.height / this.dpr);
      if (u === 30) {
        ctx.fillStyle = '#ffd21a';
        ctx.beginPath();
        ctx.arc(x + w * 0.25, yy, w * 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
      x += w * 0.5;
    }
  }
}

