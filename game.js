(function () {
'use strict';

const P = window.PoolPhysics;
const W = P.W, H = P.H, R = P.R, D = P.D;
const RAIL = 9;

const COLORS = {
  1: '#f2c400', 2: '#1f57c3', 3: '#d92121', 4: '#7b2fa8', 5: '#ef7f1a',
  6: '#0f7a45', 7: '#8e1b1b', 8: '#15171a',
  9: '#f2c400', 10: '#1f57c3', 11: '#d92121', 12: '#7b2fa8', 13: '#ef7f1a',
  14: '#0f7a45', 15: '#8e1b1b'
};

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
const board = document.getElementById('board');
const tableCv = document.createElement('canvas');

const view = { scale: 1, cx: 0, cy: 0, rot: 0, dpr: 1, w: 1, h: 1 };

const S = {
  mode: 'ai',
  phase: 'menu',
  turn: 0,
  groups: [null, null],
  open: true,
  world: null,
  aim: 0,
  power: 0.55,
  spin: { x: 0, y: 0 },
  shots: 0,
  aiTimer: null,
  cueHitAt: 0,
  cuePull: 0,
  sound: true,
  lastPotted: []
};

/* ---------------- colours ---------------- */
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
  else { r *= (1 + f); g *= (1 + f); b *= (1 + f); }
  return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
}

/* ---------------- ball sprites ---------------- */
const sprites = {};
const shadowSprite = (function () {
  const s = 64, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  rg.addColorStop(0, 'rgba(0,0,0,0.55)');
  rg.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, s, s);
  return c;
})();

function ballSprite(num) {
  if (sprites[num]) return sprites[num];
  const SZ = 128, r = 58, cx = SZ / 2, cy = SZ / 2;
  const c = document.createElement('canvas');
  c.width = c.height = SZ;
  const g = c.getContext('2d');
  const base = num === 0 ? '#f6f8fa' : COLORS[num];
  const stripe = num >= 9;

  g.save();
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();

  const body = g.createRadialGradient(cx - r * 0.35, cy - r * 0.42, r * 0.08, cx, cy, r * 1.05);
  if (stripe) {
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.55, '#eef2f6');
    body.addColorStop(1, '#b9c3cc');
  } else {
    body.addColorStop(0, shade(base, 0.45));
    body.addColorStop(0.5, base);
    body.addColorStop(1, shade(base, -0.45));
  }
  g.fillStyle = body;
  g.fillRect(0, 0, SZ, SZ);

  if (stripe) {
    const band = g.createLinearGradient(0, cy - r * 0.52, 0, cy + r * 0.52);
    band.addColorStop(0, shade(base, -0.18));
    band.addColorStop(0.42, shade(base, 0.16));
    band.addColorStop(1, shade(base, -0.34));
    g.fillStyle = band;
    g.fillRect(cx - r, cy - r * 0.52, r * 2, r * 1.04);
  }

  const sh = g.createRadialGradient(cx - r * 0.34, cy - r * 0.40, r * 0.05, cx - r * 0.05, cy - r * 0.02, r * 1.02);
  sh.addColorStop(0, 'rgba(255,255,255,0.55)');
  sh.addColorStop(0.30, 'rgba(255,255,255,0.04)');
  sh.addColorStop(0.70, 'rgba(0,0,0,0.14)');
  sh.addColorStop(1, 'rgba(0,0,0,0.55)');
  g.fillStyle = sh;
  g.fillRect(0, 0, SZ, SZ);
  g.restore();

  if (num > 0) {
    g.beginPath(); g.arc(cx, cy, r * 0.395, 0, Math.PI * 2);
    g.fillStyle = '#fbfcfd'; g.fill();
    g.fillStyle = '#0e1216';
    g.font = '700 ' + Math.round(r * 0.5) + 'px system-ui, Segoe UI, Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(num), cx, cy + r * 0.02);
  } else {
    g.beginPath(); g.arc(cx - r * 0.30, cy - r * 0.36, r * 0.13, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.fill();
  }

  const spec = g.createRadialGradient(cx - r * 0.34, cy - r * 0.42, 0, cx - r * 0.34, cy - r * 0.42, r * 0.5);
  spec.addColorStop(0, 'rgba(255,255,255,0.55)');
  spec.addColorStop(1, 'rgba(255,255,255,0)');
  g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
  g.fillStyle = spec; g.fillRect(0, 0, SZ, SZ);

  sprites[num] = c;
  return c;
}

