// おにぎり職人のアライグマ（Canvas で描くオリジナルキャラクター）
//
// ふだんは「つぎのつぎ」のおにぎりを、片手で下から支え、もう片方の手で上から
// 「ぎゅっ」と押して、くるっと回して…を一生懸命くり返している。
// ピースが出るたびに、握ったおにぎりを「つぎ」の枠へポンと置く。
// ときどき疲れて汗をふいたり、大技で喜んだり、ピンチであわてたりする。

export type RaccoonMood = 'knead' | 'toss' | 'tired' | 'cheer' | 'panic' | 'yawn';

import type { CharaLook } from '../meta/collection';

// 色は着がえ（コレクション）で変わる。描く直前に look から入れる
let FUR = '#a89f9b';
let FUR_LIGHT = '#c9c1bd';
let ARM = '#958b87'; // 腕は体より少し濃くして境目を見せる
let LINE = '#7c716d';
let MASK = '#4a3e3c';
let APRON = '#5b8fe0';
let MARK = '米';
let HAT: CharaLook['hat'] = 'hachimaki';

let defaultLook: CharaLook | null = null;
/** これから作るアライグマの見た目（null でいつもの） */
export function setDefaultLook(look: CharaLook | null) {
  defaultLook = look;
}
function applyLook(l: CharaLook | null) {
  FUR = l?.fur ?? '#a89f9b';
  FUR_LIGHT = l?.furLight ?? '#c9c1bd';
  ARM = l?.arm ?? '#958b87';
  LINE = l?.line ?? '#7c716d';
  MASK = l?.mask ?? '#4a3e3c';
  APRON = l?.apron ?? '#5b8fe0';
  MARK = l?.mark ?? '米';
  HAT = l?.hat ?? 'hachimaki';
}
const BELLY = '#f4eeea';
const INK = '#2b2224';
const PINK = '#ffb3c4';

/** にぎる周期（秒）：押す→ゆるめて回す */
const PRESS_CYCLE = 0.62;

interface Grain {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

export type HeldDrawer = (cx: number, cy: number, size: number, sx: number, sy: number, rot: number) => void;

export class Raccoon {
  mood: RaccoonMood = 'knead';
  private moodT = 0;
  private moodDur = 0;
  t = 0;
  private blinkT = 2;
  private tiredIn = 14 + Math.random() * 10;
  private kneadT = 0;
  private lastCycle = 0;
  private grains: Grain[] = [];
  private gyuT = 9;
  danger = 0;
  level = 1;
  look: CharaLook | null = defaultLook;

  /** 手に何か持っているか（投げた直後は空） */
  get handsFull() {
    return !(this.mood === 'toss' && this.moodT < this.moodDur * 0.55);
  }

  /** 投げの進み具合（0〜1）。toss 中でなければ 1 */
  get tossK() {
    return this.mood === 'toss' ? Math.min(1, this.moodT / this.moodDur) : 1;
  }

  private set(m: RaccoonMood, dur: number) {
    this.mood = m;
    this.moodT = 0;
    this.moodDur = dur;
  }

  toss() {
    this.set('toss', 0.5);
  }

  /** その気分のままにする（リザルト画面用） */
  hold(m: RaccoonMood) {
    this.set(m, 1e9);
  }

  cheer() {
    if (this.mood !== 'toss') this.set('cheer', 1.3);
  }

  /** にぎる速さ（気分で変わる） */
  private kneadSpeed() {
    switch (this.mood) {
      case 'knead':
        return 1;
      case 'panic':
        return 1.9;
      case 'tired':
        return 0.35;
      default:
        return 0;
    }
  }

  /** 押しこみの強さ 0〜1（周期の前半で素早く押して、後半でゆるめる） */
  private press() {
    const ph = (this.kneadT / PRESS_CYCLE) % 1;
    if (ph < 0.35) return Math.sin((ph / 0.35) * (Math.PI / 2)); // ぎゅっ
    if (ph < 0.5) return 1; // ためる
    return Math.max(0, 1 - (ph - 0.5) / 0.25); // ゆるめる
  }

