// Ball and player physics for Neon Strikers vs Pixel Rovers.
// Plain Euler integration at a fixed step, with the pitch walls and the two
// goal mouths. The ball bounces off the touchlines and the end lines, except
// inside a goal mouth, where it crosses the line and counts as a goal.

import { BALL, GOAL, PITCH, PLAYER } from './config.js';

/** A unit vector from a raw (dx, dy) pair; a zero vector stays zero. */
function unitVector(dx, dy) {
  const length = Math.hypot(dx, dy);
  if (length === 0) return { x: 0, y: 0 };
  return { x: dx / length, y: dy / length };
}

/** Goal mouth vertical span, centred on the pitch. */
export function goalMouth() {
  const cy = PITCH.y + PITCH.height / 2;
  return { top: cy - GOAL.mouth / 2, bottom: cy + GOAL.mouth / 2, cy };
}

/** True when a point is inside the pitch rectangle. */
export function insidePitch(x, y) {
  return x >= PITCH.x && x <= PITCH.x + PITCH.width && y >= PITCH.y && y <= PITCH.y + PITCH.height;
}

/** Roll the ball forward one step and damp its speed with air friction. */
function rollBall(ball, dt) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const damp = Math.pow(BALL.friction, dt);
  ball.vx *= damp;
  ball.vy *= damp;
  if (Math.hypot(ball.vx, ball.vy) < 4) {
    ball.vx = 0;
    ball.vy = 0;
  }
}

/**
 * Touchlines always bounce. Returns true when a wall was hit, so the
 * caller can play a tick; the flag is cleared at the start of the next
 * step, so it marks only the frame the wall was hit.
 */
function bounceTouchlines(ball) {
  const r = BALL.radius;
  const top = PITCH.y;
  const bottom = PITCH.y + PITCH.height;
  if (ball.y - r < top) {
    ball.y = top + r;
    ball.vy = Math.abs(ball.vy) * BALL.bounce;
    return true;
  }
  if (ball.y + r > bottom) {
    ball.y = bottom - r;
    ball.vy = -Math.abs(ball.vy) * BALL.bounce;
    return true;
  }
  return false;
}

/**
 * End lines: bounce, unless the ball is inside the mouth, where its
 * leading edge crossing the line is a goal at once. Returns 'home' or
 * 'away' for a goal, 'bounce' when the ball hit the wall, or null.
 * The goal check must use the ball's edge, not its centre: the bounce
 * below fires when the edge touches the line, so a centre check could
 * never be reached.
 */
function endLineOutcome(ball) {
  const mouth = goalMouth();
  const r = BALL.radius;
  const left = PITCH.x;
  const right = PITCH.x + PITCH.width;
  const inMouth = ball.y > mouth.top && ball.y < mouth.bottom;
  if (inMouth && ball.x - r < left) return 'away';
  if (inMouth && ball.x + r > right) return 'home';
  if (ball.x - r < left) {
    ball.x = left + r;
    ball.vx = Math.abs(ball.vx) * BALL.bounce;
    return 'bounce';
  }
  if (ball.x + r > right) {
    ball.x = right - r;
    ball.vx = -Math.abs(ball.vx) * BALL.bounce;
    return 'bounce';
  }
  return null;
}

/**
 * Move the ball one step. Returns 'home' or 'away' when the ball crosses a
 * goal line inside the mouth — the team that scored — or null.
 */
export function stepBall(ball, dt) {
  rollBall(ball, dt);
  ball.bounced = false;
  if (bounceTouchlines(ball)) ball.bounced = true;
  const outcome = endLineOutcome(ball);
  if (outcome === 'bounce') ball.bounced = true;
  if (outcome === 'home' || outcome === 'away') return outcome;
  return null;
}

