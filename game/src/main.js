// Lanterndeep boot, input and the main loop.

import { Game } from './game.js';
import { Renderer } from './render.js';
import { AudioEngine } from './audio.js';
import { findPath } from './maze.js';

const canvas = document.getElementById('cv');
const audio = new AudioEngine();
const game = new Game(audio);
const renderer = new Renderer(canvas, game);

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
if (seedParam !== null) game.seedBase = Number(seedParam) || 1;
// A lamplit backdrop for the title screen.
game.loadLevel(2);
game.state = 'title';
preExplore(0.4);

const keys = new Set();
let shotMode = params.get('shot');

function inputVector() {
  let dx = 0, dy = 0;
  if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
  if (keys.has('d') || keys.has('arrowright')) dx += 1;
  if (keys.has('w') || keys.has('arrowup')) dy -= 1;
  if (keys.has('s') || keys.has('arrowdown')) dy += 1;
  return { dx, dy, dash: keys.has('shift') || keys.has(' ') };
}

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  audio.ensure();
  if (e.repeat) { keys.add(k); return; }
  keys.add(k);
  if (k === 'm') { audio.muted = !audio.muted; game.say(audio.muted ? 'Sound off.' : 'Sound on.'); }
  if (game.state === 'title') {
    if (k >= '1' && k <= '3') { game.difficulty = Number(k) - 1; audio.uiMove(); }
    if (k === 'enter') { audio.uiPick(); renderer.camInit = false; game.startRun(game.difficulty); }
  } else if (game.state === 'playing') {
    if (k === 'p' || k === 'escape') game.state = 'paused';
    if (k === 'r') { renderer.camInit = false; game.loadLevel(game.levelIndex); }
  } else if (game.state === 'paused') {
    if (k === 'p' || k === 'escape' || k === 'enter') game.state = 'playing';
    if (k === 'r') { renderer.camInit = false; game.loadLevel(game.levelIndex); game.state = 'playing'; }
  } else if (game.state === 'clear') {
    if (k === 'enter' || k === ' ') { renderer.camInit = false; game.nextLevel(); }
  } else if (game.state === 'over') {
    if (k === 'enter') { renderer.camInit = false; game.startRun(game.difficulty); }
    if (k === 'escape') toTitle();
  } else if (game.state === 'campaign') {
    if (k === 'enter') { renderer.camInit = false; game.continueEndless(); }
    if (k === 'escape') toTitle();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

function toTitle() {
  game.loadLevel(2);
  game.state = 'title';
  renderer.camInit = false;
  preExplore(0.4);
}

canvas.addEventListener('pointerdown', (e) => {
  audio.ensure();
  const rect = canvas.getBoundingClientRect();
  const x = ((e.clientX - rect.left) / rect.width) * 1280;
  const y = ((e.clientY - rect.top) / rect.height) * 720;
  if (game.state === 'title') {
    for (const card of renderer.titleCards || []) {
      if (x >= card.x && x <= card.x + card.w && y >= card.y && y <= card.y + card.h) {
        if (game.difficulty === card.index) { renderer.camInit = false; game.startRun(game.difficulty); }
        else { game.difficulty = card.index; audio.uiMove(); }
        return;
      }
    }
    return;
  }
  if (game.state === 'clear') { renderer.camInit = false; game.nextLevel(); return; }
  if (game.state === 'over') { renderer.camInit = false; game.startRun(game.difficulty); return; }
  if (game.state === 'campaign') { renderer.camInit = false; game.continueEndless(); return; }
  if (game.state !== 'playing') return;
  const cell = renderer.screenToCell(e.clientX, e.clientY);
  if (cell) game.chartCourse(cell.x, cell.y);
});

// Walk the solution part-way, charting the map as a real run would, and
// leave the cartographer standing in the lamplight. Used for the title
// backdrop and for deterministic screenshots.
function preExplore(fraction, collect = false) {
  const path = game.solution;
  const upto = Math.max(1, Math.floor(path.length * fraction));
  for (let i = 0; i <= upto && i < path.length; i++) {
    const c = path[i];
    game.player.x = c.x + 0.5;
    game.player.y = c.y + 0.5;
    game.player.cellX = c.x;
    game.player.cellY = c.y;
    game.reveal();
    if (collect) {
      for (const item of game.items) {
        if (!item.taken && Math.floor(item.x) === c.x && Math.floor(item.y) === c.y) {
          item.taken = true;
          if (item.kind === 'gem') { game.gemsGot++; game.totalGems++; game.score += 100; }
        }
      }
    }
  }
  game.steps = upto;
  game.totalSteps = upto;
  renderer.camInit = false;
}

function setupShot(name) {
  game.difficulty = 1;
  if (name === 'start') {
    game.loadLevel(2);
    game.state = 'title';
    preExplore(0.45);
  } else if (name === 'play') {
    game.resetRunStats();
    game.loadLevel(3); // Cisterns of Echoes: 2 keys, 2 wardens
    game.state = 'playing';
    preExplore(0.52, true);
    game.keysGot = 1;
    let forced = 0;
    for (const item of game.items) {
      if (item.kind === 'gem' && !item.taken && forced < 4) { item.taken = true; forced++; }
    }
    game.gemsGot += forced; game.totalGems += forced;
    const key = game.items.find((i) => i.kind === 'key');
    if (key) key.taken = true;
    game.score += 1250;
    game.elapsed = 74;
    game.timeLeft = Math.max(20, game.timeLimit - 74);
    game.hearts = 3;
    // A warden looms in the corridor ahead; a course is charted onward.
    const ahead = game.solution[Math.min(game.solution.length - 1, Math.floor(game.solution.length * 0.52) + 5)];
    if (game.wardens[0] && ahead) {
      game.wardens[0].x = ahead.x + 0.5;
      game.wardens[0].y = ahead.y + 0.5;
      game.wardens[0].mode = 'chase';
      game.wardens[0].alert = 0.9;
      game.explored[game.maze.idx(ahead.x, ahead.y)] = 1;
    }
    const target = game.solution[Math.min(game.solution.length - 1, Math.floor(game.solution.length * 0.52) + 3)];
    if (target) game.chartCourse(target.x, target.y);
    game.say('A warden has your scent!');
  } else if (name === 'gate') {
    game.resetRunStats();
    game.loadLevel(4); // The Ember Stacks
    game.state = 'playing';
    preExplore(0.96, true);
    game.keysGot = game.cfg.keys;
    game.gateOpen = true;
    for (const item of game.items) if (item.kind === 'key') item.taken = true;
    game.score += 3400;
    game.elapsed = 108;
    game.timeLeft = Math.max(42, game.timeLimit - 108);
    game.say('The last key turns — the gate stands open! Follow the gold marker.');
  } else if (name === 'end') {
    game.resetRunStats();
    game.loadLevel(7);
    preExplore(1, true);
    game.score = 18450;
    game.totalGems = 96;
    game.totalSteps = 1214;
    game.totalTime = 1093;
    game.state = 'campaign';
  }
}

if (shotMode) setupShot(shotMode);

let last = performance.now();
let frames = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  // In screenshot mode the scene is posed: animate, but do not simulate.
  if (shotMode) {
    game.time += dt;
    game.updateParticles(dt);
  } else {
    game.update(dt, inputVector());
  }
  renderer.draw();
  frames++;
  if (shotMode && frames >= 12) window.__shotReady = true;
  requestAnimationFrame(frame);
}

renderer.fit();
window.addEventListener('resize', () => renderer.fit());
requestAnimationFrame(frame);

// Exposed for smoke tests.
window.__game = game;
window.__findPath = findPath;
