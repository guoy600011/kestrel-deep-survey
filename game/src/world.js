// Kestrel — Deep Survey: the chart, the ship, and the rules.
// One fixed-step simulation: thrust and steering, scanning planets, mining
// rocks, docking at Meridian Station, jumping the gate ring, and the win
// condition (chart every planet, recover Vela-9, come home). Everything the
// renderer draws comes from here; nothing here touches the DOM.

import { ANOMALY, MINE, PLANETS, PRICES, SCAN, SHIP, START, SYSTEMS, WORLD } from './config.js';
import { createRandom } from './random.js';

export const EVENT_SCAN = 1;
export const EVENT_MINE = 2;
export const EVENT_HIT = 4;
export const EVENT_OVER = 8;
export const EVENT_WIN = 16;
export const EVENT_JUMP = 32;
export const EVENT_DOCK = 64;
export const EVENT_FUEL_LOW = 128;
export const EVENT_CHARTED = 256;

const TAU = Math.PI * 2;

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function cargoTotal(cargo) {
  return cargo.ore + cargo.ice + cargo.xeno + cargo.data;
}

export function cargoValue(cargo) {
  return cargo.ore * PRICES.ore + cargo.ice * PRICES.ice + cargo.xeno * PRICES.xeno + cargo.data * PRICES.data;
}

