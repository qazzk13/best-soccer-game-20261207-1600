// match.js — the match itself: state machine (menu, kickoff, play, goal,
// half time, full time), possession, human controls, restarts, and the
// commentary line. Rendering and sound are told what happened; they
// never reach in here.

import { PITCH, MATCH, TEAMS, PLAYER, BALL, DIFFICULTY, clamp, dist } from './config.js';
import { createTeam, resetForKickoff, drivePlayer, moveToward, stepPlayer, speedOf } from './players.js';
import { createBall, placeBall, stepBall, settleInNet, kickToward, kickDirection, ballSpeed } from './ball.js';
import { updateKeeper, updateOffBall, decideOnBall, dribbleTarget } from './ai.js';

export const HUMAN_TEAM = 0;

export class Match {
  constructor(sound) {
    this.sound = sound;
    this.difficultyKey = 'pro';
    this.difficulty = DIFFICULTY.pro;
    this.state = 'menu';           // menu | kickoff | play | goal | halftime | fulltime
    this.paused = false;
    this.teams = TEAMS.map((def) => createTeam(def, def.attackDir));
    this.attackDirs = TEAMS.map((d) => d.attackDir);
    this.ball = createBall();
    this.score = [0, 0];
    this.half = 1;
    this.clock = 0;                // real seconds played this half
    this.stateTimer = 0;
    this.kickoffTeam = 0;
    this.activePlayer = this.teams[0][4];
    this.charge = 0;               // shot charge 0..1 while holding shoot
    this.charging = false;
    this.commentary = 'Welcome to Harbour Lights under the floodlights.';
    this.lastScorer = null;
    this.particles = [];
    this.stats = { shots: [0, 0], passes: [0, 0], tackles: [0, 0] };
    this.resetPositions(0);
  }

  get minute() {
    const base = this.half === 1 ? 0 : 45;
    return Math.min(45, Math.floor(this.clock * MATCH.clockScale)) + base;
  }

  resetPositions(kickoffTeam) {
    resetForKickoff(this.teams, this.attackDirs, kickoffTeam);
    placeBall(this.ball, PITCH.width / 2, PITCH.height / 2);
    this.ball.lastTouch = kickoffTeam;
    this.activePlayer = this.nearestOutfield(HUMAN_TEAM, this.ball.x, this.ball.y);
  }

  startMatch() {
    this.score = [0, 0];
    this.half = 1;
    this.clock = 0;
    this.attackDirs = TEAMS.map((d) => d.attackDir);
    this.stats = { shots: [0, 0], passes: [0, 0], tackles: [0, 0] };
    for (const team of this.teams) for (const p of team) p.stamina = PLAYER.staminaMax;
    this.kickoffTeam = 0;
    this.resetPositions(0);
    this.state = 'kickoff';
    this.stateTimer = MATCH.kickoffPause;
    this.commentary = 'Harbour Lights to kick off. Shape a move, do not just chase it.';
  }

