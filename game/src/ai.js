// Team AI for Neon Strikers vs Pixel Rovers.
// The two sides share one system but not one temperament: Neon press high
// and shoot early, Rovers sit deeper, pass early and counter (see
// config.js tendency). The ideas are simple and visible: chase the ball
// when you are the closest, hold your shape otherwise, shoot when you are
// close to goal, and pass when a shot is not on. The keeper stays on the
// line, tracks the ball and dives at shots.

import { BALL, GOAL, KEEPER, PITCH, PLAYER } from './config.js';
import { distance, goalMouth, kickBall, moveToward, stepPlayer } from './physics.js';

/** Where a player should stand when their team does not have the ball. */
function defensiveSpot(match, player) {
  const ball = match.ball;
  const team = match.teamOf(player);
  const dir = team.attackDirection;
  // Shift the whole shape toward the ball, but keep the formation's bones.
  const shiftX = (ball.x - (PITCH.x + PITCH.width / 2)) * 0.22 * dir;
  let shiftY = (ball.y - (PITCH.y + PITCH.height / 2)) * 0.18;
  // The away side shades toward the side the player attacks most, once the
  // match has given it something to adapt to (see Match.updateAdaptation).
  if (player.team === 'away') shiftY += match.adaptShiftY ?? 0;
  return {
    x: Math.max(PITCH.x + 20, Math.min(PITCH.x + PITCH.width - 20, player.homeX + shiftX)),
    y: Math.max(PITCH.y + 20, Math.min(PITCH.y + PITCH.height - 20, player.homeY + shiftY)),
  };
}

/** Where a player should stand when their team has the ball. */
function attackingSpot(match, player) {
  const team = match.teamOf(player);
  const dir = team.attackDirection;
  // Push up the pitch, spread wide, and stay goal-side of the ball carrier.
  // How far up is a team tendency: Neon push high, Rovers stay closer home.
  const push = (team.tendency?.pushUp ?? 90) * dir;
  // Ball on the wing: the far-side midfielder drifts toward the far post.
  const cy = PITCH.y + PITCH.height / 2;
  if (player.role === 'MF' && Math.abs(match.ball.y - cy) > 130) {
    const goalX = dir === 1 ? PITCH.x + PITCH.width : PITCH.x;
    const farPostY = match.ball.y < cy ? cy + GOAL.mouth / 2 : cy - GOAL.mouth / 2;
    return {
      x: Math.max(PITCH.x + 20, Math.min(PITCH.x + PITCH.width - 20, goalX - dir * 160)),
      y: Math.max(PITCH.y + 20, Math.min(PITCH.y + PITCH.height - 20, farPostY)),
    };
  }
  return {
    x: Math.max(PITCH.x + 20, Math.min(PITCH.x + PITCH.width - 20, player.homeX + push)),
    y: player.homeY,
  };
}