export function createWorld(seed) {
  const random = createRandom(seed);
  const state = {};

  function build() {
    const systems = SYSTEMS.map((s, i) => {
      const next = SYSTEMS[(i + 1) % SYSTEMS.length];
      const dx = next.x - s.x;
      const dy = next.y - s.y;
      const len = Math.hypot(dx, dy);
      const planets = (PLANETS[s.id] ?? []).map((p) => ({
        ...p,
        angle: random.range(0, TAU),
        speed: random.range(0.012, 0.025) * (p.orbit < 350 ? 1 : 0.7),
        x: 0,
        y: 0,
        scanned: false,
        revealed: null,
      }));
      const asteroids = [];
      for (let n = 0; n < 10; n += 1) {
        const a = random.range(0, TAU);
        const r = random.range(220, 720);
        asteroids.push({
          x: s.x + Math.cos(a) * r,
          y: s.y + Math.sin(a) * r * 0.9,
          vx: random.range(-9, 9),
          vy: random.range(-9, 9),
          radius: random.range(11, 26),
          rot: random.range(0, TAU),
          spin: random.range(-0.3, 0.3),
          seed: random.next(),
        });
      }
      const nodes = [];
      for (let n = 0; n < 5; n += 1) {
        const a = random.range(0, TAU);
        const r = random.range(160, 640);
        const roll = random.next();
        nodes.push({
          x: s.x + Math.cos(a) * r,
          y: s.y + Math.sin(a) * r * 0.9,
          kind: roll < 0.12 ? 'xeno' : roll < 0.55 ? 'ore' : 'ice',
          amount: random.int(6, 12),
          seed: random.next(),
        });
      }
      return {
        ...s,
        planets,
        asteroids,
        nodes,
        charted: false,
        gate: { x: s.x + (dx / len) * 560, y: s.y + (dy / len) * 560, to: next.name, toId: next.id },
      };
    });
    const home = systems[0];
    const station = { x: home.x + 210, y: home.y + 150, name: 'Meridian Station' };
    const anomaly = {
      x: systems[4].x - 300,
      y: systems[4].y + 260,
      name: ANOMALY.name,
      scanned: false,
    };
    const stars = [];
    for (let n = 0; n < 420; n += 1) {
      stars.push({
        x: random.range(0, WORLD.width),
        y: random.range(0, WORLD.height),
        r: random.range(0.6, 2.2),
        tw: random.range(0, TAU),
        layer: random.next() < 0.5 ? 0.35 : random.next() < 0.7 ? 0.6 : 1,
      });
    }
    Object.assign(state, {
      seed,
      systems,
      station,
      anomaly,
      stars,
      ship: {
        x: station.x + 60,
        y: station.y + 40,
        vx: 0,
        vy: 0,
        angle: -0.6,
        hull: START.hull,
        fuel: START.fuel,
        credits: START.credits,
        cargo: { ore: 0, ice: 0, xeno: 0, data: 0 },
        upgrades: { engine: 1, scanner: 1, cargo: 1, shield: false },
        docked: false,
        invuln: 0,
        flash: 0,
        jumpCd: 0,
        thrusting: false,
        cruising: false,
      },
      scan: { target: null, progress: 0 },
      mine: { target: null, timer: 0 },
      particles: [],
      log: [],
      clock: 0,
      scannedCount: 0,
      planetsTotal: systems.reduce((n, s) => n + s.planets.length, 0),
      velaFound: false,
      won: false,
      over: false,
      fuelWarned: false,
      jumps: 0,
    });
    for (const s of systems) placePlanets(s, 0);
    logLine(`Day 1 — Kestrel leaves ${station.name}. Chart all six systems, find Vela-9, come home.`);
  }

  function placePlanets(system, dt) {
    for (const p of system.planets) {
      p.angle += p.speed * dt;
      p.x = system.x + Math.cos(p.angle) * p.orbit;
      p.y = system.y + Math.sin(p.angle) * p.orbit * 0.92;
    }
  }

  function logLine(text) {
    const day = 1 + Math.floor(state.clock / 90);
    const mm = String(Math.floor(state.clock / 60) % 60).padStart(2, '0');
    const ss = String(Math.floor(state.clock) % 60).padStart(2, '0');
    state.log.unshift({ t: `D${day} ${mm}:${ss}`, text });
    if (state.log.length > 40) state.log.length = 40;
  }

  function currentSystem() {
    let best = state.systems[0];
    let bestD = Infinity;
    for (const s of state.systems) {
      const d = Math.hypot(state.ship.x - s.x, state.ship.y - s.y);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  function maxSpeed() {
    return SHIP.maxSpeed + (state.ship.upgrades.engine - 1) * SHIP.maxSpeedPerEngine;
  }

  function accel() {
    return SHIP.accel + (state.ship.upgrades.engine - 1) * SHIP.accelPerEngine;
  }

  function scanRange() {
    return SCAN.range + (state.ship.upgrades.scanner - 1) * SCAN.rangePerScanner;
  }

  function cargoMax() {
    return SHIP.cargoMax + (state.ship.upgrades.cargo - 1) * SHIP.cargoPerHold;
  }

  /** Nearest unscanned world at any distance (for the autopilot). */
  function nearestUnscanned() {
    const ship = state.ship;
    let best = null;
    let bestD = Infinity;
    for (const s of state.systems) {
      for (const p of s.planets) {
        if (p.scanned) continue;
        const d = Math.hypot(p.x - ship.x, p.y - ship.y) - p.size;
        if (d < bestD) {
          bestD = d;
          best = { kind: 'planet', system: s, planet: p, dist: d };
        }
      }
    }
    if (!state.anomaly.scanned) {
      const d = Math.hypot(state.anomaly.x - ship.x, state.anomaly.y - ship.y) - 10;
      if (d < bestD) best = { kind: 'anomaly', system: state.systems[4], dist: d };
    }
    return best;
  }

  /** Nearest unscanned world within scan range (for the scan lock). */
  function nearestScannable() {
    const target = nearestUnscanned();
    if (!target) return null;
    return target.dist < scanRange() ? target : null;
  }

  function nearestGate() {
    const ship = state.ship;
    let best = null;
    let bestD = 130;
    for (const s of state.systems) {
      const d = Math.hypot(s.gate.x - ship.x, s.gate.y - ship.y);
      if (d < bestD) {
        bestD = d;
        best = s.gate;
      }
    }
    return best;
  }

  function nearStation() {
    const ship = state.ship;
    const d = Math.hypot(state.station.x - ship.x, state.station.y - ship.y);
    return d < 120 && Math.hypot(ship.vx, ship.vy) < 90;
  }

  function finishScan(target) {
    if (target.kind === 'planet') {
      const p = target.planet;
      p.scanned = true;
      p.revealed = { ore: p.ore, ice: p.ice, xeno: p.xeno, data: p.data };
      state.scannedCount += 1;
      const finds = [];
      if (p.ore) finds.push(`${p.ore} ore`);
      if (p.ice) finds.push(`${p.ice} ice`);
      if (p.xeno) finds.push(`${p.xeno} xenocrystal`);
      if (p.data) finds.push(`${p.data} data`);
      logLine(`Scanned ${p.name} — ${p.kind}. ${p.note} Holds ${finds.join(', ') || 'nothing worth mining'}.`);
      const sys = target.system;
      if (sys.planets.every((q) => q.scanned)) {
        sys.charted = true;
        logLine(`${sys.name} fully charted. ${state.systems.filter((s) => s.charted).length} of 6 systems done.`);
        return EVENT_SCAN | EVENT_CHARTED;
      }
      return EVENT_SCAN;
    }
    state.anomaly.scanned = true;
    state.velaFound = true;
    if (cargoTotal(state.ship.cargo) + 6 <= cargoMax()) state.ship.cargo.data += 6;
    logLine(`Recovered Vela-9 — ${ANOMALY.note} Its recorder adds 6 data to the hold.`);
    return EVENT_SCAN;
  }

  function step(dt, ctl) {
    if (state.over || state.won) return 0;
    const ship = state.ship;
    let events = 0;
    state.clock += dt;
    if (ship.flash > 0) ship.flash -= dt;
    if (ship.invuln > 0) ship.invuln -= dt;
    if (ship.jumpCd > 0) ship.jumpCd -= dt;
    for (const s of state.systems) placePlanets(s, dt);
    for (const s of state.systems) {
      for (const a of s.asteroids) {
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.rot += a.spin * dt;
        if (a.x < s.x - 800) a.vx = Math.abs(a.vx);
        if (a.x > s.x + 800) a.vx = -Math.abs(a.vx);
        if (a.y < s.y - 700) a.vy = Math.abs(a.vy);
        if (a.y > s.y + 700) a.vy = -Math.abs(a.vy);
      }
    }

    if (ship.docked) {
      ship.vx = 0;
      ship.vy = 0;
      return 0;
    }

    // Steering and thrust.
    ship.angle += ctl.turn * SHIP.turnRate * dt;
    const wantThrust = ctl.thrust && ship.fuel > 0;
    ship.thrusting = !!wantThrust;
    ship.cruising = !!ctl.cruise && !!wantThrust;
    if (wantThrust) {
      const a = accel() * (ship.cruising ? SHIP.cruiseMult : 1);
      ship.vx += Math.cos(ship.angle) * a * dt;
      ship.vy += Math.sin(ship.angle) * a * dt;
      ship.fuel = Math.max(0, ship.fuel - (ship.cruising ? SHIP.cruiseBurn : SHIP.thrustBurn) * dt);
      if (ship.fuel <= 0 && !state.fuelWarned) {
        state.fuelWarned = true;
        logLine('Fuel empty. Solar trickle is feeding the tanks — fly gentle, or jump to a gate.');
        events |= EVENT_FUEL_LOW;
      }
      spawnExhaust(dt);
    } else {
      // Solar trickle: never hard-stranded, just slow.
      ship.fuel = Math.min(SHIP.fuelMax, ship.fuel + 0.8 * dt);
      if (ship.fuel > 5) state.fuelWarned = false;
    }
    const damp = Math.exp(-SHIP.damping * dt);
    ship.vx *= damp;
    ship.vy *= damp;
    const speed = Math.hypot(ship.vx, ship.vy);
    const cap = maxSpeed() * (ship.cruising ? SHIP.cruiseMult : 1);
    if (speed > cap) {
      ship.vx = (ship.vx / speed) * cap;
      ship.vy = (ship.vy / speed) * cap;
    }
    ship.x = clamp(ship.x + ship.vx * dt, 40, WORLD.width - 40);
    ship.y = clamp(ship.y + ship.vy * dt, 40, WORLD.height - 40);

    // Asteroid collisions.
    if (ship.invuln <= 0) {
      for (const s of state.systems) {
        for (const a of s.asteroids) {
          const d = Math.hypot(a.x - ship.x, a.y - ship.y);
          if (d < a.radius + SHIP.radius) {
            const dmg = ship.upgrades.shield ? 4 : 8;
            ship.hull -= dmg;
            ship.invuln = 1.2;
            ship.vx += ((ship.x - a.x) / (d || 1)) * 160;
            ship.vy += ((ship.y - a.y) / (d || 1)) * 160;
            logLine(`Hull hit on a rock — ${dmg} damage, hull ${Math.max(0, Math.round(ship.hull))}.`);
            events |= EVENT_HIT;
            if (ship.hull <= 0) {
              ship.hull = 0;
              state.over = true;
              logLine('Kestrel is wrecked. The survey ends here.');
              return events | EVENT_OVER;
            }
            break;
          }
        }
        if (events & EVENT_HIT) break;
      }
    }

    // Scanning: the lock holds while the pilot repositions, so a brief
    // drift out of the beam does not throw the progress away. The wrapper
    // object is rebuilt every step, so sameness is judged by the world
    // underneath it, never by object identity.
    const target = nearestScannable();
    const sameTarget = (a, b) => {
      if (!a || !b) return false;
      if (a.kind !== b.kind) return false;
      return a.kind === 'planet' ? a.planet === b.planet : true;
    };
    if (target && ctl.scan) {
      if (!sameTarget(state.scan.target, target)) {
        state.scan.target = target;
        state.scan.progress = 0;
      }
      const need = target.kind === 'anomaly' ? SCAN.anomalySeconds : SCAN.planetSeconds;
      state.scan.progress += dt / need;
      spawnScanMotes(target, dt);
      if (state.scan.progress >= 1) {
        events |= finishScan(target);
        state.scan.target = null;
        state.scan.progress = 0;
      }
    } else if (!target || !sameTarget(state.scan.target, target)) {
      state.scan.target = null;
      state.scan.progress = 0;
    }

    // Mining.
    let mined = false;
    for (const s of state.systems) {
      for (const n of s.nodes) {
        if (n.amount <= 0) continue;
        const d = Math.hypot(n.x - ship.x, n.y - ship.y);
        if (d < MINE.range + 14) {
          mined = true;
          if (state.mine.target !== n) {
            state.mine.target = n;
            state.mine.timer = 0;
          }
          state.mine.timer += dt;
          if (state.mine.timer >= MINE.secondsPerUnit) {
            state.mine.timer = 0;
            if (cargoTotal(ship.cargo) < cargoMax()) {
              ship.cargo[n.kind] += 1;
              n.amount -= 1;
              spawnMineSparks(n);
              events |= EVENT_MINE;
              if (n.amount <= 0) logLine(`Rock mined out — ${n.kind} aboard. Hold: ${cargoTotal(ship.cargo)}/${cargoMax()}.`);
            } else {
              logLine('Cargo hold is full. Sell at Meridian Station.');
              state.mine.target = null;
            }
          }
          break;
        }
      }
      if (mined) break;
    }
    if (!mined) state.mine.target = null;

    // Jump gates: a short cooldown after each jump, so one press is one jump.
    const gate = nearestGate();
    if (gate && ctl.jump && ship.jumpCd <= 0) {
      const dest = state.systems.find((s) => s.id === gate.toId);
      ship.x = dest.gate.x;
      ship.y = dest.gate.y;
      ship.vx = 0;
      ship.vy = 0;
      ship.fuel = Math.max(0, ship.fuel - 5);
      ship.flash = 0.5;
      ship.jumpCd = 2;
      state.jumps += 1;
      logLine(`Jumped the gate to ${dest.name}.`);
      events |= EVENT_JUMP;
    }

    // Docking.
    if (nearStation() && ctl.dock) {
      ship.docked = true;
      ship.vx = 0;
      ship.vy = 0;
      logLine(`Docked at ${state.station.name}.`);
      events |= EVENT_DOCK;
      if (state.scannedCount >= state.planetsTotal && state.velaFound && !state.won) {
        state.won = true;
        logLine(`Survey complete — all ${state.planetsTotal} worlds charted, Vela-9 home. Kestrel did it.`);
        events |= EVENT_WIN;
      }
    }

    updateParticles(dt);
    return events;
  }

  function spawnExhaust(dt) {
    const ship = state.ship;
    const back = ship.angle + Math.PI;
    state.particles.push({
      x: ship.x + Math.cos(back) * 16,
      y: ship.y + Math.sin(back) * 16,
      vx: Math.cos(back) * 90 + (Math.random() - 0.5) * 40,
      vy: Math.sin(back) * 90 + (Math.random() - 0.5) * 40,
      life: 0.4,
      max: 0.4,
      size: 3,
      color: '#ffb454',
    });
    if (state.particles.length > 240) state.particles.splice(0, state.particles.length - 240);
  }

  function spawnScanMotes(target, dt) {
    const tx = target.kind === 'planet' ? target.planet.x : state.anomaly.x;
    const ty = target.kind === 'planet' ? target.planet.y : state.anomaly.y;
    if (Math.random() < dt * 20) {
      const a = Math.random() * TAU;
      state.particles.push({
        x: tx + Math.cos(a) * 60,
        y: ty + Math.sin(a) * 60,
        vx: -Math.cos(a) * 40,
        vy: -Math.sin(a) * 40,
        life: 0.7,
        max: 0.7,
        size: 2,
        color: '#5fe3e0',
      });
    }
  }

  function spawnMineSparks(node) {
    for (let i = 0; i < 6; i += 1) {
      const a = Math.random() * TAU;
      state.particles.push({
        x: node.x,
        y: node.y,
        vx: Math.cos(a) * 70,
        vy: Math.sin(a) * 70,
        life: 0.5,
        max: 0.5,
        size: 2.5,
        color: '#ffd76a',
      });
    }
  }

  function updateParticles(dt) {
    const list = state.particles;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const p = list[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) list.splice(i, 1);
    }
  }

  /** Steer toward a point: returns { turn, thrust } for the autopilot. */
  function seekTo(x, y) {
    const ship = state.ship;
    const want = Math.atan2(y - ship.y, x - ship.x);
    const diff = angleDiff(want, ship.angle);
    const dist = Math.hypot(x - ship.x, y - ship.y);
    const speed = Math.hypot(ship.vx, ship.vy);
    const turn = diff > 0.15 ? 1 : diff < -0.15 ? -1 : diff / 0.15;
    let thrust = 0;
    if (Math.abs(diff) < 0.6) thrust = 1;
    if (dist < 90 && speed > 120) thrust = 0;
    if (dist < 40) thrust = 0;
    return { turn, thrust };
  }

  function sellAll() {
    const value = cargoValue(state.ship.cargo);
    if (value <= 0) return { ok: false, msg: 'Hold is empty — nothing to sell.' };
    state.ship.cargo = { ore: 0, ice: 0, xeno: 0, data: 0 };
    state.ship.credits += value;
    logLine(`Sold the hold for ${value} credits. Balance ${state.ship.credits}.`);
    return { ok: true, msg: `Sold cargo for ${value} credits.` };
  }

  function buy(kind) {
    const ship = state.ship;
    const u = ship.upgrades;
    const fail = (msg) => ({ ok: false, msg });
    const pay = (cost) => {
      if (ship.credits < cost) return fail(`Need ${cost} credits — you have ${ship.credits}.`);
      ship.credits -= cost;
      return null;
    };
    if (kind === 'fuel') {
      const need = Math.ceil(SHIP.fuelMax - ship.fuel);
      if (need <= 0) return fail('Tanks already full.');
      const afford = Math.floor(ship.credits / PRICES.fuelPerUnit);
      const units = Math.min(need, afford);
      if (units <= 0) return fail('Not enough credits for fuel.');
      ship.credits -= units * PRICES.fuelPerUnit;
      ship.fuel = Math.min(SHIP.fuelMax, ship.fuel + units);
      logLine(`Refuelled ${units} units — tanks at ${Math.round(ship.fuel)}.`);
      return { ok: true, msg: `Fuel +${units}.` };
    }
    if (kind === 'repair') {
      const need = Math.ceil(SHIP.hullMax - ship.hull);
      if (need <= 0) return fail('Hull already at 100.');
      const afford = Math.floor(ship.credits / PRICES.repairPerPoint);
      const points = Math.min(need, afford);
      if (points <= 0) return fail('Not enough credits for repairs.');
      ship.credits -= points * PRICES.repairPerPoint;
      ship.hull = Math.min(SHIP.hullMax, ship.hull + points);
      logLine(`Hull patched +${points} — at ${Math.round(ship.hull)}.`);
      return { ok: true, msg: `Hull +${points}.` };
    }
    if (kind === 'engine2') {
      if (u.engine >= 2) return fail('Engine Mk II already fitted.');
      const err = pay(PRICES.engine2);
      if (err) return err;
      u.engine = 2;
      logLine('Engine Mk II fitted — faster, hotter.');
      return { ok: true, msg: 'Engine Mk II fitted.' };
    }
    if (kind === 'engine3') {
      if (u.engine < 2) return fail('Fit Engine Mk II first.');
      if (u.engine >= 3) return fail('Engine Mk III already fitted.');
      const err = pay(PRICES.engine3);
      if (err) return err;
      u.engine = 3;
      logLine('Engine Mk III fitted — the fastest drive in the chart.');
      return { ok: true, msg: 'Engine Mk III fitted.' };
    }
    if (kind === 'scanner2') {
      if (u.scanner >= 2) return fail('Scanner Mk II already fitted.');
      const err = pay(PRICES.scanner2);
      if (err) return err;
      u.scanner = 2;
      logLine('Scanner Mk II fitted — longer reach.');
      return { ok: true, msg: 'Scanner Mk II fitted.' };
    }
    if (kind === 'cargo2') {
      if (u.cargo >= 2) return fail('Hold extension already fitted.');
      const err = pay(PRICES.cargo2);
      if (err) return err;
      u.cargo = 2;
      logLine('Hold extension fitted — room for 40 more units.');
      return { ok: true, msg: 'Hold extension fitted.' };
    }
    if (kind === 'shield') {
      if (u.shield) return fail('Shield already fitted.');
      const err = pay(PRICES.shield);
      if (err) return err;
      u.shield = true;
      logLine('Deflector shield fitted — rock hits hurt half as much.');
      return { ok: true, msg: 'Shield fitted.' };
    }
    return fail('Nothing by that name in the shop.');
  }

  function dockNow() {
    const ship = state.ship;
    ship.x = state.station.x + 60;
    ship.y = state.station.y + 40;
    ship.vx = 0;
    ship.vy = 0;
    ship.docked = true;
  }

  build();

  return {
    state,
    reset() {
      build();
    },
    step,
    seekTo,
    sellAll,
    buy,
    dockNow,
    currentSystem,
    nearestScannable,
    nearestUnscanned,
    nearestGate,
    nearStation,
    maxSpeed,
    scanRange,
    cargoMax,
    logLine,
  };
}
