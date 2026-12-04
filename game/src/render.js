// Kestrel — Deep Survey: everything on screen, drawn on one canvas.
// The world is drawn in world coordinates through a camera; the HUD, log,
// minimap and menus are drawn in screen coordinates on top. All animation
// phases read state.clock, so a staged screenshot frame is deterministic.

import { COLORS, FIELD, PRICES, SHIP, WORLD } from './config.js';
import { cargoTotal, cargoValue } from './world.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_STATION = 'station';
export const SCREEN_WIN = 'win';

const TAU = Math.PI * 2;
const SHOP_ROWS = [
  { key: '1', id: 'sell', label: 'Sell cargo', detail: (w) => `hold value ${cargoValue(w.state.ship.cargo)} cr` },
  { key: '2', id: 'fuel', label: 'Refuel', detail: (w) => `1 cr / unit · tanks ${Math.round(w.state.ship.fuel)}` },
  { key: '3', id: 'repair', label: 'Repair hull', detail: (w) => `2 cr / point · hull ${Math.round(w.state.ship.hull)}` },
  { key: '4', id: 'engine2', label: 'Engine Mk II', detail: (w) => (w.state.ship.upgrades.engine >= 2 ? 'FITTED' : `${PRICES.engine2} cr · +95 top speed`) },
  { key: '5', id: 'engine3', label: 'Engine Mk III', detail: (w) => (w.state.ship.upgrades.engine >= 3 ? 'FITTED' : `${PRICES.engine3} cr · fastest drive`) },
  { key: '6', id: 'scanner2', label: 'Scanner Mk II', detail: (w) => (w.state.ship.upgrades.scanner >= 2 ? 'FITTED' : `${PRICES.scanner2} cr · +90 scan range`) },
  { key: '7', id: 'cargo2', label: 'Hold extension', detail: (w) => (w.state.ship.upgrades.cargo >= 2 ? 'FITTED' : `${PRICES.cargo2} cr · +40 cargo`) },
  { key: '8', id: 'shield', label: 'Deflector shield', detail: (w) => (w.state.ship.upgrades.shield ? 'FITTED' : `${PRICES.shield} cr · rock hits halved`) },
];