/** Where the carrier's front foot is: ahead of them along their facing. */
function footPosition(player) {
  const dirX = Math.cos(player.facing);
  const dirY = Math.sin(player.facing);
  return {
    x: player.x + dirX * PLAYER.dribbleDistance,
    y: player.y + dirY * PLAYER.dribbleDistance,
    dirX,
    dirY,
  };
}

/**
 * How fast the ball should travel along the carrier's facing after a
 * touch: at least dribble speed while the carrier runs, eased to a stop
 * at the foot when they stand still.
 */
function dribbleTargetSpeed(player, dirX, dirY) {
  const carrierSpeed = Math.hypot(player.vx, player.vy);
  if (carrierSpeed <= 10) return 0;
  const along = player.vx * dirX + player.vy * dirY;
  return Math.max(along, BALL.dribbleSpeed);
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
  const foot = footPosition(player);
  const dx = ball.x - foot.x;
  const dy = ball.y - foot.y;
  // The touch only reaches just past the foot: on a sharp turn the foot
  // moves away and the ball rolls on in the old direction until the carrier
  // catches it again, instead of snapping to the new facing at once.
  if (Math.hypot(dx, dy) > 14) return false;
  const target = dribbleTargetSpeed(player, foot.dirX, foot.dirY);
  const current = ball.vx * foot.dirX + ball.vy * foot.dirY;
  const dv = target - current;
  ball.vx += foot.dirX * dv;
  ball.vy += foot.dirY * dv;
  // Pull the ball gently back toward the foot so a slow dribble does not
  // let it drift away sideways.
  ball.vx += (foot.x - ball.x) * 2.5 * dt;
  ball.vy += (foot.y - ball.y) * 2.5 * dt;
  return true;
}

/** Kick the ball in a direction, clamping the speed to the ball's maximum. */
export function kickBall(ball, dx, dy, speed) {
  const dir = unitVector(dx, dy);
  const v = Math.min(speed, BALL.maxSpeed);
  ball.vx = dir.x * v;
  ball.vy = dir.y * v;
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

/** Push a player along a direction, up to their current top speed. */
function acceleratePlayer(player, dir, dt) {
  player.vx += dir.x * PLAYER.acceleration * dt;
  player.vy += dir.y * PLAYER.acceleration * dt;
  player.facing = Math.atan2(dir.y, dir.x);
}

/** Cap a player's speed at `top`, or bleed it off with friction when idle. */
function capOrBleedSpeed(player, top, hasInput, dt) {
  const speed = Math.hypot(player.vx, player.vy);
  if (speed > top) {
    player.vx = (player.vx / speed) * top;
    player.vy = (player.vy / speed) * top;
    return speed;
  }
  if (!hasInput && speed > 0) {
    const drop = PLAYER.friction * dt;
    if (speed <= drop) {
      player.vx = 0;
      player.vy = 0;
    } else {
      player.vx = (player.vx / speed) * (speed - drop);
      player.vy = (player.vy / speed) * (speed - drop);
    }
  }
  return speed;
}

/** Keep a player on the pitch; keepers stay near their own goal. */
function clampToPitch(player) {
  player.x = Math.max(PITCH.x + PLAYER.radius, Math.min(PITCH.x + PITCH.width - PLAYER.radius, player.x));
  player.y = Math.max(PITCH.y + PLAYER.radius, Math.min(PITCH.y + PITCH.height - PLAYER.radius, player.y));
}

/** Sprinting drains stamina, everything else restores it. */
function updateStamina(player, wantsSprint, speed, dt) {
  if (wantsSprint && speed > 40) {
    player.stamina = Math.max(0, player.stamina - PLAYER.sprintDrain * dt);
  } else {
    player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
  }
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
  if (dir) acceleratePlayer(player, dir, dt);
  const speed = capOrBleedSpeed(player, top, Boolean(dir), dt);
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  clampToPitch(player);
  updateStamina(player, wantsSprint, speed, dt);
  return wantsSprint;
}

/** Distance between two points on the pitch. */
export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