  nearestOutfield(teamIndex, x, y) {
    let best = null, bd = Infinity;
    for (const p of this.teams[teamIndex]) {
      if (p.role === 'GK') continue;
      const d = dist(p.x, p.y, x, y);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  teamIndexOf(player) { return this.teams[0].includes(player) ? 0 : 1; }

  // ---- main update -------------------------------------------------------

  update(dt, input) {
    this.sound.update(dt);
    this.updateParticles(dt);
    if (input.takePress('p', 'escape') && (this.state === 'play' || this.state === 'kickoff')) {
      this.paused = !this.paused;
    }
    if (this.paused) return;

    switch (this.state) {
      case 'menu': this.updateMenu(input); break;
      case 'kickoff': this.updateKickoff(dt, input); break;
      case 'play': this.updatePlay(dt, input); break;
      case 'goal': this.updateGoal(dt); break;
      case 'halftime': this.updateHalftime(dt); break;
      case 'fulltime': this.updateFulltime(input); break;
    }
    for (const team of this.teams) for (const p of team) stepPlayer(p, dt);
  }

  updateMenu(input) {
    if (input.takePress('1')) this.setDifficulty('amateur');
    if (input.takePress('2')) this.setDifficulty('pro');
    if (input.takePress('3')) this.setDifficulty('legend');
    if (input.takePress(' ', 'enter') || input.takeClick()) {
      this.sound.unlock();
      this.startMatch();
    }
    // Idle animation behind the menu: players shadow the ball at centre.
    const t = performance.now() / 1000;
    this.ball.x = PITCH.width / 2 + Math.cos(t * 0.4) * 60;
    this.ball.y = PITCH.height / 2 + Math.sin(t * 0.55) * 40;
  }

  setDifficulty(key) {
    this.difficultyKey = key;
    this.difficulty = DIFFICULTY[key];
  }

  updateKickoff(dt, input) {
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.state = 'play';
      this.sound.whistle(1);
      if (this.kickoffTeam !== HUMAN_TEAM) {
        const taker = this.teams[this.kickoffTeam][4];
        this.ball.owner = taker;
        this.ball.lastTouch = this.kickoffTeam;
      }
      this.commentary = this.half === 1 && this.clock === 0
        ? 'We are under way at the Harbour.'
        : 'Play resumes.';
    }
  }

  updateGoal(dt) {
    this.stateTimer -= dt;
    settleInNet(this.ball, dt);
    for (const p of this.teams[this.lastScorer.team]) {
      if (p.celebrateTimer > 0) {
        moveToward(p, this.ball.x, this.ball.y - 60, 120, dt);
      }
    }
    if (this.stateTimer <= 0) {
      if (this.clock >= MATCH.halfSeconds) { this.endHalf(); return; }
      this.kickoffTeam = 1 - this.lastScorer.team;
      this.resetPositions(this.kickoffTeam);
      this.state = 'kickoff';
      this.stateTimer = MATCH.kickoffPause;
    }
  }

  updateHalftime(dt) {
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) {
      this.half = 2;
      this.clock = 0;
      this.attackDirs = this.attackDirs.map((d) => -d);
      this.kickoffTeam = 1;
      this.resetPositions(1);
      this.state = 'kickoff';
      this.stateTimer = MATCH.kickoffPause;
      this.commentary = 'Second half. Ember to kick off, ends swapped.';
    }
  }

  updateFulltime(input) {
    if (input.takePress('r', ' ', 'enter') || input.takeClick()) this.startMatch();
    if (input.takePress('m')) this.state = 'menu';
  }

  endHalf() {
    this.sound.whistle(this.half === 1 ? 2 : 3);
    if (this.half === 1) {
      this.state = 'halftime';
      this.stateTimer = MATCH.halfTimePause;
      this.commentary = `Half time: Harbour Lights ${this.score[0]}-${this.score[1]} Ember Athletic.`;
    } else {
      this.state = 'fulltime';
      const [h, a] = this.score;
      this.commentary = h > a ? 'Full time — Harbour Lights take it!'
        : h < a ? 'Full time — Ember Athletic edge it.'
        : 'Full time — honours even.';
      if (h > a) this.sound.excite(0.7);
    }
  }

  // ---- open play ---------------------------------------------------------

  updatePlay(dt, input) {
    this.clock += dt;
    if (this.clock >= MATCH.halfSeconds && this.state === 'play') {
      // Let a live attack finish: only blow up when the ball is not in a
      // dangerous area, or after a short grace period.
      const danger = this.ball.owner && this.teamIndexOf(this.ball.owner) === HUMAN_TEAM &&
        Math.abs(this.ball.x - (this.attackDirs[0] > 0 ? PITCH.width : 0)) < 320;
      if (!danger || this.clock > MATCH.halfSeconds + 6) { this.endHalf(); return; }
    }

    this.updatePossession(dt);
    this.updateHuman(dt, input);
    this.updateAI(dt);
    const event = stepBall(this.ball, dt);
    if (event) this.handleBallEvent(event);
  }