/* ---------------- table ---------------- */
function applyWorld(g) {
  g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  g.translate(view.cx, view.cy);
  g.rotate(view.rot);
  g.scale(view.scale, view.scale);
  g.translate(-W / 2, -H / 2);
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

const noiseTile = (function () {
  const s = 16, c = document.createElement('canvas');
  c.width = c.height = s;
  const gg = c.getContext('2d');
  const id = gg.createImageData(s, s);
  for (let i = 0; i < id.data.length; i += 4) {
    const v = 120 + Math.random() * 135;
    id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
    id.data[i + 3] = 26;
  }
  gg.putImageData(id, 0, 0);
  return c;
})();

const MOUTH = { c: 8.2, s: 6.0 };

function cushionSegments(horizontal) {
  const L = horizontal ? W : H;
  return [[MOUTH.c, L / 2 - MOUTH.s], [L / 2 + MOUTH.s, L - MOUTH.c]];
}

function cushionPoly(g, x0, x1, side) {
  const TH = 3.6;          // cushion thickness
  const j0 = 1.9, j1 = 1.9; // jaw inset at the pocket ends
  let pts;
  if (side === 'top') pts = [[x0, -TH], [x1, -TH], [x1 - j1, 0], [x0 + j0, 0]];
  else if (side === 'bottom') pts = [[x0, H + TH], [x1, H + TH], [x1 - j1, H], [x0 + j0, H]];
  else if (side === 'left') pts = [[-TH, x0], [-TH, x1], [0, x1 - j1], [0, x0 + j0]];
  else pts = [[W + TH, x0], [W + TH, x1], [W, x1 - j1], [W, x0 + j0]];

  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();

  let grad;
  if (side === 'top') grad = g.createLinearGradient(0, -TH, 0, 0);
  else if (side === 'bottom') grad = g.createLinearGradient(0, H + TH, 0, H);
  else if (side === 'left') grad = g.createLinearGradient(-TH, 0, 0, 0);
  else grad = g.createLinearGradient(W + TH, 0, W, 0);
  grad.addColorStop(0, '#03231a');
  grad.addColorStop(0.45, '#0a4630');
  grad.addColorStop(1, '#126b49');
  g.fillStyle = grad;
  g.fill();

  // bevel highlight along the playing face
  g.strokeStyle = 'rgba(180,255,220,0.16)';
  g.lineWidth = 0.35;
  g.beginPath();
  if (side === 'top') { g.moveTo(x0 + j0, 0); g.lineTo(x1 - j1, 0); }
  else if (side === 'bottom') { g.moveTo(x0 + j0, H); g.lineTo(x1 - j1, H); }
  else if (side === 'left') { g.moveTo(0, x0 + j0); g.lineTo(0, x1 - j1); }
  else { g.moveTo(W, x0 + j0); g.lineTo(W, x1 - j1); }
  g.stroke();

  g.strokeStyle = 'rgba(0,0,0,0.5)';
  g.lineWidth = 0.3;
  g.stroke();
}

function pocketArt(g, p) {
  const rr = p.corner ? 5.9 : 5.5;
  // recessed shadow around the hole
  const halo = g.createRadialGradient(p.x, p.y, rr * 0.75, p.x, p.y, rr * 1.85);
  halo.addColorStop(0, 'rgba(0,0,0,0.65)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = halo;
  g.beginPath(); g.arc(p.x, p.y, rr * 1.85, 0, Math.PI * 2); g.fill();

  // the hole
  const hole = g.createRadialGradient(p.x - rr * 0.25, p.y - rr * 0.3, rr * 0.1, p.x, p.y, rr);
  hole.addColorStop(0, '#0a0d10');
  hole.addColorStop(0.55, '#04070a');
  hole.addColorStop(1, '#000000');
  g.fillStyle = hole;
  g.beginPath(); g.arc(p.x, p.y, rr, 0, Math.PI * 2); g.fill();

  // leather rim
  g.strokeStyle = 'rgba(120,95,70,0.45)';
  g.lineWidth = 0.55;
  g.beginPath(); g.arc(p.x, p.y, rr * 0.98, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.07)';
  g.lineWidth = 0.3;
  g.beginPath(); g.arc(p.x, p.y, rr * 1.1, 0, Math.PI * 2); g.stroke();
}

function buildTable() {
  tableCv.width = cv.width;
  tableCv.height = cv.height;
  const g = tableCv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, tableCv.width, tableCv.height);
  applyWorld(g);

  const FR = RAIL;

  // ---------- wooden frame ----------
  roundRect(g, -FR, -FR, W + FR * 2, H + FR * 2, 9);
  const wood = g.createLinearGradient(-FR, -FR, W + FR, H + FR);
  wood.addColorStop(0, '#5c3b23');
  wood.addColorStop(0.22, '#33200f');
  wood.addColorStop(0.48, '#4a2d17');
  wood.addColorStop(0.72, '#291809');
  wood.addColorStop(1, '#150c05');
  g.fillStyle = wood;
  g.fill();

  // frame top edge light
  g.save();
  roundRect(g, -FR, -FR, W + FR * 2, H + FR * 2, 9);
  g.clip();
  g.strokeStyle = 'rgba(255,214,170,0.16)';
  g.lineWidth = 1.1;
  g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.6)';
  g.lineWidth = 0.5;
  roundRect(g, -FR + 0.6, -FR + 0.6, W + FR * 2 - 1.2, H + FR * 2 - 1.2, 8.4);
  g.stroke();
  g.restore();

  // ---------- felt ----------
  g.save();
  g.beginPath(); g.rect(0, 0, W, H); g.clip();
  const felt = g.createRadialGradient(W * 0.42, H * 0.38, 10, W * 0.5, H * 0.5, W * 0.72);
  felt.addColorStop(0, '#1a7a55');
  felt.addColorStop(0.45, '#126245');
  felt.addColorStop(0.78, '#0c4c35');
  felt.addColorStop(1, '#073024');
  g.fillStyle = felt;
  g.fillRect(0, 0, W, H);

  // cloth texture
  g.globalAlpha = 0.5;
  g.globalCompositeOperation = 'overlay';
  g.fillStyle = g.createPattern(noiseTile, 'repeat');
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;

  // head string + foot spot
  g.strokeStyle = 'rgba(255,255,255,0.075)';
  g.lineWidth = 0.3;
  g.beginPath(); g.moveTo(W * 0.25, 0); g.lineTo(W * 0.25, H); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.16)';
  g.beginPath(); g.arc(W * 0.75, H / 2, 0.45, 0, Math.PI * 2); g.fill();

  // inner shadow from the rails onto the cloth
  g.shadowColor = 'rgba(0,0,0,0.55)';
  g.shadowBlur = 7;
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  g.lineWidth = 7;
  g.strokeRect(-3.5, -3.5, W + 7, H + 7);
  g.shadowBlur = 0;
  g.restore();

  // ---------- cushions ----------
  const hs = cushionSegments(true);
  cushionPoly(g, hs[0][0], hs[0][1], 'top');
  cushionPoly(g, hs[1][0], hs[1][1], 'top');
  cushionPoly(g, hs[0][0], hs[0][1], 'bottom');
  cushionPoly(g, hs[1][0], hs[1][1], 'bottom');
  const vs = cushionSegments(false);
  cushionPoly(g, vs[0][0], vs[0][1], 'left');
  cushionPoly(g, vs[0][0], vs[0][1], 'right');

  // ---------- pockets ----------
  for (let i = 0; i < P.POCKETS.length; i++) pocketArt(g, P.POCKETS[i]);

  // ---------- rail diamonds ----------
  g.fillStyle = 'rgba(255,240,214,0.62)';
  for (let i = 1; i <= 7; i++) {
    if (i === 4) continue;
    const x = (W / 8) * i;
    g.beginPath(); g.arc(x, -RAIL / 2, 0.5, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(x, H + RAIL / 2, 0.5, 0, Math.PI * 2); g.fill();
  }
  for (let i = 1; i <= 3; i++) {
    const y = (H / 4) * i;
    g.beginPath(); g.arc(-RAIL / 2, y, 0.5, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(W + RAIL / 2, y, 0.5, 0, Math.PI * 2); g.fill();
  }
}

/* ---------------- layout ---------------- */
function layout() {
  const rect = board.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  cv.style.width = w + 'px';
  cv.style.height = h + 'px';

  const rot = h > w ? -Math.PI / 2 : 0;
  const TW = W + RAIL * 2, TH = H + RAIL * 2;
  const pad = 8;
  const availW = w - pad * 2, availH = h - pad * 2;
  const scale = rot
    ? Math.min(availW / TH, availH / TW)
    : Math.min(availW / TW, availH / TH);

  view.scale = scale;
  view.cx = w / 2;
  view.cy = h / 2;
  view.rot = rot;
  view.dpr = dpr;
  view.w = w;
  view.h = h;
  buildTable();
}

function toWorld(clientX, clientY) {
  const rect = cv.getBoundingClientRect();
  const sx = clientX - rect.left - view.cx;
  const sy = clientY - rect.top - view.cy;
  const c = Math.cos(-view.rot), s = Math.sin(-view.rot);
  const rx = sx * c - sy * s;
  const ry = sx * s + sy * c;
  return { x: rx / view.scale + W / 2, y: ry / view.scale + H / 2 };
}

/* ---------------- drawing ---------------- */
function dashLine(g, x1, y1, x2, y2, on, off, width, color) {
  g.save();
  g.setLineDash([on, off]);
  g.lineWidth = width;
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
  g.restore();
}

function wallDist(px, py, dx, dy) {
  let t = 1e9;
  if (dx > 1e-6) t = Math.min(t, (W - R - px) / dx);
  if (dx < -1e-6) t = Math.min(t, (R - px) / dx);
  if (dy > 1e-6) t = Math.min(t, (H - R - py) / dy);
  if (dy < -1e-6) t = Math.min(t, (R - py) / dy);
  return t;
}

function drawBalls() {
  const balls = S.world.balls;
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (!b.active) continue;
    ctx.drawImage(shadowSprite, b.x - R * 1.45 + 0.7, b.y - R * 1.45 + 1.15, R * 2.9, R * 2.9);
  }
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (!b.active) continue;
    if (b === dragCue && S.phase === 'inhand') continue;
    ctx.drawImage(ballSprite(b.num), b.x - R, b.y - R, D, D);
  }
  if (S.phase === 'inhand' && dragCue) {
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.drawImage(ballSprite(0), dragCue.x - R, dragCue.y - R, D, D);
    ctx.restore();
  }
}

