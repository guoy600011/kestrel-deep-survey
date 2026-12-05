// The screenshot scenes behind ?shot=cover|play|survey|station (start still
// stages the title). Each one plays the real rules forward from a fresh
// world, steered by a simple autopilot (point the nose at the goal, thrust
// when lined up, scan when close, mine a glowing rock, jump a gate when the
// goal is another system, dock to trade), so the frame is what a real game
// really looks like: the cover is a late-game flight frame — hold loaded,
// log full, ringed giant in view — not the title screen. Particle spawns
// draw on Math.random in the world step, so staging swaps in a seeded
// source for its duration and the same seed always gives the same frame,
// byte for byte.
import { STEP } from './config.js';
import { SCREEN_PLAY, SCREEN_STATION, SCREEN_TITLE } from './render.js';
import { cargoTotal } from './world.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 26;
const SURVEY_SECONDS = 70;
const SAMPLE = STEP;

// Per-phase caps for the itinerary scenes. A phase that hits its cap hands
// over to the next one anyway; the caps only keep a stuck autopilot from
// staging forever.
const SCAN_CAP_SECONDS = 90;
const MINE_CAP_SECONDS = 75;
const DOCK_CAP_SECONDS = 60;
const APPROACH_CAP_SECONDS = 45;

/** Steer toward a point, scanning when a scannable world is in range. */
function pilot(world, goal) {
  const state = world.state;
  const ship = state.ship;
  const ctl = { turn: 0, thrust: 0, cruise: 0, scan: 0, jump: 0, dock: 0 };
  if (goal.kind === 'dock') {
    if (world.nearStation()) {
      ctl.dock = 1;
      return ctl;
    }
    const s = world.seekTo(state.station.x, state.station.y);
    ctl.turn = s.turn;
    ctl.thrust = s.thrust;
    return ctl;
  }
  if (goal.kind === 'planet') {
    const target = world.nearestUnscanned();
    if (!target) return ctl;
    const tx = target.kind === 'planet' ? target.planet.x : state.anomaly.x;
    const ty = target.kind === 'planet' ? target.planet.y : state.anomaly.y;
    const d = Math.hypot(tx - ship.x, ty - ship.y);
    if (target.dist < 120) {
      // In scan range: hold the beam, ease toward the world, stop close.
      ctl.scan = 1;
      const s = world.seekTo(tx, ty);
      ctl.turn = s.turn;
      ctl.thrust = target.dist > 90 ? s.thrust : 0;
      return ctl;
    }
    if (d > 700) ctl.cruise = 1;
    const s = world.seekTo(tx, ty);
    ctl.turn = s.turn;
    ctl.thrust = s.thrust;
    ctl.cruise = d > 700 && Math.abs(s.turn) < 0.3 ? 1 : 0;
    return ctl;
  }
  return ctl;
}

/** Fly the gate ring toward the system holding `planetName`, then scan it. */
function pilotToPlanet(world, planetName) {
  const state = world.state;
  const ship = state.ship;
  const ctl = { turn: 0, thrust: 0, cruise: 0, scan: 0, jump: 0, dock: 0 };
  let targetSystem = null;
  let targetPlanet = null;
  for (const s of state.systems) {
    for (const p of s.planets) {
      if (p.name === planetName) {
        targetSystem = s;
        targetPlanet = p;
      }
    }
  }
  if (!targetPlanet) return ctl;
  const here = world.currentSystem();
  if (here.id !== targetSystem.id) {
    const gate = here.gate;
    const d = Math.hypot(gate.x - ship.x, gate.y - ship.y);
    if (d < 120) {
      ctl.jump = 1;
      return ctl;
    }
    const s = world.seekTo(gate.x, gate.y);
    ctl.turn = s.turn;
    ctl.thrust = s.thrust;
    ctl.cruise = d > 500 ? 1 : 0;
    return ctl;
  }
  const d = Math.hypot(targetPlanet.x - ship.x, targetPlanet.y - ship.y);
  if (d - targetPlanet.size < 140) {
    ctl.scan = 1;
    const s = world.seekTo(targetPlanet.x, targetPlanet.y);
    ctl.turn = s.turn;
    ctl.thrust = d - targetPlanet.size > 100 ? s.thrust : 0;
    return ctl;
  }
  const s = world.seekTo(targetPlanet.x, targetPlanet.y);
  ctl.turn = s.turn;
  ctl.thrust = s.thrust;
  return ctl;
}