  updatePossession(dt) {
    const ball = this.ball;
    if (ball.owner) {
      ball.lastTouch = this.teamIndexOf(ball.owner);
      return;
    }
    // Loose ball: first player close enough with a soft enough ball wins it.
    let best = null, bd = Infinity;
    for (const team of this.teams) {
      for (const p of team) {
        if (p.kickCooldown > 0.25) continue;
        const reach = p.role === 'GK' ? PLAYER.controlRadius + 16 : PLAYER.controlRadius;
        const d = dist(p.x, p.y, ball.x, ball.y);
        if (d < reach && d < bd) { bd = d; best = p; }
      }
    }
    if (!best) return;
    const spd = ballSpeed(ball);
    const catchLimit = best.role === 'GK' ? BALL.pickupSpeed + 260 : BALL.pickupSpeed;
    if (spd <= catchLimit) {
      ball.owner = best;
      ball.lastTouch = this.teamIndexOf(best);
      best.kickCooldown = Math.max(best.kickCooldown, best.role === 'GK' ? 0.9 : 0.12);
      if (best.role === 'GK' && spd > 240) {
        this.sound.save();
        this.commentary = `${best.team.name} keeper gathers it in!`;
      }
      if (this.teamIndexOf(best) === HUMAN_TEAM && best.role !== 'GK') this.activePlayer = best;
    } else {
      // Too hot to control: deflects off the player.
      const angle = Math.atan2(ball.y - best.y, ball.x - best.x);
      const keep = 0.42;
      ball.vx = Math.cos(angle) * spd * keep + best.vx * 0.3;
      ball.vy = Math.sin(angle) * spd * keep + best.vy * 0.3;
      ball.lastTouch = this.teamIndexOf(best);
      best.kickCooldown = 0.3;
    }
  }

  updateHuman(dt, input) {
    const ball = this.ball;
    const myTeam = this.teams[HUMAN_TEAM];
    // Auto-switch to the nearest outfielder when defending or chasing loose.
    if (!ball.owner || this.teamIndexOf(ball.owner) !== HUMAN_TEAM) {
      const near = this.nearestOutfield(HUMAN_TEAM, ball.x, ball.y);
      if (near && near !== this.activePlayer) this.activePlayer = near;
    }
    if (input.takePress('q', 'tab')) {
      const sorted = myTeam.filter((p) => p.role !== 'GK')
        .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
      const idx = sorted.indexOf(this.activePlayer);
      this.activePlayer = sorted[(idx + 1) % sorted.length];
    }

    const p = this.activePlayer;
    const move = input.moveVector();
    drivePlayer(p, move, input.sprinting(), dt);
    const haveBall = ball.owner === p;
    const teamHasBall = ball.owner && this.teamIndexOf(ball.owner) === HUMAN_TEAM;

    if (haveBall) {
      if (input.takePress('j', 'z') || input.takeClick()) this.humanPass(p, input, false);
      else if (input.takePress('l', 'c')) this.humanPass(p, input, true);
      // Charged shot: hold to build power, release to strike.
      if (input.shootHeld()) {
        this.charging = true;
        this.charge = clamp(this.charge + dt * 1.5, 0, 1);
      } else if (this.charging) {
        this.humanShoot(p, input);
        this.charging = false;
        this.charge = 0;
      }
    } else {
      this.charging = false;
      this.charge = 0;
      // Defending: J / click lunges into a tackle when close.
      if ((input.takePress('j', 'z') || input.takeClick()) && p.tackleTimer <= 0) {
        this.humanTackle(p);
      }
    }
    if (teamHasBall && !haveBall) {
      // Teammate with the ball: still let the human call for the pass.
      if (input.takePress('j', 'z')) this.commentary = 'You are calling for it — get open.';
    }
  }

  humanPass(p, input, through) {
    const ball = this.ball;
    const aim = { x: input.mouse.x, y: input.mouse.y };
    const usingMouse = dist(p.x, p.y, aim.x, aim.y) > 30 && (input.mouse.down || through === false && input.mouse.x !== 0);
    const mates = this.teams[HUMAN_TEAM].filter((t) => t !== p && t.role !== 'GK');
    let target;
    if (usingMouse && input.mouse.down) {
      target = { x: aim.x, y: aim.y };
    } else {
      // Best teammate in the facing direction, weighted by openness.
      const dir = { x: Math.cos(p.facing), y: Math.sin(p.facing) };
      let bestScore = -Infinity;
      for (const t of mates) {
        const dx = t.x - p.x, dy = t.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        const align = (dx / d) * dir.x + (dy / d) * dir.y;
        const progress = this.attackDirs[HUMAN_TEAM] * dx;
        const score = align * 320 + progress * 0.5 - d * 0.25;
        if (score > bestScore) { bestScore = score; target = t; }
      }
    }
    const lead = through ? 0.85 : 0.32;
    const tx = target.x + (target.vx || 0) * lead + (through ? this.attackDirs[HUMAN_TEAM] * 90 : 0);
    const ty = target.y + (target.vy || 0) * lead;
    const speed = through ? BALL.throughSpeed : clamp(dist(p.x, p.y, tx, ty) * 2.1, 320, BALL.passSpeed + 120);
    kickToward(ball, tx, ty, speed, 0.015);
    ball.lastTouch = HUMAN_TEAM;
    p.kickCooldown = 0.4;
    this.stats.passes[HUMAN_TEAM]++;
    this.sound.pass();
    this.commentary = through ? 'Threaded through the gap!' : 'Neat pass, keeping it moving.';
  }

