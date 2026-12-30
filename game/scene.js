'use strict';
// Ships of the Line: what the world looks like. Builds the ships, islands, desert, forts and creatures out of code, gives each
// sea its own light and weather, and draws a frame. gfx.js is the engine underneath; game.js decides what happens.

// ---- each level's light, weather and water. sun = [bearing, height] in radians; amp = wave height; chop = small ripples ----
const LOOKS = [
  { sun: [2.05, 0.72], sunC: [3.0, 2.65, 2.1], amb: [0.62, 0.80, 1.02], top: '#2b7fd0', hor: '#c4e6f5', cloud: 0.42, clL: [1.25, 1.22, 1.18], clD: [0.62, 0.72, 0.86], disc: 1,
    deep: '#07507e', mid: '#0d84ac', shal: '#4fd8c6', amp: 1.5, chop: 0.62, crest: 0.45, fog: 1 / 3300, exp: 0.80, clV: 0.0016 },
  { sun: [2.05, 0.95], sunC: [0.62, 0.66, 0.74], amb: [0.50, 0.57, 0.66], top: '#3b454f', hor: '#8b979d', cloud: 1.0, clL: [0.46, 0.50, 0.55], clD: [0.10, 0.12, 0.15], disc: 0, storm: 1, wet: 1,
    deep: '#152c33', mid: '#24474e', shal: '#5c8a84', amp: 3.6, chop: 1.05, crest: 0.95, fog: 1 / 1750, exp: 0.95, clV: 0.0052 },
  { sun: [2.05, 0.30], sunC: [3.5, 2.15, 1.05], amb: [0.62, 0.60, 0.70], top: '#5a90c4', hor: '#f3d3a0', cloud: 0.22, clL: [1.45, 1.10, 0.80], clD: [0.80, 0.62, 0.62], disc: 1,
    deep: '#1c5a58', mid: '#2f7f78', shal: '#8fae74', amp: 0.42, chop: 0.42, crest: 0.0, fog: 1 / 2900, exp: 0.80, clV: 0.0008 },
  { sun: [2.05, 0.52], sunC: [3.2, 2.6, 1.8], amb: [0.62, 0.78, 0.96], top: '#2a86cc', hor: '#cfeaf0', cloud: 0.62, clL: [1.30, 1.22, 1.12], clD: [0.55, 0.63, 0.78], disc: 1,
    deep: '#075a7e', mid: '#0f93a4', shal: '#6fe0c4', amp: 1.35, chop: 0.75, crest: 0.6, fog: 1 / 3300, exp: 0.80, clV: 0.0030 },
  { sun: [2.05, 0.24], sunC: [3.1, 1.75, 0.95], amb: [0.46, 0.55, 0.78], top: '#254f86', hor: '#dcb998', cloud: 0.78, clL: [1.35, 0.95, 0.72], clD: [0.26, 0.30, 0.44], disc: 1,
    deep: '#062740', mid: '#0f4a6b', shal: '#3f9aa2', amp: 5.6, chop: 1.0, crest: 0.85, fog: 1 / 2700, exp: 0.86, clV: 0.0044 },
];
let LK = LOOKS[0];
const SCN = {};          // the current level's meshes and plants
const MODEL = {};        // meshes shared by every level
let DECALS = [], BEAMS = [], LIGHT = { x: 0, y: 0, z: 0, r: 1, c: [0, 0, 0], t: 1, life: 1 };
function flashLight(x, y, z, r, c, life) { if (LIGHT.t >= LIGHT.life || r >= LIGHT.r * (1 - LIGHT.t / LIGHT.life)) LIGHT = { x, y, z, r, c, t: 0, life }; }
const decal = (kind, x, y, r, o = {}) => DECALS.push(Object.assign({ kind, x, y, rx: r, ry: r, rot: 0, z: -1, lift: 0.7, fade: 1, par: [0, 0, 0, 0], col: [1, 1, 1] }, o));

