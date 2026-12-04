// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between six screens:
// title, play, paused, station, victory and game over.
//
// ?seed=N fixes the chart. ?shot=start|play|survey|station (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { FIELD, STEP, WORLD } from './config.js';
import {
  createWorld,
  EVENT_CHARTED,
  EVENT_DOCK,
  EVENT_HIT,
  EVENT_JUMP,
  EVENT_MINE,
  EVENT_OVER,
  EVENT_SCAN,
  EVENT_WIN,
} from './world.js';
import {
  ACTION_CONFIRM,
  ACTION_DOCK,
  ACTION_JUMP,
  ACTION_MUTE,
  ACTION_PAUSE,
  ACTION_UNDOCK,
  createInput,
} from './input.js';
import { createAudio } from './audio.js';
import {
  createRenderer,
  SCREEN_OVER,
  SCREEN_PAUSED,
  SCREEN_PLAY,
  SCREEN_STATION,
  SCREEN_TITLE,
  SCREEN_WIN,
} from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;
const IDLE = { turn: 0, thrust: 0, cruise: 0, scan: 0, jump: 0, dock: 0 };

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);
const audio = createAudio();

/** Camera in world coordinates for a screen, following the ship (title: the station). */
function cameraFor(screen) {
  const ship = world.state.ship;
  const focus = screen === SCREEN_TITLE ? world.state.station : ship;
  const x = Math.max(-200, Math.min(WORLD.width - FIELD.width + 200, focus.x - FIELD.width / 2));
  const y = Math.max(-200, Math.min(WORLD.height - FIELD.height + 200, focus.y - FIELD.height / 2));
  return { x, y };
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, { shopMsg: '', muted: false, target: null });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let shopMsg = '';
  let muted = false;
  let autopilot = null;
  let lastPing = 0;
  let last = performance.now();
  let accumulator = 0;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    autopilot = null;
    shopMsg = '';
    screen = SCREEN_PLAY;
    announce('Playing. Chart all six systems, find Vela-9, dock at Meridian Station.');
  }

  function endGame(won) {
    screen = won ? SCREEN_WIN : SCREEN_OVER;
    if (won) audio.win();
    announce(won ? 'Survey complete.' : 'Game over. The Kestrel is down.');
  }

  /** What the autopilot steers at: a planet, the station, a gate, or a point. */
  function pickTarget(wx, wy) {
    const state = world.state;
    for (const s of state.systems) {
      for (const p of s.planets) {
        if (Math.hypot(p.x - wx, p.y - wy) < p.size + 24) return { x: p.x, y: p.y, label: p.name, planet: p };
      }
      if (Math.hypot(s.gate.x - wx, s.gate.y - wy) < 34) return { x: s.gate.x, y: s.gate.y, label: `gate to ${s.gate.to}` };
    }
    if (Math.hypot(state.station.x - wx, state.station.y - wy) < 70) {
      return { x: state.station.x, y: state.station.y, label: state.station.name, station: true };
    }
    if (Math.hypot(state.anomaly.x - wx, state.anomaly.y - wy) < 34) {
      return { x: state.anomaly.x, y: state.anomaly.y, label: 'Vela-9 signal' };
    }
    return { x: wx, y: wy, label: 'waypoint' };
  }

  function stepPlay(dt) {
    const state = world.state;
    const ship = state.ship;
    const actions = input.takeActions();
    const click = input.takeClick();
    if (click) {
      const cam = cameraFor(SCREEN_PLAY);
      autopilot = pickTarget(click.x + cam.x, click.y + cam.y);
      audio.blip();
    }
    if (actions & ACTION_MUTE) {
      muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_PAUSE) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
      return;
    }
    // Any manual steering cancels the autopilot.
    if (input.turn() !== 0 || input.thrust() !== 0) autopilot = null;
    const ctl = { turn: 0, thrust: 0, cruise: 0, scan: 0, jump: 0, dock: 0 };
    if (autopilot) {
      const tx = autopilot.planet ? autopilot.planet.x : autopilot.x;
      const ty = autopilot.planet ? autopilot.planet.y : autopilot.y;
      const d = Math.hypot(tx - ship.x, ty - ship.y);
      if (autopilot.planet) {
        if (autopilot.planet.scanned) {
          autopilot = null;
        } else {
          const near = world.nearestScannable();
          if (near && near.kind === 'planet' && near.planet === autopilot.planet && near.dist < 120) {
            ctl.scan = 1;
            ctl.turn = world.seekTo(tx, ty).turn;
            ctl.thrust = near.dist > 90 ? world.seekTo(tx, ty).thrust : 0;
          } else {
            const s = world.seekTo(tx, ty);
            ctl.turn = s.turn;
            ctl.thrust = s.thrust;
            ctl.cruise = d > 600 ? 1 : 0;
          }
        }
      } else if (autopilot.station) {
        if (world.nearStation()) {
          ctl.dock = 1;
          autopilot = null;
        } else {
          const s = world.seekTo(tx, ty);
          ctl.turn = s.turn;
          ctl.thrust = s.thrust;
        }
      } else if (d < 70) {
        autopilot = null;
      } else {
        const s = world.seekTo(tx, ty);
        ctl.turn = s.turn;
        ctl.thrust = s.thrust;
        ctl.cruise = d > 600 ? 1 : 0;
      }
    } else {
      ctl.turn = input.turn();
      ctl.thrust = input.thrust();
      ctl.cruise = input.cruise();
    }
    if (input.scan()) ctl.scan = 1;
    if (actions & ACTION_JUMP) ctl.jump = 1;
    if (actions & ACTION_DOCK) ctl.dock = 1;
    if (input.brake()) {
      ctl.thrust = 0;
      ship.vx *= 0.94;
      ship.vy *= 0.94;
    }
    const events = world.step(dt, ctl);
    audio.setThrust(ship.thrusting && !ship.docked);
    if (events & EVENT_HIT) {
      audio.hit();
      announce(`Hull hit. Hull ${Math.round(ship.hull)}.`);
    }
    if (events & EVENT_MINE) audio.mine();
    if (events & EVENT_JUMP) {
      audio.jump();
      autopilot = null;
      announce(`Jumped to ${world.currentSystem().name}.`);
    }
    if (events & EVENT_SCAN) {
      audio.scanDone();
      const lastEntry = state.log[0];
      if (lastEntry) announce(lastEntry.text);
    }
    if (events & EVENT_CHARTED) announce(`${world.currentSystem().name} charted.`);
    if (state.scan.target && state.clock - lastPing > 0.35) {
      lastPing = state.clock;
      audio.scanPing(state.scan.progress);
    }
    if (events & EVENT_DOCK) {
      audio.dock();
      screen = SCREEN_STATION;
      shopMsg = '';
      announce('Docked at Meridian Station.');
    }
    if (events & EVENT_WIN) endGame(true);
    else if (events & EVENT_OVER) endGame(false);
  }

  function stepStation() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) muted = audio.toggleMute();
    const key = input.takeShopKey();
    if (key !== null) {
      const ids = ['sell', 'fuel', 'repair', 'engine2', 'engine3', 'scanner2', 'cargo2', 'shield'];
      const id = ids[key - 1];
      if (id) {
        const res = id === 'sell' ? world.sellAll() : world.buy(id);
        shopMsg = res.msg;
        if (res.ok) audio.buy();
        else audio.denied();
      }
    }
    if (actions & (ACTION_UNDOCK | ACTION_PAUSE | ACTION_CONFIRM)) {
      world.state.ship.docked = false;
      screen = SCREEN_PLAY;
      shopMsg = '';
      announce('Undocked. Fly safe.');
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    if (screen === SCREEN_TITLE) {
      world.step(STEP, IDLE);
      const actions = input.takeActions();
      if (actions & ACTION_CONFIRM) {
        audio.unlock();
        startGame();
      }
    } else if (screen === SCREEN_PLAY) {
      accumulator += dt;
      let guard = 0;
      while (accumulator >= STEP && screen === SCREEN_PLAY && guard < 12) {
        stepPlay(STEP);
        accumulator -= STEP;
        guard += 1;
      }
      if (screen !== SCREEN_PLAY) accumulator = 0;
    } else if (screen === SCREEN_STATION) {
      stepStation();
    } else if (screen === SCREEN_PAUSED) {
      const actions = input.takeActions();
      if (actions & (ACTION_PAUSE | ACTION_CONFIRM)) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    } else if (screen === SCREEN_OVER || screen === SCREEN_WIN) {
      const actions = input.takeActions();
      if (actions & ACTION_CONFIRM) startGame();
    }
    renderer.draw(world, screen, {
      shopMsg,
      muted,
      target: screen === SCREEN_PLAY && autopilot ? autopilot.label : null,
    });
  }

  // Leaving the tab pauses a running game rather than letting rocks hit unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Kestrel — Deep Survey. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
