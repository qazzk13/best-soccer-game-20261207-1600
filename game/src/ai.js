// ai.js — how the computer thinks: shape-keeping when the ball is far,
// pressing when it is near, decisions on the ball (dribble, pass, shoot),
// and a goalkeeper who tracks the ball and dives at shots.

import { PITCH, PLAYER, BALL, clamp, dist } from './config.js';
import { moveToward, speedOf } from './players.js';
import { kickToward, kickDirection, ballSpeed } from './ball.js';

// Where an off-ball player wants to stand: their formation home, shifted
// toward the ball so the whole team squeezes up or drops off together.
export function shapeTarget(p, ball, attackDir, teamHasBall) {
  const squeeze = teamHasBall ? 0.34 : 0.22;
  const shiftX = (ball.x - PITCH.width / 2) * squeeze;
  const shiftY = (ball.y - PITCH.height / 2) * 0.18;
  return {
    x: clamp(p.home.x + shiftX, 30, PITCH.width - 30),
    y: clamp(p.home.y + shiftY, 36, PITCH.height - 36),
  };
}

// Goalkeeper: guards an arc in front of goal, follows the ball's height,
// comes out for loose balls in the box, dives at fast shots.
export function updateKeeper(keeper, ball, attackDir, dt, difficulty, events) {
  const goalX = attackDir > 0 ? 0 : PITCH.width;
  const mouthY = PITCH.height / 2;
  const ballDist = dist(keeper.x, keeper.y, ball.x, ball.y);
  const speed = PLAYER.aiSpeed * keeper.pace;

  if (ball.owner === keeper) {
    // Distribution: roll or punt it to a teammate in space.
    keeper.kickCooldown -= dt;
    if (keeper.kickCooldown <= 0) {
      events.keeperDistribute(keeper);
    }
    moveToward(keeper, goalX + attackDir * 46, mouthY, speed * 0.5, dt);
    return;
  }

  const looseInBox = !ball.owner &&
    Math.abs(ball.x - goalX) < PITCH.boxWidth * 0.8 &&
    Math.abs(ball.y - mouthY) < PITCH.boxHeight / 2 &&
    ballSpeed(ball) < 300;
  if (looseInBox && ballDist < 190) {
    keeper.sprinting = true;
    moveToward(keeper, ball.x, ball.y, PLAYER.aiSprintSpeed * keeper.pace, dt);
    return;
  }
  keeper.sprinting = false;

  // Shot coming in? Dive across the mouth toward the ball's line.
  const towardGoal = attackDir > 0 ? ball.vx < -260 : ball.vx > 260;
  if (!ball.owner && towardGoal && Math.abs(ball.x - goalX) < 330 && keeper.diveTimer <= 0) {
    const t = Math.abs((goalX + attackDir * 14 - ball.x) / (ball.vx || 1));
    const crossY = ball.y + ball.vy * t;
    if (Math.abs(crossY - mouthY) < PITCH.goalWidth / 2 + 26) {
      keeper.diveTimer = 0.55;
      keeper.diveDir = Math.sign(crossY - keeper.y) || 1;
      keeper.vy = keeper.diveDir * 430 * difficulty.keeperReach;
      keeper.vx = attackDir * 60;
      events.keeperDive(keeper);
      return;
    }
  }
  if (keeper.diveTimer > 0) return; // committed to the dive

  const depth = 30 + clamp(Math.abs(ball.x - goalX) / PITCH.width, 0, 1) * 46;
  const guardY = mouthY + clamp((ball.y - mouthY) * 0.62, -PITCH.goalWidth / 2 + 12, PITCH.goalWidth / 2 - 12);
  moveToward(keeper, goalX + attackDir * depth, guardY, speed, dt);
}

