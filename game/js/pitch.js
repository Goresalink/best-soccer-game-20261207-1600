// Kampung Cup — pitch drawing: grass, lines, goals, crowd and particles.
// Pure canvas drawing, no image assets.

import { W, H, PITCH, GOAL } from './config.js';

const STRIPES = 12;

// Pre-generated crowd dots so the stands look the same every frame.
const crowd = [];
{
  let seed = 20261207;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const palette = ['#ffd75e', '#ff8a5c', '#7ec8ff', '#ff6b9d', '#c9f2c7', '#f2f2f2', '#b39ddb'];
  for (let i = 0; i < 420; i++) {
    const top = rnd() < 0.5;
    crowd.push({
      x: 20 + rnd() * (W - 40),
      y: top ? 6 + rnd() * 24 : H - 30 + rnd() * 24,
      r: 2 + rnd() * 2.4,
      c: palette[Math.floor(rnd() * palette.length)],
      bob: rnd() * Math.PI * 2,
    });
  }
}

export function drawCrowd(ctx, t, excitement) {
  for (const d of crowd) {
    const jump = excitement > 0 ? Math.sin(t * 9 + d.bob) * 3 * excitement : 0;
    ctx.fillStyle = d.c;
    ctx.beginPath();
    ctx.arc(d.x, d.y + jump, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawPitch(ctx) {
  // Surround / stands.
  ctx.fillStyle = '#0d2b18';
  ctx.fillRect(0, 0, W, H);

  // Grass stripes.
  for (let i = 0; i < STRIPES; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f9e4f' : '#2a8f47';
    ctx.fillRect(PITCH.x + (PITCH.w / STRIPES) * i, PITCH.y, PITCH.w / STRIPES + 1, PITCH.h);
  }

  // Mowing sheen.
  const sheen = ctx.createLinearGradient(0, PITCH.y, 0, PITCH.y + PITCH.h);
  sheen.addColorStop(0, 'rgba(255,255,255,0.05)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = sheen;
  ctx.fillRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);

  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;

  // Outer boundary.
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  // Halfway line + centre circle + spot.
  ctx.beginPath();
  ctx.moveTo(PITCH.x + PITCH.w / 2, PITCH.y);
  ctx.lineTo(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2, 74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2, 4, 0, Math.PI * 2);
  ctx.fill();

  // Penalty boxes, six-yard boxes and arcs, both ends.
  for (const side of [0, 1]) {
    const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(
      side === 0 ? PITCH.x : PITCH.x + PITCH.w - 132,
      PITCH.y + PITCH.h / 2 - 148,
      132,
      296,
    );
    ctx.strokeRect(
      side === 0 ? PITCH.x : PITCH.x + PITCH.w - 52,
      PITCH.y + PITCH.h / 2 - 82,
      52,
      164,
    );
    // Penalty spot.
    ctx.beginPath();
    ctx.arc(PITCH.x + (side === 0 ? 96 : PITCH.w - 96), PITCH.y + PITCH.h / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty arc.
    ctx.beginPath();
    ctx.arc(
      PITCH.x + (side === 0 ? 96 : PITCH.w - 96),
      PITCH.y + PITCH.h / 2,
      62,
      side === 0 ? -Math.PI / 3.1 : Math.PI - Math.PI / 3.1,
      side === 0 ? Math.PI / 3.1 : Math.PI + Math.PI / 3.1,
    );
    ctx.stroke();
    void x0;
    void dir;
  }

  // Corner arcs.
  for (const [cx, cy, a0] of [
    [PITCH.x, PITCH.y, 0],
    [PITCH.x + PITCH.w, PITCH.y, Math.PI / 2],
    [PITCH.x + PITCH.w, PITCH.y + PITCH.h, Math.PI],
    [PITCH.x, PITCH.y + PITCH.h, -Math.PI / 2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 12, a0, a0 + Math.PI / 2);
    ctx.stroke();
  }
}

export function drawGoals(ctx) {
  const cy = PITCH.y + PITCH.h / 2;
  for (const side of [0, 1]) {
    const xOuter = side === 0 ? PITCH.x - GOAL.depth : PITCH.x + PITCH.w;
    // Net.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(xOuter, cy - GOAL.half, GOAL.depth, GOAL.half * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    for (let gx = xOuter; gx <= xOuter + GOAL.depth; gx += 6) {
      ctx.beginPath();
      ctx.moveTo(gx, cy - GOAL.half);
      ctx.lineTo(gx, cy + GOAL.half);
      ctx.stroke();
    }
    for (let gy = cy - GOAL.half; gy <= cy + GOAL.half; gy += 6) {
      ctx.beginPath();
      ctx.moveTo(xOuter, gy);
      ctx.lineTo(xOuter + GOAL.depth, gy);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(side === 0 ? PITCH.x : PITCH.x + PITCH.w, cy - GOAL.half);
    ctx.lineTo(side === 0 ? PITCH.x : PITCH.x + PITCH.w, cy + GOAL.half);
    ctx.stroke();
    ctx.fillStyle = '#ffd75e';
    for (const py of [cy - GOAL.half, cy + GOAL.half]) {
      ctx.beginPath();
      ctx.arc(side === 0 ? PITCH.x : PITCH.x + PITCH.w, py, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// --- particles (goal confetti + kick dust) -------------------------------

export class Particles {
  constructor() {
    this.list = [];
  }
  burst(x, y, colors, n = 90, speed = 260) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (0.3 + Math.random() * 0.7) * speed;
      this.list.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 120,
        life: 0.9 + Math.random() * 0.9,
        age: 0,
        size: 3 + Math.random() * 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        spin: Math.random() * 8 - 4,
      });
    }
  }
  dust(x, y) {
    for (let i = 0; i < 6; i++) {
      this.list.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 60,
        vy: -20 - Math.random() * 30,
        life: 0.35,
        age: 0,
        size: 2 + Math.random() * 2,
        color: '#d8c9a3',
        spin: 0,
      });
    }
  }
  update(dt) {
    for (const p of this.list) {
      p.age += dt;
      p.vy += 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 1.6 * dt;
    }
    this.list = this.list.filter((p) => p.age < p.life && p.y < H + 20);
  }
  draw(ctx) {
    for (const p of this.list) {
      ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.spin * p.age);
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}