// ================= ships =================
const RIGGING = [{ a: 12, h: 46, w: 20 }, { a: -2, h: 54, w: 24 }, { a: -15, h: 40, w: 16 }];
const HB = [[-26, 4.6], [-23, 5.2], [-19, 6.7], [-13, 7.8], [-4, 8.3], [6, 8.2], [13, 7.2], [18, 5.5], [22, 3.2], [25, 1.2], [26.5, 0.15], [28, 0]];
function halfBeam(a) {
  let i = 1; while (i < HB.length - 3 && a > HB[i + 1][0]) i++;
  const [p0, p1, p2, p3] = [HB[i - 1], HB[i], HB[i + 1], HB[i + 2]], t = clamp((a - p1[0]) / (p2[0] - p1[0]), 0, 1), m1 = (p2[1] - p0[1]) / (p2[0] - p0[0]) * (p2[0] - p1[0]), m2 = (p3[1] - p1[1]) / (p3[0] - p1[0]) * (p2[0] - p1[0]);
  return Math.max(0.1, (2 * t ** 3 - 3 * t * t + 1) * p1[1] + (t ** 3 - 2 * t * t + t) * m1 + (3 * t * t - 2 * t ** 3) * p2[1] + (t ** 3 - t * t) * m2);
}
const sheer = a => 0.0026 * (a + 1) ** 2;
const deckStep = a => 2.3 * (1 - smooth(-9.7, -9.3, a)) + 1.2 * smooth(14.7, 15.1, a);
// a point on the hull's side: a = along, zr = height measured from the sheer line, side = +1 port / -1 starboard
function hullPt(a, zr, side, k = 1) {
  const p = zr <= 2.4 ? Math.pow(Math.max(0, Math.sin((zr + 5) / 7.4 * Math.PI / 2)), 0.6) : 1 - 0.011 * (zr - 2.4) ** 1.5;
  return [a + smooth(15, 26.5, a) * zr * 0.34 - smooth(-17, -23, a) * zr * 0.2, side * halfBeam(a) * p * k, zr + sheer(a)];
}
function buildShip(o) {
  const H = new MB(), S = new MB(), R = new MB(), ds = o.boss ? 0.55 : 1, WOOD = '#6e4a28', DARK = '#3b2817', GILT = '#c8963a';
  const rail = a => 7 + deckStep(a) + 1.5;
  for (const side of [1, -1]) {
    H.grid(40, 14, (u, v) => { const a = mix(-23, 26.5, u); return hullPt(a, mix(-5 + 4.6 * smooth(18, 26.5, a) ** 2, rail(a), v), side); }, '#ffffff', MAT.HULL, (u, v, p) => { const a = mix(-23, 26.5, u); return [a + 60 + side * 40, mix(-5 + 4.6 * smooth(18, 26.5, a) ** 2, rail(a), v)]; });
    H.grid(40, 2, (u, v) => { const a = mix(-22.6, 25.4, u); return hullPt(a, mix(rail(a) - 1.7, rail(a), v), side, 0.93); }, '#7d3a24', MAT.PLAIN);              // the inside of the bulwark
    H.grid(40, 1, (u, v) => { const a = mix(-23, 26, u), p = hullPt(a, rail(a) + 0.05, side, mix(0.9, 1.04, v)); return p; }, '#a5793f', MAT.DECK, (u, v) => [u * 50, v]);   // rail cap
    for (const zr of [2.9, 5.6]) H.tube(Array.from({ length: 25 }, (_, i) => { const p = hullPt(mix(-22.8, 25.6, i / 24), zr, side, 1.005); return [...p, 0.2]; }), 4, zr < 3 ? '#1b1512' : GILT, zr < 3 ? MAT.PLAIN : MAT.GOLD);
    // gun ports: a red lid propped open, a dark square, and the muzzle
    const rows = o.boss ? [4.75, 1.95] : [4.25], n = o.boss ? 11 : 7;
    for (const zr of rows) for (let i = 0; i < n; i++) {
      const a = mix(-16, 15.5, i / (n - 1)), w = 0.75 * ds + 0.12, c = hullPt(a, zr, side, 1.012), up = hullPt(a, zr + w, side, 1.015), dn = hullPt(a, zr - w, side, 1.015);
      H.quad([a - w, up[1], up[2]], [a + w, up[1], up[2]], [a + w, dn[1], dn[2]], [a - w, dn[1], dn[2]], '#0a0807', MAT.PORT);
      H.quad([a - w, up[1], up[2] + 0.05], [a + w, up[1], up[2] + 0.05], [a + w, up[1] + side * w * 1.3, up[2] + w * 0.9], [a - w, up[1] + side * w * 1.3, up[2] + w * 0.9], '#a03226', MAT.PLAIN);
      H.tube([[a, c[1] - side * 0.4, c[2], 0.44 * ds], [a, c[1] + side * 1.3 * ds, c[2] + 0.1, 0.36 * ds], [a, c[1] + side * 1.65 * ds, c[2] + 0.12, 0.46 * ds]], 7, '#17181b', MAT.IRON, true);
    }
    // chain plates and dead-eyes, an anchor at the bow, and quarter galleries
    for (const m of RIGGING) for (let i = 0; i < 4; i++) { const p = hullPt(m.a - 3.6 + i * 1.25, 6.6, side, 1.03); H.ball(p[0], p[1], p[2] + 0.9, 0.28, DARK, MAT.PLAIN, 1, 1, 1, 5); }
    const an = hullPt(19, 5, side, 1.06); H.tube([[an[0], an[1], an[2] + 1.6, 0.18], [an[0], an[1], an[2] - 2, 0.18]], 5, '#1a1a1c', MAT.IRON); H.tube([[an[0] - 1.3, an[1], an[2] - 1.1, 0.12], [an[0], an[1], an[2] - 2.1, 0.22], [an[0] + 1.3, an[1], an[2] - 1.1, 0.12]], 5, '#1a1a1c', MAT.IRON);
    const g = hullPt(-20.6, 6.5, side, 1); H.box(g[0], g[1] + side * 0.35, g[2] - 1.9, g[2] + 1.7, 2.0, 0.75, '#6a4a20', MAT.PLAIN); H.box(g[0], g[1] + side * 0.7, g[2] - 0.6, g[2] + 0.9, 1.5, 0.5, '#ffb35a', MAT.LAMP); H.box(g[0], g[1] + side * 0.35, g[2] + 1.7, g[2] + 3.0, 2.1, 0.85, GILT, MAT.GOLD, 0, 0.3);
  }
  // transom and its carved top
  H.grid(12, 10, (u, v) => { const zr = mix(-1, 10.8, v), p = hullPt(-23, zr, 1), x = u * 2 - 1; return [p[0] - 0.5 * (1 - x * x), p[1] * x, p[2]]; }, '#ffffff', MAT.STERN, (u, v) => [u * 2 - 1, mix(-1, 10.8, v)]);
  H.tube(Array.from({ length: 13 }, (_, i) => { const x = i / 6 - 1, p = hullPt(-23, 10.8, 1); return [p[0] - 0.4, p[1] * x * 1.04, p[2] + 1.3 * (1 - x * x) + 0.1, 0.42]; }), 5, GILT, MAT.GOLD);
  H.grid(10, 1, (u, v) => { const x = u * 2 - 1, p = hullPt(-23, 10.8, 1); return [p[0] - 0.35, p[1] * x, p[2] + v * 1.3 * (1 - x * x)]; }, '#8a2a22', MAT.PLAIN);
  for (const b of [-3.4, 0, 3.4]) { const z = b ? 14.0 : 15.2; H.tube([[-25.4, b, z - 2, 0.1], [-26, b, z - 0.6, 0.1]], 4, GILT, MAT.GOLD); H.box(-26, b, z - 0.7, z + 0.7, 0.5, 0.5, '#ffc56a', MAT.LAMP, 0.6, 0.85); H.box(-26, b, z + 0.7, z + 1.4, 0.58, 0.58, GILT, MAT.GOLD, 0.6, 0.1); }
  H.box(-24.4, 0, -3.5, 4.5, 1.1, 0.3, DARK, MAT.PLAIN);   // rudder
  // decks
  const deck = (a0, a1, n) => H.grid(n, 8, (u, v) => { const a = mix(a0, a1, u); return [hullPt(a, 7, 1)[0], halfBeam(a) * 0.93 * (v * 2 - 1), 7 + sheer(a) + deckStep(a) + 0.25 * (1 - (v * 2 - 1) ** 2)]; }, '#b58a55', MAT.DECK, (u, v, p) => [p[0], p[1]]);
  deck(-22.8, -9.75, 8); deck(-9.25, 14.6, 14); deck(15.15, 25.2, 8);
  const wall = (a, z0, z1) => { const b = halfBeam(a) * 0.93; H.quad([a, -b, z0], [a, b, z0], [a, b, z1], [a, -b, z1], '#7a4f2a', MAT.PLAIN); };
  wall(-9.4, 7, 9.6); wall(15, 7.4, 8.9);
  for (const b of [-2.2, 2.2]) H.box(-9.2, b, 7.1, 9.2, 0.12, 0.8, '#3a2412', MAT.PLAIN);
  H.tube([[-9.5, -7, 10.8, 0.16], [-9.5, 7, 10.8, 0.16]], 5, '#a5793f', MAT.PLAIN); for (let b = -6.5; b <= 6.5; b += 1.3) H.tube([[-9.5, b, 9.4, 0.12], [-9.5, b, 10.8, 0.12]], 4, '#a5793f', MAT.PLAIN);
  // deck furniture
  for (const [a, l, w] of [[7, 1.6, 1.7], [-6, 1.7, 1.8]]) { H.box(a, 0, 7.1, 7.85, l, w, WOOD, MAT.PLAIN); H.box(a, 0, 7.85, 7.9, l * 0.85, w * 0.85, '#1a120b', MAT.PLAIN); for (let i = -2; i <= 2; i++) { H.box(a + i * l * 0.35, 0, 7.88, 8.0, 0.1, w * 0.85, '#8a6236', MAT.PLAIN); H.box(a, i * w * 0.35, 7.88, 8.0, l * 0.85, 0.1, '#8a6236', MAT.PLAIN); } }
  H.tube([[-12.2, 0, 9.5, 0.9], [-12.2, 0, 10.4, 0.6], [-12.2, 0, 10.9, 1.0], [-12.2, 0, 11.1, 0.9]], 10, '#5a3a20', MAT.PLAIN, true);          // capstan
  H.tube(Array.from({ length: 15 }, (_, i) => { const t = i / 14 * 6.2832; return [-17.6, Math.cos(t) * 1.25, 11.6 + Math.sin(t) * 1.25, 0.13]; }), 5, '#8a5a2c', MAT.PLAIN);   // the wheel
  for (let i = 0; i < 4; i++) { const t = i * Math.PI / 4; H.tube([[-17.6, Math.cos(t) * 1.7, 11.6 + Math.sin(t) * 1.7, 0.09], [-17.6, -Math.cos(t) * 1.7, 11.6 - Math.sin(t) * 1.7, 0.09]], 4, '#8a5a2c', MAT.PLAIN); }
  H.box(-17.3, 0, 9.6, 11.6, 0.25, 0.3, WOOD, MAT.PLAIN);
  if (!o.player) H.grid(8, 5, (u, v) => { const x = u * 2 - 1, t = (v - 0.5) * Math.PI; return [2.4 + x * 4.2, Math.sin(t) * 1.25 * Math.sqrt(1 - x * x * 0.92), 8.7 - Math.cos(t) * 1.1 * Math.sqrt(1 - x * x * 0.85) + 0.5 * x * x]; }, '#c9b48c', MAT.PLAIN);   // ship's boat
  for (const side of [1, -1]) for (let i = 0; i < 4; i++) { const a = -5.5 + i * 5.2, b = halfBeam(a) * 0.72; if (o.player && Math.abs(a - 4) < 3) continue; H.box(a, side * b, 7.3, 8.0, 0.45, 0.9, '#7c2f22', MAT.PLAIN); H.tube([[a, side * (b - 1.1), 8.3, 0.42], [a, side * (b + 1.5), 8.4, 0.3]], 6, '#1d1e21', MAT.IRON, true); }
  // the crew
  const coats = ['#20386e', '#8d2b25', '#d9d3c2', '#3f5a3c', '#b98f4c', '#20386e', '#d9d3c2', '#6a4a8a'];
  [[-18.8, 0.2], [-14, 4.2], [-13.6, -4], [-3.5, 4.4], [0.5, -4.6], [9.5, 3.4], [17, 1.6], [18.5, -1.4]].forEach(([a, b], i) => {
    const z = 7 + sheer(a) + deckStep(a) + 0.15; H.box(a, b, z, z + 0.95, 0.26, 0.34, '#d8d0bc', MAT.PLAIN); H.box(a, b, z + 0.9, z + 1.95, 0.32, 0.46, coats[i], MAT.PLAIN, i, 0.8); H.ball(a, b, z + 2.3, 0.34, '#d9a47c', MAT.PLAIN, 1, 1, 1, 6); H.box(a, b, z + 2.5, z + 2.75, 0.42, 0.42, '#15161c', MAT.PLAIN, i, 0.5);
  });
  // bow: sprit, figurehead, beakhead rails
  const tip = [44, 0, 16.5]; H.tube([[21, 0, 9.0, 0.75], [32, 0, 12.4, 0.55], [...tip, 0.25]], 7, '#5a3d20', MAT.PLAIN);
  H.tube([[27.5, 0, 5.4, 0.55], [29.3, 0, 7.0, 0.8], [30.2, 0, 8.6, 0.6], [30.6, 0, 9.5, 0.42]], 7, GILT, MAT.GOLD, true); H.ball(30.8, 0, 10.0, 0.6, GILT, MAT.GOLD, 1, 1, 1.1, 7);
  for (const s of [1, -1]) { H.tube([[23.4, s * 2.4, 8.8, 0.18], [27, s * 1.6, 7.2, 0.18], [29.4, s * 0.4, 8, 0.18]], 4, GILT, MAT.GOLD); }
  // masts, tops, yards and sails
  const sail = (mi, id, a, z0, z1, w0, w1) => {
    const base = S.n, nu = 12, nv = 8, m = MAT.SAIL | ((mi + 1) << 5);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, w = mix(w0, w1, v); S.vert([a + 0.4, (u - 0.5) * w, mix(z0, z1, v) + (1 - v) * 1.3 * Math.sin(Math.PI * u)], [w, z1 - z0, 0], u, id + v * 0.98, '#ffffff', m); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = base + j * (nu + 1) + i, r = q + nu + 1; S.i.push(q, q + 1, r + 1, q, r + 1, r); }
  };
  const lateen = (id, P, w, h) => {   // a fore-and-aft sail: P(u, v) -> [a, z]
    const base = S.n, nu = 8, nv = 8;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = P(u, v); S.vert([p[0], 0, p[1]], [w, h, 1], u, id + v * 0.98, '#ffffff', MAT.SAIL); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = base + j * (nu + 1) + i, r = q + nu + 1; S.i.push(q, q + 1, r + 1, q, r + 1, r); }
  };
  const yard = (mi, a, z, w) => H.tube([[a, -w / 2 - 0.9, z, 0.14], [a, -w / 4, z, 0.34], [a, 0, z, 0.42], [a, w / 4, z, 0.34], [a, w / 2 + 0.9, z, 0.14]], 6, '#4a3119', MAT.PLAIN | ((mi + 1) << 5));
  RIGGING.forEach((m, mi) => {
    const a = m.a, z0 = 7 + deckStep(a);
    H.tube([[a, 0, z0, 0.92], [a, 0, 28.6, 0.72], [a, 0, 29, 0.5], [a, 0, m.h - 6, 0.36], [a, 0, m.h + 2, 0.12]], 8, '#7b552c', MAT.PLAIN); H.ball(a, 0, m.h + 2.1, 0.32, GILT, MAT.GOLD, 1, 1, 1, 6);
    H.grid(12, 1, (u, v) => { const t = u * 6.2832; return [a + Math.cos(t) * 2.1 * v, Math.sin(t) * 2.6 * v, 28.6]; }, '#6a4522', MAT.PLAIN); H.tube([[a, 0, 28.1, 1.2], [a, 0, 28.7, 2.2]], 10, '#5a3a1c', MAT.PLAIN);
    const top = m.h - 1.5, mid = 30 + (top - 30) * (mi === 2 ? 1 : 0.58), ya = a + 0.95, id = mi * 3;
    if (mi < 2) { sail(mi, id, ya, 13.6, 27.4, m.w * 1.04, m.w * 0.96); yard(mi, ya, 27.8, m.w); }
    else { lateen(6, (u, v) => [mix(-15.8, mix(-28.5, -25.5, v), u), mix(13.2, mix(26, 31, u), v)], 11, 15); H.tube([[-15.6, 0, 12.8, 0.3], [-29, 0, 13.2, 0.2]], 5, '#4a3119', MAT.PLAIN); H.tube([[-15.6, 0, 26, 0.3], [-26, 0, 31.2, 0.16]], 5, '#4a3119', MAT.PLAIN); yard(mi, ya, 28, m.w * 0.8); }
    sail(mi, id + 1, ya, 29.4, mid - 0.4, m.w * 0.9, m.w * 0.68); yard(mi, ya, mid, m.w * 0.7);
    if (mi < 2) { sail(mi, id + 2, ya, mid + 0.8, top, m.w * 0.64, m.w * 0.46); yard(mi, ya, top + 0.3, m.w * 0.48); }
    for (const s of [1, -1]) {
      const p0 = hullPt(a - 3.9, 7.6 + deckStep(a - 3.9), s, 1.03), p1 = hullPt(a + 0.5, 7.6 + deckStep(a), s, 1.03);
      R.quad(p0, p1, [a + 0.25, s * 0.7, 28], [a - 0.35, s * 0.7, 28], '#1c140c', MAT.NET, [[0, 0], [1, 0], [0.62, 1], [0.38, 1]]);
      R.quad([a - 1.3, s * 2.3, 28.7], [a + 0.7, s * 2.3, 28.7], [a + 0.15, s * 0.25, m.h - 7], [a - 0.15, s * 0.25, m.h - 7], '#1c140c', MAT.NET, [[0.2, 0], [0.8, 0], [0.55, 0.7], [0.45, 0.7]]);
    }
  });
  lateen(8, (u, v) => [mix(mix(24.5, 14.2, v), mix(35, 14.5, v), u), mix(mix(11.5, 13.8, u), 34, v)], 12, 22);
  lateen(9, (u, v) => [mix(mix(31, 15, v), mix(43, 15.2, v), u), mix(mix(14.2, 16.6, u), 41, v)], 13, 26);
  const rope = (p, q, r = 0.1) => R.tube([[...p, r], [...mixP(p, q, 0.5), r], [...q, r]], 3, '#20170e', MAT.ROPE);
  const mixP = (p, q, t) => [mix(p[0], q[0], t), mix(p[1], q[1], t), mix(p[2], q[2], t) - 0.4];
  rope(tip, [12, 0, 45]); rope([35, 0, 13.4], [12, 0, 33]); rope([28, 0, 11], [12, 0, 28]); rope([12, 0, 29], [-2, 0, 52]); rope([14.5, 0, 9], [-2, 0, 28.5]); rope([-2, 0, 29], [-15, 0, 39]); rope([-9, 0, 10], [-15, 0, 27]); rope([-15, 0, 38], [-25, 0, 14]);
  for (const s of [1, -1]) { rope([-9, s * 7.4, 11], [-2, 0, 51]); rope([4, s * 7.8, 9], [12, 0, 43]); rope([-22, s * 5, 12.6], [-15, 0, 37]); }
  // the long pennant and the ensign
  const flag = (x, z, len, h, nose) => { const b = H.n; for (let i = 0; i <= 12; i++) for (let j = 0; j <= 2; j++) { const u = i / 12, v = j / 2, k = nose ? 1 - u * 0.85 : 1; H.vert([x, 0, z + (v - 0.5) * h * k + h / 2], [len, 0, 0], u, v, '#ffffff', MAT.FLAG); } for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) { const q = b + i * 3 + j; H.i.push(q, q + 1, q + 4, q, q + 4, q + 3); } };
  flag(-2, 53, 17, 1.8, true); flag(-27.2, 16.4, 11.5, 6.4, false); H.tube([[-25.4, 0, 12, 0.22], [-27.4, 0, 23.4, 0.14]], 5, '#6a4522', MAT.PLAIN);
  return { hull: H.build(), sails: S.build(), rig: R.build() };
}
function buildModels() {
  MODEL.player = buildShip({ player: true }); MODEL.enemy = buildShip({}); MODEL.boss = buildShip({ boss: true });
  let m = new MB();   // the swivelling long gun, pointing along +x
  m.tube([[-3.4, 0, 0, 0.35], [-3.0, 0, 0, 0.6], [-2.6, 0, 0, 1.25], [-2, 0, 0, 1.32], [1.5, 0, 0, 1.15], [1.6, 0, 0, 1.3], [2.1, 0, 0, 1.3], [2.2, 0, 0, 1.08], [10.6, 0, 0, 0.78], [11.4, 0, 0, 0.8], [12.4, 0, 0, 1.12], [13, 0, 0, 1.0]], 12, '#b07a2e', MAT.GOLD, true);
  m.tube([[13.02, 0, 0, 0.62], [12.6, 0, 0, 0.55]], 10, '#050505', MAT.PLAIN, true); m.tube([[1, -1.9, -0.1, 0.32], [1, 1.9, -0.1, 0.32]], 6, '#8a5c22', MAT.GOLD);
  MODEL.gun = m.build();
  m = new MB(); for (const s of [1, -1]) m.box(0.6, s * 1.6, -2.2, 0.3, 3.2, 0.3, '#7c2f22', MAT.PLAIN, 0, 0.7); m.tube([[0, 0, -2.6, 3.0], [0, 0, -2.1, 3.0]], 18, '#4a3119', MAT.PLAIN, true); for (const s of [1, -1]) for (const a of [-1.8, 2.6]) m.ball(a, s * 1.95, -1.9, 0.62, '#2a1a0f', MAT.PLAIN, 1, 0.35, 1, 8);
  MODEL.carriage = m.build();
  m = new MB(); m.ball(0, 0, 0, 1, '#1a1a1d', MAT.IRON, 1, 1, 1, 12); MODEL.ball = m.build();
  // a battery's gun on its slide
  m = new MB(); m.tube([[-3, 0, 5, 1.7], [-1, 0, 5.2, 2.0], [16, 0, 8.4, 1.25], [18, 0, 8.8, 1.7]], 10, '#1a1b1f', MAT.IRON, true); for (const s of [1, -1]) m.box(1, s * 2.1, 0, 5.6, 5, 0.45, '#5a3a1c', MAT.PLAIN, 0, 0.75); m.box(0, 0, 0, 1, 7, 2.6, '#4a2f17', MAT.PLAIN);
  for (const [a, b] of [[-6, 4], [-7, -3.4], [-2, 6]]) { m.box(a, b, 0, 1.6, 0.5, 0.6, '#d8d0bc', MAT.PLAIN); m.box(a, b, 1.6, 3.4, 0.55, 0.8, '#2f5a9a', MAT.PLAIN, 1, 0.8); m.ball(a, b, 4, 0.6, '#d9a47c', MAT.PLAIN, 1, 1, 1, 6); m.box(a, b, 4.4, 4.9, 0.8, 0.8, '#15161c', MAT.PLAIN, 0, 0.5); }
  MODEL.battery = m.build();
  // crocodile: body, and the upper jaw on its own hinge
  m = new MB(); const crocW = [[-30, 0.3], [-24, 1.1], [-16, 2.4], [-9, 4.0], [0, 4.8], [6, 3.6], [10, 3.0], [14, 2.1], [19, 1.5], [21, 0.9]], wAt = a => { let i = 0; while (i < crocW.length - 2 && a > crocW[i + 1][0]) i++; const [a0, w0] = crocW[i], [a1, w1] = crocW[i + 1]; return mix(w0, w1, clamp((a - a0) / (a1 - a0), 0, 1)); };
  m.grid(30, 12, (u, v) => { const a = mix(-30, 21, u), t = v * 6.2832, w = wAt(a), hh = a > 7 ? 0.9 : w * 0.62, sc = Math.max(0, Math.sin(t)) ** 6 * (a < 5 ? 0.9 * Math.abs(Math.sin(a * 1.6)) : 0); return [a, Math.cos(t) * w + Math.sin(a * 0.16) * smooth(-6, -28, a) * 3, Math.sin(t) * hh + sc]; }, (u, v) => v > 0.55 && v < 0.95 ? '#a59a62' : '#46602c', MAT.SKIN, (u, v) => [u * 3, v]);
  for (const [a, s] of [[4, 1], [4, -1], [-9, 1], [-9, -1]]) { m.tube([[a, s * 3.6, 0, 1.4], [a - 1, s * 6.6, -1.4, 0.9], [a + 1.4, s * 7.6, -3.2, 0.7]], 6, '#3f5728', MAT.SKIN, true); }
  for (let i = 0; i < 12; i++) for (const s of [1, -1]) m.tri([9 + i, s * (wAt(9 + i) - 0.25), 0.7], [9.7 + i, s * (wAt(9.7 + i) - 0.25), 0.7], [9.35 + i, s * (wAt(9.35 + i) - 0.3), 1.7], '#f3ecd2', MAT.PLAIN);
  MODEL.croc = m.build();
  m = new MB(); m.grid(16, 10, (u, v) => { const a = mix(0, 15, u), t = v * Math.PI, w = wAt(6 + a) * 1.02; return [a, Math.cos(t) * w, Math.sin(t) * (1.7 - u * 0.7) + (u > 0.93 ? 0.5 * Math.sin(t) : 0)]; }, '#4d6a30', MAT.SKIN, (u, v) => [u * 2, v]); m.grid(8, 1, (u, v) => { const a = mix(0, 14.6, u); return [a, (v * 2 - 1) * wAt(6 + a) * 0.95, 0]; }, '#c25a58', MAT.PLAIN);
  for (let i = 0; i < 12; i++) for (const s of [1, -1]) m.tri([3 + i, s * (wAt(9 + i) - 0.1), 0.1], [3.7 + i, s * (wAt(9.7 + i) - 0.1), 0.1], [3.35 + i, s * (wAt(9.35 + i) - 0.15), -1.1], '#f3ecd2', MAT.PLAIN);
  for (const s of [1, -1]) { m.ball(1.6, s * 2.1, 2.0, 1.05, '#46602c', MAT.SKIN, 1.2, 0.9, 1, 8); m.ball(2.3, s * 2.55, 2.4, 0.55, '#ffd23a', MAT.LAMP, 1, 1, 1, 6); }
  MODEL.jaw = m.build();
  // sea life and birds: smooth bodies along x
  const fish = (len, prof, col, belly, fins) => { const f = new MB(); f.grid(22, 12, (u, v) => { const t = v * 6.2832, [w, h, z] = prof(u); return [(u - 0.5) * len, Math.cos(t) * w, Math.sin(t) * h + z]; }, (u, v) => Math.sin(v * 6.2832) < -0.25 ? belly : col, MAT.SKIN, (u, v) => [u * 2, v]); fins(f); return f.build(); };
  const fluke = (f, x, z, s, col) => { for (const k of [1, -1]) f.grid(5, 1, (u, v) => [x - s * (0.25 + 0.55 * u * u) - v * s * 0.42 * (1 - u), k * u * s, z + u * s * 0.06], col, MAT.SKIN); };
  MODEL.dolphin = fish(15, u => { const w = Math.sin(Math.PI * Math.pow(u, 0.8)) ** 0.8; const nose = smooth(0.86, 1, u); return [mix(1.55 * w, 0.35, nose) + 0.05, mix(1.8 * w, 0.32, nose) + 0.05, -2.6 * (u - 0.5) ** 2 - nose * 0.3]; }, '#4a6478', '#dfe6e6', f => { fluke(f, -6.9, -0.6, 2.6, '#40586b'); f.tri([-0.4, 0, 1.5], [-3.0, 0, 1.3], [-2.9, 0, 3.7], '#40586b', MAT.SKIN); for (const k of [1, -1]) f.tri([2.8, k * 1.1, -0.8], [1.4, k * 1.2, -0.9], [0.8, k * 3.0, -2.1], '#40586b', MAT.SKIN); });
  MODEL.whale = fish(95, u => { const w = u < 0.45 ? smooth(0, 0.45, u) * 0.93 + 0.05 : 1 - 0.75 * smooth(0.62, 1.02, u); return [9.5 * w, 9.8 * w, -7 * (u - 0.55) ** 2 * (u < 0.55 ? 3 : 0.6)]; }, '#2b3845', '#aab6bb', f => { fluke(f, -45, -5.5, 17, '#26323d'); for (const k of [1, -1]) f.grid(6, 1, (u, v) => [18 - u * 15 - v * 5 * (1 - u * 0.6), k * (8 + u * 21), -4 - u * 8], '#c9d1d3', MAT.SKIN); f.tri([-16, 0, 7.5], [-23, 0, 6], [-22, 0, 10.5], '#26323d', MAT.SKIN); });
  const bird = (col, tipc, sp) => { const f = new MB(); f.ball(0, 0, 0, 0.6, col, MAT.PLAIN, 2.4, 0.8, 0.8, 8); f.ball(1.5, 0, 0.25, 0.38, col, MAT.PLAIN, 1, 1, 1, 6); f.tri([1.8, 0.1, 0.25], [1.8, -0.1, 0.25], [2.6, 0, 0.15], '#e0a030', MAT.PLAIN); f.tri([-1.2, 0.3, 0], [-1.2, -0.3, 0], [-2.4, 0, 0.05], col, MAT.PLAIN); for (const k of [1, -1]) f.grid(8, 1, (u, v) => [0.65 - v * 1.2 * (1 - u * 0.65) - u * u * 1.0, k * (0.2 + u * sp), 0.1], u => u > 0.8 ? tipc : col, MAT.WING); return f.build(); };
  MODEL.gull = bird('#eef0ee', '#30343a', 4.2); MODEL.ibis = bird('#f6f1e6', '#1b1b1e', 3.6);
  // plants
  const plant = (mb, max) => { const g = mb.build(); g.inst = dynBuf(g.vao, max * 8, [[4, 4, 0], [5, 4, 4]], true); return g; };
  m = new MB(); m.grid(7, 9, (u, v) => { const t = u * 6.2832, r = (1.35 - 0.75 * v + 0.5 * smooth(0.12, 0, v)) * (1 + 0.1 * Math.abs(Math.sin(v * 40))); return [Math.cos(t) * r, Math.sin(t) * r, v]; }, '#8d6b45', MAT.PLAIN); MODEL.trunk = plant(m, 700);
  m = new MB();
  for (let i = 0; i < 12; i++) {
    const az = i / 12 * 6.2832 + hash1(i) * 0.4, up = i % 3 === 0 ? 0.75 : i % 3 === 1 ? 0.42 : 0.12, c = Math.cos(az), s = Math.sin(az), col = tint('#5f9a3c', 0.85 + 0.35 * hash1(i + 9));
    for (const sd of [1, -1]) m.grid(6, 1, (u, v) => { const d = u * (0.98 - up * 0.18), z = up * u * 1.25 - (0.55 + up) * u * u, w = 0.19 * v * sd * Math.sin(Math.PI * (0.12 + 0.84 * u)) * 1.5; return [c * d - s * w, s * d + c * w, z - Math.abs(w) * 0.55]; }, col, MAT.PLAIN, (u, v) => [u * 0.985, (64 + sd * v * 58) / 512]);
  }
  for (let i = 0; i < 4; i++) m.ball(Math.cos(i * 1.6) * 0.055, Math.sin(i * 1.6) * 0.055, -0.045, 0.05, '#6b4423', MAT.PLAIN, 1, 1, 1, 5);
  MODEL.crown = plant(m, 700);
  const cards = (n, wd, ht, uv, col, lean) => { const f = new MB(); for (let i = 0; i < n; i++) { const t = i / n * Math.PI + hash1(i) * 0.5, c = Math.cos(t), s = Math.sin(t), o = lean * (hash1(i + 4) - 0.5), k = 0.8 + 0.3 * hash1(i + 8); const q = f.n; [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(([x, z]) => f.vert([c * x * wd * k - s * o, s * x * wd * k + c * o, z * ht * k - 0.06], v3.nrm([c * x * 0.8 - s * o, s * x * 0.8 + c * o, 0.3 + z * 0.9]), x < 0 ? uv[0] : uv[2], z ? uv[1] : uv[3], tint(col, 0.8 + 0.35 * hash1(i + 2)), MAT.PLAIN)); f.i.push(q, q + 1, q + 2, q, q + 2, q + 3); } return f; };
  MODEL.bush = plant(cards(6, 1.05, 1.45, [0.045, 0.31, 0.455, 0.715], '#5c8f3a', 0.9), 1300);
  MODEL.reed = plant(cards(4, 0.62, 1.5, [0.515, 0.275, 0.99, 0.745], '#87a04a', 0.7), 900);
  MODEL.heath = plant(cards(4, 1.4, 0.8, [0.02, 0.785, 0.98, 0.995], '#6b7a44', 1.1), 700);
}

// ================= the land =================
function landZ(x, y) {   // height of the ground at a point (negative under water)
  if (LV.river) return desertZ(x, y);
  let z = -9;
  if (LV.strait) z = coastZ(x, y);
  for (const o of islands) { const d = Math.hypot(x - o.x, y - o.y); if (d < o.r * 1.4) z = Math.max(z, islandZ(o, x, y, d)); }
  return z;
}
const jitAt = (j, a) => { const t = ((a / (2 * Math.PI)) % 1 + 1) % 1 * 18, i = Math.floor(t); return mix(j[i % 18], j[(i + 1) % 18], t - i); };
function islandZ(o, x, y, d) {
  const j = jitAt(o.jit, Math.atan2(y - o.y, x - o.x)), q = d / (o.r * j);
  if (q > 1) return -(q - 1) * o.r * 0.42;
  const hill = o.fort ? 0 : LV.cliffs ? 0.34 * o.r : 0.17 * o.r, beach = LV.cliffs ? 0.93 : 0.8, n = fbm(x * 0.07 + 3, y * 0.07);
  return smooth(1, beach, q) * 2.7 + smooth(beach, LV.cliffs ? 0.62 : 0.1, q) * hill * (0.55 + 0.9 * n) + (n - 0.5) * 1.2 * smooth(1, 0.8, q);
}
function desertZ(x, y) {
  const o = riverNear(x, y).d - RIVER_HALF;
  if (o < 0) return Math.max(-9, o * 0.35);
  let k = smooth(100, 430, o); for (const m of monuments) k *= smooth(m.r * 0.95, m.r * 1.9 + 30, Math.hypot(m.x - x, m.y - y));
  return smooth(0, 16, o) * 2.8 + smooth(16, 90, o) * 0.8 + k * 34 * fbm(x * 0.0052 + 9, y * 0.0052 + 2) ** 1.6;
}
function coastZ(x, y) {
  const o = Math.abs(y) - shoreY(x, Math.sign(y) || 1);
  if (o < 0) return Math.max(-9, o * 0.3);
  const f = strait.fort ? smooth(135, 300, Math.hypot(x - strait.fort.x, y - strait.fort.y)) : 1;
  return smooth(0, 26, o) * 2.8 + smooth(26, 80, o) * 1.4 + f * (smooth(90, 620, o) * 105 * fbm(x * 0.0031 + 4, y * 0.0031) + smooth(500, 1900, o) * 260 * fbm(x * 0.0013, y * 0.0013 + 7));
}
// a map of how far each spot of water is from land, for shallows, surf and calmer water inshore
function buildShoal() {
  const N = LV.river ? 400 : 512, E = worldR + 520, f = new Float32Array(N * N).fill(400);
  const px = i => ((i + 0.5) / N - 0.5) * 2 * E, idx = x => (x / (2 * E) + 0.5) * N;
  if (LV.river) {
    for (let j = 0; j < N; j++) { let near = 0; for (let i = 0; i < N; i++) { const x = px(i), y = px(j); let b = Infinity; for (let k = 0; k < RIVER_N; k++) { const q = river.pts[k], d = (x - q.x) * (x - q.x) + (y - q.y) * (y - q.y); if (d < b) { b = d; near = k; } } const q = river.pts[near]; f[j * N + i] = RIVER_HALF - Math.max(Math.abs((x - q.x) * q.nx + (y - q.y) * q.ny), Math.sqrt(b) - 25); } }
  }
  if (LV.strait) for (let i = 0; i < N; i++) { const x = px(i), a = shoreY(x, 1), b = shoreY(x, -1); for (let j = 0; j < N; j++) { const y = px(j); f[j * N + i] = Math.min(400, y > 0 ? a - y : b + y); } }
  const stamp = (x, y, r, reach, fn) => { for (let j = Math.max(0, Math.floor(idx(y - r - reach))); j <= Math.min(N - 1, idx(y + r + reach)); j++) for (let i = Math.max(0, Math.floor(idx(x - r - reach))); i <= Math.min(N - 1, idx(x + r + reach)); i++) { const d = fn(px(i) - x, px(j) - y); if (d < f[j * N + i]) f[j * N + i] = d; } };
  for (const o of islands) stamp(o.x, o.y, o.r, 150, (dx, dy) => { const d = Math.hypot(dx, dy) - o.r * jitAt(o.jit, Math.atan2(dy, dx)) * 0.99; return d < 0 ? d : d * (LV.cliffs ? 1.8 : 1) + smooth(60, 150, d) * 200; });
  for (const o of rocks) stamp(o.x, o.y, o.r, 40, (dx, dy) => { const d = Math.hypot(dx, dy) - o.r; return d < 0 ? d : d * 2.4 + smooth(14, 40, d) * 200; });
  SEA.field = f; SEA.N = N; SEA.E = E;
  if (TEX.shoal) gl.deleteTexture(TEX.shoal);
  TEX.shoal = texFrom(f, N, N, { int: gl.R16F, fmt: gl.RED, type: gl.FLOAT, clamp: true, flat: true });
}
function islandMesh(m, o) {
  const rings = [1.38, 1.18, 1.06, 1.0, 0.95, 0.89, 0.83, 0.76, 0.68, 0.58, 0.46, 0.32, 0.16, 0], seg = 48;
  m.grid(seg, rings.length - 1, (u, v) => { const a = u * 2 * Math.PI, d = rings[Math.round(v * (rings.length - 1))] * o.r * jitAt(o.jit, a), x = o.x + Math.cos(a) * d, y = o.y + Math.sin(a) * d; return [x, y, islandZ(o, x, y, d)]; },
    (u, v, p, n) => {
      const q = Math.hypot(p[0] - o.x, p[1] - o.y) / o.r, k = fbm(p[0] * 0.05, p[1] * 0.05), gr = smooth(0.80, 0.69, q / jitAt(o.gjit, u * 6.2832) + (k - 0.5) * 0.16);
      let c = blend(LV.wet, LV.sand, smooth(0.3, 2.2, p[2])); if (LV.cliffs && Math.abs(n[2]) < 0.82) return blend('#5c5a54', '#7a766c', k);
      return blend(c, blend(LV.edge, LV.grass, smooth(0.35, 0.7, k)), gr);
    }, MAT.TERRAIN);
}
function rockMesh(m, o) {
  const nu = 13, nv = 8, P = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) {
    const v = j / nv, a = i / nu * 2 * Math.PI, t = a / (2 * Math.PI) * 7, k = Math.floor(t) % 7, f = t - Math.floor(t), base = mix(o.pts[k], o.pts[(k + 1) % 7], f), md = mix(o.mid[k], o.mid[(k + 1) % 7], f);
    const mv = o.midH / o.h, r = o.r * (v < mv ? mix(base * 1.06, md, v / mv) : md * Math.pow(Math.max(0, 1 - (v - mv) / (1 - mv)), 0.7)) * (0.82 + 0.4 * hash1(i * 7 + j * 31 + o.x));
    P.push([o.x + o.tx * v + Math.cos(a) * r, o.y + o.ty * v + Math.sin(a) * r, mix(-5, o.h, v) + (hash1(i * 3 + j * 17 + o.y) - 0.5) * o.h * 0.09 * (v > 0 && v < 1 ? 1 : 0)]);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = P[j * nu + i], b = P[j * nu + (i + 1) % nu], c = P[(j + 1) * nu + (i + 1) % nu], d = P[(j + 1) * nu + i], col = tint(LV.rock[j < 3 ? 0 : j < 6 ? 1 : 2], 1.05 + 0.3 * hash1(i + j * 9 + o.x));
    m.tri(a, b, c, col, MAT.ROCK); m.tri(a, c, d, col, MAT.ROCK);
  }
}
// boxes of a fort or monument; z sinks them into sloping ground
function blocksMesh(m, o, list, base, mat) { const c = Math.cos(o.a), s = Math.sin(o.a); for (const b of list) if (!b.ground) m.box(o.x + b.u * c - b.v * s, o.y + b.u * s + b.v * c, b.z0 + (b.z0 > 0 ? base : -4), b.z1 + base, b.l, b.w, b.c, mat, o.a, b.ts); }

