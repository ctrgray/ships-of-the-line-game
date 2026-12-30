'use strict';
// Ships of the Line: the rules, the world's layout, the controls and the dials. audio.js makes the sound, gfx.js and scene.js draw the world.

// ---- tuning: tweak these to change the feel ----
const MAX_HP = 100;
const DMG_ISLAND = 10, DMG_ROCK = 25, DMG_CANNON = 34;   // health you lose per hit (34 = sunk by the third cannonball)
const ENEMY_HP = 50, PLAYER_SHOT_DMG = 50;               // one good shot sinks an enemy
const PACE = 0.88;                  // speed of the whole battle: ships, shot, reloading and dangers (1 = the original pace)
const SHIP_SPEED = 80;              // top speed ahead (world units/s; a ship is ~50 long)
const REVERSE_SPEED = -25;          // top speed astern
const ACCEL = 85;                   // how fast the ship gets up to the speed the stick asks for
const COAST = 0.4, BRAKE = 40;      // easing off: the share of her extra speed a ship sheds each second; pulling the wheel back brakes this hard (units/s²)
const TURN_RATE = 1.0;              // rad/s at full speed (about a third of that when stopped)
const BALL_SPEED = 300;             // muzzle speed
const GRAVITY = 180;                // cannonball drop; max range = BALL_SPEED^2 / GRAVITY = 500 at 45 deg
const MIN_ELEV = 3, MAX_ELEV = 45;  // cannon elevation range, degrees
const RELOAD = 1.4;                 // seconds between your shots
const INVULN = 1.0;                 // seconds of safety after you take damage
const BUMP_SPEED = 110, BUMP_GRACE = 2.5;   // knock-back off islands, rocks and banks; seconds before the same kind of scrape costs hp again
const ENEMY_RELOAD_MIN = 8, ENEMY_RELOAD_MAX = 12;
const ENEMY_FIRST_SHOT = 10;        // seconds of peace at the start
const ENEMY_RANGE = 0.9;            // enemies open fire inside this fraction of max range
const AIM_ERR_AZ = 0.08, AIM_ERR_RANGE = 0.13;    // enemy aim error (radians / fraction of range) on top of (1 - acc) * 0.2 and * 0.3
const ENEMIES = [                   // acc: 1 = perfect aim and lead, 0 = wild; each level takes the first N and adds its bonus
  { name: 'Crimson', sail: '#d8463f', hull: '#5b2a20', acc: 0.65, speed: 50 },
  { name: 'Gold',    sail: '#f3bc3a', hull: '#4d3721', acc: 0.45, speed: 56 },
  { name: 'Black',   sail: '#2c2c33', hull: '#1c1c22', acc: 0.25, speed: 62 },
  { name: 'Navy',    sail: '#3d6fd6', hull: '#1f2a44', acc: 0.55, speed: 54 },
  { name: 'Emerald', sail: '#3aa55a', hull: '#22382a', acc: 0.35, speed: 60 },
  { name: 'Violet',  sail: '#9257d6', hull: '#2e2240', acc: 0.50, speed: 57 },
  { name: 'Orange',  sail: '#f08a32', hull: '#4a2c1a', acc: 0.40, speed: 59 },
];
const WORLD_R = 1600;               // radius of the open sea; a level can set its own worldR
const FLAGS = [['#ae1c28', '#ffffff', '#21468b'], ['#f08a32', '#ffffff', '#21468b'], ['#c8102e', '#f3bc3a', '#c8102e']];   // Dutch, the Prince's flag, Spanish
const BATTERY_HP = 100, BATTERY_Z = 16;            // two of your shots silence a battery; how high its gun sits
const DMG_BANK = 10, DMG_LIGHTNING = 20, DMG_CROC = 15;
const LIGHTNING_R = 45, LIGHTNING_WARN = 2.3;      // strike radius; seconds of glowing warning before it hits
const LIGHTNING_MIN = 9, LIGHTNING_MAX = 14;      // seconds between strikes aimed at you
const CROC_FIRST = 16, CROC_MIN = 20, CROC_MAX = 30, CROC_LURK = 3.4;   // seconds to the first crocodile; between crocodiles; that one stalks before it lunges
const CROC_LOCK = 1.2, CROC_REACH = 150;           // it picks its spot this long before lunging, so turning or slowing dodges it; how far it can leap
const RIVER_N = 180, RIVER_HALF = 185;              // river centreline points; half the river's width
const BOSS = { name: 'Redoutable', sail: '#8c1c2c', hull: '#2a1a14', flag: '#1d3f8f', acc: 0.7, speed: 46, sc: 2.5, bw: 2.5, turn: 0.5 };   // sc = length and height, bw = beam
const BOSS_HP = 500, BOSS_SHOT_DMG = 34;            // 15 side hits sink her (deck hits count double)
const BOSS_RELOAD_MIN = 6, BOSS_RELOAD_MAX = 8, BOSS_SALVO_GAP = 0.6;   // seconds between broadsides; between her two guns
const ROGUE_MIN = 9, ROGUE_MAX = 14, ROGUE_SPEED = 150, ROGUE_PUSH = 95;  // big waves on the open ocean: how often, how fast, how hard they shove
const DMG_WAVE = 20, WAVE_SAFE = 45;  // a big wave caught side-on costs this; bow or stern within this many degrees of it rides over safely
const WIND_DRIFT = 7, WIND_BALL = 11;   // at full strength: how fast ships are blown downwind (units/s); the sideways pull on a cannonball in flight (units/s²)
const SAIL_MIN = 0.45;               // the slowest a ship sails, as a fraction of top speed, pointing straight into a gale
// wind = strength (0 calm .. 1 gale), veer = how far it swings round over a minute or so (radians)
const LEVELS = [
  { name: 'Caribbean', emoji: '🏝️', enemies: 3, acc: 0, speed: 1, islands: 14, rocks: 18, wind: 0.1, veer: 0.2,
    sky: ['#5fb4e6', '#d7f0fb'], sea: ['#3fa6c8', '#1f86b0', '#0d5f8c'], haze: '215,240,251', sun: true,
    sand: '#f1dca3', wet: '#cdb47a', grass: '#6dbb57', edge: '#4f9443', palms: true, rock: ['#646b62', '#5a6158', '#8b8d94'] },
  { name: 'North Sea', emoji: '⛈️', enemies: 4, acc: 0.1, speed: 1.15, worldR: 2100, islands: 10, rocks: 20, jagged: true, rain: true, lightning: true, cliffs: true, wind: 0.2, veer: 0.4,
    sky: ['#3a434c', '#7b858c'], sea: ['#5b6f78', '#3c525c', '#1f3039'], haze: '125,135,142', wave: 1.4,
    sand: '#8d877b', wet: '#6c675d', grass: '#5d7351', edge: '#46593c', palms: false, rock: ['#4d524f', '#454a47', '#6e7174'] },
  { name: 'Nile', emoji: '🐊', enemies: 5, acc: 0.15, speed: 1.2, islands: 0, rocks: 6, river: true, crocs: true, wind: 0.27, veer: 0.5,
    sky: ['#79b4dc', '#f4e7c8'], sea: ['#4a9a98', '#357f80', '#215e62'], haze: '242,228,198', sun: true, ground: '#dcbc80',
    verge: '#7e9a45', bank: '#8f7a52', foam: '230,248,240', rock: ['#8a7552', '#7d6a4a', '#b39a70'] },
  { name: 'Spice Islands', emoji: '🏰', enemies: 3, strait: true, worldR: 1800, acc: 0.15, speed: 1.15, islands: 5, rocks: 8, palms: true, coconuts: true, flags: true, wind: 0.35, veer: 0.6,
    sky: ['#58b0e3', '#e2f4f7'], sea: ['#37b4c4', '#1a8fae', '#0b6288'], haze: '222,243,247', sun: true,
    sand: '#efd9a0', wet: '#c9ae74', grass: '#5fae4a', edge: '#468a3a', rock: ['#646b62', '#5a6158', '#8b8d94'] },
  { name: 'Open Ocean', emoji: '☠️', enemies: 1, boss: true, acc: 0, speed: 1, worldR: 1800, islands: 0, rocks: 0,
    sky: ['#3f74ad', '#c3d9ea'], sea: ['#2b6c9a', '#174d78', '#09304e'], haze: '190,214,232', sun: true, wave: 2.2, swell: 3.2, sway: 1.2, rogue: true, wind: 0.45, veer: 0.8,   // swell = how hard ships rock, sway = how much your aim wanders
    rock: ['#5a6068', '#50565e', '#80868e'] },
];
const ROLL = 0.12, PITCH = 0.045;     // how far ships rock side to side and fore and aft (radians)
const CAM_BACK = 150, CAM_UP = 72, CAM_SIDE = 16, CAM_PITCH = 0.22;
const CAM_LEAD = 0.85;              // radians the camera swings ahead into a full-lock turn
const AIM_WARN = 1.6;               // seconds before an enemy fires that her guns start to glow (a warning only: it doesn't change when she fires)
const WAKE_LIFE = 5.5, SINK_TIME = 7.5;   // seconds a ship's wake lasts, and that a sinking ship stays in sight
const PLAYER = { player: true, target: 0, turnS: 0, bearing: 0, elev: 15, reload: 0, invuln: 0, sail: '#f4efe2', hull: '#232326', flag: '#c8102e', sailA: 0.6 };
const CALM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.35 : 1;   // softer flashes and rocking if the device asks for less motion

const DEG = Math.PI / 180;
const MAX_RANGE = BALL_SPEED * BALL_SPEED / GRAVITY;
const COSP = Math.cos(CAM_PITCH), SINP = Math.sin(CAM_PITCH);

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = id => document.getElementById(id);

let W = 0, H = 0, dpr = 1, F = 500, cx = 0, cy = 0;
let dial = { x: 0, y: 0, r: 60 }, wheel = { x: 0, y: 0, r: 60, nx: 0, ny: 0, active: false };
let state = 'menu';                 // menu | play | ending | over
let time = 0, shake = 0, flash = 0, endTimer = 0, msg = '', msgT = 0;
let islands = [], rocks = [], enemies = [], balls = [], parts = [];
let worldR = WORLD_R, trees = [], cliffs = [], crocs = [], river = null, rain = [], storm = null, bolt = null, crocTimer = 0, flashW = 0, frameDt = 0;
let monuments = [], rogues = [], rogueTimer = 0, boss = null;
let stats = {}, won = false, level = 0, LV = LEVELS[0];
let windA = 0, windA0 = 0, windS = 0;         // the direction the wind blows towards, where it started, and its strength right now
const WIND = { x: 1, y: 0 }, windRun = { x: 0, y: 0 };   // unit vector downwind; how far the wave crests have drifted
let p = null;
let ripples = [], titleT = 0, slow = 0, paused = false, readyPulse = 1, fwT = 0;   // rings on the water, the sea's name, slow motion on the last hit, how long since the gun came ready, fireworks
const cam = { x: 0, y: 0, z: CAM_UP, h: 0, c: 1, s: 0 };
const ptrs = {}, keys = {};


// ---- helpers ----
function norm(x, y) { const d = Math.hypot(x, y) || 1; return { x: x / d, y: y / d }; }
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const elevFor = d => 0.5 * Math.asin(Math.min(1, d * GRAVITY / (BALL_SPEED * BALL_SPEED)));
const fmtTime = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f), g = Math.min(255, ((n >> 8) & 255) * f), b = Math.min(255, (n & 255) * f);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

// the fastest win on each level
let bests = LEVELS.map(() => 0);
try {
  bests = LEVELS.map((_, i) => +localStorage.getItem('ships.best.' + i) || (i === 0 ? +localStorage.getItem('ships.best') || 0 : 0));
} catch (e) {}
const buzz = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} };   // Android only; iPhones don't offer it to web pages


// ---- sizing ----
const hudPad = { l: 16, t: 12, b: 0, r: 16 };
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2, Math.max(1.25, Math.sqrt(3.2e6 / (window.innerWidth * window.innerHeight))));   // the dials' layer: a big screen doesn't need every last pixel
  W = window.innerWidth; H = window.innerHeight; rain = [];
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  F = Math.max(W * 0.5, H * 0.48);
  cx = W / 2; cy = H * (W > H ? 0.42 : 0.46);
  const cs = getComputedStyle($('hud'));   // the HUD's padding includes the notch's safe area
  hudPad.l = parseFloat(cs.paddingLeft) || 16; hudPad.r = parseFloat(cs.paddingRight) || 16; hudPad.t = parseFloat(cs.paddingTop) || 12; hudPad.b = parseFloat(cs.paddingBottom) || 0;
  const m = Math.min(W, H), pad = m > 700, r = clamp(m * 0.23, 70, pad ? 128 : 110), lr = clamp(m * 0.24, 72, pad ? 134 : 116), lift = 24 + hudPad.b * 0.6 + (pad ? 14 : 0);   // bigger dials on an iPad, a little higher where thumbs sit
  dial.x = W - Math.max(26, hudPad.r) - lr; dial.y = H - lift - lr; dial.r = lr;
  wheel.x = Math.max(26, hudPad.l) + r; wheel.y = H - lift - r; wheel.r = r;
  sizeGL();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));


// ---- projection: world (x, y on the sea, z up) -> screen ----
function camSpace(wx, wy, wz) {
  const dx = wx - cam.x, dy = wy - cam.y, u = wz - cam.z, f = dx * cam.c + dy * cam.s;
  return { r: dx * cam.s - dy * cam.c, d: f * COSP - u * SINP, v: f * SINP + u * COSP };
}
function project(wx, wy, wz) {
  const c = camSpace(wx, wy, wz);
  if (c.d < 2) return null;
  const k = F / c.d;
  return { x: cx + c.r * k, y: cy - c.v * k, d: c.d, k };
}

// ---- world ----
function genWorld() {
  islands = []; rocks = []; trees = []; cliffs = []; monuments = []; strait = null; river = null; worldR = LV.worldR || WORLD_R;
  if (LV.river) { genRiver(); genDesert(); }
  if (LV.cliffs) genCliffs();
  if (LV.strait) genStrait();
  const sx0 = LV.strait ? STRAIT_START : 0;   // keep the start clear
  for (let tries = 0; islands.length < LV.islands && tries < 2000; tries++) {
    const a = Math.random() * 2 * Math.PI, d = Math.sqrt(Math.random()) * (worldR - 150), r = rnd(28, 62);
    const isl = LV.strait ? { x: rnd(-worldR + 200, worldR - 200), y: rnd(-1, 1) * (STRAIT_HALF - r - 120), r } : { x: Math.cos(a) * d, y: Math.sin(a) * d, r };
    if (Math.hypot(isl.x - sx0, isl.y) < 260 + isl.r) continue;
    if (islands.some(o => Math.hypot(o.x - isl.x, o.y - isl.y) < o.r + isl.r + 120)) continue;
    dressIsland(isl, LV.palms ? 1 + Math.floor(Math.random() * 4) : 0, 0, 0.45);
    if (LV.flags && Math.random() < 0.5) isl.flag = { ox: rnd(-0.3, 0.3) * isl.r, oy: rnd(-0.3, 0.3) * isl.r, colors: FLAGS[Math.floor(Math.random() * FLAGS.length)] };
    islands.push(isl);
  }
  for (let tries = 0; rocks.length < LV.rocks && tries < 3000; tries++) {
    let x, y;
    if (LV.river) {
      const q = river.pts[15 + Math.floor(Math.random() * (RIVER_N - 30))], o = rnd(-(RIVER_HALF - 45), RIVER_HALF - 45);
      x = q.x + q.nx * o; y = q.y + q.ny * o;
    } else if (rocks.length % 2 === 0 && islands.length) {
      const isl = islands[Math.floor(Math.random() * islands.length)], a = Math.random() * 2 * Math.PI, d = isl.r + rnd(40, 110);
      x = isl.x + Math.cos(a) * d; y = isl.y + Math.sin(a) * d;
    } else {
      const a = Math.random() * 2 * Math.PI, d = Math.sqrt(Math.random()) * (worldR - 100);
      x = Math.cos(a) * d; y = Math.sin(a) * d;
    }
    const jag = LV.jagged, r = jag ? rnd(9, 18) : rnd(7, 14), rock = { x, y, r, h: r * (jag ? rnd(2.2, 3.4) : rnd(1.2, 2.1)), pts: [] };
    if (Math.hypot(x - sx0, y) < 200 || (LV.strait && Math.abs(y) > STRAIT_HALF - 120)) continue;
    if (islands.some(o => Math.hypot(o.x - x, o.y - y) < o.r + r + 20)) continue;
    if (rocks.some(o => Math.hypot(o.x - x, o.y - y) < o.r + r + 30)) continue;
    for (let i = 0; i < 7; i++) rock.pts.push(jag ? rnd(0.55, 1.3) : rnd(0.75, 1.15));
    rock.mid = Array.from({ length: 7 }, () => jag ? rnd(0.25, 0.8) : rnd(0.45, 0.75));
    rock.midH = rock.h * (jag ? rnd(0.3, 0.7) : rnd(0.35, 0.6));
    const lean = jag ? 0.45 : 0.25;
    rock.tx = rnd(-lean, lean) * r; rock.ty = rnd(-lean, lean) * r;
    rock.tone = Array.from({ length: 14 }, () => rnd(0.85, 1.12));
    rocks.push(rock);
  }
}

