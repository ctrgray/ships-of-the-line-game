'use strict';
// Ships of the Line: the WebGL2 engine. Shaders, procedural textures, a mesh builder, and the wave function that both the
// GPU (to draw the sea) and the CPU (to float the ships) use. No assets, no libraries. scene.js draws the world with it.

const MAT = { PLAIN: 0, HULL: 1, SAIL: 2, FLAG: 3, DECK: 4, ROPE: 5, NET: 6, STERN: 7, GOLD: 8, STONE: 9, SKIN: 10, TERRAIN: 11, WING: 12, ROCK: 13, TEMPLE: 14, LAMP: 15, IRON: 16, PORT: 17 };

const glCanvas = document.getElementById('gl');
let gl = null;

// ---- small matrix helpers (column-major) ----
const M4 = {
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  // axes (each a 3-vector) and an origin
  basis(x, y, z, o) { return new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, o[0], o[1], o[2], 1]); },
  // heading h, then pitch (bow up) and roll (port side up), scaled
  ship(x, y, z, h, pitch, roll, sa, sb, sz) {
    const c = Math.cos(h), s = Math.sin(h), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    const f = [c * cp, s * cp, sp], l0 = [-s, c, 0], u0 = [-c * sp, -s * sp, cp];
    const l = [0, 1, 2].map(i => l0[i] * cr + u0[i] * sr), u = [0, 1, 2].map(i => u0[i] * cr - l0[i] * sr);
    return M4.basis(f.map(v => v * sa), l.map(v => v * sb), u.map(v => v * sz), [x, y, z]);
  },
  pt(m, x, y, z) { return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]; },
};
const v3 = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  nrm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const rgbCache = {};
function rgb(c) {   // '#rrggbb' or [r, g, b] in 0..255
  if (typeof c !== 'string') return c;
  if (!rgbCache[c]) { const n = parseInt(c.slice(1), 16); rgbCache[c] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  return rgbCache[c];
}
const lin = c => rgb(c).map(v => Math.pow(v / 255, 2.2));
const tint = (c, f) => rgb(c).map(v => Math.min(255, v * f));
const blend = (a, b, t) => { a = rgb(a); b = rgb(b); return [0, 1, 2].map(i => mix(a[i], b[i], t)); };
// repeatable noise for shaping things
const hash1 = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const hash2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
  return mix(mix(hash2(i, j), hash2(i + 1, j), u), mix(hash2(i, j + 1), hash2(i + 1, j + 1), u), v);
}
const fbm = (x, y) => vnoise(x, y) * 0.55 + vnoise(x * 2.1 + 5, y * 2.1 + 9) * 0.28 + vnoise(x * 4.3 + 1, y * 4.3 + 3) * 0.17;

// ---- mesh builder: position, normal, uv, colour + material ----
class MB {
  constructor() { this.f = []; this.c = []; this.i = []; this.n = 0; }
  vert(p, n, u, v, col, mat) {
    const c = rgb(col);
    this.f.push(p[0], p[1], p[2], n[0], n[1], n[2], u, v);
    this.c.push(((mat & 255) << 24 | (c[2] & 255) << 16 | (c[1] & 255) << 8 | (c[0] & 255)) >>> 0);
    return this.n++;
  }
  tri(a, b, c, col, mat, uv) {
    const n = v3.nrm(v3.cross(v3.sub(b, a), v3.sub(c, a)));
    const o = [a, b, c].map((p, k) => this.vert(p, n, uv ? uv[k][0] : 0, uv ? uv[k][1] : 0, col, mat));
    this.i.push(o[0], o[1], o[2]);
  }
  quad(a, b, c, d, col, mat, uv) {
    const n = v3.nrm(v3.cross(v3.sub(c, a), v3.sub(d, b)));
    const o = [a, b, c, d].map((p, k) => this.vert(p, n, uv ? uv[k][0] : 0, uv ? uv[k][1] : 0, col, mat));
    this.i.push(o[0], o[1], o[2], o[0], o[2], o[3]);
  }
  // a smooth surface: fn(u, v) -> [x, y, z]; col and uv may be functions of (u, v, p)
  grid(nu, nv, fn, col, mat, uv) {
    const P = [], base = this.n;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(fn(i / nu, j / nv));
    const at = (i, j) => P[Math.max(0, Math.min(nv, j)) * (nu + 1) + Math.max(0, Math.min(nu, i))];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = at(i, j), n = v3.nrm(v3.cross(v3.sub(at(i + 1, j), at(i - 1, j)), v3.sub(at(i, j + 1), at(i, j - 1))));
      const t = uv ? uv(i / nu, j / nv, p) : [i / nu, j / nv];
      this.vert(p, n, t[0], t[1], typeof col === 'function' ? col(i / nu, j / nv, p, n) : col, mat);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      this.i.push(a, b, d, a, d, c);
    }
  }
  // a round bar through a list of [x, y, z, radius]
  tube(path, seg, col, mat, cap) {
    const n = path.length;
    const frames = path.map((p, k) => {
      const t = v3.nrm(v3.sub(path[Math.min(n - 1, k + 1)], path[Math.max(0, k - 1)]));
      const s = v3.nrm(v3.cross(t, Math.abs(t[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
      return [s, v3.cross(s, t)];
    });
    this.grid(seg, n - 1, (u, v) => {
      const k = Math.round(v * (n - 1)), p = path[k], [s, w] = frames[k], a = u * 2 * Math.PI, c = Math.cos(a) * p[3], d = Math.sin(a) * p[3];
      return [p[0] + s[0] * c + w[0] * d, p[1] + s[1] * c + w[1] * d, p[2] + s[2] * c + w[2] * d];
    }, col, mat);
    if (cap) for (const k of [0, n - 1]) {
      const p = path[k], [s, w] = frames[k], pts = [];
      for (let q = 0; q < seg; q++) { const a = q / seg * 2 * Math.PI, c = Math.cos(a) * p[3], d = Math.sin(a) * p[3]; pts.push([p[0] + s[0] * c + w[0] * d, p[1] + s[1] * c + w[1] * d, p[2] + s[2] * c + w[2] * d]); }
      for (let q = 1; q < seg - 1; q++) this.tri(pts[0], pts[q], pts[q + 1], col, mat);
    }
  }
  // a box from half-sizes, turned by rot about z; ts shrinks the top
  box(x, y, z0, z1, hx, hy, col, mat, rot = 0, ts = 1) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const P = (u, v, k, z) => [x + (u * hx * c - v * hy * s) * k, y + (u * hx * s + v * hy * c) * k, z];
    const q = [[1, -1], [1, 1], [-1, 1], [-1, -1]];
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], w = (i % 2 ? hx : hy) * 2;
      this.quad(P(a[0], a[1], 1, z0), P(b[0], b[1], 1, z0), P(b[0], b[1], ts, z1), P(a[0], a[1], ts, z1), col, mat, [[i * 37, z0], [i * 37 + w, z0], [i * 37 + w * (1 + ts) / 2, z1], [i * 37 + w * (1 - ts) / 2, z1]]);
    }
    if (ts > 0.01) this.quad(P(1, -1, ts, z1), P(1, 1, ts, z1), P(-1, 1, ts, z1), P(-1, -1, ts, z1), tint(col, 1.06), mat, [[0, 0], [0, hy * 2], [hx * 2, hy * 2], [hx * 2, 0]].map(([a, b]) => [a + 500, b + 1000]));
  }
  ball(x, y, z, r, col, mat, sx = 1, sy = 1, sz = 1, n = 8) {
    this.grid(n, Math.max(3, n >> 1), (u, v) => { const a = u * 2 * Math.PI, b = (v - 0.5) * Math.PI; return [x + Math.cos(a) * Math.cos(b) * r * sx, y + Math.sin(a) * Math.cos(b) * r * sy, z + Math.sin(b) * r * sz]; }, col, mat);
  }
  build() {
    const buf = new ArrayBuffer(this.n * 36), f = new Float32Array(buf), u = new Uint32Array(buf);
    for (let k = 0; k < this.n; k++) { for (let j = 0; j < 8; j++) f[k * 9 + j] = this.f[k * 8 + j]; u[k * 9 + 8] = this.c[k]; }
    const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(this.i), gl.STATIC_DRAW);
    for (const [loc, n, type, nm, off] of [[0, 3, gl.FLOAT, false, 0], [1, 3, gl.FLOAT, false, 12], [2, 2, gl.FLOAT, false, 24], [3, 4, gl.UNSIGNED_BYTE, true, 32]]) {
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, type, nm, 36, off);
    }
    gl.bindVertexArray(null);
    return { vao, n: this.i.length, bufs: [vb, ib] };
  }
}
function freeMesh(m) { if (!m) return; for (const b of m.bufs) gl.deleteBuffer(b); gl.deleteVertexArray(m.vao); }

