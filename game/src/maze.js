// Maze generation and pathfinding for Lanterndeep.
//
// A maze is a grid of cells; each cell carries four wall flags (N/E/S/W).
// Three classic generators rotate by depth so no two floors feel alike:
//   - recursive backtracker  -> long winding rivers of corridor
//   - randomized Prim's      -> many short branches, bushy
//   - randomized Kruskal     -> even, woven texture
// After carving, a "braid" pass knocks out some dead ends to make loops,
// which is what gives the wardens room to cut you off.

export const DIRS = [
  { dx: 0, dy: -1, bit: 1, opp: 4 }, // N
  { dx: 1, dy: 0, bit: 2, opp: 8 }, //  E
  { dx: 0, dy: 1, bit: 4, opp: 1 }, //  S
  { dx: -1, dy: 0, bit: 8, opp: 2 }, // W
];

export class Maze {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.walls = new Uint8Array(w * h).fill(15);
  }
  idx(x, y) { return y * this.w + x; }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  hasWall(x, y, dir) { return (this.walls[this.idx(x, y)] & DIRS[dir].bit) !== 0; }
  open(x, y, dir) {
    const d = DIRS[dir];
    const nx = x + d.dx, ny = y + d.dy;
    if (!this.inside(nx, ny)) return;
    this.walls[this.idx(x, y)] &= ~d.bit;
    this.walls[this.idx(nx, ny)] &= ~d.opp;
  }
  neighbours(x, y) {
    const out = [];
    for (let dir = 0; dir < 4; dir++) {
      if (this.hasWall(x, y, dir)) continue;
      out.push({ x: x + DIRS[dir].dx, y: y + DIRS[dir].dy, dir });
    }
    return out;
  }
  degree(x, y) { return this.neighbours(x, y).length; }
}

function carveBacktracker(m, rng) {
  const seen = new Uint8Array(m.w * m.h);
  const stack = [{ x: 0, y: 0 }];
  seen[0] = 1;
  while (stack.length) {
    const c = stack[stack.length - 1];
    const options = [];
    for (let dir = 0; dir < 4; dir++) {
      const nx = c.x + DIRS[dir].dx, ny = c.y + DIRS[dir].dy;
      if (m.inside(nx, ny) && !seen[m.idx(nx, ny)]) options.push(dir);
    }
    if (!options.length) { stack.pop(); continue; }
    // Bias toward continuing straight: makes rivers, not confetti.
    const dir = rng.pick(options);
    m.open(c.x, c.y, dir);
    const nx = c.x + DIRS[dir].dx, ny = c.y + DIRS[dir].dy;
    seen[m.idx(nx, ny)] = 1;
    stack.push({ x: nx, y: ny });
  }
}

function carvePrim(m, rng) {
  const inTree = new Uint8Array(m.w * m.h);
  const frontier = [];
  const addFrontier = (x, y) => {
    for (let dir = 0; dir < 4; dir++) {
      const nx = x + DIRS[dir].dx, ny = y + DIRS[dir].dy;
      if (m.inside(nx, ny) && !inTree[m.idx(nx, ny)]) frontier.push({ x, y, dir });
    }
  };
  inTree[0] = 1;
  addFrontier(0, 0);
  while (frontier.length) {
    const i = Math.floor(rng.next() * frontier.length);
    const e = frontier.splice(i, 1)[0];
    const nx = e.x + DIRS[e.dir].dx, ny = e.y + DIRS[e.dir].dy;
    if (inTree[m.idx(nx, ny)]) continue;
    m.open(e.x, e.y, e.dir);
    inTree[m.idx(nx, ny)] = 1;
    addFrontier(nx, ny);
  }
}

function carveKruskal(m, rng) {
  const parent = Array.from({ length: m.w * m.h }, (_, i) => i);
  const find = (a) => (parent[a] === a ? a : (parent[a] = find(parent[a])));
  const edges = [];
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    if (x + 1 < m.w) edges.push({ x, y, dir: 1 });
    if (y + 1 < m.h) edges.push({ x, y, dir: 2 });
  }
  rng.shuffle(edges);
  for (const e of edges) {
    const a = m.idx(e.x, e.y);
    const b = m.idx(e.x + DIRS[e.dir].dx, e.y + DIRS[e.dir].dy);
    if (find(a) !== find(b)) {
      parent[find(a)] = find(b);
      m.open(e.x, e.y, e.dir);
    }
  }
}

const GENERATORS = { backtracker: carveBacktracker, prim: carvePrim, kruskal: carveKruskal };

export function generateMaze(w, h, rng, algorithm, braid) {
  const m = new Maze(w, h);
  (GENERATORS[algorithm] || carveBacktracker)(m, rng);
  // Braid: remove a share of dead ends by opening one extra wall each.
  if (braid > 0) {
    const dead = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (m.degree(x, y) === 1) dead.push({ x, y });
    }
    rng.shuffle(dead);
    for (const c of dead) {
      if (!rng.chance(braid) || m.degree(c.x, c.y) !== 1) continue;
      const closed = [];
      for (let dir = 0; dir < 4; dir++) {
        const nx = c.x + DIRS[dir].dx, ny = c.y + DIRS[dir].dy;
        if (m.inside(nx, ny) && m.hasWall(c.x, c.y, dir)) closed.push(dir);
      }
      if (closed.length) m.open(c.x, c.y, rng.pick(closed));
    }
  }
  return m;
}

// Breadth-first distances from (sx, sy); -1 where unreachable (never, in a
// perfect/braided maze, but the field is also used for warden senses).
export function distanceField(m, sx, sy) {
  const dist = new Int32Array(m.w * m.h).fill(-1);
  const queue = [m.idx(sx, sy)];
  dist[queue[0]] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cx = cur % m.w, cy = (cur / m.w) | 0;
    for (const n of m.neighbours(cx, cy)) {
      const ni = m.idx(n.x, n.y);
      if (dist[ni] === -1) { dist[ni] = dist[cur] + 1; queue.push(ni); }
    }
  }
  return dist;
}

// Shortest cell path from a to b, inclusive of both ends; [] if none.
export function findPath(m, ax, ay, bx, by) {
  if (ax === bx && ay === by) return [{ x: ax, y: ay }];
  const prev = new Int32Array(m.w * m.h).fill(-2);
  const queue = [m.idx(ax, ay)];
  prev[queue[0]] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur === m.idx(bx, by)) break;
    const cx = cur % m.w, cy = (cur / m.w) | 0;
    for (const n of m.neighbours(cx, cy)) {
      const ni = m.idx(n.x, n.y);
      if (prev[ni] === -2) { prev[ni] = cur; queue.push(ni); }
    }
  }
  const target = m.idx(bx, by);
  if (prev[target] === -2) return [];
  const path = [];
  for (let cur = target; cur !== -1; cur = prev[cur]) {
    path.push({ x: cur % m.w, y: (cur / m.w) | 0 });
  }
  return path.reverse();
}

// The farthest cell from (sx, sy) — where the way out likes to hide.
export function farthestCell(m, sx, sy) {
  const dist = distanceField(m, sx, sy);
  let best = { x: sx, y: sy }, bestD = -1;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const d = dist[m.idx(x, y)];
    if (d > bestD) { bestD = d; best = { x, y }; }
  }
  return { ...best, dist: bestD, field: dist };
}
