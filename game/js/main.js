// Kampung Cup — entry point: input, the game loop, boot, and the
// deterministic screenshot scenes (?shot=kickoff|attack|goal|fulltime).
// The game is a plain ES-module page: no build step, no network.

import { W, H, PITCH, GOAL } from './config.js';
import { Match, STATES } from './game.js';
import { ui } from './ui.js';
import { sfx, unlockAudio, toggleMute } from './audio.js';

const canvas = document.getElementById('game');
const match = new Match(canvas);
// Debug handle for automated play-testing (read-only from the console).
window.__match = match;
window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => window.__errors.push(`rejection: ${e.reason}`));

// --- input ---------------------------------------------------------------

const keys = new Set();
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint',
  Space: 'shoot',
  KeyX: 'pass',
  KeyC: 'tackle',
};

const input = {
  moveVector() {
    let x = 0;
    let y = 0;
    if (keys.has('left')) x -= 1;
    if (keys.has('right')) x += 1;
    if (keys.has('up')) y -= 1;
    if (keys.has('down')) y += 1;
    return { x, y };
  },
  get sprint() {
    return keys.has('sprint');
  },
  get shootHeld() {
    return keys.has('shoot');
  },
};

let shootReleasedAt = 0;

function startMatch() {
  if (match.state !== STATES.TITLE) return;
  unlockAudio();
  sfx.click();
  ui.hideOverlay();
  ui.setMessage('Kick-off! Oper dengan X, tendang dengan Spasi.');
  match.setKickoff('home');
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Enter' && match.state === STATES.TITLE) {
    startMatch();
    return;
  }
  if (e.code === 'KeyM') {
    const muted = toggleMute();
    ui.setMessage(muted ? 'Suara dimatikan (M untuk menyalakan)' : 'Suara menyala');
    return;
  }
  const action = KEYMAP[e.code];
  if (!action) return;
  if (['up', 'down', 'left', 'right'].includes(action) || action === 'shoot') e.preventDefault();
  if (action === 'shoot' && !keys.has('shoot')) {
    // Shot starts charging on keydown; release fires it (see keyup).
  }
  if (action === 'pass' && !e.repeat) {
    unlockAudio();
    if (match.state === STATES.PLAY && match.ball.owner === match.controlled) {
      match.pass(match.controlled);
    }
  }
  if (action === 'tackle' && !e.repeat) {
    unlockAudio();
    if (match.state === STATES.PLAY && match.controlled) {
      match.tackle(match.controlled);
    }
  }
  keys.add(action);
});

window.addEventListener('keyup', (e) => {
  const action = KEYMAP[e.code];
  if (!action) return;
  keys.delete(action);
  if (action === 'shoot') {
    // Release fires the charged shot.
    if (match.state === STATES.PLAY && match.ball.owner === match.controlled) {
      match.shoot(match.controlled, Math.max(0.25, match.charge));
      match.charge = 0;
      match.charging = false;
      shootReleasedAt = performance.now();
    }
  }
});

canvas.addEventListener('pointerdown', (e) => {
  unlockAudio();
  if (match.state === STATES.TITLE) {
    startMatch();
    return;
  }
  if (match.state !== STATES.PLAY) return;
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width) * W;
  const y = ((e.clientY - rect.top) / rect.height) * H;
  const me = match.controlled;
  if (me && match.ball.owner === me) {
    // Click shoots toward the pointer; nearer clicks are softer passes.
    const d = Math.hypot(x - me.x, y - me.y);
    if (d < 120) {
      // Short click = quick pass toward the click.
      const mates = match.teams.home.players;
      const foes = match.teams.away.players;
      void mates;
      void foes;
      match.pass(me);
    } else {
      const power = Math.min(1, 0.45 + d / 700);
      match.shoot(me, power, x, y);
    }
  }
});

// --- screenshot scenes ---------------------------------------------------
// ?shot=kickoff|attack|goal|fulltime renders one deterministic frame of
// the real game and stops: the screenshots are true renders of this code.

function placeForShot(players, spots) {
  players.forEach((p, i) => {
    const s = spots[i];
    if (s) p.place(s[0], s[1]);
  });
}