function buildWorld() {
  LK = LOOKS[LEVELS.indexOf(LV)];
  if (!gl) return;
  for (const k of ['land', 'far', 'props']) freeMesh(SCN[k]);
  for (const f of SCN.flags || []) freeMesh(f.mesh);
  buildShoal();
  const m = new MB(), far = new MB(), props = new MB(), plants = { palm: [], bush: [], reed: [], heath: [] }, flags = {};
  const addPalm = (x, y, h, lx, ly, rot, f) => plants.palm.push([x, y, landZ(x, y) - 0.4, f, rot, lx, ly, h]);
  const addPlant = (k, x, y, s) => plants[k].push([x, y, landZ(x, y) - 0.2, s, Math.random() * 6.28, 0, 0, 0]);
  const addFlag = f => { const key = f.colors.join(); (flags[key] = flags[key] || { mb: new MB(), colors: f.colors }).mb && flagMesh(flags[key].mb, f); };
  for (const o of islands) {
    islandMesh(m, o);
    if (o.fort) { blocksMesh(m, o.fort, o.fort.blocks, 0, MAT.STONE); for (const f of o.fort.flags) addFlag(f); continue; }
    for (const pl of o.palms) addPalm(o.x + pl.ox, o.y + pl.oy, pl.h, pl.lx, pl.ly, pl.rot, 12.5);
    const n = Math.round(o.r * (LV.palms ? 0.55 : 0.5));
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * o.r * 0.66; addPlant(LV.palms ? (Math.random() < 0.7 ? 'bush' : 'reed') : 'heath', o.x + Math.cos(a) * d, o.y + Math.sin(a) * d, LV.palms ? rnd(2.2, 5.5) : rnd(2.4, 5)); }
    for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28, d = o.r * rnd(0.8, 1.05), x = o.x + Math.cos(a) * d, y = o.y + Math.sin(a) * d; m.ball(x, y, Math.max(0, landZ(x, y)), rnd(0.8, 2.2), LV.rock[2], MAT.ROCK, 1.2, 0.9, 0.7, 6); }
    if (o.flag) addFlag({ x: o.x + o.flag.ox, y: o.y + o.flag.oy, z: landZ(o.x + o.flag.ox, o.y + o.flag.oy), pole: 26, len: 14, colors: o.flag.colors });
  }
  for (const o of rocks) rockMesh(m, o);
  SCN.light = null;
  if (LV.cliffs) { cliffMesh(m); lighthouse(props); }
  if (LV.river) { desertMesh(m); for (const mo of monuments) blocksMesh(m, mo, mo.parts, 2.4, mo.kind === 'temple' || mo.kind === 'obelisk' ? MAT.TEMPLE : MAT.STONE); farPyramids(far); }
  if (LV.strait) { coastMesh(m); blocksMesh(m, strait.fort, strait.fort.blocks, 1.5, MAT.STONE); fortTrim(m, strait.fort); for (const f of strait.fort.flags) addFlag(f); volcano(far); }
  for (const t of trees) addPalm(t.x, t.y, t.h, t.lx, t.ly, t.rot, t.f);
  if (LV.river) river.pts.forEach((q, i) => {
    for (const side of [1, -1]) for (let k = 0; k < 2; k++) { const o = side * (RIVER_HALF + rnd(-3, 9)), a = rnd(-20, 20), x = q.x + q.nx * o + q.tx * a, y = q.y + q.ny * o + q.ty * a; if (vnoise(i * 0.35, side * 7) > 0.42) addPlant('reed', x, y, rnd(6, 10)); }
    for (const side of [1, -1]) if (Math.random() < 0.75) { const o = side * (RIVER_HALF + rnd(20, 88)); addPlant('bush', q.x + q.nx * o + q.tx * rnd(-20, 20), q.y + q.ny * o, rnd(3, 7)); }
  });
  if (LV.strait) for (const side of [1, -1]) for (let x = -worldR - 700; x < worldR + 700; x += 9) {
    const o = 62 + 420 * Math.random() ** 1.6, y = side * (shoreY(x, side) + o); if (Math.hypot(x - strait.fort.x, y - strait.fort.y) < 135) continue; addPlant('bush', x + rnd(-6, 6), y, o < 100 ? rnd(5, 10) : rnd(13, 24));
  }
  SCN.land = m.n ? m.build() : null; SCN.far = far.n ? far.build() : null; SCN.props = props.n ? props.build() : null;
  SCN.flags = Object.values(flags).map(f => ({ mesh: f.mb.build(), colors: f.colors.map(lin) }));
  SCN.plants = plants;
  SCN.life = makeLife();
  setWaves(LK.amp, windA0);
}
function flagMesh(mb, f) {
  mb.tube([[f.x, f.y, f.z - 3, 0.6], [f.x, f.y, f.z + f.pole, 0.35]], 6, '#6a5236', MAT.PLAIN); mb.ball(f.x, f.y, f.z + f.pole + 0.4, 0.7, '#c8963a', MAT.GOLD, 1, 1, 1, 6);
  const h = f.len * 0.62, b = mb.n; for (let i = 0; i <= 12; i++) for (let j = 0; j <= 3; j++) mb.vert([f.x, f.y, f.z + f.pole - 0.5 - h + j / 3 * h], [f.len, 0, 0], i / 12, j / 3, '#ffffff', MAT.FLAG);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 3; j++) { const q = b + i * 4 + j; mb.i.push(q, q + 1, q + 5, q, q + 5, q + 4); }
}
function cliffMesh(m) {
  const n = cliffs.length - 1, at = (u, v) => {
    const t = u * n, i = Math.min(n - 1, Math.floor(t)), f = t - i, a = cliffs[i], b = cliffs[i + 1], x = mix(a.x, b.x, f), y = mix(a.y, b.y, f), h = mix(a.h, b.h, f) * smooth(0, 0.04, u) * smooth(1, 0.96, u), l = Math.hypot(x, y);
    const fold = (fbm(u * 60, v * 2.2) - 0.5) * 150 + (fbm(u * 210, v * 5) - 0.5) * 50, z = v < 0.72 ? v / 0.72 * h : h * (1 - 0.16 * (v - 0.72) / 0.28), out = v < 0.72 ? v * 60 : 60 + (v - 0.72) * 2600, k = (l + out + fold * (v < 0.72 ? 1 : 0.4)) / l;
    return [x * k, y * k, z - 4 + (v > 0.72 ? fbm(u * 80, v * 9) * 24 : 0)];
  };
  m.grid(320, 13, at, (u, v, p) => v > 0.74 ? blend('#4f6640', '#6b7a4c', fbm(u * 90, v * 6)) : blend('#4a4744', '#86807a', clamp(fbm(u * 12, v * 14) * 0.8 + 0.3 * Math.abs(Math.sin(p[2] * 0.11)), 0, 1)), MAT.TERRAIN);
}
function lighthouse(m) {   // on the island furthest from where you start
  const o = islands.slice().sort((a, b) => Math.hypot(b.x, b.y) * b.r - Math.hypot(a.x, a.y) * a.r)[0]; if (!o) return;
  const z = landZ(o.x, o.y) - 2, H = 62;
  for (let i = 0; i < 6; i++) { const r = k => mix(7.4, 4.4, k / 6); m.tube([[o.x, o.y, z + i * H / 6, r(i)], [o.x, o.y, z + (i + 1) * H / 6, r(i + 1)]], 16, i % 2 ? '#b8382e' : '#e9e4d8', MAT.PLAIN); }
  m.tube([[o.x, o.y, z + H, 6.2], [o.x, o.y, z + H + 1.4, 6.2]], 16, '#2a2c30', MAT.IRON, true); m.tube([[o.x, o.y, z + H + 1.4, 2.6], [o.x, o.y, z + H + 7, 2.6]], 10, '#ffe9b0', MAT.LAMP); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; m.tube([[o.x + Math.cos(a) * 3.8, o.y + Math.sin(a) * 3.8, z + H + 1, 0.2], [o.x + Math.cos(a) * 3.8, o.y + Math.sin(a) * 3.8, z + H + 7.2, 0.2]], 4, '#2a2c30', MAT.IRON); }
  m.tube([[o.x, o.y, z + H + 7, 4.8], [o.x, o.y, z + H + 11, 0.4]], 14, '#8a2a22', MAT.PLAIN); m.box(o.x + 12, o.y + 3, z, z + 9, 6, 4.5, '#d8d2c4', MAT.PLAIN, 0.3); m.box(o.x + 12, o.y + 3, z + 9, z + 13, 6.6, 5, '#5a4038', MAT.PLAIN, 0.3, 0.15);
  SCN.light = { x: o.x, y: o.y, z: z + H + 4.2 };
}
function desertMesh(m) {
  const color = (o, x, y) => { const k = fbm(x * 0.02, y * 0.02), g = smooth(94, 70, o + (k - 0.5) * 50) * smooth(8, 18, o); return blend(blend(LV.bank, blend(LV.ground, '#c79a58', k * 0.8), smooth(6, 30, o)), blend(LV.verge, '#5f8a38', k), g); };
  for (const [side, off] of [[1, [-22, -6, 0, 5, 12, 22, 45, 70, 92, 115, 160, 215, 280, 360, 460, 580, 700]], [-1, [-22, -6, 0, 5, 12, 22, 45, 70, 92, 115, 160, 215, 280, 360, 460, 600, 800, 1100, 1700, 3200, 7000]]]) {
    m.grid(RIVER_N * 2, off.length - 1, (u, v) => {
      const t = u * RIVER_N, i = Math.floor(t) % RIVER_N, f = t - Math.floor(t), a = river.pts[i], b = river.pts[(i + 1) % RIVER_N], o = side * (RIVER_HALF + off[Math.round(v * (off.length - 1))]);
      const x = mix(a.x, b.x, f) + mix(a.nx, b.nx, f) * o, y = mix(a.y, b.y, f) + mix(a.ny, b.ny, f) * o; return [x, y, desertZ(x, y)];
    }, (u, v, p) => color(riverNear(p[0], p[1]).d - RIVER_HALF, p[0], p[1]), MAT.TERRAIN);
  }
  m.grid(48, 8, (u, v) => { const a = u * 6.2832, r = v * 620, x = Math.cos(a) * r, y = Math.sin(a) * r; return [x, y, desertZ(x, y) - 1.5]; }, (u, v, p) => color(500, p[0], p[1]), MAT.TERRAIN);
}
function coastMesh(m) {
  const off = [-34, -8, 0, 8, 18, 32, 50, 66, 90, 130, 190, 270, 380, 520, 720, 1000, 1500, 2300, 3600], X = []; for (let x = -7000; x <= 7000; x += Math.abs(x) < worldR + 800 ? 26 : 380) X.push(x);
  for (const side of [1, -1]) m.grid(X.length - 1, off.length - 1, (u, v) => { const x = X[Math.round(u * (X.length - 1))], y = side * (shoreY(x, side) + off[Math.round(v * (off.length - 1))]); return [x, y, coastZ(x, y)]; },
    (u, v, p) => { const o = Math.abs(p[1]) - shoreY(p[0], side), k = fbm(p[0] * 0.02, p[1] * 0.02); return blend(blend(LV.wet, LV.sand, smooth(0, 14, o)), blend(blend(LV.edge, LV.grass, k), '#2f6a34', smooth(120, 420, o) * 0.8), smooth(44, 66, o + (k - 0.5) * 30)); }, MAT.TERRAIN);
}
function fortTrim(m, f) {   // gate, slits, stacked shot and a roof on the keep
  const c = Math.cos(f.a), s = Math.sin(f.a), P = (u, v) => [f.x + u * c - v * s, f.y + u * s + v * c], b = (u, v, z0, z1, l, w, col, mat = MAT.PLAIN, ts = 1) => { const q = P(u, v); m.box(q[0], q[1], z0, z1, l, w, col, mat, f.a, ts); };
  b(FORT_H + 4.2, 0, 0, 14, 0.6, 7, '#2e2016'); b(FORT_H + 4.6, 0, 13, 16, 1, 8.4, '#8f836a', MAT.STONE);
  for (const v of [-56, -38, -20, 20, 38, 56]) { b(FORT_H + 4.2, v, 12, 17, 0.5, 1.8, '#17120e'); const q = P(FORT_H + 5, v), e = P(FORT_H + 11, v); m.tube([[q[0], q[1], 14.5, 1.1], [e[0], e[1], 15, 0.9]], 8, '#17181b', MAT.IRON, true); }
  b(0, 0, 41.5, 56, 25, 25, '#7d3b2a', MAT.PLAIN, 0.12); for (const v of [-12, 0, 12]) for (const z of [12, 26]) b(22.2, v, z, z + 6, 0.5, 1.8, '#17120e');
}
function farPyramids(m) { for (const [b, h, w] of FAR_PYRAMIDS) { const d = 5600, x = Math.cos(b) * d, y = Math.sin(b) * d; m.box(x, y, -20, h * 15, w * 15, w * 15, '#c79f60', MAT.STONE, b * 3, 0); } }
function volcano(m) {
  for (const [x, y, r, h] of [[1500, 5300, 2100, 1150], [-3300, -5200, 1800, 640], [4600, -4300, 1500, 520]]) m.grid(40, 12, (u, v) => { const a = u * 6.2832, q = 1 - v * 0.93, z = h * Math.pow(v, 1.9) * (0.9 + 0.25 * fbm(u * 9, v * 4)) - (v > 0.97 ? h * 0.05 : 0); return [x + Math.cos(a) * r * q, y + Math.sin(a) * r * q, z - 20]; }, (u, v) => blend('#2f6a3c', '#5a5450', smooth(0.45, 0.9, v)), MAT.TERRAIN);
}

