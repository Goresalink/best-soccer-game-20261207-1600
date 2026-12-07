// Kampung Cup — players and ball: physics, possession, drawing.

import { W, H, PITCH, GOAL, BALL_R, PLAYER_R, PHYS, clamp, dist } from './config.js';

export class Ball {
  constructor() {
    this.reset();
  }
  reset(x = PITCH.x + PITCH.w / 2, y = PITCH.y + PITCH.h / 2) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.z = 0; // height above ground (for chips / shots)
    this.vz = 0;
    this.owner = null; // Player holding the ball, or null when loose
    this.lastTouch = null;
    this.noCatch = null;
    this.noCatchT = 0;
    this.spin = 0;
  }
  kick(angle, power, byPlayer) {
    this.owner = null;
    this.vx = Math.cos(angle) * power;
    this.vy = Math.sin(angle) * power;
    this.vz = power > 480 ? 90 + Math.random() * 60 : 30;
    this.lastTouch = byPlayer;
    // Grace period: the kicker cannot catch his own kick on the next frame.
    this.noCatch = byPlayer;
    this.noCatchT = 0.35;
    this.spin = (Math.random() - 0.5) * 12;
  }
  update(dt) {
    if (this.noCatchT > 0) {
      this.noCatchT -= dt;
      if (this.noCatchT <= 0) this.noCatch = null;
    }
    if (this.owner) {
      // Dribble: glued slightly ahead of the carrier.
      const o = this.owner;
      const a = o.face;
      this.x = o.x + Math.cos(a) * (PLAYER_R + 4);
      this.y = o.y + Math.sin(a) * (PLAYER_R + 4);
      this.vx = o.vx;
      this.vy = o.vy;
      this.z = 0;
      this.vz = 0;
      return;
    }
    // Rolling friction + gravity for the bounce.
    const f = Math.max(0, 1 - PHYS.friction * dt);
    this.vx *= f;
    this.vy *= f;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if (this.z > 0 || this.vz !== 0) {
      this.vz -= 520 * dt;
      this.z += this.vz * dt;
      if (this.z <= 0) {
        this.z = 0;
        this.vz = Math.abs(this.vz) > 60 ? -this.vz * 0.45 : 0;
      }
    }
    if (Math.hypot(this.vx, this.vy) < 4) {
      this.vx = 0;
      this.vy = 0;
    }
    this.spin += dt * 6;
  }
  draw(ctx) {
    const scale = 1 + this.z / 220;
    const shadowR = BALL_R * (1 - Math.min(0.5, this.z / 300));
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + 3, shadowR, shadowR * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    const by = this.y - this.z;
    ctx.fillStyle = '#f8f8f8';
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(this.x, by, BALL_R * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Classic pentagon patches.
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(this.x, by, 2.6 * scale, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      const a = this.spin + (i * Math.PI * 2) / 5;
      ctx.beginPath();
      ctx.arc(this.x + Math.cos(a) * 5.2 * scale, by + Math.sin(a) * 5.2 * scale, 1.4 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export class Player {
  constructor(team, idx, role, name, number) {
    this.team = team;
    this.idx = idx;
    this.role = role;
    this.name = name;
    this.number = number;
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.face = team.attackDir > 0 ? 0 : Math.PI;
    this.stamina = 100;
    this.speed = PHYS.maxSpeed;
    this.tackleCd = 0;
    this.slideT = 0; // >0 while sliding
    this.controlled = false;
    this.hasBall = false;
    this.homeX = 0;
    this.homeY = 0;
    this.targetX = 0;
    this.targetY = 0;
    this.runPhase = Math.random() * Math.PI * 2;
  }

  get isGK() {
    return this.role === 'GK';
  }

  place(x, y) {
    this.x = x;
    this.y = y;
    this.homeX = x;
    this.homeY = y;
    this.targetX = x;
    this.targetY = y;
    this.vx = 0;
    this.vy = 0;
  }

  get tired() {
    return this.stamina < 25;
  }

  get topSpeed() {
    const base = this.sprinting ? PHYS.sprintSpeed : PHYS.maxSpeed;
    return this.tired ? base * 0.82 : base;
  }

  // Move toward a point with acceleration; returns nothing.
  seek(tx, ty, dt, sprint) {
    this.sprinting = sprint && this.stamina > PHYS.staminaMinSprint;
    const dx = tx - this.x;
    const dy = ty - this.y;
    const d = Math.hypot(dx, dy);
    if (d < 3) {
      this.vx *= Math.max(0, 1 - 8 * dt);
      this.vy *= Math.max(0, 1 - 8 * dt);
      return;
    }
    const sp = this.topSpeed;
    const wantX = (dx / d) * sp;
    const wantY = (dy / d) * sp;
    this.vx += (wantX - this.vx) * Math.min(1, PHYS.accel * dt / sp);
    this.vy += (wantY - this.vy) * Math.min(1, PHYS.accel * dt / sp);
    this.face = Math.atan2(this.vy, this.vx);
    this.runPhase += dt * (this.sprinting ? 13 : 9);
  }

  step(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // Stay inside the pitch. Outfield players may not cross the goal line
    // into the net (no walking the ball in); goalkeepers may step a little
    // inside the mouth to make a save.
    const goalAllowance = this.isGK ? GOAL.depth - 4 : -2;
    const m = PLAYER_R + 2;
    this.x = clamp(this.x, PITCH.x - goalAllowance, PITCH.x + PITCH.w + goalAllowance);
    this.y = clamp(this.y, PITCH.y + m, PITCH.y + PITCH.h - m);
    // Stamina: sprint drains, everything else regens.
    if (this.sprinting && Math.hypot(this.vx, this.vy) > 60) {
      this.stamina = Math.max(0, this.stamina - PHYS.sprintDrain * dt);
    } else {
      this.stamina = Math.min(100, this.stamina + PHYS.staminaRegen * dt);
    }
    if (this.tackleCd > 0) this.tackleCd -= dt;
    if (this.slideT > 0) this.slideT -= dt;
    // Keep inside the arena vertically even when sliding wide.
    this.x = clamp(this.x, 8, W - 8);
    this.y = clamp(this.y, 8, H - 8);
  }

  draw(ctx, t) {
    const bob = Math.hypot(this.vx, this.vy) > 40 ? Math.sin(this.runPhase) * 1.6 : 0;
    const sliding = this.slideT > 0;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(this.x, this.y + PLAYER_R * 0.75, PLAYER_R * 0.9, PLAYER_R * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    // Body: shirt circle with darker ring, number, head.
    ctx.save();
    ctx.translate(this.x, this.y + bob * 0.3);
    if (sliding) ctx.rotate(this.face + Math.PI / 2);
    ctx.fillStyle = this.team.dark;
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER_R + 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = this.team.color;
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER_R, 0, Math.PI * 2);
    ctx.fill();
    // Direction tick (facing).
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(this.face) * (PLAYER_R - 4), Math.sin(this.face) * (PLAYER_R - 4));
    ctx.lineTo(Math.cos(this.face) * (PLAYER_R + 3), Math.sin(this.face) * (PLAYER_R + 3));
    ctx.stroke();
    // Number.
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(this.number), 0, 0.5);
    ctx.restore();
    // Controlled-player ring.
    if (this.controlled) {
      ctx.strokeStyle = '#ffd75e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(this.x, this.y, PLAYER_R + 6 + Math.sin(t * 6) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      // Name tag.
      ctx.font = 'bold 11px system-ui, sans-serif';
      const tw = ctx.measureText(this.name).width;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.beginPath();
      ctx.roundRect(this.x - tw / 2 - 5, this.y - PLAYER_R - 24, tw + 10, 15, 7);
      ctx.fill();
      ctx.fillStyle = '#ffd75e';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.name, this.x, this.y - PLAYER_R - 16);
    }
    // Low-stamina warning.
    if (this.tired && this.controlled) {
      ctx.fillStyle = '#ff6b6b';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CAPEK', this.x, this.y + PLAYER_R + 14);
    }
  }
}

export function nearestPlayer(players, x, y, teamKey = null) {
  let best = null;
  let bd = Infinity;
  for (const p of players) {
    if (teamKey && p.team.key !== teamKey) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return { player: best, dist: bd };
}
