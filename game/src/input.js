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
      const point = this.toCanvasPoint(event);
      this.mouse.x = point.x;
      this.mouse.y = point.y;
      this.mouse.inside = true;
    });
    canvas.addEventListener('mouseleave', () => {
      this.mouse.inside = false;
    });
    canvas.addEventListener('mousedown', (event) => {
      if (!this.enabled) return;
      const point = this.toCanvasPoint(event);
      this.click = { x: point.x, y: point.y, button: event.button };
      this._noteGesture();
    });
  }

  /** A pointer event's position in canvas pixels. */
  toCanvasPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (this.canvas.width / rect.width),
      y: (event.clientY - rect.top) * (this.canvas.height / rect.height),
    };
  }

  _noteGesture() {
    if (!this._gestureSeen) {
      this._gestureSeen = true;
      if (this.onFirstGesture) this.onFirstGesture();
    }
  }

  /** Normalised movement vector from the held keys, or null when idle. */
  moveVector() {
    const sum = { x: 0, y: 0 };
    for (const code of this.held) {
      const dir = MOVE_KEYS[code];
      if (dir) {
        sum.x += dir[0];
        sum.y += dir[1];
      }
    }
    if (sum.x === 0 && sum.y === 0) return null;
    const length = Math.hypot(sum.x, sum.y);
    return { x: sum.x / length, y: sum.y / length };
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
