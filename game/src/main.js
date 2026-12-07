// Neon Strikers vs Pixel Rovers — entry point.
// Boots the canvas, wires input and sound to the match, runs the game loop
// at a fixed step, and renders every frame. With ?shot= in the URL it
// renders one frozen frame of that moment instead, for the screenshots.

import { CANVAS_HEIGHT, CANVAS_WIDTH } from './config.js';
import { Input } from './input.js';
import { Match, PHASE } from './world.js';
import { Renderer } from './render.js';
import { SoundEngine } from './audio.js';
import { applyShot, shotFromUrl } from './shots.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
canvas.width = CANVAS_WIDTH;
canvas.height = CANVAS_HEIGHT;

const input = new Input(canvas);
const match = new Match();
const renderer = new Renderer(canvas);
const sound = new SoundEngine();

input.onFirstGesture = () => {
  sound.unlock();
  if (!sound._bed) sound._bed = sound.crowdBed();
};

const shot = shotFromUrl(window.location.href);
// Test hook for play-testing: lets an automated check read the live match
// state (phase, clock, score, ball) without touching the game itself.
window.__neonMatch = match;

/** A screenshot scene: arrange it, render once, and stop. The frame is
 * the same on every load, so the screenshots are reproducible. */
function renderShotScene(shotName) {
  applyShot(match, shotName);
  renderer.draw(match, input);
  document.title = `Neon Strikers vs Pixel Rovers — ${shotName}`;
}

let frozen = false;
if (shot) {
  renderShotScene(shot);
  frozen = true;
} else {
  document.title = 'Neon Strikers vs Pixel Rovers — a two-minute soccer match';
}

// Announce the state for screen readers, without showing extra text.
function announce(text) {
  if (status) status.textContent = text;
}

/** Start a match from the title screen, with a whistle and an announcement. */
function kickOff() {
  sound.unlock();
  match.startMatch();
  sound.whistle(1);
  announce('Kick off. Neon Strikers against Pixel Rovers.');
}

/** Start a fresh match after full time. */
function restartMatch() {
  match.startMatch();
  sound.whistle(1);
  announce('A new match begins.');
}

/** Mute or unmute, with an announcement. */
function toggleSound() {
  sound.unlock();
  const muted = sound.toggleMute();
  announce(muted ? 'Sound off.' : 'Sound on.');
}

let lastPhase = match.phase;
let lastScore = match.scoreText();

// Start and restart keys, handled here so the match owns its flow.
window.addEventListener('keydown', (event) => {
  if (event.code === 'Enter' && match.phase === PHASE.TITLE) kickOff();
  if (event.code === 'KeyR' && match.phase === PHASE.FULLTIME) restartMatch();
  if (event.code === 'KeyM') toggleSound();
});
canvas.addEventListener('mousedown', () => {
  if (match.phase === PHASE.TITLE) kickOff();
});

// Fixed-step loop: 120 steps a second, so the physics plays the same on
// every machine and the clock runs in real time.
const STEP = 1 / 120;
let accumulator = 0;
let lastTime = performance.now();

/** Announce phase and score changes, not every frame. */
function announceChanges() {
  if (match.phase !== lastPhase) {
    lastPhase = match.phase;
    if (match.phase === PHASE.GOAL) announce(`Goal! ${match.scoreText()}.`);
    if (match.phase === PHASE.FULLTIME) announce(`Full time. ${match.scoreText()}.`);
  }
  const score = match.scoreText();
  if (score !== lastScore) lastScore = score;
}

function frame(now) {
  if (frozen) return;
  const elapsed = Math.min(0.25, (now - lastTime) / 1000);
  lastTime = now;
  accumulator += elapsed;
  while (accumulator >= STEP) {
    match.update(STEP, input, sound);
    accumulator -= STEP;
  }
  input.endFrame();

  announceChanges();

  renderer.draw(match, input);
  requestAnimationFrame(frame);
}

if (!frozen) requestAnimationFrame(frame);
