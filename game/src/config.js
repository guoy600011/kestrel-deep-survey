// Kestrel — Deep Survey: every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size. The world itself
// is a 5600x3800 star chart the camera moves across.

export const FIELD = { width: 1280, height: 720 };
export const WORLD = { width: 5600, height: 3800 };

/** The simulation's fixed step, in seconds: 60 updates a second. */
export const STEP = 1 / 60;

export const SHIP = {
  radius: 14,
  turnRate: 3.6,
  accel: 280,
  accelPerEngine: 90,
  maxSpeed: 340,
  maxSpeedPerEngine: 95,
  cruiseMult: 1.55,
  damping: 0.55,
  hullMax: 100,
  fuelMax: 100,
  thrustBurn: 2.1,
  cruiseBurn: 4.4,
  cargoMax: 40,
  cargoPerHold: 40,
};

export const SCAN = {
  range: 170,
  rangePerScanner: 90,
  planetSeconds: 2.4,
  anomalySeconds: 3.2,
};

export const MINE = {
  range: 30,
  secondsPerUnit: 0.35,
};

export const PRICES = {
  ore: 12,
  ice: 8,
  xeno: 42,
  data: 25,
  fuelPerUnit: 1,
  repairPerPoint: 2,
  engine2: 400,
  engine3: 900,
  scanner2: 350,
  cargo2: 300,
  shield: 500,
};

export const START = { credits: 120, fuel: 100, hull: 100 };

export const COLORS = {
  space0: '#04060f',
  space1: '#0a1230',
  panel: 'rgba(8, 16, 38, 0.88)',
  panelEdge: '#2c4a7a',
  ink: '#dce8ff',
  dim: '#8fa3c8',
  amber: '#ffb454',
  cyan: '#5fe3e0',
  green: '#7fe08a',
  red: '#ff6b6b',
  gold: '#ffd76a',
};

/** The six systems, in gate-ring order. Each gate jumps to the next system. */
export const SYSTEMS = [
  { id: 'solace', name: 'Solace', star: 'G-type · amber', color: '#ffc46b', x: 900, y: 1900, home: true },
  { id: 'ember', name: 'Ember Reach', star: 'K-type · orange', color: '#ff9a5c', x: 2450, y: 850 },
  { id: 'pale', name: 'The Pale', star: 'M-type · red dwarf', color: '#ff7a6e', x: 4150, y: 1150 },
  { id: 'verdant', name: 'Verdant Deep', star: 'G-type · green-white', color: '#b8f0c0', x: 4650, y: 2800 },
  { id: 'hollow', name: 'Hollow Star', star: 'White dwarf · derelict', color: '#e8ecff', x: 2700, y: 3200 },
  { id: 'farlight', name: 'Farlight', star: 'Binary · blue-white', color: '#9ec8ff', x: 1150, y: 3300 },
];

/** Planets per system: name, kind, colour, orbit radius, size, resources, note. */
export const PLANETS = {
  solace: [
    { name: 'Theros', kind: 'Ice world', color: '#bfe3ff', orbit: 260, size: 34, ore: 6, ice: 42, xeno: 0, data: 0, note: 'Frozen seas, old impact craters under the ice.' },
    { name: 'Varkas', kind: 'Rocky world', color: '#c98f6a', orbit: 420, size: 28, ore: 38, ice: 4, xeno: 0, data: 0, note: 'Iron-rich ridges. Good ore, thin air.' },
  ],
  ember: [
    { name: 'Pyra', kind: 'Lava world', color: '#ff7a3c', orbit: 230, size: 30, ore: 26, ice: 0, xeno: 6, data: 0, note: 'Lava flows glow through the cracks. Hot, rich, rude.' },
    { name: 'Cindrel', kind: 'Ash moon', color: '#8d8a96', orbit: 330, size: 18, ore: 20, ice: 8, xeno: 0, data: 0, note: 'A grey moon dusted in volcanic ash.' },
    { name: 'Sable', kind: 'Gas giant', color: '#d8a45c', orbit: 480, size: 52, ore: 0, ice: 30, xeno: 0, data: 4, note: 'Banded clouds. Ice mining in the high winds.' },
  ],
  pale: [
    { name: 'Morrow', kind: 'Ice world', color: '#cfe8ff', orbit: 250, size: 30, ore: 8, ice: 44, xeno: 0, data: 0, note: 'Permafrost down to the core. Quiet and cold.' },
    { name: 'Gallow', kind: 'Rocky world', color: '#a89a8a', orbit: 380, size: 26, ore: 34, ice: 6, xeno: 2, data: 0, note: 'Cratered highlands, a few crystal seams.' },
    { name: 'Wisp', kind: 'Gas giant', color: '#9fb8d8', orbit: 500, size: 48, ore: 0, ice: 26, xeno: 0, data: 6, note: 'Pale bands. Old probe signals bounce off it.' },
  ],
  verdant: [
    { name: 'Tide', kind: 'Ocean world', color: '#3f9fd8', orbit: 270, size: 36, ore: 4, ice: 34, xeno: 0, data: 8, note: 'One ocean, no land. Something pings below.' },
    { name: 'Moss', kind: 'Garden moon', color: '#7fc98a', orbit: 390, size: 22, ore: 10, ice: 12, xeno: 4, data: 0, note: 'Green under a thin sky. First life signs out here.' },
    { name: 'Harrow', kind: 'Gas giant', color: '#c8b48a', orbit: 510, size: 54, ore: 0, ice: 28, xeno: 0, data: 6, note: 'Storm bands wider than moons.' },
  ],
  hollow: [
    { name: 'Ruin', kind: 'Derelict world', color: '#7a7f92', orbit: 260, size: 30, ore: 22, ice: 10, xeno: 8, data: 10, note: 'Dead cities, cold reactors. Who lived here?' },
    { name: 'Keel', kind: 'Rocky world', color: '#6a5f52', orbit: 400, size: 24, ore: 30, ice: 4, xeno: 4, data: 0, note: 'A shipyard moon, picked clean long ago.' },
  ],
  farlight: [
    { name: 'Prism', kind: 'Crystal world', color: '#c9a8ff', orbit: 280, size: 32, ore: 6, ice: 6, xeno: 40, data: 0, note: 'Crystal fields sing when the twin suns rise.' },
    { name: 'Drift', kind: 'Ice world', color: '#dceeff', orbit: 400, size: 26, ore: 6, ice: 36, xeno: 2, data: 0, note: 'Slow glaciers, bright under two suns.' },
    { name: 'Lantern', kind: 'Gas giant', color: '#ffd28a', orbit: 520, size: 50, ore: 0, ice: 24, xeno: 0, data: 8, note: 'Its rings catch both suns at once.' },
  ],
};

export const ANOMALY = {
  system: 'hollow',
  name: 'Vela-9 signal',
  note: 'The lost probe Vela-9, tumbling in the dark. Its recorder is intact.',
};