/** Pick the team's best shooter: closest outfield player to the ball. */
function closestOutfield(match, teamKey, exclude) {
  let best = null;
  let bestDist = Infinity;
  for (const p of match.players) {
    if (p.team !== teamKey || p.role === 'GK' || p === exclude) continue;
    const d = distance(p, match.ball);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return { player: best, distance: bestDist };
}

/** The keeper's job: guard the line, track the ball, dive at danger. */
function runKeeper(match, keeper, dt, sound) {
  const team = match.teamOf(keeper);
  const ownGoalX = team.attackDirection === 1 ? PITCH.x : PITCH.x + PITCH.width;
  const mouth = goalMouth();
  const ball = match.ball;
  const ballComing = ball.owner === null && ball.vx * team.attackDirection < -120;
  const lineX = ownGoalX + KEEPER.lineOffset * team.attackDirection;

  if (ball.owner === keeper) {
    // The keeper has it: clear it up the pitch after a beat.
    keeper.clearTimer = (keeper.clearTimer ?? 0) + dt;
    if (keeper.clearTimer > 0.7) {
      keeper.clearTimer = 0;
      const target = match.players.find((p) => p.team === keeper.team && p.role === 'MF');
      if (target) kickBall(ball, target.x - ball.x, target.y - ball.y, BALL.passSpeed + 120);
      else kickBall(ball, team.attackDirection * 400, (Math.random() - 0.5) * 200, BALL.passSpeed);
      sound.kick(0.8);
    }
    return;
  }
  keeper.clearTimer = 0;

  // A shot at goal: the keeper does not know exactly where it is going.
  // He freezes for a reaction beat, guesses the height — and sometimes
  // guesses wrong — so a well-placed shot into the corner beats him.
  const ballSpeed = Math.hypot(ball.vx, ball.vy);
  const shotAtGoal = ball.owner === null && ballSpeed > 500 && ball.vx * team.attackDirection < -100;
  keeper.reactTimer = keeper.reactTimer ?? 0;
  keeper.guessError = keeper.guessError ?? 0;
  keeper.wasShot = keeper.wasShot ?? false;
  if (shotAtGoal && !keeper.wasShot) {
    keeper.reactTimer = KEEPER.reaction;
    keeper.guessError = (Math.random() - 0.5) * KEEPER.guessError;
  }
  keeper.wasShot = shotAtGoal;
  if (keeper.reactTimer > 0) {
    // Frozen on the line, watching the shot come in.
    keeper.reactTimer -= dt;
    return;
  }

  // Position: on the line, level with the ball, clamped to the mouth — but
  // the keeper never tracks perfectly: he stays a step toward the middle,
  // so a shot into the corner beats him. After the player has scored twice
  // from one corner, he leans his guess that way (see updateAdaptation).
  const trackedY =
    mouth.cy + (ball.y - mouth.cy) * 0.8 + keeper.guessError + (match.adaptKeeperBias ?? 0);
  const targetY = Math.max(mouth.top + 12, Math.min(mouth.bottom - 12, trackedY));
  const speed = ballComing ? KEEPER.diveSpeed : PLAYER.walkSpeed * 0.9;
  moveToward(keeper, lineX, targetY, speed, dt);
  keeper.vx = 0;
  keeper.vy = 0;
}

/** One outfield AI player for one step. */
function runOutfield(match, player, dt, sound) {
  const ball = match.ball;
  const team = match.teamOf(player);
  const hasBall = ball.owner === player;
  const teamHasBall = ball.owner && ball.owner.team === player.team;
  const opponentHasBall = ball.owner && ball.owner.team !== player.team;
  const loose = !ball.owner;

  if (hasBall) {
    // Dribble toward the opponent's goal, shooting when in range. How
    // early the shot comes, and how soon pressure forces a pass, is a team
    // tendency: Neon shoot early, Rovers pass early.
    const goalX = team.attackDirection === 1 ? PITCH.x + PITCH.width : PITCH.x;
    const mouth = goalMouth();
    const distToGoal = Math.abs(goalX - player.x);
    const central = Math.abs(player.y - mouth.cy) < GOAL.mouth * 0.75;
    const tendency = team.tendency ?? { shootDist: 300, passAt: 60 };
    if (distToGoal < tendency.shootDist && central) {
      match.shoot(player);
      sound.kick(1);
      return;
    }
    // Otherwise run at goal, veering away from the nearest defender.
    let tx = goalX - team.attackDirection * 30;
    let ty = mouth.cy + (player.y < mouth.cy ? -24 : 24) * 0.4;
    const nearestFoe = closestOutfield(match, player.team === 'home' ? 'away' : 'home').player;
    if (nearestFoe && distance(nearestFoe, player) < 70) {
      ty += player.y < nearestFoe.y ? -70 : 70;
    }
    const dir = { x: tx - player.x, y: ty - player.y };
    const len = Math.hypot(dir.x, dir.y) || 1;
    // Dribbling is slower than sprinting: the ball stays at the carrier's feet.
    stepPlayer(player, { x: dir.x / len, y: dir.y / len }, false, dt);
    // Passing: a teammate is open ahead and the carrier is under pressure.
    if (nearestFoe && distance(nearestFoe, player) < tendency.passAt && Math.random() < dt * 1.2) {
      match.pass(player);
      sound.kick(0.7);
    }
    return;
  }

  if (loose) {
    // Chase the loose ball if you are your team's closest; otherwise hold shape.
    const { player: closest, distance: d } = closestOutfield(match, player.team);
    if (closest === player) {
      const dir = { x: ball.x - player.x, y: ball.y - player.y };
      const len = Math.hypot(dir.x, dir.y) || 1;
      stepPlayer(player, { x: dir.x / len, y: dir.y / len }, d > 120, dt);
    } else {
      const spot = defensiveSpot(match, player);
      stepPlayer(player, directionTo(player, spot), false, dt);
    }
    return;
  }

  if (opponentHasBall) {
    // Press: the closest player hunts the carrier; the rest hold a shape
    // that cuts the passing lanes. How far out the hunt starts is a team
    // tendency — Neon chase from further out, Rovers sit deeper.
    const { player: closest } = closestOutfield(match, player.team);
    const tendency = team.tendency ?? { pressDist: 70 };
    if (closest === player) {
      const carrier = ball.owner;
      const distToCarrier = distance(carrier, player);
      if (distToCarrier > tendency.pressDist * 3) {
        const spot = defensiveSpot(match, player);
        stepPlayer(player, directionTo(player, spot), false, dt);
      } else {
        const dir = { x: carrier.x - player.x, y: carrier.y - player.y };
        const len = Math.hypot(dir.x, dir.y) || 1;
        stepPlayer(player, { x: dir.x / len, y: dir.y / len }, true, dt);
      }
    } else {
      const spot = defensiveSpot(match, player);
      stepPlayer(player, directionTo(player, spot), false, dt);
    }
    return;
  }

  if (teamHasBall) {
    // Support: spread out and offer a pass, staying up the pitch — plus
    // one short diagonal run at a time. When the carrier is pressed, the
    // nearest teammate cuts at most ~200px into the open channel ahead,
    // then drops back to shape. Short and close to the ball: this is five
    // a side on a 1232px pitch, not an eleven-a-side overlap.
    if (player.runTimer > 0) {
      player.runTimer -= dt;
      const dir = directionTo(player, { x: player.runX, y: player.runY });
      if (dir && player.runTimer > 0) {
        stepPlayer(player, dir, false, dt);
        return;
      }
      player.runTimer = 0;
      if (match.runActive === player) {
        match.runActive = null;
        match.runCooldown = 4;
      }
    }
    const carrier = ball.owner;
    if (
      carrier &&
      carrier !== player &&
      !match.runActive &&
      match.runCooldown <= 0 &&
      match.nearestFoeDistance(carrier) < 60
    ) {
      let nearest = null;
      let nearestDist = Infinity;
      for (const q of match.players) {
        if (q.team !== player.team || q === carrier || q.role === 'GK') continue;
        const d = distance(q, carrier);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = q;
        }
      }
      if (nearest === player) {
        const dir = team.attackDirection;
        const cy = PITCH.y + PITCH.height / 2;
        const tx = player.x + dir * 150;
        const ty = player.y + (player.y < cy ? -90 : 90);
        const len = Math.hypot(tx - player.x, ty - player.y) || 1;
        const cap = Math.min(len, 200) / len;
        player.runX = Math.max(PITCH.x + 20, Math.min(PITCH.x + PITCH.width - 20, player.x + (tx - player.x) * cap));
        player.runY = Math.max(PITCH.y + 20, Math.min(PITCH.y + PITCH.height - 20, player.y + (ty - player.y) * cap));
        player.runTimer = 2.5;
        match.runActive = player;
      }
    }
    const spot = attackingSpot(match, player);
    stepPlayer(player, directionTo(player, spot), false, dt);
  }
}

function directionTo(player, spot) {
  const dx = spot.x - player.x;
  const dy = spot.y - player.y;
  const len = Math.hypot(dx, dy);
  if (len < 6) return null;
  return { x: dx / len, y: dy / len };
}

/** Run the AI for every player the human is not driving. */
export function runTeamAi(match, dt, sound) {
  if (match.runCooldown > 0) match.runCooldown -= dt;
  for (const p of match.players) {
    if (p === match.controlled) continue;
    if (p.role === 'GK') runKeeper(match, p, dt, sound);
    else runOutfield(match, p, dt, sound);
  }
}
