// config.js — every tunable number for the match in one place.
// World units are pixels on a 1050x680 pitch (roughly 10 px per metre).

export const PITCH = {
  width: 1050,
  height: 680,
  marginX: 65,          // canvas space left/right of the touchlines for goals + crowd
  marginTop: 78,        // room for the scoreboard
  marginBottom: 42,
  goalWidth: 150,       // mouth of the goal, vertically centred
  goalDepth: 34,
  boxWidth: 150,        // penalty box depth from each goal line
  boxHeight: 360,
  sixYardWidth: 58,
  sixYardHeight: 200,
  spotDistance: 105,    // penalty spot from the goal line
  centreRadius: 88,
  cornerRadius: 14,
};

export const VIEW = {
  width: PITCH.width + PITCH.marginX * 2,
  height: PITCH.height + PITCH.marginTop + PITCH.marginBottom,
};

export const MATCH = {
  halfSeconds: 75,        // real seconds per half; the clock shows match minutes
  clockScale: 45 / 75,    // match minutes per real second, so a half reads 0'..45'
  kickoffPause: 1.6,      // seconds of stillness before each kickoff
  goalCelebration: 3.2,   // seconds the GOAL banner + confetti run
  halfTimePause: 3.0,
  fullTimePause: 9999,    // waits for the player to restart
};

export const TEAMS = [
  {
    id: 'home',
    name: 'Harbour Lights',
    short: 'HAR',
    shirt: '#f5c542',
    shirtDark: '#c9931a',
    shorts: '#173a6b',
    socks: '#f5c542',
    skinTones: ['#f2c79b', '#c68642', '#8d5524', '#ffdbac', '#e0ac69'],
    attackDir: 1,         // home attacks the right-hand goal in the first half
  },
  {
    id: 'away',
    name: 'Ember Athletic',
    short: 'EMB',
    shirt: '#d64541',
    shirtDark: '#a02c29',
    shorts: '#1c1c22',
    socks: '#d64541',
    skinTones: ['#8d5524', '#f2c79b', '#e0ac69', '#c68642', '#ffdbac'],
    attackDir: -1,
  },
];

// 5-a-side shape: goalkeeper, two defenders, one midfielder, one forward.
// x is measured from the team's own goal line as a fraction of pitch length,
// y as a fraction of pitch width. Mirrored automatically by attack direction.
export const FORMATION = [
  { role: 'GK', x: 0.035, y: 0.50, pace: 0.82 },
  { role: 'DF', x: 0.20, y: 0.28, pace: 0.94 },
  { role: 'DF', x: 0.20, y: 0.72, pace: 0.94 },
  { role: 'MF', x: 0.42, y: 0.50, pace: 1.00 },
  { role: 'FW', x: 0.62, y: 0.50, pace: 1.05 },
];

export const PLAYER = {
  radius: 13,
  walkSpeed: 168,         // px per second
  sprintSpeed: 262,
  aiSpeed: 196,
  aiSprintSpeed: 248,
  accel: 1400,
  staminaMax: 100,
  sprintDrain: 26,        // per second while sprinting
  staminaRegen: 13,       // per second while not sprinting
  tiredBelow: 22,         // under this, sprint is weak and shots wobble
  controlRadius: 24,      // how close the ball must be to be dribbled
  tackleRadius: 30,
  tackleCooldown: 0.85,
  switchCooldown: 0.25,
};

export const BALL = {
  radius: 8,
  friction: 0.55,         // velocity kept per second on the grass
  maxSpeed: 980,
  passSpeed: 430,
  throughSpeed: 520,
  shotMinSpeed: 520,
  shotMaxSpeed: 940,
  clearanceSpeed: 640,
  postBounce: 0.62,
  dribbleLead: 20,        // ball sits this far ahead of the dribbler's boots
  pickupSpeed: 330,       // faster than this and a touch only deflects the ball
};

export const DIFFICULTY = {
  amateur: { label: 'Amateur', aiSpeedMul: 0.86, pressers: 1, shotError: 0.16, keeperReach: 0.8 },
  pro: { label: 'Pro', aiSpeedMul: 1.0, pressers: 2, shotError: 0.09, keeperReach: 1.0 },
  legend: { label: 'Legend', aiSpeedMul: 1.1, pressers: 2, shotError: 0.045, keeperReach: 1.18 },
};

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
export const lerp = (a, b, t) => a + (b - a) * t;
