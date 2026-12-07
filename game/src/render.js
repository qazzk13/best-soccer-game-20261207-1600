// render.js — everything the eye sees: floodlit pitch with markings and
// crowd, kits you can read at speed, a ball with a motion streak, the
// scoreboard and clock, and the menu / goal / full-time panels.

import { PITCH, VIEW, TEAMS, PLAYER, clamp } from './config.js';
import { HUMAN_TEAM } from './match.js';

const OX = PITCH.marginX;
const OY = PITCH.marginTop;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    canvas.width = VIEW.width;
    canvas.height = VIEW.height;
    this.crowdDots = this.makeCrowd();
  }

  makeCrowd() {
    // Fixed dots so the crowd does not shimmer between frames.
    const dots = [];
    let seed = 1234567;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const palette = ['#f5c542', '#d64541', '#e8ecf6', '#7dd3fc', '#334155', '#fda4af'];
    for (let i = 0; i < 2600; i++) {
      const band = rnd();
      let x, y;
      if (band < 0.42) { x = rnd() * VIEW.width; y = 46 + rnd() * 26; }
      else if (band < 0.84) { x = rnd() * VIEW.width; y = VIEW.height - 34 + rnd() * 28; }
      else if (band < 0.92) { x = rnd() * 44; y = rnd() * VIEW.height; }
      else { x = VIEW.width - 44 + rnd() * 44; y = rnd() * VIEW.height; }
      dots.push({ x, y, c: palette[Math.floor(rnd() * palette.length)], s: 2 + rnd() * 2.4, ph: rnd() * Math.PI * 2 });
    }
    return dots;
  }

  draw(match, input, now) {
    const ctx = this.ctx;
    this.drawStands(now, match);
    this.drawPitch();
    this.drawGoals();
    // Players sorted by y so nearer ones overlap correctly.
    const everyone = [...match.teams[0], ...match.teams[1]].sort((a, b) => a.y - b.y);
    for (const p of everyone) this.drawPlayer(p, match, now);
    this.drawBall(match);
    this.drawParticles(match);
    this.drawScoreboard(match);
    this.drawCommentary(match);
    if (match.state === 'menu') this.drawMenu(match);
    if (match.state === 'goal') this.drawGoalBanner(match);
    if (match.state === 'halftime') this.drawCentrePanel('HALF TIME', `${TEAMS[0].name} ${match.score[0]} - ${match.score[1]} ${TEAMS[1].name}`, 'Ends swap for the second half');
    if (match.state === 'fulltime') this.drawFullTime(match);
    if (match.paused) this.drawCentrePanel('PAUSED', 'Press P to resume', '');
    if (match.charging) this.drawChargeBar(match);
  }

  drawStands(now, match) {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    grad.addColorStop(0, '#111a33');
    grad.addColorStop(0.5, '#0d1528');
    grad.addColorStop(1, '#0a101f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const excitement = match.state === 'goal' ? 3.2 : 1;
    for (const d of this.crowdDots) {
      const bob = Math.sin(now * 3 * excitement + d.ph) * (match.state === 'goal' ? 2.4 : 0.7);
      ctx.fillStyle = d.c;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.arc(d.x, d.y + bob, d.s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Floodlight glow from the four corners.
    for (const [gx, gy] of [[60, 40], [VIEW.width - 60, 40], [60, VIEW.height - 30], [VIEW.width - 60, VIEW.height - 30]]) {
      const glow = ctx.createRadialGradient(gx, gy, 4, gx, gy, 330);
      glow.addColorStop(0, 'rgba(255,244,200,0.20)');
      glow.addColorStop(1, 'rgba(255,244,200,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(gx - 330, gy - 330, 660, 660);
    }
  }

  drawPitch() {
    const ctx = this.ctx;
    const w = PITCH.width, h = PITCH.height;
    // Mowing stripes.
    const stripes = 14;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#1d7a3a' : '#196b32';
      ctx.fillRect(OX + (w / stripes) * i, OY, w / stripes + 1, h);
    }
    // Slight vignette so the middle pops.
    const vg = ctx.createRadialGradient(OX + w / 2, OY + h / 2, h * 0.3, OX + w / 2, OY + h / 2, w * 0.72);
    vg.addColorStop(0, 'rgba(255,255,255,0.05)');
    vg.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = vg;
    ctx.fillRect(OX, OY, w, h);

    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 3;
    ctx.strokeRect(OX, OY, w, h);
    // Halfway line + centre circle + spot.
    ctx.beginPath();
    ctx.moveTo(OX + w / 2, OY);
    ctx.lineTo(OX + w / 2, OY + h);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(OX + w / 2, OY + h / 2, PITCH.centreRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(OX + w / 2, OY + h / 2, 4, 0, Math.PI * 2);
    ctx.fill();

    for (const side of [0, 1]) {
      const gx = side === 0 ? OX : OX + w;
      const dir = side === 0 ? 1 : -1;
      // Penalty box and six-yard box.
      ctx.strokeRect(
        side === 0 ? gx : gx - PITCH.boxWidth,
        OY + h / 2 - PITCH.boxHeight / 2, PITCH.boxWidth, PITCH.boxHeight);
      ctx.strokeRect(
        side === 0 ? gx : gx - PITCH.sixYardWidth,
        OY + h / 2 - PITCH.sixYardHeight / 2, PITCH.sixYardWidth, PITCH.sixYardHeight);
      // Penalty spot and arc.
      const spotX = gx + dir * PITCH.spotDistance;
      ctx.beginPath();
      ctx.arc(spotX, OY + h / 2, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      const arcR = 72;
      const start = side === 0 ? -0.93 : Math.PI - 0.93;
      const end = side === 0 ? 0.93 : Math.PI + 0.93;
      ctx.arc(spotX, OY + h / 2, arcR, start, end, side === 1);
      ctx.stroke();
    }
    // Corner arcs.
    for (const [cx, cy, a0] of [[OX, OY, 0], [OX + w, OY, Math.PI / 2], [OX + w, OY + h, Math.PI], [OX, OY + h, -Math.PI / 2]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, PITCH.cornerRadius, a0, a0 + Math.PI / 2);
      ctx.stroke();
    }
  }

  drawGoals() {
    const ctx = this.ctx;
    const top = OY + PITCH.height / 2 - PITCH.goalWidth / 2;
    for (const side of [0, 1]) {
      const gx = side === 0 ? OX : OX + PITCH.width;
      const dir = side === 0 ? -1 : 1;
      const nx = gx + dir * PITCH.goalDepth;
      // Net box.
      ctx.fillStyle = 'rgba(240,248,255,0.16)';
      ctx.fillRect(Math.min(gx, nx), top, PITCH.goalDepth, PITCH.goalWidth);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 5; i++) {
        const lx = gx + dir * (PITCH.goalDepth / 5) * i;
        ctx.beginPath(); ctx.moveTo(lx, top); ctx.lineTo(lx, top + PITCH.goalWidth); ctx.stroke();
      }
      for (let i = 1; i < 9; i++) {
        const ly = top + (PITCH.goalWidth / 9) * i;
        ctx.beginPath(); ctx.moveTo(gx, ly); ctx.lineTo(nx, ly); ctx.stroke();
      }
      // Posts and crossbar line.
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(gx, top);
      ctx.lineTo(gx, top + PITCH.goalWidth);
      ctx.stroke();
      for (const py of [top, top + PITCH.goalWidth]) {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(gx, py, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawPlayer(p, match, now) {
    const ctx = this.ctx;
    const x = OX + p.x, y = OY + p.y;
    const speed = Math.hypot(p.vx, p.vy);
    const isActive = p === match.activePlayer && match.state === 'play';
    const hasBall = match.ball.owner === p;

    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(x + 3, y + 14, 13, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isActive) {
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y + 13, 19, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Direction tick.
      ctx.fillStyle = '#fde68a';
      const tx = x + Math.cos(p.facing) * 24, ty = y + 13 + Math.sin(p.facing) * 10;
      ctx.beginPath();
      ctx.arc(tx, ty, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    const celebrating = p.celebrateTimer > 0;
    const bounce = celebrating ? Math.abs(Math.sin(now * 9 + p.id)) * 9 : 0;
    const lean = clamp(speed / 900, 0, 0.32);
    const swing = Math.sin(p.runPhase) * clamp(speed / 260, 0, 1);
    const dive = p.diveTimer > 0 ? p.diveDir * 0.9 : 0;

    ctx.save();
    ctx.translate(x, y - bounce);
    ctx.rotate(dive);
    // Legs (socks + boots), swinging with the run cycle.
    ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      const legSwing = celebrating ? s * 4 : swing * s * 9;
      ctx.strokeStyle = p.team.socks;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(s * 5, 6);
      ctx.lineTo(s * 5 + legSwing * 0.7, 17);
      ctx.stroke();
      ctx.strokeStyle = '#14141a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(s * 5 + legSwing * 0.7, 17);
      ctx.lineTo(s * 5 + legSwing * 0.7 + Math.cos(p.facing) * 5, 19);
      ctx.stroke();
    }
    // Shorts.
    ctx.fillStyle = p.team.shorts;
    ctx.beginPath();
    ctx.roundRect(-10, -2, 20, 11, 4);
    ctx.fill();
    // Torso: shirt with a darker sash so kits read at speed.
    ctx.save();
    ctx.rotate(lean * Math.cos(p.facing) * 0.4);
    ctx.fillStyle = p.team.shirt;
    ctx.beginPath();
    ctx.roundRect(-12, -22, 24, 22, 7);
    ctx.fill();
    ctx.fillStyle = p.team.shirtDark;
    ctx.fillRect(-12, -13, 24, 6);
    // Arms.
    for (const s of [-1, 1]) {
      const armSwing = celebrating ? -16 : swing * -s * 8;
      ctx.strokeStyle = p.skin;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(s * 11, -18);
      ctx.lineTo(s * 16, -18 + 13 + armSwing * 0.4);
      ctx.stroke();
      ctx.strokeStyle = p.team.shirt;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(s * 11, -19);
      ctx.lineTo(s * 14, -12);
      ctx.stroke();
    }
    // Head.
    ctx.fillStyle = p.skin;
    ctx.beginPath();
    ctx.arc(0, -29, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(30,20,14,0.9)';
    ctx.beginPath();
    ctx.arc(0, -32, 8, Math.PI * 1.02, Math.PI * 1.98);
    ctx.fill();
    // Shirt number.
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(p.shirtNumber), 0, -6);
    ctx.restore();
    ctx.restore();

    // Stamina pip under the active player.
    if (isActive) {
      const w = 34;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(x - w / 2, y + 24, w, 5);
      ctx.fillStyle = p.stamina < PLAYER.tiredBelow ? '#f87171' : '#4ade80';
      ctx.fillRect(x - w / 2, y + 24, (w * p.stamina) / PLAYER.staminaMax, 5);
    }
    if (hasBall && p.role !== 'GK') {
      ctx.fillStyle = 'rgba(253,230,138,0.9)';
      ctx.beginPath();
      ctx.arc(x, y - 46 - Math.sin(now * 6) * 2, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawBall(match) {
    const ctx = this.ctx;
    const ball = match.ball;
    // Motion streak.
    if (ball.trail.length > 2 && Math.hypot(ball.vx, ball.vy) > 260) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ball.trail.forEach((pt, i) => {
        const x = OX + pt.x, y = OY + pt.y;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    const x = OX + ball.x, y = OY + ball.y;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(x + 2, y + 7, 8, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(15,23,42,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Pentagon patches rotating with spin.
    ctx.fillStyle = '#1e293b';
    for (let i = 0; i < 5; i++) {
      const a = ball.spin + (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 4.6, y + Math.sin(a) * 4.6, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x, y, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  drawParticles(match) {
    const ctx = this.ctx;
    for (const pt of match.particles) {
      ctx.save();
      ctx.translate(OX + pt.x, OY + pt.y);
      ctx.rotate(pt.rot);
      ctx.globalAlpha = clamp(1 - pt.age / pt.life, 0, 1);
      ctx.fillStyle = pt.colour;
      ctx.fillRect(-pt.size / 2, -pt.size / 4, pt.size, pt.size / 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  drawScoreboard(match) {
    const ctx = this.ctx;
    const w = 470, h = 40;
    const x = VIEW.width / 2 - w / 2, y = 8;
    ctx.fillStyle = 'rgba(8,12,26,0.88)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Team colour chips.
    ctx.fillStyle = TEAMS[0].shirt;
    ctx.fillRect(x + 14, y + 11, 18, 18);
    ctx.fillStyle = TEAMS[1].shirt;
    ctx.fillRect(x + w - 32, y + 11, 18, 18);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(TEAMS[0].short, x + 40, y + 27);
    ctx.textAlign = 'right';
    ctx.fillText(TEAMS[1].short, x + w - 40, y + 27);
    ctx.textAlign = 'center';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(`${match.score[0]} - ${match.score[1]}`, VIEW.width / 2, y + 29);
    // Clock pill.
    const clockText = match.state === 'menu' ? 'FRIENDLY'
      : match.state === 'fulltime' ? 'FULL TIME'
      : match.state === 'halftime' ? 'HALF TIME'
      : `${match.half === 1 ? '1st' : '2nd'}  ${match.minute}'`;
    ctx.font = 'bold 14px system-ui, sans-serif';
    const cw = ctx.measureText(clockText).width + 22;
    ctx.fillStyle = '#f5c542';
    ctx.beginPath();
    ctx.roundRect(VIEW.width / 2 - cw / 2, y + h + 4, cw, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#1c1405';
    ctx.fillText(clockText, VIEW.width / 2, y + h + 19);
  }

  drawCommentary(match) {
    const ctx = this.ctx;
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const text = match.commentary;
    const w = ctx.measureText(text).width + 36;
    const x = VIEW.width / 2 - w / 2, y = VIEW.height - 38;
    ctx.fillStyle = 'rgba(8,12,26,0.78)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, 28, 14);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(text, VIEW.width / 2, y + 19);
  }

  drawChargeBar(match) {
    const ctx = this.ctx;
    const p = match.activePlayer;
    const x = OX + p.x - 30, y = OY + p.y - 58;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x, y, 60, 8);
    const grad = ctx.createLinearGradient(x, 0, x + 60, 0);
    grad.addColorStop(0, '#4ade80');
    grad.addColorStop(0.65, '#facc15');
    grad.addColorStop(1, '#ef4444');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, 60 * match.charge, 8);
  }

  panel(w, h) {
    const ctx = this.ctx;
    const x = VIEW.width / 2 - w / 2, y = VIEW.height / 2 - h / 2;
    ctx.fillStyle = 'rgba(6,10,22,0.82)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245,197,66,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    return { x, y, w, h };
  }

  drawMenu(match) {
    const ctx = this.ctx;
    const { x, y, w } = this.panel(640, 340);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5c542';
    ctx.font = 'bold 44px Georgia, serif';
    ctx.fillText('HARBOUR LIGHTS FC', VIEW.width / 2, y + 66);
    ctx.fillStyle = '#e8ecf6';
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillText('Harbour Lights vs Ember Athletic — a five-a-side night match', VIEW.width / 2, y + 100);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = '#a9b4d0';
    const lines = [
      'Two halves, one floodlit pitch. Pass to shape the move,',
      'press to win it back, mind your stamina, and finish.',
      '',
      'WASD move · Shift sprint · J pass · L through ball',
      'Hold K to charge a shot · mouse aims, click passes',
    ];
    lines.forEach((line, i) => ctx.fillText(line, VIEW.width / 2, y + 140 + i * 24));
    // Difficulty selector.
    const levels = [['1', 'Amateur'], ['2', 'Pro'], ['3', 'Legend']];
    levels.forEach(([key, label], i) => {
      const bx = VIEW.width / 2 - 210 + i * 145;
      const selected = match.difficulty.label === label;
      ctx.fillStyle = selected ? '#f5c542' : 'rgba(255,255,255,0.10)';
      ctx.beginPath();
      ctx.roundRect(bx, y + 252, 130, 34, 9);
      ctx.fill();
      ctx.fillStyle = selected ? '#1c1405' : '#e8ecf6';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText(`${key}  ${label}`, bx + 65, y + 274);
    });
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText('Press SPACE or click to kick off', VIEW.width / 2, y + 318);
    void x; void w;
  }

  drawGoalBanner(match) {
    const ctx = this.ctx;
    const scorer = match.lastScorer;
    ctx.textAlign = 'center';
    ctx.font = 'bold 92px Georgia, serif';
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillText('GOAL!', VIEW.width / 2 + 4, VIEW.height / 2 - 56);
    ctx.fillStyle = TEAMS[scorer.team].shirt;
    ctx.fillText('GOAL!', VIEW.width / 2, VIEW.height / 2 - 60);
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(
      `${TEAMS[scorer.team].name}  ${match.score[0]} - ${match.score[1]}  ·  ${scorer.minute}'`,
      VIEW.width / 2, VIEW.height / 2 - 18);
  }

  drawCentrePanel(title, line1, line2) {
    const ctx = this.ctx;
    const { y } = this.panel(520, 190);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5c542';
    ctx.font = 'bold 42px Georgia, serif';
    ctx.fillText(title, VIEW.width / 2, y + 70);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 21px system-ui, sans-serif';
    ctx.fillText(line1, VIEW.width / 2, y + 112);
    ctx.fillStyle = '#a9b4d0';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(line2, VIEW.width / 2, y + 144);
  }

  drawFullTime(match) {
    const ctx = this.ctx;
    const { y } = this.panel(600, 330);
    const [h, a] = match.score;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5c542';
    ctx.font = 'bold 46px Georgia, serif';
    ctx.fillText('FULL TIME', VIEW.width / 2, y + 64);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(`${TEAMS[0].name}  ${h} - ${a}  ${TEAMS[1].name}`, VIEW.width / 2, y + 112);
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillStyle = h > a ? '#4ade80' : h < a ? '#f87171' : '#e2e8f0';
    ctx.fillText(h > a ? 'Harbour Lights win it under the lights!' : h < a ? 'Ember Athletic take the points.' : 'Honours even at the Harbour.', VIEW.width / 2, y + 146);
    ctx.fillStyle = '#a9b4d0';
    ctx.font = '16px system-ui, sans-serif';
    const rows = [
      `Shots        ${match.stats.shots[0]}  -  ${match.stats.shots[1]}`,
      `Passes       ${match.stats.passes[0]}  -  ${match.stats.passes[1]}`,
      `Tackles won  ${match.stats.tackles[0]}  -  ${match.stats.tackles[1]}`,
    ];
    rows.forEach((row, i) => ctx.fillText(row, VIEW.width / 2, y + 190 + i * 28));
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText('Press R for a rematch · M for the menu', VIEW.width / 2, y + 300);
  }
}

export { HUMAN_TEAM };
