// Keyboard and mouse input for Neon Strikers vs Pixel Rovers.
// The player moves with WASD or the arrow keys, sprints with Shift, shoots
// with Space, passes with X, and can also steer with the mouse: click the
// pitch to run there, or click beyond the ball to shoot at that spot.
// Keys are tracked as a held set so diagonal movement just works.

const MOVE_KEYS = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = new Set();
    // Edge-triggered actions, consumed once per frame by the game loop.
    this.pressed = new Set();
    // Mouse position in canvas pixels, and the last click, if any.
    this.mouse = { x: 0, y: 0, inside: false };
    this.click = null;
    this.enabled = true;
    this.onFirstGesture = null;
    this._gestureSeen = false;

    window.addEventListener('keydown', (event) => {
      if (!this.enabled) return;
      if (MOVE_KEYS[event.code] || event.code === 'Space') event.preventDefault();
      if (!event.repeat) this.pressed.add(event.code);
      this.held.add(event.code);
      this._noteGesture();
    });
    window.addEventListener('keyup', (event) => {
      this.held.delete(event.code);
    });
    window.addEventListener('blur', () => {
      this.held.clear();
    });

    canvas.addEventListener('mousemove', (event) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      this.mouse.x = (event.clientX - rect.left) * scaleX;
      this.mouse.y = (event.clientY - rect.top) * scaleY;
      this.mouse.inside = true;
    });
    canvas.addEventListener('mouseleave', () => {
      this.mouse.inside = false;
    });
    canvas.addEventListener('mousedown', (event) => {
      if (!this.enabled) return;
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      this.click = {
        x: (event.clientX - rect.left) * scaleX,
        y: (event.clientY - rect.top) * scaleY,
        button: event.button,
      };
      this._noteGesture();
    });
  }

  _noteGesture() {
    if (!this._gestureSeen) {
      this._gestureSeen = true;
      if (this.onFirstGesture) this.onFirstGesture();
    }
  }

  /** Normalised movement vector from the held keys, or null when idle. */
  moveVector() {
    let x = 0;
    let y = 0;
    for (const code of this.held) {
      const dir = MOVE_KEYS[code];
      if (dir) {
        x += dir[0];
        y += dir[1];
      }
    }
    if (x === 0 && y === 0) return null;
    const length = Math.hypot(x, y);
    return { x: x / length, y: y / length };
  }

  get sprint() {
    return this.held.has('ShiftLeft') || this.held.has('ShiftRight');
  }

  /** True once, on the frame the key went down. */
  consume(code) {
    if (this.pressed.has(code)) {
      this.pressed.delete(code);
      return true;
    }
    return false;
  }

  /** True once, on the frame the mouse was clicked. */
  consumeClick() {
    const click = this.click;
    this.click = null;
    return click;
  }

  /** Clear edge-triggered state at the end of a frame. */
  endFrame() {
    this.pressed.clear();
    this.click = null;
  }
}