// palms (with fallen coconuts on the Spice Islands) between pLo and pHi of the radius out
function dressIsland(isl, n, pLo, pHi) {
  isl.palms = [];
  for (let i = 0; i < n; i++) {
    const pa = Math.random() * 2 * Math.PI, pd = rnd(pLo, pHi) * isl.r;
    const nuts = LV.coconuts ? Array.from({ length: Math.floor(Math.random() * 4) }, () => ({ ox: rnd(-6, 6), oy: rnd(-6, 6) })) : [];
    isl.palms.push({ ox: Math.cos(pa) * pd, oy: Math.sin(pa) * pd, h: rnd(20, 32), lx: rnd(-7, 7), ly: rnd(-7, 7), rot: Math.random() * 6, nuts });
  }
  isl.jit = wobble(0.84, 1.12); isl.gjit = wobble(0.8, 1.15);
}

// the Spice Islands: a broad strait running east-west between two palm-lined coasts, a star fort on the north shore,
// and three gun batteries on tiny islets out in the channel (each an enemy that doesn't move)
const FORT_H = 80, STRAIT_HALF = 620, STRAIT_START = -1150;   // fort half-width; channel half-width; where you start along it
let strait = null;
// how far the shore on one side (+1 north, -1 south) is from the middle of the channel at x
function shoreY(x, side) {
  const ph = strait.ph, k = side > 0 ? 0 : 2;
  return STRAIT_HALF + 50 * Math.sin(x / 190 + ph[k]) + 28 * Math.sin(x / 83 + ph[k + 1]);
}
function genStrait() {
  strait = { ph: Array.from({ length: 4 }, () => Math.random() * 6), batteries: [] };
  for (const side of [-1, 1]) {
    for (let x = -worldR - 600; x < worldR + 600; x += 45) {
      if (Math.random() < 0.3) continue;
      const nuts = Array.from({ length: Math.floor(Math.random() * 4) }, () => ({ ox: rnd(-6, 6), oy: rnd(-6, 6) }));
      trees.push({ x: x + rnd(-15, 15), y: side * (shoreY(x, side) + rnd(30, 170)), h: rnd(30, 55), lx: rnd(-8, 8), ly: rnd(-8, 8), rot: Math.random() * 6, f: rnd(13, 18), nuts });
    }
  }
  // the fort, facing the water
  const fx = rnd(-300, 500), fy = shoreY(fx, 1) + 150, stone = '#b9ad94', H = FORT_H, blocks = [BLOCK(0, 0, H, H, 0, 0.5, 1, '#cdb98a')];
  blocks[0].ground = true;
  for (const [u, v, l, w] of [[H, 0, 4, H], [-H, 0, 4, H], [0, H, H, 4], [0, -H, H, 4]]) {
    blocks.push(BLOCK(u, v, l, w, 0, 20, 1, stone));
    for (let k = -2; k <= 2; k++) {   // battlements along the top
      const t = k / 2.6 * H;
      blocks.push(BLOCK(u + (l > 4 ? t : 0), v + (w > 4 ? t : 0), 3, 3, 20, 25, 1, stone));
    }
  }
  for (const [u, v] of [[H, H], [H, -H], [-H, H], [-H, -H]]) blocks.push(BLOCK(u, v, 17, 17, 0, 28, 0.88, '#a89c84'));
  blocks.push(BLOCK(0, 0, 22, 22, 0, 40, 0.9, '#c2b69c'));   // the keep
  const fort = strait.fort = { x: fx, y: fy, a: -Math.PI / 2, blocks, flags: [] };
  const W = (u, v) => ({ x: fx + u * Math.cos(fort.a) - v * Math.sin(fort.a), y: fy + u * Math.sin(fort.a) + v * Math.cos(fort.a) });
  for (const [u, v, z, pole, len] of [[0, 0, 40, 34, 30], [H, H, 25, 22, 18], [H, -H, 25, 22, 18], [-H, -H, 25, 22, 18]]) fort.flags.push(Object.assign(W(u * 1.02, v * 1.02), { z, pole, len, colors: FLAGS[0] }));
  trees = trees.filter(t => Math.hypot(t.x - fx, t.y - fy) > 150);
  // the battery islets, staggered either side of the channel so you can pick them off one at a time
  const side0 = Math.random() < 0.5 ? -1 : 1;
  [-350, 300, 950].forEach((x, i) => {
    const sg = i % 2 ? -side0 : side0, isl = { x: x + rnd(-80, 80), y: sg * rnd(150, 330), r: 34 };
    dressIsland(isl, 0, 0, 0);
    const z = BATTERY_Z, bk = [BLOCK(0, 0, 15, 15, 0, z, 0.85, '#a89c84')];
    for (const [u, v] of [[1, 1], [1, -1], [-1, 1]]) bk.push(BLOCK(u * 11, v * 11, 2.5, 2.5, z, z + 4, 1, '#b9ad94'));
    const a = Math.random() * 2 * Math.PI;
    isl.fort = { x: isl.x, y: isl.y, a, blocks: bk, flags: [{ x: isl.x - Math.cos(a + 0.785) * 15, y: isl.y - Math.sin(a + 0.785) * 15, z, pole: 20, len: 15, colors: FLAGS[0] }] };
    islands.push(isl);
    strait.batteries.push(isl);
  });
}

// the Nile: a wobbly closed loop of river through the desert
function genRiver() {
  const p1 = Math.random() * 6, p2 = Math.random() * 6, pts = [];
  for (let i = 0; i < RIVER_N; i++) {
    const a = i / RIVER_N * 2 * Math.PI, r = 1150 * (1 + 0.16 * Math.sin(2 * a + p1) + 0.09 * Math.sin(3 * a + p2));
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  for (let i = 0; i < RIVER_N; i++) {
    const a = pts[(i + RIVER_N - 1) % RIVER_N], b = pts[(i + 1) % RIVER_N], t = norm(b.x - a.x, b.y - a.y);
    Object.assign(pts[i], { tx: t.x, ty: t.y, nx: -t.y, ny: t.x });
  }
  river = { pts, half: RIVER_HALF };
}
// nearest centreline point: its index, and the signed distance across the river (|off| > half means on land)
function riverNear(x, y) {
  let best = Infinity, bi = 0;
  for (let i = 0; i < RIVER_N; i++) { const q = river.pts[i], d = (x - q.x) ** 2 + (y - q.y) ** 2; if (d < best) { best = d; bi = i; } }
  const q = river.pts[bi], off = (x - q.x) * q.nx + (y - q.y) * q.ny;
  return { i: bi, off, d: Math.abs(off) };
}
// the Nile: groves of date palms along the green strip by the water, and monuments out in the desert facing the river
function genDesert() {
  river.pts.forEach(q => {
    for (const side of [-1, 1]) {
      if (Math.random() < 0.5) continue;
      const o = side * (RIVER_HALF + rnd(28, 80)), n = 1 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k++) {
        const oo = o + rnd(-12, 12), along = rnd(-20, 20), x = q.x + q.nx * oo + q.tx * along, y = q.y + q.ny * oo + q.ty * along;
        if (riverNear(x, y).d < RIVER_HALF + 22) continue;
        trees.push({ x, y, h: rnd(42, 78), lx: rnd(-10, 10), ly: rnd(-10, 10), rot: Math.random() * 6, f: rnd(20, 28) });
      }
    }
  });
  const place = (kind, n, near, far, lo, hi, rad) => {
    for (let tries = 0, k = 0; k < n && tries < 400; tries++) {
      const q = river.pts[Math.floor(Math.random() * RIVER_N)], side = Math.random() < 0.5 ? -1 : 1, s = rnd(lo, hi), r = rad * s;
      const o = side * (RIVER_HALF + rnd(near, far) + r), x = q.x + q.nx * o, y = q.y + q.ny * o;
      if (riverNear(x, y).d < RIVER_HALF + near + r * 0.8) continue;
      if (monuments.some(m => Math.hypot(m.x - x, m.y - y) < m.r + r + 40)) continue;
      monuments.push({ kind, x, y, a: Math.atan2(-q.ny * side, -q.nx * side), r, parts: monumentParts(kind, s) });
      k++;
    }
  };
  place('pyramid', 6, 220, 650, 70, 150, 1.42);
  place('temple', 4, 90, 260, 1.4, 1.9, 48);
  place('sphinx', 4, 80, 220, 1.5, 2.1, 36);
  place('obelisk', 7, 60, 140, 0.9, 1.4, 6);
  trees = trees.filter(t => !monuments.some(m => Math.hypot(m.x - t.x, m.y - t.y) < m.r + 10));
}
// monuments are stacks of boxes in their own frame (u = towards the river, v = to the left): half-length l, half-width w,
// from z0 up to z1, the top shrunk by ts (0 makes a pyramid)
const BLOCK = (u, v, l, w, z0, z1, ts, c) => ({ u, v, l, w, z0, z1, ts, c });
function monumentParts(kind, s) {
  const stone = '#d6ae6e';
  if (kind === 'pyramid') return [BLOCK(0, 0, s, s, 0, s * 1.25, 0, '#dcb46c')];
  if (kind === 'obelisk') return [BLOCK(0, 0, 4 * s, 4 * s, 0, 4 * s, 1, '#bfa06c'), BLOCK(0, 0, 2.6 * s, 2.6 * s, 4 * s, 60 * s, 0.7, '#c9a46a'),
    BLOCK(0, 0, 1.82 * s, 1.82 * s, 60 * s, 67 * s, 0, '#ecc86a')];
  if (kind === 'sphinx') return [BLOCK(0, 0, 34 * s, 14 * s, 0, 4 * s, 1, '#c8a670'), BLOCK(-6 * s, 0, 20 * s, 9 * s, 4 * s, 18 * s, 0.85, stone),
    BLOCK(22 * s, 5.5 * s, 10 * s, 3 * s, 4 * s, 9 * s, 1, stone), BLOCK(22 * s, -5.5 * s, 10 * s, 3 * s, 4 * s, 9 * s, 1, stone),
    BLOCK(12 * s, 0, 6 * s, 8 * s, 4 * s, 24 * s, 0.9, stone), BLOCK(14 * s, 0, 5 * s, 8.5 * s, 24 * s, 38 * s, 0.55, '#e2bb78'),
    BLOCK(19.5 * s, 0, 1.2 * s, 3.6 * s, 26 * s, 34 * s, 1, '#b88f58')];
  // temple: a gateway of two sloping pylons, then a roofless court of columns and beams
  const parts = [BLOCK(20 * s, 17 * s, 7 * s, 13 * s, 0, 46 * s, 0.82, '#d2b27a'), BLOCK(20 * s, -17 * s, 7 * s, 13 * s, 0, 46 * s, 0.82, '#d2b27a'),
    BLOCK(20 * s, 0, 5 * s, 5 * s, 30 * s, 37 * s, 1, '#c4a26c'), BLOCK(-20 * s, 0, 30 * s, 22 * s, 0, 5 * s, 1, '#c9ab76')];
  for (const v of [-14, 14]) {
    for (const u of [-42, -30, -18, -6]) parts.push(BLOCK(u * s, v * s, 2.6 * s, 2.6 * s, 5 * s, 30 * s, 1, '#e0c590'));
    parts.push(BLOCK(-24 * s, v * s, 21 * s, 3.2 * s, 30 * s, 34 * s, 1, '#cfb07a'));
  }
  return parts;
}
// the North Sea: a long arc of cliffs beyond the edge of the playable sea
function genCliffs() {
  const a0 = Math.random() * 2 * Math.PI, M = 80, span = 3.6, raw = Array.from({ length: M + 1 }, () => rnd(170, 360));
  cliffs = raw.map((h, i) => {
    const a = a0 + i / M * span, r = worldR + 380 + Math.sin(i * 0.7) * 60 + Math.sin(i * 0.23) * 90;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, h: (raw[Math.max(0, i - 1)] + 2 * h + raw[Math.min(M, i + 1)]) / 4 };
  });
}

// 18 smooth random radius multipliers, for lumpy island outlines
function wobble(lo, hi) {
  const raw = Array.from({ length: 18 }, () => rnd(lo, hi));
  return raw.map((v, i) => (raw[(i + 17) % 18] + 2 * v + raw[(i + 1) % 18]) / 4);
}

function makeShip(x, y, h, o) {
  const s = Object.assign({ x, y, h, speed: 0, alive: true, sinking: 0, bob: Math.random() * 6, kx: 0, ky: 0, bumpGrace: 0, sc: 1, bw: 1, kick: 0 }, o);
  s.maxHp = s.hp || 1;
  return s;
}

// ---- wind ----
// the wind swings slowly about where it started and gusts, both more so on the later seas
function updateWind(dt) {
  const v = LV.veer || 0, w = LV.wind || 0;
  windA = windA0 + v * (Math.sin(time * 0.05) + 0.5 * Math.sin(time * 0.13 + 1));
  windS = w * (1 + 0.35 * w * Math.sin(time * 0.4) * Math.sin(time * 0.17 + 2));
  WIND.x = Math.cos(windA); WIND.y = Math.sin(windA);
  windRun.x += WIND.x * windS * 14 * dt; windRun.y += WIND.y * windS * 14 * dt;
}
// the fraction of top speed a ship makes on heading h: slowest pointing into the wind, fastest with it on the beam
function sailFactor(h) {
  const g = Math.cos(h - windA);       // 1 = running before the wind, -1 = head to wind
  const polar = 1 + 0.15 * (1 - g * g) + 0.1 * g - 0.8 * Math.max(0, -0.5 - g);
  return Math.max(SAIL_MIN, 1 + windS * (polar - 1));
}
const windName = s => s < 0.3 ? 'Light breeze' : s < 0.5 ? 'Fresh breeze' : s < 0.75 ? 'Strong wind' : 'Gale';

function startGame(lv) {
  if (lv !== undefined) { level = lv; LV = LEVELS[lv]; }
  genWorld();
  let sx = 0, sy = 0, sh = Math.PI / 2;
  if (LV.river) { const q = river.pts[0]; sx = q.x; sy = q.y; sh = Math.atan2(q.ty, q.tx); }
  if (LV.strait) { sx = STRAIT_START; sh = 0; }   // at the west end, heading east up the strait
  p = makeShip(sx, sy, sh, Object.assign({ hp: MAX_HP }, PLAYER));
  cam.h = p.h + 1.5; cam.z = CAM_UP;   // the view swings in behind you as you set out
  const base = Math.random() * 2 * Math.PI, n = LV.enemies;
  enemies = (LV.boss ? [BOSS] : ENEMIES.slice(0, n)).map((cfg, i) => {
    let x, y, h;
    if (LV.river) {   // spread out round the loop, the nearest well out of range
      const q = river.pts[Math.round((i + 1) * RIVER_N / (n + 1)) % RIVER_N], o = rnd(-40, 40);
      x = q.x + q.nx * o; y = q.y + q.ny * o; h = Math.atan2(q.ty, q.tx) + (Math.random() < 0.5 ? Math.PI : 0);
    } else {
      for (let t = 0; t < 50; t++) {
        const a = base + i * 2 * Math.PI / n + rnd(-0.2, 0.2), d = rnd(1000, 1300) * worldR / WORLD_R;
        if (LV.strait) { x = 200 + i * 450 + rnd(-100, 100); y = rnd(-380, 380); }   // further up the strait
        else { x = Math.cos(a) * d; y = Math.sin(a) * d; }
        if (!islands.some(o => Math.hypot(o.x - x, o.y - y) < o.r + 60) && !rocks.some(o => Math.hypot(o.x - x, o.y - y) < o.r + 40)) break;
      }
      h = LV.strait ? Math.PI + rnd(-0.5, 0.5) : Math.atan2(-y, -x) + rnd(-1, 1);
    }
    return makeShip(x, y, h, Object.assign({ flag: cfg.sail, turn: 0.8 }, cfg, {
      acc: Math.min(0.95, cfg.acc + LV.acc), hp: LV.boss ? BOSS_HP : ENEMY_HP, speedMax: cfg.speed * LV.speed, speed: cfg.speed * LV.speed * 0.6,
      reload: rnd(0, 3), orbit: Math.random() < 0.5 ? -1 : 1, pref: LV.boss ? rnd(300, 360) : rnd(260, 380), boss: !!LV.boss, salvo: 0,
    }));
  });
  if (LV.strait) {
    ['western battery', 'middle battery', 'eastern battery'].forEach((name, i) => {
      const b = strait.batteries[i];
      enemies.push(makeShip(b.x, b.y, 0, { battery: true, name, sail: '#9aa0a6', icon: '🏰', hp: BATTERY_HP, acc: 0.5 + LV.acc, reload: rnd(2, 5), sc: 0.75, bw: 1.75, gunZ: BATTERY_Z + 2 }));
    });
  }
  boss = LV.boss ? enemies[0] : null;
  $('fleet').hidden = !!boss; $('bossBar').hidden = !boss;
  if (boss) setBossHp();
  balls = []; parts = []; ripples = []; threats = []; crocs = []; crocTimer = CROC_FIRST; flashW = 0; bolt = null; rogues = []; rogueTimer = rnd(6, 9);
  storm = LV.lightning ? { timer: rnd(8, 12), warn: null, amb: rnd(2, 5) } : null;
  time = 0; slow = 0; readyPulse = 1; paused = false; shake = 0; flash = 0; msg = ''; msgT = 0; won = false;
  windA0 = Math.random() * 2 * Math.PI; windRun.x = windRun.y = 0; updateWind(0); buildWorld();
  stats = { shots: 0, hits: 0, sunk: 0 };
  wheel.active = false; wheel.nx = wheel.ny = 0;
  for (const k in ptrs) delete ptrs[k];
  setHp(MAX_HP);
  $('fleet').innerHTML = enemies.map(e => `<span><i>${e.icon || '⛵'}</i><b style="background:${e.sail === '#2c2c33' ? '#777' : e.sail}"></b></span>`).join('');
  $('menu').hidden = true; $('over').hidden = true; $('hud').hidden = false;
  state = 'play'; last = performance.now(); SND.level(level); titleT = 3.4; unfocus();
  say((boss ? `Sink the ${boss.name}!` : `Sink ${enemies.length} ${LV.strait ? 'ships and batteries' : 'enemy ships'}`) + ` · ${windName(LV.wind).toLowerCase()}`, 3.4);
}
const FAR_PYRAMIDS = [[0.4, 26, 30], [0.62, 16, 18], [2.5, 22, 26], [4.3, 32, 36], [4.55, 18, 20]];   // bearing, height, half-width
// is (x, y) dry land (river or strait levels)?
function onLand(x, y) {
  if (LV.river) return riverNear(x, y).d > RIVER_HALF;
  if (LV.strait) return Math.abs(y) > shoreY(x, Math.sign(y) || 1);
  return false;
}


