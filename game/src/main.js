// main.js — boot: wire canvas, input, sound, match and renderer together,
// run the fixed-timestep loop, and honour ?shot= staging for screenshots.

import { VIEW, PITCH } from './config.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { Match } from './match.js';
import { Renderer } from './render.js';

const canvas = document.getElementById('pitch');
const sound = new SoundBank();
const match = new Match(sound);
const renderer = new Renderer(canvas);

// Convert a mouse event to pitch coordinates (the world the match uses).
function viewToWorld(event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = VIEW.width / rect.width;
  const scaleY = VIEW.height / rect.height;
  return {
    x: (event.clientX - rect.left) * scaleX - PITCH.marginX,
    y: (event.clientY - rect.top) * scaleY - PITCH.marginTop,
  };
}

const input = new Input(canvas, viewToWorld);
window.addEventListener('keydown', () => sound.unlock(), { once: false });
canvas.addEventListener('mousedown', () => sound.unlock());

// Screenshot staging: ?shot=start|play|goal|end freezes a real moment of
// the game so the maker's screenshots are honest renders of this code.
const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  match.stageShot(shot);
  renderer.draw(match, input, performance.now() / 1000);
  window.__shotReady = true;
} else {
  const STEP = 1 / 120;         // fixed physics step, render each frame
  let last = performance.now();
  let accumulator = 0;
  function frame(now) {
    const frameDt = Math.min(0.1, (now - last) / 1000);
    last = now;
    accumulator += frameDt;
    let steps = 0;
    while (accumulator >= STEP && steps < 12) {
      match.update(STEP, input);
      input.endFrame();
      accumulator -= STEP;
      steps++;
    }
    renderer.draw(match, input, now / 1000);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