  humanShoot(p, input) {
    const ball = this.ball;
    const goalX = this.attackDirs[HUMAN_TEAM] > 0 ? PITCH.width : 0;
    const goalY = PITCH.height / 2;
    // Aim with the mouse when it is over the attacking half, else by facing.
    let angle;
    if (Math.abs(input.mouse.x - goalX) < PITCH.width * 0.55 && input.mouse.x !== 0) {
      angle = Math.atan2(input.mouse.y - ball.y, input.mouse.x - ball.x);
    } else {
      const corner = goalY + (p.y < goalY ? 1 : -1) * (PITCH.goalWidth / 2 - 18);
      angle = Math.atan2(corner - ball.y, goalX - ball.x);
    }
    const tired = p.stamina < PLAYER.tiredBelow;
    const error = 0.02 + this.charge * 0.05 + (tired ? 0.05 : 0);
    const speed = BALL.shotMinSpeed + (BALL.shotMaxSpeed - BALL.shotMinSpeed) * this.charge;
    kickDirection(ball, angle, speed, error);
    ball.lastTouch = HUMAN_TEAM;
    p.kickCooldown = 0.5;
    p.stamina = Math.max(0, p.stamina - 6);
    this.stats.shots[HUMAN_TEAM]++;
    this.sound.kick(0.4 + this.charge * 0.6);
    this.commentary = this.charge > 0.8 ? 'Absolutely leathered it!' : 'Shot away!';
  }

  humanTackle(p) {
    const ball = this.ball;
    p.tackleTimer = PLAYER.tackleCooldown;
    p.vx += Math.cos(p.facing) * 240;
    p.vy += Math.sin(p.facing) * 240;
    this.sound.tackle();
    if (ball.owner && this.teamIndexOf(ball.owner) !== HUMAN_TEAM &&
        dist(p.x, p.y, ball.owner.x, ball.owner.y) < PLAYER.tackleRadius + 14) {
      const victim = ball.owner;
      victim.kickCooldown = 0.7;
      ball.owner = p;
      ball.lastTouch = HUMAN_TEAM;
      this.stats.tackles[HUMAN_TEAM]++;
      this.commentary = 'Won it cleanly! Harbour break forward.';
      this.sound.excite(0.12);
    } else if (!ball.owner && dist(p.x, p.y, ball.x, ball.y) < PLAYER.tackleRadius) {
      ball.owner = p;
      ball.lastTouch = HUMAN_TEAM;
    }
  }

  // ---- AI teams ----------------------------------------------------------