function setBossHp() {
  const f = clamp(boss.hp / BOSS_HP, 0, 1);
  $('bossFill').style.width = (f * 100) + '%';
  $('bossText').textContent = `${boss.name} ${Math.max(0, boss.hp)}`;
  const bar = $('bossBar'); bar.classList.remove('hit'); void bar.offsetWidth; bar.classList.add('hit');
}

function endGame(how) {
  state = 'over'; SND.ending(how === 'win'); threats = [];
  $('hud').hidden = true;
  const t = fmtTime(time);
  const hasNext = how === 'win' && level + 1 < LEVELS.length;
  if (how === 'win') {
    const isBest = !bests[level] || time < bests[level];
    if (isBest) { bests[level] = time; try { localStorage.setItem('ships.best.' + level, time.toFixed(1)); } catch (e) {} }
    $('overTitle').textContent = (hasNext ? 'Victory!' : 'Every sea is yours!') + (isBest ? ' New record' : '');
    $('finalScore').textContent = t;
  } else {
    $('overTitle').textContent = how === 'retreat' ? 'Retreat' : 'Sunk';
    $('finalScore').textContent = boss ? `${stats.hits} / ${Math.ceil(BOSS_HP / BOSS_SHOT_DMG)} hits` : `${stats.sunk} / ${enemies.length}`;
  }
  const acc = stats.shots ? Math.round(100 * stats.hits / stats.shots) : 0;
  $('stats').textContent = `Level ${level + 1}: ${LV.name} · ${stats.sunk} sunk · ${stats.shots} shots · ${acc}% hit · ${Math.max(0, p.hp)} hp left · ${t}` + (bests[level] ? ` · best win ${fmtTime(bests[level])}` : '');
  $('nextBtn').hidden = !hasNext;
  if (hasNext) $('nextBtn').textContent = `Next: ${LEVELS[level + 1].emoji} ${LEVELS[level + 1].name} →`;
  $('againBtn').classList.toggle('alt', hasNext);
  renderLevels();
  $('over').hidden = false;
}

function setHp(v) {
  p.hp = v;
  const f = clamp(v / MAX_HP, 0, 1);
  $('hpFill').style.width = (f * 100) + '%';
  $('hpFill').style.background = f > 0.5 ? 'linear-gradient(#7be08f,#2f9e53)' : f > 0.25 ? 'linear-gradient(#ffe08a,#d99a24)' : 'linear-gradient(#ff7a80,#c21f38)';
  $('hpText').textContent = Math.max(0, v);
}

function say(text, t) { msg = text; msgT = t || 1.4; }

function damage(n, why) {
  if (!p.alive || p.invuln > 0 || state !== 'play') return;
  p.invuln = INVULN;
  setHp(p.hp - n);
  const bar = $('hpBar'); bar.classList.remove('hit'); void bar.offsetWidth; bar.classList.add('hit');
  shake = Math.max(shake, n / 4); flash = 0.35; buzz(60);
  floatText(p.x, p.y, 30, `−${n}`, '#ff5a6e');
  say(`−${n} ${why}`);
  if (p.hp <= 0) { sink(p); say('Your ship is going down!', 3); }
}

function sink(s) {
  s.alive = false; s.sinking = 0.001; s.tele = 0;
  const z = s.battery ? BATTERY_Z : 6 * s.sc, k = Math.sqrt(s.sc);
  explosion(s.x, s.y, z, 1.25 * k); SND.explode(s.x, s.y, s.sc);
  if (s.boss) for (const [t, a] of [[350, -40], [800, 30], [1300, 0], [2100, -20]]) setTimeout(() => { if (boss === s) { explosion(s.x + Math.cos(s.h) * a, s.y + Math.sin(s.h) * a, z, 1.5); SND.explode(s.x, s.y, 2); shake = 6 * CALM; } }, t);
  if (s.boss) { setBossHp(); shake = 8; }
  if (!s.player) {
    if (enemies.every(e => !e.alive)) slow = 1.1;   // savour the last one
    stats.sunk++;
    const idx = enemies.indexOf(s);
    $('fleet').children[idx].classList.add('sunk');
    say(s.battery ? `The ${s.name} is silenced!` : `${s.name} sunk!`);
  }
}

// ---- particles: k picks a picture (see makePartTexture in gfx.js); c = colour 0..1; size in world units ----
const K = { SMOKE: 0, GLOW: 1, SPRAY: 2, FLAME: 3, PLUME: 4, CHIP: 5, RING: 6, STREAK: 7 };
const hex01 = c => c[0] === '#' ? rgb(c).map(v => v / 255) : c;
function puff(k, x, y, z, o) {
  if (parts.length > 900) return;
  parts.push(Object.assign({ k, x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 1, size: 4, grow: 1, a: 1, c: [1, 1, 1], rot: k === K.PLUME ? 0 : Math.random() * 6.28 }, o));
}
const smoke = (x, y, z, size, life, g, o) => puff(K.SMOKE, x, y, z, Object.assign({ vx: rnd(-5, 5), vy: rnd(-5, 5), vz: rnd(4, 13), size: size * rnd(0.7, 1.3), grow: 2.4, life: life * rnd(0.7, 1.25), c: [g, g, g * 1.02], a: 0.5, fin: 0.08, spin: rnd(-0.5, 0.5), windy: 1 }, o));
const spark = (x, y, z, v, o) => { const a = Math.random() * 6.28, u = rnd(0.2, 1) * v; puff(K.GLOW, x, y, z, Object.assign({ vx: Math.cos(a) * u, vy: Math.sin(a) * u, vz: rnd(0.2, 1) * v, size: rnd(0.5, 1.1), grow: -0.7, life: rnd(0.4, 1.1), c: [1, 0.62, 0.22], glow: 1, heavy: 0.55 }, o)); };
const ripple = (x, y, r, life) => { if (ripples.length > 26) ripples.shift(); ripples.push({ x, y, r, life: life || 1.4, t: 0 }); };
function burst(x, y, n, spd, color, size, life, grow, heavy) {   // clods, grit and splinters
  const c = hex01(color);
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = Math.random() * spd; puff(heavy ? K.CHIP : K.SMOKE, x, y, 5 + Math.random() * 6, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: heavy ? rnd(30, 90) : rnd(4, 20), life: life * rnd(0.7, 1.4), size: size * rnd(0.25, 0.5), grow: heavy ? 0 : 2, c: c.map(q => q * rnd(0.8, 1.1)), heavy: heavy ? 1 : 0, spin: heavy ? rnd(-12, 12) : 0, a: heavy ? 1 : 0.5 }); }
}
// a number that floats up from where a hit landed
function floatText(x, y, z, text, color, big) { parts.push({ x, y, z, vx: 0, vy: 0, vz: 22, t: 0, life: 1.3, size: big ? 1.5 : 1, grow: 0, color, text }); }
// planks and splinters flying off a hit hull (or chips off a stone battery)
function splinters(x, y, z, n, color) {
  const c = hex01(color);
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = rnd(20, 85); puff(K.CHIP, x, y, z, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(35, 115), life: rnd(1, 1.7), size: rnd(0.9, 2.6), grow: 0, c: c.map(q => q * rnd(0.7, 1.3)), heavy: 1, spin: rnd(-14, 14), asp: 0.8 }); }
}
function splash(x, y, big, small) {
  const s = small ? 0.45 : big ? 1.25 : 0.8, z = seaH(x, y); ripple(x, y, 26 * s, 1.5);
  if (!small) for (const [w, h, l] of [[3.4, 3.4, 1.0], [5.5, 1.9, 0.8]]) puff(K.PLUME, x, y, z - 2, { size: w * s, asp: h, grow: 0.5, life: l, up: 1, a: 0.95, hold: 0.25, fin: 0.10, c: [0.95, 0.98, 1], rot: rnd(-0.08, 0.08) });
  for (let i = 0; i < 9 * s; i++) { const a = Math.random() * 6.28, v = rnd(6, 26) * s; puff(K.SPRAY, x, y, z + 2, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(25, 85) * Math.sqrt(s), life: rnd(0.6, 1.1), size: rnd(0.8, 2.6) * s, grow: 0.9, heavy: 0.8, a: 0.85, c: [0.95, 0.98, 1] }); }
  if (big) for (let i = 0; i < 3; i++) smoke(x + rnd(-4, 4), y + rnd(-4, 4), z + 5, 5, 1.2, 0.95, { a: 0.25 });
}
function bigSplash(x, y, s) { for (let i = 0; i < 5 * s; i++) { const a = Math.random() * 6.28, d = Math.random() * 14 * s; splash(x + Math.cos(a) * d, y + Math.sin(a) * d, true); } ripple(x, y, 70 * s, 2.4); }
// fire, black smoke and flying timber
function explosion(x, y, z, k) {
  flashLight(x, y, z + 14, 340 * k, [9, 5, 2], 0.6);
  puff(K.GLOW, x, y, z + 6, { size: 30 * k, grow: 0.6, life: 0.28, glow: 1, c: [1, 0.72, 0.38], a: 0.9 });
  for (let i = 0; i < 9 * k; i++) puff(K.FLAME, x + rnd(-10, 10) * k, y + rnd(-10, 10) * k, z + rnd(0, 14), { vx: rnd(-16, 16), vy: rnd(-16, 16), vz: rnd(12, 46), size: rnd(5, 10) * k, grow: 1.1, life: rnd(0.4, 0.95), glow: 0.85, c: [1, rnd(0.38, 0.62), 0.14], a: 0.85, spin: rnd(-1, 1) });
  for (let i = 0; i < 11 * k; i++) smoke(x + rnd(-14, 14) * k, y + rnd(-14, 14) * k, z + rnd(4, 20), 8 * k, 3.4, rnd(0.10, 0.28), { vz: rnd(10, 32), a: 0.6 });
  for (let i = 0; i < 26; i++) spark(x, y, z + 6, 95 * Math.sqrt(k));
  splinters(x, y, z + 6, 20 * k, '#6b4a2a');
}

// ---- firing ----
const muzzle = s => s.player ? 3.5 : s.battery ? 0 : 1.5;   // how much higher the drawn gun is than the ball's true start; the picture catches up with the truth in flight
function fire(s, angle, elev) {
  const c = Math.cos(angle), sn = Math.sin(angle), m = 12 * s.sc, z0 = s.gunZ || 10;
  const b = { x: s.x + c * m, y: s.y + sn * m, z: z0, vx: c * BALL_SPEED * Math.cos(elev), vy: sn * BALL_SPEED * Math.cos(elev), vz: BALL_SPEED * Math.sin(elev), owner: s, age: 0, puffT: 0 };
  b.T = (b.vz + Math.sqrt(b.vz * b.vz + 2 * GRAVITY * z0)) / GRAVITY; b.dz0 = (s.pose ? s.pose.z : 0) + muzzle(s); b.dz = b.dz0; balls.push(b);
  const x = s.x + c * (m + 5), y = s.y + sn * (m + 5), z = z0 + b.dz0 + 1, k = s.boss ? 1.6 : 1, up = Math.sin(elev) * 30;
  s.recoil = 1; s.recoilS = Math.sin(angle - s.h) > 0 ? -1 : 1;
  flashLight(x, y, z + 4, 260 * k, [8, 5, 2.4], 0.22);
  puff(K.GLOW, x, y, z, { size: 15 * k, grow: 0.4, life: 0.13, glow: 1, c: [1, 0.76, 0.42], a: 0.95 });
  for (let i = 0; i < 4; i++) puff(K.FLAME, x + c * i * 3.4 * k, y + sn * i * 3.4 * k, z + i * up * 0.1, { vx: c * 60, vy: sn * 60, vz: up, size: (5.5 - i) * k, grow: 0.8, life: rnd(0.08, 0.17), glow: 1, c: [1, 0.7, 0.3], a: 0.95 });
  for (let i = 0; i < 13; i++) { const q = rnd(8, 62); smoke(x + c * rnd(0, 10), y + sn * rnd(0, 10), z, 3.6 * k, 2.3, rnd(0.78, 0.95), { vx: c * q + rnd(-7, 7), vy: sn * q + rnd(-7, 7), vz: up * q / 60 + rnd(1, 9), a: 0.55, drag: 2.4 }); }
  for (let i = 0; i < 7; i++) spark(x, y, z, 45, { vx: c * rnd(40, 110) + rnd(-15, 15), vy: sn * rnd(40, 110) + rnd(-15, 15) });
  SND.boom(s.x, s.y, s.sc > 2 ? 2 : 1);
  if (!s.player) SND.whistle(s.x, s.y, b.T);
}

function playerFire() {
  if (state !== 'play' || !p.alive) return;
  if (p.reload > 0) { SND.dry(); return; }
  const sw = sway();
  fire(p, p.h - p.bearing + sw.b, clamp(p.elev + sw.e, MIN_ELEV, MAX_ELEV) * DEG);
  p.reload = RELOAD; stats.shots++; buzz(18);
  shake = Math.max(shake, 2);
}

function enemyFire(e) {
  let tx = p.x, ty = p.y, d = Math.hypot(tx - e.x, ty - e.y);
  for (let k = 0; k < 2; k++) {   // lead the target, and (the better gunners) aim off upwind
    const T = 2 * BALL_SPEED * Math.sin(elevFor(d)) / GRAVITY, drift = 0.5 * WIND_BALL * windS * T * T * e.acc;
    tx = p.x + Math.cos(p.h) * p.speed * T * e.acc * 0.8 - WIND.x * drift;
    ty = p.y + Math.sin(p.h) * p.speed * T * e.acc * 0.8 - WIND.y * drift;
    d = Math.hypot(tx - e.x, ty - e.y);
  }
  const miss = 1 - e.acc;
  const angle = Math.atan2(ty - e.y, tx - e.x) + gauss() * (AIM_ERR_AZ + miss * 0.2 + 0.04 * (LV.sway || 0));
  fire(e, angle, elevFor(Math.min(MAX_RANGE, d * (1 + gauss() * (AIM_ERR_RANGE + miss * 0.3)))));
}

// on a big swell the deck heaves under the gun, so your aim wanders (and more so just after a big wave hits)
function sway() {
  const k = (LV.sway || 0) + p.kick * 1.5;
  return { b: k * (0.05 * Math.sin(time * 0.9) + 0.025 * Math.sin(time * 2.3 + 1)), e: k * (1.6 * Math.sin(time * 1.15 + 2) + 0.7 * Math.sin(time * 2.7)) };
}

