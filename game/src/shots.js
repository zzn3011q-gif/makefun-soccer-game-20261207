// Deterministic screenshot scenes for Neon Strikers vs Pixel Rovers.
// Opening the game with ?shot=kickoff|play|goal|fulltime renders one fixed
// frame of that moment, with the clock and the score frozen, so the
// screenshots in screenshots/ are reproducible renders of the game's own
// code — never edited, composited or borrowed.

import { PITCH } from './config.js';
import { PHASE } from './world.js';

/** Parse the ?shot= parameter from the page's URL. */
export function shotFromUrl(url) {
  const params = new URLSearchParams(url.split('?')[1] ?? '');
  const shot = params.get('shot');
  if (!shot) return null;
  return ['kickoff', 'play', 'goal', 'fulltime'].includes(shot) ? shot : null;
}

/** Place one player at a spot, facing a direction, at rest. */
function placeAt(p, x, y, facing = 0) {
  if (!p) return null;
  p.x = x;
  p.y = y;
  p.facing = facing;
  p.vx = 0;
  p.vy = 0;
  return p;
}

/** Find a player by team and role. */
function findByRole(match, teamKey, role) {
  return match.players.find((q) => q.team === teamKey && q.role === role) ?? null;
}

/** Find the nth outfield player of a team, in formation order. */
function findOutfield(match, teamKey, index) {
  const list = match.players.filter((q) => q.team === teamKey && q.role !== 'GK');
  return list[index] ?? null;
}

/**
 * Apply a placement table: each entry names a team and either an outfield
 * index or a role, plus a spot — absolute `x, y`, or offsets `dx, dy`
 * from the centre spot — and a facing. Named entries are returned by name.
 */
function applyPlacements(match, table, cx, cy) {
  const named = {};
  for (const entry of table) {
    const p = entry.role
      ? findByRole(match, entry.team, entry.role)
      : findOutfield(match, entry.team, entry.index);
    const x = entry.x ?? cx + entry.dx;
    const y = entry.y ?? cy + entry.dy;
    placeAt(p, x, y, entry.facing ?? 0);
    if (entry.name && p) named[entry.name] = p;
  }
  return named;
}

function sceneKickoff(match) {
  match.startMatch();
  match.phase = PHASE.KICKOFF;
  match.phaseTime = 0.4;
  match.clock = 120;
}

function scenePlay(match) {
  const cx = PITCH.x + PITCH.width / 2;
  const cy = PITCH.y + PITCH.height / 2;
  const left = PITCH.x;
  const right = PITCH.x + PITCH.width;
  match.startMatch();
  match.phase = PHASE.PLAY;
  match.clock = 83; // 01:23 left, mid-match
  match.score = { home: 1, away: 0 };
  match.events.push('GOAL! Neon Strikers score — 1–0.');
  // A diagonal run, not a standoff: the home forward carries the ball
  // up the left channel while the midfielder cuts diagonally into space
  // ahead of him and a Rover presses from behind.
  const { striker, runner } = applyPlacements(match, [
    { team: 'home', index: 3, dx: -90, dy: 55, facing: 0.4, name: 'striker' },
    { team: 'home', index: 2, dx: 80, dy: -70, facing: 0.5, name: 'runner' },
    { team: 'away', index: 2, dx: -150, dy: 90, facing: 0.1 },
    { team: 'home', index: 3, dx: -260, dy: -40, facing: 0.2 },
    { team: 'away', index: 1, dx: 210, dy: -80, facing: Math.PI },
    { team: 'home', index: 0, dx: -330, dy: 80, facing: 0.1 },
    { team: 'away', index: 3, dx: 300, dy: 60, facing: Math.PI + 0.2 },
    { team: 'home', role: 'GK', x: left + 30, y: cy, facing: 0 },
    { team: 'away', role: 'GK', x: right - 30, y: cy, facing: Math.PI },
  ], cx, cy);
  match.ball.owner = striker;
  match.ball.x = cx - 70;
  match.ball.y = cy + 47;
  match.ball.vx = 165;
  match.ball.vy = -40;
  if (runner) {
    runner.runX = cx + 200;
    runner.runY = cy - 110;
    runner.runTimer = 2.0;
  }
  match.controlled = striker;
  if (striker) striker.stamina = 68;
}

function sceneGoal(match) {
  const cx = PITCH.x + PITCH.width / 2;
  const cy = PITCH.y + PITCH.height / 2;
  const left = PITCH.x;
  const right = PITCH.x + PITCH.width;
  match.startMatch();
  match.phase = PHASE.GOAL;
  match.phaseTime = 1.1;
  match.clock = 47; // 00:47 left
  match.score = { home: 2, away: 1 };
  match.lastScorer = 'home';
  const { scorer } = applyPlacements(match, [
    { team: 'home', index: 3, x: right - 170, y: cy - 30, facing: 0, name: 'scorer' },
    { team: 'home', index: 2, x: right - 260, y: cy + 60, facing: -0.4 },
    { team: 'home', index: 1, x: right - 330, y: cy - 90, facing: -0.2 },
    { team: 'away', index: 2, x: right - 240, y: cy - 70, facing: Math.PI },
    { team: 'away', index: 3, x: right - 300, y: cy + 90, facing: Math.PI + 0.3 },
    { team: 'away', role: 'GK', x: right - 40, y: cy + 52, facing: Math.PI },
    { team: 'home', role: 'GK', x: left + 30, y: cy, facing: 0 },
  ], cx, cy);
  match.goalScorerName = scorer ? scorer.name : 'Neon Strikers';
  match.ball.owner = null;
  match.ball.x = right - 8;
  match.ball.y = cy + 12;
  match.ball.vx = 120;
  match.ball.vy = 40;
  match.events.push('GOAL! Neon Strikers score — 2–1.');
  match.controlled = scorer;
}

function sceneFulltime(match) {
  const cx = PITCH.x + PITCH.width / 2;
  const cy = PITCH.y + PITCH.height / 2;
  const left = PITCH.x;
  const right = PITCH.x + PITCH.width;
  match.startMatch();
  match.phase = PHASE.FULLTIME;
  match.phaseTime = 0.5;
  match.clock = 0;
  match.score = { home: 3, away: 2 };
  match.shotCount = { home: 9, away: 7 };
  match.events.push('Full time! Neon Strikers win 3–2.');
  match.ball.owner = null;
  match.ball.x = cx;
  match.ball.y = cy;
  match.ball.vx = 0;
  match.ball.vy = 0;
  applyPlacements(match, [
    { team: 'home', index: 3, dx: -120, dy: -40, facing: 0.5 },
    { team: 'home', index: 2, dx: -200, dy: 60, facing: 0.3 },
    { team: 'away', index: 2, dx: 180, dy: -50, facing: Math.PI },
    { team: 'away', index: 3, dx: 240, dy: 70, facing: Math.PI - 0.4 },
    { team: 'home', role: 'GK', x: left + 30, y: cy, facing: 0 },
    { team: 'away', role: 'GK', x: right - 30, y: cy, facing: Math.PI },
  ], cx, cy);
}

/**
 * Arrange a fixed scene on a fresh match. Returns the phase the renderer
 * should show. The match is left paused: the loop renders one frame and
 * stops advancing the clock, so the shot is the same every time.
 */
export function applyShot(match, shot) {
  if (shot === 'kickoff') sceneKickoff(match);
  else if (shot === 'play') scenePlay(match);
  else if (shot === 'goal') sceneGoal(match);
  else if (shot === 'fulltime') sceneFulltime(match);
}
