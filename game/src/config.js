// Neon Strikers vs Pixel Rovers — configuration.
// One place for every number that shapes the pitch, the teams and the match:
// sizes, speeds, physics and the match length. Nothing here is read from the
// network; the whole game is static files under game/.

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 480;

// The scoreboard strip across the top; the pitch lives below it.
export const HUD_HEIGHT = 46;

// Pitch rectangle, inside the canvas, with a margin for the stands.
export const PITCH = {
  x: 24,
  y: HUD_HEIGHT + 12,
  width: CANVAS_WIDTH - 48,
  height: CANVAS_HEIGHT - HUD_HEIGHT - 24,
};

// Goal mouth: centred on each end line. A goal counts only when the ball
// crosses the line inside the mouth.
export const GOAL = {
  mouth: 118,
  depth: 26,
};

// A full match lasts two minutes of play. The clock counts down and the
// match ends at zero, with a full-time screen and a winner.
export const MATCH_SECONDS = 120;

// Team identities. Original names, kits and colours, invented for this game.
// Each side also carries its own tactical tendency (two parameter sets, one
// system): Neon press high and shoot early; Rovers sit deeper, pass early
// and counter. Tendency only tunes pressing distance, shoot range, how soon
// the carrier passes under pressure and how far the shape pushes up.
/**
 * Build a team record from its spec. The tendency is copied, so each side
 * owns its own tactical parameters.
 */
function defineTeam(spec) {
  return {
    key: spec.key,
    name: spec.name,
    short: spec.short,
    shirt: spec.shirt,
    shorts: spec.shorts,
    socks: spec.socks,
    trim: spec.trim,
    attackDirection: spec.attackDirection,
    tendency: { ...spec.tendency },
  };
}

export const HOME_TEAM = defineTeam({
  key: 'home',
  name: 'Neon Strikers',
  short: 'NEO',
  shirt: '#39d353',
  shorts: '#0b3d1a',
  socks: '#39d353',
  trim: '#eaffea',
  attackDirection: 1, // attacks the right-hand goal
  tendency: { pressDist: 70, shootDist: 300, passAt: 60, pushUp: 110 },
});

export const AWAY_TEAM = defineTeam({
  key: 'away',
  name: 'Pixel Rovers',
  short: 'PIX',
  shirt: '#ff5a3c',
  shorts: '#3d0b0b',
  socks: '#ff5a3c',
  trim: '#ffe9e4',
  attackDirection: -1, // attacks the left-hand goal
  tendency: { pressDist: 45, shootDist: 250, passAt: 90, pushUp: 55 },
});

// Player physics, in pixels per second unless noted.
export const PLAYER = {
  radius: 13,
  walkSpeed: 205,
  sprintSpeed: 295,
  acceleration: 1500,
  friction: 900,
  // Stamina: sprinting drains it, resting restores it; a tired player runs
  // at walk speed until it recovers past the floor.
  staminaMax: 100,
  sprintDrain: 26, // per second while sprinting
  staminaRegen: 16, // per second while not sprinting
  staminaFloor: 22, // below this, sprinting is locked out
  dribbleDistance: 20, // ball sits this far ahead of its carrier
  stealCooldown: 0.45, // seconds after losing the ball before a tackle works
};

// Ball physics.
export const BALL = {
  radius: 8,
  friction: 0.55, // velocity kept per second (exponential damping)
  maxSpeed: 900,
  bounce: 0.62, // speed kept after a wall bounce
  kickSpeed: 520, // a normal kick
  shotSpeed: 780, // a full shot on goal
  passSpeed: 430,
  // The ball slows a little extra while a player dribbles it.
  dribbleSpeed: 165,
  // Trapping a loose ball: below this speed it is taken first time;
  // between this and blockSpeed it is blocked and drops away instead.
  trapSpeed: 260,
  blockSpeed: 420,
};

// Aftertouch: for this long after a shot, holding up or down bends the
// ball's flight. It reads the existing direction keys — no new key.
export const AFTERTOUCH = {
  window: 0.25, // seconds after the shot
  bend: 320, // pixels per second squared of sideways bend
};

// Goalkeeper behaviour.
export const KEEPER = {
  lineOffset: 26, // how far off the goal line the keeper stands
  diveSpeed: 300,
  catchRadius: 30, // ball inside this is claimed by the keeper
  reaction: 0.12, // seconds before the keeper reacts to a shot
  guessError: 70, // how far the keeper's guess of a shot's height can be off
};

// How long the goal celebration and the kickoff pause last.
export const TIMING = {
  goalBanner: 2.6,
  kickoffPause: 1.2,
  fullTimeHold: 0.8,
};

// Formations: five a side, one keeper and four outfield players, as
// fractions of the pitch (x along the pitch, y across it). The home team
// attacks right, so its shape is mirrored for the away team.
export const FORMATION = [
  { role: 'GK', x: 0.045, y: 0.5 },
  { role: 'DF', x: 0.26, y: 0.26 },
  { role: 'DF', x: 0.26, y: 0.74 },
  { role: 'MF', x: 0.48, y: 0.38 },
  { role: 'FW', x: 0.62, y: 0.62 },
];

// Crowd dots drawn in the stands above and below the pitch.
export const CROWD = {
  rows: 2,
  dotGap: 13,
};