// where the player's current aim lands (from the muzzle, 10 units up), bent by the wind; nowind = where it would go in a calm
function aimPath(nowind) {
  const sw = sway(), a = p.h - p.bearing + sw.b, e = clamp(p.elev + sw.e, MIN_ELEV, MAX_ELEV) * DEG;
  const vh = BALL_SPEED * Math.cos(e), vz = BALL_SPEED * Math.sin(e);
  const T = (vz + Math.sqrt(vz * vz + 2 * GRAVITY * 10)) / GRAVITY;
  const c = Math.cos(a), s = Math.sin(a), x0 = p.x + c * 12, y0 = p.y + s * 12, wk = nowind ? 0 : 0.5 * WIND_BALL * windS;
  const pts = [];
  for (let i = 1; i <= 14; i++) {
    const t = T * i / 14;
    pts.push([x0 + c * vh * t + WIND.x * wk * t * t, y0 + s * vh * t + WIND.y * wk * t * t, Math.max(0, 10 + vz * t - GRAVITY * t * t / 2)]);
  }
  return pts;
}

// ---- update ----
function shipHit(s, x, y) {
  const dx = x - s.x, dy = y - s.y, c = Math.cos(s.h), sn = Math.sin(s.h);
  const la = dx * c + dy * sn, lb = -dx * sn + dy * c;
  return (la / (28 * s.sc)) ** 2 + (lb / (12 * s.bw)) ** 2 < 1;
}

// you hit something: the ship is shoved back out along (nx, ny) and stops; only the first scrape in a while costs hp
function bump(s, nx, ny, dmg, why, debris) {
  if (!s.player) { s.speed *= -0.3; return; }
  s.kx = nx * BUMP_SPEED; s.ky = ny * BUMP_SPEED; s.speed = 0; s.target = 0;
  if (s.bumpGrace > 0) return;
  s.bumpGrace = BUMP_GRACE;
  SND.thud(); buzz(40); burst(s.x - nx * 16, s.y - ny * 16, 8, 30, debris, 5, 0.6, 0, true);
  damage(dmg, why);
}

function collide(s) {
  for (const o of islands) {
    const dx = s.x - o.x, dy = s.y - o.y, d = Math.hypot(dx, dy), m = o.r + 13 * s.bw;
    if (d < m) { s.x = o.x + dx / d * m; s.y = o.y + dy / d * m; bump(s, dx / d, dy / d, DMG_ISLAND, 'ran aground', LV.sand); }
  }
  for (const o of rocks) {
    const dx = s.x - o.x, dy = s.y - o.y, d = Math.hypot(dx, dy), m = o.r + 11 * s.bw;
    if (d < m) { s.x = o.x + dx / d * m; s.y = o.y + dy / d * m; bump(s, dx / d, dy / d, DMG_ROCK, 'hit a rock', '#8a8a8a'); }
  }
  if (LV.river) {
    const n = riverNear(s.x, s.y), lim = RIVER_HALF - 14;
    if (n.d > lim) {
      const q = river.pts[n.i], sg = Math.sign(n.off), k = n.d - lim;
      s.x -= q.nx * sg * k; s.y -= q.ny * sg * k;
      bump(s, -q.nx * sg, -q.ny * sg, DMG_BANK, 'hit the riverbank', LV.bank);
    }
    return;
  }
  if (LV.strait) {
    const sg = Math.sign(s.y) || 1, lim = shoreY(s.x, sg) - 14;
    if (Math.abs(s.y) > lim) { s.y = sg * lim; bump(s, 0, -sg, DMG_BANK, 'ran aground', LV.sand); }
  }
  const d = Math.hypot(s.x, s.y);
  if (d > worldR) { s.x *= worldR / d; s.y *= worldR / d; s.speed *= 0.5; }
}

function updatePlayer(dt) {
  const loading = p.reload > 0; p.reload = Math.max(0, p.reload - dt); readyPulse = Math.min(1, readyPulse + dt * 2.2);
  if (loading && p.reload <= 0) { readyPulse = 0; SND.reload(); }
  p.invuln = Math.max(0, p.invuln - dt);
  if (!p.alive) { p.sinking += dt; p.speed *= Math.pow(0.97, dt * 60); }
  let turn = 0;
  if (p.alive) {
    if (wheel.active) {
      const t = -wheel.ny;
      p.target = t >= 0 ? t * SHIP_SPEED : -t * REVERSE_SPEED;
      turn = wheel.nx;
    }
    if (keys.KeyW) p.target = Math.min(SHIP_SPEED, p.target + 50 * dt);
    if (keys.KeyS) p.target = Math.max(REVERSE_SPEED, p.target - 50 * dt);
    if (keys.KeyA) turn = -1;
    if (keys.KeyD) turn = 1;
    if (keys.ArrowLeft) p.bearing = wrap(p.bearing - 1.8 * dt);
    if (keys.ArrowRight) p.bearing = wrap(p.bearing + 1.8 * dt);
    if (keys.ArrowUp) p.elev = Math.min(MAX_ELEV, p.elev + 25 * dt);
    if (keys.ArrowDown) p.elev = Math.max(MIN_ELEV, p.elev - 25 * dt);
    const ds = p.target * (p.target > 0 ? sailFactor(p.h) : 1) - p.speed;   // the wind decides how much of the speed you ask for you get
    if (ds < 0 && p.speed > 0) p.speed = Math.max(p.speed + ds, p.speed - (p.target < 0 ? BRAKE : 3 - ds * COAST) * dt);   // a ship carries her way: she glides on when you ease off
    else p.speed += clamp(ds, -ACCEL * dt, ACCEL * dt);
    p.turnS += (turn - p.turnS) * Math.min(1, 3 * dt);
    p.h = wrap(p.h - turn * TURN_RATE * (0.35 + 0.65 * Math.min(1, Math.abs(p.speed) / SHIP_SPEED)) * dt);
  }
  p.x += (Math.cos(p.h) * p.speed + p.kx + WIND.x * windS * WIND_DRIFT) * dt;
  p.y += (Math.sin(p.h) * p.speed + p.ky + WIND.y * windS * WIND_DRIFT) * dt;
  const fall = Math.exp(-3 * dt);
  p.kx *= fall; p.ky *= fall; p.kick *= Math.exp(-1.2 * dt);
  p.bumpGrace = Math.max(0, p.bumpGrace - dt);
  collide(p);
  if (p.alive && !LV.river && Math.hypot(p.x, p.y) > worldR - 150 && msgT <= 0) say('Open sea ahead: turn back', 1.2);
}

// the warning before a shot: 0 = nothing, rising to 1 as she fires. It only watches the reload, so it changes nothing about when she shoots
function telegraph(e, d) {
  const was = e.tele || 0, wait = Math.max(e.salvo > 0 ? e.salvo : e.reload, ENEMY_FIRST_SHOT - time, 0), range = MAX_RANGE * ENEMY_RANGE;
  e.tele = p.alive && state === 'play' ? Math.min(clamp(1 - wait / AIM_WARN, 0, 1), clamp((range + 70 - d) / 70, 0, 1)) : 0;
  if (e.tele > 0.05 && was <= 0.05) SND.taunt(e.x, e.y, AIM_WARN);
}
function updateEnemy(e, dt) {
  if (e.battery) {   // a fort battery: swivels and fires, or smoulders once silenced
    if (!e.alive) {
      if (Math.random() < dt * 7) smoke(e.x + rnd(-6, 6), e.y + rnd(-6, 6), BATTERY_Z + 3, 4, 3.2, rnd(0.12, 0.3), { vz: rnd(12, 22) });
      if (Math.random() < dt * 9) flameLick(e.x + rnd(-7, 7), e.y + rnd(-7, 7), BATTERY_Z + 1, 3);
      return;
    }
    const d = Math.hypot(p.x - e.x, p.y - e.y);
    e.reload -= dt; telegraph(e, d);
    if (p.alive && time > ENEMY_FIRST_SHOT && e.reload <= 0 && d < MAX_RANGE * ENEMY_RANGE) { enemyFire(e); e.reload = rnd(ENEMY_RELOAD_MIN, ENEMY_RELOAD_MAX); }
    return;
  }
  if (!e.alive) { e.sinking += dt; e.speed *= Math.pow(0.97, dt * 60); e.x += Math.cos(e.h) * e.speed * dt; e.y += Math.sin(e.h) * e.speed * dt; return; }
  const d = Math.hypot(p.x - e.x, p.y - e.y);
  let tx, ty;
  if (!p.alive) { tx = e.x + Math.cos(e.h) * 100; ty = e.y + Math.sin(e.h) * 100; }
  else if (d > 650) {
    if (LV.river) {   // follow the river round towards you rather than cutting across the desert
      const ne = riverNear(e.x, e.y), np = riverNear(p.x, p.y), ahead = (np.i - ne.i + RIVER_N) % RIVER_N;
      const q = river.pts[(ne.i + (ahead < RIVER_N / 2 ? 6 : -6) + RIVER_N) % RIVER_N];
      tx = q.x; ty = q.y;
    } else { tx = p.x; ty = p.y; }
  } else {
    const a = Math.atan2(e.y - p.y, e.x - p.x) + e.orbit * 0.7;
    tx = p.x + Math.cos(a) * e.pref; ty = p.y + Math.sin(a) * e.pref;
    if (LV.strait) ty = clamp(ty, -(STRAIT_HALF - 160), STRAIT_HALF - 160);
    if (LV.river) {
      const nt = riverNear(tx, ty), lim = RIVER_HALF - 50;
      if (nt.d > lim) { const q = river.pts[nt.i], sg = Math.sign(nt.off); tx -= q.nx * sg * (nt.d - lim); ty -= q.ny * sg * (nt.d - lim); }
    }
  }
  let v = norm(tx - e.x, ty - e.y), vx = v.x, vy = v.y;
  const avoid = (o, reach, w) => {
    const ox = e.x - o.x, oy = e.y - o.y, od = Math.hypot(ox, oy), gap = od - o.r;
    if (gap < reach) { const k = (reach - gap) / reach * w; vx += ox / od * k; vy += oy / od * k; }
  };
  for (const o of islands) avoid(o, 130, 2.4);
  for (const o of rocks) avoid(o, 90, 2.0);
  for (const o of enemies) if (o !== e && o.alive) avoid({ x: o.x, y: o.y, r: 30 * e.bw }, 60, 1.5);
  if (p.alive) avoid({ x: p.x, y: p.y, r: 30 * e.bw }, 60, 1.5);
  if (LV.river) {
    const ne = riverNear(e.x, e.y), lim = RIVER_HALF - 60;
    if (ne.d > lim) { const q = river.pts[ne.i], k = (ne.d - lim) / 40 * 2.5, sg = Math.sign(ne.off); vx -= q.nx * sg * k; vy -= q.ny * sg * k; }
  } else {
    const rr = Math.hypot(e.x, e.y);
    if (rr > worldR - 250) { vx -= e.x / rr * 1.5; vy -= e.y / rr * 1.5; }
    if (LV.strait) { const lim = STRAIT_HALF - 150; if (Math.abs(e.y) > lim) vy -= Math.sign(e.y) * (Math.abs(e.y) - lim) / 40 * 2.5; }
  }
  const diff = wrap(Math.atan2(vy, vx) - e.h);
  e.h = wrap(e.h + clamp(diff, -e.turn * dt, e.turn * dt));
  const want = e.speedMax * sailFactor(e.h) * (1 - 0.45 * Math.min(1, Math.abs(diff) / 1.5));
  e.speed += clamp(want - e.speed, -ACCEL * dt, ACCEL * dt);
  e.x += (Math.cos(e.h) * e.speed + WIND.x * windS * WIND_DRIFT) * dt;
  e.y += (Math.sin(e.h) * e.speed + WIND.y * windS * WIND_DRIFT) * dt;
  collide(e);
  e.reload -= dt; telegraph(e, d);
  if (e.salvo > 0 && (e.salvo -= dt) <= 0 && p.alive) enemyFire(e);   // the boss's second gun
  if (p.alive && time > ENEMY_FIRST_SHOT && e.reload <= 0 && d < MAX_RANGE * ENEMY_RANGE && d > 60) {
    enemyFire(e);
    if (e.boss) { e.salvo = BOSS_SALVO_GAP; e.reload = rnd(BOSS_RELOAD_MIN, BOSS_RELOAD_MAX); }
    else e.reload = rnd(ENEMY_RELOAD_MIN, ENEMY_RELOAD_MAX);
  }
}

function updateBalls(dt) {
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    const pz = b.z;
    b.vz -= GRAVITY * dt;
    b.vx += WIND.x * windS * WIND_BALL * dt; b.vy += WIND.y * windS * WIND_BALL * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    b.age += dt; b.dz = mix(b.dz0, seaH(b.x, b.y), clamp(b.age / b.T, 0, 1));   // drawn from the real gun down to the real water
    if ((b.puffT -= dt) <= 0) { b.puffT = 0.03; smoke(b.x, b.y, b.z + b.dz, b.owner.player ? 0.9 : 1.3, 0.7, b.owner.player ? 0.85 : 0.4, { vz: 1, a: 0.32 }); }
    let gone = false;
    for (const s of b.owner.player ? enemies : [p]) {
      // the boss is hit below her deck line; a ball that drops in through the deck does double damage
      const top = s.boss ? 7 * s.sc : s.battery ? BATTERY_Z + 12 : 15 * s.sc;
      if (!s.alive || b.z >= top || !shipHit(s, b.x, b.y)) continue;
      gone = true;
      const deck = s.boss && pz >= top;
      const hz = Math.max(4, b.z); impact(b.x, b.y, hz, deck ? 1.7 : 1); splinters(b.x, b.y, hz, deck ? 26 : 15, s.battery ? '#9a968c' : '#7a5530');
      if (s.player) { SND.hit(s.x, s.y, true); damage(DMG_CANNON, 'cannonball hit'); }
      else {
        stats.hits++;
        const n = s.boss ? BOSS_SHOT_DMG * (deck ? 2 : 1) : PLAYER_SHOT_DMG;
        s.hp -= n;
        floatText(b.x, b.y, top + 10, deck ? `−${n} ×2` : `−${n}`, deck ? '#ff9f1c' : '#ffd166', deck);
        shake = Math.max(shake, deck ? 3 : 1.5);
        if (s.boss) setBossHp();
        if (s.hp <= 0) sink(s); else { SND.hit(s.x, s.y); say(deck ? `Deck hit! Double damage` : `Hit the ${s.name}!`); }
      }
      break;
    }
    // your cannonballs can hit a crocodile, lurking (just its eyes showing) or mid-lunge
    if (!gone && b.owner.player) for (let j = crocs.length - 1; j >= 0; j--) {
      const c = crocs[j], dx = b.x - c.x, dy = b.y - c.y, cs = Math.cos(c.h), sn = Math.sin(c.h);
      const a = dx * cs + dy * sn, w = -dx * sn + dy * cs;
      if (b.z > c.z + 14 || a < -30 || a > 22 || Math.abs(w) > 10) continue;
      gone = true; crocs.splice(j, 1);
      splash(c.x, c.y, true); impact(c.x, c.y, 5, 0.8);
      floatText(c.x, c.y, c.z + 20, 'Croc!', '#9fe870', true);
      SND.hit(c.x, c.y); say('Got the crocodile!');
      break;
    }
    if (!gone) for (const o of islands) {
      if (b.z < 8 && Math.hypot(b.x - o.x, b.y - o.y) < o.r) { gone = true; dirt(b.x, b.y, LV.sand); break; }
    }
    if (!gone) for (const o of rocks) {
      if (b.z < o.h && Math.hypot(b.x - o.x, b.y - o.y) < o.r) { gone = true; dirt(b.x, b.y, LV.rock[2], b.z); break; }
    }
    if (!gone && b.z <= 0) {
      gone = true;
      if (onLand(b.x, b.y)) dirt(b.x, b.y, LV.ground || LV.sand);
      else {
        splash(b.x, b.y, true); SND.splash(b.x, b.y, 0.8);
        if (!b.owner.player && p.alive && Math.hypot(b.x - p.x, b.y - p.y) < 52) { shake = Math.max(shake, 3); bigSplash(b.x, b.y, 0.6); floatText(p.x, p.y, 34, 'Close!', '#d8f1ff'); }   // near enough to soak the deck
      }
    }
    if (gone) balls.splice(i, 1);
  }
}