// ---- shaders ----
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
`;
const COMMON = `
uniform vec3 uCam, uSunD, uSunC, uAmb, uTop, uHor, uPtC;
uniform vec4 uMisc;            // time, lightning flash, cloud cover, fog density
uniform vec4 uPt;              // a passing light (muzzle flash, explosion, bolt): position and reach
uniform float uExp;
uniform sampler2D uNoise;
#define T uMisc.x
vec3 skyBase(vec3 d) {
  float z = max(d.z, 0.0), s = max(dot(d, uSunD), 0.0);
  vec3 c = mix(uHor, uTop, 1.0 - exp(-z * 3.4));
  c += uSunC * (0.05 * pow(s, 5.0) + 0.10 * pow(s, 40.0)) * (1.0 - uMisc.z * 0.8);
  return c + uMisc.y * vec3(0.45, 0.5, 0.65);
}
vec3 fogged(vec3 c, vec3 p, float k) {
  vec3 v = p - uCam; float d = length(v), f = 1.0 - exp(-pow(d * uMisc.w, 2.0));
  return mix(c, skyBase(normalize(vec3(v.xy, 1.0))), f * k);
}
// ACES filmic curve fit by Krzysztof Narkowicz (CC0)
vec3 tone(vec3 c) {
  c *= uExp;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  return pow(c, vec3(1.0 / 2.2));
}
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;
const SHADOW = `
uniform sampler2DShadow uShMap; uniform mat4 uShM; uniform float uShOn;
float shadow(vec3 p) {
  if (uShOn < 0.5) return 1.0;
  vec3 q = (uShM * vec4(p, 1.0)).xyz * 0.5 + 0.5;
  vec2 e = abs(q.xy - 0.5);
  if (max(e.x, e.y) > 0.495 || q.z > 1.0) return 1.0;
  float o = 0.0006, s = 0.0; q.z -= 0.0016;
  s += texture(uShMap, q + vec3(-o, -o * 0.4, 0.0)); s += texture(uShMap, q + vec3(o * 0.4, -o, 0.0));
  s += texture(uShMap, q + vec3(o, o * 0.4, 0.0)); s += texture(uShMap, q + vec3(-o * 0.4, o, 0.0));
  return mix(s * 0.25, 1.0, smoothstep(0.42, 0.495, max(e.x, e.y)));
}
vec3 litBy(vec3 alb, vec3 N, vec3 P, float sh, float gloss, float trans) {
  float nl = dot(N, uSunD), d = max(nl, 0.0);
  vec3 amb = uAmb * (0.62 + 0.38 * N.z) + uHor * 0.10 * (1.0 - abs(N.z));
  vec3 c = alb * (amb + uSunC * sh * (d + trans * max(-nl, 0.0)));
  if (gloss > 0.0) { vec3 H = normalize(uSunD + normalize(uCam - P)); c += uSunC * sh * gloss * pow(max(dot(N, H), 0.0), 40.0); }
  vec3 L = uPt.xyz - P; float ld = length(L);
  c += alb * uPtC * max(0.25, dot(N, L / max(ld, 0.01))) * pow(max(0.0, 1.0 - ld / max(uPt.w, 1.0)), 2.0);
  return c + alb * uMisc.y * 1.6;
}
`;
const WAVES = `
uniform vec4 uWv[5]; uniform vec4 uRg[2]; uniform vec2 uRgA; uniform sampler2D uShoal; uniform float uShE; uniform float uTw;
float gRogue = 0.0;   // how much of the height is a big wave
float shoalAt(vec2 p) { return texture(uShoal, p * uShE + 0.5).r; }
// height of the sea at p and its slope; q = how coarse the sampling is at range r, so waves too short to show fade out
float waveH(vec2 p, float r, float q, float sd, out vec2 g) {
  float h = 0.0, dm = mix(0.16, 1.0, smoothstep(0.0, 90.0, sd)); g = vec2(0.0);
  for (int i = 0; i < 5; i++) {
    vec2 k = uWv[i].xy; float kl = length(k), ph = dot(k, p) - uWv[i].z * uTw + float(i) * 2.1;
    float e = exp(sin(ph) - 1.0), a = uWv[i].w * dm * 1.6 * smoothstep(1.6, 0.7, q * r * kl);
    h += a * (e - 0.4658); g += a * e * cos(ph) * k;
  }
  for (int j = 0; j < 2; j++) {
    if (uRgA[j] <= 0.0) continue;
    vec2 d = p - uRg[j].xy, w = uRg[j].zw; float al = dot(d, w), la = dot(d, vec2(-w.y, w.x));
    if (abs(la) > 700.0) continue;
    float sg = al < 0.0 ? 100.0 : 36.0, f = uRgA[j] * cos(la / 700.0 * 1.5708) * exp(-al * al / (sg * sg)) * (1.0 + 0.1 * sin(la * 0.03 + uTw * 2.0));
    h += f; gRogue += f; g += w * (-2.0 * al / (sg * sg)) * f;
  }
  return h;
}
`;

