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
let frozen = false;
if (shot) {
  // A screenshot scene: arrange it, render once, and stop. The frame is
  // the same on every load, so the screenshots are reproducible.
  applyShot(match, shot);
  renderer.draw(match, input);
  frozen = true;
  document.title = `Neon Strikers vs Pixel Rovers — ${shot}`;
} else {
  document.title = 'Neon Strikers vs Pixel Rovers — a two-minute soccer match';
}

// Announce the state for screen readers, without showing extra text.
function announce(text) {
  if (status) status.textContent = text;
}

let lastPhase = match.phase;
let lastScore = match.scoreText();

// Start and restart keys, handled here so the match owns its flow.
window.addEventListener('keydown', (event) => {
  if (event.code === 'Enter' && match.phase === PHASE.TITLE) {
    sound.unlock();
    match.startMatch();
    sound.whistle(1);
    announce('Kick off. Neon Strikers against Pixel Rovers.');
  }
  if (event.code === 'KeyR' && match.phase === PHASE.FULLTIME) {
    match.startMatch();
    sound.whistle(1);
    announce('A new match begins.');
  }
  if (event.code === 'KeyM') {
    sound.unlock();
    const muted = sound.toggleMute();
    announce(muted ? 'Sound off.' : 'Sound on.');
  }
});
canvas.addEventListener('mousedown', () => {
  if (match.phase === PHASE.TITLE) {
    sound.unlock();
    match.startMatch();
    sound.whistle(1);
    announce('Kick off. Neon Strikers against Pixel Rovers.');
  }
});

// Fixed-step loop: 120 steps a second, so the physics plays the same on
// every machine and the clock runs in real time.
const STEP = 1 / 120;
let accumulator = 0;
let lastTime = performance.now();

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

  // Announce phase and score changes, not every frame.
  if (match.phase !== lastPhase) {
    lastPhase = match.phase;
    if (match.phase === PHASE.GOAL) announce(`Goal! ${match.scoreText()}.`);
    if (match.phase === PHASE.FULLTIME) announce(`Full time. ${match.scoreText()}.`);
  }
  const score = match.scoreText();
  if (score !== lastScore) lastScore = score;

  renderer.draw(match, input);
  requestAnimationFrame(frame);
}

if (!frozen) requestAnimationFrame(frame);
