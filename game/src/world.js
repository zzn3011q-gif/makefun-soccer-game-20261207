// Match state for Neon Strikers vs Pixel Rovers: the two teams, the ball,
// the score, the clock and the flow of a match — kickoff, play, goal,
// kickoff again, and full time. The AI lives in ai.js; this file owns the
// rules: who has the ball, when it is a goal, and when the match ends.

import { AFTERTOUCH, AWAY_TEAM, BALL, FORMATION, GOAL, HOME_TEAM, MATCH_SECONDS, PITCH, PLAYER, TIMING } from './config.js';
import { distance, goalMouth, kickBall, stepBall, stepPlayer, touchDribble } from './physics.js';
import { runTeamAi } from './ai.js';

export const PHASE = {
  TITLE: 'title',
  KICKOFF: 'kickoff',
  PLAY: 'play',
  GOAL: 'goal',
  FULLTIME: 'fulltime',
};

/** Build one player on the pitch from a formation slot. */
function makePlayer(team, slot, number) {
  const attack = team.attackDirection;
  const fx = attack === 1 ? slot.x : 1 - slot.x;
  return {
    team: team.key,
    role: slot.role,
    number,
    name: `${team.short} ${number}`,
    x: PITCH.x + fx * PITCH.width,
    y: PITCH.y + slot.y * PITCH.height,
    homeX: PITCH.x + fx * PITCH.width,
    homeY: PITCH.y + slot.y * PITCH.height,
    vx: 0,
    vy: 0,
    facing: attack === 1 ? 0 : Math.PI,
    stamina: PLAYER.staminaMax,
    sprinting: false,
    stealTimer: 0,
    runTimer: 0, // seconds left on a diagonal run into space
    runX: 0,
    runY: 0,
    target: null, // mouse move target for the controlled player
  };
}

export class Match {
  constructor() {
    this.home = HOME_TEAM;
    this.away = AWAY_TEAM;
    this.players = [];
    this.ball = { x: 0, y: 0, vx: 0, vy: 0, owner: null, lastTouch: null, aftertouch: 0, bounced: false };
    this.score = { home: 0, away: 0 };
    this.clock = MATCH_SECONDS; // seconds left
    this.phase = PHASE.TITLE;
    this.phaseTime = 0;
    this.lastScorer = null; // 'home' | 'away' | null
    this.goalScorerName = '';
    this.controlled = null; // the player the human drives
    this.events = []; // recent text events for the ticker
    this.shotCount = { home: 0, away: 0 };
    this.kickoffTeam = 'home';
    this.stealGrace = 0; // seconds after a kickoff during which nobody can steal
    this.controlTimer = 0; // seconds until the next loose-ball control check
    this.hintText = null; // one-line in-play teaching hint, shown briefly
    this.hintTimer = 0;
    this.hintPassShown = false;
    this.hintSprintShown = false;
    this.shotsTop = 0; // home shots aimed at the top corner
    this.shotsBottom = 0; // home shots aimed at the bottom corner
    this.goalsTop = 0; // home goals scored into the top corner
    this.goalsBottom = 0; // home goals scored into the bottom corner
    this.adaptShiftY = 0; // away shape shift toward the player's favoured side
    this.adaptKeeperBias = 0; // away keeper's guess lean toward the favoured corner
    this.runActive = null; // the player currently making a diagonal run
    this.runCooldown = 0; // seconds until the next diagonal run may start
    this.wasSprinting = false;
    this.resetPositions('home');
  }

  /** Put every player on their formation spot and the ball at the centre. */
  resetPositions(kickoffTeam) {
    this.players = [];
    let homeNumber = 1;
    let awayNumber = 1;
    for (const slot of FORMATION) {
      this.players.push(makePlayer(this.home, slot, homeNumber++));
      this.players.push(makePlayer(this.away, slot, awayNumber++));
    }
    // Kickoff: the taker stands beside the ball at the centre spot.
    const taker = this.players.find(
      (p) => p.team === kickoffTeam && p.role === 'FW',
    );
    this.ball.x = PITCH.x + PITCH.width / 2;
    this.ball.y = PITCH.y + PITCH.height / 2;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.owner = taker;
    this.ball.lastTouch = taker;
    if (taker) {
      taker.x = this.ball.x - 26 * this.teamOf(taker).attackDirection;
      taker.y = this.ball.y;
    }
    this.kickoffTeam = kickoffTeam;
    this.pickControlled();
  }

  teamOf(player) {
    return player.team === 'home' ? this.home : this.away;
  }