const OBJ_VS = HEAD + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aC;
uniform mat4 uVP, uM; uniform vec4 uAnim; uniform vec3 uMast; uniform vec4 uFlagD; uniform float uTv;
out vec3 vP, vN; out vec2 vUV; out vec3 vC; flat out int vMat;
void main() {
  int m = int(aC.a * 255.0 + 0.5), mat = m & 31, grp = m >> 5;
  vec3 p = aP, n = aN;
  if (mat == ${MAT.SAIL}) {              // aN carries (width, height, 0 = square sail / 1 = fore-and-aft)
    float u = aUV.x, v = fract(aUV.y) / 0.98, w = aN.x, hh = aN.y;
    float fl = sin(uTv * 5.0 + u * 7.0 + aUV.y * 3.0) * 0.012 * uAnim.z;
    float S = sin(3.14159 * u), Q = sin(3.14159 * (0.12 + 0.76 * v)), k = (uAnim.y + fl) * w;
    float du = k * 3.14159 * cos(3.14159 * u) * Q / w, dv = k * S * 3.14159 * 0.76 * cos(3.14159 * (0.12 + 0.76 * v)) / hh;
    if (aN.z < 0.5) { p.x += k * S * Q; n = normalize(vec3(1.0, -du, -dv)); }
    else { p.y += k * S * Q * sign(uAnim.w + 0.001) * 0.6; n = normalize(vec3(-du * 0.6, 1.0, -dv * 0.6)); }
  }
  if (mat == ${MAT.FLAG}) {              // hoisted at aP; aN.x = length; streams along uFlagD
    float u = aUV.x, L = aN.x, wv = sin(uTv * (4.0 + 5.0 * uFlagD.z) - u * 6.0 + aP.z) * u * (0.10 + 0.05 * uFlagD.z);
    vec2 d = uFlagD.xy, s = vec2(-d.y, d.x);
    p.xy += (d * u + s * wv) * L; p.z -= u * u * L * 0.28 * (1.0 - min(1.0, uFlagD.z * 1.3)) + abs(wv) * L * 0.15;
    n = normalize(vec3(s - d * cos(uTv * (4.0 + 5.0 * uFlagD.z) - u * 6.0 + aP.z) * 0.7, 0.15));
  }
  if (mat == ${MAT.WING}) { p.z += abs(aP.y) * sin(uAnim.x) * 0.75; p.y *= 0.9 + 0.1 * cos(uAnim.x); }
  if (grp > 0) {                         // yards and square sails swing round their mast
    float px = grp == 1 ? uMast.x : grp == 2 ? uMast.y : uMast.z, c = cos(uAnim.x), s = sin(uAnim.x);
    p.xy = vec2(px, 0.0) + mat2(c, s, -s, c) * (p.xy - vec2(px, 0.0)); n.xy = mat2(c, s, -s, c) * n.xy;
  }
  vec4 w = uM * vec4(p, 1.0);
  vP = w.xyz; vN = mat3(uM) * n; vUV = aUV; vC = pow(aC.rgb, vec3(2.2)); vMat = mat;
  gl_Position = uVP * w;
}`;
const DEPTH_FS = HEAD + `void main() {}`;
const OBJ_FS = HEAD + COMMON + SHADOW + `
in vec3 vP, vN; in vec2 vUV; in vec3 vC; flat in int vMat;
uniform vec3 uHullC, uSailC, uFlagA, uFlagB, uFlagE; uniform vec4 uDmg;   // hurt 0..1, gun-port glow, alpha, damage seed
uniform vec4 uRim; uniform vec4 uOpt;     // rim light; x = flag pattern, y = gun decks, z = fog scale, w = near-fade distance
uniform float uClip, uEmblem, uWet;
out vec4 o;
void main() {
  if (uClip > 0.5 && vP.z < 0.3) discard;
  vec3 V = uCam - vP; float dist = length(V); V /= dist;
  if (vMat != ${MAT.TERRAIN} && uOpt.w > 0.0 && ign(gl_FragCoord.xy) > smoothstep(uOpt.w * 0.5, uOpt.w, dist) + 0.02) discard;   // things right by the camera melt away
  vec3 N = normalize(vN), alb = vC; if (dot(N, V) < 0.0) N = -N;
  float gloss = 0.0, trans = 0.0, alpha = uDmg.z, near = smoothstep(900.0, 150.0, dist);
  vec3 emis = vec3(0.0);
  vec3 nz = texture(uNoise, vUV * vec2(0.021, 0.06)).rgb;
  if (vMat == ${MAT.HULL}) {
    float z = vUV.y;
    alb = uHullC * (0.75 + 0.5 * nz.r);
    float st = uOpt.y > 1.5 ? max(smoothstep(4.0, 4.15, z) * smoothstep(5.55, 5.4, z), smoothstep(1.2, 1.35, z) * smoothstep(2.75, 2.6, z)) : smoothstep(3.3, 3.45, z) * smoothstep(5.2, 5.05, z);
    alb = mix(alb, vec3(0.62, 0.33, 0.07) * (0.8 + 0.4 * nz.r), st);
    alb = mix(alb, vec3(0.7, 0.45, 0.12), smoothstep(0.12, 0.05, abs(z - 6.3)));                 // gilt line under the rail
    alb = mix(vec3(0.10, 0.17, 0.13) * (0.6 + nz.g), alb, smoothstep(0.2, 0.6, z));              // weedy copper below the waterline
    float pl = abs(fract(z * 1.5) - 0.5) * 2.0; alb *= 1.0 - 0.28 * near * smoothstep(0.82, 1.0, pl);   // strakes
    alb *= 1.0 - 0.45 * uDmg.x * smoothstep(0.45, 0.8, texture(uNoise, vUV * 0.03 + uDmg.w).r);         // scorching
    gloss = 0.12 + 0.25 * smoothstep(2.5, 0.0, z);
  } else if (vMat == ${MAT.STERN}) {     // the transom: two rows of lit windows in gilt frames
    vec2 q = vUV; alb = uHullC * (0.8 + 0.4 * nz.r);
    for (int r = 0; r < 2; r++) {
      float zc = r == 0 ? 7.6 : 4.4, hh = r == 0 ? 1.15 : 0.95; vec2 c = vec2((fract(q.x * 2.5 + 0.5) - 0.5) / 2.5, q.y - zc);
      if (abs(q.x) < 0.94 && abs(c.y) < hh + 0.35) {
        alb = vec3(0.62, 0.4, 0.1); gloss = 0.4;
        if (abs(c.x) < 0.145 && abs(c.y) < hh) {
          float bar = min(abs(fract(c.x * 10.0 + 0.5) - 0.5) * 2.0, abs(fract(c.y * 1.3 + 0.5) - 0.5) * 2.0);
          alb = vec3(0.05, 0.06, 0.07); emis = vec3(1.0, 0.55, 0.18) * 0.75 * smoothstep(0.1, 0.3, bar) * (0.8 + 0.2 * sin(T * 3.0 + q.x * 9.0)); gloss = 0.7;
        }
      }
    }
    if (abs(q.y - 9.7) < 0.35 || abs(q.y - 2.6) < 0.16) { alb = vec3(0.68, 0.44, 0.12); gloss = 0.5; }
  } else if (vMat == ${MAT.SAIL}) {
    float id = floor(vUV.y), v = fract(vUV.y) / 0.98, u = vUV.x;
    int holes = int(uDmg.x * 5.0 + 0.01);
    float scorch = 0.0;
    for (int i = 0; i < 5; i++) {
      if (i >= holes) break;
      vec2 c = vec2(hash(vec2(id * 3.1 + 1.0, float(i) + uDmg.w)), hash(vec2(float(i) * 7.7, id + 2.0 + uDmg.w))) * 0.76 + 0.12, d = vec2(u, v) - c;
      float a = atan(d.y, d.x), r = length(d * vec2(1.3, 1.0)) - 0.035 - 0.03 * hash(vec2(float(i), id)) - 0.012 * sin(a * 5.0 + id) - 0.006 * sin(a * 11.0);
      if (r < 0.0) discard;
      scorch = max(scorch, smoothstep(0.05, 0.0, r));
    }
    if (uDmg.x > 0.6 && id > 6.5 && id < 7.5) discard;                                            // the mizzen topsail, shot away
    vec3 w = texture(uNoise, vec2(u * 0.3 + id * 0.17, v * 0.22)).rgb;
    alb = uSailC * (0.82 + 0.3 * w.r);
    alb *= 1.0 - 0.16 * near * smoothstep(0.9, 1.0, abs(fract(u * 7.0) - 0.5) * 2.0);             // cloths
    alb *= 1.0 - 0.13 * near * (smoothstep(0.018, 0.006, abs(v - 0.72)) + smoothstep(0.018, 0.006, abs(v - 0.86)));   // reef bands
    alb *= 0.8 + 0.2 * smoothstep(0.0, 0.05, min(min(u, 1.0 - u), min(v, 1.0 - v)));
    if (uEmblem > 0.5 && id > 2.5 && id < 3.5) {                                                  // a gilt sun on the flagship's main course
      vec2 e = (vec2(u, v) - vec2(0.5, 0.52)) * vec2(1.75, 1.0); float r = length(e), a = atan(e.y, e.x);
      alb = mix(alb, vec3(0.85, 0.55, 0.12), max(smoothstep(0.15, 0.14, r), smoothstep(0.02, 0.0, r - 0.22 - 0.08 * cos(a * 12.0)) * step(0.17, r)));
    }
    alb = mix(alb, vec3(0.04, 0.03, 0.02), scorch * 0.9); trans = 0.75;
  } else if (vMat == ${MAT.FLAG}) {
    float y = vUV.y, x = vUV.x;
    alb = uOpt.x < 0.5 ? uFlagA : uOpt.x < 1.5 ? (y > 0.667 ? uFlagA : y > 0.333 ? uFlagB : uFlagE) : uOpt.x < 2.5 ? (x < 0.34 ? uFlagA : x < 0.67 ? uFlagB : uFlagE)
      : (x < 0.42 && y > 0.5 ? (abs(y - 0.75) < 0.055 || abs(x - 0.21) < 0.035 ? uFlagA : uFlagB) : uFlagA);
    trans = 0.6;
  } else if (vMat == ${MAT.DECK}) {
    float pl = abs(fract(vUV.y * 1.1) - 0.5) * 2.0, bt = abs(fract(vUV.x * 0.12 + floor(vUV.y * 1.1) * 0.37) - 0.5) * 2.0;
    alb *= (0.72 + 0.5 * texture(uNoise, vUV.yx * vec2(0.11, 0.015)).r) * (1.0 - near * (0.4 * smoothstep(0.84, 1.0, pl) + 0.3 * smoothstep(0.985, 1.0, bt)));
    gloss = 0.05 + uWet * 0.35;
  } else if (vMat == ${MAT.ROPE}) { alpha *= 0.85;
  } else if (vMat == ${MAT.NET}) {       // shrouds and ratlines
    vec2 g = vec2(vUV.x * 5.0, vUV.y * 14.0), f = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), 1e-4);
    float a = max(1.0 - f.x * 0.75, (1.0 - f.y) * 0.7); if (a < 0.05) discard;
    alpha *= clamp(a, 0.0, 1.0) * 0.8 * smoothstep(1200.0, 300.0, dist);
  } else if (vMat == ${MAT.GOLD}) { gloss = 0.9; alb *= 0.8 + 0.4 * nz.r;
  } else if (vMat == ${MAT.IRON}) { gloss = 0.55;
  } else if (vMat == ${MAT.PORT}) { emis = vec3(1.0, 0.16, 0.03) * uDmg.y * 2.2;
  } else if (vMat == ${MAT.LAMP}) { emis = vC * 2.6;
  } else if (vMat == ${MAT.SKIN}) { gloss = 0.5; alb *= 0.7 + 0.6 * texture(uNoise, vUV * vec2(1.5, 1.0)).g;
  } else if (vMat == ${MAT.STONE} || vMat == ${MAT.TEMPLE}) {
    vec2 q = vUV / vec2(9.0, 4.2); q.x += 0.5 * mod(floor(q.y), 2.0) + 0.13 * hash(vec2(floor(q.y), 3.0));
    vec2 f = abs(fract(q) - 0.5) * 2.0; float cell = hash(floor(q));
    float mort = max(smoothstep(0.94, 1.0, f.x), smoothstep(0.86, 1.0, f.y));
    alb *= (0.84 + 0.24 * cell) * (0.75 + 0.5 * texture(uNoise, vUV * 0.017).r) * (1.0 - 0.38 * mort * smoothstep(1400.0, 200.0, dist));
    if (vMat == ${MAT.TEMPLE} && vUV.y > 8.0 && vUV.y < 900.0) {        // rows of carved signs
      vec2 g = vUV / 5.0; vec2 c = floor(g), s = floor(fract(g) * 5.0);
      if (mod(c.y, 2.0) > 0.5 && s.x > 0.5 && s.x < 3.5 && s.y > 0.5 && s.y < 3.5) alb *= 1.0 - 0.34 * near * step(0.45, hash(c * 3.3 + s));
    }
    alb *= 0.8 + 0.2 * smoothstep(0.0, 9.0, vP.z);
  } else if (vMat == ${MAT.TERRAIN} || vMat == ${MAT.ROCK}) {
    vec3 n1 = texture(uNoise, vP.xy * 0.0105).rgb, n2 = texture(uNoise, vP.xy * 0.063 + vP.z * 0.03).rgb;
    float e = 0.0035, hx = texture(uNoise, vP.xy * 0.03 + vec2(e, 0.0)).r - texture(uNoise, vP.xy * 0.03 - vec2(e, 0.0)).r, hy = texture(uNoise, vP.xy * 0.03 + vec2(0.0, e)).r - texture(uNoise, vP.xy * 0.03 - vec2(0.0, e)).r;
    if (vMat == ${MAT.ROCK}) {
      float str = texture(uNoise, vec2(vP.z * 0.05 + n1.r * 0.2, 0.3)).r;
      alb *= (0.55 + 0.55 * n2.r + 0.35 * str); N = normalize(N + vec3(hx, hy, 0.0) * 2.4 * near);
      alb = mix(alb, vec3(0.05, 0.075, 0.03), smoothstep(4.5, 1.0, vP.z + n1.g * 2.0) * 0.8);     // weed
      gloss = 0.1 + 0.6 * smoothstep(5.0, 0.5, vP.z) + uWet * 0.35;
    } else {
      float green = smoothstep(0.0, 0.05, vC.g - vC.r);
      alb *= mix(0.86 + 0.28 * n2.r, 0.5 + 0.55 * n1.r + 0.55 * n2.g, green);
      alb *= 1.0 + 0.25 * green * (n2.b - 0.5);
      N = normalize(N - vec3(hx, hy, 0.0) * mix(0.9, 2.2, green) * near);
      float wet = smoothstep(2.1 + n1.r, 0.3, vP.z); alb *= 1.0 - 0.42 * wet; gloss = 0.35 * wet + uWet * 0.15;
    }
  }
  float sh = shadow(vP + N * 0.5);
  vec3 c = litBy(alb, N, vP, sh, gloss, trans) + emis;
  if (vMat == ${MAT.HULL} || vMat == ${MAT.STERN}) c *= 0.7 + 0.3 * smoothstep(-1.0, 4.0, vUV.y);
  c += uRim.rgb * uRim.a * pow(1.0 - max(dot(N, V), 0.0), 2.5);
  o = vec4(tone(fogged(c, vP, uOpt.z)), 1.0) * alpha;
}`;

const PLANT_VS = HEAD + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aC;
layout(location=4) in vec4 iA; layout(location=5) in vec4 iB;    // x, y, z, size | rotation, lean x, lean y, height
uniform mat4 uVP; uniform float uKind, uTv; uniform vec3 uWnd;
out vec3 vP, vN; out vec2 vUV; out vec3 vC;
void main() {
  float c = cos(iB.x), s = sin(iB.x); mat2 R = mat2(c, s, -s, c);
  vec3 p; float sw = sin(uTv * (1.1 + uWnd.z) + iB.x * 3.0) * 0.5 + 0.5; vec3 n = vec3(R * aN.xy, aN.z);
  if (uKind < 1.5) {
    float t = uKind < 0.5 ? aP.z : 1.0;
    vec2 bend = iB.yz * t * t + uWnd.xy * uWnd.z * iB.w * 0.10 * t * t * (0.6 + 0.6 * sw);
    if (uKind < 0.5) p = vec3(R * aP.xy * iA.w * 0.1 + bend, aP.z * iB.w);
    else { vec3 q = vec3(R * aP.xy, aP.z) * iA.w; float r = length(aP.xy);
      q.xy += uWnd.xy * uWnd.z * r * r * iA.w * (0.22 + 0.14 * sw); q.z += sin(uTv * (2.0 + 3.0 * uWnd.z) + aP.x * 5.0 + iB.x) * r * r * iA.w * (0.03 + 0.05 * uWnd.z);
      p = q + vec3(bend, iB.w); }
  } else { p = vec3(R * aP.xy, aP.z) * iA.w; p.xy += uWnd.xy * (0.04 + 0.16 * uWnd.z) * p.z * sin(uTv * 2.2 + iB.x * 5.0 + iA.x * 0.05); }
  p += iA.xyz; vP = p; vN = n; vUV = aUV; vC = pow(aC.rgb, vec3(2.2)) * (0.8 + 0.4 * fract(iB.x * 7.3));
  gl_Position = uVP * vec4(p, 1.0);
}`;
const PLANT_FS = HEAD + COMMON + SHADOW + `
in vec3 vP, vN; in vec2 vUV; in vec3 vC; uniform sampler2D uLeaf; uniform float uClip, uKind; out vec4 o;
void main() {
  if (uClip > 0.5 && vP.z < 0.3) discard;
  float dist = length(uCam - vP), trans = 0.0; vec3 alb = vC;
  if (ign(gl_FragCoord.xy) > smoothstep(55.0, 125.0, dist) + 0.02) discard;
  if (uKind > 0.5) { vec4 t = texture(uLeaf, vUV); if (t.a < 0.38) discard; alb *= t.rgb / t.a * 1.7; trans = 0.7; }
  else alb *= 0.65 + 0.5 * abs(fract(vUV.y * 13.0) - 0.5) * 2.0;
  vec3 N = normalize(vN), V = normalize(uCam - vP); if (dot(N, V) < 0.0) N = -N;
  if (uKind > 0.5) N = normalize(N + vec3(0.0, 0.0, 0.7));
  o = vec4(tone(fogged(litBy(alb, N, vP, shadow(vP), uKind > 0.5 ? 0.06 : 0.0, trans), vP, 1.0)), 1.0);
}`;
const PLANT_DEPTH_FS = HEAD + `in vec2 vUV; uniform sampler2D uLeaf; uniform float uKind; void main() { if (uKind > 0.5 && texture(uLeaf, vUV).a < 0.38) discard; }`;