// North Sea: lightning aimed where you're heading, with a glowing warning ring first
function updateStorm(dt) {
  if (!storm) return;
  storm.amb -= dt;
  if (storm.amb <= 0) { flashW = Math.max(flashW, 0.12); storm.amb = rnd(4, 9); setTimeout(() => SND.thunder(0.35), 400 + Math.random() * 900); }
  if (!storm.warn) {
    storm.timer -= dt;
    if (storm.timer <= 0 && p.alive && state === 'play') {
      const a = Math.random() * 2 * Math.PI, d = Math.random() * 50, lead = p.speed * LIGHTNING_WARN * 0.45;
      storm.warn = { x: p.x + Math.cos(p.h) * lead + Math.cos(a) * d, y: p.y + Math.sin(p.h) * lead + Math.sin(a) * d, t: LIGHTNING_WARN };
      SND.charge(storm.warn.x, storm.warn.y, LIGHTNING_WARN); if (Math.hypot(p.x - storm.warn.x, p.y - storm.warn.y) < LIGHTNING_R + 60) say('Lightning! Get clear', 1.6);
    }
  } else if ((storm.warn.t -= dt) <= 0) {
    const w = storm.warn;
    storm.warn = null; storm.timer = rnd(LIGHTNING_MIN, LIGHTNING_MAX);
    flashW = 0.5; bolt = { t: 0.45, paths: forkedBolt(w.x, w.y) }; flashLight(w.x, w.y, 60, 620, [7, 8.5, 12], 0.5);
    SND.thunder(1); bigSplash(w.x, w.y, 0.9); puff(K.GLOW, w.x, w.y, 6, { size: 46, life: 0.35, glow: 1, c: [0.7, 0.82, 1] }); for (let i = 0; i < 22; i++) spark(w.x, w.y, 4, 90, { c: [0.7, 0.85, 1] }); for (let i = 0; i < 6; i++) smoke(w.x + rnd(-9, 9), w.y + rnd(-9, 9), 5, 7, 2.2, 0.85, { a: 0.35 }); shake = Math.max(shake, 3);
    if (Math.hypot(p.x - w.x, p.y - w.y) < LIGHTNING_R + 10) damage(DMG_LIGHTNING, 'struck by lightning');
  }
}

// Nile: a crocodile surfaces ahead of you, stalks for a moment, then lunges
function updateCrocs(dt) {
  if (!LV.crocs) return;
  crocTimer -= dt;
  if (crocTimer <= 0 && p.alive && state === 'play' && !crocs.length) {
    crocTimer = rnd(CROC_MIN, CROC_MAX);
    for (let k = 0; k < 20; k++) {
      const a = p.h + rnd(-0.9, 0.9), d = rnd(240, 320), x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
      if (riverNear(x, y).d < RIVER_HALF - 25) { crocs.push({ x, y, z: 0, h: Math.atan2(p.y - y, p.x - x), st: 'lurk', t: CROC_LURK, vx: 0, vy: 0, vz: 0 }); SND.bubbles(x, y, CROC_LURK); say('Crocodile!', 1.1); break; }
    }
  }
  for (let i = crocs.length - 1; i >= 0; i--) {
    const c = crocs[i];
    if (c.st === 'lurk') {
      if (!c.aim) {
        c.h = Math.atan2(p.y - c.y, p.x - c.x);
        c.x += Math.cos(c.h) * 20 * dt; c.y += Math.sin(c.h) * 20 * dt;
        if (c.t <= CROC_LOCK) {   // where you'll be if you hold your course, as far as it can leap
          const T = CROC_LOCK + 1, tx = p.x + Math.cos(p.h) * p.speed * T - c.x, ty = p.y + Math.sin(p.h) * p.speed * T - c.y, d = Math.hypot(tx, ty) || 1, k = Math.min(1, CROC_REACH / d);
          c.aim = { x: c.x + tx * k, y: c.y + ty * k }; c.h = Math.atan2(ty, tx);
        }
      }
      if (Math.random() < dt * 4) ripple(c.x + rnd(-6, 6), c.y + rnd(-6, 6), 15, 1);
      if ((c.t -= dt) > 0) continue;
      if (!p.alive) { crocs.splice(i, 1); continue; }
      const T = 1.0; c.vx = (c.aim.x - c.x) / T; c.vy = (c.aim.y - c.y) / T; c.vz = 220 * T / 2;
      c.st = 'lunge'; c.air = 0; splash(c.x, c.y, true); SND.splash(c.x, c.y, 0.7); SND.snap(c.x, c.y);
    } else {
      c.air += dt; c.vz -= 220 * dt; if (Math.random() < dt * 40) puff(K.SPRAY, c.x + rnd(-8, 8), c.y + rnd(-8, 8), c.z, { vz: -10, size: rnd(0.6, 1.5), life: 0.6, heavy: 0.8, a: 0.8 }); c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
      if (!c.bit && p.alive && c.z < 22 && shipHit(p, c.x, c.y)) { c.bit = true; damage(DMG_CROC, 'crocodile bite!'); c.vx *= -0.3; c.vy *= -0.3; }
      if (c.z <= 0 && c.vz < 0) { splash(c.x, c.y, true); SND.splash(c.x, c.y, 0.8); crocs.splice(i, 1); }
    }
  }
}

// Open ocean: every so often a big wave rolls through. Meet it bow (or stern) on and you ride over it;
// caught side-on it shoves you along, sets the ship rolling and costs hp
function updateRogues(dt) {
  if (!LV.rogue) { SEA.rogueA[0] = SEA.rogueA[1] = 0; return; }
  if ((rogueTimer -= dt) <= 0 && p.alive && state === 'play') {
    rogueTimer = rnd(ROGUE_MIN, ROGUE_MAX);
    const a = Math.random() * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a);
    rogues.push({ dx, dy, ox: p.x - dx * 700, oy: p.y - dy * 700, s: 0, hit: false, warned: false });   // s = how far the crest has run
  }
  for (const s of [p, ...enemies]) s.lift = 0;
  for (let i = rogues.length - 1; i >= 0; i--) {
    const w = rogues[i];
    w.s += ROGUE_SPEED * dt;
    for (const s of [p, ...enemies]) {
      const along = (s.x - w.ox) * w.dx + (s.y - w.oy) * w.dy - w.s, lat = -(s.x - w.ox) * w.dy + (s.y - w.oy) * w.dx;
      if (Math.abs(lat) > 700) continue;
      s.lift = Math.max(s.lift, 40 * Math.max(0, 1 - Math.abs(along) / 110));
      if (!s.player || !p.alive) continue;
      if (!w.warned && along < 320) { w.warned = true; say('Big wave coming! Turn into it', 2); SND.rumble(2.2); }
      if (!w.hit && Math.abs(along) < 15) {
        w.hit = true;
        const side = Math.abs(Math.sin(p.h - Math.atan2(w.dy, w.dx)));   // 0 = end-on, 1 = broadside
        if (side < Math.sin(WAVE_SAFE * DEG)) { splash(p.x + Math.cos(p.h) * 24, p.y + Math.sin(p.h) * 24, true); SND.splash(p.x, p.y, 1); say('Rode over the wave!'); continue; }
        p.kx += w.dx * ROGUE_PUSH; p.ky += w.dy * ROGUE_PUSH; p.kick = 1;
        shake = Math.max(shake, 5); bigSplash(p.x, p.y, 1.5); SND.crash(); damage(DMG_WAVE, 'hit side-on by a wave');
      }
    }
    if (w.s > 1500) rogues.splice(i, 1);
  }
  for (let j = 0; j < 2; j++) { const w = rogues[j]; SEA.rogueA[j] = w ? 48 * smooth(0, 260, w.s) * smooth(1500, 1150, w.s) : 0; if (w) SEA.rogue[j] = [w.ox + w.dx * w.s, w.oy + w.dy * w.s, w.dx, w.dy]; }   // the sea itself rears up
}

// wakes, spray off the bow, smoke and flame from a hurt ship, and a sinking one's last bubbles
function updateTrails(dt) {
  for (const s of [p, ...enemies]) {
    s.recoil = (s.recoil || 0) * Math.exp(-5 * dt);
    if (s.battery) continue;
    const c = Math.cos(s.h), sn = Math.sin(s.h), sp = Math.abs(s.speed), T = s.trail = s.trail || [], z = s.pose ? s.pose.z : 0;
    while (T.length && time - T[0].t > WAKE_LIFE) T.shift();
    if (!s.alive) {
      if (s.sinking < SINK_TIME - 1) {
        const u = s.sinking, R1 = () => rnd(-20, 20) * s.sc, a = R1(), b = rnd(-6, 6) * s.bw, x = s.x + c * a - sn * b, y = s.y + sn * a + c * b;
        if (Math.random() < dt * 9) splash(x, y, false, true); if (u < 4.5 && Math.random() < dt * 24) flameLick(x, y, Math.max(3, z + 9 * s.sc), 4 * Math.sqrt(s.sc)); if (Math.random() < dt * 11) smoke(x, y, Math.max(3, z + 10 * s.sc), 6 * Math.sqrt(s.sc), 3.4, rnd(0.12, 0.4), { vz: rnd(12, 26) });
        if (Math.random() < dt * 1.2) ripple(x, y, 40, 2);
      }
      continue;
    }
    const lp = T[T.length - 1], sx = s.x - c * 17 * s.sc, sy = s.y - sn * 17 * s.sc;
    if (!lp || Math.hypot(sx - lp.x, sy - lp.y) > 9 || time - lp.t > 0.5) T.push({ x: sx, y: sy, nx: -sn, ny: c, t: time, sp: clamp(sp / 55, 0, 1.1) });
    // the bow throws more spray the faster she goes, the harder she pitches and the tighter she turns
    const slam = s.pose && s.pose.pitch < (s.lp || 0) ? 1 : 0.25, turning = s.player ? Math.abs(s.turnS) : 0; s.lp = s.pose ? s.pose.pitch : 0;
    if (sp > 25 && Math.random() < dt * (sp / 80) * (6 + 10 * slam * Math.min(3, LK.amp) + 16 * turning)) {
      const side = turning > 0.4 ? (s.turnS > 0 ? -1 : 1) : Math.random() < 0.5 ? -1 : 1, v = rnd(12, 32) * (0.7 + 0.3 * s.bw);
      puff(K.SPRAY, s.x + (c * 24 + sn * side * 3) * s.sc, s.y + (sn * 24 - c * side * 3) * s.sc, z + 2, { vx: c * sp * 0.6 + sn * side * v, vy: sn * sp * 0.6 - c * side * v, vz: rnd(14, 40) * (0.6 + 0.5 * slam), size: rnd(1.2, 2.8) * s.bw, grow: 1.4, life: rnd(0.5, 0.95), heavy: 0.5, a: 0.55, c: [0.96, 0.99, 1] });
    }
    const hurt = 1 - clamp(s.hp / s.maxHp, 0, 1);
    if (hurt >= 0.34 && Math.random() < dt * 9 * hurt) { const a = rnd(-12, 10) * s.sc, b = rnd(-4, 4) * s.bw; smoke(s.x + c * a - sn * b, s.y + sn * a + c * b, z + 10 * s.sc, 3.4 * Math.sqrt(s.sc), 2.8, rnd(0.15, 0.32), { a: s.player ? 0.28 : 0.45, vz: rnd(9, 18) }); if (hurt > 0.6) flameLick(s.x + c * a - sn * b, s.y + sn * a + c * b, z + 9 * s.sc, 2.2 * Math.sqrt(s.sc)); }
  }
}
const flameLick = (x, y, z, r) => puff(K.FLAME, x, y, z, { vx: rnd(-3, 3), vy: rnd(-3, 3), vz: rnd(9, 20), size: r * rnd(0.6, 1.2), grow: -0.4, life: rnd(0.35, 0.7), glow: 0.9, c: [1, rnd(0.4, 0.62), 0.14], a: 0.85, asp: 1.3, rot: rnd(-0.4, 0.4) });
function impact(x, y, z, k) { flashLight(x, y, z + 6, 170 * k, [8, 5, 2], 0.25); puff(K.GLOW, x, y, z, { size: 13 * k, life: 0.16, glow: 1, c: [1, 0.75, 0.4] }); for (let i = 0; i < 4 * k; i++) puff(K.FLAME, x, y, z, { vx: rnd(-22, 22), vy: rnd(-22, 22), vz: rnd(5, 30), size: rnd(3, 6) * k, life: rnd(0.2, 0.45), glow: 0.9, c: [1, 0.55, 0.2] }); for (let i = 0; i < 6 * k; i++) smoke(x, y, z, 4 * k, 1.8, rnd(0.25, 0.5), { vx: rnd(-14, 14), vy: rnd(-14, 14) }); for (let i = 0; i < 14 * k; i++) spark(x, y, z, 70); }
function dirt(x, y, color, z) { const q = z === undefined ? Math.max(1, landZ(x, y)) : z, c = hex01(color); SND.thud(x, y); for (let i = 0; i < 12; i++) { const a = Math.random() * 6.28, v = rnd(4, 32); puff(K.CHIP, x, y, q + 1, { vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(25, 75), size: rnd(0.6, 1.7), grow: 0, life: rnd(0.6, 1.2), heavy: 1, asp: 2.2, spin: rnd(-9, 9), c: c.map(k => k * rnd(0.6, 1)) }); } for (let i = 0; i < 6; i++) smoke(x, y, q + 2, 4, 1.8, 1, { c: c.map(k => k * 0.95), a: 0.5 }); }
// a jagged main stroke with a few branches: lists of points from cloud to sea
function forkedBolt(x, y) {
  const main = [], n = 15, x0 = x + rnd(-130, 130), y0 = y + rnd(-130, 130); for (let i = 0; i <= n; i++) { const f = i / n, j = 24 * Math.sin(Math.PI * f) + (i && i < n ? 9 : 0); main.push([mix(x0, x, f) + rnd(-j, j), mix(y0, y, f) + rnd(-j, j), mix(640, 0, f)]); } main.w = 1;
  const out = [main]; for (let k = 0; k < 5; k++) { let q = main[2 + Math.floor(Math.random() * 9)]; const b = [q], dx = rnd(-26, 26), dy = rnd(-26, 26); for (let i = 0; i < 5; i++) { q = [q[0] + dx + rnd(-13, 13), q[1] + dy + rnd(-13, 13), q[2] - rnd(14, 34)]; b.push(q); } b.w = 0.45; out.push(b); } return out;
}
function fireworks(dt) {
  if ((fwT -= dt) > 0) return; fwT = rnd(0.35, 0.95);
  const a = cam.h + rnd(-0.55, 0.55), d = rnd(300, 560), x = cam.x + Math.cos(a) * d, y = cam.y + Math.sin(a) * d, z = rnd(110, 210), c = [[1, 0.16, 0.12], [1, 0.62, 0.08], [0.12, 0.5, 1], [0.16, 0.9, 0.3], [0.95, 0.2, 0.8]][Math.floor(Math.random() * 5)], v = rnd(45, 75);
  flashLight(x, y, z, 520, c.map(q => q * 4), 0.7); puff(K.GLOW, x, y, z, { size: 26, life: 0.25, glow: 1, c }); SND.boom(x, y, 0.7);
  for (let i = 0; i < 46; i++) { const u = Math.random() * 2 - 1, b = Math.random() * 6.28, r = Math.sqrt(1 - u * u) * v; puff(K.GLOW, x, y, z, { vx: Math.cos(b) * r, vy: Math.sin(b) * r, vz: u * v, size: 4.4, grow: -0.6, life: rnd(1, 1.8), glow: 0.45, c, heavy: 0.16, drag: 1.1, hold: 0.4 }); }
}
function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const q = parts[i];
    q.t += dt;
    if (q.t >= q.life) { parts.splice(i, 1); continue; }
    q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
    if (q.heavy) { q.vz -= 200 * q.heavy * dt; if (q.z < 0 && q.vz < 0 && !q.text) { if (q.k === K.CHIP && Math.random() < 0.3 && !onLand(q.x, q.y)) ripple(q.x, q.y, 6, 0.8); parts.splice(i, 1); continue; } }
    if (q.windy) { const k = Math.min(1, dt * 1.3); q.vx += (WIND.x * windS * 34 - q.vx) * k; q.vy += (WIND.y * windS * 34 - q.vy) * k; }
    const f = Math.exp(-(q.drag || (q.heavy ? 0.2 : 1)) * dt); q.vx *= f; q.vy *= f; if (q.drag) q.vz *= f;
  }
  for (let i = ripples.length - 1; i >= 0; i--) if ((ripples[i].t += dt) >= ripples[i].life) ripples.splice(i, 1);
}
function updateFlash(dt) { flash = Math.max(0, flash - dt); flashW = Math.max(0, flashW - dt * 1.4); LIGHT.t += dt; if (bolt && (bolt.t -= dt) <= 0) bolt = null; }