// One outfield AI player without the ball: press if assigned, else hold shape.
export function updateOffBall(p, ball, attackDir, teamHasBall, isPresser, dt, difficulty) {
  const base = PLAYER.aiSpeed * p.pace * difficulty.aiSpeedMul;
  if (isPresser && ball.owner && ball.owner.team !== p.team) {
    // Jockey: close down fast, then slow to stay goal-side and poke it away.
    const d = dist(p.x, p.y, ball.x, ball.y);
    const goalX = attackDir > 0 ? 0 : PITCH.width;
    const standOff = d > 90 ? 0 : 26;
    const tx = ball.x + Math.sign(goalX - ball.x) * standOff * 0.4;
    p.sprinting = d > 150 && p.stamina > PLAYER.tiredBelow;
    moveToward(p, tx, ball.y, p.sprinting ? PLAYER.aiSprintSpeed * p.pace * difficulty.aiSpeedMul : base, dt);
    return;
  }
  if (isPresser && !ball.owner) {
    p.sprinting = p.stamina > PLAYER.tiredBelow;
    moveToward(p, ball.x, ball.y, PLAYER.aiSprintSpeed * p.pace * difficulty.aiSpeedMul, dt);
    return;
  }
  p.sprinting = false;
  const t = shapeTarget(p, ball, attackDir, teamHasBall);
  // Forwards on the team in possession make runs beyond the ball.
  if (teamHasBall && p.role === 'FW') {
    t.x = clamp(ball.x + attackDir * 170, 40, PITCH.width - 40);
    t.y = clamp(ball.y + (p.home.y > PITCH.height / 2 ? 120 : -120), 50, PITCH.height - 50);
  }
  moveToward(p, t.x, t.y, base * 0.92, dt);
}

// The CPU player on the ball decides: shoot in range, pass under pressure,
// otherwise dribble into space toward goal. Returns an action label.
export function decideOnBall(p, teammates, opponents, ball, attackDir, difficulty, events) {
  const goalX = attackDir > 0 ? PITCH.width : 0;
  const goalY = PITCH.height / 2;
  const distGoal = dist(p.x, p.y, goalX, goalY);
  const nearestOpp = Math.min(...opponents.map((o) => dist(p.x, p.y, o.x, o.y)));
  p.kickCooldown -= 1 / 60;
  if (p.kickCooldown > 0) return 'dribble';

  const shootRange = p.role === 'FW' ? 300 : 240;
  if (distGoal < shootRange && Math.abs(p.y - goalY) < 230) {
    // Aim for a corner, away from the keeper.
    const keeper = opponents.find((o) => o.role === 'GK');
    const corner = keeper && keeper.y > goalY ? goalY - PITCH.goalWidth / 2 + 16 : goalY + PITCH.goalWidth / 2 - 16;
    const power = clamp(1.15 - distGoal / 420, 0.55, 1);
    kickToward(ball, goalX, corner, BALL.shotMinSpeed + (BALL.shotMaxSpeed - BALL.shotMinSpeed) * power, difficulty.shotError);
    ball.lastTouch = p.team === teammates[0].team ? ball.lastTouch : ball.lastTouch;
    p.kickCooldown = 0.6;
    events.shot(p, power);
    return 'shoot';
  }

  if (nearestOpp < 86 || Math.random() < 0.006) {
    const options = teammates.filter((t) => t !== p && t.role !== 'GK');
    // Prefer the teammate furthest up the pitch who is not marked tight.
    let best = null, bestScore = -Infinity;
    for (const t of options) {
      const progress = attackDir * (t.x - p.x);
      const openness = Math.min(...opponents.map((o) => dist(t.x, t.y, o.x, o.y)));
      const score = progress * 1.4 + openness - dist(p.x, p.y, t.x, t.y) * 0.35 + Math.random() * 60;
      if (score > bestScore) { bestScore = score; best = t; }
    }
    if (best) {
      const lead = 0.35;
      kickToward(ball, best.x + best.vx * lead, best.y + best.vy * lead,
        clamp(dist(p.x, p.y, best.x, best.y) * 1.9, 300, BALL.passSpeed + 130), 0.02);
      p.kickCooldown = 0.55;
      events.pass(p, best);
      return 'pass';
    }
  }
  return 'dribble';
}

// Where the CPU dribbler runs: toward goal, veering away from the nearest
// defender so moves get shaped rather than run in straight lines.
export function dribbleTarget(p, opponents, attackDir) {
  const goalX = attackDir > 0 ? PITCH.width : 0;
  let tx = goalX, ty = PITCH.height / 2 + clamp((p.y - PITCH.height / 2) * 0.4, -90, 90);
  let nearest = null, nd = Infinity;
  for (const o of opponents) {
    const d = dist(p.x, p.y, o.x, o.y);
    if (d < nd) { nd = d; nearest = o; }
  }
  if (nearest && nd < 130) {
    ty += (p.y < nearest.y ? -1 : 1) * 130;
    tx = p.x + attackDir * 190;
  }
  return { x: clamp(tx, 20, PITCH.width - 20), y: clamp(ty, 30, PITCH.height - 30) };
}

export { speedOf };