  updateAI(dt) {
    const ball = this.ball;
    const events = {
      shot: (p) => { this.stats.shots[this.teamIndexOf(p)]++; this.sound.kick(0.7); },
      pass: (p) => { this.stats.passes[this.teamIndexOf(p)]++; this.sound.pass(); },
      keeperDive: () => {},
      keeperDistribute: (keeper) => this.distribute(keeper),
    };
    for (let t = 0; t < 2; t++) {
      const players = this.teams[t];
      const opponents = this.teams[1 - t];
      const attackDir = this.attackDirs[t];
      const teamHasBall = ball.owner && this.teamIndexOf(ball.owner) === t;
      const presserCount = t === HUMAN_TEAM ? 1 : this.difficulty.pressers;
      const sortedByBall = players.filter((p) => p.role !== 'GK')
        .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
      const pressers = new Set(sortedByBall.slice(0, presserCount));

      for (const p of players) {
        if (p.role === 'GK') {
          updateKeeper(p, ball, attackDir, dt, this.difficulty, events);
          continue;
        }
        if (t === HUMAN_TEAM && p === this.activePlayer) continue; // human drives this one
        if (ball.owner === p) {
          if (t === HUMAN_TEAM) continue; // human teammate keeps it simple: hold shape
          const action = decideOnBall(p, players, opponents, ball, attackDir, this.difficulty, events);
          if (action === 'dribble') {
            const target = dribbleTarget(p, opponents, attackDir);
            p.sprinting = p.stamina > PLAYER.tiredBelow && dist(p.x, p.y, target.x, target.y) > 160;
            moveToward(p, target.x, target.y,
              (p.sprinting ? PLAYER.aiSprintSpeed : PLAYER.aiSpeed) * p.pace * this.difficulty.aiSpeedMul, dt);
          }
          continue;
        }
        updateOffBall(p, ball, attackDir, teamHasBall, pressers.has(p), dt,
          t === HUMAN_TEAM ? { ...this.difficulty, aiSpeedMul: 0.98 } : this.difficulty);
      }
    }
    // CPU tackle: a presser right on top of the human carrier pokes it loose.
    if (ball.owner && this.teamIndexOf(ball.owner) === HUMAN_TEAM) {
      for (const p of this.teams[1]) {
        if (p.role === 'GK' || p.tackleTimer > 0) continue;
        if (dist(p.x, p.y, ball.owner.x, ball.owner.y) < PLAYER.tackleRadius - 4 && Math.random() < dt * 1.5) {
          p.tackleTimer = PLAYER.tackleCooldown;
          ball.owner.kickCooldown = 0.6;
          ball.owner = null;
          kickDirection(ball, Math.atan2(ball.y - p.y, ball.x - p.x), 300, 0.4);
          ball.lastTouch = 1;
          this.stats.tackles[1]++;
          this.sound.tackle();
          this.commentary = 'Ember nick it away in midfield.';
          break;
        }
      }
    }
  }

  distribute(keeper) {
    const t = this.teamIndexOf(keeper);
    const mates = this.teams[t].filter((p) => p.role !== 'GK');
    const target = mates[Math.floor(Math.random() * mates.length)];
    kickToward(this.ball, target.x, target.y, BALL.clearanceSpeed, 0.05);
    this.ball.lastTouch = t;
    keeper.kickCooldown = 0.8;
    this.sound.kick(0.6);
  }

  // ---- ball events: goals and restarts -----------------------------------

  handleBallEvent(event) {
    const ball = this.ball;
    if (event === 'post') {
      this.sound.post();
      this.sound.excite(0.3);
      this.commentary = 'Off the woodwork! So close.';
      return;
    }
    if (event === 'goal-left' || event === 'goal-right') {
      const scoredAtRight = event === 'goal-right';
      const scorerTeam = this.attackDirs[0] > 0 ? (scoredAtRight ? 0 : 1) : (scoredAtRight ? 1 : 0);
      this.score[scorerTeam]++;
      const scorer = this.nearestOutfield(scorerTeam, ball.x, ball.y);
      this.lastScorer = { team: scorerTeam, player: scorer, minute: this.minute };
      for (const p of this.teams[scorerTeam]) p.celebrateTimer = MATCH.goalCelebration;
      this.state = 'goal';
      this.stateTimer = MATCH.goalCelebration;
      this.sound.goal();
      this.spawnConfetti(ball.x, ball.y, TEAMS[scorerTeam]);
      this.commentary = `GOAL! ${TEAMS[scorerTeam].name} score — ${this.score[0]}-${this.score[1]}.`;
      return;
    }
    if (event === 'out-side') {
      const throwTeam = 1 - (ball.lastTouch ?? 0);
      ball.y = clamp(ball.y, 6, PITCH.height - 6);
      ball.x = clamp(ball.x, 30, PITCH.width - 30);
      this.giveRestart(throwTeam, ball.x, ball.y);
      this.commentary = `Throw-in to ${TEAMS[throwTeam].name}.`;
      return;
    }
    // Behind a goal line: corner or goal kick by last touch.
    const atRight = event === 'out-end-right';
    const defendingTeam = this.attackDirs[0] > 0 ? (atRight ? 1 : 0) : (atRight ? 0 : 1);
    const attackingTeam = 1 - defendingTeam;
    if (ball.lastTouch === attackingTeam) {
      const keeper = this.teams[defendingTeam][0];
      const gx = atRight ? PITCH.width - 70 : 70;
      this.giveRestart(defendingTeam, gx, PITCH.height / 2, keeper);
      this.commentary = `Goal kick to ${TEAMS[defendingTeam].name}.`;
    } else {
      const cx = atRight ? PITCH.width - 14 : 14;
      const cy = ball.y < PITCH.height / 2 ? 14 : PITCH.height - 14;
      const taker = this.nearestOutfield(attackingTeam, cx, cy);
      this.giveRestart(attackingTeam, cx, cy, taker);
      this.commentary = `Corner to ${TEAMS[attackingTeam].name}!`;
      this.sound.excite(0.15);
    }
  }