function drawAim() {
  const cue = P.cueBall(S.world);
  if (!cue.active) return;
  const dir = { x: Math.cos(S.aim), y: Math.sin(S.aim) };
  const hit = P.raycast(S.world.balls, cue, dir, 0);
  const t = Math.min(hit.t, hit.wallT);

  if (hit.ball && hit.t <= hit.wallT) {
    const gx = cue.x + dir.x * hit.t;
    const gy = cue.y + dir.y * hit.t;
    const sp = Math.hypot(cue.x - gx, cue.y - gy);
    const fade = Math.max(0.12, 1 - sp / 190);
    dashLine(ctx, cue.x, cue.y, gx, gy, 2.1, 2.6, 0.42, 'rgba(255,255,255,' + (0.30 + 0.55 * fade) + ')');

    // ghost ball
    ctx.beginPath();
    ctx.arc(gx, gy, R, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 0.34;
    ctx.stroke();

    // object ball path
    const ox = hit.ball.x - gx, oy = hit.ball.y - gy;
    const ol = Math.hypot(ox, oy) || 1;
    const odx = ox / ol, ody = oy / ol;
    const olen = Math.min(60, wallDist(hit.ball.x, hit.ball.y, odx, ody));
    dashLine(ctx, hit.ball.x, hit.ball.y, hit.ball.x + odx * olen, hit.ball.y + ody * olen, 2.6, 2.2, 0.44, 'rgba(255,214,90,0.85)');
    ctx.beginPath();
    ctx.arc(hit.ball.x + odx * olen, hit.ball.y + ody * olen, 0.42, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,214,90,0.9)';
    ctx.fill();

    // cue ball path after contact (tangent)
    const dot = dir.x * odx + dir.y * ody;
    let tx = dir.x - odx * dot, ty = dir.y - ody * dot;
    const tl = Math.hypot(tx, ty);
    if (tl > 0.02) {
      tx /= tl; ty /= tl;
      const clen = Math.min(24, wallDist(cue.x, cue.y, tx, ty));
      dashLine(ctx, gx, gy, gx + tx * clen, gy + ty * clen, 1.4, 2.4, 0.3, 'rgba(255,255,255,0.38)');
    }
  } else {
    const wx = cue.x + dir.x * t, wy = cue.y + dir.y * t;
    dashLine(ctx, cue.x, cue.y, wx, wy, 2.1, 2.6, 0.42, 'rgba(255,255,255,0.55)');
    // one cushion reflection
    let nx = dir.x, ny = dir.y;
    if (hit.wall === 'left' || hit.wall === 'right') nx = -nx;
    if (hit.wall === 'top' || hit.wall === 'bottom') ny = -ny;
    const t2 = Math.min(46, wallDist(wx + nx * 0.01, wy + ny * 0.01, nx, ny));
    dashLine(ctx, wx, wy, wx + nx * t2, wy + ny * t2, 1.6, 3.2, 0.3, 'rgba(255,255,255,0.22)');
  }
}

function drawCue() {
  const cue = P.cueBall(S.world);
  if (!cue.active) return;
  let pull = 2.4 + S.power * 11;
  const since = performance.now() - S.cueHitAt;
  if (since < 90) pull = Math.max(0.4, pull * (1 - since / 90));
  const bx = -Math.cos(S.aim), by = -Math.sin(S.aim);
  const tx = cue.x + bx * (R + pull), ty = cue.y + by * (R + pull);
  const len = 138;

  ctx.save();
  ctx.translate(tx, ty);
  ctx.rotate(S.aim + Math.PI);
  ctx.beginPath();
  ctx.moveTo(0, -0.42);
  ctx.lineTo(len, -1.55);
  ctx.lineTo(len, 1.55);
  ctx.lineTo(0, 0.42);
  ctx.closePath();
  const wg = ctx.createLinearGradient(0, 0, len, 0);
  wg.addColorStop(0, '#f6e9cf');
  wg.addColorStop(0.12, '#e3c795');
  wg.addColorStop(0.45, '#b8854a');
  wg.addColorStop(0.78, '#6b4020');
  wg.addColorStop(1, '#2b1a0f');
  ctx.fillStyle = wg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 0.14;
  ctx.stroke();

  // ferrule + tip
  ctx.fillStyle = '#f2f4f7';
  ctx.fillRect(0, -0.44, 5.5, 0.88);
  ctx.fillStyle = '#2f6fd0';
  ctx.fillRect(0, -0.42, 1.1, 0.84);
  // wrap
  ctx.fillStyle = 'rgba(20,12,8,0.55)';
  ctx.fillRect(len * 0.62, -1.15, len * 0.22, 2.3);
  ctx.restore();
}

/* ---------------- input ---------------- */
let dragCue = null;
let dragMode = null;
let activePointer = null;

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

function aimAt(pt) {
  const cue = P.cueBall(S.world);
  const dx = pt.x - cue.x, dy = pt.y - cue.y;
  if (Math.hypot(dx, dy) < R * 1.9) return;
  S.aim = Math.atan2(dy, dx);
}

function canPlace(x, y) {
  if (x < R + 0.4 || x > W - R - 0.4 || y < R + 0.4 || y > H - R - 0.4) return false;
  const balls = S.world.balls;
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (!b.active || b.isCue) continue;
    if (Math.hypot(b.x - x, b.y - y) < D + 0.15) return false;
  }
  return true;
}

