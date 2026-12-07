// ball.js — ball physics: rolling friction, posts, goal-line and touchline
// detection, and the kicks (pass, through ball, shot, clearance) that set
// it moving. Possession itself lives in match.js.

import { PITCH, BALL, clamp } from './config.js';

export function createBall() {
  return {
    x: PITCH.width / 2,
    y: PITCH.height / 2,
    vx: 0, vy: 0,
    spin: 0,
    owner: null,        // player currently dribbling, or null when loose
    lastTouch: null,    // team index that touched it last
    trail: [],          // recent positions, for the motion streak
  };
}

export function placeBall(ball, x, y) {
  ball.x = x; ball.y = y;
  ball.vx = 0; ball.vy = 0;
  ball.owner = null;
  ball.trail.length = 0;
}

export function ballSpeed(ball) { return Math.hypot(ball.vx, ball.vy); }

// Strike the ball toward a point at a chosen speed, with optional error.
export function kickToward(ball, tx, ty, speed, errorRad = 0) {
  let angle = Math.atan2(ty - ball.y, tx - ball.x);
  if (errorRad > 0) angle += (Math.random() * 2 - 1) * errorRad;
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  ball.owner = null;
}

// Strike the ball along an explicit direction (shots aim by angle).
export function kickDirection(ball, angle, speed, errorRad = 0) {
  const a = angle + (errorRad > 0 ? (Math.random() * 2 - 1) * errorRad : 0);
  ball.vx = Math.cos(a) * speed;
  ball.vy = Math.sin(a) * speed;
  ball.owner = null;
}

// Advance a loose ball one step. Returns an event string when something
// notable happens: 'goal-left' | 'goal-right' | 'post' | 'out-side' |
// 'out-end-left' | 'out-end-right' | null. The caller decides restarts.
export function stepBall(ball, dt) {
  if (ball.owner) {
    // Dribbling: the ball rides just ahead of the owner's boots.
    const o = ball.owner;
    const lead = BALL.dribbleLead + Math.hypot(o.vx, o.vy) * 0.045;
    const tx = o.x + Math.cos(o.facing) * lead;
    const ty = o.y + Math.sin(o.facing) * lead;
    ball.x += (tx - ball.x) * Math.min(1, dt * 18);
    ball.y += (ty - ball.y) * Math.min(1, dt * 18);
    ball.vx = o.vx; ball.vy = o.vy;
    pushTrail(ball);
    return null;
  }

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const keep = Math.pow(BALL.friction, dt);
  ball.vx *= keep;
  ball.vy *= keep;
  if (ballSpeed(ball) < 6) { ball.vx = 0; ball.vy = 0; }
  ball.spin += ballSpeed(ball) * dt * 0.08;
  pushTrail(ball);

  const goalTop = PITCH.height / 2 - PITCH.goalWidth / 2;
  const goalBottom = PITCH.height / 2 + PITCH.goalWidth / 2;
  const inMouth = ball.y > goalTop + BALL.radius * 0.4 && ball.y < goalBottom - BALL.radius * 0.4;

  // Posts: small circles at each end of both goal mouths.
  for (const px of [0, PITCH.width]) {
    for (const py of [goalTop, goalBottom]) {
      const dx = ball.x - px, dy = ball.y - py;
      const d = Math.hypot(dx, dy);
      const minD = BALL.radius + 5;
      if (d < minD && d > 0.01 && ballSpeed(ball) > 60) {
        const nx = dx / d, ny = dy / d;
        const dot = ball.vx * nx + ball.vy * ny;
        ball.vx = (ball.vx - 2 * dot * nx) * BALL.postBounce;
        ball.vy = (ball.vy - 2 * dot * ny) * BALL.postBounce;
        ball.x = px + nx * minD;
        ball.y = py + ny * minD;
        return 'post';
      }
    }
  }

  if (ball.x < -BALL.radius) return inMouth ? 'goal-left' : 'out-end-left';
  if (ball.x > PITCH.width + BALL.radius) return inMouth ? 'goal-right' : 'out-end-right';
  if (ball.y < -BALL.radius || ball.y > PITCH.height + BALL.radius) return 'out-side';
  return null;
}

function pushTrail(ball) {
  ball.trail.push({ x: ball.x, y: ball.y });
  if (ball.trail.length > 14) ball.trail.shift();
}

// Keep the ball inside the goal net once it has crossed the line, so the
// celebration shot shows it nestling rather than rolling to the crowd.
export function settleInNet(ball, dt) {
  ball.x = clamp(ball.x, -PITCH.goalDepth + 6, PITCH.width + PITCH.goalDepth - 6);
  const goalTop = PITCH.height / 2 - PITCH.goalWidth / 2;
  const goalBottom = PITCH.height / 2 + PITCH.goalWidth / 2;
  if (ball.x < 0 || ball.x > PITCH.width) {
    ball.y = clamp(ball.y, goalTop + 8, goalBottom - 8);
  }
  ball.vx *= Math.pow(0.02, dt);
  ball.vy *= Math.pow(0.02, dt);
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
}