  giveRestart(teamIndex, x, y, taker = null) {
    placeBall(this.ball, x, y);
    const receiver = taker || this.nearestOutfield(teamIndex, x, y);
    receiver.x = x - this.attackDirs[teamIndex] * 4;
    receiver.y = y;
    receiver.vx = 0; receiver.vy = 0;
    this.ball.owner = receiver;
    this.ball.lastTouch = teamIndex;
    receiver.kickCooldown = 0.45;
    if (teamIndex === HUMAN_TEAM && receiver.role !== 'GK') this.activePlayer = receiver;
  }

  // ---- particles ---------------------------------------------------------

  spawnConfetti(x, y, teamDef) {
    const colours = [teamDef.shirt, '#ffffff', '#7dd3fc', '#fbbf24'];
    for (let i = 0; i < 130; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 90 + Math.random() * 330;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 190,
        life: 1.6 + Math.random() * 1.4,
        age: 0,
        size: 3 + Math.random() * 5,
        colour: colours[i % colours.length],
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 12,
      });
    }
  }

  updateParticles(dt) {
    for (const pt of this.particles) {
      pt.age += dt;
      pt.vy += 330 * dt;
      pt.vx *= Math.pow(0.4, dt);
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.rot += pt.vrot * dt;
    }
    this.particles = this.particles.filter((pt) => pt.age < pt.life);
  }

  // ---- screenshot staging ------------------------------------------------
  // ?shot=start|play|goal|end freezes a representative moment so the
  // maker's screenshots show the real game at its most complete.

  stageShot(name) {
    this.startMatch();
    if (name === 'start') {
      this.state = 'kickoff';
      this.stateTimer = 999;
      this.clock = 0;
      this.commentary = 'Harbour Lights to kick off under the floodlights.';
      return;
    }
    this.state = 'play';
    this.clock = MATCH.halfSeconds * 0.52;
    // A flowing move: home midfielder carrying it, forward making a run.
    const home = this.teams[0], away = this.teams[1];
    const spots = [
      [120, 340], [330, 190], [310, 500], [560, 330], [790, 250],
    ];
    const awaySpots = [
      [940, 340], [760, 430], [720, 210], [600, 470], [430, 300],
    ];
    home.forEach((p, i) => { p.x = spots[i][0]; p.y = spots[i][1]; p.facing = 0.2; });
    away.forEach((p, i) => { p.x = awaySpots[i][0]; p.y = awaySpots[i][1]; p.facing = Math.PI; });
    this.ball.owner = home[3];
    this.ball.x = home[3].x + 22;
    this.ball.y = home[3].y + 4;
    this.activePlayer = home[3];
    this.score = [1, 1];
    this.commentary = 'Harbour Lights work it through midfield, Ember pressing high.';
    if (name === 'goal') {
      this.score = [2, 1];
      this.half = 2;
      this.clock = 30; // reads 63' on the match clock
      this.state = 'goal';
      this.stateTimer = 999;
      this.lastScorer = { team: 0, player: home[4], minute: 63 };
      home[4].x = 905; home[4].y = 300; home[4].celebrateTimer = 999;
      this.ball.owner = null;
      this.ball.x = PITCH.width + 18;
      this.ball.y = PITCH.height / 2 - 34;
      this.spawnConfetti(PITCH.width - 40, PITCH.height / 2, TEAMS[0]);
      this.commentary = 'GOAL! Harbour Lights score — 2-1.';
    }
    if (name === 'end') {
      this.score = [2, 1];
      this.half = 2;
      this.clock = MATCH.halfSeconds;
      this.state = 'fulltime';
      this.commentary = 'Full time — Harbour Lights take it!';
    }
  }
}
