// Kampung Cup — shared constants, pitch geometry and team data.
// All units are canvas pixels on a 960x600 pitch; the match clock is
// simulated (180 real seconds = 90 match minutes).

export const W = 960;
export const H = 600;

// Pitch margins and goal geometry.
export const PITCH = { x: 44, y: 40, w: 872, h: 520 };
export const GOAL = { half: 62, depth: 26 }; // mouth half-height, net depth
export const BALL_R = 7;
export const PLAYER_R = 15;

// Match timing: real seconds -> match minutes.
export const MATCH_SECONDS = 180; // full match, real time
export const HALF_SECONDS = MATCH_SECONDS / 2;
export const KICKOFF_FREEZE = 1.1; // seconds of countdown after kickoff / goal

// Player physics.
export const PHYS = {
  accel: 1500, // px/s^2 while running
  maxSpeed: 205, // px/s walk
  sprintSpeed: 268, // px/s
  sprintDrain: 22, // stamina / s
  staminaRegen: 13, // stamina / s when not sprinting
  staminaMinSprint: 12, // need at least this to sprint
  friction: 2.6, // ball rolling friction (1/s)
  ballMaxSpeed: 640,
  kickPower: 520, // shot speed
  passPower: 330,
  tackleRange: 30,
  tackleCooldown: 1.4,
};

export const TEAMS = {
  home: {
    key: 'home',
    name: 'KAMPUNG FC',
    short: 'KPG',
    color: '#2f7bff',
    dark: '#1748b5',
    trim: '#ffffff',
    attackDir: 1, // attacks right in the 1st half
  },
  away: {
    key: 'away',
    name: 'RIMBA UTD',
    short: 'RMB',
    color: '#ff4d4d',
    dark: '#a11f1f',
    trim: '#ffffff',
    attackDir: -1,
  },
};

// Formation spots, as fractions of the pitch (x along attack direction,
// y across). Roles: GK, DF, DF, MF, FW.
export const FORMATION = [
  { role: 'GK', x: 0.045, y: 0.5 },
  { role: 'DF', x: 0.22, y: 0.26 },
  { role: 'DF', x: 0.22, y: 0.74 },
  { role: 'MF', x: 0.46, y: 0.5 },
  { role: 'FW', x: 0.68, y: 0.5 },
];

export const NAMES = {
  home: ['Budi', 'Agus', 'Slamet', 'Joko', 'Rudi'],
  away: ['Andi', 'Dedi', 'Fajar', 'Made', 'Putu'],
};

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
export const rand = (lo, hi) => lo + Math.random() * (hi - lo);