const SKY_VS = HEAD + `uniform vec3 uRayA, uRayB, uRayC; out vec3 vD;
void main() { vec2 q = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vD = uRayA + uRayB * q.x + uRayC * q.y; gl_Position = vec4(q, 0.99999, 1.0); }`;
const CLOUDS = `
uniform vec3 uClL, uClD; uniform vec2 uClV; uniform float uStorm; uniform vec4 uBrew;
vec4 clouds(vec3 d, bool fine) {
  if (d.z < 0.004) return vec4(0.0);
  vec2 q = d.xy / (d.z + 0.11) * 0.11 + uClV * T;
  float n = texture(uNoise, q).r * 0.62 + texture(uNoise, q * 2.7 + 0.3 + uClV * T * 0.6).r * 0.26;
  if (fine) n += texture(uNoise, q * 7.1 - uClV * T).b * 0.12; else n += 0.06;
  float cov = uMisc.z, a = smoothstep(0.62 - cov * 0.36, 0.86 - cov * 0.30, n);
  float l = fine ? texture(uNoise, q + uSunD.xy * 0.018).r * 0.62 + 0.19 : n;
  vec3 c = mix(uClL, uClD, clamp(0.5 + (l - 0.5) * 2.6 + a * 0.25, 0.0, 1.0));
  c += uSunC * 0.22 * pow(max(dot(d, uSunD), 0.0), 9.0) * (1.0 - a * 0.7) * (1.0 - uStorm);
  c += uMisc.y * vec3(0.8, 0.9, 1.3) * (0.4 + n);
  if (uBrew.w > 0.0) c += vec3(0.55, 0.7, 1.3) * uBrew.w * pow(max(dot(normalize(vec3(d.xy, d.z * 0.5)), normalize(uBrew.xyz)), 0.0), 26.0) * (0.5 + n) * (0.55 + 0.45 * sin(T * 37.0) * sin(T * 23.0));
  return vec4(c, a * smoothstep(0.004, 0.09, d.z));
}
`;
const SKY_FS = HEAD + COMMON + CLOUDS + `in vec3 vD; uniform float uDisc; out vec4 o;
void main() {
  vec3 d = normalize(vD), c = skyBase(d); float s = max(dot(d, uSunD), 0.0);
  c += uSunC * uDisc * (smoothstep(0.9993, 0.9998, s) * 14.0 + 2.2 * pow(s, 1400.0) + 0.6 * pow(s, 220.0) + 0.16 * pow(s, 40.0));
  vec4 cl = clouds(d, true); c = mix(c, cl.rgb, cl.a);
  c = mix(c, skyBase(normalize(vec3(d.xy, 0.02))), smoothstep(0.05, 0.0, d.z) * 0.8);
  o = vec4(tone(c) + (ign(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

const WATER_VS = HEAD + WAVES + `
layout(location=0) in vec2 aP; uniform mat4 uVP; uniform vec3 uCam; uniform vec2 uDir; out vec3 vP; out float vR;
void main() {
  float r = 12.0 * pow(700.0, aP.x), a = aP.y * 1.08; vec2 d = mat2(uDir.x, uDir.y, -uDir.y, uDir.x) * vec2(cos(a), sin(a)), p = uCam.xy + d * r, g;
  vP = vec3(p, waveH(p, r, 0.026, shoalAt(p), g)); vR = r; gl_Position = uVP * vec4(vP, 1.0);
}`;
const WATER_FS = HEAD + COMMON + SHADOW + WAVES + CLOUDS + `
in vec3 vP; in float vR; uniform sampler2D uWat, uRefl; uniform vec2 uRes; uniform vec3 uDeep, uMid, uShal, uFoamC; uniform vec4 uSea;   // chop, crest foam, rain, reflection on
uniform float uAmp; out vec4 o;
vec2 ripples(vec2 p) {
  vec2 s = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 q = p / (7.0 + float(k) * 4.0) + float(k) * 3.7, c = floor(q); float h = hash(c + float(k) * 9.0), t = fract(T * (1.1 + h) + h * 9.0);
    vec2 d = fract(q) - 0.5 - (vec2(h, fract(h * 37.0)) - 0.5) * 0.5; float r = length(d);
    s += d / max(r, 0.01) * sin((r - t * 0.45) * 60.0) * smoothstep(0.07, 0.0, abs(r - t * 0.45)) * (1.0 - t);
  }
  return s;
}
void main() {
  vec3 V = uCam - vP; float dist = length(V); V /= dist;
  vec2 p = vP.xy, g; float sd = shoalAt(p), h = waveH(p, vR, 0.006, sd, g);
  float calm = mix(0.55, 1.0, smoothstep(0.0, 120.0, sd)), lod = 1.0 / (1.0 + dist * 0.0011);
  vec2 w = uClV * 60.0;
  vec2 d1 = texture(uWat, p * 0.0125 + w * T * 0.10).rg - 0.5, d2 = texture(uWat, p.yx * 0.034 - w.yx * T * 0.16 + 0.4).gr - 0.5, d3 = texture(uWat, p * 0.0041 + w * T * 0.045).rg - 0.5;
  vec2 det = (d1 * 0.85 + d2 * 0.55 * lod + d3 * 0.7) * uSea.x * calm;
  if (uSea.z > 0.0 && dist < 420.0) det += ripples(p) * 0.35 * uSea.z * smoothstep(420.0, 120.0, dist);
  vec3 N = normalize(vec3(-(g + det), 1.0));
  float nv = max(dot(N, V), 0.02), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0); F *= mix(1.0, 0.62, smoothstep(200.0, 2200.0, dist));
  vec3 R = reflect(-V, N); R.z = abs(R.z) + 0.02; R = normalize(R);
  vec3 sky = skyBase(R); vec4 cl = clouds(R, false); sky = mix(sky, cl.rgb, cl.a * 0.85);
  if (uSea.w > 0.5) { vec4 rf = texture(uRefl, gl_FragCoord.xy / uRes + N.xy * vec2(0.05, 0.09) * (0.5 + 0.5 * lod)); sky = mix(sky, rf.rgb / max(rf.a, 0.01), rf.a * 0.9); }
  float sh = shadow(vP + vec3(0.0, 0.0, 0.6));
  // colour of the water itself: pale over sand, deep offshore, and lit through at the crests
  float dp = 1.0 - exp(-max(sd, 0.0) / 46.0);
  vec3 body = mix(uShal, mix(uMid, uDeep, smoothstep(0.35, 1.0, dp) * (0.55 + 0.45 * nv)), smoothstep(0.0, 0.85, dp));
  if (sd < 80.0) { float ca = texture(uNoise, p * 0.022 + d1 * 0.12 + T * 0.006).g * texture(uNoise, p * 0.027 - T * 0.008 + d1 * 0.1).g; body += uShal * smoothstep(0.10, 0.5, ca) * 1.4 * (1.0 - smoothstep(5.0, 80.0, sd)) * sh; }
  vec3 light = uAmb * 0.75 + uSunC * (0.30 + 0.35 * max(dot(N, uSunD), 0.0)) * mix(0.55, 1.0, sh) + uMisc.y * 1.2;
  vec3 c = body * light;
  float crest = clamp((h - gRogue) / max(uAmp * 2.4, 0.6), -1.0, 1.6), wall = smoothstep(4.0, 42.0, gRogue);
  c += uShal * uSunC * max(crest, 0.0) * 0.16 * pow(max(dot(V.xy, -uSunD.xy), 0.0), 1.5) * smoothstep(1600.0, 200.0, dist);
  c = mix(c, uShal * light * 0.85, wall * 0.55); c = mix(c, sky, clamp(F, 0.0, 1.0) * (1.0 - wall * 0.35));   // a big wave glows green where the light comes through
  // sun glitter
  vec3 H = normalize(uSunD + V); float nh = max(dot(N, H), 0.0);
  c += uSunC * sh * (pow(nh, 1100.0) * 6.0 + pow(nh, 300.0) * 0.9 + pow(nh, 50.0) * 0.05) * (1.0 - uStorm * 0.9);
  // light from flashes
  float pl = max(0.0, 1.0 - length(uPt.xyz - vP) / max(uPt.w, 1.0)); c += uPtC * pl * pl * (0.018 + 0.55 * pow(max(dot(N, normalize(normalize(uPt.xyz - vP) + V)), 0.0), 30.0));
  // foam: whitecaps, the lip of a big wave, and the wash along the shore
  float web = texture(uNoise, p * 0.021 + d1 * 0.05).g, web2 = texture(uNoise, p * 0.06 - w * T * 0.02).g, soft = texture(uNoise, p * 0.006 + w * T * 0.01).r;
  float fo = smoothstep(1.05 - uSea.y * 0.55, 1.5 - uSea.y * 0.35, crest + soft * 0.75 * uSea.y) * smoothstep(0.50, 0.10, web) * 0.85;
  for (int j = 0; j < 2; j++) if (uRgA[j] > 0.0) {
    vec2 d = p - uRg[j].xy; float al = dot(d, uRg[j].zw), la = abs(dot(d, vec2(-uRg[j].w, uRg[j].z)));
    float k = smoothstep(700.0, 420.0, la) * uRgA[j] / 48.0;
    fo = max(fo, k * max(max(smoothstep(-13.0, -2.0, al) * smoothstep(13.0, 3.0, al) * (0.75 + 0.5 * (0.5 - web)), smoothstep(-6.0, 2.0, al) * smoothstep(52.0, 6.0, al) * smoothstep(0.30, 0.08, web2 * 0.5 + web * 0.5) * 0.75), smoothstep(-90.0, -10.0, al) * step(al, 0.0) * smoothstep(0.30, 0.05, web) * smoothstep(0.35, 0.7, soft) * 0.6));
    fo = max(fo, k * smoothstep(75.0, 50.0, al) * smoothstep(20.0, 40.0, al) * smoothstep(0.5, 0.2, web2) * 0.8);
  }
  if (sd < 34.0) {
    float wash = sin(sd * 0.36 + T * 0.9 + soft * 9.0), edge = smoothstep(5.0, 0.0, sd - 2.0 * sin(T * 0.7 + soft * 12.0));
    fo = max(fo, max(edge * 0.9, smoothstep(0.55, 1.0, wash) * smoothstep(34.0, 6.0, sd) * 0.75) * smoothstep(0.75, 0.25, web2 * 0.6 + web * 0.4) * min(1.0, 0.4 + uAmp));
  }
  c = mix(c, uFoamC * (uAmb * 0.95 + uSunC * 0.62 * mix(0.5, 1.0, sh) + uMisc.y + uPtC * pl * pl * 0.12), clamp(fo, 0.0, 0.95));
  o = vec4(tone(fogged(c, vP, 1.0)), 1.0);
}`;

// foam ribbons behind the ships
const WAKE_VS = HEAD + WAVES + `
layout(location=0) in vec4 aP; layout(location=1) in vec2 aQ; uniform mat4 uVP; uniform vec3 uCam; out vec3 vP; out vec4 vQ;
void main() { vec2 g; float r = distance(aP.xy, uCam.xy); vP = vec3(aP.xy, waveH(aP.xy, r, 0.026, shoalAt(aP.xy), g) + 0.5); vQ = vec4(aP.zw, aQ);
  gl_Position = uVP * vec4(vP, 1.0); gl_Position.z -= 0.0006 * gl_Position.w; }`;
const WAKE_FS = HEAD + COMMON + `in vec3 vP; in vec4 vQ; uniform vec3 uFoamC; out vec4 o;    // vQ: across -1..1, along, strength, age 0..1
void main() {
  float a = abs(vQ.x), core = 0.30 * (1.0 - 0.35 * vQ.w), n = texture(uNoise, vP.xy * 0.033).g, m = texture(uNoise, vP.xy * 0.013 + 0.4).r;
  float churn = smoothstep(core, core * 0.3, a) * (1.0 - vQ.w) , arm = smoothstep(0.55, 0.86, a) * smoothstep(1.0, 0.88, a) * (1.0 - vQ.w) * 0.62;
  float f = max(churn, arm) * smoothstep(0.72, 0.12, n + vQ.w * 0.5) * (0.55 + 0.6 * m) + churn * churn * 0.22 * m;
  f *= vQ.z; if (f < 0.01) discard;
  o = vec4(tone(fogged(uFoamC * (uAmb * 0.95 + uSunC * 0.6 + uMisc.y), vP, 1.0)), 1.0) * clamp(f, 0.0, 0.92);
}`;

// marks laid on the sea: the gun's aim, incoming shot, a lightning strike building, ripples, foam round a hull
const DECAL_VS = HEAD + WAVES + `
layout(location=0) in vec2 aP; uniform mat4 uVP; uniform vec3 uCam; uniform vec4 uD, uD2; out vec2 vQ; out vec3 vP;   // x, y, half-length, half-width | rotation, fixed height (< 0 = float on the sea), lift
void main() { float c = cos(uD2.x), s = sin(uD2.x); vec2 p = uD.xy + mat2(c, s, -s, c) * (aP * uD.zw), g; float r = distance(p, uCam.xy);
  float z = uD2.y >= 0.0 ? uD2.y : waveH(p, r, 0.026, shoalAt(p), g); vP = vec3(p, z + uD2.z); vQ = aP; gl_Position = uVP * vec4(vP, 1.0); gl_Position.z -= 0.0012 * gl_Position.w; }`;
const DECAL_FS = HEAD + COMMON + `in vec2 vQ; in vec3 vP; uniform float uKind, uFade; uniform vec4 uPar; uniform vec3 uCol, uFoamC; out vec4 o;
float ringAt(float r, float c, float w) { float e = fwidth(r) * 1.2; return smoothstep(w + e, w, abs(r - c)); }
void main() {
  float r = length(vQ), a = atan(vQ.y, vQ.x), k = 0.0, solid = 0.0; vec3 c = uCol; const float P2 = 6.28319;
  if (uKind < 0.5) {            // your aim: uPar = lock 0..1, reload 0..1 (1 = ready), just-ready pulse
    float L = uPar.x, sp = T * mix(0.5, 1.6, L), rr = mix(0.80, 0.62, L);
    k = ringAt(r, rr, 0.022) * (fract((a / P2) + 0.25) < uPar.y ? 1.0 : 0.22);
    float tk = abs(fract((a + sp) / P2 * 4.0) - 0.5) * 2.0; k = max(k, smoothstep(0.80, 0.86, tk) * smoothstep(rr + 0.02, rr + 0.04, r) * smoothstep(rr + 0.20, rr + 0.18, r));   // four turning brackets
    float t2 = abs(fract((a - sp * 0.4) / P2 * 24.0) - 0.5) * 2.0; k = max(k, smoothstep(0.72, 0.9, t2) * smoothstep(rr - 0.13, rr - 0.11, r) * smoothstep(rr - 0.04, rr - 0.06, r) * 0.55);
    float cr = min(abs(vQ.x), abs(vQ.y)); k = max(k, smoothstep(0.022, 0.010, cr) * smoothstep(0.30, 0.26, r) * smoothstep(0.07, 0.10, r)); k = max(k, smoothstep(0.045, 0.030, r));
    k += smoothstep(rr, 0.0, r) * (0.10 + 0.16 * L * (0.6 + 0.4 * sin(T * 12.0)));
    k = max(k, ringAt(r, 0.2 + 0.8 * uPar.z, 0.03) * (1.0 - uPar.z) * step(0.001, uPar.z));
  } else if (uKind < 1.5) {     // incoming: a ring closing on the point of impact; uPar.x = 0 -> 1 as it lands, uPar.y = 1 when it will hit you
    float t = uPar.x, cl = mix(1.0, 0.30, t), pu = 0.6 + 0.4 * sin(T * (8.0 + 22.0 * t));
    k = ringAt(r, cl * 0.96, 0.028) + ringAt(r, 0.30, 0.03) * pu;
    float tk = abs(fract(a / P2 * 4.0 + T * 0.12) - 0.5) * 2.0; k = max(k, smoothstep(0.86, 0.94, tk) * smoothstep(cl, cl - 0.02, r) * smoothstep(0.30, 0.33, r) * 0.8);
    float hz = step(0.5, fract((vQ.x + vQ.y) * 5.0 - T * 0.8)); k += smoothstep(0.31, 0.29, r) * (0.22 + 0.30 * hz) * (0.4 + 0.6 * t);
    k *= 0.45 + 0.55 * smoothstep(0.0, 0.2, t) + 0.25 * uPar.y;
  } else if (uKind < 2.5) {     // lightning building: uPar.x = 0 -> 1
    float t = uPar.x, n = texture(uNoise, vec2(a / P2 * 2.0, r * 0.35 - T * 0.5)).g, n2 = texture(uNoise, vQ * 0.35 + floor(T * 18.0) * 0.37).g;
    float arcs = smoothstep(0.09 + 0.07 * t, 0.0, n2) * smoothstep(1.0, 0.75, r) * (0.35 + 0.65 * t);
    k = ringAt(r, 0.965, 0.02) * (0.6 + 0.4 * sin(T * 26.0)) + ringAt(r, mix(0.96, 0.04, t), 0.03) + arcs * 1.5;
    k += (0.10 + 0.55 * t * t) * exp(-r * r * mix(2.0, 5.0, t)) + smoothstep(0.2, 0.0, n) * smoothstep(1.0, 0.8, r) * 0.25 * t; k *= smoothstep(1.0, 0.97, r);
    c = mix(uCol, vec3(1.0), clamp(arcs + t * t * 0.5, 0.0, 1.0));
  } else if (uKind < 3.5) {     // a spreading ripple
    float t = uPar.x, n = texture(uNoise, vP.xy * 0.05).g; float q1 = (r - 0.25 - 0.70 * t) / 0.07, q2 = (r - 0.1 - 0.5 * t) / 0.06; k = (0.8 * exp(-q1 * q1) + 0.4 * exp(-q2 * q2)) * (1.0 - t) * smoothstep(0.75, 0.2, n) + smoothstep(0.8 * (1.0 - t), 0.0, r) * smoothstep(0.65, 0.15, n) * (1.0 - t); solid = 1.0;
  } else if (uKind < 4.5) {     // where the shot would land in a calm
    k = ringAt(r, 0.8, 0.05) * step(0.45, fract(a / P2 * 12.0));
  } else if (uKind < 5.5) {     // how to meet a big wave: safe headings green, side-on red; uPar.x = the way it is running, uPar.y = your heading, uPar.z = safe half-angle
    float b = abs(atan(sin(a - uPar.x), cos(a - uPar.x))), sf = min(b, 3.14159 - b), ok = smoothstep(uPar.z + 0.02, uPar.z - 0.02, sf);
    c = mix(vec3(1.0, 0.16, 0.12), vec3(0.2, 1.0, 0.5), ok); k = smoothstep(0.72, 0.74, r) * smoothstep(0.98, 0.95, r) * (0.42 + 0.2 * sin(T * 6.0));
    float hd = abs(atan(sin(a - uPar.y), cos(a - uPar.y))); float ar = smoothstep(0.045, 0.02, hd - (0.98 - r) * 0.55) * smoothstep(0.70, 0.74, r) * smoothstep(0.99, 0.97, r); c = mix(c, vec3(1.0), ar); k = max(k, ar);
  } else if (uKind < 6.5) {     // foam round a moving hull
    float n = texture(uNoise, vP.xy * 0.045 - T * 0.02).g, e = smoothstep(1.0, 0.72, r) * smoothstep(0.35, 0.72, r); k = e * smoothstep(0.75, 0.2, n) * uPar.x + smoothstep(1.0, 0.5, r) * 0.0; solid = 1.0;
  } else if (uKind < 7.5) {     // a chevron where a ship is heading
    float y = abs(vQ.y); k = smoothstep(0.10, 0.05, abs(vQ.x + y * 0.9 - 0.35)) * step(y, 0.7) + 0.6 * smoothstep(0.10, 0.05, abs(vQ.x + y * 0.9 + 0.1)) * step(y, 0.7);
  } else {                      // a soft dark patch or a glow
    k = exp(-r * r * 3.5) * smoothstep(1.0, 0.7, r); solid = uPar.x;
  }
  k = clamp(k, 0.0, 1.3) * uFade; if (k < 0.004) discard;
  if (solid > 0.5) c = tone(fogged(uFoamC * (uAmb * 0.95 + uSunC * 0.6 + uMisc.y), vP, 1.0));
  o = vec4(c * k, min(k, 1.0) * (solid > 0.5 ? 1.0 : 0.72));
}`;

const PART_VS = HEAD + COMMON + `
layout(location=0) in vec2 aP; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC;   // pos, width | height, rotation, cell, glow | colour
uniform mat4 uVP; uniform vec3 uRight, uUp; out vec2 vUV; out vec4 vC; out float vG;
void main() {
  float c = cos(iB.y), s = sin(iB.y); vec2 q = mat2(c, s, -s, c) * (aP * vec2(iA.w, iB.x)); vec3 p = iA.xyz + uRight * q.x + uUp * q.y;
  float cell = iB.z; vUV = (vec2(mod(cell, 4.0), floor(cell / 4.0)) + aP * 0.49 + 0.5) / vec2(4.0, 2.0); vG = iB.w;
  vec3 col = pow(iC.rgb, vec3(2.2)); vec3 L = uPt.xyz - p; float pl = pow(max(0.0, 1.0 - length(L) / max(uPt.w, 1.0)), 2.0);
  col = mix(col * (uAmb * 0.9 + uSunC * 0.55 + uPtC * pl * 0.8 + uMisc.y), col * 2.4, iB.w); vC = vec4(fogged(col, p, 1.0 - iB.w), iC.a);
  gl_Position = uVP * vec4(p, 1.0);
}`;
const PART_FS = HEAD + COMMON + `in vec2 vUV; in vec4 vC; in float vG; uniform sampler2D uPart; out vec4 o;
void main() { vec2 t = texture(uPart, vUV).rg; float a = t.r * vC.a; if (a < 0.004) discard; o = vec4(tone(vC.rgb * mix(0.55 + 0.75 * t.g, 1.0, vG)) * a, a * (1.0 - vG)); }`;

const BEAM_VS = HEAD + `layout(location=0) in vec3 aP; layout(location=1) in vec2 aQ; layout(location=2) in vec4 aC; uniform mat4 uVP; out vec2 vQ; out vec4 vC; void main() { vQ = aQ; vC = aC; gl_Position = uVP * vec4(aP, 1.0); }`;
const BEAM_FS = HEAD + `in vec2 vQ; in vec4 vC; out vec4 o; void main() { float x = 1.0 - abs(vQ.x), k = mix(x * x, smoothstep(0.35, 0.8, x) + 0.35 * x * x, vQ.y); o = vec4(vC.rgb * vC.a * k, 0.0); }`;

// ---- programs: uniforms are found by name and set by their type ----
const progs = {};
function program(name, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(name + ': ' + gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(name + ': ' + gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), k = a.name.replace('[0]', ''); u[k] = { loc: gl.getUniformLocation(p, a.name), type: a.type }; }
  progs[name] = { p, u, name };
}
let curProg = null;
function useProg(name) { curProg = progs[name]; gl.useProgram(curProg.p); return curProg; }
function setU(o) {
  for (const k in o) {
    const u = curProg.u[k]; if (!u) continue;
    const v = o[k];
    switch (u.type) {
      case gl.FLOAT: gl.uniform1f(u.loc, v); break;
      case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
      case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
      case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
      case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, v); break;
      default: gl.uniform1i(u.loc, v);
    }
  }
}

// ---- procedural textures ----
const TEX = {};
function texFrom(data, w, h, o = {}) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  if (data instanceof HTMLCanvasElement) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, data); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); }
  else gl.texImage2D(gl.TEXTURE_2D, 0, o.int || gl.RGBA, w, h, 0, o.fmt || gl.RGBA, o.type || gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, o.clamp ? gl.CLAMP_TO_EDGE : gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, o.clamp ? gl.CLAMP_TO_EDGE : gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.flat ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
  if (!o.flat) {
    gl.generateMipmap(gl.TEXTURE_2D);
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    if (an && o.aniso) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(o.aniso, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }
  return t;
}
// tiling value noise
function tileNoise(N, cells, seed) {
  const g = Float32Array.from({ length: cells * cells }, (_, i) => hash1(i * 1.37 + seed * 91.3)), out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const fx = x / N * cells, fy = y / N * cells, i = Math.floor(fx), j = Math.floor(fy), u = smooth(0, 1, fx - i), v = smooth(0, 1, fy - j), i1 = (i + 1) % cells, j1 = (j + 1) % cells;
    out[y * N + x] = mix(mix(g[j * cells + i], g[j * cells + i1], u), mix(g[j1 * cells + i], g[j1 * cells + i1], u), v);
  }
  return out;
}
function makeTextures() {
  const N = 256, d = new Uint8Array(N * N * 4);
  const layer = (seed, base) => { const ls = [0, 1, 2, 3, 4].map(k => tileNoise(N, base << k, seed + k)); return i => ls[0][i] * 0.42 + ls[1][i] * 0.27 + ls[2][i] * 0.16 + ls[3][i] * 0.09 + ls[4][i] * 0.06; };
  const a = layer(1, 4), b = layer(9, 8);
  // green: distance to the web between cells, which reads as foam and as light on a sandy bottom
  const cell = (C, seed) => {
    const pts = Array.from({ length: C * C }, (_, i) => [hash1(i + 0.5 + seed), hash1(i + 700.5 + seed)]);
    return (fx, fy) => { fx = ((fx % 1) + 1) % 1 * C; fy = ((fy % 1) + 1) % 1 * C; const ci = Math.floor(fx), cj = Math.floor(fy); let f1 = 9, f2 = 9; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = pts[((cj + j + C) % C) * C + (ci + i + C) % C], r = Math.hypot(ci + i + q[0] - fx, cj + j + q[1] - fy); if (r < f1) { f2 = f1; f1 = r; } else if (r < f2) f2 = r; } return f2 - f1; };
  };
  const big = cell(11, 0), fine = cell(29, 50), w1 = layer(20, 6), w2 = layer(31, 6);
  let lo = 1, hi = 0; const av = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { av[i] = a(i); lo = Math.min(lo, av[i]); hi = Math.max(hi, av[i]); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = y * N + x, ux = x / N + (w1(o) - 0.5) * 0.16, uy = y / N + (w2(o) - 0.5) * 0.16, g = Math.min(big(ux, uy) * 1.25, 0.12 + fine(ux * 1, uy * 1) * 1.1) * 0.8 + (b(o) - 0.5) * 0.7 + 0.08;
    d[o * 4] = 255 * (av[o] - lo) / (hi - lo); d[o * 4 + 1] = 255 * Math.max(0, Math.min(1, g)); d[o * 4 + 2] = 255 * smooth(0.25, 0.75, b(o)); d[o * 4 + 3] = 255;
  }
  TEX.noise = texFrom(d, N, N, { aniso: 4 });
  // small waves for the water's surface: many sines that tile, stored as slopes
  const h = new Float32Array(N * N), W = [];
  for (let k = 0; k < 46; k++) { const kx = Math.round(mix(-15, 15, hash1(k + 40))), ky = Math.round(mix(-15, 15, hash1(k + 90))), l = Math.hypot(kx, ky); if (l > 1.5) W.push([kx, ky, 1 / Math.pow(l, 1.15), hash1(k + 7) * 6.283]); }
  for (const [kx, ky, am, ph] of W) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] += am * Math.exp(Math.sin((kx * x + ky * y) / N * 6.28318 + ph) - 1);
  const w = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = y * N + x, sx = h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N], sy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x];
    w[o * 4] = 128 + Math.max(-127, Math.min(127, sx * 700)); w[o * 4 + 1] = 128 + Math.max(-127, Math.min(127, sy * 700)); w[o * 4 + 3] = 255;
  }
  TEX.water = texFrom(w, N, N, { aniso: 8 });
  makePartTexture(); makeLeafTexture();
  TEX.shoal = null;
}
// smoke, glow, spray, flame / plume, splinter, ring, streak: red = opacity, green = light
function makePartTexture() {
  const S = 128, wd = S * 4, ht = S * 2, d = new Uint8Array(wd * ht * 4);
  const f = [
    (x, y, r) => { const n = fbm(x * 3 + 7, y * 3 + 2), n2 = fbm(x * 6 + 1, y * 6 + 5); return [smooth(1, 0.25, r + (n - 0.5) * 0.9) * (0.45 + 0.6 * n2), 0.35 + 0.45 * (y * 0.5 + 0.5) + (n2 - 0.5) * 0.7]; },
    (x, y, r) => [Math.exp(-r * r * 5) * smooth(1, 0.6, r), 1],
    (x, y, r) => { const n = hash2(Math.floor(x * 17 + 50), Math.floor(y * 17 + 50)), m = fbm(x * 4 + 3, y * 4 + 8); return [smooth(1, 0.1, r + (m - 0.5) * 0.8) * (n > 0.45 ? 0.95 : 0.35), 0.8 + 0.2 * n]; },
    (x, y, r) => { const n = fbm(x * 3 + 20, y * 2.4 + 11); return [smooth(1, 0.2, Math.hypot(x * (1.1 + 0.6 * y), y) + (n - 0.5) * 0.9), smooth(1, 0, r)]; },
    (x, y) => { const n = fbm(x * 7 + 31, y * 3 + 4), wd2 = mix(0.42, 0.75, (y + 1) / 2) * smooth(1, 0.45, y); return [smooth(wd2, wd2 * 0.25, Math.abs(x) + (n - 0.5) * 0.55) * smooth(1, 0.55, y + (n - 0.5) * 0.7) * (0.6 + 0.6 * n), 0.75 + 0.4 * n]; },
    (x, y) => [Math.abs(y) < 0.2 * (1 - 0.5 * Math.abs(x)) && Math.abs(x) < 0.92 ? 1 : 0, 0.5 + y * 2],
    (x, y, r) => [smooth(0.14, 0, Math.abs(r - 0.8)), 1],
    (x, y) => [smooth(0.3, 0, Math.abs(y)) * smooth(1, 0.2, Math.abs(x)), 1],
  ];
  f.forEach((fn, c) => {
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = (i + 0.5) / S * 2 - 1, y = (j + 0.5) / S * 2 - 1, [al, lu] = fn(x, y, Math.hypot(x, y)), o = (((c >> 2) * S + j) * wd + (c % 4) * S + i) * 4;
      d[o] = 255 * clamp(al, 0, 1); d[o + 1] = 255 * clamp(lu, 0, 1); d[o + 3] = 255;
    }
  });
  TEX.part = texFrom(d, wd, ht, { clamp: true });
}
// a palm frond, a clump of leaves, reeds, and a low heath bush
function makeLeafTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.lineCap = 'round';
  const grey = v => `rgb(${v | 0},${v | 0},${v | 0})`;
  g.strokeStyle = grey(150); g.lineWidth = 5; g.beginPath(); g.moveTo(0, 64); g.lineTo(505, 64); g.stroke();
  for (let i = 0; i < 74; i++) for (const s of [-1, 1]) {
    const t = (i + 0.5) / 74, x = 6 + t * 488, len = 58 * Math.sin(Math.PI * (0.10 + 0.86 * t)) * (0.88 + 0.12 * hash1(i * 2 + s)), sw = 20 + 16 * t;
    g.strokeStyle = grey(95 + 75 * hash1(i * 3 + s * 7)); g.lineWidth = 5.4 - 2 * t;
    g.beginPath(); g.moveTo(x, 64); g.quadraticCurveTo(x + sw * 0.4, 64 + s * len * 0.6, x + sw, 64 + s * len); g.stroke();
  }
  const leaf = (x, y, r, a, v) => { g.fillStyle = grey(v); g.beginPath(); g.ellipse(x, y, r, r * 0.42, a, 0, 7); g.fill(); };
  for (let i = 0; i < 230; i++) { const a = hash1(i) * 6.283, q = Math.sqrt(hash1(i + 300)) * 104; leaf(128 + Math.cos(a) * q, 262 + Math.sin(a) * q * 0.92, 11 + 9 * hash1(i + 50), hash1(i + 90) * 6.28, 60 + 110 * hash1(i + 170) + 40 * (1 - q / 104)); }
  for (let i = 0; i < 44; i++) {
    const x = 276 + hash1(i + 11) * 216, h = 110 + 130 * hash1(i + 21), lean = (hash1(i + 31) - 0.5) * 60; g.strokeStyle = grey(85 + 90 * hash1(i + 41)); g.lineWidth = 3 + 2.5 * hash1(i + 51);
    g.beginPath(); g.moveTo(x, 382); g.quadraticCurveTo(x, 382 - h * 0.6, clamp(x + lean, 262, 508), 382 - h); g.stroke();
  }
  for (let i = 0; i < 260; i++) { const a = hash1(i + 0.3) * Math.PI, q = Math.sqrt(hash1(i + 310.3)); leaf(256 + Math.cos(a) * q * 246, 510 - Math.sin(a) * q * 112, 9 + 7 * hash1(i + 5.3), hash1(i + 9.3) * 6.28, 60 + 130 * hash1(i + 17.3)); }
  TEX.leaf = texFrom(c, 0, 0, { clamp: true });
}

// ---- the sea's shape, shared with the ships ----
const SEA = { waves: [], amp: 1, rogue: [[0, 0, 1, 0], [0, 0, 1, 0]], rogueA: [0, 0], field: null, E: 2000, N: 0, t: 0 };
function setWaves(amp, dir) {
  SEA.amp = amp;
  SEA.waves = [[215, 1, 0], [128, 0.66, 0.55], [81, 0.42, -0.5], [47, 0.24, 1.0], [29, 0.13, -1.15]].map(([len, a, off], i) => {
    const k = 2 * Math.PI / len, d = dir + off; return { kx: Math.cos(d) * k, ky: Math.sin(d) * k, k, w: Math.sqrt(42 * k), a: a * amp, ph: i * 2.1 };
  });
}
function shoalCpu(x, y) {
  const f = SEA.field; if (!f) return 200;
  const N = SEA.N, i = clamp(Math.floor((x / (2 * SEA.E) + 0.5) * N), 0, N - 1), j = clamp(Math.floor((y / (2 * SEA.E) + 0.5) * N), 0, N - 1);
  return f[j * N + i];
}
function seaH(x, y) {
  let h = 0; const dm = mix(0.16, 1, smooth(0, 90, shoalCpu(x, y))), r = Math.hypot(x - cam.x, y - cam.y);
  for (const w of SEA.waves) h += w.a * dm * 1.6 * (1 - smooth(0.7, 1.6, 0.026 * r * w.k)) * (Math.exp(Math.sin(w.kx * x + w.ky * y - w.w * SEA.t + w.ph) - 1) - 0.4658);
  for (let j = 0; j < 2; j++) {
    if (SEA.rogueA[j] <= 0) continue;
    const [cx0, cy0, dx, dy] = SEA.rogue[j], al = (x - cx0) * dx + (y - cy0) * dy, la = -(x - cx0) * dy + (y - cy0) * dx;
    if (Math.abs(la) > 700) continue;
    const sg = al < 0 ? 100 : 36; h += SEA.rogueA[j] * Math.cos(la / 700 * Math.PI / 2) * Math.exp(-al * al / (sg * sg));
  }
  return h;
}

// ---- render targets, shared buffers ----
const RT = {};
let quality = 1, reflOn = true, shadowSize = 2048;
function makeTargets(w, h) {
  if (RT.refl) { gl.deleteFramebuffer(RT.refl.fb); gl.deleteTexture(RT.refl.tex); gl.deleteRenderbuffer(RT.refl.rb); }
  const rw = Math.max(64, w >> 1), rh = Math.max(64, h >> 1), tex = texFrom(null, rw, rh, { flat: true, clamp: true }), rb = gl.createRenderbuffer(), fb = gl.createFramebuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, rw, rh);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  RT.refl = { fb, tex, rb, w: rw, h: rh };
}
function makeShadowTarget() {
  const t = gl.createTexture(), S = shadowSize; gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, S, S);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  RT.shadow = { fb, tex: t };
}
const GEO = {};
const MAXP = 1400;
function gridGeo(nu, nv, fn) {
  const v = new Float32Array((nu + 1) * (nv + 1) * 2), idx = new Uint32Array(nu * nv * 6); let k = 0;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = fn(i / nu, j / nv); v[k++] = q[0]; v[k++] = q[1]; }
  k = 0; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, c = a + nu + 1; idx.set([a, a + 1, c + 1, a, c + 1, c], k); k += 6; }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); gl.bindVertexArray(null);
  return { vao, n: idx.length };
}
// a buffer refilled every frame; attrs = [location, size, offset], per instance if inst
function dynBuf(vao, floats, attrs, inst) {
  const b = gl.createBuffer(), stride = attrs.reduce((t, a) => Math.max(t, a[2] + a[1]), 0) * 4;
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, floats * 4, gl.DYNAMIC_DRAW);
  for (const [loc, n, off] of attrs) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride, off * 4); if (inst) gl.vertexAttribDivisor(loc, 1); }
  gl.bindVertexArray(null);
  return { b, vao, data: new Float32Array(floats), n: 0 };
}
function upload(d, count) { gl.bindBuffer(gl.ARRAY_BUFFER, d.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.data, 0, count); }

function initGL() {
  gl = glCanvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false });
  if (!gl) return false;
  program('obj', OBJ_VS, OBJ_FS); program('objD', OBJ_VS, DEPTH_FS);
  program('plant', PLANT_VS, PLANT_FS); program('plantD', PLANT_VS, PLANT_DEPTH_FS);
  program('sky', SKY_VS, SKY_FS); program('water', WATER_VS, WATER_FS); program('wake', WAKE_VS, WAKE_FS);
  program('decal', DECAL_VS, DECAL_FS); program('part', PART_VS, PART_FS); program('beam', BEAM_VS, BEAM_FS);
  makeTextures(); makeShadowTarget(); RT.refl = null;
  GEO.sea = gridGeo(210, 150, (u, v) => [u, v * 2 - 1]);
  GEO.decal = gridGeo(22, 22, (u, v) => [u * 2 - 1, v * 2 - 1]);
  GEO.empty = gl.createVertexArray();
  const pq = gridGeo(1, 1, (u, v) => [u * 2 - 1, v * 2 - 1]); GEO.part = pq;
  GEO.partI = dynBuf(pq.vao, MAXP * 12, [[4, 4, 0], [5, 4, 4], [6, 4, 8]], true);
  GEO.wake = dynBuf(gl.createVertexArray(), 9 * 60 * 24 * 6, [[0, 4, 0], [1, 2, 4]], false);
  GEO.beam = dynBuf(gl.createVertexArray(), 9 * 6 * 700, [[0, 3, 0], [1, 2, 3], [2, 4, 5]], false);
  return true;
}