function update(dt) {
  time += dt; SEA.t += dt;
  shake = Math.max(0, shake - dt * 12); updateFlash(dt);
  msgT = Math.max(0, msgT - dt); titleT = Math.max(0, titleT - dt);
  updateWind(dt);
  updatePlayer(dt);
  for (const e of enemies) updateEnemy(e, dt);
  updateStorm(dt);
  updateCrocs(dt);
  updateRogues(dt);
  updateBalls(dt);
  updateTrails(dt);
  updateParts(dt); updateLife(dt); if (won) fireworks(dt);
  p.sailA += ((Object.values(ptrs).some(o => o.kind === 'aim') || aim.lock > 0.5 ? 0.30 : 0.62) - p.sailA) * Math.min(1, dt * 5);   // your sails thin out while you aim
  // ships pushing each other apart
  const all = [p, ...enemies].filter(s => s.alive && !s.battery);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, m = 17 * (a.bw + b.bw);
    if (d < m) { const k = (m - d) / 2; a.x -= dx / d * k; a.y -= dy / d * k; b.x += dx / d * k; b.y += dy / d * k; const drag = Math.pow(0.9, dt * 60); a.speed *= drag; b.speed *= drag; }
  }
  if (state === 'play') {
    if (!p.alive) { state = 'ending'; endTimer = 3.2; }
    else if (enemies.every(e => !e.alive)) {
      state = 'ending'; endTimer = 3.6; won = true;
      say(level + 1 < LEVELS.length ? 'Victory! On to the next sea' : 'Victory! Every sea is yours', 3);
    }
  } else if (state === 'ending') {
    endTimer -= dt;
    if (endTimer <= 0) endGame(won ? 'win' : 'sunk');
  }
  // camera eases round behind the ship
  cam.h = wrap(cam.h + wrap(p.h - (p.turnS || 0) * CAM_LEAD - cam.h) * Math.min(1, (time < 2 ? 1.6 + 1.7 * time : 5) * dt));
  cam.c = Math.cos(cam.h); cam.s = Math.sin(cam.h);
  const jolt = () => (Math.random() - 0.5) * shake * CALM;
  cam.x = p.x - cam.c * CAM_BACK + cam.s * CAM_SIDE + jolt(); cam.y = p.y - cam.s * CAM_BACK - cam.c * CAM_SIDE + jolt();
  const cz = Math.max(CAM_UP + Math.sin(time * 0.9) * 2.5 * (LV.swell || 1) + (p.lift || 0) * 0.6, seaH(cam.x, cam.y) + 26); cam.z += (cz - cam.z) * Math.min(1, 6 * dt) + jolt();
}

// ================= what you see: warnings and aiming marks in the world, then the dials on top =================
const SERIF = '"Hoefler Text", Palatino, "Palatino Linotype", Georgia, serif', SANS = '-apple-system, system-ui, "Segoe UI", sans-serif';
let tilt = 0;
// a world point on the screen, with the view's roll
function spot(x, y, z) {
  const q = project(x, y, z); if (!q) return null;
  const c = Math.cos(tilt), s = Math.sin(tilt), a = q.x - W / 2, b = q.y - H / 2; q.x = W / 2 + a * c - b * s; q.y = H / 2 + a * s + b * c; return q;
}
const flightLeft = b => (b.vz + Math.sqrt(Math.max(0, b.vz * b.vz + 2 * GRAVITY * Math.max(0, b.z)))) / GRAVITY;
// would a ball landing at (x, y) in t seconds hit ship s if she holds her course?
const wouldHit = (s, x, y, t) => shipHit(s, x - Math.cos(s.h) * s.speed * t, y - Math.sin(s.h) * s.speed * t);
let aim = { lock: 0, on: null, near: null, was: false, T: 0 }, threats = [];

// your gun: a line of light running along the shot's path to a reticle that closes up and turns red when the shot would land
function markAim(dt) {
  if (!p.alive || state !== 'play') { aim.near = aim.on = null; aim.lock = 0; return; }
  const pts = aimPath(), n = pts.length, [lx, ly] = pts[n - 1], z1 = seaH(lx, ly), a = p.h - p.bearing + sway().b, z0 = (p.pose ? p.pose.z : 0) + muzzle(p) + 10;
  const sw = sway(), e = clamp(p.elev + sw.e, MIN_ELEV, MAX_ELEV) * DEG, vz = BALL_SPEED * Math.sin(e); aim.T = (vz + Math.sqrt(vz * vz + 2 * GRAVITY * 10)) / GRAVITY;
  aim.on = null; let best = 150; aim.near = null;
  for (const q of enemies) {
    if (!q.alive) continue;
    const px = q.x + Math.cos(q.h) * q.speed * aim.T, py = q.y + Math.sin(q.h) * q.speed * aim.T, d = Math.hypot(px - lx, py - ly);
    if (wouldHit(q, lx, ly, aim.T)) aim.on = q; if (d < best) { best = d; aim.near = q; }
  }
  if (aim.on) aim.near = aim.on;
  aim.lock += ((aim.on ? 1 : 0) - aim.lock) * Math.min(1, dt * 12);
  if (aim.on && !aim.was && p.reload < 0.5) SND.lock(); aim.was = !!aim.on;
  const L = aim.lock, ready = p.reload <= 0, col = [mix(1, 1, L), mix(0.83, 0.22, L), mix(0.42, 0.16, L)], dim = ready ? 1 : 0.6; aim.x = lx; aim.y = ly; aim.z = z1;
  // the path: short dashes that flow towards the target
  const P = [[p.x + Math.cos(a) * 17, p.y + Math.sin(a) * 17, z0 + 1], ...pts.map(([x, y, z], i) => [x, y, z + mix(z0 - 10, z1, (i + 1) / n)])], N = 44, run = (time * (1.1 + L * 1.4)) % 1;
  for (let i = 0; i < N; i++) {
    const f = (i + run) / N * n, k = Math.min(n - 1, Math.floor(f)), g = f - k, A = P[k], B = P[k + 1], u = 0.42, at = q => [mix(A[0], B[0], q), mix(A[1], B[1], q), mix(A[2], B[2], q)], m = at(g), w = Math.max(0.6, Math.hypot(m[0] - cam.x, m[1] - cam.y) * 0.0034);
    beam(m, at(Math.min(1.0, g + u * n / N * 1.6)), w, w, col, dim * (0.30 + 0.6 * f / n) * smooth(0, 2, f), undefined, true);
  }
  const far = Math.hypot(lx - cam.x, ly - cam.y), r = clamp(far * 0.042, 16, 30);
  decal(0, lx, ly, r, { par: [L, 1 - p.reload / RELOAD, readyPulse, 0], col, fade: ready ? 1 : 0.7, over: true, lift: 1.2 });
  // where the shot would go in a calm, joined to where the wind will carry it
  const calm = aimPath(true).pop(), off = Math.hypot(calm[0] - lx, calm[1] - ly);
  if (off > 9) {
    decal(4, calm[0], calm[1], r * 0.6, { fade: 0.5, col: [0.8, 0.93, 1] }); const m = Math.max(2, Math.round(off / 9));
    for (let i = 0; i < m; i++) { const f = (i + (time * 1.2) % 1) / m; decal(7, mix(calm[0], lx, f), mix(calm[1], ly, f), 3.6, { rot: Math.atan2(ly - calm[1], lx - calm[0]), fade: 0.65 * Math.sin(Math.PI * f), col: [0.8, 0.93, 1] }); }
  }
  // a moving target's ghost: chevrons showing where she'll be when the ball comes down
  const q = aim.near;
  if (q && !q.battery && Math.abs(q.speed) > 8) for (let i = 1; i <= 3; i++) { const f = aim.T * i / 3 * q.speed + 30 * q.sc; decal(7, q.x + Math.cos(q.h) * f, q.y + Math.sin(q.h) * f, 6 + (i === 3 ? 3 : 0), { rot: q.h, col: [1, 0.83, 0.42], fade: 0.35 + 0.2 * i }); }
}

// everything that is about to hurt you
function markDangers(dt) {
  threats = [];
  if (state !== 'play' || !p.alive) return;
  // guns being laid on you: ports glow, a sight line reaches out, then she fires
  for (const e of enemies) {
    e.rim = [0, 0, 0, 0]; e.glow = 0; if (!e.alive) continue;
    const k = e.tele || 0; if (aim.on === e) e.rim = [1, 0.5, 0.15, 0.55]; if (k <= 0) continue;
    const pu = 0.65 + 0.35 * Math.sin(time * (10 + 22 * k)); e.glow = k * pu; e.rim = [1, 0.10, 0.04, 0.9 * k * pu];
    const a = Math.atan2(p.y - e.y, p.x - e.x), d = Math.hypot(p.x - e.x, p.y - e.y), zz = (e.battery ? BATTERY_Z + 6 : 13 * e.sc), N = 18, reach = smooth(0, 0.7, k);
    for (let i = 0; i < N; i++) { const f = (i + (time * 1.6) % 1) / N, g = f + 0.5 / N; if (g > reach) break; const at = q => [e.x + Math.cos(a) * d * q, e.y + Math.sin(a) * d * q, mix(zz, 11, q) + 8 * Math.sin(Math.PI * q)]; const w = 0.5 + d * 0.0013; beam(at(f), at(g), w, w, [1, 0.13, 0.06], 0.75 * k * pu * smooth(0, 0.1, f) * smooth(1, 0.9, f), undefined, true); }
    threats.push({ x: e.x, y: e.y, k: 0.5 * k, c: '255,60,40' });
  }
  // shot in the air: a ring closing on the spot where it will fall
  for (const b of balls) {
    if (b.owner.player) continue;
    const t = flightLeft(b), w = 0.5 * WIND_BALL * windS * t * t, x = b.x + b.vx * t + WIND.x * w, y = b.y + b.vy * t + WIND.y * w, f = clamp(1 - t / b.T, 0, 1), hit = wouldHit(p, x, y, t);
    if (Math.hypot(x - p.x, y - p.y) > 700) continue;
    decal(1, x, y, 40, { par: [f, hit ? 1 : 0, 0, 0], col: hit ? [1, 0.12, 0.08] : [1, 0.52, 0.12], over: true, lift: 1 });
    if (hit) threats.push({ x: b.x, y: b.y, k: 0.55 + 0.45 * f, c: '255,40,40' });
  }
  if (storm && storm.warn) {
    const w = storm.warn, k = 1 - w.t / LIGHTNING_WARN, R0 = LIGHTNING_R + 10, d = Math.hypot(p.x - w.x, p.y - w.y), inside = d < R0, seed = Math.floor(time * 22);
    decal(2, w.x, w.y, R0, { par: [k, 0, 0, 0], col: [0.72, 0.85, 1], over: true, lift: 1.4 });
    for (let j = 0; j < 3; j++) if (hash1(seed * 3 + j) < 0.35 + 0.6 * k) {   // feelers reaching down out of the cloud
      let q = [w.x + (hash1(j + seed) - 0.5) * 120, w.y + (hash1(j + seed + 9) - 0.5) * 120, 430]; const n = 4 + Math.floor(k * 7);
      for (let i = 0; i < n; i++) { const f = 1 / (13 - i), r = [mix(q[0], w.x, f) + (hash1(seed + i * 7 + j * 31) - 0.5) * 34, mix(q[1], w.y, f) + (hash1(seed + i * 5 + j * 17) - 0.5) * 34, q[2] - 33]; beam(q, r, 1.5, 1.2, [0.7, 0.82, 1], 0.35 + 0.4 * k, undefined, true); q = r; }
    }
    if (d < R0 + 40 && p.pose) for (let i = 0; i < 3; i++) {   // St Elmo's fire on your masts
      const m = M4.pt(p.pose.M, RIGGING[i].a, 0, RIGGING[i].h + 2); beam([m[0], m[1], m[2] - 1], [m[0], m[1], m[2] + 9 + 9 * k], 5, 1, [0.5, 0.7, 1], 0.9 * k);
      for (let j = 0; j < 3; j++) { const s = seed + i * 13 + j * 5, l = 5 + 9 * k; beam(m, [m[0] + (hash1(s) - 0.5) * l * 2, m[1] + (hash1(s + 1) - 0.5) * l * 2, m[2] + hash1(s + 2) * l], 0.6, 0.2, [0.75, 0.88, 1], 0.5 + 0.5 * k, 0, true); }
    }
    if (inside) {   // the quickest way out
      const u = d > 6 ? [(p.x - w.x) / d, (p.y - w.y) / d] : [Math.cos(p.h), Math.sin(p.h)]; for (let i = 0; i < 3; i++) { const f = (i + (time * 1.8) % 1) / 3; decal(7, p.x + u[0] * (26 + f * 34), p.y + u[1] * (26 + f * 34), 8, { rot: Math.atan2(u[1], u[0]), col: [0.45, 1, 0.65], fade: Math.sin(Math.PI * f), lift: 2 }); }
      threats.push({ all: 1, k: 0.35 + 0.5 * k, c: '190,215,255' });
    }
  }
  for (const c of crocs) if (c.st === 'lurk') {
    const k = 1 - c.t / CROC_LURK; decal(1, c.x, c.y, 34, { par: [k, 0, 0, 0], col: [1, 0.72, 0.15], fade: 0.85, over: true }); threats.push({ x: c.x, y: c.y, k: 0.3 + 0.35 * k, c: '255,170,40' });
    const q = c.aim || p, a = Math.atan2(q.y - c.y, q.x - c.x), d = Math.hypot(q.x - c.x, q.y - c.y); for (let i = 0; i < 4; i++) { const f = (i + (time * (1 + k * 2)) % 1) / 4; decal(7, c.x + Math.cos(a) * mix(30, d - 24, f), c.y + Math.sin(a) * mix(30, d - 24, f), 6, { rot: a, col: [1, 0.72, 0.15], fade: k * Math.sin(Math.PI * f) }); }
  }
  for (const c of crocs) if (c.aim && !c.bit) { const k = c.st === 'lurk' ? (CROC_LOCK - c.t) / (CROC_LOCK + 1) : (CROC_LOCK + c.air) / (CROC_LOCK + 1), hit = wouldHit(p, c.aim.x, c.aim.y, (CROC_LOCK + 1) * (1 - k)); decal(1, c.aim.x, c.aim.y, 32, { par: [clamp(k, 0, 1), hit ? 1 : 0, 0, 0], col: hit ? [1, 0.12, 0.08] : [1, 0.52, 0.12], over: true, lift: 1 }); }   // where it will land
  for (const w of rogues) if (w.warned && !w.hit) decal(5, p.x, p.y, 74, { par: [Math.atan2(w.dy, w.dx), p.h, WAVE_SAFE * DEG, 0], lift: 3, over: true });
}

function drawBolt() {
  if (!bolt) return;
  const f = bolt.t / 0.45, fl = (0.55 + 0.45 * Math.sin(time * 90)) * f;
  for (const path of bolt.paths) for (let i = 0; i < path.length - 1; i++) { const w = path.w; beam(path[i], path[i + 1], 2.4 * w, 2.4 * w, [0.95, 0.97, 1], 1.4 * fl, undefined, true); beam(path[i], path[i + 1], 15 * w, 15 * w, [0.45, 0.6, 1], 0.5 * fl); }
}
function drawTracers() {
  for (const b of balls) { const v = Math.hypot(b.vx, b.vy, b.vz), l = Math.min(b.age * v, b.owner.player ? 22 : 40) / v; beam([b.x, b.y, b.z + b.dz], [b.x - b.vx * l, b.y - b.vy * l, b.z + b.dz - (b.vz + GRAVITY * l * 0.5) * l], b.owner.player ? 1.3 : 2.4, 0.3, b.owner.player ? [1, 0.9, 0.7] : [1, 0.32, 0.1], b.owner.player ? 0.4 : 0.95, 0); if (!b.owner.player) beam([b.x, b.y, b.z + b.dz - 5], [b.x, b.y, b.z + b.dz + 5], 5, 5, [1, 0.35, 0.1], 0.5); }
}

