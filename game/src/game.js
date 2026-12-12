// Lanterndeep — game state and simulation.
//
// You are a cartographer descending eight depths of living maze with a
// lantern, a half-drawn map and a dwindling hourglass. Each depth hides its
// way out at the far end of the labyrinth, behind a gate that wants brass
// keys. Wardens patrol the dark; your map fills in as you walk, and every
// run is timed, stepped and scored.

import { makeRng } from './random.js';
import { generateMaze, distanceField, findPath, farthestCell, DIRS } from './maze.js';

export const DEPTHS = [
  { name: 'The Sunken Vestibule', w: 15, h: 11, algo: 'backtracker', braid: 0.15, keys: 0, wardens: 0,
    theme: { floorA: '#4e566e', floorB: '#454d62', wall: '#717a95', wallTop: '#8e97b8', trim: '#d8b26a', glow: '#ffca7a' } },
  { name: 'Halls of the First Map', w: 17, h: 12, algo: 'prim', braid: 0.2, keys: 1, wardens: 1,
    theme: { floorA: '#534d65', floorB: '#4a445a', wall: '#7c7193', wallTop: '#9f90bc', trim: '#c9a2e0', glow: '#ffb37a' } },
  { name: 'The Verdigris Galleries', w: 19, h: 13, algo: 'kruskal', braid: 0.25, keys: 1, wardens: 1,
    theme: { floorA: '#415a54', floorB: '#39504b', wall: '#60877c', wallTop: '#7fb09f', trim: '#7fd8b8', glow: '#ffd27a' } },
  { name: 'Cisterns of Echoes', w: 21, h: 14, algo: 'backtracker', braid: 0.3, keys: 2, wardens: 2,
    theme: { floorA: '#3c5069', floorB: '#35475d', wall: '#587a9e', wallTop: '#749fcc', trim: '#7ac2e8', glow: '#ffc98a' } },
  { name: 'The Ember Stacks', w: 23, h: 15, algo: 'prim', braid: 0.35, keys: 2, wardens: 2,
    theme: { floorA: '#60483c', floorB: '#543f35', wall: '#8e644e', wallTop: '#b68162', trim: '#f0a35e', glow: '#ffab5e' } },
  { name: 'Vaults of the Pale King', w: 25, h: 17, algo: 'kruskal', braid: 0.4, keys: 2, wardens: 3,
    theme: { floorA: '#505056', floorB: '#47474d', wall: '#74747f', wallTop: '#9b9ba8', trim: '#e8e4d8', glow: '#ffe9b0' } },
  { name: 'The Drowned Observatory', w: 27, h: 18, algo: 'backtracker', braid: 0.45, keys: 3, wardens: 3,
    theme: { floorA: '#394e65', floorB: '#324454', wall: '#4d7193', wallTop: '#6896c2', trim: '#8ad8e8', glow: '#ffd98a' } },
  { name: 'Heart of the Labyrinth', w: 29, h: 19, algo: 'prim', braid: 0.5, keys: 3, wardens: 4,
    theme: { floorA: '#5a3e4e', floorB: '#4e3644', wall: '#835171', wallTop: '#ab6791', trim: '#f08ab8', glow: '#ffb37a' } },
];

export const DIFFICULTIES = [
  { name: 'Wanderer', blurb: 'A gentle descent. Generous hourglass, sleepy wardens.', time: 1.5, warden: 0.8, hearts: 4 },
  { name: 'Cartographer', blurb: 'The intended descent. Every corridor counts.', time: 1.15, warden: 1.0, hearts: 3 },
  { name: 'Deepdelver', blurb: 'A tight hourglass and wardens who know your name.', time: 0.9, warden: 1.22, hearts: 3 },
];

const PLAYER_SPEED = 4.6; // cells per second
const PLAYER_RADIUS = 0.3;

export class Game {
  constructor(audio) {
    this.audio = audio;
    this.state = 'title'; // title | playing | paused | clear | over | campaign
    this.difficulty = 1;
    this.seedBase = Math.floor(Math.random() * 1e9);
    this.best = loadBest();
    this.time = 0; // global animation clock
    this.shake = 0;
    this.flash = 0;
    this.particles = [];
    this.floaters = [];
    this.message = '';
    this.messageAt = -9;
    this.levelIndex = 0;
    this.endless = false;
    this.resetRunStats();
  }