cv.addEventListener('pointerdown', function (e) {
  if (S.phase !== 'aim' && S.phase !== 'inhand') return;
  e.preventDefault();
  try { cv.setPointerCapture(e.pointerId); } catch (err) {}
  activePointer = e.pointerId;
  const pt = toWorld(e.clientX, e.clientY);
  if (S.phase === 'inhand') {
    dragMode = 'place';
    dragCue = P.cueBall(S.world);
    dragCue.active = false;
    dragCue.x = clamp(pt.x, R, W - R);
    dragCue.y = clamp(pt.y, R, H - R);
  } else {
    dragMode = 'aim';
    aimAt(pt);
  }
});

cv.addEventListener('pointermove', function (e) {
  if (e.pointerId !== activePointer) return;
  const pt = toWorld(e.clientX, e.clientY);
  if (dragMode === 'aim') {
    aimAt(pt);
  } else if (dragMode === 'place' && dragCue) {
    dragCue.x = clamp(pt.x, R, W - R);
    dragCue.y = clamp(pt.y, R, H - R);
  }
});

function endPointer(e) {
  if (e.pointerId !== activePointer) return;
  activePointer = null;
  if (dragMode === 'place' && dragCue) {
    if (canPlace(dragCue.x, dragCue.y)) {
      dragCue.active = true;
      dragCue.vx = 0; dragCue.vy = 0;
      dragCue = null;
      S.phase = 'aim';
      setHint();
    }
  }
  dragMode = null;
}
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);

