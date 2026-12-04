// The screenshot scenes behind ?shot=start|play|survey|station. Each one plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by a simple autopilot (point the nose at the goal, thrust when
// lined up, scan when close, jump a gate when the goal is another system),
// so the frame is what a short game really looks like and the same seed
// always gives the same frame.
import { STEP } from './config.js';
import { SCREEN_PLAY, SCREEN_STATION, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 26;
const SURVEY_SECONDS = 70;
const STATION_SECONDS = 40;
const SAMPLE = STEP;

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

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * start: the title over the home system. play: mid-flight toward a world,
 * scanning on the way. survey: the ringed gas giant Sable, scanned.
 * station: docked at Meridian with the shop open.
 */
export function stageShot(name, world) {
  world.reset();
  const idle = { turn: 0, thrust: 0, cruise: 0, scan: 0, jump: 0, dock: 0 };
  if (name !== 'play' && name !== 'survey' && name !== 'station') {
    for (let i = 0; i < START_SECONDS / SAMPLE; i += 1) world.step(SAMPLE, idle);
    return { screen: SCREEN_TITLE };
  }
  if (name === 'station') {
    for (let i = 0; i < STATION_SECONDS / SAMPLE; i += 1) {
      if (world.state.ship.docked) break;
      world.step(SAMPLE, pilot(world, { kind: 'dock' }));
    }
    return { screen: world.state.ship.docked ? SCREEN_STATION : SCREEN_PLAY };
  }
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
