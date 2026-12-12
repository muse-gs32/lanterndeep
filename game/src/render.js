// Lanterndeep rendering: a lamplit stone maze, a parchment map that fills
// in as you walk, and panels that keep the run's time and tally in view.

import { DEPTHS, DIFFICULTIES } from './game.js';

export const W = 1280, H = 720;
const VIEW = { x: 16, y: 70, w: 928, h: 634 };
const SIDE = { x: 960, y: 70, w: 304, h: 634 };
const CELL = 46;

const FONT = 'Georgia, "Times New Roman", serif';

export class Renderer {
  constructor(canvas, game) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.game = game;
    this.camX = 0;
    this.camY = 0;
    this.camInit = false;
    this.hover = null;
  }

  fit() {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    this.cv.style.width = `${Math.floor(W * scale)}px`;
    this.cv.style.height = `${Math.floor(H * scale)}px`;
  }

  screenToCell(px, py) {
    const rect = this.cv.getBoundingClientRect();
    const x = ((px - rect.left) / rect.width) * W;
    const y = ((py - rect.top) / rect.height) * H;
    if (x < VIEW.x || x > VIEW.x + VIEW.w || y < VIEW.y || y > VIEW.y + VIEW.h) return null;
    return {
      x: Math.floor((x - VIEW.x + this.camX) / CELL),
      y: Math.floor((y - VIEW.y + this.camY) / CELL),
      sx: x, sy: y,
    };
  }

  draw() {
    const g = this.game;
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = '#0a0d14';
    ctx.fillRect(0, 0, W, H);
    if (g.maze) {
      this.updateCamera();
      this.drawMaze();
      this.drawSidebar();
      this.drawHeader();
      this.drawMessage();
    }
    if (g.state === 'title') this.drawTitle();
    else if (g.state === 'paused') this.drawPanel('Paused', ['The lantern waits with you.', '', 'P — resume      R — restart depth      M — mute']);
    else if (g.state === 'clear') this.drawClear();
    else if (g.state === 'over') this.drawOver();
    else if (g.state === 'campaign') this.drawCampaign();
    if (g.flash > 0) {
      ctx.fillStyle = `rgba(200,40,40,${g.flash * 0.28})`;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  updateCamera() {
    const g = this.game;
    const mazeW = g.maze.w * CELL, mazeH = g.maze.h * CELL;
    const tx = mazeW <= VIEW.w ? (mazeW - VIEW.w) / 2
      : clamp(g.player.x * CELL - VIEW.w / 2, -70, mazeW - VIEW.w + 24);
    const ty = mazeH <= VIEW.h ? (mazeH - VIEW.h) / 2
      : clamp(g.player.y * CELL - VIEW.h / 2, -70, mazeH - VIEW.h + 24);
    if (!this.camInit) { this.camX = tx; this.camY = ty; this.camInit = true; }
    const k = g.state === 'playing' ? 0.12 : 0.2;
    this.camX += (tx - this.camX) * k;
    this.camY += (ty - this.camY) * k;
    if (g.shake > 0) {
      this.camX += (Math.random() - 0.5) * g.shake * 10;
      this.camY += (Math.random() - 0.5) * g.shake * 10;
    }
  }

  cellToScreen(cx, cy) {
    return { x: VIEW.x + cx * CELL - this.camX, y: VIEW.y + cy * CELL - this.camY };
  }

  drawMaze() {
    const g = this.game, ctx = this.ctx, theme = g.cfg.theme;
    ctx.save();
    roundRect(ctx, VIEW.x, VIEW.y, VIEW.w, VIEW.h, 12);
    ctx.clip();
    ctx.fillStyle = '#07090f';
    ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);

    const x0 = Math.max(0, Math.floor(this.camX / CELL) - 1);
    const y0 = Math.max(0, Math.floor(this.camY / CELL) - 1);
    const x1 = Math.min(g.maze.w - 1, Math.ceil((this.camX + VIEW.w) / CELL) + 1);
    const y1 = Math.min(g.maze.h - 1, Math.ceil((this.camY + VIEW.h) / CELL) + 1);

    // Floors: explored stone lit by lantern falloff, the rest near-dark.
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const s = this.cellToScreen(x, y);
      const explored = g.explored[g.maze.idx(x, y)];
      if (!explored) {
        ctx.fillStyle = (x + y) % 2 ? '#0d1017' : '#0b0e14';
        ctx.fillRect(s.x, s.y, CELL, CELL);
        continue;
      }
      const d = Math.hypot(x + 0.5 - g.player.x, y + 0.5 - g.player.y);
      const light = clamp(1.18 - d / (9 + g.lanternBonus * 1.8), 0.54, 1.02);
      ctx.fillStyle = shade((x + y) % 2 ? theme.floorA : theme.floorB, light);
      ctx.fillRect(s.x, s.y, CELL, CELL);
      // Worn flagstone seams.
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(s.x + 0.5, s.y + 0.5, CELL - 1, CELL - 1);
      if ((x * 31 + y * 17) % 11 === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.045)';
        ctx.beginPath();
        ctx.ellipse(s.x + CELL * 0.3, s.y + CELL * 0.65, 7, 3.4, 0.4, 0, 6.29);
        ctx.fill();
      }
    }

    this.drawStartAndGate(x0, y0, x1, y1);
    this.drawPath();
    this.drawWalls(x0, y0, x1, y1);
    for (const item of g.items) if (!item.taken) this.drawItem(item);
    for (const w of g.wardens) this.drawWarden(w);
    this.drawPlayer();
    this.drawParticles();
    this.drawLanternGlow();
    this.drawFloaters();
    ctx.restore();

    ctx.strokeStyle = 'rgba(216,178,106,0.35)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, VIEW.x, VIEW.y, VIEW.w, VIEW.h, 12);
    ctx.stroke();
  }

  drawWalls(x0, y0, x1, y1) {
    const g = this.game, ctx = this.ctx, theme = g.cfg.theme;
    const T = 11; // wall thickness
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!g.explored[g.maze.idx(x, y)]) continue;
      const s = this.cellToScreen(x, y);
      const w = g.maze.walls[g.maze.idx(x, y)];
      const d = Math.hypot(x + 0.5 - g.player.x, y + 0.5 - g.player.y);
      const light = clamp(1.2 - d / (9 + g.lanternBonus * 1.8), 0.56, 1.06);
      const body = shade(theme.wall, light);
      const top = shade(theme.wallTop, light);
      const bar = (bx, by, bw, bh) => {
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.fillRect(bx + 2, by + 4, bw, bh);
        ctx.fillStyle = body;
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = top;
        if (bw > bh) ctx.fillRect(bx, by, bw, 3.5);
        else ctx.fillRect(bx, by, 3.5, bh);
      };
      if (w & 1) bar(s.x - T / 2, s.y - T / 2, CELL + T, T);
      if (w & 8) bar(s.x - T / 2, s.y - T / 2, T, CELL + T);
      if (x === g.maze.w - 1 && (w & 2)) bar(s.x + CELL - T / 2, s.y - T / 2, T, CELL + T);
      if (y === g.maze.h - 1 && (w & 4)) bar(s.x - T / 2, s.y + CELL - T / 2, CELL + T, T);
    }
  }

  drawStartAndGate(x0, y0, x1, y1) {
    const g = this.game, ctx = this.ctx, theme = g.cfg.theme;
    // Entrance camp: a small flag and bedroll where you came down.
    if (g.explored[g.maze.idx(g.start.x, g.start.y)]) {
      const s = this.cellToScreen(g.start.x, g.start.y);
      ctx.fillStyle = 'rgba(216,178,106,0.16)';
      ctx.beginPath(); ctx.arc(s.x + CELL / 2, s.y + CELL / 2, 17, 0, 6.29); ctx.fill();
      ctx.strokeStyle = '#a8874f'; ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(s.x + 14, s.y + 36); ctx.lineTo(s.x + 14, s.y + 10); ctx.stroke();
      ctx.fillStyle = theme.trim;
      const wave = Math.sin(g.time * 3.2) * 2;
      ctx.beginPath();
      ctx.moveTo(s.x + 14, s.y + 10);
      ctx.lineTo(s.x + 30, s.y + 14 + wave);
      ctx.lineTo(s.x + 14, s.y + 19);
      ctx.closePath(); ctx.fill();
    }
    // The way out: a rune gate, chained until the keys turn.
    const e = g.exit;
    if (e.x < x0 - 1 || e.x > x1 + 1 || e.y < y0 - 1 || e.y > y1 + 1) return;
    if (!g.explored[g.maze.idx(e.x, e.y)] && !g.gateOpen) return;
    const s = this.cellToScreen(e.x, e.y);
    const cx = s.x + CELL / 2, cy = s.y + CELL / 2;
    const pulse = 0.75 + Math.sin(g.time * 2.6) * 0.25;
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 46);
    glow.addColorStop(0, g.gateOpen ? `rgba(255,205,110,${0.5 * pulse})` : 'rgba(140,150,190,0.28)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 46, cy - 46, 92, 92);
    // Arch.
    ctx.fillStyle = shade(theme.wallTop, 1.05);
    ctx.fillRect(cx - 17, cy - 20, 7, 38);
    ctx.fillRect(cx + 10, cy - 20, 7, 38);
    ctx.beginPath(); ctx.arc(cx, cy - 18, 17, Math.PI, 0); ctx.lineTo(cx + 17, cy - 12);
    ctx.lineTo(cx - 17, cy - 12); ctx.closePath(); ctx.fill();
    // Door of light / chained dark.
    ctx.fillStyle = g.gateOpen ? '#ffe3a1' : '#141824';
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy + 18); ctx.lineTo(cx - 10, cy - 12);
    ctx.arc(cx, cy - 12, 10, Math.PI, 0);
    ctx.lineTo(cx + 10, cy + 18); ctx.closePath(); ctx.fill();
    if (g.gateOpen) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy + 18); ctx.lineTo(cx - 4, cy - 10);
      ctx.arc(cx, cy - 10, 4, Math.PI, 0);
      ctx.lineTo(cx + 4, cy + 18); ctx.closePath(); ctx.fill();
    } else {
      ctx.strokeStyle = '#8b93a8'; ctx.lineWidth = 2.6;
      for (const off of [-9, 0, 9]) {
        ctx.beginPath(); ctx.moveTo(cx - 12, cy + off - 4); ctx.lineTo(cx + 12, cy + off + 4); ctx.stroke();
      }
      ctx.fillStyle = '#c8a24f';
      ctx.beginPath(); ctx.arc(cx, cy + 1, 5.5, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#3a2c10';
      ctx.beginPath(); ctx.arc(cx, cy, 2, 0, 6.29); ctx.fill();
      ctx.fillRect(cx - 1.2, cy, 2.4, 4.5);
    }
    // Runes.
    ctx.fillStyle = g.gateOpen ? '#fff3cf' : theme.trim;
    ctx.font = '10px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('✦ ✧ ✦', cx, cy - 26);
  }

  drawPath() {
    const g = this.game, ctx = this.ctx;
    if (!g.path.length) return;
    ctx.fillStyle = 'rgba(255,220,150,0.85)';
    const pts = [{ x: g.player.x, y: g.player.y }, ...g.path.map((c) => ({ x: c.x + 0.5, y: c.y + 0.5 }))];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const steps = 3;
      for (let sIdx = 1; sIdx <= steps; sIdx++) {
        const t = sIdx / (steps + 1);
        const sx = VIEW.x + (a.x + (b.x - a.x) * t) * CELL - this.camX;
        const sy = VIEW.y + (a.y + (b.y - a.y) * t) * CELL - this.camY;
        ctx.beginPath(); ctx.arc(sx, sy, 2.1, 0, 6.29); ctx.fill();
      }
    }
    if (g.pathTarget) {
      const s = this.cellToScreen(g.pathTarget.x, g.pathTarget.y);
      ctx.strokeStyle = 'rgba(255,220,150,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.x + CELL / 2, s.y + CELL / 2, 9 + Math.sin(g.time * 5) * 2, 0, 6.29);
      ctx.stroke();
    }
  }

  drawItem(item) {
    const g = this.game, ctx = this.ctx;
    const cellX = Math.floor(item.x), cellY = Math.floor(item.y);
    if (!g.explored[g.maze.idx(cellX, cellY)]) return;
    const sx = VIEW.x + item.x * CELL - this.camX;
    const sy = VIEW.y + item.y * CELL - this.camY;
    if (sx < VIEW.x - 40 || sx > VIEW.x + VIEW.w + 40 || sy < VIEW.y - 40 || sy > VIEW.y + VIEW.h + 40) return;
    const bob = Math.sin(g.time * 2.8 + item.phase) * 2.6;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(sx, sy + 11, 9, 3.4, 0, 0, 6.29); ctx.fill();
    if (item.kind === 'gem') {
      const grad = ctx.createLinearGradient(sx, sy - 12 + bob, sx, sy + 10 + bob);
      grad.addColorStop(0, '#b8ffe9'); grad.addColorStop(0.5, '#3fd9ae'); grad.addColorStop(1, '#128a6d');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(sx, sy - 12 + bob); ctx.lineTo(sx + 8, sy - 2 + bob);
      ctx.lineTo(sx, sy + 11 + bob); ctx.lineTo(sx - 8, sy - 2 + bob);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(220,255,245,0.8)'; ctx.lineWidth = 1; ctx.stroke();
      if (Math.sin(g.time * 4 + item.phase * 3) > 0.82) sparkle(ctx, sx + 6, sy - 8 + bob, 5, '#d8fff2');
    } else if (item.kind === 'key') {
      const glow = ctx.createRadialGradient(sx, sy + bob, 1, sx, sy + bob, 24);
      glow.addColorStop(0, 'rgba(240,199,94,0.4)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow; ctx.fillRect(sx - 24, sy - 24 + bob, 48, 48);
      ctx.save();
      ctx.translate(sx, sy + bob);
      ctx.rotate(-0.6 + Math.sin(g.time * 2 + item.phase) * 0.14);
      ctx.strokeStyle = '#f0c75e'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.arc(-7, 0, 5.6, 0, 6.29); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-1.5, 0); ctx.lineTo(13, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(8, 5.5); ctx.moveTo(13, 0); ctx.lineTo(13, 7); ctx.stroke();
      ctx.restore();
    } else if (item.kind === 'torch') {
      ctx.fillStyle = '#6b4a2c';
      ctx.fillRect(sx - 2.4, sy - 2, 4.8, 14);
      const flick = Math.sin(g.time * 13 + item.phase * 7) * 1.6;
      const grad = ctx.createRadialGradient(sx, sy - 8 + bob * 0.3, 1, sx, sy - 8, 17);
      grad.addColorStop(0, 'rgba(255,230,170,0.95)');
      grad.addColorStop(0.45, 'rgba(255,160,70,0.75)');
      grad.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(sx - 6, sy - 2);
      ctx.quadraticCurveTo(sx - 5, sy - 14, sx + flick, sy - 20 + bob * 0.4);
      ctx.quadraticCurveTo(sx + 5, sy - 14, sx + 6, sy - 2);
      ctx.closePath(); ctx.fill();
    } else if (item.kind === 'hourglass') {
      ctx.fillStyle = '#8a6a3a';
      ctx.fillRect(sx - 8, sy - 13 + bob, 16, 3.4);
      ctx.fillRect(sx - 8, sy + 9.6 + bob, 16, 3.4);
      ctx.fillStyle = 'rgba(180,230,250,0.4)';
      ctx.beginPath();
      ctx.moveTo(sx - 6.5, sy - 9.6 + bob); ctx.lineTo(sx + 6.5, sy - 9.6 + bob);
      ctx.lineTo(sx + 1.6, sy + bob); ctx.lineTo(sx + 6.5, sy + 9.6 + bob);
      ctx.lineTo(sx - 6.5, sy + 9.6 + bob); ctx.lineTo(sx - 1.6, sy + bob);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#8ad8e8';
      ctx.beginPath();
      ctx.moveTo(sx - 4, sy - 8 + bob); ctx.lineTo(sx + 4, sy - 8 + bob);
      ctx.lineTo(sx, sy - 1 + bob); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.ellipse(sx, sy + 7.6 + bob, 4.2, 2, 0, 0, 6.29); ctx.fill();
    }
  }

  drawPlayer() {
    const g = this.game, ctx = this.ctx, p = g.player;
    const sx = VIEW.x + p.x * CELL - this.camX;
    const sy = VIEW.y + p.y * CELL - this.camY;
    if (p.invuln > 0 && Math.floor(g.time * 14) % 2 === 0 && g.state === 'playing') ctx.globalAlpha = 0.45;
    const bob = Math.abs(Math.sin(g.time * 11)) * 2.4 * p.moving;
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath(); ctx.ellipse(sx, sy + 16, 13, 4.6, 0, 0, 6.29); ctx.fill();
    // Cloak.
    const sway = Math.sin(g.time * 11) * 2 * p.moving;
    const grad = ctx.createLinearGradient(sx, sy - 20, sx, sy + 16);
    grad.addColorStop(0, '#2e8f86'); grad.addColorStop(1, '#175650');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sx - 11, sy + 15);
    ctx.quadraticCurveTo(sx - 13 + sway, sy - 4 - bob, sx - 6, sy - 15 - bob);
    ctx.quadraticCurveTo(sx, sy - 21 - bob, sx + 6, sy - 15 - bob);
    ctx.quadraticCurveTo(sx + 13 + sway, sy - 4 - bob, sx + 11, sy + 15);
    ctx.quadraticCurveTo(sx, sy + 11, sx - 11, sy + 15);
    ctx.closePath(); ctx.fill();
    // Satchel strap + map scroll.
    ctx.strokeStyle = '#d8b26a'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(sx - 7, sy - 9 - bob); ctx.lineTo(sx + 7, sy + 6 - bob); ctx.stroke();
    ctx.fillStyle = '#e8dcc0';
    ctx.save();
    ctx.translate(sx - 9 * p.face, sy + 3 - bob);
    ctx.rotate(0.5 * p.face);
    ctx.fillRect(-2.6, -8, 5.2, 16);
    ctx.restore();
    // Hood and face.
    ctx.fillStyle = '#1d6b63';
    ctx.beginPath(); ctx.arc(sx, sy - 15 - bob, 9.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#f2c9a0';
    ctx.beginPath(); ctx.arc(sx + 1.6 * p.face, sy - 13.6 - bob, 6.2, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#26303c';
    ctx.beginPath();
    ctx.arc(sx + 3.6 * p.face, sy - 14.4 - bob, 1.25, 0, 6.29);
    ctx.arc(sx + 0.4 * p.face, sy - 14.4 - bob, 1.25, 0, 6.29);
    ctx.fill();
    // Scarf.
    ctx.fillStyle = '#e0a458';
    ctx.fillRect(sx - 6.4, sy - 9.4 - bob, 12.8, 3.8);
    // Lantern arm.
    const lx = sx + 15 * p.face, ly = sy - 2 - bob + Math.sin(g.time * 5.4) * 1.6;
    ctx.strokeStyle = '#175650'; ctx.lineWidth = 4.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx + 6 * p.face, sy - 6 - bob); ctx.lineTo(lx, ly - 6); ctx.stroke();
    const lgrad = ctx.createRadialGradient(lx, ly, 1, lx, ly, 21);
    lgrad.addColorStop(0, 'rgba(255,226,160,0.95)');
    lgrad.addColorStop(0.5, 'rgba(255,180,90,0.5)');
    lgrad.addColorStop(1, 'rgba(255,160,70,0)');
    ctx.fillStyle = lgrad;
    ctx.beginPath(); ctx.arc(lx, ly, 21, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#3a3f4c'; ctx.lineWidth = 1.8;
    ctx.strokeRect(lx - 4.6, ly - 6.4, 9.2, 12.8);
    ctx.fillStyle = '#ffe9b0';
    ctx.fillRect(lx - 3, ly - 4.6, 6, 9.2);
    ctx.beginPath(); ctx.moveTo(lx - 4.6, ly - 6.4); ctx.lineTo(lx, ly - 10.6); ctx.lineTo(lx + 4.6, ly - 6.4); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  drawWarden(w) {
    const g = this.game, ctx = this.ctx;
    const cellX = Math.floor(w.x), cellY = Math.floor(w.y);
    if (!g.explored[g.maze.idx(cellX, cellY)]) return;
    const sx = VIEW.x + w.x * CELL - this.camX;
    const sy = VIEW.y + w.y * CELL - this.camY;
    const bob = Math.abs(Math.sin(g.time * 8.4 + w.homeX)) * 2 * w.moving;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.ellipse(sx, sy + 16, 13, 4.6, 0, 0, 6.29); ctx.fill();
    const grad = ctx.createLinearGradient(sx, sy - 24, sx, sy + 16);
    grad.addColorStop(0, w.mode === 'chase' ? '#4a2436' : '#2c2a3d');
    grad.addColorStop(1, '#12101c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sx - 12, sy + 16);
    ctx.quadraticCurveTo(sx - 14, sy - 6 - bob, sx - 6, sy - 19 - bob);
    ctx.quadraticCurveTo(sx, sy - 26 - bob, sx + 6, sy - 19 - bob);
    ctx.quadraticCurveTo(sx + 14, sy - 6 - bob, sx + 12, sy + 16);
    for (let i = 0; i < 4; i++) {
      ctx.lineTo(sx + 9 - i * 6, sy + 11 + ((i % 2) * 4));
    }
    ctx.closePath(); ctx.fill();
    // Cold-flame lantern.
    const lx = sx + 14 * w.face, ly = sy - 1 - bob;
    const lgrad = ctx.createRadialGradient(lx, ly, 1, lx, ly, 16);
    lgrad.addColorStop(0, 'rgba(160,220,255,0.85)');
    lgrad.addColorStop(1, 'rgba(90,160,255,0)');
    ctx.fillStyle = lgrad;
    ctx.beginPath(); ctx.arc(lx, ly, 16, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#bfe6ff';
    ctx.fillRect(lx - 2.6, ly - 4, 5.2, 8);
    // Hood shadow and eyes.
    ctx.fillStyle = '#0a0912';
    ctx.beginPath(); ctx.arc(sx + 1.4 * w.face, sy - 16 - bob, 7.6, 0, 6.29); ctx.fill();
    const eyeGlow = w.mode === 'chase' ? 1 : 0.55 + Math.sin(g.time * 2.2 + w.homeY) * 0.2;
    ctx.fillStyle = `rgba(255,${w.mode === 'chase' ? 70 : 120},70,${eyeGlow})`;
    ctx.beginPath();
    ctx.arc(sx + 3.8 * w.face, sy - 16.6 - bob, 1.7, 0, 6.29);
    ctx.arc(sx - 0.6 * w.face, sy - 16.6 - bob, 1.7, 0, 6.29);
    ctx.fill();
    if (w.alert > 0.25) {
      ctx.fillStyle = '#ff6b5e';
      ctx.font = 'bold 21px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText('!', sx, sy - 32 - bob - (1 - w.alert) * 6);
    }
  }

  drawParticles() {
    const ctx = this.ctx;
    for (const pt of this.game.particles) {
      const sx = VIEW.x + pt.x * CELL - this.camX;
      const sy = VIEW.y + pt.y * CELL - this.camY;
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(sx, sy, pt.size, 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawFloaters() {
    const ctx = this.ctx;
    ctx.font = 'bold 15px ' + FONT;
    ctx.textAlign = 'center';
    for (const f of this.game.floaters) {
      const sx = VIEW.x + f.x * CELL - this.camX;
      const sy = VIEW.y + f.y * CELL - this.camY;
      ctx.globalAlpha = Math.min(1, f.life * 1.6);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(f.text, sx + 1, sy + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  }

  drawLanternGlow() {
    const g = this.game, ctx = this.ctx;
    const sx = VIEW.x + g.player.x * CELL - this.camX;
    const sy = VIEW.y + g.player.y * CELL - this.camY;
    const radius = (7.2 + g.lanternBonus * 1.2) * CELL;
    const grad = ctx.createRadialGradient(sx, sy, radius * 0.25, sx, sy, radius);
    grad.addColorStop(0, 'rgba(255,190,110,0.12)');
    grad.addColorStop(0.55, 'rgba(255,170,90,0.03)');
    grad.addColorStop(0.85, 'rgba(4,6,12,0.10)');
    grad.addColorStop(1, 'rgba(4,6,12,0.30)');
    ctx.fillStyle = grad;
    ctx.fillRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h);
    // Dust motes drifting in the lamplight.
    ctx.fillStyle = 'rgba(255,225,170,0.5)';
    for (let i = 0; i < 26; i++) {
      const a = i * 2.399 + g.time * 0.07;
      const r = ((i * 67) % 100) / 100 * radius * 0.8;
      const mx = sx + Math.cos(a) * r;
      const my = sy + Math.sin(a * 1.3) * r * 0.72 + Math.sin(g.time * 0.9 + i) * 5;
      ctx.globalAlpha = 0.14 + ((i * 37) % 10) / 60;
      ctx.beginPath(); ctx.arc(mx, my, 1.4, 0, 6.29); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawHeader() {
    const g = this.game, ctx = this.ctx;
    ctx.fillStyle = 'rgba(16,20,31,0.92)';
    roundRect(ctx, 16, 12, W - 32, 48, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(216,178,106,0.3)'; ctx.lineWidth = 1;
    roundRect(ctx, 16, 12, W - 32, 48, 10); ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8d9b0';
    ctx.font = 'bold 21px ' + FONT;
    ctx.fillText('LANTERNDEEP', 34, 43);
    ctx.fillStyle = '#9aa3b8';
    ctx.font = 'italic 14.5px ' + FONT;
    ctx.fillText(`Depth ${g.levelIndex + 1} of ${DEPTHS.length} — ${g.cfg.name}`, 232, 42);
    // Timer, centre stage: the run is timed.
    const t = Math.max(0, g.timeLeft);
    const mm = Math.floor(t / 60), ss = Math.floor(t % 60);
    const urgent = t <= 15 && g.state === 'playing';
    ctx.textAlign = 'center';
    ctx.fillStyle = urgent && Math.floor(g.time * 3) % 2 ? '#ff6b5e' : '#ffe9b0';
    ctx.font = 'bold 30px ' + FONT;
    ctx.fillText(`${mm}:${String(ss).padStart(2, '0')}`, W / 2 + 60, 46);
    ctx.fillStyle = '#9aa3b8';
    ctx.font = '12px ' + FONT;
    ctx.fillText('hourglass', W / 2 + 60, 24);
    // Score right.
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e8d9b0';
    ctx.font = 'bold 22px ' + FONT;
    ctx.fillText(String(g.score).padStart(6, '0'), W - 34, 43);
    ctx.fillStyle = '#9aa3b8';
    ctx.font = '12px ' + FONT;
    ctx.fillText('score', W - 34, 24);
  }

  drawSidebar() {
    const g = this.game, ctx = this.ctx;
    ctx.fillStyle = 'rgba(16,20,31,0.92)';
    roundRect(ctx, SIDE.x, SIDE.y, SIDE.w, SIDE.h, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(216,178,106,0.3)'; ctx.lineWidth = 1;
    roundRect(ctx, SIDE.x, SIDE.y, SIDE.w, SIDE.h, 12); ctx.stroke();
    const x = SIDE.x + 18;
    let y = SIDE.y + 30;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8d9b0';
    ctx.font = 'bold 15px ' + FONT;
    ctx.fillText('THE MAP SO FAR', x, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#7fd8b8';
    ctx.fillText(`${g.exploredPct}% charted`, SIDE.x + SIDE.w - 18, y);
    y += 12;
    y = this.drawMinimap(x, y, SIDE.w - 36) + 16;

    // Objective + compass.
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9aa3b8';
    ctx.font = '12px ' + FONT;
    ctx.fillText('OBJECTIVE', x, y);
    y += 21;
    ctx.fillStyle = '#f2e7c8';
    ctx.font = '16.5px ' + FONT;
    const objective = g.gateOpen
      ? 'Reach the open gate ✦'
      : `Find ${g.cfg.keys - g.keysGot} more brass key${g.cfg.keys - g.keysGot > 1 ? 's' : ''}`;
    ctx.fillText(objective, x, y);
    // Compass needle toward the objective.
    const target = this.objectiveCell();
    if (target) {
      const ang = Math.atan2(target.y + 0.5 - g.player.y, target.x + 0.5 - g.player.x);
      const dist = Math.round(Math.hypot(target.x - g.player.cellX, target.y - g.player.cellY));
      const cxp = SIDE.x + SIDE.w - 42, cyp = y - 6;
      ctx.strokeStyle = 'rgba(216,178,106,0.55)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(cxp, cyp, 17, 0, 6.29); ctx.stroke();
      ctx.fillStyle = '#f0c75e';
      ctx.save();
      ctx.translate(cxp, cyp); ctx.rotate(ang);
      ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-7, -4.6); ctx.lineTo(-3.4, 0); ctx.lineTo(-7, 4.6);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#9aa3b8';
      ctx.font = '11.5px ' + FONT;
      ctx.fillText(`${dist} paces`, cxp, cyp + 30);
      ctx.textAlign = 'left';
    }
    y += 46;

    // The counted run.
    const rows = [
      ['♥ Hearts', '♥'.repeat(Math.max(0, g.hearts)) + '♡'.repeat(Math.max(0, DIFFICULTIES[g.difficulty].hearts - g.hearts)), '#ff8a7a'],
      ['✦ Brass keys', `${g.keysGot} / ${g.cfg.keys}`, '#f0c75e'],
      ['◆ Gems', `${g.gemsGot} / ${g.gemsTotal}`, '#5ee8c8'],
      ['➤ Steps', String(g.steps), '#c8d2e8'],
      ['◷ Elapsed', `${Math.floor(g.elapsed / 60)}:${String(Math.floor(g.elapsed % 60)).padStart(2, '0')}`, '#c8d2e8'],
    ];
    for (const [label, value, color] of rows) {
      ctx.fillStyle = '#9aa3b8';
      ctx.font = '14.5px ' + FONT;
      ctx.fillText(label, x, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = color;
      ctx.font = 'bold 16px ' + FONT;
      ctx.fillText(value, SIDE.x + SIDE.w - 18, y);
      ctx.textAlign = 'left';
      y += 25;
    }
    y += 4;
    // Stamina.
    ctx.fillStyle = '#9aa3b8';
    ctx.font = '12px ' + FONT;
    ctx.fillText('DASH  (hold SHIFT)', x, y);
    y += 8;
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    roundRect(ctx, x, y, SIDE.w - 36, 9, 4.5); ctx.fill();
    ctx.fillStyle = g.player.stamina > 0.25 ? '#7fd8b8' : '#e0a458';
    roundRect(ctx, x, y, (SIDE.w - 36) * g.player.stamina, 9, 4.5); ctx.fill();
    y += 34;
    // Legend + controls.
    ctx.fillStyle = '#9aa3b8';
    ctx.font = '12px ' + FONT;
    ctx.fillText('LEGEND', x, y);
    y += 20;
    ctx.font = '13.5px ' + FONT;
    const legend = [
      ['#f0c75e', '✦  the way out (gate)'],
      ['#5ee8c8', '◆  gem  ·  +100'],
      ['#ffb35e', '♨  torch  ·  brighter lantern'],
      ['#8ad8e8', '⧗  hourglass  ·  +12s'],
      ['#ff6b5e', '●  warden  ·  do not be caught'],
    ];
    for (const [color, text] of legend) {
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
      y += 19;
    }
    y += 6;
    ctx.fillStyle = '#79839c';
    ctx.font = '12.5px ' + FONT;
    for (const line of ['WASD / arrows — walk', 'Click a corridor — chart a course', 'SHIFT — dash   P — pause   M — mute']) {
      ctx.fillText(line, x, y);
      y += 17;
    }
  }

  objectiveCell() {
    const g = this.game;
    if (g.gateOpen) return g.exit;
    let best = null, bestD = 1e9;
    for (const item of g.items) {
      if (item.kind !== 'key' || item.taken) continue;
      const d = Math.hypot(item.x - g.player.x, item.y - g.player.y);
      if (d < bestD) { bestD = d; best = { x: Math.floor(item.x), y: Math.floor(item.y) }; }
    }
    return best || g.exit;
  }

  drawMinimap(x, y, maxW) {
    const g = this.game, ctx = this.ctx;
    const scale = Math.min(maxW / g.maze.w, 168 / g.maze.h);
    const mw = g.maze.w * scale, mh = g.maze.h * scale;
    const ox = x + (maxW - mw) / 2;
    // Parchment.
    const grad = ctx.createLinearGradient(ox, y, ox, y + mh);
    grad.addColorStop(0, '#e9dcba'); grad.addColorStop(1, '#d9c69c');
    ctx.fillStyle = grad;
    roundRect(ctx, ox - 5, y - 5, mw + 10, mh + 10, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(120,90,40,0.6)'; ctx.lineWidth = 1;
    roundRect(ctx, ox - 5, y - 5, mw + 10, mh + 10, 6); ctx.stroke();
    // Explored corridors inked in; the rest stays blank parchment.
    for (let cy = 0; cy < g.maze.h; cy++) for (let cx = 0; cx < g.maze.w; cx++) {
      if (!g.explored[g.maze.idx(cx, cy)]) continue;
      ctx.fillStyle = 'rgba(146,116,66,0.34)';
      ctx.fillRect(ox + cx * scale, y + cy * scale, scale, scale);
    }
    ctx.strokeStyle = '#5d4a26';
    ctx.lineWidth = Math.max(1.1, scale * 0.16);
    ctx.beginPath();
    for (let cy = 0; cy < g.maze.h; cy++) for (let cx = 0; cx < g.maze.w; cx++) {
      if (!g.explored[g.maze.idx(cx, cy)]) continue;
      const w = g.maze.walls[g.maze.idx(cx, cy)];
      const px = ox + cx * scale, py = y + cy * scale;
      if (w & 1) { ctx.moveTo(px, py); ctx.lineTo(px + scale, py); }
      if (w & 8) { ctx.moveTo(px, py); ctx.lineTo(px, py + scale); }
      if (cx === g.maze.w - 1 && (w & 2)) { ctx.moveTo(px + scale, py); ctx.lineTo(px + scale, py + scale); }
      if (cy === g.maze.h - 1 && (w & 4)) { ctx.moveTo(px, py + scale); ctx.lineTo(px + scale, py + scale); }
    }
    ctx.stroke();
    const dot = (cx, cy, color, r) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(ox + (cx + 0.5) * scale, y + (cy + 0.5) * scale, r, 0, 6.29);
      ctx.fill();
    };
    for (const item of g.items) {
      if (item.taken) continue;
      const cx = Math.floor(item.x), cy = Math.floor(item.y);
      if (!g.explored[g.maze.idx(cx, cy)]) continue;
      if (item.kind === 'key') dot(cx, cy, '#b8860b', Math.max(2.4, scale * 0.3));
      else if (item.kind === 'gem') dot(cx, cy, '#128a6d', Math.max(1.6, scale * 0.2));
    }
    for (const w of g.wardens) {
      const cx = Math.floor(w.x), cy = Math.floor(w.y);
      if (g.explored[g.maze.idx(cx, cy)]) dot(cx, cy, '#c0392b', Math.max(2.4, scale * 0.3));
    }
    // Exit marker once charted (or once the gate opens and its bell rings).
    if (g.explored[g.maze.idx(g.exit.x, g.exit.y)] || g.gateOpen) {
      const ex = ox + (g.exit.x + 0.5) * scale, ey = y + (g.exit.y + 0.5) * scale;
      ctx.fillStyle = '#b8860b';
      ctx.save();
      ctx.translate(ex, ey); ctx.rotate(Math.PI / 4);
      const r = Math.max(3.4, scale * 0.42) * (1 + Math.sin(g.time * 4) * 0.14);
      ctx.fillRect(-r / 1.4, -r / 1.4, r * 1.42, r * 1.42);
      ctx.restore();
    }
    dot(g.start.x, g.start.y, '#7a5c2e', Math.max(2, scale * 0.24));
    // You are here.
    const px = ox + g.player.x * scale, py = y + g.player.y * scale;
    ctx.fillStyle = 'rgba(23,110,100,0.35)';
    ctx.beginPath(); ctx.arc(px, py, Math.max(6, scale * 0.75) * (1 + Math.sin(g.time * 4) * 0.18), 0, 6.29); ctx.fill();
    ctx.fillStyle = '#0f5a52';
    ctx.beginPath(); ctx.arc(px, py, Math.max(3, scale * 0.36), 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(px, py, Math.max(1.4, scale * 0.17), 0, 6.29); ctx.fill();
    return y + mh + 10;
  }

  drawMessage() {
    const g = this.game, ctx = this.ctx;
    const age = g.time - g.messageAt;
    if (!g.message || age > 5.2 || g.state === 'title') return;
    const alpha = age < 0.25 ? age / 0.25 : age > 4.4 ? Math.max(0, (5.2 - age) / 0.8) : 1;
    ctx.font = 'italic 17px ' + FONT;
    const w = ctx.measureText(g.message).width + 44;
    const x = VIEW.x + (VIEW.w - w) / 2, y = VIEW.y + VIEW.h - 52;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(10,13,20,0.82)';
    roundRect(ctx, x, y, w, 38, 19); ctx.fill();
    ctx.strokeStyle = 'rgba(216,178,106,0.45)'; ctx.lineWidth = 1;
    roundRect(ctx, x, y, w, 38, 19); ctx.stroke();
    ctx.fillStyle = '#f2e7c8';
    ctx.textAlign = 'center';
    ctx.fillText(g.message, VIEW.x + VIEW.w / 2, y + 25);
    ctx.globalAlpha = 1;
  }

  drawTitle() {
    const g = this.game, ctx = this.ctx;
    ctx.fillStyle = 'rgba(6,8,13,0.66)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f0c75e';
    ctx.font = '17px ' + FONT;
    ctx.fillText('✦  A  C A R T O G R A P H E R \' S  D E S C E N T  ✦', W / 2, 118);
    ctx.fillStyle = '#f6ecd2';
    ctx.font = 'bold 88px ' + FONT;
    ctx.shadowColor = 'rgba(255,180,90,0.45)';
    ctx.shadowBlur = 34;
    ctx.fillText('LANTERNDEEP', W / 2, 200);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#c8d2e8';
    ctx.font = 'italic 20px ' + FONT;
    ctx.fillText('Eight depths of living maze. One lantern, one half-drawn map, one hourglass.', W / 2, 240);
    ctx.font = '16.5px ' + FONT;
    ctx.fillStyle = '#9aa3b8';
    ctx.fillText('Find the brass keys, open the rune gate, and chart every corridor you dare —', W / 2, 272);
    ctx.fillText('but the wardens are listening, and the sand does not stop.', W / 2, 296);
    // Difficulty cards.
    const cardW = 300, gap = 26, totalW = cardW * 3 + gap * 2;
    let x = (W - totalW) / 2;
    const y = 336;
    this.titleCards = [];
    DIFFICULTIES.forEach((d, i) => {
      const selected = g.difficulty === i;
      ctx.fillStyle = selected ? 'rgba(46,80,74,0.92)' : 'rgba(18,23,36,0.92)';
      roundRect(ctx, x, y, cardW, 128, 14); ctx.fill();
      ctx.strokeStyle = selected ? '#f0c75e' : 'rgba(154,163,184,0.4)';
      ctx.lineWidth = selected ? 2.4 : 1.2;
      roundRect(ctx, x, y, cardW, 128, 14); ctx.stroke();
      ctx.fillStyle = selected ? '#ffe9b0' : '#e8d9b0';
      ctx.font = 'bold 25px ' + FONT;
      ctx.fillText(`${i + 1} · ${d.name}`, x + cardW / 2, y + 42);
      ctx.fillStyle = '#aeb8cc';
      ctx.font = '14.5px ' + FONT;
      wrapText(ctx, d.blurb, x + cardW / 2, y + 72, cardW - 44, 20);
      this.titleCards.push({ x, y, w: cardW, h: 128, index: i });
      x += cardW + gap;
    });
    ctx.fillStyle = '#f2e7c8';
    ctx.font = 'bold 21px ' + FONT;
    const blink = 0.65 + Math.sin(g.time * 3.4) * 0.35;
    ctx.globalAlpha = blink;
    ctx.fillText('Press ENTER to descend', W / 2, 530);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#79839c';
    ctx.font = '15px ' + FONT;
    ctx.fillText('WASD / arrows walk  ·  click a corridor to chart a course  ·  SHIFT dash  ·  P pause  ·  M mute', W / 2, 566);
    if (g.best.score) {
      ctx.fillStyle = '#9aa3b8';
      ctx.font = 'italic 15.5px ' + FONT;
      ctx.fillText(`Best descent so far: ${g.best.score} points, reaching depth ${g.best.depth}`, W / 2, 600);
    }
  }

  drawPanel(title, lines) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(6,8,13,0.62)';
    ctx.fillRect(0, 0, W, H);
    const w = 620, h = 110 + lines.length * 34;
    const x = (W - w) / 2, y = (H - h) / 2;
    ctx.fillStyle = 'rgba(18,23,36,0.97)';
    roundRect(ctx, x, y, w, h, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(216,178,106,0.55)'; ctx.lineWidth = 1.6;
    roundRect(ctx, x, y, w, h, 16); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f6ecd2';
    ctx.font = 'bold 40px ' + FONT;
    ctx.fillText(title, W / 2, y + 62);
    ctx.font = '18px ' + FONT;
    ctx.fillStyle = '#c8d2e8';
    lines.forEach((line, i) => ctx.fillText(line, W / 2, y + 112 + i * 34));
  }

  drawClear() {
    const g = this.game, c = g.lastClear;
    const stars = '★'.repeat(c.stars) + '☆'.repeat(3 - c.stars);
    this.drawPanel(`${g.cfg.name} — charted!`, [
      stars,
      `Time left ${Math.round(g.timeLeft)}s  ·  bonus +${c.timeBonus}`,
      `Map ${g.exploredPct}% charted  ·  bonus +${c.mapBonus}` +
        (c.gemBonus ? `  ·  every gem +${c.gemBonus}` : ''),
      `Gems ${g.gemsGot}/${g.gemsTotal}   Steps ${g.steps}   Score ${g.score}`,
      '',
      'ENTER — descend to the next depth',
    ]);
  }

  drawOver() {
    const g = this.game;
    this.drawPanel('The map ends here', [
      g.loseReason || 'The dark keeps its secrets.',
      '',
      `Reached depth ${g.levelIndex + 1} — ${g.cfg.name}`,
      `Score ${g.score}   Gems ${g.totalGems}   Steps ${g.totalSteps}`,
      g.best.score ? `Best descent: ${g.best.score} points` : '',
      'ENTER — try the descent again',
    ]);
  }

  drawCampaign() {
    const g = this.game;
    const mins = Math.floor(g.totalTime / 60), secs = Math.floor(g.totalTime % 60);
    this.drawPanel('✦ The Heart is charted ✦', [
      'Every depth mapped, every gate opened. The labyrinth',
      'has no more secrets from you, cartographer.',
      '',
      `Final score ${g.score}   Gems ${g.totalGems}   Steps ${g.totalSteps}`,
      `Total time ${mins}:${String(secs).padStart(2, '0')}`,
      '',
      'ENTER — descend into the Unmapped Deep (endless)',
      'ESC — return to the title',
    ]);
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((n & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}

function sparkle(ctx, x, y, r, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x - r, y); ctx.lineTo(x + r, y);
  ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
  ctx.stroke();
}

function wrapText(ctx, text, cx, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxW && line) {
      ctx.fillText(line, cx, y);
      y += lineH;
      line = word;
    } else line = trial;
  }
  if (line) ctx.fillText(line, cx, y);
}