// ---- on the glass: names, arrows, dials ----
function text(s, x, y, size, o = {}) {
  ctx.font = `${o.w || 800} ${size}px ${o.f || SANS}`; ctx.textAlign = o.al || 'center'; ctx.textBaseline = o.base || 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = o.lw || Math.max(2.5, size * 0.18); ctx.strokeStyle = o.sc || 'rgba(5,16,28,0.6)'; ctx.strokeText(s, x, y); ctx.fillStyle = o.c || '#fff'; ctx.fillText(s, x, y);
}
const enemyColor = e => e.sail === '#2c2c33' ? '#8a8a96' : e.sail;
function drawTargets() {
  for (const e of enemies) {
    if (!e.alive) continue;
    const top = e.battery ? BATTERY_Z + 34 : 60 * e.sc, q = spot(e.x, e.y, top), b = spot(e.x, e.y, 0); if (!q || !b || q.d > 1700) continue;
    const on = aim.near === e, k = aim.on === e ? 1 : 0, w = clamp((e.battery ? 26 : 34) * e.sc * q.k, 16, 150) * (1.12 - 0.12 * aim.lock), yT = q.y - 6, yB = b.y + 5 * b.k;
    if (on) {   // corner brackets round the ship you're laying on
      ctx.strokeStyle = k ? '#ff5a46' : 'rgba(255,214,120,0.75)'; ctx.lineWidth = k ? 3 : 2; ctx.lineCap = 'round'; const s = Math.min(16, w * 0.4); ctx.beginPath();
      for (const [sx, y, dy] of [[-1, yT, 1], [1, yT, 1], [-1, yB, -1], [1, yB, -1]]) { const x = q.x + sx * w; ctx.moveTo(x, y + dy * s); ctx.lineTo(x, y); ctx.lineTo(x - sx * s, y); } ctx.stroke();
      const r = Math.round(Math.hypot(e.x - p.x, e.y - p.y)); text(e.name.replace(/^./, c => c.toUpperCase()), q.x, yT - 25, 14, { f: SERIF, w: 700 }); text(k ? 'ON TARGET' : `${r} yd`, q.x, yT - 10, 11, { c: k ? '#ff8d7a' : '#ffe2a0' });
      if (e.maxHp > PLAYER_SHOT_DMG && !e.boss) { const n = Math.ceil(e.maxHp / PLAYER_SHOT_DMG), l = Math.ceil(e.hp / PLAYER_SHOT_DMG); for (let i = 0; i < n; i++) { ctx.fillStyle = i < l ? '#ff5a46' : 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.arc(q.x + (i - (n - 1) / 2) * 11, yB + 9, 3.6, 0, 7); ctx.fill(); } }
    }
    if (e.tele > 0) gunClock(clamp(q.x, 20, W - 20), Math.max(on ? yT - 48 : yT - 16, hudPad.t + (q.x < hudPad.l + 170 ? 178 : 60)), 12, e.tele);
  }
}
// a small red dial that fills as a gun is laid on you; it fires when full
function gunClock(x, y, r, k) {
  const pu = 1 + 0.12 * Math.sin(time * 24) * k; ctx.lineWidth = 3; ctx.fillStyle = `rgba(60,6,4,${0.55 + 0.2 * k})`; ctx.beginPath(); ctx.arc(x, y, r * pu, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.stroke(); ctx.strokeStyle = k > 0.75 ? '#fff' : '#ff4a36'; ctx.beginPath(); ctx.arc(x, y, r * pu, -Math.PI / 2, -Math.PI / 2 + 6.2832 * k); ctx.stroke(); text('!', x, y + 0.5, Math.round(r * 1.35), { c: k > 0.75 ? '#fff' : '#ff9a88', lw: 1 });
}
// a spot near the edge of the view in direction rel (0 = ahead), clear of the dials and the bars at the top
function edge(rel, m) {
  const tall = H > W, top = tall ? Math.max(hudPad.t + 196, H * 0.22 + 46) : hudPad.t + 58, bot = tall ? dial.y - dial.r - 26 : H - 44, my = (top + bot) / 2; let x = W / 2 + Math.sin(rel) * (W / 2 - m), y = my - Math.cos(rel) * (bot - top) / 2;
  for (const s of [dial, wheel]) { const d = Math.hypot(x - s.x, y - s.y), lim = s.r + 30; if (d < lim) y = s.y - Math.sqrt(Math.max(0, lim * lim - (x - s.x) ** 2)); }
  if (!tall && x < hudPad.l + 180) y = Math.max(y, hudPad.t + 180);
  return [x, y];
}
// a big arrow over the spot where your shot will land, the same size however far off it is. When that spot is out of view
// (your guns point abeam or astern), it moves to the edge of the screen and points the way, inside a ring so it isn't taken for a ship
function drawAim() {
  if (!p.alive || aim.x === undefined) return;
  const q = spot(aim.x, aim.y, aim.z), m = 24, on = aim.lock > 0.5, ready = p.reload <= 0;
  const under = (x, y, r) => [dial, wheel].find(s => Math.hypot(x - s.x, y - s.y) < s.r + r), see = q && q.x > m && q.x < W - m && q.y > m && q.y < H - m && !under(q.x, q.y, -6);
  ctx.save(); ctx.lineJoin = 'round'; ctx.fillStyle = on ? '#ff4a36' : '#ffd83d'; ctx.strokeStyle = 'rgba(8,16,28,0.9)'; ctx.globalAlpha = ready ? 1 : 0.7;
  if (see) ctx.translate(q.x, q.y - 9 - 3 * (1 + Math.sin(time * 5)));
  else {
    const rel = wrap(cam.h - Math.atan2(aim.y - p.y, aim.x - p.x)), e = edge(rel, 34), x = e[0] - Math.sin(rel) * 48; let y = e[1] + Math.cos(rel) * 48;
    const s = under(x, y, 28); if (s) y = s.y - Math.sqrt((s.r + 28) ** 2 - (x - s.x) ** 2);   // keep clear of the dials
    ctx.translate(x, y); ctx.beginPath(); ctx.arc(0, 0, 23, 0, 7); ctx.save(); ctx.fillStyle = 'rgba(8,24,42,0.7)'; ctx.fill(); ctx.strokeStyle = ctx.fillStyle = on ? '#ff4a36' : '#ffd83d'; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
    ctx.rotate(rel + Math.PI); ctx.translate(0, 15); ctx.scale(0.82, 0.82);
  }
  // tip at (0, 0), pointing down the screen
  ctx.beginPath(); for (const [x, y] of [[0, 0], [15, -18], [6, -18], [6, -36], [-6, -36], [-6, -18], [-15, -18]]) ctx.lineTo(x, y); ctx.closePath(); ctx.lineWidth = 5; ctx.stroke(); ctx.fill(); ctx.restore();
}
// arrows on the screen edge pointing at enemies you can't see
function drawPointers() {
  for (const e of enemies) {
    if (!e.alive) continue;
    const q = spot(e.x, e.y, 20);
    if (q && q.x > 20 && q.x < W - 20 && q.y > 20 && q.y < H - 20) continue;
    const rel = wrap(cam.h - Math.atan2(e.y - p.y, e.x - p.x));   // + = to the right
    // nearer ships get much bigger arrows: 2.2x inside 200, shrinking fast to 0.4x beyond 1400
    const far = clamp((Math.hypot(e.x - p.x, e.y - p.y) - 200) / 1200, 0, 1), sc = (0.45 + 1.6 * (1 - far) ** 2) * (e.boss ? 1.35 : 1), k = e.tele || 0;
    const [x, y] = edge(rel, 34);
    ctx.save(); ctx.translate(x, y); ctx.rotate(rel); ctx.scale(sc, sc);
    if (k) { ctx.globalAlpha = k; ctx.drawImage(glow('255,42,20', SPOT), -30, -32, 60, 60); ctx.globalAlpha = 1; }
    ctx.fillStyle = enemyColor(e); ctx.strokeStyle = k && Math.sin(time * 24) > 0 ? '#ff4a36' : '#fff'; ctx.lineWidth = 2 / sc; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(0, -14); ctx.quadraticCurveTo(4, 0, 11, 9); ctx.quadraticCurveTo(0, 4, -11, 9); ctx.quadraticCurveTo(-4, 0, 0, -14); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    if (k) gunClock(x - Math.sin(rel) * 34, y + Math.cos(rel) * 34, 12, k);
  }
  for (const w of rogues) if (w.warned && !w.hit) {   // a big wave: which way it's coming from and how long you have
    const along = (p.x - w.ox) * w.dx + (p.y - w.oy) * w.dy - w.s, rel = wrap(cam.h - Math.atan2(-w.dy, -w.dx)), [x, y] = edge(rel, 52), k = clamp(1 - along / 320, 0, 1);
    ctx.fillStyle = 'rgba(6,30,52,0.75)'; ctx.beginPath(); ctx.arc(x, y, 24, 0, 7); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.stroke(); ctx.strokeStyle = '#7fd8ff'; ctx.beginPath(); ctx.arc(x, y, 24, -Math.PI / 2, -Math.PI / 2 + 6.2832 * k); ctx.stroke(); ctx.font = `24px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText('🌊', x, y + 1);
  }
}
// soft glows, painted once at a small size and stretched to fit. (Building screen-sized gradients every frame made the
// browser stall for up to a tenth of a second each time an enemy took aim.)
const GLOWS = {};
function glow(c, spots) {
  const key = c + spots; if (GLOWS[key]) return GLOWS[key];
  const e = document.createElement('canvas'), n = 128; e.width = e.height = n; const g = e.getContext('2d'), f = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  for (const [q, a] of spots) f.addColorStop(q, `rgba(${c},${a})`); g.fillStyle = f; g.fillRect(0, 0, n, n); return GLOWS[key] = e;
}
const SPOT = [[0, 0.62], [0.5, 0.2], [1, 0]], VIGNETTE = [[0, 0], [0.6, 0], [1, 0.8]];
// the edge of the view glows on the side a threat is coming from
function drawThreats() {
  const R0 = Math.max(W, H) * 0.42;
  for (const t of threats) {
    ctx.globalAlpha = clamp(t.k, 0, 1) * (0.75 + 0.25 * Math.sin(time * 14));
    if (t.all) { ctx.drawImage(glow(t.c, VIGNETTE), -W * 0.2, -H * 0.2, W * 1.4, H * 1.4); continue; }
    const rel = wrap(cam.h - Math.atan2(t.y - p.y, t.x - p.x)); ctx.drawImage(glow(t.c, SPOT), W / 2 + Math.sin(rel) * W * 0.56 - R0, H / 2 - Math.cos(rel) * H * 0.56 - R0, R0 * 2, R0 * 2);
  }
  const low = clamp(1 - p.hp / 35, 0, 1); if (low > 0 && p.alive) { ctx.globalAlpha = 0.35 + 0.2 * Math.sin(time * 4); ctx.drawImage(glow('150,0,16', VIGNETTE), -W * 0.2, -H * 0.2, W * 1.4, H * 1.4); }
  ctx.globalAlpha = 1;
}

const DIAL = {};   // the dials' brass and glass are painted once per screen size
function dialArt(key, r, fn) {
  if (DIAL[key] && DIAL[key].r === r && DIAL[key].dpr === dpr) return DIAL[key].c;
  const c = document.createElement('canvas'), s = r * 2 + 24; c.width = c.height = Math.ceil(s * dpr); const g = c.getContext('2d'); g.scale(dpr, dpr); g.translate(s / 2, s / 2); fn(g, r); DIAL[key] = { r, dpr, c }; return c;
}
const brass = (g, r) => { const b = g.createLinearGradient(-r, -r, r, r); for (const [q, c] of [[0, '#f6dc9a'], [0.3, '#b98a3c'], [0.5, '#f0cf86'], [0.72, '#8c6426'], [1, '#d9b15e']]) b.addColorStop(q, c); return b; };
function rim(g, r) { const f = g.createRadialGradient(0, 0, r * 0.1, 0, 0, r); f.addColorStop(0, 'rgba(10,34,56,0.18)'); f.addColorStop(1, 'rgba(6,22,40,0.42)'); g.fillStyle = f; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.globalAlpha = 0.85; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 7; g.stroke(); g.strokeStyle = brass(g, r); g.lineWidth = 4.5; g.stroke(); g.globalAlpha = 1; }
const stamp = (c, x, y, rot) => { const s = c.width / dpr; ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.drawImage(c, -s / 2, -s / 2, s, s); ctx.restore(); };
const knobShade = (x, y, r) => ctx.drawImage(glow('0,0,0', [[0, 0.5], [0.72, 0.45], [1, 0]]), x - r * 1.3, y - r * 1.3 + 3, r * 2.6, r * 2.6);
function drawSticks() {
  // right: aiming (knob direction = where the cannon points, distance from the centre = range)
  stamp(dialArt('aim', dial.r, (g, r) => {
    rim(g, r); g.strokeStyle = 'rgba(255,240,205,0.5)'; g.lineWidth = 1.2; g.setLineDash([3, 5]); for (const f of [0.33, 0.66]) { g.beginPath(); g.arc(0, 0, r * AIM_REACH * f, 0, 7); g.stroke(); } g.setLineDash([]);
    for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, l = i % 6 === 0 ? 10 : 5; g.lineWidth = i % 6 === 0 ? 2.2 : 1; g.beginPath(); g.moveTo(Math.sin(a) * (r - 5), -Math.cos(a) * (r - 5)); g.lineTo(Math.sin(a) * (r - 5 - l), -Math.cos(a) * (r - 5 - l)); g.stroke(); }
    g.fillStyle = 'rgba(255,240,205,0.35)'; g.beginPath(); g.moveTo(0, -r * 0.17); g.quadraticCurveTo(r * 0.07, -r * 0.03, r * 0.05, r * 0.13); g.lineTo(-r * 0.05, r * 0.13); g.quadraticCurveTo(-r * 0.07, -r * 0.03, 0, -r * 0.17); g.fill();
  }), dial.x, dial.y);
  for (const e of enemies) if (e.alive) {   // pips round the rim: which way each enemy lies from your bow
    const b = p.h - Math.atan2(e.y - p.y, e.x - p.x), hot = e.tele > 0 && Math.sin(time * 24) > 0, inR = Math.hypot(e.x - p.x, e.y - p.y) < MAX_RANGE; ctx.fillStyle = hot ? '#ff3a28' : enemyColor(e); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.globalAlpha = inR || e.tele ? 1 : 0.55; ctx.beginPath(); ctx.arc(dial.x + Math.sin(b) * dial.r, dial.y - Math.cos(b) * dial.r, (inR ? 5.5 : 4) + (e.tele ? 2 : 0), 0, 7); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
  }
  const kr = dial.r * 0.31, kd = aimFrac() * dial.r * AIM_REACH, ax = dial.x + Math.sin(p.bearing) * kd, ay = dial.y - Math.cos(p.bearing) * kd, ready = p.reload <= 0, on = aim.lock;
  const lg = ctx.createLinearGradient(dial.x, dial.y, ax + 0.01, ay); lg.addColorStop(0, 'rgba(255,214,120,0.05)'); lg.addColorStop(1, on > 0.5 ? 'rgba(255,90,70,0.95)' : 'rgba(255,214,120,0.9)'); ctx.strokeStyle = lg; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(dial.x, dial.y); ctx.lineTo(ax, ay); ctx.stroke();
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(p.bearing); ctx.beginPath(); ctx.moveTo(0, -kr * 1.62); ctx.lineTo(kr * 0.52, -kr * 1.1); ctx.lineTo(-kr * 0.52, -kr * 1.1); ctx.closePath(); ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(8,16,28,0.85)'; ctx.stroke(); ctx.fillStyle = on > 0.5 ? '#ff4a36' : '#ffd83d'; ctx.fill(); ctx.restore();   // which way the gun points
  if (ready && readyPulse < 1) { ctx.strokeStyle = `rgba(255,220,140,${1 - readyPulse})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(ax, ay, kr * (1 + readyPulse * 0.7), 0, 7); ctx.stroke(); }
  const kg = ctx.createRadialGradient(ax - kr * 0.35, ay - kr * 0.45, kr * 0.1, ax, ay, kr); if (ready) { kg.addColorStop(0, on > 0.5 ? '#ff8a70' : '#f06a62'); kg.addColorStop(1, on > 0.5 ? '#d3180f' : '#a31c26'); } else { kg.addColorStop(0, '#8b8f97'); kg.addColorStop(1, '#474c55'); }
  knobShade(ax, ay, kr); ctx.fillStyle = kg; ctx.beginPath(); ctx.arc(ax, ay, kr, 0, 7); ctx.fill();
  ctx.strokeStyle = ready ? '#ffe0a0' : 'rgba(255,255,255,0.25)'; ctx.lineWidth = 3; ctx.stroke(); if (!ready) { ctx.strokeStyle = '#ffd166'; ctx.beginPath(); ctx.arc(ax, ay, kr, -Math.PI / 2, -Math.PI / 2 + 6.2832 * (1 - p.reload / RELOAD)); ctx.stroke(); }
  text('FIRE', ax, ay - kr * 0.16, Math.round(kr * 0.52), { lw: 2, sc: 'rgba(60,0,0,0.35)' }); text(`${Math.round(p.elev)}°`, ax, ay + kr * 0.40, Math.round(kr * 0.4), { w: 700, lw: 2, sc: 'rgba(60,0,0,0.35)' });
  // left: the ship's wheel. It turns with the helm; the knob is where your thumb is
  const helm = clamp(p.turnS || 0, -1, 1);
  stamp(dialArt('wheel', wheel.r, (g, r) => rim(g, r)), wheel.x, wheel.y);
  stamp(dialArt('spokes', wheel.r, (g, r) => {
    const wood = '#a8713a', dark = '#6f4520'; g.globalAlpha = 0.62; g.lineCap = 'round';
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, x = Math.sin(a), y = -Math.cos(a); g.strokeStyle = dark; g.lineWidth = r * 0.085; g.beginPath(); g.moveTo(x * r * 0.16, y * r * 0.16); g.lineTo(x * r * 0.88, y * r * 0.88); g.stroke(); g.strokeStyle = i === 0 ? '#f0cf86' : wood; g.lineWidth = r * 0.055; g.stroke(); }
    g.strokeStyle = dark; g.lineWidth = r * 0.15; g.beginPath(); g.arc(0, 0, r * 0.62, 0, 7); g.stroke(); g.strokeStyle = wood; g.lineWidth = r * 0.10; g.stroke(); g.strokeStyle = 'rgba(240,207,134,0.8)'; g.lineWidth = 1.5; g.stroke(); g.fillStyle = brass(g, r * 0.2); g.beginPath(); g.arc(0, 0, r * 0.17, 0, 7); g.fill();
  }), wheel.x, wheel.y, helm * 1.9);
  const kx = wheel.x + (wheel.active ? wheel.nx : 0) * wheel.r * 0.6, ky = wheel.y + (wheel.active ? wheel.ny : -p.target / SHIP_SPEED * (p.target > 0 ? 1 : 0)) * wheel.r * 0.6, wr = wheel.r * 0.36;
  const wg = ctx.createRadialGradient(kx - wr * 0.3, ky - wr * 0.4, wr * 0.1, kx, ky, wr); wg.addColorStop(0, '#fffdf4'); wg.addColorStop(1, '#d9cba6'); knobShade(kx, ky, wr); ctx.fillStyle = wg; ctx.beginPath(); ctx.arc(kx, ky, wr, 0, 7); ctx.fill(); ctx.strokeStyle = '#b98a3c'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#3a2a14'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${Math.round(wr * 0.62)}px ${SANS}`; ctx.fillText(Math.round(Math.abs(p.speed) / SHIP_SPEED * 10), kx, ky - wr * 0.12); ctx.font = `700 ${Math.round(wr * 0.34)}px ${SANS}`; ctx.fillText('knots', kx, ky + wr * 0.42);
}