/* power slider */
const powerEl = document.getElementById('power');
const powerFill = document.getElementById('powerFill');
const powerLabel = document.getElementById('powerLabel');

function setPower(p) {
  S.power = clamp(p, 0.05, 1);
  powerFill.style.height = (S.power * 100) + '%';
  powerLabel.textContent = Math.round(S.power * 100) + '%';
}

function powerFromEvent(e) {
  const r = powerEl.getBoundingClientRect();
  return 1 - (e.clientY - r.top) / r.height;
}
powerEl.addEventListener('pointerdown', function (e) {
  e.preventDefault();
  try { powerEl.setPointerCapture(e.pointerId); } catch (err) {}
  setPower(powerFromEvent(e));
  const move = function (ev) { setPower(powerFromEvent(ev)); };
  const up = function () {
    powerEl.removeEventListener('pointermove', move);
    powerEl.removeEventListener('pointerup', up);
  };
  powerEl.addEventListener('pointermove', move);
  powerEl.addEventListener('pointerup', up);
});

/* spin widget */
const spinEl = document.getElementById('spin');
const spinDot = document.getElementById('spinDot');

function setSpin(x, y) {
  const m = Math.hypot(x, y);
  if (m > 0.78) { x = x / m * 0.78; y = y / m * 0.78; }
  S.spin.x = x; S.spin.y = y;
  const max = spinEl.clientWidth * 0.36;
  spinDot.style.transform = 'translate(' + (x * max) + 'px,' + (-y * max) + 'px)';
}

function spinFromEvent(e) {
  const r = spinEl.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const max = r.width * 0.36;
  setSpin((e.clientX - cx) / max, -(e.clientY - cy) / max);
}

spinEl.addEventListener('pointerdown', function (e) {
  e.preventDefault();
  try { spinEl.setPointerCapture(e.pointerId); } catch (err) {}
  spinFromEvent(e);
  const move = function (ev) { spinFromEvent(ev); };
  const up = function () {
    spinEl.removeEventListener('pointermove', move);
    spinEl.removeEventListener('pointerup', up);
  };
  spinEl.addEventListener('pointermove', move);
  spinEl.addEventListener('pointerup', up);
});
document.getElementById('spinReset').addEventListener('pointerdown', function (e) {
  e.preventDefault();
  e.stopPropagation();
  setSpin(0, 0);
});

/* keyboard */
window.addEventListener('keydown', function (e) {
  if (S.phase !== 'aim') return;
  const step = e.shiftKey ? 0.02 : 0.004;
  if (e.key === 'ArrowLeft') { S.aim -= step; e.preventDefault(); }
  if (e.key === 'ArrowRight') { S.aim += step; e.preventDefault(); }
  if (e.key === 'ArrowUp') { setPower(S.power + 0.05); e.preventDefault(); }
  if (e.key === 'ArrowDown') { setPower(S.power - 0.05); e.preventDefault(); }
  if (e.key === ' ') { fire(); e.preventDefault(); }
});

document.getElementById('shoot').addEventListener('click', function () { fire(); });

/* ---------------- rules ---------------- */
function groupOf(n) { return n === 8 ? 'eight' : (n <= 7 ? 'solid' : 'stripe'); }
function activeOfGroup(g) {
  return S.world.balls.filter(function (b) { return b.active && b.num !== 0 && groupOf(b.num) === g; }).map(function (b) { return b.num; });
}
function cleared(player) {
  const g = S.groups[player];
  if (!g) return false;
  return activeOfGroup(g).length === 0;
}

const pcs = [document.getElementById('p0'), document.getElementById('p1')];
const NAMES = { ai: ['انت', 'الكمبيوتر'], two: ['لاعب ١', 'لاعب ٢'], practice: ['انت', ''] };

