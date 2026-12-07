// Kampung Cup — the match itself: state machine, rules, set pieces,
// shooting / passing / tackling, and the stats the result sheet shows.

import {
  W, H, PITCH, GOAL, BALL_R, PLAYER_R, PHYS, TEAMS, FORMATION, NAMES,
  MATCH_SECONDS, HALF_SECONDS, KICKOFF_FREEZE, clamp, dist, rand,
} from './config.js';
import { Ball, Player, nearestPlayer } from './entities.js';
import { thinkTeam, pickControlled, choosePassTarget, chooseShotTarget } from './ai.js';
import { drawPitch, drawGoals, drawCrowd, Particles } from './pitch.js';
import { sfx } from './audio.js';
import { ui } from './ui.js';

export const STATES = {
  TITLE: 'title',
  KICKOFF: 'kickoff',
  PLAY: 'play',
  GOAL: 'goal',
  HALF: 'half',
  FULLTIME: 'fulltime',
  FREEKICK: 'freekick',
};

export class Match {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ball = new Ball();
    this.particles = new Particles();
    this.state = STATES.TITLE;
    this.elapsed = 0; // real seconds of play (both halves)
    this.half = 1;
    this.score = { home: 0, away: 0 };
    this.shots = { home: 0, away: 0 };
    this.fouls = { home: 0, away: 0 };
    this.possTicks = { home: 0, away: 0 };
    this.freeze = 0; // countdown during kickoff / goal / free-kick setup
    this.excitement = 0;
    this.time = 0;
    this.kickoffTeam = 'home';
    this.controlled = null;
    this.charge = 0; // shot charge 0..1 while Space is held
    this.charging = false;
    this.teams = this.buildTeams();
    this.setKickoff('home');
    this.possessionLeader = 'home';
  }

  buildTeams() {
    const out = {};
    for (const key of ['home', 'away']) {
      const team = TEAMS[key];
      const players = FORMATION.map((f, i) => new Player(team, i, f.role, NAMES[key][i], i === 0 ? 1 : i + 1));
      out[key] = { ...team, players };
    }
    return out;
  }

  allPlayers() {
    return [...this.teams.home.players, ...this.teams.away.players];
  }

  // --- formations ---------------------------------------------------------

  placeFormation(kickoffTeamKey) {
    const atk = (teamKey) => (this.half === 1 ? TEAMS[teamKey].attackDir : -TEAMS[teamKey].attackDir);
    for (const key of ['home', 'away']) {
      const dir = atk(key);
      const team = this.teams[key];
      team.players.forEach((p, i) => {
        const f = FORMATION[i];
        // Mirror x for the defending direction; formation x is measured
        // from the team's own goal toward the goal it attacks.
        const fx = dir > 0 ? f.x : 1 - f.x;
        const x = PITCH.x + PITCH.w * fx;
        const y = PITCH.y + PITCH.h * f.y;
        p.place(x, y);
        p.face = dir > 0 ? 0 : Math.PI;
        p.stamina = Math.min(100, p.stamina + 25);
        p._aiTimer = 0;
        p._aiAction = null;
      });
    }
    // Kickoff: the taker's FW stands at the centre spot, partner MF beside.
    const kt = this.teams[kickoffTeamKey];
    const fw = kt.players.find((p) => p.role === 'FW');
    const mf = kt.players.find((p) => p.role === 'MF');
    fw.place(PITCH.x + PITCH.w / 2 - 14 * atk(kickoffTeamKey), PITCH.y + PITCH.h / 2);
    mf.place(PITCH.x + PITCH.w / 2 - 60 * atk(kickoffTeamKey), PITCH.y + PITCH.h / 2 + 34);
    this.ball.reset(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2);
    this.ball.owner = fw;
    fw.hasBall = true;
    this.controlled = kickoffTeamKey === 'home' ? fw : pickControlled(this.teams.home.players, this.ball);
    this.markControlled();
  }

  setKickoff(teamKey) {
    this.kickoffTeam = teamKey;
    this.placeFormation(teamKey);
    this.state = STATES.KICKOFF;
    this.freeze = KICKOFF_FREEZE;
    ui.setMessage(teamKey === 'home' ? 'Kick-off Kampung FC — tekan Spasi untuk oper!' : 'Kick-off Rimba Utd — rebut bolanya!');
  }

  markControlled() {
    for (const p of this.allPlayers()) p.controlled = false;
    if (this.controlled) this.controlled.controlled = true;
  }

  switchControl() {
    const next = pickControlled(this.teams.home.players, this.ball);
    if (next === this.controlled) return;
    // Hysteresis: only switch to a new defender when it is clearly closer,
    // but always take the ball carrier the moment we win the ball.
    if (this.ball.owner && this.ball.owner.team.key === 'home') {
      this.controlled = this.ball.owner;
      this.markControlled();
      return;
    }
    if (!this.controlled) {
      this.controlled = next;
      this.markControlled();
      return;
    }
    const dCur = dist(this.controlled.x, this.controlled.y, this.ball.x, this.ball.y);
    const dNext = dist(next.x, next.y, this.ball.x, this.ball.y);
    if (dNext < dCur - 40) {
      this.controlled = next;
      this.markControlled();
    }
  }

  // --- actions ------------------------------------------------------------

  shoot(shooter, power, aimX, aimY) {
    if (!shooter || this.ball.owner !== shooter) return false;
    const gx = shooter.team.attackDir > 0 ? PITCH.x + PITCH.w : PITCH.x;
    const cy = PITCH.y + PITCH.h / 2;
    let tx = aimX;
    let ty = aimY;
    if (tx === undefined) {
      const gk = this.teams[shooter.team.key === 'home' ? 'away' : 'home'].players[0];
      const t = chooseShotTarget(shooter, gk);
      tx = t.x;
      ty = t.y;
    }
    const angle = Math.atan2(ty - shooter.y, tx - shooter.x);
    const p = 300 + power * (PHYS.kickPower - 300);
    this.ball.kick(angle, p, shooter);
    shooter.hasBall = false;
    this.shots[shooter.team.key]++;
    this.particles.dust(shooter.x, shooter.y);
    sfx.kick(0.4 + power * 0.6);
    ui.setMessage(`${shooter.name} menendang!`);
    return true;
  }

  pass(passer, target = null) {
    if (!passer || this.ball.owner !== passer) return false;
    const mates = this.teams[passer.team.key].players;
    const foes = this.teams[passer.team.key === 'home' ? 'away' : 'home'].players;
    const recv = target ?? choosePassTarget(passer, mates, foes);
    if (!recv) return false;
    const angle = Math.atan2(recv.y - passer.y, recv.x - passer.x);
    const d = dist(passer.x, passer.y, recv.x, recv.y);
    const power = clamp(PHYS.passPower * (0.7 + d / 500), 220, 460);
    this.ball.kick(angle, power, passer);
    this.ball.vz = 0; // passes stay on the ground
    passer.hasBall = false;
    this._passReceiver = recv;
    this.ball.intended = recv; // the receiver runs to meet the pass
    sfx.pass();
    return true;
  }

  tackle(tackler) {
    if (!tackler || tackler.tackleCd > 0 || tackler.isGK) return;
    tackler.tackleCd = PHYS.tackleCooldown;
    tackler.slideT = 0.45;
    tackler.vx += Math.cos(tackler.face) * 260;
    tackler.vy += Math.sin(tackler.face) * 260;
    const carrier = this.ball.owner;
    if (!carrier || carrier.team === tackler.team) return;
    const d = dist(tackler.x, tackler.y, carrier.x, carrier.y);
    if (d > PHYS.tackleRange + 14) return;
    // Clean tackle only when arriving from the front/side; from behind
    // (within 50 deg of the carrier's back) it is a foul.
    const toCarrier = Math.atan2(carrier.y - tackler.y, carrier.x - tackler.x);
    let diff = Math.abs(toCarrier - carrier.face);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    const fromBehind = diff > Math.PI - 0.9;
    if (fromBehind && Math.random() < 0.75) {
      this.foul(tackler, carrier);
      return;
    }
    // Steal: ball pops loose in front of the tackler.
    carrier.hasBall = false;
    this.ball.owner = null;
    this.ball.x = carrier.x + Math.cos(tackler.face) * 22;
    this.ball.y = carrier.y + Math.sin(tackler.face) * 22;
    this.ball.vx = Math.cos(tackler.face) * 200;
    this.ball.vy = Math.sin(tackler.face) * 200;
    this.ball.lastTouch = tackler;
    this.particles.dust(carrier.x, carrier.y);
    sfx.kick(0.3);
    ui.setMessage(`${tackler.name} merebut bola!`);
  }

  foul(tackler, carrier) {
    const victimTeam = carrier.team.key;
    this.fouls[tackler.team.key]++;
    sfx.foul();
    ui.banner('⚠ PELANGGARAN!', 1400);
    ui.setMessage(`Pelanggaran oleh ${tackler.name} — tendangan bebas untuk ${TEAMS[victimTeam].name}`);
    this.setupFreeKick(victimTeam, carrier.x, carrier.y);
  }

  setupFreeKick(teamKey, fx, fy) {
    // Ball placed at the foul spot; the fouled team's nearest player takes it.
    const team = this.teams[teamKey];
    const taker = nearestPlayer(team.players, fx, fy).player;
    for (const p of this.allPlayers()) {
      if (p === taker) continue;
      // Everyone else retreats 60px from the spot.
      const d = dist(p.x, p.y, fx, fy);
      if (d < 70) {
        const a = Math.atan2(p.y - fy, p.x - fx);
        p.place(fx + Math.cos(a) * 80, clamp(fy + Math.sin(a) * 80, PITCH.y + 20, PITCH.y + PITCH.h - 20));
      }
    }
    taker.place(clamp(fx, PITCH.x + 24, PITCH.x + PITCH.w - 24), clamp(fy, PITCH.y + 24, PITCH.y + PITCH.h - 24));
    this.ball.reset(taker.x + taker.team.attackDir * 18, taker.y);
    this.ball.owner = taker;
    taker.hasBall = true;
    this.state = STATES.FREEKICK;
    this.freeze = 1.0;
    this.controlled = teamKey === 'home' ? taker : pickControlled(this.teams.home.players, this.ball);
    this.markControlled();
  }

  // --- goals, out of bounds ----------------------------------------------

  goalScored(teamKey) {
    this.score[teamKey]++;
    ui.setScore(this.score.home, this.score.away);
    this.state = STATES.GOAL;
    this.freeze = 2.6;
    this.excitement = 1;
    const scorer = this.ball.lastTouch;
    const name = scorer ? scorer.name : TEAMS[teamKey].name;
    ui.banner(`GOOOL!<small>${name} • ${TEAMS[teamKey].name}</small>`, 2400);
    ui.setMessage(`Gol! ${TEAMS[teamKey].name} ${this.score.home}-${this.score.away}`);
    this.particles.burst(
      this.ball.x, this.ball.y - 40,
      ['#ffd75e', '#ffffff', TEAMS[teamKey].color, '#ff6b9d'],
      130, 320,
    );
    sfx.goal();
  }

  checkGoalAndBounds() {
    const b = this.ball;
    const cy = PITCH.y + PITCH.h / 2;
    const leftLine = PITCH.x;
    const rightLine = PITCH.x + PITCH.w;
    // Goal: ball crosses the line inside the mouth, low enough.
    if (b.z < 44) {
      if (b.x < leftLine - 4 && Math.abs(b.y - cy) < GOAL.half - 2) return this.goalScored('away');
      if (b.x > rightLine + 4 && Math.abs(b.y - cy) < GOAL.half - 2) return this.goalScored('home');
    }
    // Posts: bounce off the post tips.
    for (const gx of [leftLine, rightLine]) {
      for (const py of [cy - GOAL.half, cy + GOAL.half]) {
        const d = dist(b.x, b.y, gx, py);
        if (d < BALL_R + 5 && b.z < 30) {
          const a = Math.atan2(b.y - py, b.x - gx);
          b.x = gx + Math.cos(a) * (BALL_R + 6);
          b.y = py + Math.sin(a) * (BALL_R + 6);
          const sp = Math.hypot(b.vx, b.vy) * 0.7;
          b.vx = Math.cos(a) * sp;
          b.vy = Math.sin(a) * sp;
          sfx.bounce();
          this.particles.dust(b.x, b.y);
        }
      }
    }
    // Behind the goal but outside the mouth: goal kick / corner.
    if (b.x < leftLine - 10 || b.x > rightLine + 10) {
      const attackingRight = b.x > rightLine;
      const last = b.lastTouch;
      const attackTeamKey = attackingRight ? 'home' : 'away';
      const defTeamKey = attackingRight ? 'away' : 'home';
      // Corner when the attacker touched it last, else goal kick.
      if (last && last.team.key === attackTeamKey) this.setupCorner(attackTeamKey, attackingRight);
      else this.setupGoalKick(defTeamKey, attackingRight);
      return;
    }
    // Sidelines: throw-in for the team that did not touch it last.
    if (b.y < PITCH.y - 4 || b.y > PITCH.y + PITCH.h + 4) {
      const last = b.lastTouch;
      const throwTeamKey = last ? (last.team.key === 'home' ? 'away' : 'home') : 'home';
      this.setupThrowIn(throwTeamKey, clamp(b.x, PITCH.x + 30, PITCH.x + PITCH.w - 30), b.y < PITCH.y ? PITCH.y + 14 : PITCH.y + PITCH.h - 14);
    }
  }

  setupGoalKick(teamKey, fromRight) {
    const team = this.teams[teamKey];
    const gk = team.players[0];
    const gx = fromRight ? PITCH.x + PITCH.w - 60 : PITCH.x + 60;
    gk.place(gx, PITCH.y + PITCH.h / 2);
    this.ball.reset(gx + (fromRight ? -20 : 20), PITCH.y + PITCH.h / 2);
    this.ball.owner = gk;
    gk.hasBall = true;
    this.state = STATES.KICKOFF;
    this.freeze = 0.9;
    ui.setMessage(`Tendangan gawang — ${team.name}`);
    this.controlled = teamKey === 'home' ? gk : pickControlled(this.teams.home.players, this.ball);
    this.markControlled();
  }

  setupCorner(teamKey, fromRight) {
    const team = this.teams[teamKey];
    const taker = team.players.find((p) => p.role === 'MF');
    const cx = fromRight ? PITCH.x + PITCH.w - 14 : PITCH.x + 14;
    const cy = this.ball.y < PITCH.y + PITCH.h / 2 ? PITCH.y + 14 : PITCH.y + PITCH.h - 14;
    taker.place(cx, cy);
    this.ball.reset(cx, cy);
    this.ball.owner = taker;
    taker.hasBall = true;
    // Crowd the box: forwards and defenders drift toward the goal.
    const gx = fromRight ? PITCH.x : PITCH.x + PITCH.w;
    for (const p of this.allPlayers()) {
      if (p === taker) continue;
      if (p.role === 'FW' || p.role === 'DF') {
        p.place(clamp(gx + (fromRight ? 1 : -1) * rand(90, 190), PITCH.x + 30, PITCH.x + PITCH.w - 30),
          clamp(PITCH.y + PITCH.h / 2 + rand(-110, 110), PITCH.y + 30, PITCH.y + PITCH.h - 30));
      }
    }
    this.state = STATES.KICKOFF;
    this.freeze = 0.9;
    ui.setMessage(`Tendangan sudut — ${team.name}`);
    this.controlled = teamKey === 'home' ? taker : pickControlled(this.teams.home.players, this.ball);
    this.markControlled();
  }

  setupThrowIn(teamKey, tx, ty) {
    const team = this.teams[teamKey];
    const taker = nearestPlayer(team.players, tx, ty).player;
    taker.place(clamp(tx, PITCH.x + 20, PITCH.x + PITCH.w - 20), ty);
    this.ball.reset(taker.x, taker.y);
    this.ball.owner = taker;
    taker.hasBall = true;
    this.state = STATES.KICKOFF;
    this.freeze = 0.8;
    ui.setMessage(`Lemparan ke dalam — ${team.name}`);
    this.controlled = teamKey === 'home' ? taker : pickControlled(this.teams.home.players, this.ball);
    this.markControlled();
  }

  // --- ball pickup ---------------------------------------------------------

  tryPickup() {
    const b = this.ball;
    if (b.owner || b.z > 40) return;
    const speed = Math.hypot(b.vx, b.vy);
    for (const p of this.allPlayers()) {
      if (p === b.noCatch) continue; // kicker's grace period
      if (p.slideT > 0) continue;
      const d = dist(p.x, p.y, b.x, b.y);
      const catchR = p.isGK ? PLAYER_R + 16 : PLAYER_R + 9;
      if (d < catchR && (speed < 420 || p.isGK)) {
        b.owner = p;
        p.hasBall = true;
        b.vx = 0;
        b.vy = 0;
        b.vz = 0;
        b.z = 0;
        b.intended = null;
        if (this._passReceiver === p) this._passReceiver = null;
        if (p.team.key === 'home') this.switchControl();
        return;
      }
      // Fast ball: deflect slightly off a defender's foot.
      if (d < catchR + 4 && speed >= 420 && !p.isGK && Math.random() < 0.3) {
        b.vx *= -0.25;
        b.vy = (Math.random() - 0.5) * 200;
        sfx.bounce();
      }
    }
  }

  // --- halves / full time --------------------------------------------------

  endHalf() {
    sfx.whistle(2);
    if (this.half === 1) {
      this.half = 2;
      ui.setHalf(2);
      this.state = STATES.HALF;
      ui.setMessage('Babak pertama selesai');
      ui.showHalfTime(this.score.home, this.score.away, () => {
        ui.hideOverlay();
        sfx.whistle(1);
        this.setKickoff(this.kickoffTeam === 'home' ? 'away' : 'home');
      });
    } else {
      this.fullTime();
    }
  }

  fullTime() {
    this.state = STATES.FULLTIME;
    ui.setHalf(3);
    sfx.fullTime();
    const poss = this.possession();
    ui.showFullTime({
      home: this.score.home,
      away: this.score.away,
      shotsHome: this.shots.home,
      shotsAway: this.shots.away,
      possHome: poss,
      foulsHome: this.fouls.home,
      foulsAway: this.fouls.away,
    });
    ui.setMessage('Pertandingan selesai!');
  }

  possession() {
    const total = this.possTicks.home + this.possTicks.away;
    if (total === 0) return 50;
    return Math.round((this.possTicks.home / total) * 100);
  }

  // --- per-frame update ----------------------------------------------------

  update(dt, input) {
    this.time += dt;
    this.excitement = Math.max(0, this.excitement - dt * 0.25);
    this.particles.update(dt);

    if (this.state === STATES.TITLE || this.state === STATES.HALF || this.state === STATES.FULLTIME) {
      // Idle attract mode: players hold formation, ball rests at centre.
      return;
    }

    if (this.freeze > 0) {
      this.freeze -= dt;
      if (this.freeze <= 0 && (this.state === STATES.KICKOFF || this.state === STATES.FREEKICK)) {
        this.state = STATES.PLAY;
        if (this.state === STATES.PLAY) sfx.whistle(1);
      }
      // During a freeze, players still settle into place.
      for (const p of this.allPlayers()) p.step(dt);
      return;
    }

    if (this.state === STATES.GOAL) {
      for (const p of this.allPlayers()) p.step(dt);
      this.ball.update(dt);
      if (this.freeze <= 0) {
        // After the celebration, kick off for the team that conceded.
        const conceded = this.ball.lastTouch && this.ball.lastTouch.team.key === 'home' ? 'away' : 'home';
        const scoredTeam = this.score.home > this.score.away ? 'home' : 'away';
        void scoredTeam;
        this.setKickoff(conceded);
      }
      return;
    }

    if (this.state !== STATES.PLAY) return;

    // Clock.
    this.elapsed += dt;
    if (this.ball.owner) this.possTicks[this.ball.owner.team.key]++;
    if (this.elapsed >= MATCH_SECONDS) {
      this.elapsed = MATCH_SECONDS;
      ui.setClock(this.elapsed);
      this.endHalf();
      return;
    }

    // --- human control ---------------------------------------------------
    const me = this.controlled;
    if (me && this.ball.owner === me) {
      // Charge a shot while Space is held.
      if (input.shootHeld) {
        this.charging = true;
        this.charge = Math.min(1, this.charge + dt * 1.4);
        // Charging slows the carrier a little.
        me.sprinting = false;
      }
    } else {
      this.charging = false;
      this.charge = 0;
    }

    if (me) {
      const mv = input.moveVector();
      if (mv.x !== 0 || mv.y !== 0) {
        const len = Math.hypot(mv.x, mv.y);
        const tx = me.x + (mv.x / len) * 120;
        const ty = me.y + (mv.y / len) * 120;
        me.seek(tx, ty, dt, input.sprint);
      } else {
        me.vx *= Math.max(0, 1 - 8 * dt);
        me.vy *= Math.max(0, 1 - 8 * dt);
      }
      if (this.ball.owner === me) me.face = mv.x !== 0 || mv.y !== 0 ? Math.atan2(mv.y, mv.x) : me.face;
    }

    // --- AI --------------------------------------------------------------
    thinkTeam(this.teams.home.players, this.teams.home.players, this.teams.away.players, this.ball, dt, this.controlled);
    thinkTeam(this.teams.away.players, this.teams.away.players, this.teams.home.players, this.ball, dt, null);
    // AI carriers act on their chosen action.
    for (const p of this.teams.away.players) {
      if (p._aiAction === 'shoot' && this.ball.owner === p) {
        this.shoot(p, 0.75 + Math.random() * 0.25);
        p._aiAction = null;
      } else if (p._aiAction === 'pass' && this.ball.owner === p) {
        this.pass(p);
        p._aiAction = null;
      }
    }
    for (const p of this.teams.home.players) {
      if (p !== this.controlled && p._aiAction === 'shoot' && this.ball.owner === p) {
        this.shoot(p, 0.7);
        p._aiAction = null;
      } else if (p !== this.controlled && p._aiAction === 'pass' && this.ball.owner === p) {
        this.pass(p);
        p._aiAction = null;
      }
    }

    // --- physics -----------------------------------------------------------
    for (const p of this.allPlayers()) p.step(dt);
    this.ball.update(dt);
    this.tryPickup();
    this.checkGoalAndBounds();

    // Auto-switch control when the ball changes hands.
    if (this.state === STATES.PLAY) this.switchControl();

    // HUD.
    ui.setClock(this.elapsed);
    ui.setStats(this.shots.home, this.shots.away, this.possession());
    if (this.controlled) ui.setStamina(this.controlled.stamina);
  }

  // --- drawing ---------------------------------------------------------------

  draw() {
    const ctx = this.ctx;
    drawPitch(ctx);
    drawGoals(ctx);
    drawCrowd(ctx, this.time, this.excitement);
    // Players sorted by y so nearer ones draw on top.
    const players = this.allPlayers().slice().sort((a, b) => a.y - b.y);
    for (const p of players) p.draw(ctx, this.time);
    this.ball.draw(ctx);
    // Shot-charge meter above the carrier.
    if (this.charging && this.controlled && this.ball.owner === this.controlled) {
      const p = this.controlled;
      const w = 54;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.beginPath();
      ctx.roundRect(p.x - w / 2, p.y - PLAYER_R - 40, w, 8, 4);
      ctx.fill();
      ctx.fillStyle = this.charge > 0.7 ? '#ff5b5b' : '#ffd75e';
      ctx.beginPath();
      ctx.roundRect(p.x - w / 2 + 1, p.y - PLAYER_R - 39, (w - 2) * this.charge, 6, 3);
      ctx.fill();
    }
    this.particles.draw(ctx);
    // Kickoff countdown.
    if (this.state === STATES.KICKOFF && this.freeze > 0.3) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.arc(W / 2, H / 2 - 90, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '900 34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.freeze > 0.75 ? '3' : this.freeze > 0.4 ? '2' : '1', W / 2, H / 2 - 88);
    }
  }
}