// ================= things that live here =================
function makeLife() {
  const L = { birds: [], pods: [], whale: null, puff: 0 }, i = LEVELS.indexOf(LV), n = [7, 5, 9, 8, 4][i];
  const base = LV.strait ? [STRAIT_START, 0] : LV.river ? [river.pts[4].x, river.pts[4].y] : [0, 160];
  for (let k = 0; k < n; k++) L.birds.push({ m: i === 2 ? 'ibis' : 'gull', x: base[0], y: base[1], r: rnd(70, 260), h: rnd(48, 110), w: rnd(0.12, 0.24) * (Math.random() < 0.5 ? -1 : 1), a: Math.random() * 6.28, f: Math.random() * 6, s: i === 4 ? 1.9 : 1.25 });
  L.podT = rnd(5, 9); L.whaleT = rnd(10, 16);
  return L;
}
function updateLife(dt) {
  const L = SCN.life; if (!L || !p) return;
  for (const b of L.birds) {   // they wheel about, drifting along with you
    b.x += (p.x + Math.cos(p.h) * 130 - b.x) * dt * 0.10; b.y += (p.y + Math.sin(p.h) * 130 - b.y) * dt * 0.10; b.a += b.w * dt; b.f += dt * (Math.sin(b.a * 3 + b.r) > 0.1 ? 9 : 2.2);
  }
  if (LV === LEVELS[0] || LV === LEVELS[3]) {   // dolphins come to play in the bow wave
    L.podT -= dt;
    if (L.podT <= 0 && p.alive) { L.podT = rnd(16, 26); const sd = Math.random() < 0.5 ? 1 : -1; for (let k = 0; k < 3; k++) L.pods.push({ t: -k * 0.55 - Math.random() * 0.2, off: sd * rnd(34, 62), ahead: rnd(10, 60), n: 0, hop: rnd(1.25, 1.5) }); }
    for (let k = L.pods.length - 1; k >= 0; k--) {
      const d = L.pods[k]; d.t += dt; const j = Math.floor(d.t / d.hop); if (d.t < 0) continue; if (j > 4) { L.pods.splice(k, 1); continue; }
      const f = d.t / d.hop - j, c = Math.cos(p.h), s = Math.sin(p.h), al = d.ahead + (f - 0.5) * 34; d.x = p.x + c * al - s * d.off; d.y = p.y + s * al + c * d.off; d.z = Math.sin(f * Math.PI) * 11 - 2.6; d.pt = Math.cos(f * Math.PI) * 1.0; d.h = p.h;
      if (shoalCpu(d.x, d.y) < 14) { d.z = -30; continue; }
      if (d.z > 0 !== d.up) { d.up = d.z > 0; splash(d.x, d.y, false, true); if (d.up) SND.dolphin(d.x, d.y); }
    }
  }
  if (LV.boss) {
    L.whaleT -= dt;
    if (L.whaleT <= 0 && !L.whale) { const a = p.h + rnd(-0.55, 0.55), d = rnd(520, 760); L.whale = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, h: a + (Math.random() < 0.5 ? 1.5 : -1.5), t: 0 }; SND.whale(); }
    const w = L.whale; if (w) { w.t += dt; if (w.t > 0.2 && !w.a) { w.a = 1; bigSplash(w.x, w.y, 1.6); } if (w.t > 3.1 && !w.b) { w.b = 1; bigSplash(w.x + Math.cos(w.h) * 60, w.y + Math.sin(w.h) * 60, 2.6); SND.splash(w.x, w.y, 1); } if (w.t > 4.5) { L.whale = null; L.whaleT = rnd(28, 45); } }
  }
  if (LV.strait && (L.puff -= dt) <= 0) L.puff = 0.5;
}

