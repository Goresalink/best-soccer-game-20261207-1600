// Kampung Cup — team AI: pressing, marking, support runs, goalkeepers,
// and the auto-switch that hands the player the right footballer.

import { PITCH, GOAL, PLAYER_R, clamp, dist } from './config.js';
import { nearestPlayer } from './entities.js';

function goalX(team, dir) {
  // The goal this team attacks (dir = +1 attacks right).
  return dir > 0 ? PITCH.x + PITCH.w : PITCH.x;
}

function ownGoalX(team) {
  return team.attackDir > 0 ? PITCH.x : PITCH.x + PITCH.w;
}

function formationSpot(p, ball, phase) {
  // Base formation spot, shifted toward the ball and toward the
  // attacking direction when the team has the ball.
  const attackShift = phase === 'attack' ? 0.16 : phase === 'defend' ? -0.06 : 0;
  const fx = clamp(p.homeX / PITCH.w + 0, 0, 1);
  void fx;
  const px = PITCH.x + PITCH.w * clamp((p.homeX - PITCH.x) / PITCH.w + attackShift * p.team.attackDir, 0.05, 0.95);
  const pull = 0.22;
  const py = PITCH.y + PITCH.h * clamp(
    (p.homeY - PITCH.y) / PITCH.h + ((ball.y - (PITCH.y + PITCH.h / 2)) / PITCH.h) * pull,
    0.06,
    0.94,
  );
  return { x: px, y: py };
}

// Pick the best pass receiver: a teammate ahead of the passer, open
// (not too close to a defender), preferring forward progress — and whose
// passing lane does not run through a defender.
function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