function hashName(name) {
  let h = 2166136261;
  for (let i = 0; i < name.length; i += 1) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const nebulae = [];
  const nebRandom = createRandom(20261204);
  for (let i = 0; i < 9; i += 1) {
    nebulae.push({
      x: nebRandom.range(200, WORLD.width - 200),
      y: nebRandom.range(200, WORLD.height - 200),
      r: nebRandom.range(420, 780),
      color: nebRandom.pick(['#1b2f66', '#3a1b4d', '#123f3a', '#40261a', '#243a6e']),
    });
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = COLORS.panel;
    ctx.strokeStyle = COLORS.panelEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
  }

  function bar(x, y, w, h, frac, color, bg) {
    ctx.fillStyle = bg || 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 4);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, Math.max(0, w * Math.min(1, Math.max(0, frac))), h, 4);
    ctx.fill();
  }

  function text(str, x, y, size, color, weight, align) {
    ctx.font = `${weight || 400} ${size}px system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = color || COLORS.ink;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y);
  }

  function drawBackground(cam, state) {
    const g = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    g.addColorStop(0, COLORS.space0);
    g.addColorStop(1, COLORS.space1);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    for (const n of nebulae) {
      const sx = n.x - cam.x;
      const sy = n.y - cam.y;
      if (sx < -n.r || sx > FIELD.width + n.r || sy < -n.r || sy > FIELD.height + n.r) continue;
      const rg = ctx.createRadialGradient(sx, sy, 0, sx, sy, n.r);
      rg.addColorStop(0, n.color);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = rg;
      ctx.fillRect(sx - n.r, sy - n.r, n.r * 2, n.r * 2);
      ctx.globalAlpha = 1;
    }
    for (const s of state.stars) {
      const sx = s.x - cam.x * s.layer;
      const sy = s.y - cam.y * s.layer;
      const wrapX = ((sx % FIELD.width) + FIELD.width) % FIELD.width;
      const wrapY = ((sy % FIELD.height) + FIELD.height) % FIELD.height;
      ctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(state.clock * 0.7 + s.tw));
      ctx.fillStyle = '#cfe0ff';
      ctx.beginPath();
      ctx.arc(wrapX, wrapY, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawLanes(cam, state) {
    ctx.save();
    ctx.strokeStyle = 'rgba(95, 227, 224, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([10, 14]);
    ctx.beginPath();
    for (const s of state.systems) {
      const g = s.gate;
      ctx.moveTo(g.x - cam.x, g.y - cam.y);
      const dest = state.systems.find((q) => q.id === g.toId);
      ctx.lineTo(dest.gate.x - cam.x, dest.gate.y - cam.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawPlanet(cam, state, system, p) {
    const x = p.x - cam.x;
    const y = p.y - cam.y;
    if (x < -120 || x > FIELD.width + 120 || y < -120 || y > FIELD.height + 120) return;
    // Orbit ring.
    ctx.strokeStyle = 'rgba(160, 190, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(system.x - cam.x, system.y - cam.y, p.orbit, p.orbit * 0.92, 0, 0, TAU);
    ctx.stroke();
    // Atmosphere glow.
    const glow = ctx.createRadialGradient(x, y, p.size * 0.7, x, y, p.size * 1.7);
    glow.addColorStop(0, p.color + '44');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, p.size * 1.7, 0, TAU);
    ctx.fill();
    // Body.
    const body = ctx.createRadialGradient(x - p.size * 0.35, y - p.size * 0.4, p.size * 0.1, x, y, p.size);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.25, p.color);
    body.addColorStop(1, '#0a0d1a');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(x, y, p.size, 0, TAU);
    ctx.fill();
    // Craters, fixed per planet name.
    const h = hashName(p.name);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let i = 0; i < 4; i += 1) {
      const a = h * TAU + i * 1.7;
      const r = p.size * (0.14 + ((h * (i + 3)) % 0.12));
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * p.size * 0.45, y + Math.sin(a) * p.size * 0.45, r, 0, TAU);
      ctx.fill();
    }
    // Rings for gas giants.
    if (p.kind === 'Gas giant') {
      ctx.strokeStyle = 'rgba(230, 210, 160, 0.55)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(x, y, p.size * 1.8, p.size * 0.5, -0.35, 0, TAU);
      ctx.stroke();
    }
    // Label.
    text(p.name, x, y - p.size - 18, 13, COLORS.ink, 600, 'center');
    text(p.scanned ? '✓ charted' : p.kind, x, y - p.size - 4, 11, p.scanned ? COLORS.green : COLORS.dim, 400, 'center');
    if (p.scanned && p.revealed) {
      const bits = [];
      if (p.revealed.ore) bits.push(`${p.revealed.ore} ore`);
      if (p.revealed.ice) bits.push(`${p.revealed.ice} ice`);
      if (p.revealed.xeno) bits.push(`${p.revealed.xeno} xeno`);
      if (p.revealed.data) bits.push(`${p.revealed.data} data`);
      text(bits.join(' · '), x, y + p.size + 16, 11, COLORS.amber, 600, 'center');
    }
  }

  function drawSystem(cam, state, system) {
    const x = system.x - cam.x;
    const y = system.y - cam.y;
    if (x > -200 && x < FIELD.width + 200 && y > -200 && y < FIELD.height + 200) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 90);
      glow.addColorStop(0, system.color);
      glow.addColorStop(0.25, system.color + '66');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 90, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff8ea';
      ctx.beginPath();
      ctx.arc(x, y, 15 + Math.sin(state.clock * 0.8) * 1.2, 0, TAU);
      ctx.fill();
      text(system.name, x, y - 34, 16, COLORS.ink, 700, 'center');
      text(system.star, x, y - 18, 11, COLORS.dim, 400, 'center');
      if (system.charted) text('✓ CHARTED', x, y + 34, 11, COLORS.green, 700, 'center');
      // Gate.
      const g = system.gate;
      const gx = g.x - cam.x;
      const gy = g.y - cam.y;
      ctx.strokeStyle = COLORS.cyan;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(gx, gy, 16 + Math.sin(state.clock * 2) * 2, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = COLORS.cyan;
      ctx.beginPath();
      ctx.arc(gx, gy, 3, 0, TAU);
      ctx.fill();
      text(`GATE → ${g.to}`, gx, gy + 32, 11, COLORS.cyan, 600, 'center');
    }
    for (const p of system.planets) drawPlanet(cam, state, system, p);
  }

  function drawAsteroid(cam, a) {
    const x = a.x - cam.x;
    const y = a.y - cam.y;
    if (x < -40 || x > FIELD.width + 40 || y < -40 || y > FIELD.height + 40) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a.rot);
    ctx.fillStyle = '#5d5a6e';
    ctx.strokeStyle = '#8a86a0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const ang = (i / 8) * TAU;
      const r = a.radius * (0.75 + ((Math.sin(a.seed * 91 + i * 2.3) + 1) / 2) * 0.45);
      if (i === 0) ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
      else ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawNode(cam, state, n) {
    const x = n.x - cam.x;
    const y = n.y - cam.y;
    if (x < -30 || x > FIELD.width + 30 || y < -30 || y > FIELD.height + 30) return;
    if (n.amount <= 0) return;
    const color = n.kind === 'xeno' ? '#c9a8ff' : n.kind === 'ice' ? '#bfe3ff' : '#ffb454';
    const pulse = 1 + Math.sin(state.clock * 2 + n.seed * 20) * 0.12;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(n.seed * TAU);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 11);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    text(`${n.kind} ${n.amount}`, x, y + 24, 11, color, 600, 'center');
  }

  function drawStation(cam, state) {
    const st = state.station;
    const x = st.x - cam.x;
    const y = st.y - cam.y;
    if (x < -120 || x > FIELD.width + 120 || y < -120 || y > FIELD.height + 120) return;
    ctx.fillStyle = '#3a4a6e';
    ctx.strokeStyle = '#8fa3c8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 34, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#20294a';
    ctx.beginPath();
    ctx.arc(x, y, 20, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#5fe3e0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 46, state.clock * 0.4, state.clock * 0.4 + 1.2);
    ctx.stroke();
    ctx.fillStyle = '#ffb454';
    const blink = Math.sin(state.clock * 3) > 0;
    ctx.beginPath();
    ctx.arc(x - 34, y, blink ? 4 : 2.5, 0, TAU);
    ctx.arc(x + 34, y, blink ? 2.5 : 4, 0, TAU);
    ctx.fill();
    text(st.name, x, y - 56, 14, COLORS.ink, 700, 'center');
    text('dock · trade · refuel', x, y + 62, 11, COLORS.dim, 400, 'center');
  }

  function drawAnomaly(cam, state) {
    if (state.anomaly.scanned) return;
    const a = state.anomaly;
    const x = a.x - cam.x;
    const y = a.y - cam.y;
    if (x < -60 || x > FIELD.width + 60 || y < -60 || y > FIELD.height + 60) return;
    const pulse = 10 + Math.sin(state.clock * 3) * 3;
    ctx.strokeStyle = COLORS.gold;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - pulse);
    ctx.lineTo(x + pulse, y);
    ctx.lineTo(x, y + pulse);
    ctx.lineTo(x - pulse, y);
    ctx.closePath();
    ctx.stroke();
    text('?  Vela-9 signal', x, y - pulse - 12, 12, COLORS.gold, 700, 'center');
  }

  function drawShip(cam, state) {
    const ship = state.ship;
    const x = ship.x - cam.x;
    const y = ship.y - cam.y;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ship.angle);
    if (ship.thrusting) {
      const flick = 14 + Math.sin(state.clock * 40) * 6;
      const fg = ctx.createLinearGradient(-14, 0, -14 - flick, 0);
      fg.addColorStop(0, '#ffd76a');
      fg.addColorStop(1, 'rgba(255, 90, 40, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-12, -5);
      ctx.lineTo(-14 - flick, 0);
      ctx.lineTo(-12, 5);
      ctx.closePath();
      ctx.fill();
    }
    if (ship.upgrades.shield) {
      ctx.strokeStyle = `rgba(95, 227, 224, ${0.25 + 0.15 * Math.sin(state.clock * 2)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, TAU);
      ctx.stroke();
    }
    ctx.fillStyle = ship.invuln > 0 && Math.sin(state.clock * 20) > 0 ? '#8fa3c8' : '#e8ecff';
    ctx.strokeStyle = '#5fe3e0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-12, -11);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-12, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffb454';
    ctx.beginPath();
    ctx.arc(6, 0, 3.5, 0, TAU);
    ctx.fill();
    ctx.restore();
    for (const p of state.particles) {
      const px = p.x - cam.x;
      const py = p.y - cam.y;
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py, p.size, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Scan ring.
    const scan = state.scan;
    if (scan.target) {
      const tx = scan.target.kind === 'planet' ? scan.target.planet.x - cam.x : state.anomaly.x - cam.x;
      const ty = scan.target.kind === 'planet' ? scan.target.planet.y - cam.y : state.anomaly.y - cam.y;
      const r = scan.target.kind === 'planet' ? scan.target.planet.size + 22 : 34;
      ctx.strokeStyle = 'rgba(95, 227, 224, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tx, ty, r, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = COLORS.cyan;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(tx, ty, r, -Math.PI / 2, -Math.PI / 2 + TAU * scan.progress);
      ctx.stroke();
      const name = scan.target.kind === 'planet' ? scan.target.planet.name : 'Vela-9 signal';
      text(`SCANNING ${name} — ${Math.round(scan.progress * 100)}%`, tx, ty - r - 12, 13, COLORS.cyan, 700, 'center');
    }
  }

  function drawTopBar(state, system, screen) {
    const ship = state.ship;
    ctx.fillStyle = 'rgba(4, 8, 20, 0.82)';
    ctx.fillRect(0, 0, FIELD.width, 46);
    ctx.strokeStyle = COLORS.panelEdge;
    ctx.beginPath();
    ctx.moveTo(0, 46.5);
    ctx.lineTo(FIELD.width, 46.5);
    ctx.stroke();
    text('KESTREL', 16, 30, 20, COLORS.amber, 800);
    text('DEEP SURVEY', 108, 30, 12, COLORS.dim, 600);
    text(`◈ ${ship.credits} cr`, 250, 30, 16, COLORS.gold, 700);
    text('FUEL', 380, 30, 12, COLORS.dim, 600);
    bar(420, 19, 110, 12, ship.fuel / SHIP.fuelMax, ship.fuel < 25 ? COLORS.red : COLORS.cyan);
    text(`${Math.round(ship.fuel)}`, 536, 30, 12, COLORS.ink, 600);
    text('HULL', 580, 30, 12, COLORS.dim, 600);
    bar(620, 19, 110, 12, ship.hull / SHIP.hullMax, ship.hull < 30 ? COLORS.red : COLORS.green);
    text(`${Math.round(ship.hull)}`, 736, 30, 12, COLORS.ink, 600);
    const cargo = cargoTotal(ship.cargo);
    const cap = ship.upgrades.cargo >= 2 ? SHIP.cargoMax + 40 : SHIP.cargoMax;
    text(`CARGO ${cargo}/${cap}`, 800, 30, 13, COLORS.ink, 600);
    text(`ore ${ship.cargo.ore} · ice ${ship.cargo.ice} · xeno ${ship.cargo.xeno} · data ${ship.cargo.data}`, 800, 44, 10, COLORS.dim, 400);
    text(system.name, FIELD.width - 180, 30, 15, COLORS.ink, 700, 'right');
    text(`${state.systems.filter((s) => s.charted).length}/6 systems charted`, FIELD.width - 16, 30, 12, COLORS.dim, 400, 'right');
    if (screen === SCREEN_PLAY) text('M mute', FIELD.width - 16, 44, 10, COLORS.dim, 400, 'right');
  }

  function drawObjectives(state) {
    panel(16, 58, 250, 108);
    text('MISSION', 30, 80, 12, COLORS.amber, 700);
    const charted = state.systems.filter((s) => s.charted).length;
    text(`▸ Chart all systems — ${charted}/6`, 30, 100, 13, charted === 6 ? COLORS.green : COLORS.ink, 400);
    text(`▸ Scan worlds — ${state.scannedCount}/${state.planetsTotal}`, 30, 120, 13, state.scannedCount === state.planetsTotal ? COLORS.green : COLORS.ink, 400);
    text(`▸ Recover Vela-9 — ${state.velaFound ? 'done ✓' : 'lost in Hollow Star'}`, 30, 140, 13, state.velaFound ? COLORS.green : COLORS.ink, 400);
    text('▸ Dock at Meridian to finish', 30, 158, 13, COLORS.dim, 400);
  }

  function drawLog(state) {
    const w = 308;
    const x = FIELD.width - w - 16;
    panel(x, 58, w, 196);
    text('SHIP LOG', x + 14, 80, 12, COLORS.amber, 700);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 8, 86, w - 16, 160);
    ctx.clip();
    let y = 102;
    for (let i = 0; i < 6 && i < state.log.length; i += 1) {
      const entry = state.log[i];
      text(entry.t, x + 14, y, 11, COLORS.dim, 600);
      const words = entry.text.split(' ');
      let line = '';
      let ly = y;
      for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        ctx.font = '400 12px system-ui, sans-serif';
        if (ctx.measureText(test).width > w - 74 && line) {
          text(line, x + 62, ly, 12, COLORS.ink, 400);
          line = word;
          ly += 15;
        } else {
          line = test;
        }
      }
      if (line) text(line, x + 62, ly, 12, COLORS.ink, 400);
      y = ly + 22;
    }
    ctx.restore();
  }

  function drawMinimap(state) {
    const w = 230;
    const h = 156;
    const x = FIELD.width - w - 16;
    const y = FIELD.height - h - 16;
    panel(x, y, w, h);
    text('STAR CHART', x + 12, y + 18, 11, COLORS.amber, 700);
    const sx = (wx) => x + 12 + (wx / WORLD.width) * (w - 24);
    const sy = (wy) => y + 26 + (wy / WORLD.height) * (h - 40);
    ctx.strokeStyle = 'rgba(95, 227, 224, 0.25)';
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    for (let i = 0; i < state.systems.length; i += 1) {
      const a = state.systems[i];
      const b = state.systems[(i + 1) % state.systems.length];
      ctx.moveTo(sx(a.x), sy(a.y));
      ctx.lineTo(sx(b.x), sy(b.y));
    }
    ctx.stroke();
    ctx.setLineDash([]);
    for (const s of state.systems) {
      ctx.fillStyle = s.charted ? COLORS.green : s.color;
      ctx.beginPath();
      ctx.arc(sx(s.x), sy(s.y), s.charted ? 5 : 4, 0, TAU);
      ctx.fill();
      if (s.home) {
        ctx.strokeStyle = COLORS.amber;
        ctx.beginPath();
        ctx.arc(sx(s.x), sy(s.y), 8, 0, TAU);
        ctx.stroke();
      }
      ctx.font = '400 10px system-ui, sans-serif';
      const labelW = ctx.measureText(s.name).width;
      if (sx(s.x) + 7 + labelW > x + w - 6) {
        text(s.name, sx(s.x) - 7, sy(s.y) + 4, 10, COLORS.dim, 400, 'right');
      } else {
        text(s.name, sx(s.x) + 7, sy(s.y) + 4, 10, COLORS.dim, 400);
      }
    }
    const ship = state.ship;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(sx(ship.x) + 7, sy(ship.y));
    ctx.lineTo(sx(ship.x) - 5, sy(ship.y) - 5);
    ctx.lineTo(sx(ship.x) - 5, sy(ship.y) + 5);
    ctx.closePath();
    ctx.fill();
  }

  function drawPrompts(world, screen) {
    if (screen !== SCREEN_PLAY) return;
    const state = world.state;
    const hints = [];
    const target = world.nearestScannable();
    if (target && target.dist < 40) {
      const name = target.kind === 'planet' ? target.planet.name : 'Vela-9 signal';
      hints.push(`Hold E to scan ${name}`);
    } else if (target) {
      const name = target.kind === 'planet' ? target.planet.name : 'Vela-9 signal';
      hints.push(`Nearest unscanned: ${name} — click it to fly there`);
    }
    const gate = world.nearestGate();
    if (gate) hints.push(`Press J to jump the gate → ${gate.to}`);
    if (world.nearStation()) hints.push('Press F to dock at Meridian Station');
    hints.push('WASD / arrows fly · Shift cruise · click a planet to autopilot');
    const line = hints.join('   ·   ');
    ctx.font = '600 13px system-ui, sans-serif';
    const mw = ctx.measureText(line).width + 32;
    panel((FIELD.width - mw) / 2, FIELD.height - 40, mw, 28);
    text(line, FIELD.width / 2, FIELD.height - 21, 13, COLORS.ink, 600, 'center');
  }

  function drawTitle(world) {
    const state = world.state;
    ctx.fillStyle = 'rgba(3, 6, 16, 0.55)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    text('KESTREL', FIELD.width / 2, 210, 88, COLORS.amber, 800, 'center');
    text('D E E P   S U R V E Y', FIELD.width / 2, 250, 22, COLORS.cyan, 600, 'center');
    text('Six systems. Sixteen worlds. One lost probe. Chart them all — and come home.', FIELD.width / 2, 300, 17, COLORS.ink, 400, 'center');
    panel(FIELD.width / 2 - 260, 330, 520, 148);
    text('HOW TO FLY', FIELD.width / 2 - 240, 358, 12, COLORS.amber, 700);
    text('WASD / arrows — thrust and steer      Shift — cruise', FIELD.width / 2 - 240, 382, 14, COLORS.ink, 400);
    text('E (hold) — scan a world      F — dock      J — jump a gate', FIELD.width / 2 - 240, 406, 14, COLORS.ink, 400);
    text('Click a planet — autopilot flies you there', FIELD.width / 2 - 240, 430, 14, COLORS.ink, 400);
    text('Mine the glowing rocks · sell at Meridian · buy upgrades', FIELD.width / 2 - 240, 454, 14, COLORS.ink, 400);
    const blink = Math.sin(state.clock * 3) > -0.2;
    if (blink) text('—  PRESS SPACE TO LAUNCH  —', FIELD.width / 2, 540, 20, COLORS.gold, 700, 'center');
    text('M mute · P pause', FIELD.width / 2, 580, 12, COLORS.dim, 400, 'center');
  }

  function drawStationPanel(world, shopMsg) {
    const state = world.state;
    const ship = state.ship;
    ctx.fillStyle = 'rgba(3, 6, 16, 0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const w = 640;
    const h = 560;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    panel(x, y, w, h);
    text('MERIDIAN STATION', x + 28, y + 42, 24, COLORS.amber, 800);
    text(`Credits ${ship.credits} cr   ·   Fuel ${Math.round(ship.fuel)}/100   ·   Hull ${Math.round(ship.hull)}/100`, x + 28, y + 66, 14, COLORS.ink, 600);
    text(`Hold: ore ${ship.cargo.ore} · ice ${ship.cargo.ice} · xeno ${ship.cargo.xeno} · data ${ship.cargo.data}  (value ${cargoValue(ship.cargo)} cr)`, x + 28, y + 88, 13, COLORS.dim, 400);
    let ry = y + 116;
    for (const row of SHOP_ROWS) {
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(x + 20, ry, w - 40, 36);
      text(`[${row.key}]`, x + 32, ry + 24, 14, COLORS.cyan, 700);
      text(row.label, x + 72, ry + 24, 15, COLORS.ink, 600);
      text(row.detail(world), x + w - 32, ry + 24, 13, COLORS.dim, 400, 'right');
      ry += 42;
    }
    text(shopMsg || 'Press a number key to buy. U or Esc to undock.', x + 28, y + h - 52, 13, shopMsg ? COLORS.gold : COLORS.dim, 600);
    const done = state.scannedCount >= state.planetsTotal && state.velaFound;
    text(done ? '✓ Survey complete — dock here to finish the mission.' : `Survey: ${state.scannedCount}/${state.planetsTotal} worlds · Vela-9 ${state.velaFound ? 'recovered ✓' : 'still lost'}`, x + 28, y + h - 28, 13, done ? COLORS.green : COLORS.dim, 600);
  }

  function drawEnd(world, screen) {
    const state = world.state;
    const days = 1 + Math.floor(state.clock / 90);
    ctx.fillStyle = 'rgba(3, 6, 16, 0.78)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    if (screen === SCREEN_WIN) {
      text('SURVEY COMPLETE', FIELD.width / 2, 240, 64, COLORS.gold, 800, 'center');
      text('Every world charted. Vela-9 is home. The Kestrel did it.', FIELD.width / 2, 290, 19, COLORS.ink, 400, 'center');
    } else {
      text('KESTREL IS DOWN', FIELD.width / 2, 240, 64, COLORS.red, 800, 'center');
      text('The hull gave out. The chart keeps what you found.', FIELD.width / 2, 290, 19, COLORS.ink, 400, 'center');
    }
    panel(FIELD.width / 2 - 230, 330, 460, 150);
    text(`Worlds scanned   ${state.scannedCount} / ${state.planetsTotal}`, FIELD.width / 2 - 200, 364, 16, COLORS.ink, 400);
    text(`Systems charted   ${state.systems.filter((s) => s.charted).length} / 6`, FIELD.width / 2 - 200, 392, 16, COLORS.ink, 400);
    text(`Gate jumps   ${state.jumps}      ·      Mission days   ${days}`, FIELD.width / 2 - 200, 420, 16, COLORS.ink, 400);
    text(`Final balance   ${state.ship.credits} credits`, FIELD.width / 2 - 200, 448, 16, COLORS.gold, 600);
    const blink = Math.sin(state.clock * 3) > -0.2;
    if (blink) text('—  PRESS SPACE TO FLY AGAIN  —', FIELD.width / 2, 540, 18, COLORS.gold, 700, 'center');
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(3, 6, 16, 0.6)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    text('PAUSED', FIELD.width / 2, 340, 56, COLORS.ink, 800, 'center');
    text('Press P to keep flying', FIELD.width / 2, 390, 16, COLORS.dim, 400, 'center');
  }

  function draw(world, screen, opts) {
    const state = world.state;
    const ship = state.ship;
    const cam = { x: 0, y: 0 };
    if (screen === SCREEN_TITLE) {
      cam.x = state.station.x - FIELD.width / 2;
      cam.y = state.station.y - FIELD.height / 2;
    } else {
      cam.x = ship.x - FIELD.width / 2;
      cam.y = ship.y - FIELD.height / 2;
    }
    cam.x = Math.max(-200, Math.min(WORLD.width - FIELD.width + 200, cam.x));
    cam.y = Math.max(-200, Math.min(WORLD.height - FIELD.height + 200, cam.y));
    ctx.clearRect(0, 0, FIELD.width, FIELD.height);
    drawBackground(cam, state);
    drawLanes(cam, state);
    for (const s of state.systems) drawSystem(cam, state, s);
    for (const s of state.systems) {
      for (const a of s.asteroids) drawAsteroid(cam, a);
      for (const n of s.nodes) drawNode(cam, state, n);
    }
    drawStation(cam, state);
    drawAnomaly(cam, state);
    drawShip(cam, state);
    if (state.ship.flash > 0) {
      ctx.fillStyle = `rgba(190, 230, 255, ${Math.min(0.7, state.ship.flash)})`;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    }
    const system = world.currentSystem();
    drawTopBar(state, system, screen);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      drawObjectives(state);
      drawLog(state);
      drawMinimap(state);
      drawPrompts(world, screen);
    }
    if (screen === SCREEN_TITLE) drawTitle(world);
    if (screen === SCREEN_STATION) drawStationPanel(world, opts.shopMsg);
    if (screen === SCREEN_WIN || screen === SCREEN_OVER) drawEnd(world, screen);
    if (screen === SCREEN_PAUSED) drawPaused();
    if (opts.muted) text('🔇 muted', FIELD.width - 16, FIELD.height - 16, 12, COLORS.dim, 400, 'right');
    if (opts.target) {
      text(`Autopilot → ${opts.target}`, FIELD.width / 2, 66, 13, COLORS.cyan, 600, 'center');
    }
  }

  return { draw };
}
