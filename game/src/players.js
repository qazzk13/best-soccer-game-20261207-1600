// players.js — who is on the pitch: creation from the formation sheet,
// movement with acceleration, stamina, and the little run-cycle state the
// renderer uses to swing arms and legs.

import { PITCH, FORMATION, PLAYER, clamp } from './config.js';

let nextId = 1;

export function createTeam(teamDef, attackDir) {
  return FORMATION.map((slot, i) => ({
    id: nextId++,
    team: teamDef,
    role: slot.role,
    shirtNumber: [1, 4, 5, 8, 9][i],
    pace: slot.pace,
    skin: teamDef.skinTones[i % teamDef.skinTones.length],
    home: formationPoint(slot, attackDir),
    x: 0, y: 0, vx: 0, vy: 0,
    facing: attackDir > 0 ? 0 : Math.PI,
    stamina: PLAYER.staminaMax,
    sprinting: false,
    runPhase: Math.random() * Math.PI * 2,
    tackleTimer: 0,
    kickCooldown: 0,
    diveTimer: 0,
    diveDir: 0,
    celebrateTimer: 0,
  }));
}

// Formation slot -> pitch coordinates for a team attacking in attackDir.
export function formationPoint(slot, attackDir) {
  const ownGoalX = attackDir > 0 ? 0 : PITCH.width;
  return {
    x: ownGoalX + attackDir * slot.x * PITCH.width,
    y: slot.y * PITCH.height,
  };
}

// Reset every player of both teams to formation spots for a kickoff.
// The team taking kickoff gets its forward and midfielder on the centre spot.
export function resetForKickoff(teams, attackDirs, kickoffTeamIndex) {
  teams.forEach((players, t) => {
    players.forEach((p, i) => {
      p.home = formationPoint(FORMATION[i], attackDirs[t]);
      p.x = p.home.x;
      p.y = p.home.y;
      p.vx = 0; p.vy = 0;
      p.facing = attackDirs[t] > 0 ? 0 : Math.PI;
      p.tackleTimer = 0;
      p.kickCooldown = 0;
      p.diveTimer = 0;
    });
  });
  const takers = teams[kickoffTeamIndex];
  const cx = PITCH.width / 2, cy = PITCH.height / 2;
  takers[4].x = cx - attackDirs[kickoffTeamIndex] * 16;
  takers[4].y = cy;
  takers[3].x = cx - attackDirs[kickoffTeamIndex] * 70;
  takers[3].y = cy + 40;
  // Opponents must stay out of the centre circle until the whistle.
  const others = teams[1 - kickoffTeamIndex];
  for (const p of others) {
    const dx = p.x - cx, dy = p.y - cy;
    const d = Math.hypot(dx, dy);
    const minD = PITCH.centreRadius + 18;
    if (d < minD && d > 0.01) {
      p.x = cx + (dx / d) * minD;
      p.y = cy + (dy / d) * minD;
    }
  }
}

// Steer a player toward a target point. Returns true when roughly there.
export function moveToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x, dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) {
    p.vx *= 0.7; p.vy *= 0.7;
    return true;
  }
  const want = Math.min(speed, d * 3.2);
  const dvx = (dx / d) * want - p.vx;
  const dvy = (dy / d) * want - p.vy;
  const dv = Math.hypot(dvx, dvy);
  const maxChange = PLAYER.accel * dt;
  if (dv > maxChange) {
    p.vx += (dvx / dv) * maxChange;
    p.vy += (dvy / dv) * maxChange;
  } else {
    p.vx += dvx; p.vy += dvy;
  }
  return d < 14;
}

// Direct velocity control for the human's player.
export function drivePlayer(p, move, sprint, dt) {
  const tired = p.stamina < PLAYER.tiredBelow;
  const top = (sprint && !tired ? PLAYER.sprintSpeed : PLAYER.walkSpeed) * p.pace;
  p.sprinting = sprint && (move.x !== 0 || move.y !== 0) && !tired;
  const dvx = move.x * top - p.vx;
  const dvy = move.y * top - p.vy;
  const dv = Math.hypot(dvx, dvy);
  const maxChange = PLAYER.accel * dt;
  if (dv > maxChange) {
    p.vx += (dvx / dv) * maxChange;
    p.vy += (dvy / dv) * maxChange;
  } else {
    p.vx += dvx; p.vy += dvy;
  }
}

// Integrate position, clamp to the surroundings, burn/regen stamina,
// advance the run cycle. Called for every player every frame.
export function stepPlayer(p, dt) {
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.x = clamp(p.x, -26, PITCH.width + 26);
  p.y = clamp(p.y, -18, PITCH.height + 18);
  const speed = Math.hypot(p.vx, p.vy);
  if (speed > 24) {
    const targetFacing = Math.atan2(p.vy, p.vx);
    let diff = targetFacing - p.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.facing += diff * Math.min(1, dt * 14);
    p.runPhase += dt * (4 + speed * 0.045);
  }
  if (p.sprinting && speed > PLAYER.walkSpeed) {
    p.stamina = Math.max(0, p.stamina - PLAYER.sprintDrain * dt);
  } else {
    p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
  }
  p.tackleTimer = Math.max(0, p.tackleTimer - dt);
  p.kickCooldown = Math.max(0, p.kickCooldown - dt);
  p.diveTimer = Math.max(0, p.diveTimer - dt);
  p.celebrateTimer = Math.max(0, p.celebrateTimer - dt);
}

export function speedOf(p) { return Math.hypot(p.vx, p.vy); }