  /** にぎっている途中の回転（押すたびに向きを変える） */
  private turn() {
    const cyc = Math.floor(this.kneadT / PRESS_CYCLE);
    const ph = (this.kneadT / PRESS_CYCLE) % 1;
    const dir = cyc % 2 === 0 ? 1 : -1;
    // 押している間は止まり、ゆるめた時にくるっと回す
    const k = ph < 0.6 ? 0 : (ph - 0.6) / 0.4;
    const ease = k * k * (3 - 2 * k);
    return dir * (0.22 - 0.44 * ease);
  }

  update(dt: number) {
    this.t += dt;
    this.moodT += dt;
    this.blinkT -= dt;
    if (this.blinkT < -0.13) this.blinkT = 2.5 + Math.random() * 3;
    if (this.mood !== 'knead' && this.mood !== 'panic' && this.moodT >= this.moodDur) this.mood = 'knead';
    if (this.mood === 'knead' || this.mood === 'panic') {
      if (this.danger > 0.45) this.mood = 'panic';
      else if (this.mood === 'panic') this.mood = 'knead';
    }
    if (this.mood === 'knead') {
      // レベルが上がるほど疲れやすい
      this.tiredIn -= dt * (1 + this.level * 0.08);
      if (this.tiredIn <= 0) {
        this.tiredIn = 16 + Math.random() * 14;
        if (Math.random() < 0.3) this.set('yawn', 1.8);
        else this.set('tired', 2.6);
      }
    }
    this.kneadT += dt * this.kneadSpeed();
    // 押しこんだ瞬間にごはん粒が飛ぶ＆「ぎゅっ」
    const cyc = Math.floor(this.kneadT / PRESS_CYCLE + 0.7);
    if (cyc !== this.lastCycle) {
      this.lastCycle = cyc;
      if (this.kneadSpeed() > 0.5) {
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
          this.grains.push({ x: (Math.random() - 0.5) * 16, y: -23, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40 - 10, life: 0 });
        }
        if (cyc % 2 === 0) this.gyuT = 0;
      }
    }
    this.gyuT += dt;
    for (const g of this.grains) {
      g.life += dt;
      g.vy += 160 * dt;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
    }
    this.grains = this.grains.filter((g) => g.life < 0.5);
  }

  /** 手の中心（ワールド座標）。x,y は足元の中心、s は身長 */
  handsPos(x: number, y: number, s: number) {
    const u = s / 100;
    const p = this.pose();
    return { x: x + p.bx * u, y: y + (p.by - 23) * u };
  }

  private pose() {
    const t = this.t;
    let bx = 0;
    let by = 0; // 体の上下（+で下）
    let tilt = 0;
    let arms: 'knead' | 'up' | 'wipe' | 'rest' = 'knead';
    const pr = this.press();
    switch (this.mood) {
      case 'knead':
        // 押すたびに体ごと少し沈んで前のめりに
        by = pr * 2.2;
        tilt = pr * 0.04;
        break;
      case 'toss': {
        const k = this.tossK;
        by = -Math.sin(k * Math.PI) * 8;
        arms = k < 0.7 ? 'up' : 'knead';
        break;
      }
      case 'tired':
        by = 3 + pr;
        tilt = Math.sin(t * 1.2) * 0.05 - 0.05;
        arms = this.moodT > 0.4 && this.moodT < 2.0 ? 'wipe' : 'knead';
        break;
      case 'yawn':
        by = 1.5;
        tilt = -0.05;
        arms = 'rest';
        break;
      case 'cheer':
        by = -Math.abs(Math.sin(this.moodT * 9)) * 9;
        arms = 'up';
        break;
      case 'panic':
        bx = Math.sin(t * 40) * 1.2;
        by = pr * 2;
        break;
    }
    return { bx, by, tilt, arms, pr };
  }