  /** The human controls the home outfield player nearest the ball. */
  pickControlled() {
    const best = this.nearestHomeOutfield();
    if (this.controlled) this.controlled.target = null;
    this.controlled = best;
  }

  /** Nearest home outfield player to the ball, or null. */
  nearestHomeOutfield() {
    let best = null;
    let bestDist = Infinity;
    for (const p of this.players) {
      if (p.team !== 'home' || p.role === 'GK') continue;
      const d = distance(p, this.ball);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  /** Distance from a player to their nearest opponent. */
  nearestFoeDistance(player) {
    let best = Infinity;
    for (const p of this.players) {
      if (p.team === player.team) continue;
      const d = distance(p, player);
      if (d < best) best = d;
    }
    return best;
  }

  /** Show a one-line in-play hint for a few seconds. */
  showHint(text) {
    this.hintText = text;
    this.hintTimer = 2.5;
  }

  /**
   * Cheap adaptation, not a scouting system: after a minute, or the first
   * goal, the Rovers shade their shape toward the side the player attacks
   * most, and their keeper leans his guess toward the corner the player
   * has scored from twice.
   */
  updateAdaptation() {
    const elapsed = MATCH_SECONDS - this.clock;
    if (elapsed < 60 && this.score.home + this.score.away === 0) return;
    if (this.shotsTop > this.shotsBottom) this.adaptShiftY = -24;
    else if (this.shotsBottom > this.shotsTop) this.adaptShiftY = 24;
    else this.adaptShiftY = 0;
    if (this.goalsTop >= 2 && this.goalsTop > this.goalsBottom) this.adaptKeeperBias = -25;
    else if (this.goalsBottom >= 2 && this.goalsBottom > this.goalsTop) this.adaptKeeperBias = 25;
    else this.adaptKeeperBias = 0;
  }

  startMatch() {
    this.score = { home: 0, away: 0 };
    this.clock = MATCH_SECONDS;
    this.lastScorer = null;
    this.events = [];
    this.shotCount = { home: 0, away: 0 };
    this.shotsTop = 0;
    this.shotsBottom = 0;
    this.goalsTop = 0;
    this.goalsBottom = 0;
    this.adaptShiftY = 0;
    this.adaptKeeperBias = 0;
    this.hintText = null;
    this.hintTimer = 0;
    this.hintPassShown = false;
    this.hintSprintShown = false;
    this.resetPositions('home');
    this.stealGrace = 1.5;
    this.phase = PHASE.KICKOFF;
    this.phaseTime = 0;
    this.events.push('Kick off! Neon Strikers start the match.');
  }

  /** The human team's nearest player takes the kickoff after a goal. */
  restartAfterGoal(concedingTeam) {
    this.resetPositions(concedingTeam);
    this.stealGrace = 1.5;
    this.phase = PHASE.KICKOFF;
    this.phaseTime = 0;
  }

  /** A goal was scored by `teamKey`. The conceding team restarts. */
  onGoal(teamKey) {
    this.score[teamKey]++;
    this.lastScorer = teamKey;
    if (teamKey === 'home') {
      // Which corner the ball crossed in, for the keeper's guess lean.
      if (this.ball.y < PITCH.y + PITCH.height / 2) this.goalsTop++;
      else this.goalsBottom++;
      this.updateAdaptation();
    }
    const scorer = this.ball.lastTouch;
    this.goalScorerName = scorer ? scorer.name : this.teamOf({ team: teamKey }).name;
    this.events.push(
      `GOAL! ${this.teamOf({ team: teamKey }).name} score — ${this.score.home}–${this.score.away}.`,
    );
    this.phase = PHASE.GOAL;
    this.phaseTime = 0;
  }

  /**
   * Aim is decided by where the shooter is moving as they strike: hold up
   * for the top corner, down for the bottom one. With no lean the corner
   * is a free choice, and only a small scatter stays random. Returns -1
   * for the top corner, 1 for the bottom.
   */
  aimCorner(player, input) {
    if (input) {
      const mv = input.moveVector();
      if (mv && mv.y < -0.3) return -1;
      if (mv && mv.y > 0.3) return 1;
    }
    if (player.vy > 60) return 1;
    if (player.vy < -60) return -1;
    return Math.random() < 0.5 ? -1 : 1;
  }

  /** Shoot at the opponent's goal from the controlled player. */
  shoot(player, input) {
    const team = this.teamOf(player);
    const mouth = goalMouth();
    const leanDir = this.aimCorner(player, input);
    if (player.team === 'home') {
      if (leanDir < 0) this.shotsTop++;
      else this.shotsBottom++;
    }
    const corner = leanDir * (38 + Math.random() * 14);
    const aimY = mouth.cy + corner;
    const goalX = team.attackDirection === 1 ? PITCH.x + PITCH.width : PITCH.x;
    const dx = goalX - this.ball.x;
    const dy = aimY - this.ball.y;
    kickBall(this.ball, dx, dy, BALL.shotSpeed);
    this.ball.aftertouch = AFTERTOUCH.window;
    this.ball.lastTouch = player;
    this.shotCount[player.team]++;
    return true;
  }

  /**
   * Rate one teammate as a pass target: prefer a teammate ahead, in the
   * direction of attack, and lead them slightly so the pass arrives at
   * their feet. Returns null for a teammate out of passing range.
   */
  ratePassTarget(player, mate, attackDirection) {
    const dx = mate.x - player.x;
    const dy = mate.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 30 || dist > 520) return null;
    const forward = dx * attackDirection;
    return {
      score: forward * 1.6 - Math.abs(dy) * 0.5 - dist * 0.2,
      leadX: mate.x + mate.vx * 0.35,
      leadY: mate.y + mate.vy * 0.35,
      mate,
    };
  }

  /**
   * Pick the pass target: the best-placed teammate ahead, unless that
   * receiver is marked — then take the safe sideways move instead of
   * passing into the press.
   */
  choosePassTarget(player) {
    const team = this.teamOf(player);
    const options = [];
    for (const mate of this.players) {
      if (mate.team !== player.team || mate === player || mate.role === 'GK') continue;
      const rated = this.ratePassTarget(player, mate, team.attackDirection);
      if (rated) options.push(rated);
    }
    if (options.length === 0) return null;
    options.sort((a, b) => b.score - a.score);
    for (const opt of options) {
      if (this.nearestFoeDistance(opt.mate) >= 40) return opt;
    }
    return options[0];
  }

  /** Pass to the teammate best placed ahead of the passer. */
  pass(player) {
    const best = this.choosePassTarget(player);
    if (!best) return false;
    kickBall(this.ball, best.leadX - this.ball.x, best.leadY - this.ball.y, BALL.passSpeed);
    this.ball.lastTouch = player;
    return true;
  }

  /**
   * Roll the ball one step: the carrier touches it forward while it is at
   * their foot, then it rolls on its own physics. A sharp turn leaves the
   * ball rolling on in the old direction for a beat; if it gets away from
   * the carrier, it is loose. Returns true when a goal was scored.
   */
  stepBallPhase(dt, sound) {
    const owner = this.ball.owner;
    if (owner) touchDribble(this.ball, owner, dt);
    const scorer = stepBall(this.ball, dt);
    if (this.ball.bounced) sound.tick();
    if (scorer) {
      this.onGoal(scorer);
      sound.cheer();
      sound.whistle(1);
      return true;
    }
    if (owner && distance(this.ball, owner) > PLAYER.radius + BALL.radius + 26) {
      this.ball.owner = null;
    }
    return false;
  }

  /** Aftertouch: briefly after a shot, holding up or down bends the ball. */
  applyAftertouch(dt, input) {
    if (this.ball.aftertouch <= 0 || this.ball.owner) return;
    this.ball.aftertouch -= dt;
    const mv = input.moveVector();
    if (!mv || Math.abs(mv.y) <= 0.3) return;
    this.ball.vy += Math.sign(mv.y) * AFTERTOUCH.bend * dt;
    const sp = Math.hypot(this.ball.vx, this.ball.vy);
    if (sp > BALL.maxSpeed) {
      this.ball.vx *= BALL.maxSpeed / sp;
      this.ball.vy *= BALL.maxSpeed / sp;
    }
  }

  /** Tick down every player's steal cooldown and the kickoff grace period. */
  tickStealTimers(dt) {
    for (const p of this.players) {
      if (p.stealTimer > 0) p.stealTimer -= dt;
    }
    if (this.stealGrace > 0) this.stealGrace -= dt;
  }

  /**
   * Steals: a defender touching the carrier's ball takes it, except
   * during the grace period right after a kickoff.
   */
  resolveSteal(sound) {
    const carrier = this.ball.owner;
    if (!carrier || this.stealGrace > 0) return;
    for (const p of this.players) {
      if (p === carrier || p.team === carrier.team || p.stealTimer > 0) continue;
      if (distance(p, this.ball) < PLAYER.radius + BALL.radius + 2) {
        this.ball.owner = p;
        this.ball.lastTouch = p;
        carrier.stealTimer = PLAYER.stealCooldown;
        sound.kick(0.5);
        break;
      }
    }
  }

  /**
   * One player meets a loose ball. A slow ball is trapped first time; a
   * ball at 260 or faster is blocked: it bounces off the player at half
   * speed, away from them, and the blocker cannot scoop it straight back
   * up. Returns true when the player handled the ball.
   */
  claimOrBlockLooseBall(player, ballSpeed) {
    const d = distance(player, this.ball);
    if (d >= PLAYER.radius + BALL.radius) return false;
    if (ballSpeed < BALL.trapSpeed) {
      this.ball.owner = player;
      this.ball.lastTouch = player;
      return true;
    }
    const nx = (this.ball.x - player.x) / (d || 1);
    const ny = (this.ball.y - player.y) / (d || 1);
    const vn = this.ball.vx * nx + this.ball.vy * ny;
    if (vn < 0) {
      // Moving into the player: reflect off them at half speed.
      this.ball.vx = (this.ball.vx - 2 * vn * nx) * 0.5;
      this.ball.vy = (this.ball.vy - 2 * vn * ny) * 0.5;
    } else {
      this.ball.vx *= 0.5;
      this.ball.vy *= 0.5;
    }
    player.stealTimer = 0.3;
    return true;
  }

  /** A loose ball is claimed by the first player who reaches it. */
  resolveLooseBall() {
    const ballSpeed = Math.hypot(this.ball.vx, this.ball.vy);
    for (const p of this.players) {
      if (p.stealTimer > 0) continue;
      if (this.claimOrBlockLooseBall(p, ballSpeed)) break;
    }
  }

  /** Steals when the ball is carried, claims when it is loose. */
  resolveBallPossession(dt, sound) {
    this.tickStealTimers(dt);
    if (this.ball.owner) this.resolveSteal(sound);
    else this.resolveLooseBall();
  }

  /**
   * A mouse click: near the ball it shoots at the clicked spot, otherwise
   * it sets a run target for the controlled player.
   */
  handleClick(ctrl, input, sound) {
    const click = input.consumeClick();
    if (!click) return;
    if (this.ball.owner === ctrl && distance(click, this.ball) > 90) {
      kickBall(this.ball, click.x - this.ball.x, click.y - this.ball.y, BALL.shotSpeed);
      this.ball.aftertouch = AFTERTOUCH.window;
      this.ball.lastTouch = ctrl;
      this.shotCount.home++;
      sound.kick(1);
      ctrl.target = null;
    } else {
      ctrl.target = { x: click.x, y: click.y };
    }
  }

  /** Move the controlled player from keys, or toward a mouse target. */
  moveControlled(ctrl, input, dt, sound) {
    const move = input.moveVector();
    let dir = move;
    if (!dir && ctrl.target) {
      const d = distance(ctrl, ctrl.target);
      if (d < 12) ctrl.target = null;
      else dir = { x: (ctrl.target.x - ctrl.x) / d, y: (ctrl.target.y - ctrl.y) / d };
    }
    ctrl.sprinting = stepPlayer(ctrl, dir, input.sprint, dt);
    if (ctrl.sprinting && !this.wasSprinting) sound.wind();
    this.wasSprinting = ctrl.sprinting;
  }

  /** Shoot or pass when the controlled player has the ball; swallow the keys otherwise. */
  useBallActions(ctrl, input, sound) {
    if (this.ball.owner !== ctrl) {
      input.consume('Space');
      input.consume('KeyX');
      input.consume('KeyE');
      return;
    }
    if (input.consume('Space')) {
      this.shoot(ctrl, input);
      sound.kick(1);
    } else if (input.consume('KeyX') || input.consume('KeyE')) {
      if (this.pass(ctrl)) sound.kick(0.7);
    }
  }

  /**
   * Control switches to whoever has the ball. When the ball is loose, the
   * switch is checked on a timer and only when the new player is clearly
   * closer, so it never flickers between two near players.
   */
  switchControlIfNeeded(ctrl, dt) {
    if (this.ball.owner && this.ball.owner.team === 'home' && this.ball.owner !== ctrl) {
      this.pickControlled();
      return;
    }
    if (this.ball.owner) return;
    this.controlTimer -= dt;
    if (this.controlTimer > 0) return;
    this.controlTimer = 0.5;
    const nearest = this.nearestHomeOutfield();
    if (nearest && nearest !== ctrl && distance(nearest, this.ball) < distance(ctrl, this.ball) - 30) {
      if (this.controlled) this.controlled.target = null;
      this.controlled = nearest;
    }
  }

  /**
   * In-play teaching, one line at a time and never a manual: pass the
   * first time the carrier is pressed, sprint the first time the player
   * chases a loose ball at full stamina. Every key works from kick-off;
   * only the hints are staged.
   */
  maybeShowHints(ctrl, dt) {
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) this.hintText = null;
    }
    if (!this.hintPassShown && this.ball.owner === ctrl && this.nearestFoeDistance(ctrl) < 60) {
      this.hintPassShown = true;
      this.showHint('X — pass to a teammate');
    }
    if (
      !this.hintSprintShown &&
      !this.ball.owner &&
      ctrl.stamina > 95 &&
      distance(ctrl, this.ball) > 150
    ) {
      this.hintSprintShown = true;
      this.showHint('SHIFT — sprint after the ball');
    }
  }

  /** Human control: the controlled player follows keys or a mouse target. */
  driveControlledPlayer(ctrl, input, dt, sound) {
    this.handleClick(ctrl, input, sound);
    this.moveControlled(ctrl, input, dt, sound);
    this.useBallActions(ctrl, input, sound);
    this.switchControlIfNeeded(ctrl, dt);
    this.maybeShowHints(ctrl, dt);
  }

  /**
   * Keepers claim a slow ball that reaches them. A fast ball cannot be
   * caught: the keeper parries it back out instead.
   */
  resolveKeeperClaims(sound) {
    const ballSpeed = Math.hypot(this.ball.vx, this.ball.vy);
    for (const p of this.players) {
      if (p.role !== 'GK') continue;
      if (!this.ball.owner && distance(p, this.ball) < 30) {
        if (ballSpeed < 500) {
          this.ball.owner = p;
          this.ball.lastTouch = p;
        } else {
          this.ball.vx = -this.ball.vx * 0.35;
          this.ball.vy = this.ball.vy * 0.35 + (Math.random() - 0.5) * 160;
          sound.kick(0.6);
        }
      }
    }
  }

  /** Advance the match one fixed step. `input` drives the controlled player. */
  update(dt, input, sound) {
    this.phaseTime += dt;
    if (this.phase === PHASE.TITLE || this.phase === PHASE.FULLTIME) {
      // The pitch still breathes behind the overlay: players idle.
      this.idlePlayers(dt);
      return;
    }
    if (this.phase === PHASE.KICKOFF) {
      if (this.phaseTime >= TIMING.kickoffPause) {
        this.phase = PHASE.PLAY;
        this.phaseTime = 0;
      }
      return;
    }
    if (this.phase === PHASE.GOAL) {
      stepBall(this.ball, dt);
      if (this.phaseTime >= TIMING.goalBanner) {
        const conceding = this.lastScorer === 'home' ? 'away' : 'home';
        this.restartAfterGoal(conceding);
      }
      return;
    }

    // --- PLAY ---
    this.clock -= dt;
    if (this.clock <= 0) {
      this.clock = 0;
      this.endMatch(sound);
      return;
    }
    this.updateAdaptation();
    if (this.stepBallPhase(dt, sound)) return;
    this.applyAftertouch(dt, input);

    // Steals when the ball is carried, claims when it is loose.
    this.resolveBallPossession(dt, sound);

    // Human control: the controlled player follows keys or a mouse target.
    const ctrl = this.controlled;
    if (ctrl) this.driveControlledPlayer(ctrl, input, dt, sound);

    // Everyone else plays their part: AI for both teams, keeper included.
    runTeamAi(this, dt, sound);
    this.resolveKeeperClaims(sound);
  }

  /** Players drift back to their spots while the title or full-time shows. */
  idlePlayers(dt) {
    for (const p of this.players) {
      const dx = p.homeX - p.x;
      const dy = p.homeY - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 4) {
        p.x += (dx / d) * Math.min(d, 60 * dt);
        p.y += (dy / d) * Math.min(d, 60 * dt);
      }
    }
  }

  endMatch(sound) {
    this.phase = PHASE.FULLTIME;
    this.phaseTime = 0;
    const winner =
      this.score.home > this.score.away
        ? this.home.name
        : this.score.away > this.score.home
          ? this.away.name
          : null;
    this.events.push(
      winner
        ? `Full time! ${winner} win ${this.score.home}–${this.score.away}.`
        : `Full time! A ${this.score.home}–${this.score.away} draw.`,
    );
    sound.whistle(3);
    sound.fullTimeChime();
  }

  /** Human-readable clock, MM:SS, counting down. */
  clockText() {
    const total = Math.max(0, Math.ceil(this.clock));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }

  scoreText() {
    return `${this.score.home} – ${this.score.away}`;
  }
}