// ================= drawing =================
let GLW = 0, GLH = 0, VP = null, FR = {}, frameN = 0, windVis = { x: 1, y: 0 };
const MAX_PIXELS = 3e6;   // the most pixels the sea is drawn at. A phone stays under it; a sharp laptop or iPad screen is drawn a little softer and stretched
function sizeGL() {
  if (!gl) return;
  const k = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (W * H))) * quality; GLW = Math.max(16, Math.round(W * k)); GLH = Math.max(16, Math.round(H * k));
  glCanvas.width = GLW; glCanvas.height = GLH; makeTargets(GLW, GLH);
}
function viewProj(tilt, mirror) {
  const c = cam.c, s = cam.s, n = 3, f = 11000, A = (f + n) / (f - n), B = -2 * f * n / (f - n), mz = mirror ? -1 : 1;
  const lin4 = (x, y, z) => [x, y, z, -(x * cam.x + y * cam.y + z * cam.z)];
  const r = lin4(s, -c, 0), d = lin4(COSP * c, COSP * s, -SINP), v = lin4(SINP * c, SINP * s, COSP);
  const X = r.map((q, i) => 2 * F / W * q + (2 * cx / W - 1) * d[i]), Y = v.map((q, i) => 2 * F / H * q + (1 - 2 * cy / H) * d[i]), ct = Math.cos(tilt), st = Math.sin(tilt);
  const X2 = X.map((q, i) => q * ct + Y[i] * (H / W) * st), Y2 = X.map((q, i) => -q * (W / H) * st + Y[i] * ct), Z = d.map((q, i) => q * A + (i === 3 ? B : 0)), o = new Float32Array(16);
  for (let i = 0; i < 4; i++) { const k = i === 2 ? mz : 1; o[i * 4] = X2[i] * k; o[i * 4 + 1] = Y2[i] * k; o[i * 4 + 2] = Z[i] * k; o[i * 4 + 3] = d[i] * k; }
  return o;
}
function skyRays(tilt) {
  const c = cam.c, s = cam.s, ct = Math.cos(tilt), st = Math.sin(tilt), fw = [COSP * c, COSP * s, -SINP], up = [SINP * c, SINP * s, COSP], rt = [s, -c, 0], ox = 2 * cx / W - 1, oy = 1 - 2 * cy / H, kx = W / (2 * F), ky = H / (2 * F);
  const at = (x, y) => { const X = x * ct - y * (H / W) * st, Y = x * (W / H) * st + y * ct, a = (X - ox) * kx, b = (Y - oy) * ky; return [0, 1, 2].map(i => fw[i] + rt[i] * a + up[i] * b); };
  const o = at(0, 0), a = at(1, 0), b = at(0, 1); return { uRayA: o, uRayB: v3.sub(a, o), uRayC: v3.sub(b, o) };
}
// how a ship sits on the water: height, pitch and roll taken from the waves under her
function shipPose(s) {
  const c = Math.cos(s.h), n = Math.sin(s.h), sw = LV.swell || 1, sc = s.sc, hurt = s.alive ? 1 - clamp(s.hp / s.maxHp, 0, 1) : 1, L = 19 * sc, B = 8 * s.bw;
  const zb = seaH(s.x + c * L, s.y + n * L), zs = seaH(s.x - c * L, s.y - n * L), zp = seaH(s.x - n * B, s.y + c * B), zt = seaH(s.x + n * B, s.y - c * B), zm = seaH(s.x, s.y);
  let z = (zb + zs + zp + zt + zm * 2) / 6 + Math.sin(time * 1.7 + s.bob) * 0.5, pitch = Math.atan2(zb - zs, 2 * L) * 0.85 + Math.sin(time * 0.95 + s.bob * 1.7) * PITCH * 0.6 / Math.sqrt(sc) + (s.recoil || 0) * 0.02;
  let roll = Math.atan2(zp - zt, 2 * B) * 0.55 / Math.sqrt(sc) + Math.sin(time * 1.25 + s.bob) * ROLL * 0.55 * Math.sqrt(sw) / Math.sqrt(sc) + s.kick * 0.5 * Math.sin(time * 5) + (s.turnS || 0) * 0.10 * clamp(s.speed / SHIP_SPEED, 0, 1) + hurt * 0.08 * (s.bob > 3 ? 1 : -1) + (s.recoil || 0) * 0.05 * (s.recoilS || 0);
  if (!s.alive) { const t = s.sinking; z -= 1.5 * Math.pow(t, 1.9) * Math.pow(sc, 0.8); pitch += 0.62 * smooth(0.4, 7, t); roll += (s.bob > 3 ? 1 : -1) * 0.55 * smooth(0, 6, t); }
  s.pose = { z, pitch, roll, M: M4.ship(s.x, s.y, z, s.h, pitch, roll, sc, s.bw, sc) };
  // the yards swing to the wind, and the sails fill or shiver
  const rel = wrap(windA - s.h), want = clamp(rel * 0.42, -0.6, 0.6) * (Math.abs(rel) > 2.7 ? 0.4 : 1), draws = Math.cos(rel - want);
  s.brace = s.brace === undefined ? want : s.brace + (want - s.brace) * Math.min(1, frameDt * 1.8);
  const fill = (0.07 + 0.15 * windS) * (draws > 0 ? 0.5 + 0.5 * draws : -0.5) * (s.alive ? 1 : 0.4); s.fill = s.fill === undefined ? fill : s.fill + (fill - s.fill) * Math.min(1, frameDt * 3); s.luff = clamp(1.2 - draws * 1.2, 0.15, 2.2) * (0.5 + windS); s.wside = -Math.sin(rel);
  return s.pose;
}
const ID4 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const OBJ0 = { uAnim: [0, 0, 0, 0], uMast: [12, -2, -15], uFlagD: [1, 0, 0.5, 0], uHullC: [0.03, 0.03, 0.03], uSailC: [0.8, 0.75, 0.6], uFlagA: [1, 0, 0], uFlagB: [1, 1, 1], uFlagE: [0, 0, 1], uDmg: [0, 0, 1, 0], uRim: [0, 0, 0, 0], uOpt: [0, 1, 1, 110], uEmblem: 0 };
function drawMesh(mesh, M, o) { if (!mesh) return; setU({ uM: M }); setU(OBJ0); if (o) setU(o); gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_INT, 0); }
function shipLook(s) {
  if (!s.look) { const k = s.player ? 3 : s.boss ? 2 : 0; s.look = { hull: lin(s.hull), sail: lin(s.sail).map(v => Math.min(0.9, v * 1.02 + 0.012)), a: s.player ? lin('#c8102e') : s.boss ? lin('#1d3f8f') : lin(s.flag === '#2c2c33' ? '#1a1a1e' : s.flag), b: lin('#f2efe6'), e: lin('#c22134'), k }; }
  const l = s.look, lb = windVis.x * -Math.sin(s.h) + windVis.y * Math.cos(s.h), la = windVis.x * Math.cos(s.h) + windVis.y * Math.sin(s.h), v = clamp(s.speed / 80, -1, 1) * 0.5, n = Math.hypot(la - v, lb) || 1;
  const hurt = s.alive ? 1 - clamp(s.hp / s.maxHp, 0, 1) : 1;
  return { uAnim: [s.brace, s.fill, s.luff, s.wside], uFlagD: [(la - v) / n, lb / n, 0.25 + windS * 0.75, 0], uHullC: l.hull, uSailC: l.sail, uFlagA: l.a, uFlagB: l.b, uFlagE: l.e, uDmg: [hurt, s.glow || 0, 1, s.bob], uRim: s.rim || [0, 0, 0, 0], uOpt: [l.k, s.boss ? 2 : 1, 1, s.player ? 0 : 95], uEmblem: s.boss ? 1 : 0 };
}
const shipMesh = s => s.player ? MODEL.player : s.boss ? MODEL.boss : MODEL.enemy;
const visibleShips = () => [p, ...enemies].filter(s => s && !s.battery && (s.alive || s.sinking < SINK_TIME) && !s.gone);
function gunMatrix(s) {   // the long gun amidships: kicks back as it fires
  const e = s.elev * DEG, ba = -s.bearing, k = (s.recoil || 0) * 3.2, x = [Math.cos(ba) * Math.cos(e), Math.sin(ba) * Math.cos(e), Math.sin(e)], y = [-Math.sin(ba), Math.cos(ba), 0], z = v3.cross(x, y);
  return M4.mul(s.pose.M, M4.basis(x, y, z, [4 - x[0] * k, -x[1] * k, 10.4 - x[2] * k]));
}
function drawSolids(pass) {   // pass: 'shadow' | 'refl' | 'main'
  const D = pass === 'shadow', q = D ? 'D' : '';
  useProg('obj' + q); setU(FR); setU({ uClip: pass === 'refl' ? 1 : 0, uTv: time });
  if (!D && SCN.far) drawMesh(SCN.far, ID4, { uOpt: [0, 1, 0.72, 0] });
  drawMesh(SCN.land, ID4); drawMesh(SCN.props, ID4);
  for (const f of SCN.flags) drawMesh(f.mesh, ID4, { uFlagD: [windVis.x, windVis.y, 0.3 + windS * 0.7, 0], uFlagA: f.colors[0], uFlagB: f.colors[1], uFlagE: f.colors[2], uOpt: [1, 1, 1, 0] });
  for (const e of enemies) if (e.battery) {
    const a = e.alive ? Math.atan2(p.y - e.y, p.x - e.x) : 0.8, k = e.alive ? 0 : -0.35, M = M4.ship(e.x - Math.cos(a) * (e.recoil || 0) * 4, e.y - Math.sin(a) * (e.recoil || 0) * 4, BATTERY_Z, a, k * 0.4, k, 1, 1, 1);
    drawMesh(MODEL.battery, M, { uRim: e.rim || [0, 0, 0, 0] });
  }
  for (const s of visibleShips()) {
    const lk = shipLook(s), mesh = shipMesh(s); drawMesh(mesh.hull, s.pose.M, lk);
    if (s.player) { drawMesh(MODEL.gun, gunMatrix(s), { uRim: s.gunRim || [0, 0, 0, 0], uOpt: [0, 1, 1, 0] }); const b = -s.bearing; drawMesh(MODEL.carriage, M4.mul(s.pose.M, M4.basis([Math.cos(b), Math.sin(b), 0], [-Math.sin(b), Math.cos(b), 0], [0, 0, 1], [4, 0, 9.9])), { uOpt: [0, 1, 1, 0] }); }
    if (!s.player || pass !== 'main') drawMesh(mesh.sails, s.pose.M, lk);
  }
  if (pass !== 'refl') for (const b of balls) drawMesh(MODEL.ball, M4.ship(b.x, b.y, b.z + (b.dz || 0), 0, 0, 0, 2.1, 2.1, 2.1), { uRim: b.owner.player ? [0, 0, 0, 0] : [1, 0.25, 0.05, 1.3], uOpt: [0, 1, 1, 90] });
  for (const c of crocs) {
    const lurk = c.st === 'lurk', z = lurk ? seaH(c.x, c.y) - 1.9 : c.z + 1, pt = lurk ? 0 : clamp(c.vz / 260, -0.7, 0.7), M = M4.ship(c.x, c.y, z, c.h + (lurk ? Math.sin(time * 3) * 0.06 : 0), pt, 0, 1.12, 1.12, 1.12), j = lurk ? 0.03 : 0.75 * smooth(0, 0.35, c.air || 0), cj = Math.cos(j), sj = Math.sin(j);
    drawMesh(MODEL.croc, M); drawMesh(MODEL.jaw, M4.mul(M, M4.basis([cj, 0, sj], [0, 1, 0], [-sj, 0, cj], [6, 0, 1.0])));
  }
  const L = SCN.life;
  if (L && !(D && L.birds.length > 20)) {
    for (const d of L.pods) if (d.x !== undefined && d.t > 0) drawMesh(MODEL.dolphin, M4.ship(d.x, d.y, d.z + seaH(d.x, d.y), d.h, d.pt, 0, 1, 1, 1));
    if (L.whale) { const w = L.whale, f = w.t / 3.2, a = f * 60; drawMesh(MODEL.whale, M4.ship(w.x + Math.cos(w.h) * a, w.y + Math.sin(w.h) * a, Math.sin(Math.min(1.25, f) * Math.PI) * 48 - 26, w.h, 0.95 - f * 1.5, f * 1.2, 1, 1, 1)); }
    if (!D) for (const b of L.birds) { const x = b.x + Math.cos(b.a) * b.r, y = b.y + Math.sin(b.a) * b.r, sg = Math.sign(b.w); drawMesh(MODEL[b.m], M4.ship(x, y, b.h + Math.sin(b.a * 2.3) * 9, b.a + sg * Math.PI / 2, 0, sg * -0.35, b.s, b.s, b.s), { uAnim: [Math.sin(b.f) * 0.9 + 0.15, 0, 0, 0], uOpt: [0, 1, 1, 70] }); }
  }
  // plants
  useProg('plant' + q); setU(FR); setU({ uClip: pass === 'refl' ? 1 : 0, uTv: time, uWnd: [windVis.x, windVis.y, windS] });
  for (const [name, kind, n] of [['trunk', 0, SCN.nPalm], ['crown', 1, SCN.nPalm], ['bush', 2, SCN.nBush], ['reed', 2, SCN.nReed], ['heath', 2, SCN.nHeath]]) {
    if (!n || (D && kind === 2 && name !== 'bush')) continue; const g = MODEL[name]; setU({ uKind: kind }); gl.bindVertexArray(g.vao); gl.drawElementsInstanced(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0, n);
  }
}
function cullPlants() {
  const tanH = W / 2 / F * 1.25 + 0.1;
  const pack = (list, targets, reach, pad, max) => {
    let n = 0; const d = targets[0].inst.data;
    for (const q of list) {
      const dx = q[0] - cam.x, dy = q[1] - cam.y, f = dx * cam.c + dy * cam.s, r = Math.abs(dx * cam.s - dy * cam.c);
      if (f < -pad || f > reach || r > f * tanH + pad || n >= max) continue;
      d.set(q, n * 8); n++;
    }
    for (const t of targets) { if (t !== targets[0]) t.inst.data.set(d.subarray(0, n * 8)); if (n) upload(t.inst, n * 8); }
    return n;
  };
  const P = SCN.plants; SCN.nPalm = pack(P.palm, [MODEL.trunk, MODEL.crown], 2100, 90, 700); SCN.nBush = pack(P.bush, [MODEL.bush], 1900, 60, 1300); SCN.nReed = pack(P.reed, [MODEL.reed], 900, 40, 900); SCN.nHeath = pack(P.heath, [MODEL.heath], 1300, 40, 700);
}
// foam behind each ship: a churned track down the middle and two arms spreading from the bow
function drawWakes() {
  const d = GEO.wake.data; let n = 0; const push = (x, y, v, al, st, age) => { if (n + 6 > d.length) return; d[n++] = x; d[n++] = y; d[n++] = v; d[n++] = al; d[n++] = st; d[n++] = age; };
  for (const s of [p, ...enemies]) {
    const T = s && s.trail; if (!T || T.length < 2) continue;
    const row = (q, i) => { const age = clamp((time - q.t) / WAKE_LIFE, 0, 1), w = (6 + age * 40) * s.bw; return { q, age, w, st: q.sp * smooth(0, 0.1, age + (i ? 0.03 : 0)) * (i === 0 ? 0 : i === T.length - 1 ? 0.35 : 1) }; };
    const pts = [...T]; if (s.alive) pts.push({ x: s.x - Math.cos(s.h) * 17 * s.sc, y: s.y - Math.sin(s.h) * 17 * s.sc, nx: -Math.sin(s.h), ny: Math.cos(s.h), t: time, sp: clamp(Math.abs(s.speed) / 55, 0, 1.1) });
    let a = row(pts[0], 0);
    for (let i = 1; i < pts.length; i++) {
      const b = row(pts[i], i);
      for (const [v0, v1] of [[-1, 0], [0, 1]]) { const P = (r, v) => push(r.q.x + r.q.nx * r.w * v, r.q.y + r.q.ny * r.w * v, v, 0, r.st, r.age); P(a, v0); P(b, v0); P(b, v1); P(a, v0); P(b, v1); P(a, v1); }
      a = b;
    }
  }
  if (!n) return;
  useProg('wake'); setU(FR); gl.bindVertexArray(GEO.wake.vao); upload(GEO.wake, n); gl.drawArrays(gl.TRIANGLES, 0, n / 6);
}
function drawDecals() {
  if (!DECALS.length) return;
  useProg('decal'); setU(FR); gl.bindVertexArray(GEO.decal.vao);
  for (const q of DECALS) {
    setU({ uD: [q.x, q.y, q.rx, q.ry], uD2: [q.rot, q.z, q.lift, 0], uKind: q.kind, uFade: q.fade, uPar: q.par, uCol: q.col });
    if (q.over) { gl.depthFunc(gl.GREATER); setU({ uFade: q.fade * 0.35 }); gl.drawElements(gl.TRIANGLES, GEO.decal.n, gl.UNSIGNED_INT, 0); gl.depthFunc(gl.LEQUAL); setU({ uFade: q.fade }); }
    gl.drawElements(gl.TRIANGLES, GEO.decal.n, gl.UNSIGNED_INT, 0);
  }
}
function drawParticles() {
  const list = []; for (const q of parts) if (!q.text && q.k !== undefined) { const c = camSpace(q.x, q.y, q.z); if (c.d > 5 && c.d < 2600) { q.d = c.d; list.push(q); } }
  if (!list.length) return;
  list.sort((a, b) => b.d - a.d); if (list.length > MAXP) list.splice(0, list.length - MAXP);
  const d = GEO.partI.data; let n = 0;
  for (const q of list) {
    const f = q.t / q.life, sz = q.size * (1 + q.grow * f), a = q.a * (q.fin ? smooth(0, q.fin, f) : 1) * (1 - smooth(q.hold || 0, 1, f)) * smooth(14, 60, q.d);
    d[n++] = q.x; d[n++] = q.y; d[n++] = q.z + (q.up ? sz * (q.asp || 1) * 0.9 : 0); d[n++] = sz; d[n++] = sz * (q.asp || 1); d[n++] = (q.rot || 0) + (q.spin || 0) * q.t; d[n++] = q.k; d[n++] = q.glow || 0; d[n++] = q.c[0]; d[n++] = q.c[1]; d[n++] = q.c[2]; d[n++] = a;
  }
  useProg('part'); setU(FR); setU({ uRight: [cam.s, -cam.c, 0], uUp: [SINP * cam.c, SINP * cam.s, COSP] });
  gl.bindVertexArray(GEO.part.vao); upload(GEO.partI, n); gl.drawElementsInstanced(gl.TRIANGLES, GEO.part.n, gl.UNSIGNED_INT, 0, n / 12);
}
// a glowing ribbon between two points, always turned to face you; core = 1 for a hard bright centre
function beam(a, b, wa, wb, col, ia, ib, core) { BEAMS.push([a, b, wa, wb, col, ia, ib === undefined ? ia : ib, core ? 1 : 0]); }
function drawBeams() {
  if (!BEAMS.length) return;
  const d = GEO.beam.data; let n = 0;
  for (const [a, b, wa, wb, c, ia, ib, core] of BEAMS) {
    if (n + 54 > d.length) break;
    const t = v3.sub(b, a), v = v3.sub([cam.x, cam.y, cam.z], a), s = v3.nrm(v3.cross(t, v)), nr = smooth(35, 130, Math.min(Math.hypot(...v), Math.hypot(cam.x - b[0], cam.y - b[1], cam.z - b[2]))); if (nr <= 0) continue; const P = (q, w, k, i) => { d[n++] = q[0] + s[0] * w * k; d[n++] = q[1] + s[1] * w * k; d[n++] = q[2] + s[2] * w * k; d[n++] = k; d[n++] = core; d[n++] = c[0]; d[n++] = c[1]; d[n++] = c[2]; d[n++] = i * nr; };
    P(a, wa, -1, ia); P(b, wb, -1, ib); P(b, wb, 1, ib); P(a, wa, -1, ia); P(b, wb, 1, ib); P(a, wa, 1, ia);
  }
  useProg('beam'); setU(FR); gl.bindVertexArray(GEO.beam.vao); upload(GEO.beam, n); gl.drawArrays(gl.TRIANGLES, 0, n / 9);
}
function bindTex(unit, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); }