function updateHUD() {
  const names = NAMES[S.mode] || NAMES.ai;
  for (let i = 0; i < 2; i++) {
    const pc = pcs[i];
    const g = S.groups[i];
    const gEl = pc.querySelector('.pgroup');
    const bEl = pc.querySelector('.pballs');
    pc.style.display = (S.mode === 'practice' && i === 1) ? 'none' : '';
    pc.querySelector('.pname').textContent = names[i];
    const myTurn = S.turn === i && S.phase !== 'over';
    pc.classList.toggle('active', myTurn);

    if (S.mode === 'practice') {
      gEl.textContent = 'تمرين';
      bEl.innerHTML = '';
      continue;
    }
    if (S.open) { gEl.textContent = 'مفتوح'; }
    else if (g) { gEl.textContent = g === 'solid' ? 'صلب' : 'مخطط'; }
    else { gEl.textContent = ''; }

    let nums = [];
    if (S.open) nums = [];
    else if (g) nums = activeOfGroup(g);
    let html = '';
    for (let k = 0; k < nums.length; k++) {
      const n = nums[k];
      const cls = n >= 9 ? 's' : 'f';
      html += '<i class="' + cls + '" style="color:' + COLORS[n] + '"></i>';
    }
    if (!S.open && g && nums.length === 0) html = '<i class="f" style="color:#15171a"></i>';
    bEl.innerHTML = html;
  }
}

function setHint(txt) {
  const el = document.getElementById('hint');
  const shootBtn = document.getElementById('shoot');
  let t = txt;
  if (!t) {
    if (S.phase === 'inhand') t = 'حرّك الكورة البيضا وحطها';
    else if (S.phase === 'shoot') t = '...';
    else if (S.mode === 'ai' && S.turn === 1) t = 'دور الخصم';
    else if (S.open) t = 'اسحب للتصويب';
    else t = 'اسحب للتصويب';
  }
  el.textContent = t;
  const mine = S.phase === 'aim' && (S.mode !== 'ai' || S.turn === 0);
  shootBtn.disabled = !mine;
  shootBtn.style.opacity = mine ? '' : '0.4';
}

function fire(isAI) {
  if (S.phase !== 'aim') return;
  if (!isAI && S.mode === 'ai' && S.turn === 1) return;
  const cue = P.cueBall(S.world);
  if (!cue.active) return;
  const speed = 90 + S.power * 610;
  P.beginShot(S.world, Math.cos(S.aim) * speed, Math.sin(S.aim) * speed, S.spin.x, S.spin.y);
  S.phase = 'shoot';
  S.cueHitAt = performance.now();
  audio.cue(S.power);
  setHint(' ');
  updateHUD();
}

let toastTimer = null;
function toast(msg, foul) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('foul', !!foul);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
}

function freeSpot(x, y, exceptNum) {
  const balls = S.world.balls;
  const ok = function (xx, yy) {
    if (xx < R + 0.5 || xx > W - R - 0.5 || yy < R + 0.5 || yy > H - R - 0.5) return false;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (!b.active || b.num === exceptNum) continue;
      if (Math.hypot(b.x - xx, b.y - yy) < D + 0.2) return false;
    }
    return true;
  };
  for (let k = 0; k < 400; k++) {
    const ang = k * 2.399, rad = 0.6 * Math.sqrt(k);
    const xx = clamp(x + Math.cos(ang) * rad, R, W - R);
    const yy = clamp(y + Math.sin(ang) * rad, R, H - R);
    if (ok(xx, yy)) return { x: xx, y: yy };
  }
  return { x: x, y: y };
}

function respotEight() {
  const eight = P.ballByNum(S.world, 8);
  if (!eight) return;
  const spot = freeSpot(W * 0.75, H / 2, 8);
  eight.active = true;
  eight.x = spot.x; eight.y = spot.y;
  eight.vx = 0; eight.vy = 0;
}

function giveBallInHand() {
  const cue = P.cueBall(S.world);
  cue.active = false;
  cue.vx = 0; cue.vy = 0;
  cue.x = clamp(W * 0.25, R, W - R);
  cue.y = H / 2;
  const spot = freeSpot(cue.x, cue.y, 0);
  cue.x = spot.x; cue.y = spot.y;
  S.phase = 'inhand';
  dragCue = null;
}

function finish(winner, title, note) {
  S.phase = 'over';
  const overlay = document.getElementById('overlay');
  overlay.querySelector('.card').innerHTML =
    '<div class="logo"><span class="logo8">8</span></div>' +
    '<div class="big">' + title + '</div>' +
    '<p class="note">' + (note || '') + '</p>' +
    '<button class="mode-btn primary" id="again">لعبة جديدة</button>' +
    '<button class="mode-btn" id="toMenu">تغيير الوضع</button>';
  overlay.classList.add('show');
  document.getElementById('again').addEventListener('click', function () { startGame(S.mode); });
  document.getElementById('toMenu').addEventListener('click', showMenu);
  updateHUD();
}