export function choosePassTarget(passer, teammates, opponents) {
  let best = null;
  let bestScore = -Infinity;
  for (const t of teammates) {
    if (t === passer) continue;
    const dx = t.x - passer.x;
    const dy = t.y - passer.y;
    const d = Math.hypot(dx, dy);
    if (d < 30 || d > 430) continue;
    const fwd = (dx * passer.team.attackDir) / d; // 1 = straight ahead
    const { dist: nearestDef } = nearestPlayer(opponents, t.x, t.y);
    // Passing lane: the closest an opponent gets to the ball's path.
    let laneClear = Infinity;
    for (const o of opponents) {
      laneClear = Math.min(laneClear, distToSegment(o.x, o.y, passer.x, passer.y, t.x, t.y));
    }
    const lanePenalty = laneClear < 34 ? (34 - laneClear) * 6 : 0;
    const score = fwd * 90 + nearestDef * 0.5 - d * 0.08 - lanePenalty;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

// Pick the best shooting target inside the goal mouth, away from the GK.
export function chooseShotTarget(shooter, gk) {
  const gx = goalX(shooter.team, shooter.team.attackDir);
  const cy = PITCH.y + PITCH.h / 2;
  const top = cy - GOAL.half + 8;
  const bot = cy + GOAL.half - 8;
  // Aim at the far post from the keeper.
  const farY = gk.y < cy ? bot : top;
  const nearY = gk.y < cy ? top : bot;
  const farDist = Math.abs(gk.y - farY);
  const aimY = farDist > 26 ? farY : (farY + nearY) / 2;
  return { x: gx + shooter.team.attackDir * 8, y: aimY };
}

// --- goalkeeper ----------------------------------------------------------

function gkThink(gk, ball, dt) {
  const gx = ownGoalX(gk.team);
  const cy = PITCH.y + PITCH.h / 2;
  const ballComing = ball.owner === null && Math.hypot(ball.vx, ball.vy) > 220;
  const towardGoal =
    (gk.team.attackDir > 0 && ball.vx < -40) || (gk.team.attackDir < 0 && ball.vx > 40);
  const closeX = Math.abs(ball.x - gx) < 260;
  if (ballComing && towardGoal && closeX && ball.z < 60) {
    // Dive: rush to the interception point on the goal line.
    const tHit = Math.abs(ball.vx) > 1 ? Math.abs((gx - ball.x) / ball.vx) : 0;
    const iy = clamp(ball.y + ball.vy * Math.min(tHit, 0.9), cy - GOAL.half - 6, cy + GOAL.half + 6);
    gk.seek(gx - gk.team.attackDir * 6, iy, dt, true);
    return;
  }
  // Shuffle along the line, tracking the ball, staying goal-side.
  const trackY = clamp(ball.y, cy - GOAL.half - 10, cy + GOAL.half + 10);
  const depth = clamp(Math.abs(ball.x - gx) / 500, 0, 1) * 26;
  gk.seek(gx - gk.team.attackDir * (4 + depth), trackY, dt, false);
  // If the ball is loose and very close, smother it.
  if (ball.owner === null && dist(gk.x, gk.y, ball.x, ball.y) < PLAYER_R + 26 && ball.z < 40) {
    gk.seek(ball.x, ball.y, dt, true);
  }
}

// --- outfield AI ---------------------------------------------------------

function outfieldThink(p, ball, mates, foes, phase, dt, controlled) {
  if (controlled) return; // the human drives this one
  const hasBall = ball.owner && ball.owner.team === p.team;
  const myBall = ball.owner === p;

  if (myBall) {
    // AI ball carrier: dribble toward goal, shoot when close, pass when pressed.
    const gx = goalX(p.team, p.team.attackDir);
    const cy = PITCH.y + PITCH.h / 2;
    const dGoal = dist(p.x, p.y, gx, cy);
    const { dist: nearestFoe } = nearestPlayer(foes, p.x, p.y);
    p._aiTimer = (p._aiTimer ?? 0) - dt;
    if (dGoal < 210 && p._aiTimer <= 0) {
      p._aiAction = 'shoot';
      p._aiTimer = 0.9;
    } else if (nearestFoe < 42 && p._aiTimer <= 0) {
      p._aiAction = 'pass';
      p._aiTimer = 0.9;
    } else if (p._aiTimer <= 0) {
      p._aiAction = 'dribble';
      p._aiTimer = 0.5;
    }
    if (p._aiAction === 'dribble') {
      // Weave slightly toward goal, away from the nearest defender.
      const foe = nearestPlayer(foes, p.x, p.y).player;
      let ty = cy + (p.y > cy ? -40 : 40) * 0.4;
      if (foe) {
        const away = p.y < foe.y ? -1 : 1;
        ty = clamp(p.y + away * 90, PITCH.y + 30, PITCH.y + PITCH.h - 30);
      }
      p.seek(p.x + p.team.attackDir * 140, ty, dt, false);
    }
    return;
  }

  if (hasBall) {
    // Support run: get open ahead of the ball.
    const spot = formationSpot(p, ball, 'attack');
    const ahead = p.team.attackDir > 0
      ? Math.max(spot.x, ball.x + 60)
      : Math.min(spot.x, ball.x - 60);
    p.seek(ahead, spot.y, dt, false);
    return;
  }

  // Defending.
  const pressers = mates.filter((m) => !m.isGK && !m.controlled)
    .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
  const iAmPresser = pressers[0] === p || pressers[1] === p;
  if (iAmPresser && ball.owner) {
    // Press the carrier, goal-side.
    const gx = ownGoalX(p.team);
    const px = ball.x + (gx - ball.x) * 0.06;
    p.seek(px, ball.y + (p === pressers[1] ? (p.y < ball.y ? -46 : 46) : 0), dt, dist(p.x, p.y, ball.x, ball.y) > 90);
  } else if (ball.owner === null) {
    // Loose ball: the intended pass receiver runs to meet it, else the
    // nearest outfielder chases it.
    if (ball.intended === p) {
      p.seek(ball.x, ball.y, dt, true);
      return;
    }
    const chasers = mates.filter((m) => !m.isGK && !m.controlled)
      .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
    if (chasers[0] === p) p.seek(ball.x, ball.y, dt, true);
    else {
      const spot = formationSpot(p, ball, 'defend');
      p.seek(spot.x, spot.y, dt, false);
    }
  } else {
    // Mark: stay goal-side of the formation spot.
    const spot = formationSpot(p, ball, 'defend');
    p.seek(spot.x, spot.y, dt, false);
  }
}

export function thinkTeam(teamPlayers, mates, foes, ball, dt, controlled) {
  const phase = ball.owner ? (ball.owner.team === teamPlayers[0].team ? 'attack' : 'defend') : 'loose';
  for (const p of teamPlayers) {
    if (p.isGK) gkThink(p, ball, dt);
    else outfieldThink(p, ball, mates, foes, phase, dt, controlled === p);
  }
}

// Who should the human control right now?
export function pickControlled(teamPlayers, ball) {
  if (ball.owner && ball.owner.team === teamPlayers[0].team) {
    return ball.owner; // attacking: drive the carrier
  }
  // Defending / loose: nearest outfielder to the ball.
  const out = teamPlayers.filter((p) => !p.isGK);
  let best = out[0];
  let bd = Infinity;
  for (const p of out) {
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}
