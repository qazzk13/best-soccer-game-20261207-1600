// input.js — keyboard and mouse state, edge-triggered presses, and the
// aim point the mouse gives us. The match reads this; it never writes back.

export class Input {
  constructor(canvas, viewToWorld) {
    this.canvas = canvas;
    this.viewToWorld = viewToWorld;
    this.keys = new Set();
    this.pressed = new Set();       // keys that went down since last poll
    this.mouse = { x: 0, y: 0, down: false, rightDown: false, clicked: false, rightClicked: false };
    this.enabled = true;

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) this.pressed.add(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.down = false; this.mouse.rightDown = false; });

    canvas.addEventListener('mousemove', (e) => {
      const p = this.viewToWorld(e);
      this.mouse.x = p.x;
      this.mouse.y = p.y;
    });
    canvas.addEventListener('mousedown', (e) => {
      const p = this.viewToWorld(e);
      this.mouse.x = p.x;
      this.mouse.y = p.y;
      if (e.button === 0) { this.mouse.down = true; this.mouse.clicked = true; }
      if (e.button === 2) { this.mouse.rightDown = true; this.mouse.rightClicked = true; }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.down = false;
      if (e.button === 2) this.mouse.rightDown = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Movement vector from WASD / arrows, normalised; {0,0} when idle.
  moveVector() {
    let x = 0, y = 0;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) y -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) y += 1;
    const len = Math.hypot(x, y);
    return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
  }

  sprinting() { return this.keys.has('shift'); }
  passHeld() { return this.keys.has('j') || this.keys.has('z'); }
  shootHeld() { return this.keys.has('k') || this.keys.has('x') || this.mouse.rightDown; }
  throughHeld() { return this.keys.has('l') || this.keys.has('c'); }

  // Edge triggers, consumed by the caller.
  takePress(...names) {
    for (const n of names) {
      if (this.pressed.has(n)) { this.pressed.delete(n); return true; }
    }
    return false;
  }

  takeClick() {
    const c = this.mouse.clicked;
    this.mouse.clicked = false;
    return c;
  }

  // Call once per frame after the match has read everything.
  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
    this.mouse.rightClicked = false;
  }
}