  resetRunStats() {
    this.score = 0;
    this.totalGems = 0;
    this.totalSteps = 0;
    this.totalTime = 0;
    this.hearts = DIFFICULTIES[this.difficulty].hearts;
  }

  startRun(difficulty, seedBase) {
    this.difficulty = difficulty;
    if (seedBase !== undefined) this.seedBase = seedBase;
    this.levelIndex = 0;
    this.endless = false;
    this.resetRunStats();
    this.loadLevel(0);
    this.state = 'playing';
  }

  depthConfig(i) {
    if (i < DEPTHS.length) return DEPTHS[i];
    const base = DEPTHS[DEPTHS.length - 1];
    const extra = i - DEPTHS.length + 1;
    return {
      ...base,
      name: `The Unmapped Deep ${extra}`,
      w: Math.min(39, base.w + extra * 2),
      h: Math.min(25, base.h + extra),
      algo: ['backtracker', 'prim', 'kruskal'][extra % 3],
      keys: 3,
      wardens: Math.min(6, base.wardens + Math.ceil(extra / 2)),
    };
  }

  loadLevel(i) {
    this.levelIndex = i;
    const cfg = this.depthConfig(i);
    this.cfg = cfg;
    const rng = makeRng(`${this.seedBase}-depth-${i}`);
    this.rng = rng;
    this.maze = generateMaze(cfg.w, cfg.h, rng, cfg.algo, cfg.braid);
    this.start = { x: 0, y: cfg.h - 1 };
    const far = farthestCell(this.maze, this.start.x, this.start.y);
    this.exit = { x: far.x, y: far.y };
    this.solution = findPath(this.maze, this.start.x, this.start.y, this.exit.x, this.exit.y);
    this.solutionDist = far.dist;
    const diff = DIFFICULTIES[this.difficulty];
    this.timeLimit = Math.round((this.solutionDist * 1.05 + 26 + cfg.keys * 14) * diff.time);
    this.timeLeft = this.timeLimit;
    this.elapsed = 0;
    this.steps = 0;
    this.gemsGot = 0;
    this.keysGot = 0;
    this.gateOpen = cfg.keys === 0;
    this.explored = new Uint8Array(cfg.w * cfg.h);
    this.exploredCount = 0;
    this.lanternBonus = 0;
    this.player = {
      x: this.start.x + 0.5, y: this.start.y + 0.5,
      vx: 0, vy: 0, face: 1, moving: 0, invuln: 0, stamina: 1, cellX: this.start.x, cellY: this.start.y,
    };
    this.pathTarget = null;
    this.path = [];
    this.placeItems(rng, far.field);
    this.spawnWardens(rng, far.field);
    this.reveal();
    this.say(cfg.keys > 0
      ? `${cfg.name} — find ${cfg.keys} brass key${cfg.keys > 1 ? 's' : ''}, then the gate.`
      : `${cfg.name} — the gate stands open. Reach it!`);
    this.lastTickSecond = Math.ceil(this.timeLeft);
    this.heartbeatAt = 0;
  }