function endShot() {
  const ev = S.world.shot || { potted: [], firstContact: null, cuePotted: false, railAfterContact: false };
  const me = S.turn;
  S.shots++;

  if (S.mode === 'practice') {
    const cue = P.cueBall(S.world);
    if (!cue.active) {
      const spot = freeSpot(W * 0.25, H / 2, 0);
      cue.active = true; cue.x = spot.x; cue.y = spot.y; cue.vx = 0; cue.vy = 0;
    }
    if (ev.potted.length) toast('دخلت ' + ev.potted.length + ' كورة');
    S.phase = 'aim';
    setHint(); updateHUD();
    return;
  }

  const potted = ev.potted.slice();
  const eight = potted.indexOf(8) >= 0;
  let foul = false, why = '';

  if (ev.cuePotted) { foul = true; why = 'الكورة البيضا في الجيب'; }
  if (ev.firstContact === null) { foul = true; why = 'مالمستش ولا كورة'; }
  else if (!foul) {
    const g = S.groups[me];
    const fc = ev.firstContact;
    if (S.open) {
      if (fc === 8) { foul = true; why = 'الـ8 بدري'; }
    } else if (g) {
      if (fc === 8) { if (!cleared(me)) { foul = true; why = 'الـ8 بدري'; } }
      else if (groupOf(fc) !== g) { foul = true; why = 'خبطت كورة الخصم'; }
    }
  }
  if (!foul && potted.length === 0 && !ev.railAfterContact) { foul = true; why = 'الكورة مالمستش كوشة'; }

  if (eight) {
    if (S.shots === 1) { respotEight(); toast('الـ8 دخلت في الفتح — رجّعناها'); }
    else if (!foul && cleared(me)) { return finish(me, 'كسبت! 🎉', 'دخلت الـ8 في الوقت الصح'); }
    else { return finish(1 - me, 'خسرت', 'الـ8 دخلت بدري'); }
  }

  if (!foul && S.open && potted.length) {
    let first = null;
    for (let i = 0; i < potted.length; i++) { if (potted[i] !== 8) { first = potted[i]; break; } }
    if (first !== null) {
      const g = groupOf(first);
      S.groups[me] = g;
      S.groups[1 - me] = g === 'solid' ? 'stripe' : 'solid';
      S.open = false;
      toast(g === 'solid' ? 'مجموعتك: الصلب' : 'مجموعتك: المخطط');
    }
  }

  let minePotted = 0;
  for (let i = 0; i < potted.length; i++) {
    const n = potted[i];
    if (n === 8) continue;
    if (S.groups[me] && groupOf(n) === S.groups[me]) minePotted++;
  }

  if (foul) {
    toast('فاول — ' + why, true);
    S.turn = 1 - me;
    giveBallInHand();
  } else if (minePotted > 0) {
    toast('كمّل');
    S.phase = 'aim';
  } else {
    S.turn = 1 - me;
    S.phase = 'aim';
  }

  updateHUD();
  setHint();

  if (S.mode === 'ai' && S.turn === 1 && S.phase !== 'over') {
    clearTimeout(S.aiTimer);
    S.aiTimer = setTimeout(aiTurn, 800);
  } else if (S.mode === 'ai' && S.turn === 0 && S.phase === 'inhand') {
    setHint();
  }
}

/* ---------------- computer player ---------------- */
function aiTargets() {
  const g = S.groups[1];
  const balls = S.world.balls;
  if (S.open) return balls.filter(function (b) { return b.active && b.num !== 0 && b.num !== 8; });
  if (!g) return [];
  if (cleared(1)) {
    const eight = P.ballByNum(S.world, 8);
    return eight && eight.active ? [eight] : [];
  }
  return balls.filter(function (b) { return b.active && b.num !== 0 && groupOf(b.num) === g; });
}

function aiPlan() {
  const w = S.world;
  const cue = P.cueBall(w);
  const targets = aiTargets();
  let best = null;

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    for (let k = 0; k < P.POCKETS.length; k++) {
      const p = P.POCKETS[k];
      const dx = p.x - t.x, dy = p.y - t.y;
      const dl = Math.hypot(dx, dy) || 1;
      const ux = dx / dl, uy = dy / dl;
      const gx = t.x - ux * D, gy = t.y - uy * D;
      if (gx < R * 0.9 || gx > W - R * 0.9 || gy < R * 0.9 || gy > H - R * 0.9) continue;
      const cdx = gx - cue.x, cdy = gy - cue.y;
      const cl = Math.hypot(cdx, cdy) || 1;
      const dot = clamp((cdx / cl) * ux + (cdy / cl) * uy, -1, 1);
      const cut = Math.acos(dot);
      if (cut > 1.12) continue;
      if (!P.pathClear(w.balls, cue, { x: gx, y: gy }, [0, t.num])) continue;
      if (!P.pathClear(w.balls, t, p, [t.num], D * 0.92)) continue;
      const score = 1.6 - cut * 0.85 - (cl + dl) * 0.0035;
      if (!best || score > best.score) best = { score: score, gx: gx, gy: gy, t: t, cl: cl, dl: dl };
    }
  }

  if (best) {
    const ang = Math.atan2(best.gy - cue.y, best.gx - cue.x);
    const pw = clamp(0.30 + (best.cl + best.dl) / 300, 0.30, 0.90);
    return { angle: ang, power: pw };
  }

  // no pot available: roll into the nearest of my balls
  if (!targets.length) return null;
  let near = targets[0], nd = 1e9;
  for (let i = 0; i < targets.length; i++) {
    const d = Math.hypot(targets[i].x - cue.x, targets[i].y - cue.y);
    if (d < nd) { nd = d; near = targets[i]; }
  }
  return { angle: Math.atan2(near.y - cue.y, near.x - cue.x), power: 0.42 };
}

