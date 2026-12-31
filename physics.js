/* Pool physics — pure, no DOM. Units: table is 200 x 100, ball radius 2.25.
   Real proportions: 254cm x 127cm table, 5.7cm ball. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PoolPhysics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const W = 200, H = 100, R = 2.7, D = R * 2;

  const POCKETS = [
    { x: 0, y: 0, r: 5.3, corner: true },
    { x: 0, y: H, r: 5.3, corner: true },
    { x: W, y: 0, r: 5.3, corner: true },
    { x: W, y: H, r: 5.3, corner: true },
    { x: W / 2, y: 0, r: 4.95, corner: false },
    { x: W / 2, y: H, r: 4.95, corner: false }
  ];

  const MOUTH_C = 8.2;   // corner pocket mouth half-width along the rail
  const MOUTH_S = 6.0;   // side pocket mouth half-width

  const DECEL = 235;     // rolling friction, units/s^2
  const STOP = 2.2;      // below this speed a ball stops
  const MAX_SPEED = 720;
  const E_BALL = 0.955;  // ball-ball restitution
  const E_CUSH = 0.76;   // cushion restitution
  const CUSH_TAN = 0.965;

  function makeBall(num, x, y) {
    return {
      num: num, x: x, y: y, vx: 0, vy: 0,
      active: true, isCue: num === 0,
      spinX: 0, spinY: 0, prevSpeed: 0
    };
  }

  // Standard 8-ball rack: 8 in the middle of the third row, back corners mixed.
  const RACK = [
    [1],
    [2, 9],
    [10, 8, 3],
    [11, 4, 12, 5],
    [6, 13, 7, 14, 15]
  ];

  function createWorld(opts) {
    opts = opts || {};
    const balls = [];
    const cueX = opts.cueX == null ? W * 0.25 : opts.cueX;
    const cueY = opts.cueY == null ? H / 2 : opts.cueY;
    balls.push(makeBall(0, cueX, cueY));
    const apexX = W * 0.75, apexY = H / 2;
    const dx = D * Math.sqrt(3) / 2;
    RACK.forEach(function (row, i) {
      row.forEach(function (num, j) {
        const x = apexX + i * dx;
        const y = apexY + (j - i / 2) * D;
        balls.push(makeBall(num, x, y));
      });
    });
    return {
      balls: balls,
      shot: null,
      railHits: 0
    };
  }

  function cueBall(world) {
    return world.balls[0];
  }

  function ballByNum(world, num) {
    for (let i = 0; i < world.balls.length; i++) {
      if (world.balls[i].num === num) return world.balls[i];
    }
    return null;
  }

  function beginShot(world, vx, vy, spinX, spinY) {
    const c = cueBall(world);
    c.vx = vx; c.vy = vy;
    c.spinX = spinX || 0;
    c.spinY = spinY || 0;
    world.shot = {
      firstContact: null,
      potted: [],
      cuePotted: false,
      railAfterContact: false,
      railHits: 0,
      hadContact: false
    };
    world.railHits = 0;
  }

  function isMoving(world) {
    for (let i = 0; i < world.balls.length; i++) {
      const b = world.balls[i];
      if (b.active && (b.vx !== 0 || b.vy !== 0)) return true;
    }
    return false;
  }

  function nearGapX(x) {
    return x < MOUTH_C || x > W - MOUTH_C || Math.abs(x - W / 2) < MOUTH_S;
  }
  function nearGapY(y) {
    return y < MOUTH_C || y > H - MOUTH_C;
  }

  function spinKick(b, wall) {
    if (!b.isCue) return;
    const s = b.spinX;
    if (Math.abs(s) < 0.04) return;
    const speed = Math.hypot(b.vx, b.vy);
    const k = Math.min(speed, 500) * 0.30 * s;
    if (wall === 'top' || wall === 'bottom') {
      b.vx += (wall === 'top' ? k : -k);
    } else {
      b.vy -= (wall === 'left' ? k : -k);
    }
    b.spinX *= 0.62;
  }

  function cushion(world, b) {
    let hit = false;
    let iv = 0;
    if (b.y < R && !nearGapX(b.x)) {
      b.y = R;
      if (b.vy < 0) { iv = -b.vy; b.vy = -b.vy * E_CUSH; b.vx *= CUSH_TAN; hit = true; spinKick(b, 'top'); }
    } else if (b.y > H - R && !nearGapX(b.x)) {
      b.y = H - R;
      if (b.vy > 0) { iv = b.vy; b.vy = -b.vy * E_CUSH; b.vx *= CUSH_TAN; hit = true; spinKick(b, 'bottom'); }
    }
    if (b.x < R && !nearGapY(b.y)) {
      b.x = R;
      if (b.vx < 0) { iv = Math.max(iv, -b.vx); b.vx = -b.vx * E_CUSH; b.vy *= CUSH_TAN; hit = true; spinKick(b, 'left'); }
    } else if (b.x > W - R && !nearGapY(b.y)) {
      b.x = W - R;
      if (b.vx > 0) { iv = Math.max(iv, b.vx); b.vx = -b.vx * E_CUSH; b.vy *= CUSH_TAN; hit = true; spinKick(b, 'right'); }
    }
    if (hit && world.onHit && iv > 55) world.onHit('cush', iv);
    if (hit) {
      world.railHits++;
      if (world.shot) {
        if (world.shot.hadContact) world.shot.railAfterContact = true;
        world.shot.railHits++;
      }
    }
    return hit;
  }

  function pocketAt(b) {
    for (let i = 0; i < POCKETS.length; i++) {
      const p = POCKETS[i];
      const dx = b.x - p.x, dy = b.y - p.y;
      if (dx * dx + dy * dy < p.r * p.r) return p;
    }
    return null;
  }

  function collideBalls(world, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const d2 = dx * dx + dy * dy;
    if (d2 > D * D || d2 < 1e-9) return;
    const d = Math.sqrt(d2);
    const nx = dx / d, ny = dy / d;
    const overlap = D - d;
    a.x -= nx * overlap * 0.5; a.y -= ny * overlap * 0.5;
    b.x += nx * overlap * 0.5; b.y += ny * overlap * 0.5;
    const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return;

    if (world.onHit && -vn > 45) world.onHit('ball', -vn);
    const j = -(1 + E_BALL) * vn / 2;
    a.vx -= j * nx; a.vy -= j * ny;
    b.vx += j * nx; b.vy += j * ny;

    // A touch of throw: friction along the tangent nudges the object ball.
    const tx = -ny, ty = nx;
    const vt = rvx * tx + rvy * ty;
    const throwK = 0.035;
    a.vx += vt * throwK * tx * 0.5; a.vy += vt * throwK * ty * 0.5;
    b.vx -= vt * throwK * tx * 0.5; b.vy -= vt * throwK * ty * 0.5;

    // Cue ball english: follow / draw after contact.
    const cue = a.isCue ? a : (b.isCue ? b : null);
    if (cue) {
      const other = cue === a ? b : a;
      if (world.shot) {
        world.shot.hadContact = true;
        if (world.shot.firstContact === null) world.shot.firstContact = other.num;
      }
      if (Math.abs(cue.spinY) > 0.04 && cue.prevSpeed > 25) {
        const k = cue.spinY * cue.prevSpeed * 0.62;
        const sp = Math.hypot(cue.vx, cue.vy) || 1;
        const ux = cue.vx / sp, uy = cue.vy / sp;
        cue.vx += ux * k; cue.vy += uy * k;
        cue.spinY *= 0.35;
      }
      // side spin transfers a little sideways to the object ball
      if (Math.abs(cue.spinX) > 0.04) {
        const k2 = cue.spinX * Math.min(cue.prevSpeed, 500) * 0.06;
        other.vx += tx * k2; other.vy += ty * k2;
        cue.spinX *= 0.8;
      }
    }
  }

  function pot(world, b, p) {
    b.active = false;
    b.vx = 0; b.vy = 0;
    b.pocket = p;
    if (world.onHit) world.onHit('pocket', 0);
    if (world.shot) {
      world.shot.potted.push(b.num);
      if (b.isCue) world.shot.cuePotted = true;
    }
  }

  function step(world, dt) {
    const balls = world.balls;
    let remaining = Math.min(dt, 0.06);
    const hMax = 1 / 480;

    while (remaining > 1e-7) {
      const h = Math.min(hMax, remaining);
      remaining -= h;

      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b.active) continue;
        b.prevSpeed = Math.hypot(b.vx, b.vy);
        if (b.prevSpeed === 0) continue;

        // rolling friction (constant deceleration + slight drag)
        let sp = b.prevSpeed;
        sp = Math.max(0, sp - DECEL * h);
        sp *= (1 - 0.06 * h);
        if (sp < STOP) sp = 0;
        if (b.prevSpeed > 0) {
          const f = sp / b.prevSpeed;
          b.vx *= f; b.vy *= f;
        }

        // side spin makes the cue ball curve a little
        if (b.isCue && Math.abs(b.spinX) > 0.05 && sp > 40) {
          const ux = b.vx / sp, uy = b.vy / sp;
          const lat = b.spinX * 55;
          b.vx += -uy * lat * h;
          b.vy += ux * lat * h;
        }

        b.x += b.vx * h;
        b.y += b.vy * h;

        const v = Math.hypot(b.vx, b.vy);
        if (v > MAX_SPEED) { b.vx *= MAX_SPEED / v; b.vy *= MAX_SPEED / v; }
      }

      // cushions
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b.active) continue;
        cushion(world, b);
      }

      // ball-ball, two passes for stability
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < balls.length; i++) {
          const a = balls[i];
          if (!a.active) continue;
          for (let j = i + 1; j < balls.length; j++) {
            const b = balls[j];
            if (!b.active) continue;
            collideBalls(world, a, b);
          }
        }
      }

      // pockets
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (!b.active) continue;
        const p = pocketAt(b);
        if (p) pot(world, b, p);
        else if (b.x < -8 || b.x > W + 8 || b.y < -8 || b.y > H + 8) {
          // safety net: never let a ball leave the world
          let best = POCKETS[0], bd = Infinity;
          for (let k = 0; k < POCKETS.length; k++) {
            const d = Math.hypot(b.x - POCKETS[k].x, b.y - POCKETS[k].y);
            if (d < bd) { bd = d; best = POCKETS[k]; }
          }
          pot(world, b, best);
        }
      }
    }
    return world;
  }

  /* Predict the first thing the cue ball meets along dir. */
  function raycast(balls, origin, dir, skipNum) {
    let best = { t: Infinity, ball: null };
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (!b.active || b.num === skipNum) continue;
      const ox = origin.x - b.x, oy = origin.y - b.y;
      const bq = 2 * (dir.x * ox + dir.y * oy);
      const cq = ox * ox + oy * oy - D * D;
      const disc = bq * bq - 4 * cq;
      if (disc < 0) continue;
      const sq = Math.sqrt(disc);
      let t = (-bq - sq) / 2;
      if (t < 0.001) t = (-bq + sq) / 2;
      if (t > 0.001 && t < best.t) best = { t: t, ball: b };
    }
    // wall distance
    let tw = Infinity, wall = null;
    if (dir.x > 1e-6) { const t = (W - R - origin.x) / dir.x; if (t < tw) { tw = t; wall = 'right'; } }
    if (dir.x < -1e-6) { const t = (R - origin.x) / dir.x; if (t < tw) { tw = t; wall = 'left'; } }
    if (dir.y > 1e-6) { const t = (H - R - origin.y) / dir.y; if (t < tw) { tw = t; wall = 'bottom'; } }
    if (dir.y < -1e-6) { const t = (R - origin.y) / dir.y; if (t < tw) { tw = t; wall = 'top'; } }
    best.wallT = tw;
    best.wall = wall;
    return best;
  }

  function pathClear(balls, from, to, ignoreNums, radius) {
    const rr = (radius == null ? D * 0.96 : radius);
    const dx = to.x - from.x, dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return true;
    const ux = dx / len, uy = dy / len;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (!b.active) continue;
      if (ignoreNums.indexOf(b.num) >= 0) continue;
      const px = b.x - from.x, py = b.y - from.y;
      const proj = px * ux + py * uy;
      if (proj < -R || proj > len + R) continue;
      const perp = Math.abs(px * uy - py * ux);
      if (perp < rr) return false;
    }
    return true;
  }

  return {
    W: W, H: H, R: R, D: D, POCKETS: POCKETS,
    DECEL: DECEL, MAX_SPEED: MAX_SPEED,
    createWorld: createWorld, makeBall: makeBall,
    cueBall: cueBall, ballByNum: ballByNum,
    beginShot: beginShot, isMoving: isMoving,
    step: step, raycast: raycast, pathClear: pathClear
  };
});