// the wind gauge under the health bar: the arrow points where the wind blows (up = ahead on screen),
// the little hull is your heading, green when the wind lets you make full speed and red when you're pointing into it
function drawWindGauge() {
  const r = 26, x = hudPad.l + r + 4, y = hudPad.t + 100 + r;
  stamp(dialArt('wind', r, (g, q) => rim(g, q)), x, y);
  const hr = wrap(cam.h - p.h), f = sailFactor(p.h), good = clamp((f - SAIL_MIN) / (1 - SAIL_MIN), 0, 1);
  ctx.save(); ctx.translate(x, y); ctx.rotate(hr); ctx.fillStyle = `hsl(${Math.round(good * 120)},75%,55%)`;
  ctx.beginPath(); ctx.moveTo(0, -12); ctx.quadraticCurveTo(5.5, -2, 4, 9); ctx.lineTo(-4, 9); ctx.quadraticCurveTo(-5.5, -2, 0, -12); ctx.fill(); ctx.restore();
  const wr = wrap(cam.h - windA), dx = Math.sin(wr), dy = -Math.cos(wr), L1 = r * 0.82 + Math.sin(time * 6) * windS * 1.5, hw = 3 + 4 * windS;
  ctx.strokeStyle = ctx.fillStyle = '#fff'; ctx.lineWidth = 1.5 + 2.5 * windS; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - dx * L1, y - dy * L1); ctx.lineTo(x + dx * (L1 - hw), y + dy * (L1 - hw)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + dx * L1, y + dy * L1); ctx.lineTo(x + dx * (L1 - hw * 2) - dy * hw, y + dy * (L1 - hw * 2) + dx * hw); ctx.lineTo(x + dx * (L1 - hw * 2) + dy * hw, y + dy * (L1 - hw * 2) - dx * hw); ctx.closePath(); ctx.fill();
  text(windName(windS), x + r + 9, y, 12, { al: 'left' });
}

function drawRain() {
  if (!rain.length) for (let i = 0; i < 170; i++) { const n = Math.random(); rain.push({ x: Math.random() * W, y: Math.random() * H, l: mix(9, 34, n * n), s: mix(650, 1350, n), a: n }); }
  const slant = (0.1 + 0.6 * windS) * Math.sin(cam.h - windA);   // the rain slants with the wind across the view (+ = blowing to the right)
  for (const [lo, hi, w, c] of [[0, 0.7, 1, 'rgba(200,214,226,0.30)'], [0.7, 1, 1.8, 'rgba(225,235,244,0.38)']]) {
    ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath();
    for (const r of rain) {
      if (r.a < lo || r.a >= hi) continue; r.y += r.s * frameDt; r.x += r.s * slant * frameDt;
      if (r.y > H) { r.y = -r.l; r.x = Math.random() * (W + 100) - 50; } if (r.x < -20) r.x += W + 40; if (r.x > W + 20) r.x -= W + 40;
      ctx.moveTo(r.x, r.y); ctx.lineTo(r.x - r.l * slant, r.y - r.l);
    }
    ctx.stroke();
  }
}

function draw() {
  tilt = (Math.sin(time * 0.8) * 0.022 * (LV.swell || 1) + (p ? p.kick : 0) * 0.07 * Math.sin(time * 5)) * CALM;
  const playing = state === 'play' || state === 'ending';
  markAim(frameDt); markDangers(frameDt); drawBolt(); drawTracers();
  for (const r of ripples) decal(3, r.x, r.y, r.r, { par: [r.t / r.life, 0, 0, 0], fade: 0.85, lift: 0.8 });
  for (const s of [p, ...enemies]) if (s && !s.battery && s.alive) { const sp = clamp(Math.abs(s.speed) / 60, 0.15, 1); decal(6, s.x, s.y, 1, { rx: 33 * s.sc, ry: 14 * s.bw, rot: s.h, par: [sp, 0, 0, 0], fade: 0.8, lift: 0.5 }); }
  drawScene(tilt);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  if (LV.rain) drawRain();
  if (flashW > 0) { ctx.fillStyle = `rgba(225,235,255,${Math.min(0.24, flashW * 0.55) * CALM})`; ctx.fillRect(0, 0, W, H); }
  for (const q of parts) if (q.text) {   // hit numbers go on top of everything
    const s = spot(q.x, q.y, q.z); if (!s) continue; const f = q.t / q.life, pop = 1 + 0.5 * smooth(0.18, 0, f); ctx.globalAlpha = Math.min(1, (1 - f) * 2.5); text(q.text, s.x, s.y, Math.round(clamp(9 * s.k, 16, 32) * q.size * pop), { w: 900, c: q.color }); ctx.globalAlpha = 1;
  }
  if (playing) {
    if (state === 'play') drawThreats();
    if (state === 'play') { drawTargets(); drawPointers(); drawAim(); drawSticks(); drawWindGauge(); }
    if (titleT > 0) {   // the name of the sea as you sail into it
      const a = Math.min(1, titleT * 1.4, (3.4 - titleT) * 2.5), big = clamp(W * 0.11, 34, 76), y = H * 0.25; ctx.globalAlpha = Math.max(0, a); text(LV.name, W / 2, y, Math.round(big), { f: SERIF, w: 700, c: '#fff6dc', lw: 6 });
      const w = clamp(W * 0.3, 90, 220) * smooth(3.4, 2.6, titleT); ctx.strokeStyle = '#f0cf86'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(W / 2 - w, y + big * 0.62); ctx.lineTo(W / 2 + w, y + big * 0.62); ctx.stroke(); text(msg, W / 2, y + big * 0.62 + 20, 16, { w: 700 }); ctx.globalAlpha = 1;
    } else if (msgT > 0 && msg) { ctx.globalAlpha = Math.min(1, msgT * 2); text(msg, W / 2, W > H ? hudPad.t + 24 : H * 0.22, clamp(Math.round(W * 0.055), 19, 28), { f: SERIF, w: 700 }); ctx.globalAlpha = 1; }
  }
  if (flash > 0) { ctx.fillStyle = `rgba(200,20,40,${flash * 0.8 * CALM})`; ctx.fillRect(0, 0, W, H); }
}


// ---- input ----
const AIM_REACH = 0.82, TAP_SLOP = 10;   // knob travel as a fraction of the stick; px a tap may wander and still fire
// how far out the knob sits: the fraction of max range the current elevation reaches
const aimFrac = () => Math.sin(2 * p.elev * DEG);
function setAim(x, y) {
  const dx = x - dial.x, dy = y - dial.y, d = Math.hypot(dx, dy);
  if (d < 4) return;
  p.bearing = Math.atan2(dx, -dy);
  const f = clamp(d / (dial.r * AIM_REACH), Math.sin(2 * MIN_ELEV * DEG), 1);
  p.elev = clamp(Math.asin(f) / 2 / DEG, MIN_ELEV, MAX_ELEV);
}
function setMove(x, y) {
  let nx = (x - wheel.x) / wheel.r, ny = (y - wheel.y) / wheel.r;
  const d = Math.hypot(nx, ny);
  if (d > 1) { nx /= d; ny /= d; }
  wheel.nx = nx; wheel.ny = ny; wheel.active = true;
}
canvas.addEventListener('pointerdown', e => {
  if (state !== 'play') return;
  e.preventDefault();
  const x = e.clientX, y = e.clientY;
  if (x > W / 2) {
    if (Math.hypot(x - dial.x, y - dial.y) > dial.r * 1.3) return;
    ptrs[e.pointerId] = { kind: 'aim', sx: x, sy: y, t: performance.now(), moved: 0 };
  } else {
    ptrs[e.pointerId] = { kind: 'move' };
    setMove(x, y);
  }
});
window.addEventListener('pointermove', e => {
  const t = ptrs[e.pointerId];
  if (!t || state !== 'play') return;
  if (t.kind === 'aim') {
    t.moved = Math.max(t.moved, Math.hypot(e.clientX - t.sx, e.clientY - t.sy));
    if (t.moved >= TAP_SLOP) setAim(e.clientX, e.clientY);
  } else if (t.kind === 'move') setMove(e.clientX, e.clientY);
});
function release(e) {
  const t = ptrs[e.pointerId];
  if (!t) return;
  delete ptrs[e.pointerId];
  if (t.kind === 'aim' && t.moved < TAP_SLOP && performance.now() - t.t < 400) playerFire();
  if (t.kind === 'move' && !Object.values(ptrs).some(o => o.kind === 'move')) { wheel.active = false; wheel.nx = wheel.ny = 0; }
}
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', release);
window.addEventListener('keydown', e => {
  if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat && state === 'play') pause(!paused); return; }
  if (e.code === 'Space') {
    if (!paused && e.target.closest && e.target.closest('button, summary, a')) return;   // Space presses the button you have moved to
    e.preventDefault();
    if (paused) pause(false);
    else if (state === 'play') playerFire();
    else if (state !== 'ending') go(level);
    return;
  }
  keys[e.code] = true;
  if (e.code.startsWith('Arrow')) e.preventDefault();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
// let go of every key and stick: when the game pauses or its window loses focus, their release may never arrive
function letGo() { for (const k in ptrs) delete ptrs[k]; wheel.active = false; wheel.nx = wheel.ny = 0; for (const k in keys) keys[k] = false; }
window.addEventListener('blur', letGo);
// a button clicked during play gives the keyboard back, so Space still fires
for (const b of document.querySelectorAll('#hud button')) b.addEventListener('click', e => { if (e.detail) b.blur(); });
const unfocus = () => { if (document.activeElement) document.activeElement.blur(); };

function renderLevels() {
  $('levels').innerHTML = LEVELS.map((l, i) => {
    const sub = (l.boss ? `Boss: the ${BOSS.name}, ${BOSS_HP} hp · deck hits ×2` : `${l.enemies} enemy ships` + (l.strait ? ' + 3 gun batteries' : '')) + ` · ${windName(l.wind).toLowerCase()}` + (bests[i] ? ` · best ${fmtTime(bests[i])}` : '');
    return `<button class="lvl s${i}" data-l="${i}"><span class="em">${l.emoji}</span><span>${i + 1}. ${l.name}<small>${sub}</small></span></button>`;
  }).join('');
}
$('levels').addEventListener('click', e => {
  const b = e.target.closest('.lvl');
  if (!b) return;
  go(+b.dataset.l, b);
});
// building a sea takes a moment on a phone, so show that the tap landed first
function go(lv, btn) { if (go.busy || !glOK) return; go.busy = true; SND.unlock(); SND.tap(); if (btn) btn.classList.add('busy'); setTimeout(() => { try { startGame(lv); } finally { go.busy = false; if (btn) btn.classList.remove('busy'); } }, 40); }
$('againBtn').addEventListener('click', e => go(level, e.currentTarget));
$('nextBtn').addEventListener('click', e => go(level + 1, e.currentTarget));
$('levelsBtn').addEventListener('click', () => { state = 'menu'; won = false; SND.level(-1); renderLevels(); $('over').hidden = true; $('menu').hidden = false; });
function showMute() { for (const id of ['muteBtn', 'menuMute']) $(id).textContent = SND.muted ? '🔇' : '🔊'; }
for (const id of ['muteBtn', 'menuMute']) $(id).addEventListener('click', () => { SND.setMuted(!SND.muted); showMute(); });
let endArmed = 0;
$('endBtn').addEventListener('click', () => {
  if (state !== 'play') return;
  if (performance.now() - endArmed < 2000) { endGame('retreat'); return; }
  endArmed = performance.now();
  $('endBtn').textContent = 'Sure?';
  setTimeout(() => { $('endBtn').textContent = 'End'; }, 2000);
});

// ---- loop ----
let last = performance.now(), owed = 0, beat = 1 / 60;
const STEP = 1 / 60;
// behind the menus: the sea keeps rolling and the view drifts slowly round your ship
function idle(dt) {
  time += dt; SEA.t += dt; updateWind(dt); updateParts(dt); updateLife(dt); updateFlash(dt);
  for (const s of [p, ...enemies]) if (!s.alive) s.sinking += dt;
  if (won) fireworks(dt);
  cam.h = wrap(cam.h + dt * 0.05 * CALM); cam.c = Math.cos(cam.h); cam.s = Math.sin(cam.h);
  cam.x = p.x - cam.c * CAM_BACK; cam.y = p.y - cam.s * CAM_BACK; cam.z += (Math.max(CAM_UP - 6, seaH(cam.x, cam.y) + 26) - cam.z) * Math.min(1, dt * 2);
}
function frame(now) {
  const ms = Math.max(0, now - last); last = Math.max(last, now);   // the first frame's clock can read a little early
  owed = Math.min(0.1, owed + ms / 1000); beat += (Math.min(0.1, ms / 1000) - beat) * 0.1;
  const dt = Math.max(0, Math.abs(owed - beat) < 0.004 ? beat + (owed - beat) * 0.1 : owed); owed -= dt; frameDt = dt;   // evens out the browser's rounded clock
  if (p && !paused) {
    if (state === 'play' || state === 'ending') {
      slow = Math.max(0, slow - dt); const t = dt * PACE * (slow > 0 ? 0.4 : 1), n = Math.max(1, Math.round(t / STEP));   // everything moves on every frame, however fast the screen is; a long frame is split up
      for (let i = 0; i < n; i++) update(t / n);
    } else idle(dt);
    SND.update(dt, windS, danger(), state === 'play' || state === 'ending');
    draw(); perfTick(ms);
  }
  requestAnimationFrame(frame);
}
// how much of a fight this is, 0..1: it brings up the battle music
function danger() {
  if (state !== 'play') return 0;
  let k = boss ? 0.55 + 0.45 * (1 - boss.hp / BOSS_HP) : 0;
  for (const e of enemies) if (e.alive) k = Math.max(k, smooth(760, 430, Math.hypot(e.x - p.x, e.y - p.y)) * 0.85, e.tele ? 1 : 0);
  return Math.max(k, storm && storm.warn ? 0.6 : 0, crocs.length ? 0.6 : 0, balls.some(b => !b.owner.player) ? 1 : 0);
}
function pause(on) { if (paused === on) return; paused = on; letGo(); unfocus(); $('pause').hidden = !on; last = performance.now(); SND.sleep(on); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (state === 'play') pause(true); else SND.sleep(true); } else { last = performance.now(); if (!paused) SND.sleep(false); } });
$('pauseBtn').addEventListener('click', () => { if (state === 'play') pause(true); });
$('pause').addEventListener('pointerdown', e => { e.preventDefault(); pause(false); SND.unlock(); });
for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(ev, () => { if (!paused) SND.unlock(); }, { passive: true });
glCanvas.addEventListener('webglcontextlost', e => e.preventDefault());   // phones drop graphics when an app sleeps: rebuild when they come back
glCanvas.addEventListener('webglcontextrestored', () => { for (const o of [SCN, MODEL, GEO, TEX, RT, progs]) for (const k in o) delete o[k]; boot(); buildWorld(); draw(); });
function boot() { if (!initGL()) return false; buildModels(); sizeGL(); return true; }

resize(); showMute(); renderLevels();
// a calm scene behind the start menu
genWorld(); windA0 = 2.6; updateWind(0);
p = makeShip(0, 0, Math.PI / 2, Object.assign({ hp: MAX_HP }, PLAYER)); p.speed = 0;
cam.h = p.h + 2.3; SND.want = -1; let glOK = false;
try { glOK = boot(); } catch (e) { console.error(e); }
if (glOK) { buildWorld(); requestAnimationFrame(frame); } else { $('noGL').hidden = false; $('levels').hidden = true; }