function aiTurn() {
  if (S.mode !== 'ai' || S.turn !== 1) return;
  if (S.phase === 'over' || S.phase === 'shoot') return;
  const cue = P.cueBall(S.world);

  if (!cue.active) {
    const spot = freeSpot(W * 0.3, H / 2, 0);
    cue.x = spot.x; cue.y = spot.y;
    cue.vx = 0; cue.vy = 0;
    cue.active = true;
  }
  S.phase = 'aim';
  setHint();

  const plan = aiPlan();
  if (!plan) { S.turn = 0; S.phase = 'aim'; updateHUD(); setHint(); return; }

  S.aim = plan.angle + (Math.random() * 2 - 1) * 0.05;
  setPower(plan.power);
  updateHUD();
  setTimeout(function () {
    if (S.mode === 'ai' && S.turn === 1 && S.phase === 'aim') fire(true);
  }, 620);
}

/* ---------------- sound ---------------- */
const audio = {
  ctx: null,
  init: function () {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    } catch (e) { this.ctx = null; }
  },
  tone: function (f, dur, vol, type) {
    if (!S.sound || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(t); o.stop(t + dur + 0.03);
  },
  hit: function (kind, v) {
    if (kind === 'ball') this.tone(1500 + Math.min(1400, v * 6), 0.055, Math.min(0.14, 0.02 + v * 0.0012), 'triangle');
    else if (kind === 'cush') this.tone(320 + Math.min(180, v), 0.09, Math.min(0.1, 0.015 + v * 0.0008), 'sine');
    else if (kind === 'pocket') { this.tone(190, 0.22, 0.11, 'sine'); setTimeout(function () { audio.tone(95, 0.26, 0.09, 'sine'); }, 60); }
  },
  cue: function (p) { this.tone(760, 0.05, 0.05 + p * 0.07, 'square'); }
};

/* ---------------- draw + loop ---------------- */
function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (!S.world) return;
  ctx.drawImage(tableCv, 0, 0);
  applyWorld(ctx);
  drawBalls();
  if (S.phase === 'aim') { drawAim(); drawCue(); }
  if (S.phase === 'inhand' && dragCue && !canPlace(dragCue.x, dragCue.y)) {
    ctx.beginPath();
    ctx.arc(dragCue.x, dragCue.y, R * 1.25, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,90,90,0.9)';
    ctx.lineWidth = 0.4;
    ctx.stroke();
  }
}

let lastT = 0;
function frame(ts) {
  const dt = lastT ? Math.min(0.05, (ts - lastT) / 1000) : 0;
  lastT = ts;
  if (S.phase === 'shoot' && S.world) {
    P.step(S.world, dt);
    if (!P.isMoving(S.world)) endShot();
  }
  draw();
  requestAnimationFrame(frame);
}

/* ---------------- game setup ---------------- */
const MENU_HTML =
  '<div class="logo"><span class="logo8">8</span></div>' +
  '<h1>بلياردو</h1>' +
  '<p class="sub">قواعد ٨ بول كاملة</p>' +
  '<button class="mode-btn primary" data-mode="ai">ضد الكمبيوتر</button>' +
  '<button class="mode-btn" data-mode="two">لاعبين على نفس الجهاز</button>' +
  '<button class="mode-btn" data-mode="practice">تمرين حر</button>';

function showMenu() {
  clearTimeout(S.aiTimer);
  S.phase = 'menu';
  const overlay = document.getElementById('overlay');
  overlay.querySelector('.card').innerHTML = MENU_HTML;
  overlay.classList.add('show');
  bindModeButtons();
}

function bindModeButtons() {
  const btns = document.querySelectorAll('.mode-btn[data-mode]');
  for (let i = 0; i < btns.length; i++) {
    btns[i].addEventListener('click', function () { startGame(this.dataset.mode); });
  }
}

function startGame(mode) {
  audio.init();
  if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume();
  clearTimeout(S.aiTimer);
  S.mode = mode;
  S.phase = 'aim';
  S.turn = 0;
  S.groups = [null, null];
  S.open = true;
  S.shots = 0;
  S.aim = 0;
  S.spin = { x: 0, y: 0 };
  S.world = P.createWorld();
  S.world.onHit = function (kind, v) { audio.hit(kind, v); };
  dragCue = null;
  setSpin(0, 0);
  setPower(0.55);
  document.getElementById('overlay').classList.remove('show');
  updateHUD();
  setHint();
  layout();
}

function toggleSound() {
  S.sound = !S.sound;
  document.getElementById('btnSound').textContent = S.sound ? '🔊' : '🔇';
}

function init() {
  layout();
  window.addEventListener('resize', function () { layout(); });
  window.addEventListener('orientationchange', function () { setTimeout(layout, 250); });
  document.getElementById('btnMenu').addEventListener('click', showMenu);
  document.getElementById('btnSound').addEventListener('click', toggleSound);
  bindModeButtons();
  setPower(0.55);
  setSpin(0, 0);
  requestAnimationFrame(frame);
  window.__pool = {
    S: S, P: P, setPower: setPower, setSpin: setSpin, fire: fire, startGame: startGame, layout: layout,
    aiTurn: function () { aiTurn(); },
    aiPlan: function () { return aiPlan(); },
    autoPlace: function () {
      if (S.phase !== 'inhand') return false;
      const cue = P.cueBall(S.world);
      const sp = freeSpot(W * 0.25, H / 2, 0);
      cue.x = sp.x; cue.y = sp.y; cue.vx = 0; cue.vy = 0; cue.active = true;
      S.phase = 'aim';
      setHint();
      return true;
    }
  };

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }
}

init();
})();
