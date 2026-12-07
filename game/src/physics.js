// Ball and player physics for Neon Strikers vs Pixel Rovers.
// Plain Euler integration at a fixed step, with the pitch walls and the two
// goal mouths. The ball bounces off the touchlines and the end lines, except
// inside a goal mouth, where it crosses the line and counts as a goal.

import { BALL, GOAL, PITCH, PLAYER } from './config.js';

/** Goal mouth vertical span, centred on the pitch. */
export function goalMouth() {
  const cy = PITCH.y + PITCH.height / 2;
  return { top: cy - GOAL.mouth / 2, bottom: cy + GOAL.mouth / 2, cy };
}

/** True when a point is inside the pitch rectangle. */
export function insidePitch(x, y) {
  return x >= PITCH.x && x <= PITCH.x + PITCH.width && y >= PITCH.y && y <= PITCH.y + PITCH.height;
}

/**
 * Move the ball one step. Returns 'home' or 'away' when the ball crosses a
 * goal line inside the mouth — the team that scored — or null.
 */
export function stepBall(ball, dt) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const damp = Math.pow(BALL.friction, dt);
  ball.vx *= damp;
  ball.vy *= damp;
  if (Math.hypot(ball.vx, ball.vy) < 4) {
    ball.vx = 0;
    ball.vy = 0;
  }

  const mouth = goalMouth();
  const r = BALL.radius;
  const left = PITCH.x;
  const right = PITCH.x + PITCH.width;
  const top = PITCH.y;
  const bottom = PITCH.y + PITCH.height;

  // Touchlines: always bounce. `bounced` is set for the frame a wall is
  // hit, so the caller can play a tick; it is cleared on the next step.
  ball.bounced = false;
  if (ball.y - r < top) {
    ball.y = top + r;
    ball.vy = Math.abs(ball.vy) * BALL.bounce;
    ball.bounced = true;
  } else if (ball.y + r > bottom) {
    ball.y = bottom - r;
    ball.vy = -Math.abs(ball.vy) * BALL.bounce;
    ball.bounced = true;
  }

  // End lines: bounce unless the ball is inside the mouth, where its
  // leading edge crossing the line is a goal at once. The goal check must
  // use the ball's edge, not its centre: the bounce below fires when the
  // edge touches the line, so a centre check could never be reached.
  const inMouth = ball.y > mouth.top && ball.y < mouth.bottom;
  if (inMouth && ball.x - r < left) return 'away';
  if (inMouth && ball.x + r > right) return 'home';
  if (ball.x - r < left) {
    ball.x = left + r;
    ball.vx = Math.abs(ball.vx) * BALL.bounce;
    ball.bounced = true;
  } else if (ball.x + r > right) {
    ball.x = right - r;
    ball.vx = -Math.abs(ball.vx) * BALL.bounce;
    ball.bounced = true;
  }
  return null;
}

/**
 * Kick-ahead dribbling: the carrier does not pin the ball to their feet,
 * they touch it forward a step at a time. Called once per step while a
 * player owns the ball and the ball is within touch of their front foot:
 * the ball keeps its own velocity, and the touch only sets its speed along
 * the carrier's facing — at least the dribble speed while the carrier
 * moves, zero when they stand still — so on a sharp turn the ball rolls on
 * in the old direction for a beat before it is touched again. Returns true
 * when a touch happened (the ball was in reach of the foot).
 */
export function touchDribble(ball, player, dt) {
  const dirX = Math.cos(player.facing);
  const dirY = Math.sin(player.facing);
  const footX = player.x + dirX * PLAYER.dribbleDistance;
  const footY = player.y + dirY * PLAYER.dribbleDistance;
  const dx = ball.x - footX;
  const dy = ball.y - footY;
  // The touch only reaches just past the foot: on a sharp turn the foot
  // moves away and the ball rolls on in the old direction until the carrier
  // catches it again, instead of snapping to the new facing at once.
  if (Math.hypot(dx, dy) > 14) return false;
  const carrierSpeed = Math.hypot(player.vx, player.vy);
  const along = player.vx * dirX + player.vy * dirY;
  // While the carrier runs, the ball is kept at least at dribble speed
  // ahead of them; standing still, the ball is eased to a stop at the foot.
  const target = carrierSpeed > 10 ? Math.max(along, BALL.dribbleSpeed) : 0;
  const current = ball.vx * dirX + ball.vy * dirY;
  const dv = target - current;
  ball.vx += dirX * dv;
  ball.vy += dirY * dv;
  // Pull the ball gently back toward the foot so a slow dribble does not
  // let it drift away sideways.
  ball.vx += (footX - ball.x) * 2.5 * dt;
  ball.vy += (footY - ball.y) * 2.5 * dt;
  return true;
}

/** Kick the ball in a direction, clamping the speed to the ball's maximum. */
export function kickBall(ball, dx, dy, speed) {
  const length = Math.hypot(dx, dy) || 1;
  const v = Math.min(speed, BALL.maxSpeed);
  ball.vx = (dx / length) * v;
  ball.vy = (dy / length) * v;
  ball.owner = null;
  ball.lastTouch = null;
}

/** Move a player toward a target point at a given speed. */
export function moveToward(player, tx, ty, speed, dt) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) return;
  const step = Math.min(dist, speed * dt);
  player.x += (dx / dist) * step;
  player.y += (dy / dist) * step;
  player.facing = Math.atan2(dy, dx);
}

/**
 * Accelerate a player along a direction, with friction when no input is
 * given. Speed is capped by the player's current top speed (sprint or walk,
 * tired players cannot sprint).
 */
export function stepPlayer(player, dir, sprinting, dt) {
  const tired = player.stamina < PLAYER.staminaFloor;
  const wantsSprint = sprinting && !tired;
  const top = wantsSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
  if (dir) {
    player.vx += dir.x * PLAYER.acceleration * dt;
    player.vy += dir.y * PLAYER.acceleration * dt;
    player.facing = Math.atan2(dir.y, dir.x);
  }
  const speed = Math.hypot(player.vx, player.vy);
  if (speed > top) {
    player.vx = (player.vx / speed) * top;
    player.vy = (player.vy / speed) * top;
  } else if (!dir && speed > 0) {
    const drop = PLAYER.friction * dt;
    if (speed <= drop) {
      player.vx = 0;
      player.vy = 0;
    } else {
      player.vx = (player.vx / speed) * (speed - drop);
      player.vy = (player.vy / speed) * (speed - drop);
    }
  }
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  // Keep players on the pitch; keepers stay near their own goal.
  player.x = Math.max(PITCH.x + PLAYER.radius, Math.min(PITCH.x + PITCH.width - PLAYER.radius, player.x));
  player.y = Math.max(PITCH.y + PLAYER.radius, Math.min(PITCH.y + PITCH.height - PLAYER.radius, player.y));

  // Stamina: sprinting drains it, everything else restores it.
  if (wantsSprint && speed > 40) {
    player.stamina = Math.max(0, player.stamina - PLAYER.sprintDrain * dt);
  } else {
    player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
  }
  return wantsSprint;
}

/** Distance between two points on the pitch. */
export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
