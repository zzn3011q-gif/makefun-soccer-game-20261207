// Rendering for Neon Strikers vs Pixel Rovers: the pitch, the stands and
// crowd, the two goals, the players, the ball, and the scoreboard with its
// clock. Everything is drawn on one canvas; there are no image assets.

import { BALL, CANVAS_HEIGHT, CANVAS_WIDTH, CROWD, GOAL, HUD_HEIGHT, PITCH, PLAYER } from './config.js';
import { PHASE } from './world.js';
import { goalMouth } from './physics.js';

const STRIPES = 12;

// The crowd's shirt colours, shared by the stands and the goal celebration.
const CROWD_COLOURS = ['#e8e4d8', '#f2c14e', '#7fb3ff', '#ff8a7a', '#9be37e', '#d9a0ff', '#ffd9ec'];

/** One crowd dot's colour: a fixed pseudo-random pattern per seat. */
function crowdColour(x, row, standY) {
  const hash = Math.abs(Math.sin(x * 12.9898 + row * 78.233 + standY) * 43758.5453) % 1;
  return CROWD_COLOURS[Math.floor(hash * CROWD_COLOURS.length)];
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.time = 0;
    // The stands, pitch and goals never change: draw them once to an
    // offscreen canvas and blit it every frame, instead of re-drawing
    // ~400 crowd dots and the whole pitch 60 times a second.
    this.staticLayer = document.createElement('canvas');
    this.staticLayer.width = CANVAS_WIDTH;
    this.staticLayer.height = CANVAS_HEIGHT;
    const staticCtx = this.staticLayer.getContext('2d');
    this.drawStands(staticCtx);
    this.drawPitch(staticCtx);
    this.drawGoals(staticCtx);
    this.tickerCache = { text: null, width: 0 };
    this.labelCache = new Map();
  }

  draw(match, input) {
    const ctx = this.ctx;
    this.time += 1 / 60;
    ctx.drawImage(this.staticLayer, 0, 0);
    if (match.phase === PHASE.GOAL) this.drawCelebration(ctx, match);
    this.drawPlayers(ctx, match);
    this.drawBall(ctx, match);
    this.drawHud(ctx, match);
    if (match.phase === PHASE.TITLE) this.drawTitle(ctx, match);
    if (match.phase === PHASE.GOAL) this.drawGoalBanner(ctx, match);
    if (match.phase === PHASE.FULLTIME) this.drawFullTime(ctx, match);
    if (match.phase === PHASE.KICKOFF) this.drawKickoffHint(ctx, match);
    if (match.hintText && match.phase === PHASE.PLAY) this.drawHint(ctx, match);
    if (input && input.mouse.inside && match.phase === 'play') {
      this.drawMouseHint(ctx, input);
    }
  }

  // The crowd near the goal just scored on bounces for the banner's 2.6
  // seconds, then stops. Cheap on purpose: ~20 dots, one overlay, and the
  // rest of the crowd stays still.
  drawCelebration(ctx, match) {
    const scoredRight = match.lastScorer === 'home';
    const x0 = scoredRight ? CANVAS_WIDTH - 260 : 40;
    for (let i = 0; i < 20; i++) {
      const x = x0 + (i % 10) * 22;
      const y = 30 + Math.floor(i / 10) * 11;
      const bounce = Math.abs(Math.sin(this.time * 6 + i * 0.7)) * 3;
      ctx.fillStyle = CROWD_COLOURS[i % CROWD_COLOURS.length];
      ctx.beginPath();
      ctx.arc(x, y - bounce, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // --- Stands and crowd -------------------------------------------------

  /** One row of seated crowd dots inside a stand. */
  drawCrowdRow(ctx, stand, row) {
    const y = stand.y + 30 + row * 11;
    for (let x = 8; x < CANVAS_WIDTH - 8; x += CROWD.dotGap) {
      ctx.fillStyle = crowdColour(x, row, stand.y);
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** One stand: the strip, its edge, and the crowd sitting in it. */
  drawStand(ctx, stand) {
    ctx.fillStyle = '#1b2436';
    ctx.fillRect(0, stand.y, CANVAS_WIDTH, stand.height);
    ctx.fillStyle = '#232f47';
    ctx.fillRect(0, stand.y + stand.height - 3, CANVAS_WIDTH, 3);
    // Crowd dots: a fixed pseudo-random pattern per seat. The crowd sits
    // still; only the goal celebration overlay bounces, and only briefly.
    // The dots sit low in the stand so they never sit under the HUD text.
    for (let row = 0; row < CROWD.rows; row++) {
      this.drawCrowdRow(ctx, stand, row);
    }
  }

  drawStands(ctx) {
    ctx.fillStyle = '#101826';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    // Two stands: a strip above the pitch and one below it.
    const topStand = { y: 0, height: HUD_HEIGHT - 2 };
    const bottomStand = { y: PITCH.y + PITCH.height + 6, height: CANVAS_HEIGHT - (PITCH.y + PITCH.height + 6) };
    this.drawStand(ctx, topStand);
    this.drawStand(ctx, bottomStand);
  }

  // --- Pitch ------------------------------------------------------------

  /** Mowed stripes, alternating light and dark green. */
  drawStripes(ctx) {
    const { x, y, width, height } = PITCH;
    const stripeWidth = width / STRIPES;
    for (let i = 0; i < STRIPES; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#2f9e44' : '#2a8f3d';
      ctx.fillRect(x + i * stripeWidth, y, stripeWidth + 1, height);
    }
  }

  /** Boundary, halfway line and centre circle with its spot. */
  drawCentreMarkings(ctx) {
    const { x, y, width, height } = PITCH;
    const cx = x + width / 2;
    const cy = y + height / 2;
    ctx.strokeRect(x, y, width, height);
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.lineTo(cx, y + height);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Penalty area, six-yard box, penalty spot and corner arcs, one end. */
  drawPenaltyEnd(ctx, left) {
    const { x, y, width, height } = PITCH;
    const cy = y + height / 2;
    const boxW = 118;
    const boxH = 210;
    const sixW = 58;
    const sixH = 120;
    const bx = left ? x : x + width - boxW;
    ctx.strokeRect(bx, cy - boxH / 2, boxW, boxH);
    const sx = left ? x : x + width - sixW;
    ctx.strokeRect(sx, cy - sixH / 2, sixW, sixH);
    // Penalty spot.
    ctx.beginPath();
    ctx.arc(left ? x + 82 : x + width - 82, cy, 3, 0, Math.PI * 2);
    ctx.fill();
    // Corner arcs.
    ctx.beginPath();
    ctx.arc(left ? x : x + width, y, 12, left ? 0 : Math.PI / 2, left ? Math.PI / 2 : Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(left ? x : x + width, y + height, 12, left ? -Math.PI / 2 : Math.PI, left ? 0 : Math.PI * 1.5);
    ctx.stroke();
  }

  drawPitch(ctx) {
    this.drawStripes(ctx);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2.5;
    this.drawCentreMarkings(ctx);
    // Penalty areas and six-yard boxes at both ends.
    this.drawPenaltyEnd(ctx, true);
    this.drawPenaltyEnd(ctx, false);
  }

  /** One goal: the translucent net behind the line, posts and crossbar. */
  drawOneGoal(ctx, side, mouth) {
    const gx = side === 'left' ? PITCH.x : PITCH.x + PITCH.width;
    const dir = side === 'left' ? -1 : 1;
    // Net: a translucent box behind the line.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(Math.min(gx, gx + dir * GOAL.depth), mouth.top, GOAL.depth, GOAL.mouth);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const ny = mouth.top + (GOAL.mouth / 4) * i;
      ctx.beginPath();
      ctx.moveTo(gx, ny);
      ctx.lineTo(gx + dir * GOAL.depth, ny);
      ctx.stroke();
    }
    // Posts and crossbar, bright white so the goal reads at a glance.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(gx, mouth.top);
    ctx.lineTo(gx, mouth.bottom);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(gx, mouth.top, 4.5, 0, Math.PI * 2);
    ctx.arc(gx, mouth.bottom, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  drawGoals(ctx) {
    const mouth = goalMouth();
    this.drawOneGoal(ctx, 'left', mouth);
    this.drawOneGoal(ctx, 'right', mouth);
  }

  // --- Players and ball ---------------------------------------------------

  drawPlayers(ctx, match) {
    // Draw the away team first so the home team sits on top where they overlap.
    const ordered = [...match.players].sort((a, b) => (a.team === 'home' ? 1 : 0) - (b.team === 'home' ? 1 : 0));
    for (const p of ordered) this.drawPlayer(ctx, match, p);
  }

  /** Shadow, kit body, facing tick and shirt number for one player. */
  drawPlayerBody(ctx, team, p) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + PLAYER.radius * 0.8, PLAYER.radius, PLAYER.radius * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    // Body: a kit-coloured circle with a trim ring.
    ctx.fillStyle = team.shirt;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Facing tick: a short nose in the direction of travel.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(p.x + Math.cos(p.facing) * (PLAYER.radius - 3), p.y + Math.sin(p.facing) * (PLAYER.radius - 3));
    ctx.lineTo(p.x + Math.cos(p.facing) * (PLAYER.radius + 5), p.y + Math.sin(p.facing) * (PLAYER.radius + 5));
    ctx.stroke();
    // Shirt number, dark on the kit.
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), p.x, p.y + 0.5);
  }

  /** Sprinting leaves speed lines behind the player, so it reads as fast. */
  drawSprintLines(ctx, p) {
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2;
    const bx = Math.cos(p.facing);
    const by = Math.sin(p.facing);
    const px = -by;
    const py = bx;
    for (let i = -1; i <= 1; i++) {
      const sx = p.x - bx * (PLAYER.radius + 6) + px * i * 8;
      const sy = p.y - by * (PLAYER.radius + 6) + py * i * 8;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - bx * 10, sy - by * 10);
      ctx.stroke();
    }
  }

  /** The controlled player gets a ring, a name tag and a stamina bar. */
  drawControlledChrome(ctx, team, p) {
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    const label = `YOU · ${team.short} ${p.number}`;
    ctx.font = 'bold 11px system-ui, sans-serif';
    let w = this.labelCache.get(label);
    if (w === undefined) {
      w = ctx.measureText(label).width + 12;
      this.labelCache.set(label, w);
    }
    ctx.beginPath();
    ctx.roundRect(p.x - w / 2, p.y - PLAYER.radius - 26, w, 17, 8);
    ctx.fill();
    ctx.fillStyle = '#ffe14d';
    ctx.fillText(label, p.x, p.y - PLAYER.radius - 17);
    // Stamina bar under the player.
    const barW = 34;
    const barX = p.x - barW / 2;
    const barY = p.y + PLAYER.radius + 6;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(barX - 1, barY - 1, barW + 2, 6);
    ctx.fillStyle = p.stamina < 22 ? '#ff5a3c' : '#39d353';
    ctx.fillRect(barX, barY, barW * (p.stamina / 100), 4);
  }

  /** Role tag for the keepers, so the goal is guarded visibly. */
  drawKeeperTag(ctx, p) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.fillText('GK', p.x, p.y - PLAYER.radius - 8);
  }

  drawPlayer(ctx, match, p) {
    const team = match.teamOf(p);
    const isControlled = match.controlled === p && match.phase === 'play';
    this.drawPlayerBody(ctx, team, p);
    if (p.sprinting) this.drawSprintLines(ctx, p);
    if (isControlled) this.drawControlledChrome(ctx, team, p);
    if (p.role === 'GK') this.drawKeeperTag(ctx, p);
  }

  /** The ball's rotating pentagon patches, so it reads as spinning. */
  drawBallPatches(ctx, b) {
    ctx.fillStyle = '#1c1c1c';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + this.time * 0.4;
      ctx.beginPath();
      ctx.arc(b.x + Math.cos(a) * 5.4, b.y + Math.sin(a) * 5.4, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawBall(ctx, match) {
    const b = match.ball;
    // Shadow on the grass, then the ball with its pentagon patches.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(b.x + 2, b.y + BALL.radius * 0.9, BALL.radius, BALL.radius * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(b.x, b.y, BALL.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1c1c1c';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#1c1c1c';
    ctx.beginPath();
    ctx.arc(b.x, b.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
    this.drawBallPatches(ctx, b);
  }

  // --- Scoreboard and clock -------------------------------------------------

  /** A dark rounded pill: fill it, then outline it. */
  drawPill(ctx, x, y, w, h, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  /** Scoreboard pill, centred on the top strip. Returns its geometry. */
  drawScorePill(ctx, match) {
    const cx = CANVAS_WIDTH / 2;
    const w = 420;
    const h = 34;
    const x = cx - w / 2;
    const y = 6;
    this.drawPill(ctx, x, y, w, h, 'rgba(8,12,20,0.92)');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillStyle = '#39d353';
    ctx.fillText(match.home.short, x + 62, y + h / 2 + 1);
    ctx.fillStyle = '#ff5a3c';
    ctx.fillText(match.away.short, x + w - 62, y + h / 2 + 1);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(match.scoreText(), cx, y + h / 2 + 1);
    return { x, y, w, h };
  }

  /** Clock: a pill of its own, right of the score. */
  drawClockPill(ctx, match, score) {
    const clockW = 74;
    const clockX = score.x + score.w + 10;
    const fill = match.clock <= 10 && match.phase === 'play' ? '#ff5a3c' : 'rgba(8,12,20,0.92)';
    this.drawPill(ctx, clockX, score.y, clockW, score.h, fill);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText(match.clockText(), clockX + clockW / 2, score.y + score.h / 2 + 1);
  }

  /** Match title and controls, left and right of the score. They sit high
   * in the strip now, above the crowd dots, so they stay readable. */
  drawHudLabels(ctx) {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('NEON STRIKERS vs PIXEL ROVERS', 18, 15);
    ctx.textAlign = 'right';
    ctx.fillText('SPACE shoot · X pass · SHIFT sprint · M mute', CANVAS_WIDTH - 18, 15);
  }

  /** Latest event ticker, bottom-left, so a goal is never missed. */
  drawTicker(ctx, match) {
    const last = match.events[match.events.length - 1];
    if (!last) return;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    if (this.tickerCache.text !== last) {
      this.tickerCache.text = last;
      this.tickerCache.width = ctx.measureText(last).width + 20;
    }
    const tw = this.tickerCache.width;
    ctx.beginPath();
    ctx.roundRect(14, CANVAS_HEIGHT - 26, Math.min(tw, 560), 18, 9);
    ctx.fill();
    ctx.fillStyle = '#ffe14d';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(last, 24, CANVAS_HEIGHT - 16);
  }

  drawHud(ctx, match) {
    const score = this.drawScorePill(ctx, match);
    this.drawClockPill(ctx, match, score);
    this.drawHudLabels(ctx);
    this.drawTicker(ctx, match);
  }

  // --- Overlays -------------------------------------------------------------

  dim(ctx, alpha = 0.55) {
    ctx.fillStyle = `rgba(6,10,18,${alpha})`;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  drawTitle(ctx, match) {
    this.dim(ctx, 0.62);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.fillText('NEON STRIKERS', CANVAS_WIDTH / 2, 150);
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillStyle = '#ffe14d';
    ctx.fillText('vs  PIXEL ROVERS', CANVAS_WIDTH / 2, 192);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillText('A two-minute five-a-side match. First to the final whistle wins.', CANVAS_WIDTH / 2, 232);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('WASD / Arrows — move    SPACE — shoot', CANVAS_WIDTH / 2, 286);
    ctx.fillStyle = '#ffe14d';
    ctx.font = 'bold 22px system-ui, sans-serif';
    const pulse = 0.65 + Math.sin(this.time * 3) * 0.35;
    ctx.globalAlpha = pulse;
    ctx.fillText('Press ENTER or click to kick off', CANVAS_WIDTH / 2, 372);
    ctx.globalAlpha = 1;
  }

  // One-line in-play teaching hint, shown briefly near the bottom.
  drawHint(ctx, match) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 18px system-ui, sans-serif';
    const w = ctx.measureText(match.hintText).width + 24;
    ctx.fillStyle = 'rgba(8,12,20,0.85)';
    ctx.beginPath();
    ctx.roundRect(CANVAS_WIDTH / 2 - w / 2, CANVAS_HEIGHT - 52, w, 30, 10);
    ctx.fill();
    ctx.fillStyle = '#ffe14d';
    ctx.fillText(match.hintText, CANVAS_WIDTH / 2, CANVAS_HEIGHT - 32);
  }

  drawKickoffHint(ctx, match) {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('Kick-off — get ready…', CANVAS_WIDTH / 2, PITCH.y + PITCH.height / 2 - 90);
  }

  drawGoalBanner(ctx, match) {
    const team = match.lastScorer === 'home' ? match.home : match.away;
    const cx = CANVAS_WIDTH / 2;
    const cy = CANVAS_HEIGHT / 2 - 40;
    ctx.fillStyle = 'rgba(6,10,18,0.45)';
    ctx.fillRect(0, cy - 64, CANVAS_WIDTH, 128);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe14d';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText('GOAL!', cx, cy + 8);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(`${team.name} — ${match.goalScorerName} scores`, cx, cy + 48);
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(match.scoreText(), cx, cy + 80);
  }

  drawFullTime(ctx, match) {
    this.dim(ctx, 0.68);
    ctx.textAlign = 'center';
    const winner =
      match.score.home > match.score.away
        ? match.home.name
        : match.score.away > match.score.home
          ? match.away.name
          : null;
    ctx.fillStyle = '#ffe14d';
    ctx.font = 'bold 46px system-ui, sans-serif';
    ctx.fillText('FULL TIME', CANVAS_WIDTH / 2, 150);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(
      winner ? `${winner} win ${match.scoreText()}` : `A draw — ${match.scoreText()}`,
      CANVAS_WIDTH / 2,
      200,
    );
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(
      `Shots — ${match.home.short} ${match.shotCount.home} · ${match.away.short} ${match.shotCount.away}`,
      CANVAS_WIDTH / 2,
      238,
    );
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('Press R to play again', CANVAS_WIDTH / 2, 300);
  }

  drawMouseHint(ctx, input) {
    ctx.strokeStyle = 'rgba(255,225,77,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(input.mouse.x, input.mouse.y, 10, 0, Math.PI * 2);
    ctx.stroke();
  }
}