/** The system and planet object for a planet name, or null. */
function findPlanet(world, planetName) {
  for (const s of world.state.systems) {
    for (const p of s.planets) {
      if (p.name === planetName) return { system: s, planet: p };
    }
  }
  return null;
}

/**
 * Steer at the nearest mining node that still has units, then hold still
 * inside mining range while the hold fills. Nodes in the current system
 * win; only when it is mined out does the pilot look further afield.
 */
function pilotMine(world) {
  const ship = world.state.ship;
  const ctl = { turn: 0, thrust: 0, cruise: 0, scan: 0, jump: 0, dock: 0 };
  const here = world.currentSystem();
  let node = null;
  let nodeDist = Infinity;
  for (const s of world.state.systems) {
    for (const n of s.nodes) {
      if (n.amount <= 0) continue;
      const d = Math.hypot(n.x - ship.x, n.y - ship.y) - (s === here ? 4000 : 0);
      if (d < nodeDist) {
        nodeDist = d;
        node = n;
      }
    }
  }
  if (!node) return ctl;
  const dist = Math.hypot(node.x - ship.x, node.y - ship.y);
  const s = world.seekTo(node.x, node.y);
  ctl.turn = s.turn;
  // Mining runs on its own inside range; the pilot just parks on the rock.
  ctl.thrust = dist > 34 ? s.thrust : 0;
  ctl.cruise = dist > 600 && Math.abs(s.turn) < 0.3 ? 1 : 0;
  return ctl;
}

/** Step the world under `ctlFn` until `done` holds or the cap runs out. */
function runPhase(world, capSeconds, ctlFn, done) {
  const steps = Math.round(capSeconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    if (done()) return true;
    world.step(SAMPLE, ctlFn());
    if (world.state.over || world.state.won) return done();
  }
  return done();
}

/** Fly the gate ring to a named world and scan it. */
function scanPlanet(world, planetName) {
  const found = findPlanet(world, planetName);
  if (!found) return false;
  return runPhase(
    world,
    SCAN_CAP_SECONDS,
    () => pilotToPlanet(world, planetName),
    () => found.planet.scanned,
  );
}

/** Mine glowing rocks until the hold carries at least `target` units. */
function mineUntil(world, target) {
  return runPhase(
    world,
    MINE_CAP_SECONDS,
    () => pilotMine(world),
    () => cargoTotal(world.state.ship.cargo) >= target,
  );
}

/** Fly home and dock at Meridian Station. */
function dockAtStation(world) {
  return runPhase(
    world,
    DOCK_CAP_SECONDS,
    () => pilot(world, { kind: 'dock' }),
    () => world.state.ship.docked,
  );
}

/**
 * The cover framing: after the ringed giant is scanned, swing out to its
 * lower left and fly past it, freezing the frame the moment the planet
 * sits right of the ship, clear of the log and minimap panels, with the
 * engine lit. The planet drifts on its orbit, so both waypoints are
 * recomputed from its live position every step.
 */
function finalApproach(world, planetName) {
  const found = findPlanet(world, planetName);
  if (!found) return;
  const planet = found.planet;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let swingingOut = true;
    const framed = runPhase(
      world,
      APPROACH_CAP_SECONDS,
      () => {
        const ship = world.state.ship;
        const ctl = { turn: 0, thrust: 0, cruise: 0, scan: 0, jump: 0, dock: 0 };
        if (swingingOut) {
          const ax = planet.x - 430;
          const ay = planet.y + 60;
          if (Math.hypot(ax - ship.x, ay - ship.y) < 70) swingingOut = false;
          const s = world.seekTo(ax, ay);
          ctl.turn = s.turn;
          ctl.thrust = s.thrust;
          return ctl;
        }
        const s = world.seekTo(planet.x + 300, planet.y - 160);
        ctl.turn = s.turn;
        ctl.thrust = s.thrust;
        return ctl;
      },
      () => {
        if (swingingOut) return false;
        const ship = world.state.ship;
        const rx = planet.x - ship.x;
        const ry = planet.y - ship.y;
        const speed = Math.hypot(ship.vx, ship.vy);
        return rx >= 210 && rx <= 285 && ry >= -60 && ry <= 20 && ship.thrusting && speed > 140;
      },
    );
    if (framed) return;
  }
}

