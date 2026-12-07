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

function movePlayer(match, teamKey, role, x, y, facing = 0) {
  const p = match.players.find((q) => q.team === teamKey && q.role === role);
  if (!p) return null;
  p.x = x;
  p.y = y;
  p.facing = facing;
  p.vx = 0;
  p.vy = 0;
  return p;
}

function moveOutfield(match, teamKey, index, x, y, facing = 0) {
  const list = match.players.filter((q) => q.team === teamKey && q.role !== 'GK');
  const p = list[index];
  if (!p) return null;
  p.x = x;
  p.y = y;
  p.facing = facing;
  p.vx = 0;
  p.vy = 0;
  return p;
}

/**
 * Arrange a fixed scene on a fresh match. Returns the phase the renderer
 * should show. The match is left paused: the loop renders one frame and
 * stops advancing the clock, so the shot is the same every time.
 */
export function applyShot(match, shot) {
  const cx = PITCH.x + PITCH.width / 2;
  const cy = PITCH.y + PITCH.height / 2;
  const left = PITCH.x;
  const right = PITCH.x + PITCH.width;

  if (shot === 'kickoff') {
    match.startMatch();
    match.phase = PHASE.KICKOFF;
    match.phaseTime = 0.4;
    match.clock = 120;
    return;
  }

  if (shot === 'play') {
    match.startMatch();
    match.phase = PHASE.PLAY;
    match.clock = 83; // 01:23 left, mid-match
    match.score = { home: 1, away: 0 };
    match.events.push('GOAL! Neon Strikers score — 1–0.');
    // A diagonal run, not a standoff: the home forward carries the ball
    // up the left channel while the midfielder cuts diagonally into space
    // ahead of him and a Rover presses from behind.
    const striker = moveOutfield(match, 'home', 3, cx - 90, cy + 55, 0.4);
    match.ball.owner = striker;
    match.ball.x = cx - 70;
    match.ball.y = cy + 47;
    match.ball.vx = 165;
    match.ball.vy = -40;
    const runner = moveOutfield(match, 'home', 2, cx + 80, cy - 70, 0.5);
    if (runner) {
      runner.runX = cx + 200;
      runner.runY = cy - 110;
      runner.runTimer = 2.0;
    }
    moveOutfield(match, 'away', 2, cx - 150, cy + 90, 0.1);
    moveOutfield(match, 'home', 3, cx - 260, cy - 40, 0.2);
    moveOutfield(match, 'away', 1, cx + 210, cy - 80, Math.PI);
    moveOutfield(match, 'home', 0, cx - 330, cy + 80, 0.1);
    moveOutfield(match, 'away', 3, cx + 300, cy + 60, Math.PI + 0.2);
    movePlayer(match, 'home', 'GK', left + 30, cy, 0);
    movePlayer(match, 'away', 'GK', right - 30, cy, Math.PI);
    match.controlled = striker;
    if (striker) striker.stamina = 68;
    return;
  }

  if (shot === 'goal') {
    match.startMatch();
    match.phase = PHASE.GOAL;
    match.phaseTime = 1.1;
    match.clock = 47; // 00:47 left
    match.score = { home: 2, away: 1 };
    match.lastScorer = 'home';
    const scorer = moveOutfield(match, 'home', 3, right - 170, cy - 30, 0);
    match.goalScorerName = scorer ? scorer.name : 'Neon Strikers';
    match.ball.owner = null;
    match.ball.x = right - 8;
    match.ball.y = cy + 12;
    match.ball.vx = 120;
    match.ball.vy = 40;
    match.events.push('GOAL! Neon Strikers score — 2–1.');
    moveOutfield(match, 'home', 2, right - 260, cy + 60, -0.4);
    moveOutfield(match, 'home', 1, right - 330, cy - 90, -0.2);
    moveOutfield(match, 'away', 2, right - 240, cy - 70, Math.PI);
    moveOutfield(match, 'away', 3, right - 300, cy + 90, Math.PI + 0.3);
    movePlayer(match, 'away', 'GK', right - 40, cy + 52, Math.PI);
    movePlayer(match, 'home', 'GK', left + 30, cy, 0);
    match.controlled = scorer;
    return;
  }

  if (shot === 'fulltime') {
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
    moveOutfield(match, 'home', 3, cx - 120, cy - 40, 0.5);
    moveOutfield(match, 'home', 2, cx - 200, cy + 60, 0.3);
    moveOutfield(match, 'away', 2, cx + 180, cy - 50, Math.PI);
    moveOutfield(match, 'away', 3, cx + 240, cy + 70, Math.PI - 0.4);
    movePlayer(match, 'home', 'GK', left + 30, cy, 0);
    movePlayer(match, 'away', 'GK', right - 30, cy, Math.PI);
    return;
  }
}