function drawScene(tilt) {
  if (!gl || gl.isContextLost() || !SCN.plants) return;
  frameN++;
  const [sb, se] = LK.sun, sun = [Math.cos(sb) * Math.cos(se), Math.sin(sb) * Math.cos(se), Math.sin(se)];
  windVis = WIND;
  for (const s of visibleShips()) shipPose(s);
  cullPlants();
  // the shadow map covers the water around you and ahead
  const R0 = 330, fx = p.x + cam.c * 130, fy = p.y + cam.s * 130, sl = [Math.cos(sb) * Math.cos(Math.max(se, 0.38)), Math.sin(sb) * Math.cos(Math.max(se, 0.38)), Math.sin(Math.max(se, 0.38))], sx = v3.nrm(v3.cross([0, 0, 1], sl)), sy = v3.cross(sl, sx);
  const snap = 2 * R0 / shadowSize, du = Math.round((fx * sx[0] + fy * sx[1]) / snap) * snap, dv = Math.round((fx * sy[0] + fy * sy[1]) / snap) * snap, dw = fx * sl[0] + fy * sl[1], Z = 700;
  const shM = new Float32Array([sx[0] / R0, sy[0] / R0, -sl[0] / Z, 0, sx[1] / R0, sy[1] / R0, -sl[1] / Z, 0, sx[2] / R0, sy[2] / R0, -sl[2] / Z, 0, -du / R0, -dv / R0, dw / Z, 1]);
  const lt = LIGHT.t < LIGHT.life ? (1 - LIGHT.t / LIGHT.life) ** 1.5 : 0, brew = storm && storm.warn ? smooth(0, 1, 1 - storm.warn.t / LIGHTNING_WARN) : 0;
  VP = viewProj(tilt, false);
  FR = { uVP: VP, uCam: [cam.x, cam.y, cam.z], uSunD: sun, uSunC: LK.sunC, uAmb: LK.amb, uTop: lin(LK.top), uHor: lin(LK.hor), uMisc: [time, Math.min(0.75, flashW * 1.5), LK.cloud, LK.fog], uPt: [LIGHT.x, LIGHT.y, LIGHT.z, LIGHT.r], uPtC: LIGHT.c.map(v => v * lt), uExp: LK.exp,
    uNoise: 0, uShMap: 1, uShoal: 2, uWat: 3, uRefl: 4, uLeaf: 5, uPart: 6, uShM: shM, uShOn: LK.storm ? 0 : 1, uWv: new Float32Array(SEA.waves.flatMap(w => [w.kx, w.ky, w.w, w.a])), uRg: new Float32Array(SEA.rogue.flat()), uRgA: SEA.rogueA, uShE: 1 / (2 * SEA.E), uTw: SEA.t,
    uClL: LK.clL, uClD: LK.clD, uClV: [Math.cos(windA0) * LK.clV, Math.sin(windA0) * LK.clV], uStorm: LK.storm ? 1 : 0, uBrew: storm && storm.warn ? [storm.warn.x - cam.x, storm.warn.y - cam.y, 420, brew * 1.5] : [0, 0, 1, 0],
    uFoamC: LV.foam ? [0.80, 0.86, 0.78] : [0.92, 0.96, 0.98], uWet: LK.wet || 0 };
  bindTex(0, TEX.noise); bindTex(2, TEX.shoal); bindTex(3, TEX.water); bindTex(5, TEX.leaf); bindTex(6, TEX.part); bindTex(1, null); bindTex(4, null);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
  if (!LK.storm) { gl.bindFramebuffer(gl.FRAMEBUFFER, RT.shadow.fb); gl.viewport(0, 0, shadowSize, shadowSize); gl.clear(gl.DEPTH_BUFFER_BIT); FR.uVP = shM; drawSolids('shadow'); }
  bindTex(1, RT.shadow.tex);
  if (reflOn) { gl.bindFramebuffer(gl.FRAMEBUFFER, RT.refl.fb); gl.viewport(0, 0, RT.refl.w, RT.refl.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); FR.uVP = viewProj(tilt, true); drawSolids('refl'); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, GLW, GLH); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); FR.uVP = VP;
  drawSolids('main');
  bindTex(4, RT.refl.tex);
  useProg('water'); setU(FR); setU({ uDir: [cam.c, cam.s], uRes: [GLW, GLH], uDeep: lin(LK.deep), uMid: lin(LK.mid), uShal: lin(LK.shal), uSea: [LK.chop * (0.8 + 0.4 * windS), LK.crest, LV.rain ? 1 : 0, reflOn ? 1 : 0], uAmp: LK.amp });
  gl.bindVertexArray(GEO.sea.vao); gl.drawElements(gl.TRIANGLES, GEO.sea.n, gl.UNSIGNED_INT, 0);
  useProg('sky'); setU(FR); setU(skyRays(tilt)); setU({ uDisc: LK.disc }); gl.bindVertexArray(GEO.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
  // see-through things, back to front as far as it matters
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  drawWakes(); drawDecals();
  useProg('obj'); setU(FR); setU({ uClip: 0, uTv: time });
  for (const s of visibleShips().filter(s => !s.player).concat(visibleShips().filter(s => s.player))) {
    const lk = shipLook(s), m = shipMesh(s); drawMesh(m.rig, s.pose.M, s.player ? Object.assign({}, lk, { uDmg: [lk.uDmg[0], 0, 0.55, 0] }) : lk);
    if (s.player) drawMesh(m.sails, s.pose.M, Object.assign({}, lk, { uDmg: [lk.uDmg[0], 0, state === 'menu' ? 0.94 : s.sailA, s.bob] }));   // your own sails stay see-through so they don't hide the view
  }
  drawParticles();
  if (SCN.light) { const l = SCN.light, a = time * 0.55; for (const k of [0, Math.PI]) { const d = [Math.cos(a + k), Math.sin(a + k)]; beam([l.x, l.y, l.z], [l.x + d[0] * 900, l.y + d[1] * 900, l.z - 30], 3, 95, [1, 0.88, 0.6], 0.30, 0); } }
  drawBeams();
  gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null); bindTex(1, null); bindTex(4, null);
  DECALS = []; BEAMS = [];
}