  placeItems(rng, distFromStart) {
    const m = this.maze;
    const used = new Set([m.idx(this.start.x, this.start.y), m.idx(this.exit.x, this.exit.y)]);
    const deadEnds = [], farCells = [], all = [];
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      const d = distFromStart[m.idx(x, y)];
      all.push({ x, y, d });
      if (m.degree(x, y) === 1 && d > 4) deadEnds.push({ x, y, d });
      if (d > this.solutionDist * 0.45) farCells.push({ x, y, d });
    }
    const take = (pool, minSpread = 0) => {
      rng.shuffle(pool);
      pool.sort((a, b) => b.d - a.d);
      for (const c of pool.slice(0, Math.max(6, pool.length >> 2))) {
        if (used.has(m.idx(c.x, c.y))) continue;
        if (minSpread && [...used].some((u) => {
          const ux = u % m.w, uy = (u / m.w) | 0;
          return Math.abs(ux - c.x) + Math.abs(uy - c.y) < minSpread;
        })) continue;
        used.add(m.idx(c.x, c.y));
        return c;
      }
      return null;
    };
    this.items = [];
    // Keys hide at the ends of long wrong turns.
    for (let k = 0; k < this.cfg.keys; k++) {
      const c = take(deadEnds.length ? deadEnds : farCells, 5) || take(farCells);
      if (c) this.items.push({ kind: 'key', x: c.x + 0.5, y: c.y + 0.5, taken: false, phase: rng.next() * 6.28 });
    }
    const gemCount = Math.round((m.w * m.h) / 13);
    for (let g = 0; g < gemCount; g++) {
      const c = take(rng.chance(0.55) && deadEnds.length ? deadEnds : all);
      if (c) this.items.push({ kind: 'gem', x: c.x + 0.5, y: c.y + 0.5, taken: false, phase: rng.next() * 6.28 });
    }
    this.gemsTotal = this.items.filter((i) => i.kind === 'gem').length;
    for (let t = 0; t < 2; t++) {
      const c = take(farCells, 6);
      if (c) this.items.push({ kind: 'torch', x: c.x + 0.5, y: c.y + 0.5, taken: false, phase: rng.next() * 6.28 });
    }
    for (let t = 0; t < 2; t++) {
      const c = take(deadEnds.length ? deadEnds : farCells, 6);
      if (c) this.items.push({ kind: 'hourglass', x: c.x + 0.5, y: c.y + 0.5, taken: false, phase: rng.next() * 6.28 });
    }
  }

  spawnWardens(rng, distFromStart) {
    const m = this.maze;
    const diff = DIFFICULTIES[this.difficulty];
    const candidates = [];
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      if (distFromStart[m.idx(x, y)] > this.solutionDist * 0.4) candidates.push({ x, y });
    }
    rng.shuffle(candidates);
    this.wardens = [];
    for (let i = 0; i < this.cfg.wardens && candidates.length; i++) {
      const c = candidates.splice(Math.floor(rng.next() * Math.min(20, candidates.length)), 1)[0];
      this.wardens.push({
        x: c.x + 0.5, y: c.y + 0.5, homeX: c.x, homeY: c.y,
        path: [], repath: rng.next() * 0.4, mode: 'patrol',
        speed: (2.15 + this.levelIndex * 0.09) * diff.warden,
        face: 1, moving: 0, alert: 0,
      });
    }
  }

  say(text) { this.message = text; this.messageAt = this.time; }

  reveal() {
    const p = this.player;
    const radius = 5 + this.lanternBonus;
    const field = distanceField(this.maze, p.cellX, p.cellY);
    for (let y = 0; y < this.maze.h; y++) for (let x = 0; x < this.maze.w; x++) {
      const i = this.maze.idx(x, y);
      if (!this.explored[i] && field[i] >= 0 && field[i] <= radius) {
        this.explored[i] = 1;
        this.exploredCount++;
      }
    }
    this.playerField = field;
  }

  get exploredPct() {
    return Math.round((this.exploredCount / (this.maze.w * this.maze.h)) * 100);
  }

  // Click-to-walk: chart a course through corridors already mapped... and
  // beyond them, if the cartographer is feeling brave. The dotted line is
  // the plan; the wardens may have other ideas.
  chartCourse(cellX, cellY) {
    if (!this.maze.inside(cellX, cellY)) return;
    const path = findPath(this.maze, this.player.cellX, this.player.cellY, cellX, cellY);
    if (path.length > 1) {
      this.path = path.slice(1);
      this.pathTarget = { x: cellX, y: cellY };
    }
  }

  update(dt, input) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 2.4);
    this.flash = Math.max(0, this.flash - dt * 1.8);
    this.updateParticles(dt);
    if (this.state !== 'playing') return;

    this.elapsed += dt;
    this.totalTime += dt;
    this.timeLeft -= dt;
    const whole = Math.ceil(this.timeLeft);
    if (whole !== this.lastTickSecond) {
      this.lastTickSecond = whole;
      if (whole <= 10 && whole > 0) this.audio.tick();
    }
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.lose('The hourglass ran dry in the dark.');
      return;
    }

    this.updatePlayer(dt, input);
    this.updateWardens(dt);
    this.updateItems();
    const danger = this.wardens.some((w) => w.mode === 'chase');
    this.audio.update(dt, danger ? 1 : 0.25);
    if (danger && this.time > this.heartbeatAt) {
      this.heartbeatAt = this.time + 0.85;
      this.audio.wardenNear();
    }
  }

  updatePlayer(dt, input) {
    const p = this.player;
    p.invuln = Math.max(0, p.invuln - dt);
    let dx = input.dx, dy = input.dy;
    if (dx || dy) { this.path = []; this.pathTarget = null; }
    else if (this.path.length) {
      const next = this.path[0];
      const tx = next.x + 0.5 - p.x, ty = next.y + 0.5 - p.y;
      const d = Math.hypot(tx, ty);
      if (d < 0.09) this.path.shift();
      else { dx = tx / d; dy = ty / d; }
    }
    const len = Math.hypot(dx, dy);
    const dashing = input.dash && p.stamina > 0.02 && len > 0;
    p.stamina = Math.max(0, Math.min(1, p.stamina + (dashing ? -dt * 0.55 : dt * 0.34)));
    const speed = PLAYER_SPEED * (dashing ? 1.62 : 1);
    if (len > 0) {
      dx /= len; dy /= len;
      p.face = dx !== 0 ? Math.sign(dx) : p.face;
      p.moving = Math.min(1, p.moving + dt * 8);
      this.moveWithCollision(p, dx * speed * dt, dy * speed * dt);
      p.stepAcc = (p.stepAcc || 0) + speed * dt;
      if (p.stepAcc > 0.85) { p.stepAcc = 0; this.audio.footstep(); }
      if (dashing && Math.random() < 0.5) {
        this.spawnParticle(p.x, p.y + 0.25, -dx * 0.6, 0.4, 0.4, '#d8b26a', 2.2);
      }
    } else {
      p.moving = Math.max(0, p.moving - dt * 8);
    }
    const cellX = Math.floor(p.x), cellY = Math.floor(p.y);
    if (cellX !== p.cellX || cellY !== p.cellY) {
      p.cellX = cellX; p.cellY = cellY;
      this.steps++;
      this.totalSteps++;
      this.reveal();
    }
    // The gate.
    if (cellX === this.exit.x && cellY === this.exit.y) {
      if (this.gateOpen) this.clearLevel();
      else if (this.time - (this.gateWarnAt || -9) > 2.5) {
        this.gateWarnAt = this.time;
        const left = this.cfg.keys - this.keysGot;
        this.say(`The gate is chained. ${left} more brass key${left > 1 ? 's' : ''} needed.`);
        this.audio.bump();
      }
    }
  }

  // Circle vs wall segments in the surrounding cells, resolved by push-out.
  moveWithCollision(body, mx, my) {
    body.x += mx;
    body.y += my;
    const r = PLAYER_RADIUS;
    for (let pass = 0; pass < 3; pass++) {
      const cx = Math.floor(body.x), cy = Math.floor(body.y);
      for (let gy = cy - 1; gy <= cy + 1; gy++) for (let gx = cx - 1; gx <= cx + 1; gx++) {
        if (!this.maze.inside(gx, gy)) {
          // Outside the maze is solid stone.
          this.pushOut(body, gx, gy, gx + 1, gy + 1, r);
          continue;
        }
        const w = this.maze.walls[this.maze.idx(gx, gy)];
        if (w & 1) this.pushOutSeg(body, gx, gy, gx + 1, gy, r);
        if (w & 8) this.pushOutSeg(body, gx, gy, gx, gy + 1, r);
        if (gx === this.maze.w - 1 && (w & 2)) this.pushOutSeg(body, gx + 1, gy, gx + 1, gy + 1, r);
        if (gy === this.maze.h - 1 && (w & 4)) this.pushOutSeg(body, gx, gy + 1, gx + 1, gy + 1, r);
      }
    }
  }
  pushOutSeg(body, x1, y1, x2, y2, r) {
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0
      : Math.max(0, Math.min(1, ((body.x - x1) * dx + (body.y - y1) * dy) / len2));
    const px = x1 + dx * t, py = y1 + dy * t;
    let ox = body.x - px, oy = body.y - py;
    const d = Math.hypot(ox, oy);
    if (d >= r) return;
    if (d < 1e-6) { ox = -dy; oy = dx; }
    const inv = 1 / (d || 1);
    body.x = px + ox * inv * r;
    body.y = py + oy * inv * r;
  }
  pushOut(body, x1, y1, x2, y2, r) {
    const px = Math.max(x1, Math.min(x2, body.x));
    const py = Math.max(y1, Math.min(y2, body.y));
    if (px === body.x && py === body.y) {
      body.x = Math.min(Math.abs(body.x - x1), Math.abs(body.x - x2)) === Math.abs(body.x - x1) ? x1 - r : x2 + r;
      return;
    }
    this.pushOutSeg(body, px, py, px, py, r);
  }

  updateWardens(dt) {
    const p = this.player;
    for (const w of this.wardens) {
      const wCellX = Math.floor(w.x), wCellY = Math.floor(w.y);
      const distToPlayer = this.playerField
        ? this.playerField[this.maze.idx(wCellX, wCellY)] : 99;
      const sense = 6 + this.levelIndex * 0.4;
      const chasing = distToPlayer >= 0 && distToPlayer <= sense;
      if (chasing && w.mode !== 'chase') {
        w.mode = 'chase';
        w.alert = 1;
        this.say('A warden has your scent!');
      } else if (!chasing && distToPlayer > sense + 4) {
        w.mode = 'patrol';
      }
      w.alert = Math.max(0, w.alert - dt * 0.7);
      w.repath -= dt;
      if (w.repath <= 0 || !w.path.length) {
        w.repath = w.mode === 'chase' ? 0.35 : 1.2;
        let target;
        if (w.mode === 'chase') {
          target = { x: p.cellX, y: p.cellY };
        } else {
          // Patrol a beat around home, favouring junctions and dead ends.
          const rng = this.rng;
          target = {
            x: Math.max(0, Math.min(this.maze.w - 1, w.homeX + rng.int(-7, 7))),
            y: Math.max(0, Math.min(this.maze.h - 1, w.homeY + rng.int(-5, 5))),
          };
        }
        w.path = findPath(this.maze, wCellX, wCellY, target.x, target.y).slice(1);
      }
      if (w.path.length) {
        const next = w.path[0];
        const tx = next.x + 0.5 - w.x, ty = next.y + 0.5 - w.y;
        const d = Math.hypot(tx, ty);
        const speed = w.speed * (w.mode === 'chase' ? 1.28 : 0.72);
        if (d < 0.08) w.path.shift();
        else {
          w.x += (tx / d) * speed * dt;
          w.y += (ty / d) * speed * dt;
          w.face = tx !== 0 ? Math.sign(tx) : w.face;
          w.moving = Math.min(1, w.moving + dt * 6);
        }
      } else w.moving = Math.max(0, w.moving - dt * 6);

      // Caught?
      if (p.invuln <= 0 && Math.hypot(w.x - p.x, w.y - p.y) < 0.52) {
        this.hearts--;
        p.invuln = 1.6;
        this.shake = 1;
        this.flash = 1;
        this.audio.hurt();
        this.burst(p.x, p.y, '#e85d5d', 16);
        // Thrown back toward the entrance side of the corridor.
        const away = Math.atan2(p.y - w.y, p.x - w.x);
        this.moveWithCollision(p, Math.cos(away) * 0.9, Math.sin(away) * 0.9);
        w.path = [];
        w.mode = 'patrol';
        w.repath = 1.4;
        if (this.hearts <= 0) { this.lose('The wardens dragged your map into the dark.'); return; }
        this.say(`Caught! ${this.hearts} heart${this.hearts > 1 ? 's' : ''} left — keep moving.`);
      }
    }
  }

  updateItems() {
    const p = this.player;
    for (const item of this.items) {
      if (item.taken) continue;
      if (Math.hypot(item.x - p.x, item.y - p.y) > 0.55) continue;
      item.taken = true;
      if (item.kind === 'gem') {
        this.gemsGot++;
        this.totalGems++;
        this.score += 100;
        this.audio.gem();
        this.burst(item.x, item.y, '#5ee8c8', 10);
        this.addFloater(item.x, item.y - 0.4, '+100', '#5ee8c8');
      } else if (item.kind === 'key') {
        this.keysGot++;
        this.score += 250;
        this.audio.key();
        this.burst(item.x, item.y, '#f0c75e', 18);
        if (this.keysGot >= this.cfg.keys) {
          this.gateOpen = true;
          this.say('The last key turns — the gate stands open! Follow the gold marker.');
          this.audio.unlock();
        } else {
          this.say(`Brass key ${this.keysGot} of ${this.cfg.keys}. The gate still holds.`);
        }
        this.addFloater(item.x, item.y - 0.4, 'KEY', '#f0c75e');
      } else if (item.kind === 'torch') {
        this.lanternBonus = Math.min(3, this.lanternBonus + 1);
        this.score += 50;
        this.audio.torch();
        this.burst(item.x, item.y, '#ffb35e', 14);
        this.reveal();
        this.say('Your lantern burns brighter — the map reaches further.');
        this.addFloater(item.x, item.y - 0.4, 'LANTERN +', '#ffb35e');
      } else if (item.kind === 'hourglass') {
        this.timeLeft += 12;
        this.score += 50;
        this.audio.hourglass();
        this.burst(item.x, item.y, '#8ad8e8', 12);
        this.say('Sand flows backward: +12 seconds.');
        this.addFloater(item.x, item.y - 0.4, '+12s', '#8ad8e8');
      }
    }
  }

  clearLevel() {
    const timeBonus = Math.round(this.timeLeft) * 10;
    const mapBonus = this.exploredPct * 2;
    const gemBonus = this.gemsTotal && this.gemsGot === this.gemsTotal ? 500 : 0;
    this.lastClear = {
      timeBonus, mapBonus, gemBonus,
      total: timeBonus + mapBonus + gemBonus,
      stars: 1 + (this.timeLeft > this.timeLimit * 0.3 ? 1 : 0) +
        (this.gemsTotal && this.gemsGot >= this.gemsTotal * 0.7 ? 1 : 0),
    };
    this.score += this.lastClear.total;
    this.audio.levelClear();
    this.burst(this.exit.x + 0.5, this.exit.y + 0.5, this.cfg.theme.trim, 42);
    if (this.levelIndex === DEPTHS.length - 1 && !this.endless) {
      this.state = 'campaign';
      this.saveBest();
    } else {
      this.state = 'clear';
    }
  }

  nextLevel() {
    this.hearts = Math.min(DIFFICULTIES[this.difficulty].hearts, this.hearts + 1);
    this.loadLevel(this.levelIndex + 1);
    this.state = 'playing';
  }

  continueEndless() {
    this.endless = true;
    this.nextLevel();
  }

  lose(reason) {
    this.loseReason = reason;
    this.state = 'over';
    this.audio.gameOver();
    this.saveBest();
  }

  saveBest() {
    if (this.score > (this.best.score || 0)) {
      this.best = {
        score: this.score,
        depth: this.levelIndex + 1,
        gems: this.totalGems,
        date: new Date().toISOString().slice(0, 10),
      };
      try { localStorage.setItem('lanterndeep-best', JSON.stringify(this.best)); } catch (e) { /* private mode */ }
    }
  }

  spawnParticle(x, y, vx, vy, life, color, size) {
    this.particles.push({ x, y, vx, vy, life, maxLife: life, color, size });
  }
  burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.6 + Math.random() * 2.2;
      this.spawnParticle(x, y, Math.cos(a) * sp, Math.sin(a) * sp,
        0.45 + Math.random() * 0.55, color, 2 + Math.random() * 3);
    }
  }
  addFloater(x, y, text, color) {
    this.floaters.push({ x, y, text, color, life: 1.15 });
  }
  updateParticles(dt) {
    for (const pt of this.particles) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += dt * 1.6;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);
    for (const f of this.floaters) { f.life -= dt; f.y -= dt * 0.55; }
    this.floaters = this.floaters.filter((f) => f.life > 0);
  }
}

function loadBest() {
  try {
    return JSON.parse(localStorage.getItem('lanterndeep-best') || '{}');
  } catch (e) {
    return {};
  }
}

export { DIRS };