/**
 * Cover itinerary, all through the real rules: chart Solace, mine a load,
 * dock at Meridian to sell it and refuel, mine again so the hold is full
 * for the frame, then work the gate ring — Ember Reach charted, a scan in
 * The Pale, Tide and Moss in Verdant Deep — and finish flying past the
 * ringed giant Harrow with its scan still fresh in the log.
 */
function stageCover(world) {
  scanPlanet(world, 'Theros');
  scanPlanet(world, 'Varkas');
  mineUntil(world, 12);
  if (dockAtStation(world)) {
    world.sellAll();
    world.buy('fuel');
    world.state.ship.docked = false;
  }
  mineUntil(world, 16);
  scanPlanet(world, 'Pyra');
  scanPlanet(world, 'Cindrel');
  scanPlanet(world, 'Sable');
  scanPlanet(world, 'Morrow');
  scanPlanet(world, 'Tide');
  scanPlanet(world, 'Moss');
  scanPlanet(world, 'Harrow');
  finalApproach(world, 'Harrow');
  return { screen: SCREEN_PLAY };
}

/**
 * Station itinerary: chart the home worlds and mine a real load first, so
 * the shop frame shows a hold worth selling, fuel worth buying and survey
 * progress — then dock.
 */
function stageStation(world) {
  scanPlanet(world, 'Theros');
  scanPlanet(world, 'Varkas');
  mineUntil(world, 14);
  dockAtStation(world);
  return { screen: world.state.ship.docked ? SCREEN_STATION : SCREEN_PLAY };
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * cover: late-game flight past Harrow, hold loaded, log full. play:
 * mid-flight toward a world, scanning on the way. survey: the ringed gas
 * giant Sable, scanned. station: docked at Meridian with the shop open
 * and a mined load in the hold. Anything else: the title over Solace.
 */
export function stageShot(name, world) {
  // Exhaust, scan motes and mine sparks draw on Math.random inside the
  // world step; a seeded stand-in for the staging run makes every scene
  // render identically on every capture. Live play never comes through
  // here, so gameplay randomness is untouched.
  const liveRandom = Math.random;
  let a = 0x9e3779b9;
  Math.random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try {
    return stageScene(name, world);
  } finally {
    Math.random = liveRandom;
  }
}

function stageScene(name, world) {
  world.reset();
  const idle = { turn: 0, thrust: 0, cruise: 0, scan: 0, jump: 0, dock: 0 };
  if (name === 'cover') return stageCover(world);
  if (name !== 'play' && name !== 'survey' && name !== 'station') {
    for (let i = 0; i < START_SECONDS / SAMPLE; i += 1) world.step(SAMPLE, idle);
    return { screen: SCREEN_TITLE };
  }
  if (name === 'station') return stageStation(world);
  if (name === 'survey') {
    for (let i = 0; i < SURVEY_SECONDS / SAMPLE; i += 1) {
      const sable = world.state.systems.flatMap((s) => s.planets).find((p) => p.name === 'Sable');
      if (sable && sable.scanned) break;
      world.step(SAMPLE, pilotToPlanet(world, 'Sable'));
      if (world.state.over) break;
    }
    return { screen: SCREEN_PLAY };
  }
  for (let i = 0; i < PLAY_SECONDS / SAMPLE; i += 1) {
    world.step(SAMPLE, pilot(world, { kind: 'planet' }));
    if (world.state.over) break;
  }
  return { screen: SCREEN_PLAY };
}