function setupShot(kind) {
  ui.hideOverlay();
  ui.hideBanner();
  const m = match;
  m.excitement = 0;
  if (kind === 'kickoff') {
    m.setKickoff('home');
    m.freeze = 10; // hold the countdown frame
    m.elapsed = 0;
    ui.setClock(0);
    ui.setScore(0, 0);
    ui.setHalf(1);
    ui.setMessage('Kick-off Kampung FC');
  } else if (kind === 'attack') {
    m.state = STATES.PLAY;
    m.freeze = 0;
    m.elapsed = 62; // 31:00 on the clock
    m.half = 1;
    ui.setClock(62);
    ui.setScore(0, 0);
    ui.setHalf(1);
    // Blue build-up: carrier dribbling into the box, red pressing.
    const H = m.teams.home.players;
    const A = m.teams.away.players;
    placeForShot(H, [
      [PITCH.x + 26, PITCH.y + PITCH.h / 2],
      [PITCH.x + 300, PITCH.y + 150],
      [PITCH.x + 300, PITCH.y + 450],
      [PITCH.x + 560, PITCH.y + 300],
      [PITCH.x + 690, PITCH.y + 330],
    ]);
    placeForShot(A, [
      [PITCH.x + PITCH.w - 26, PITCH.y + PITCH.h / 2],
      [PITCH.x + 700, PITCH.y + 200],
      [PITCH.x + 700, PITCH.y + 430],
      [PITCH.x + 640, PITCH.y + 380],
      [PITCH.x + 560, PITCH.y + 260],
    ]);
    const carrier = H[4];
    m.ball.reset(carrier.x + 22, carrier.y + 6);
    m.ball.owner = carrier;
    carrier.hasBall = true;
    carrier.face = 0;
    m.controlled = carrier;
    m.markControlled();
    ui.setMessage('Rudi menggiring bola ke kotak penalti!');
  } else if (kind === 'goal') {
    m.state = STATES.GOAL;
    m.freeze = 10; // hold the celebration frame
    m.elapsed = 74;
    m.score = { home: 1, away: 0 };
    ui.setScore(1, 0);
    ui.setClock(74);
    ui.setHalf(1);
    m.excitement = 1;
    const H = m.teams.home.players;
    const A = m.teams.away.players;
    placeForShot(H, [
      [PITCH.x + 40, PITCH.y + PITCH.h / 2],
      [PITCH.x + 320, PITCH.y + 160],
      [PITCH.x + 320, PITCH.y + 440],
      [PITCH.x + 700, PITCH.y + 220],
      [PITCH.x + 830, PITCH.y + 300],
    ]);
    placeForShot(A, [
      [PITCH.x + PITCH.w - 10, PITCH.y + PITCH.h / 2 + 20],
      [PITCH.x + 720, PITCH.y + 200],
      [PITCH.x + 720, PITCH.y + 420],
      [PITCH.x + 660, PITCH.y + 360],
      [PITCH.x + 600, PITCH.y + 260],
    ]);
    m.ball.reset(PITCH.x + PITCH.w - 8, PITCH.y + PITCH.h / 2 - 10);
    m.ball.lastTouch = H[4];
    m.particles.burst(PITCH.x + PITCH.w - 40, PITCH.y + PITCH.h / 2 - 60,
      ['#ffd75e', '#ffffff', '#2f7bff', '#ff6b9d'], 130, 320);
    m.particles.update(0.35); // let the confetti spread before the frame
    ui.banner('GOOOL!<small>Rudi • KAMPUNG FC</small>', 60000);
    ui.setMessage('Gol! Kampung FC 1-0');
  } else if (kind === 'fulltime') {
    m.state = STATES.FULLTIME;
    m.elapsed = 180;
    m.score = { home: 2, away: 1 };
    m.shots = { home: 9, away: 6 };
    m.possTicks = { home: 55, away: 45 };
    m.fouls = { home: 2, away: 3 };
    ui.setScore(2, 1);
    ui.setClock(180);
    ui.setHalf(3);
    ui.setStats(9, 6, 55);
    ui.setMessage('Pertandingan selesai!');
    ui.showFullTime({
      home: 2, away: 1, shotsHome: 9, shotsAway: 6, possHome: 55, foulsHome: 2, foulsAway: 3,
    });
    // Players celebrate / walk off behind the sheet.
    const H = m.teams.home.players;
    placeForShot(H, [
      [PITCH.x + 60, PITCH.y + PITCH.h / 2],
      [PITCH.x + 300, PITCH.y + 150],
      [PITCH.x + 300, PITCH.y + 450],
      [PITCH.x + 520, PITCH.y + 280],
      [PITCH.x + 560, PITCH.y + 330],
    ]);
    m.ball.reset(PITCH.x + PITCH.w / 2, PITCH.y + PITCH.h / 2);
  }
  m.draw();
  document.title = `shot:${kind}`;
}

// --- boot ----------------------------------------------------------------

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  setupShot(shot);
} else {
  ui.showTitle(startMatch);
  ui.setClock(0);
  ui.setScore(0, 0);
  ui.setHalf(1);
  ui.setStamina(100);
  // Title attract mode: draw the pitch behind the overlay.
  match.draw();
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    match.update(dt, input);
    match.draw();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

void GOAL;
void shootReleasedAt;