  draw(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, drawHeld?: HeldDrawer) {
    const u = s / 100;
    const p = this.pose();
    const closed = this.blinkT < 0;
    const effort = (this.mood === 'knead' || this.mood === 'panic') && p.pr > 0.8 && p.arms === 'knead';
    applyLook(this.look);
    ctx.save();
    ctx.translate(x + p.bx * u, y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 影
    ctx.fillStyle = 'rgba(90,50,30,0.14)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 24 * u, 4.5 * u, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, p.by * u);
    ctx.rotate(p.tilt);

    // しっぽ（ふわふわしましま）
    ctx.save();
    ctx.translate(15 * u, -12 * u);
    ctx.rotate(-1.0 + Math.sin(this.t * 2.6) * 0.2);
    const tailL = 30 * u;
    ctx.beginPath();
    ctx.ellipse(tailL / 2, 0, tailL / 2, 9.5 * u, 0, 0, Math.PI * 2);
    ctx.fillStyle = FUR;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = MASK;
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.ellipse((tailL * i) / 4 + 2 * u, 0, 2.6 * u, 11 * u, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.lineWidth = 1.4 * u;
    ctx.strokeStyle = LINE;
    ctx.stroke();
    ctx.restore();

    // 足（ピンクの肉球）
    for (const sx of [-1, 1]) {
      ctx.fillStyle = MASK;
      ctx.beginPath();
      ctx.ellipse(sx * 9 * u, -3 * u, 7 * u, 4.2 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PINK;
      ctx.beginPath();
      ctx.ellipse(sx * 9 * u, -3 * u, 3 * u, 2 * u, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 体（ちびキャラなので小さめ）
    ctx.beginPath();
    ctx.ellipse(0, -22 * u, 20 * u, 20 * u, 0, 0, Math.PI * 2);
    ctx.fillStyle = FUR;
    ctx.fill();
    ctx.lineWidth = 1.4 * u;
    ctx.strokeStyle = LINE;
    ctx.stroke();
    // 前かけ
    ctx.beginPath();
    ctx.moveTo(-13 * u, -28 * u);
    ctx.quadraticCurveTo(0, -31 * u, 13 * u, -28 * u);
    ctx.lineTo(11 * u, -8 * u);
    ctx.quadraticCurveTo(0, -4 * u, -11 * u, -8 * u);
    ctx.closePath();
    ctx.fillStyle = APRON;
    ctx.fill();
    const lightApron = APRON === '#f2f2f2';
    if (lightApron) {
      ctx.lineWidth = 1 * u;
      ctx.strokeStyle = '#c9c9c9';
      ctx.stroke();
    }
    ctx.fillStyle = lightApron ? '#ef3b55' : '#ffffff';
    ctx.font = `900 ${8 * u}px "M PLUS Rounded 1c", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(MARK, 0, -16 * u);

    // 頭（大きめ・まんまる）
    const hy = -65 * u + p.pr * 1.5 * u;
    ctx.save();
    ctx.translate(0, hy);
    if (this.mood === 'tired') ctx.rotate(Math.sin(this.t * 1.3) * 0.08);
    if (this.mood === 'yawn') ctx.rotate(-0.12);
    if (effort) ctx.rotate(Math.sin(this.t * 30) * 0.015);
    // 耳（内側ピンク）
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(sx * 21 * u, -21 * u, 8.5 * u, 9.5 * u, sx * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = FUR;
      ctx.fill();
      ctx.lineWidth = 1.4 * u;
      ctx.strokeStyle = LINE;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(sx * 21 * u, -20 * u, 4.5 * u, 5.5 * u, sx * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = PINK;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, 28 * u, 23 * u, 0, 0, Math.PI * 2);
    ctx.fillStyle = FUR;
    ctx.fill();
    ctx.lineWidth = 1.4 * u;
    ctx.strokeStyle = LINE;
    ctx.stroke();
    // おでこの白い模様
    ctx.fillStyle = FUR_LIGHT;
    ctx.beginPath();
    ctx.ellipse(0, -9 * u, 6 * u, 9 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    if (HAT === 'hachimaki') this.hachimaki(ctx, u);
    // 目のまわりのマスク（丸くやわらかく）
    ctx.fillStyle = MASK;
    for (const sx of [-1, 1]) {
      ctx.save();
      ctx.translate(sx * 11 * u, 2 * u);
      ctx.rotate(sx * 0.25);
      ctx.beginPath();
      ctx.ellipse(0, 0, 10 * u, 8 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // 口まわり（白）
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, 13 * u, 11 * u, 8 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    // 目
    this.eyes(ctx, u, closed, effort);
    // 鼻（つやつや）
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(0, 9 * u, 3.4 * u, 2.5 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.ellipse(-1 * u, 8.2 * u, 1.1 * u, 0.7 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    // 口
    this.mouth(ctx, u, effort);
    if (HAT !== 'hachimaki') this.hat(ctx, u);
    // ほっぺ（大きめピンク）
    ctx.fillStyle = 'rgba(255,130,160,0.5)';
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(sx * 20 * u, 13 * u, 5.5 * u, 3.5 * u, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // 汗
    if (this.mood === 'tired' || this.mood === 'panic') {
      const k = (this.t * (this.mood === 'panic' ? 2.5 : 1)) % 1;
      this.drop(ctx, -28 * u, -6 * u + k * 10 * u, u, 1 - k);
      if (this.mood === 'panic') this.drop(ctx, 29 * u, -2 * u + ((k + 0.5) % 1) * 10 * u, u, 1 - ((k + 0.5) % 1));
    }
    // がんばりマーク（押している時のピクピク）
    if (effort) {
      ctx.strokeStyle = '#ff7a59';
      ctx.lineWidth = 1.6 * u;
      for (const [ax, ay, ang] of [
        [-30, -18, -2.4],
        [30, -18, -0.7],
      ]) {
        for (let i = -1; i <= 1; i++) {
          const a = ang + i * 0.35;
          ctx.beginPath();
          ctx.moveTo(ax * u + Math.cos(a) * 3 * u, ay * u + Math.sin(a) * 3 * u);
          ctx.lineTo(ax * u + Math.cos(a) * 7 * u, ay * u + Math.sin(a) * 7 * u);
          ctx.stroke();
        }
      }
    }
    ctx.restore();

    // 手と持っているおにぎり
    const hold = { x: 0, y: -23 * u };
    const pr = p.arms === 'knead' ? p.pr : 0;
    const rot = p.arms === 'knead' ? this.turn() : 0;
    const squX = 1 + 0.17 * pr;
    const squY = 1 - 0.2 * pr;
    const size = 25 * u;
    const showHeld = drawHeld && this.handsFull && p.arms !== 'up';
    const pop = this.mood === 'toss' ? Math.min(1, (this.tossK - 0.7) / 0.25) : 1;

    // 腕のつけね
    const sh = -32 * u; // 腕のつけねは体の輪郭の内側に置く（肩が出っ張らないように）
    let hL: [number, number];
    let hR: [number, number];
    if (p.arms === 'up') {
      hL = [-16 * u, -66 * u];
      hR = [16 * u, -66 * u];
    } else if (p.arms === 'wipe') {
      const w = Math.sin(this.moodT * 9) * 4 * u;
      hL = [-3 * u, hold.y + size * 0.42];
      hR = [12 * u + w, -76 * u];
    } else if (p.arms === 'rest') {
      hL = [-8 * u, hold.y + size * 0.42];
      hR = [8 * u, hold.y + size * 0.42];
    } else {
      // 左手は下から支え、右手は上から押す
      hL = [-3 * u, hold.y + size * 0.4 * squY];
      hR = [4 * u + rot * 10 * u, hold.y - size * 0.6 * squY - (1 - pr) * 5 * u];
    }

    // 支える腕（おにぎりの奥）
    this.arm(ctx, u, -11 * u, sh, -15 * u, (sh + hL[1]) / 2, hL[0], hL[1]);
    this.paw(ctx, hL[0], hL[1], u, true);

    if (showHeld && pop > 0) {
      drawHeld!(hold.x, hold.y, size * (0.6 + 0.4 * pop), squX, squY, rot);
    }

    // 押す腕（おにぎりの手前）
    this.arm(ctx, u, 11 * u, sh, 13 * u, (sh + hR[1]) / 2, hR[0], hR[1]);
    this.paw(ctx, hR[0], hR[1], u, false);

    // ごはん粒
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(120,90,70,0.4)';
    ctx.lineWidth = 0.6 * u;
    for (const g of this.grains) {
      ctx.globalAlpha = 1 - g.life / 0.5;
      ctx.beginPath();
      ctx.ellipse(g.x * u, g.y * u, 1.6 * u, 1 * u, g.life * 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // キラキラ（よろこび）
    if (this.mood === 'cheer') {
      ctx.fillStyle = '#ffd21a';
      for (let i = 0; i < 3; i++) {
        const a = this.moodT * 4 + (i * Math.PI * 2) / 3;
        this.star(ctx, Math.cos(a) * 34 * u, -66 * u + Math.sin(a) * 24 * u, 4.5 * u);
      }
    }
    ctx.restore();

    // 「ぎゅっ」
    if (this.gyuT < 0.45 && (this.mood === 'knead' || this.mood === 'panic')) {
      const k = this.gyuT / 0.45;
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.font = `900 ${9 * u * (1 + k * 0.2)}px "M PLUS Rounded 1c", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.fillStyle = '#ff7a3a';
      const gx = x + 33 * u;
      const gy = y + (p.by - 22 - k * 8) * u;
      ctx.strokeText('ぎゅっ', gx, gy);
      ctx.fillText('ぎゅっ', gx, gy);
      ctx.restore();
    }

    // 吹き出し
    const bubble = this.bubbleText();
    if (bubble) {
      const bx = x + 24 * u;
      const by = y + (p.by - 100) * u;
      ctx.save();
      ctx.font = `800 ${11 * u}px "M PLUS Rounded 1c", sans-serif`;
      const tw = ctx.measureText(bubble).width;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.strokeStyle = '#e2b99a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx - tw / 2 - 5 * u, by - 9 * u, tw + 10 * u, 17 * u, 8 * u);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7a4a2a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bubble, bx, by);
      ctx.restore();
    }
  }

  /** はちまき（いつもの） */
  private hachimaki(ctx: CanvasRenderingContext2D, u: number) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, -15 * u, 28 * u, 5 * u, 0, Math.PI, 0);
    ctx.lineTo(28 * u, -12 * u);
    ctx.ellipse(0, -12 * u, 28 * u, 4 * u, 0, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ef5a6f';
    ctx.lineWidth = 1.5 * u;
    ctx.beginPath();
    ctx.ellipse(0, -13.5 * u, 28 * u, 4.5 * u, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    const flap = Math.sin(this.t * 6) * 2 * u;
    ctx.beginPath();
    ctx.ellipse(28 * u, -15 * u, 4 * u, 3 * u, 0, 0, Math.PI * 2);
    ctx.moveTo(30 * u, -15 * u);
    ctx.lineTo(39 * u, -21 * u + flap);
    ctx.lineTo(37 * u, -12 * u + flap);
    ctx.closePath();
    ctx.fill();
  }

  /** 着がえの帽子・かざり（頭の中心が原点） */
  private hat(ctx: CanvasRenderingContext2D, u: number) {
    ctx.save();
    ctx.lineWidth = 1.3 * u;
    switch (HAT) {
      case 'chef': {
        // コック帽：ふくらんだ上と、帯
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#c9c9c9';
        ctx.beginPath();
        ctx.arc(-11 * u, -33 * u, 10 * u, 0, Math.PI * 2);
        ctx.arc(0, -38 * u, 12 * u, 0, Math.PI * 2);
        ctx.arc(11 * u, -33 * u, 10 * u, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-11 * u, -33 * u, 10 * u, Math.PI * 0.75, Math.PI * 1.6);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -38 * u, 12 * u, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(11 * u, -33 * u, 10 * u, Math.PI * 1.4, Math.PI * 0.25);
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(-17 * u, -27 * u, 34 * u, 10 * u, 3 * u);
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'leaf': {
        // 頭の上に葉っぱ一枚
        ctx.translate(2 * u, -24 * u);
        ctx.rotate(-0.35 + Math.sin(this.t * 2) * 0.06);
        ctx.fillStyle = '#5cbf5a';
        ctx.strokeStyle = '#2f7d33';
        ctx.beginPath();
        ctx.moveTo(0, 2 * u);
        ctx.quadraticCurveTo(-11 * u, -8 * u, 0, -20 * u);
        ctx.quadraticCurveTo(11 * u, -8 * u, 0, 2 * u);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, 4 * u);
        ctx.lineTo(0, -16 * u);
        ctx.stroke();
        break;
      }
      case 'beanie': {
        // ニット帽：しましまと、ぼんぼり
        ctx.fillStyle = '#ef5a6f';
        ctx.strokeStyle = '#b8344a';
        ctx.beginPath();
        ctx.ellipse(0, -14 * u, 26 * u, 15 * u, 0, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(-27 * u, -17 * u, 54 * u, 8 * u, 4 * u);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -31 * u, 6 * u, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'flower': {
        // はちまきの上に、さくらの花
        this.hachimaki(ctx, u);
        ctx.translate(-17 * u, -20 * u);
        ctx.fillStyle = '#ffb3cf';
        ctx.strokeStyle = '#e57aa0';
        for (let i = 0; i < 5; i++) {
          ctx.save();
          ctx.rotate((i * Math.PI * 2) / 5 + Math.sin(this.t * 1.5) * 0.05);
          ctx.beginPath();
          ctx.ellipse(0, -5 * u, 3.4 * u, 5 * u, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        ctx.fillStyle = '#ffd21a';
        ctx.beginPath();
        ctx.arc(0, 0, 2.4 * u, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'crown': {
        // 金のおうかん
        ctx.fillStyle = '#ffcf2e';
        ctx.strokeStyle = '#b8860b';
        ctx.beginPath();
        ctx.moveTo(-15 * u, -18 * u);
        ctx.lineTo(-17 * u, -36 * u);
        ctx.lineTo(-8 * u, -27 * u);
        ctx.lineTo(0, -40 * u);
        ctx.lineTo(8 * u, -27 * u);
        ctx.lineTo(17 * u, -36 * u);
        ctx.lineTo(15 * u, -18 * u);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ef3b55';
        for (const [cx, cy] of [
          [0, -24],
          [-9, -22],
          [9, -22],
        ]) {
          ctx.beginPath();
          ctx.arc(cx * u, cy * u, 2.2 * u, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
    }
    ctx.restore();
  }

  /** 腕：体より少し濃い色＋輪郭線で、体と重なっても形が分かるように */
  private arm(ctx: CanvasRenderingContext2D, u: number, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number) {
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, x1, y1);
    };
    ctx.lineCap = 'round';
    path();
    ctx.lineWidth = 7.5 * u + 2.6 * u;
    ctx.strokeStyle = LINE;
    ctx.stroke();
    path();
    ctx.lineWidth = 7.5 * u;
    ctx.strokeStyle = ARM;
    ctx.stroke();
    // 腕のつや
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.translate(-1 * u, -1 * u);
    path();
    ctx.lineWidth = 2.2 * u;
    ctx.strokeStyle = FUR_LIGHT;
    ctx.stroke();
    ctx.restore();
  }

  private paw(ctx: CanvasRenderingContext2D, x: number, y: number, u: number, under: boolean) {
    ctx.fillStyle = MASK;
    ctx.beginPath();
    ctx.ellipse(x, y, 5.5 * u, 4.6 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    // ちいさな指
    ctx.fillStyle = '#5a4c49';
    for (const dx of [-3, 0, 3]) {
      ctx.beginPath();
      ctx.arc(x + dx * u, y + (under ? -3.4 : 3.4) * u, 1.6 * u, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private bubbleText(): string | null {
    switch (this.mood) {
      case 'tired':
        return this.moodT > 0.3 ? 'ふぅ…' : null;
      case 'yawn':
        return this.moodT > 0.4 ? 'ふぁ〜' : null;
      case 'cheer':
        return 'やった！';
      case 'panic':
        return Math.floor(this.t * 2) % 2 ? 'あわわ' : null;
    }
    return null;
  }

  private eyes(ctx: CanvasRenderingContext2D, u: number, closed: boolean, effort: boolean) {
    ctx.strokeStyle = '#ffffff';
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 2.2 * u;
    for (const sx of [-1, 1]) {
      const ex = sx * 11 * u;
      const ey = 2 * u;
      if (effort) {
        // ＞＜ のがんばり目
        ctx.beginPath();
        // 左目は「＞」、右目は「＜」（どちらも内側＝顔の中心を向く）
        ctx.moveTo(ex + sx * 3.5 * u, ey - 3 * u);
        ctx.lineTo(ex - sx * 2.5 * u, ey);
        ctx.lineTo(ex + sx * 3.5 * u, ey + 3 * u);
        ctx.stroke();
      } else if (this.mood === 'cheer') {
        ctx.beginPath();
        ctx.arc(ex, ey + 2 * u, 3.8 * u, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      } else if (this.mood === 'tired' || this.mood === 'yawn' || closed) {
        ctx.beginPath();
        ctx.arc(ex, ey - 1 * u, 3.8 * u, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      } else if (this.mood === 'panic') {
        ctx.beginPath();
        ctx.arc(ex, ey, 5 * u, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(ex, ey, 1.8 * u, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
      } else {
        // シンプルな丸い目（白いふち＋黒目＋小さな光）
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex, ey, 3.6 * u, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(ex, ey + 0.3 * u, 2.6 * u, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex + 0.9 * u, ey - 0.8 * u, 0.9 * u, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private mouth(ctx: CanvasRenderingContext2D, u: number, effort: boolean) {
    ctx.strokeStyle = INK;
    ctx.fillStyle = '#e0607a';
    ctx.lineWidth = 1.4 * u;
    const my = 13 * u;
    if (effort) {
      // むむっと結んだ口
      ctx.beginPath();
      ctx.moveTo(-3 * u, my);
      ctx.quadraticCurveTo(0, my - 1.6 * u, 3 * u, my);
      ctx.stroke();
      return;
    }
    switch (this.mood) {
      case 'cheer':
      case 'toss':
        ctx.beginPath();
        ctx.arc(0, my - 1 * u, 4.2 * u, 0, Math.PI);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        return;
      case 'yawn': {
        const o = Math.min(1, this.moodT / 0.6) * (this.moodT > 1.4 ? Math.max(0, 1 - (this.moodT - 1.4) / 0.4) : 1);
        ctx.beginPath();
        ctx.ellipse(0, my + 1 * u, 3.2 * u, 1 * u + 3.8 * u * o, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        return;
      }
      case 'panic':
        ctx.beginPath();
        ctx.moveTo(-5 * u, my);
        for (let i = 1; i <= 4; i++) ctx.lineTo(-5 * u + i * 2.5 * u, my + (i % 2 ? -1.4 : 1.4) * u);
        ctx.stroke();
        return;
      case 'tired':
        ctx.beginPath();
        ctx.moveTo(-3 * u, my);
        ctx.quadraticCurveTo(0, my - 1.5 * u, 3 * u, my);
        ctx.stroke();
        return;
      default:
        // ω 口
        ctx.beginPath();
        ctx.arc(-2 * u, my - 1.2 * u, 2 * u, 0.1, Math.PI - 0.1);
        ctx.arc(2 * u, my - 1.2 * u, 2 * u, 0.1, Math.PI - 0.1);
        ctx.stroke();
    }
  }

  private drop(ctx: CanvasRenderingContext2D, x: number, y: number, u: number, alpha: number) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = '#7cc4ff';
    ctx.beginPath();
    ctx.moveTo(x, y - 4 * u);
    ctx.quadraticCurveTo(x + 3 * u, y, x, y + 2.5 * u);
    ctx.quadraticCurveTo(x - 3 * u, y, x, y - 4 * u);
    ctx.fill();
    ctx.restore();
  }

  private star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const rr = i % 2 ? r * 0.45 : r;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }
}