// if a phone can't keep up, give up a little sharpness first, then reflections, so it always feels smooth. If that doesn't
// make it any faster the limit is somewhere else (Low Power Mode holds an iPhone to 30 frames a second), so put it back
const PERF = { f: [], step: 0, was: 0, miss: 0, pin: /[?&]q=1/.test(location.search) };
const QUALITY = [[1, true], [0.8, true], [0.8, false], [0.62, false], [0.5, false]];
function setQuality(k) { PERF.step = k; [quality, reflOn] = QUALITY[k]; sizeGL(); }
function perfTick(ms) {
  if (PERF.pin || document.hidden || ms > 200 || (state === 'play' && time < 2)) return;
  PERF.f.push(ms); if (PERF.f.length < 90) return;
  // judge both the average and how many frames came late: a few long ones are what you feel, and an average hides them
  const f = PERF.f.sort((a, b) => a - b), avg = f.reduce((t, x) => t + x, 0) / f.length, beat = f[f.length >> 2], late = f.filter(x => x > beat * 1.6).length / f.length, bad = avg * (1 + 2 * late); PERF.f = [];
  if (PERF.was) {
    const helped = bad < PERF.was * 0.93; PERF.was = 0;
    if (!helped) { setQuality(PERF.step - 1); if (++PERF.miss > 1) PERF.pin = true; return; }
  }
  if ((avg < 19 && late < 0.12) || PERF.step >= QUALITY.length - 1) return;
  PERF.was = bad; setQuality(PERF.step + 1);
}
