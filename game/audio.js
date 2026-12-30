'use strict';
// Ships of the Line: all the sound, made from scratch with WebAudio (no files). Each sea has its own original theme, ambience
// and gun echo. A theme is rendered once, off the main thread, into three layers that loop in step: 0 = the bed, 1 = the tune,
// 2 = battle drums and strings, which come up when ships are close or taking aim at you.
// game.js calls: SND.unlock() in a tap, SND.level(i or -1 for the menu), SND.update(...) every frame, and the effects.

const MUSIC_VOL = 0.42, FX_VOL = 0.85, AMB_VOL = 0.55;   // the mix

// ---- instruments: v(context, output, time, frequency, length, loudness) ----
const VOICE = (() => {
  const osc = (c, type, f, t, end, det) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; if (det) o.detune.value = det; o.start(t); o.stop(end); return o; };
  const env = (c, t, a, g, hold, rel) => { const n = c.createGain(); n.gain.setValueAtTime(0.0001, t); n.gain.linearRampToValueAtTime(g, t + a); n.gain.setValueAtTime(g, t + Math.max(a, hold)); n.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a, hold) + rel); return n; };
  const filt = (c, type, f, q) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; return n; };
  const vib = (c, os, t, end, rate, cents) => { const l = osc(c, 'sine', rate, t, end), g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(cents, t + 0.45); l.connect(g); for (const o of os) g.connect(o.detune); };
  const noises = new WeakMap();
  const noiseOf = c => { let b = noises.get(c); if (!b) { b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; noises.set(c, b); } return b; };
  const noise = (c, t, dur) => { const s = c.createBufferSource(); s.buffer = noiseOf(c); s.loop = true; s.start(t, Math.random() * 1.5); if (dur < 600) s.stop(t + dur); return s; };
  const partials = list => (c, out, t, f, d, g) => { for (const [r, a, dec, det] of list) { const e = c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(g * a, t + 0.004); e.gain.exponentialRampToValueAtTime(0.0001, t + dec); osc(c, 'sine', f * r, t, t + dec, det).connect(e).connect(out); } };
  // a plucked string (Karplus-Strong), worked out once per pitch
  const strings = {};
  function string(c, f, bright, len) {
    const key = [c.sampleRate, f.toFixed(1), bright, len].join(); if (strings[key]) return strings[key];
    const sr = c.sampleRate, n = Math.floor(sr * len), y = new Float32Array(n), P = sr / f - 0.5, N = Math.floor(P), fr = P - N; let lp = 0;
    for (let i = 0; i < n; i++) {
      if (i <= N + 1) { lp += ((Math.random() * 2 - 1) - lp) * bright; y[i] = lp; continue; }
      const a = y[i - N], b = y[i - N - 1], e = i > N + 2 ? y[i - N - 2] : b; y[i] = 0.4985 * ((a * (1 - fr) + b * fr) + (b * (1 - fr) + e * fr));
    }
    const b = c.createBuffer(1, n, sr); let mx = 0.01; for (const v of y) mx = Math.max(mx, Math.abs(v)); const d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = y[i] / mx * Math.min(1, (n - i) / 400);
    return strings[key] = b;
  }
  const pluck = (bright, len) => (c, out, t, f, d, g) => { const s = c.createBufferSource(), e = c.createGain(); s.buffer = string(c, f, bright, len); e.gain.setValueAtTime(g, t); e.gain.setValueAtTime(g, t + d); e.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.5); s.connect(e).connect(out); s.start(t); s.stop(t + d + 0.55); };
  const bowed = (type, cut, a, rel, dets, v) => (c, out, t, f, d, g) => {
    const end = t + d + rel + 0.05, e = env(c, t, Math.min(a, d * 0.6), g / dets.length, d * 0.9, rel), l = filt(c, 'lowpass', cut, 0.6), os = dets.map(q => osc(c, type, f, t, end, q));
    if (v) vib(c, os, t, end, 5.4, v); for (const o of os) o.connect(l); l.connect(e).connect(out);
  };
  return {
    osc, env, filt, noise,
    steelpan: partials([[1, 1, 0.95], [2, 0.55, 0.6], [3.01, 0.22, 0.32], [4.12, 0.09, 0.16], [1, 0.35, 0.8, 7]]),
    bell: partials([[1, 0.9, 1.5], [1, 0.6, 1.4, 14], [2.76, 0.30, 0.7], [5.4, 0.12, 0.3]]),
    marimba: partials([[1, 1, 0.5], [3.9, 0.22, 0.12], [9.2, 0.06, 0.05]]),
    harp: pluck(0.45, 3), guitar: pluck(0.7, 2.4), oud: pluck(0.9, 1.8),
    fiddle: bowed('sawtooth', 2400, 0.07, 0.16, [-5, 5], 16), strings: bowed('sawtooth', 1500, 0.4, 0.7, [-9, 0, 9], 6), chug: bowed('sawtooth', 1150, 0.015, 0.09, [-8, 8], 0),
    concertina: bowed('square', 1500, 0.05, 0.1, [-7, 7], 0), choir: bowed('sawtooth', 780, 0.5, 0.9, [-14, -4, 5, 13], 9), drone: bowed('sawtooth', 420, 0.8, 1.2, [-6, 5], 4),
    bass(c, out, t, f, d, g) { const e = env(c, t, 0.012, g, d * 0.7, 0.18), end = t + d + 0.4; osc(c, 'triangle', f, t, end).connect(e); osc(c, 'sine', f, t, end).connect(e); e.connect(out); },
    flute(c, out, t, f, d, g) {
      const end = t + d + 0.3, e = env(c, t, 0.07, g, d * 0.92, 0.2), a = osc(c, 'triangle', f, t, end), b = osc(c, 'sine', f * 2, t, end), bg = c.createGain(); bg.gain.value = 0.16; vib(c, [a, b], t, end, 5, 14); a.connect(e); b.connect(bg).connect(e);
      const n = noise(c, t, d + 0.3), nf = filt(c, 'bandpass', f * 2, 3), ng = c.createGain(); ng.gain.value = 0.16; n.connect(nf).connect(ng).connect(e); e.connect(out);
    },
    brass(c, out, t, f, d, g) {
      const end = t + d + 0.3, e = env(c, t, 0.05, g * 0.5, d * 0.88, 0.2), l = filt(c, 'lowpass', 300, 0.8); l.frequency.setValueAtTime(300, t); l.frequency.linearRampToValueAtTime(Math.min(2600, f * 5), t + 0.1); l.frequency.linearRampToValueAtTime(Math.min(1500, f * 3), t + d + 0.1);
      for (const q of [-6, 6]) osc(c, 'sawtooth', f, t, end, q).connect(l); l.connect(e).connect(out);
    },
    // drums: f = pitch where it matters
    drum(c, out, t, f, d, g) { const o = osc(c, 'sine', f, t, t + 0.7), e = env(c, t, 0.003, g, 0.01, 0.2 + 34 / f); o.frequency.setValueAtTime(f * 2, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.07); o.connect(e).connect(out); const n = noise(c, t, 0.06), nf = filt(c, 'lowpass', f * 9), ne = env(c, t, 0.002, g * 0.5, 0.005, 0.045); n.connect(nf).connect(ne).connect(out); },
    tek(c, out, t, f, d, g) { const n = noise(c, t, 0.1), nf = filt(c, 'bandpass', f, 2.2), e = env(c, t, 0.001, g, 0.004, 0.06); n.connect(nf).connect(e).connect(out); },
    shaker(c, out, t, f, d, g) { const n = noise(c, t, 0.12), nf = filt(c, 'highpass', 6000), e = env(c, t, 0.02, g, 0.02, 0.05); n.connect(nf).connect(e).connect(out); },
    snare(c, out, t, f, d, g) { const n = noise(c, t, 0.25), nf = filt(c, 'bandpass', 2400, 0.7), e = env(c, t, 0.002, g, 0.01, 0.13); n.connect(nf).connect(e).connect(out); osc(c, 'triangle', 190, t, t + 0.1).connect(env(c, t, 0.002, g * 0.5, 0.005, 0.07)).connect(out); },
    swell(c, out, t, f, d, g) { const n = noise(c, t, d + 1.6), nf = filt(c, 'highpass', 4200), e = c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(g, t + d); e.gain.exponentialRampToValueAtTime(0.0001, t + d + 1.5); n.connect(nf).connect(e).connect(out); },
  };
})();

// ---- the scores. Times are in beats; a tune is "note:length", r = rest ----
const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = n => { const m = /^([A-G])(b|#)?(\d)$/.exec(n); return NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1); };
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
const chord = (name, lo) => {   // "Dm" -> three notes at or above lo
  const m = /^([A-G](?:b|#)?)(m|5)?$/.exec(name), r = midi(m[1] + '4') % 12; return (m[2] === '5' ? [0, 7, 12] : [0, m[2] === 'm' ? 3 : 4, 7]).map(i => { let n = r + i; while (n < lo) n += 12; while (n >= lo + 12) n -= 12; return n; }).sort((a, b) => a - b);
};
const root = (name, lo) => { let n = midi(/^[A-G](?:b|#)?/.exec(name)[0] + '4') % 12; while (n < lo) n += 12; return n; };
const SCORES = {
  menu: { bpm: 80, bar: 3, prog: 'G D Em C G C Am D Em Bm C G C G D G', tune: 'D5:1 G5:.5 A5:.5 B5:1 A5:2 F#5:1 G5:1 B5:.5 A5:.5 G5:1 E5:3 D5:1 G5:.5 A5:.5 B5:1 C6:2 B5:1 A5:1 G5:.5 E5:.5 C5:1 D5:3 G5:1 B5:1 E6:1 D6:2 B5:1 C6:1 B5:.5 A5:.5 G5:1 B5:2 G5:1 E5:1 G5:.5 A5:.5 C6:1 B5:1 A5:.5 G5:.5 D5:1 A5:1.5 G5:.5 F#5:1 G5:3',
    play(S) { S.melody('flute', 0.20, 0.15); S.bars((t, ch) => { const c = chord(ch, 55); S.n(0, 'bass', t, root(ch, 36), 2.6, 0.16); [c[0], c[1], c[2], c[0] + 12, c[2], c[1]].forEach((m, i) => S.n(0, 'harp', t + i * 0.5, m, 1.6, 0.20, i % 2 ? 0.3 : -0.3)); S.chord(0, 'strings', t, chord(ch, 52), 3, 0.05); }); } },
  // Caribbean: steel pan and guitar, with congas and a concertina when it gets lively
  0: { bpm: 108, bar: 4, prog: 'D D G A D Bm G D G D G A Bm G A D', tune: 'A4:.5 D5:.5 E5:.5 F#5:1 A5:1 F#5:.5 F#5:1.5 E5:.5 D5:1 r:1 B4:.5 D5:.5 E5:.5 G5:1 B5:1 G5:.5 A5:1.5 G5:.5 E5:1 r:1 A4:.5 D5:.5 E5:.5 F#5:1 A5:1 D6:.5 B5:1.5 A5:.5 F#5:1 r:1 G5:.5 F#5:.5 E5:1 B4:.5 C#5:.5 E5:1 D5:3 r:1 B5:1 B5:.5 A5:1 G5:.5 D5:1 A5:1 F#5:.5 D5:1.5 F#5:1 G5:1 G5:.5 F#5:1 E5:.5 B4:1 C#5:.5 D5:.5 E5:1 A5:2 B5:1 D6:.5 B5:1 A5:.5 F#5:1 G5:.5 A5:.5 B5:1 G5:1 E5:1 A5:.5 G5:.5 F#5:.5 E5:.5 C#5:1 E5:1 D5:3 r:1',
    play(S) {
      S.melody('steelpan', 0.30, 0.12);
      S.bars((t, ch, i) => {
        const c = chord(ch, 57), b = root(ch, 38); S.n(0, 'bass', t, b, 1.2, 0.26); S.n(0, 'bass', t + 1.5, b + 7, 0.4, 0.20); S.n(0, 'bass', t + 2.5, b + 12, 0.4, 0.18); S.n(0, 'bass', t + 3, b + 7, 0.8, 0.2);
        for (const q of [0.5, 1.5, 2, 3, 3.5]) c.forEach((m, k) => S.n(0, 'guitar', t + q + k * 0.02, m, 0.35, 0.11, -0.35)); for (let q = 0; q < 8; q++) S.n(0, 'shaker', t + q / 2, 60, 0.1, q % 2 ? 0.055 : 0.03, 0.4);
        for (const [q, f, g] of [[0, 90, 0.5], [0.75, 190, 0.22], [1, 240, 0.3], [1.5, 190, 0.25], [2, 90, 0.4], [2.5, 240, 0.3], [2.75, 240, 0.2], [3, 190, 0.32], [3.5, 240, 0.3]]) S.h(2, 'drum', t + q, f, g, f > 200 ? 0.35 : -0.1);
        for (const q of [0, 1, 2, 3]) S.chord(2, 'concertina', t + q + 0.5, c.map(m => m + 12), 0.3, 0.07, 0.3); if (i % 4 === 3) for (let q = 0; q < 4; q++) S.h(2, 'snare', t + 3 + q / 4, 1, 0.08 + q * 0.04);
      });
    } },
  // North Sea: a lament in six-eight for fiddle over a drone; a war drum and driving strings in a fight
  1: { bpm: 198, bar: 6, prog: 'Dm Dm C Dm Dm F C Dm F C Gm Dm Bb F A Dm', tune: 'A4:2 D5:1 E5:2 F5:1 A5:3 F5:2 D5:1 G5:2 E5:1 C5:2 E5:1 F5:1 E5:1 D5:4 A4:2 D5:1 E5:2 F5:1 A5:3 C6:2 A5:1 G5:2 F5:1 E5:2 C5:1 D5:5 r:1 C6:3 A5:2 F5:1 G5:3 E5:2 C5:1 Bb5:2 A5:1 G5:2 F5:1 A5:5 r:1 F5:2 G5:1 A5:2 Bb5:1 A5:2 F5:1 C5:3 E5:2 F5:1 E5:2 C#5:1 D5:5 r:1',
    play(S) {
      S.melody('fiddle', 0.17, -0.15);
      S.bars((t, ch, i) => {
        S.n(0, 'drone', t, 38, 6.4, 0.16, -0.3); if (i % 2) S.n(0, 'drone', t, 45, 6.4, 0.08, 0.3); S.chord(0, 'strings', t, chord(ch, 50), 6, 0.085); const c = chord(ch, 57); [c[0], c[1], c[2], c[0] + 12, c[2], c[1]].forEach((m, k) => S.n(0, 'harp', t + k, m, 2, 0.09, 0.4)); S.h(0, 'drum', t, 62, 0.28);
        for (const [q, g] of [[0, 0.75], [2, 0.3], [3, 0.55], [5, 0.38]]) S.h(2, 'drum', t + q, 55, g); for (const q of [1, 2, 4, 5]) S.h(2, 'tek', t + q, 900, 0.16, 0.3);
        const b = root(ch, 38); for (let q = 0; q < 6; q++) S.n(2, 'chug', t + q, q % 3 === 0 ? b + 12 : q % 3 === 1 ? b + 19 : b + 24, 0.7, 0.20, q % 2 ? 0.25 : -0.25); if (i % 8 === 7) S.h(2, 'swell', t + 2, 1, 0.10, 0, 4);
      });
    } },
  // Nile: oud and reed flute in hijaz, over a goblet-drum rhythm
  2: { bpm: 94, bar: 4, prog: 'D5 D5 Eb D5 D5 Gm Cm D5 Gm Gm D5 D5 Eb Cm Eb D5', tune: 'D5:1.5 Eb5:.5 F#5:1 G5:1 A5:2 G5:.5 F#5:.5 Eb5:1 G5:.5 F#5:.5 Eb5:1 Bb4:1 Eb5:1 D5:3 r:1 D5:1 F#5:.5 G5:.5 A5:1.5 Bb5:.5 Bb5:1 A5:.5 G5:.5 D5:2 C6:.5 Bb5:.5 A5:.5 G5:.5 Eb5:1 C5:1 D5:3 r:1 Bb5:1.5 A5:.5 G5:1 Bb5:1 D6:2 C6:.5 Bb5:.5 A5:1 A5:1 G5:.5 F#5:.5 G5:.5 F#5:.5 Eb5:1 F#5:2 D5:1 r:1 Eb5:.5 F#5:.5 G5:1 Bb5:1 G5:1 G5:.5 Eb5:.5 C5:1 Eb5:1 G5:1 G5:.5 F#5:.5 Eb5:.5 F#5:.5 Eb5:1 C5:1 D5:3 r:1',
    play(S) {
      S.melody('flute', 0.22, 0.2);
      S.bars((t, ch, i) => {
        S.n(0, 'drone', t, 38, 4.2, 0.15); S.n(0, 'drone', t, 45, 4.2, 0.07, 0.3); const c = chord(ch, 50); [0, 0.5, 1.5, 2, 2.75, 3.5].forEach((q, k) => S.n(0, 'oud', t + q, [c[0], c[1], c[2], c[0] + 12, c[2], c[1]][k], 0.8, 0.24, -0.3));
        for (const [q, k] of [[0, 1], [0.5, 0], [1.5, 0], [2, 1], [3, 0]]) if (k) S.h(0, 'drum', t + q, 84, 0.42); else S.h(0, 'tek', t + q, 2600, 0.24, 0.2);
        for (const [q, k, g] of [[0, 1, 0.8], [0.5, 0, 0.4], [1, 0, 0.2], [1.25, 0, 0.2], [1.5, 0, 0.42], [2, 1, 0.7], [2.5, 0, 0.2], [2.75, 0, 0.24], [3, 0, 0.42], [3.5, 0, 0.26], [3.75, 0, 0.26]]) if (k) S.h(2, 'drum', t + q, 66, g); else S.h(2, 'tek', t + q, 3200, g, -0.25);
        const b = root(ch, 50), r = [0, 0, 1, 0, 4, 0, 1, 0]; if (ch === 'D5') r.forEach((d, k) => S.n(2, 'chug', t + k / 2, b + d, 0.4, 0.21, k % 2 ? 0.3 : -0.3)); else for (let k = 0; k < 8; k++) S.n(2, 'chug', t + k / 2, k % 4 === 3 ? b + 7 : b, 0.4, 0.21, k % 2 ? 0.3 : -0.3);
        for (let q = 0; q < 4; q++) S.h(2, 'shaker', t + q + 0.5, 1, 0.09, 0.4);
      });
    } },
  // Spice Islands: chiming bells and marimba; the fort answers with brass and a marching snare
  3: { bpm: 116, bar: 4, prog: 'E5 E5 F E5 C C F E5 Am Am E5 E5 F C F E5', tune: 'B4:.5 E5:.5 F5:.5 G5:1 B5:1 G5:.5 F5:.5 G5:.5 F5:.5 E5:1.5 B4:1 C5:.5 F5:.5 G5:.5 C6:1 A5:1 F5:.5 B5:.5 G5:.5 F5:.5 E5:2.5 G5:.5 C6:1 B5:.5 G5:1 E5:1 G5:.5 B5:.5 C6:.5 E6:1.5 C6:1 C6:.5 B5:.5 A5:.5 F5:1 G5:.5 F5:1 E5:3 r:1 E6:1 C6:.5 B5:.5 C6:1 E6:1 E6:.5 C6:.5 B5:1 A5:1 E5:1 B5:1 G5:.5 F5:.5 G5:.5 B5:.5 E5:1 G5:.5 F5:.5 E5:2 r:1 F5:.5 G5:.5 C6:1 F5:1 A5:1 C6:.5 B5:.5 G5:1 C5:1 E5:1 F5:.5 E5:.5 C5:1 F5:.5 G5:.5 F5:1 E5:3 r:1',
    play(S) {
      S.melody('bell', 0.19, 0.15);
      S.bars((t, ch, i) => {
        const c = chord(ch, 52), b = root(ch, 40), p = [c[0], c[2], c[0] + 12, c[1], c[2], c[0] + 12, c[1] + 12, c[2]]; p.forEach((m, k) => { S.n(0, 'marimba', t + k / 2, m + 12, 0.4, 0.17, k % 2 ? 0.35 : -0.35); S.n(0, 'marimba', t + k / 2 + 0.25, p[(k + 3) % 8], 0.4, 0.08, k % 2 ? -0.35 : 0.35); });
        S.n(0, 'bass', t, b, 1.6, 0.24); S.n(0, 'bass', t + 2.5, b, 0.9, 0.18); if (i % 4 === 0) S.n(0, 'bell', t, b + 0, 4, 0.34); S.h(0, 'drum', t, 100, 0.3); S.h(0, 'drum', t + 1.5, 150, 0.22, 0.3); S.h(0, 'drum', t + 2.5, 150, 0.2, 0.3); S.h(0, 'drum', t + 3, 100, 0.22);
        for (const [q, g] of [[0, 0.26], [0.5, 0.1], [0.75, 0.12], [1, 0.22], [1.5, 0.1], [2, 0.26], [2.25, 0.1], [2.5, 0.12], [2.75, 0.12], [3, 0.24], [3.5, 0.14], [3.75, 0.14]]) S.h(2, 'snare', t + q, 1, g, 0.1); for (const q of [0, 2]) S.h(2, 'drum', t + q, 58, 0.7);
        for (const [q, d] of [[0, 0.7], [1, 0.3], [1.5, 0.3], [2, 1.4]]) S.chord(2, 'brass', t + q, chord(ch, 52), d, 0.10, -0.15); S.n(2, 'brass', t, b, 3.4, 0.16);
      });
    } },
  // Open Ocean: the Redoutable. Low brass, choir and war drums
  4: { bpm: 100, bar: 4, prog: 'Cm Cm Ab Bb Cm Fm G G Ab Eb Bb Cm Fm Cm G Cm', tune: 'G4:1 C5:.5 D5:.5 Eb5:2 G5:2 F5:.5 Eb5:.5 D5:1 Eb5:1.5 D5:.5 C5:1 Ab4:1 Bb4:1 D5:1 F5:2 G4:1 C5:.5 D5:.5 Eb5:1 G5:1 Ab5:2 G5:.5 F5:.5 C5:1 D5:1 G5:1 B5:2 G5:3 r:1 C6:2 Bb5:.5 Ab5:.5 Eb5:1 G5:2 Eb5:.5 F5:.5 G5:1 F5:1.5 Eb5:.5 D5:1 Bb4:1 C5:3 r:1 Ab5:1 G5:.5 F5:.5 C6:2 G5:1.5 F5:.5 Eb5:1 C5:1 D5:1 Eb5:.5 D5:.5 B4:1 G4:1 C5:3 r:1',
    play(S) {
      S.melody('brass', 0.20, -0.1); S.melody('choir', 0.15, 0.2);
      S.bars((t, ch, i) => {
        const c = chord(ch, 55), b = root(ch, 36); S.chord(0, 'choir', t, c, 4, 0.11); S.chord(0, 'strings', t, c.map(m => m - 12), 4, 0.075); S.n(0, 'brass', t, b, 3.6, 0.2); S.n(0, 'bass', t, b, 3.4, 0.22); S.h(0, 'drum', t, 46, 0.8); S.h(0, 'drum', t + 2.5, 52, 0.4); S.h(0, 'drum', t + 3, 52, 0.5);
        const o = [0, 12, 7, 12, c[1] - c[0] + 12, 12, 7, 12]; for (let k = 0; k < 16; k++) S.n(2, 'chug', t + k / 4, b + 12 + o[k % 8], 0.2, k % 4 ? 0.13 : 0.2, k % 2 ? 0.3 : -0.3);
        for (const [q, f, g] of [[0, 50, 1], [0.75, 70, 0.4], [1.5, 60, 0.6], [2, 50, 0.85], [2.75, 70, 0.4], [3, 60, 0.6], [3.5, 70, 0.55]]) S.h(2, 'drum', t + q, f, g, f > 65 ? 0.3 : -0.1); for (const q of [1, 3]) S.h(2, 'snare', t + q, 1, 0.2); if (i % 4 === 3) { S.h(2, 'swell', t + 1, 1, 0.13, 0, 3); for (let k = 0; k < 4; k++) S.h(2, 'drum', t + 3 + k / 4, 80, 0.4 + k * 0.1, 0.2); }
      });
    } },
};
const parseTune = s => { let t = 0; return s.split(' ').map(w => { const [n, l] = w.split(':'), o = { t, m: n === 'r' ? null : midi(n), d: +l }; t += +l; return o; }); };

function impulse(c, len, dark) {
  const n = Math.floor(c.sampleRate * len), b = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const f = i / n; lp += ((Math.random() * 2 - 1) - lp) * (dark * (1 - f) + 0.04); d[i] = lp * Math.pow(1 - f, 2.6); } }
  return b;
}
// play a score into three looping buffers
async function renderScore(key) {
  const s = SCORES[key], beat = 60 / s.bpm, prog = s.prog.split(' '), loop = prog.length * s.bar * beat, tail = 3, tune = parseTune(s.tune), ev = [[], [], []];
  const S = {
    n: (l, v, t, m, d, g, pan) => ev[l].push([v, t, hz(m), d, g, pan || 0]), h: (l, v, t, f, g, pan, d) => ev[l].push([v, t, f, d || 0.2, g, pan || 0]),
    chord: (l, v, t, ms, d, g, pan) => ms.forEach((m, k) => S.n(l, v, t, m, d, g, (pan || 0) + (k - 1) * 0.25)), bars: fn => prog.forEach((ch, i) => fn(i * s.bar, ch, i)),
    melody: (v, g, pan) => { for (const q of tune) if (q.m !== null) S.n(1, v, q.t, q.m, q.d * 0.94, g * (q.t % s.bar === 0 ? 1.1 : 1), pan); },
  };
  s.play(S);
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  return Promise.all(ev.map(async list => {
    if (!list.length) return null;
    const sr = 32000, c = new Off(2, Math.ceil((loop + tail) * sr), sr), bus = c.createGain(), wet = c.createGain(), cv = c.createConvolver(); cv.buffer = impulse(c, 2.2, 0.5); wet.gain.value = 0.30; bus.connect(c.destination); bus.connect(wet).connect(cv).connect(c.destination);
    const pans = {}, panTo = x => { const k = Math.round(clamp(x, -0.8, 0.8) * 5) / 5; if (!pans[k]) { if (!c.createStereoPanner) return bus; pans[k] = c.createStereoPanner(); pans[k].pan.value = k; pans[k].connect(bus); } return pans[k]; };
    for (const [v, t, f, d, g, pan] of list) VOICE[v](c, panTo(pan), 0.001 + t * beat + (Math.random() * 0.008), f, d * beat, g * (0.92 + Math.random() * 0.16));
    const b = await c.startRendering(), n = Math.round(loop * sr), out = SND.ctx.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) { const x = b.getChannelData(ch), y = out.getChannelData(ch); y.set(x.subarray(0, n)); for (let i = n; i < x.length; i++) y[i - n] += x[i]; }   // the ring-out folds back over the start, so the loop has no seam
    let e = 0; for (let ch = 0; ch < 2; ch++) { const y = out.getChannelData(ch); for (let i = 0; i < n; i++) e += y[i] * y[i]; }
    const k = [0.085, 0.062, 0.095][ev.indexOf(list)] / Math.max(0.01, Math.sqrt(e / n / 2)); for (let ch = 0; ch < 2; ch++) { const y = out.getChannelData(ch); for (let i = 0; i < n; i++) y[i] *= k; }   // every sea's bed, tune and battle layer sit at the same loudness
    return out;
  }));
}

// ---- the game's sound ----
const SND = {
  ctx: null, muted: false, cur: null, want: null, loops: [], theme: null, heat: 0, amb: {}, tCall: 3, tCreak: 4, kit: { boom: 1, echo: 0.2, et: 0.3 },
  // each sea: gun pitch, echo level and delay; sea wash, wind, rain; who's calling
  KITS: [{ boom: 1, echo: 0.10, et: 0.30, sea: 0.30, seaF: 700, wind: 0.10, call: 'gull' }, { boom: 0.85, echo: 0.42, et: 0.46, sea: 0.40, seaF: 420, wind: 0.42, rain: 0.30, call: 'gull' }, { boom: 1.1, echo: 0.22, et: 0.55, sea: 0.13, seaF: 1100, wind: 0.10, bugs: 0.018, call: 'ibis' },
    { boom: 0.95, echo: 0.26, et: 0.36, sea: 0.28, seaF: 750, wind: 0.14, bugs: 0.008, call: 'parrot' }, { boom: 0.72, echo: 0.14, et: 0.62, sea: 0.55, seaF: 340, wind: 0.46, call: 'none' }],
  unlock() {   // iOS only lets sound start inside a tap
    try {
      if (!SND.ctx) {
        const c = SND.ctx = new (window.AudioContext || window.webkitAudioContext)(), G = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
        const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22; comp.connect(c.destination);
        SND.master = G(SND.muted ? 0 : 1, comp); SND.duck = G(1, SND.master); SND.music = G(MUSIC_VOL, SND.duck); SND.fx = G(FX_VOL, SND.master); SND.ambBus = G(AMB_VOL, SND.master);
        const cv = c.createConvolver(); cv.buffer = impulse(c, 1.8, 0.35); SND.verb = G(0.35, cv); cv.connect(SND.fx);
        SND.dl = c.createDelay(1); SND.dlF = c.createBiquadFilter(); SND.dlF.type = 'lowpass'; SND.dlF.frequency.value = 700; SND.dlG = G(0.35, SND.dl); SND.echo = G(0.2, SND.dl); SND.dl.connect(SND.dlF); SND.dlF.connect(SND.dlG); SND.dlF.connect(SND.fx);
        SND.startAmb();
      }
      if (SND.ctx.state !== 'running' && !document.hidden) SND.ctx.resume();
      if (SND.want !== null) SND.level(SND.want);
    } catch (e) { SND.ctx = null; console.error('sound', e); }
  },
  setMuted(m) { SND.muted = m; try { localStorage.setItem('ships.muted', m ? '1' : ''); } catch (e) {} if (SND.ctx) SND.master.gain.setTargetAtTime(m ? 0 : 1, SND.ctx.currentTime, 0.05); },
  sleep(on) { if (SND.ctx) { if (on) SND.ctx.suspend(); else SND.ctx.resume(); } },
  ok() { return SND.ctx && !SND.muted && SND.ctx.state === 'running'; },

  // music: fade the old theme out, cook the new one, bring it in
  level(i) {
    SND.want = i; SND.kit = SND.KITS[Math.max(0, i)]; if (!SND.ctx || SND.cur === i) return;
    SND.cur = i; const c = SND.ctx, t = c.currentTime; SND.stopMusic(1.2); SND.echo.gain.value = SND.kit.echo; SND.dl.delayTime.value = SND.kit.et;
    renderScore(i < 0 ? 'menu' : i).then(bufs => {
      if (SND.cur !== i) return;
      const at = c.currentTime + 0.1; SND.theme = bufs.map((b, l) => { if (!b) return null; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; g.gain.setTargetAtTime([1, 0.9, 0][l], at, 0.8); s.connect(g).connect(SND.music); s.start(at); return { s, g }; });
    }).catch(e => console.error('music', e));
  },
  stopMusic(fade) { if (!SND.theme) return; const t = SND.ctx.currentTime; for (const l of SND.theme) if (l) { l.g.gain.cancelScheduledValues(t); l.g.gain.setTargetAtTime(0, t, fade / 3); l.s.stop(t + fade * 2); } SND.theme = null; },
  startAmb() {
    const c = SND.ctx, mk = (type, f, q) => { const n = VOICE.noise(c, c.currentTime, 1e7), fl = VOICE.filt(c, type, f, q), g = c.createGain(); g.gain.value = 0; n.connect(fl).connect(g).connect(SND.ambBus); return { f: fl, g }; };
    SND.amb = { sea: mk('lowpass', 600), wind: mk('bandpass', 500, 1.6), rain: mk('highpass', 2600), bugs: mk('bandpass', 5200, 14) };
  },
  // every frame: wind strength 0..1, danger 0..1 (how much of a fight it is), and whether you're sailing or on the menu
  update(dt, wind, danger, playing) {
    if (!SND.ok()) return;
    const t = SND.ctx.currentTime, k = SND.kit, a = SND.amb, set = (p, v, s) => p.setTargetAtTime(v, t, s || 0.3), lv = playing ? 1 : 0.6;
    SND.heat += ((danger > SND.heat ? danger : Math.max(danger, SND.heat - dt * 0.12)) - SND.heat) * Math.min(1, dt * 4);
    SND.phase = (SND.phase || 0) + dt; const roll = 0.65 + 0.35 * Math.sin(SND.phase * 0.7) * Math.sin(SND.phase * 0.31 + 1);
    set(a.sea.g.gain, k.sea * roll * lv); set(a.sea.f.frequency, k.seaF * (0.8 + 0.5 * roll)); set(a.wind.g.gain, k.wind * (0.4 + wind) * lv); set(a.wind.f.frequency, 280 + 520 * wind + 160 * Math.sin(SND.phase * 0.53)); set(a.rain.g.gain, (k.rain || 0) * lv); set(a.bugs.g.gain, (k.bugs || 0) * (Math.sin(SND.phase * 34) > 0 ? 1 : 0.15) * (Math.sin(SND.phase * 0.9) > -0.3 ? 1 : 0), 0.008);
    if (SND.theme && SND.theme[2]) set(SND.theme[2].g.gain, playing ? 0.95 * SND.heat : 0, 0.5);
    if (SND.theme && SND.theme[0]) set(SND.theme[0].g.gain, 1 - 0.2 * SND.heat, 0.5);
    if ((SND.tCall -= dt) <= 0) { SND.tCall = 5 + Math.random() * 9; SND.call(k.call); }
    if (playing && (SND.tCreak -= dt) <= 0) { SND.tCreak = 3 + Math.random() * 6; SND.creak(0.5 + wind * 0.5); }
  },
  duckFor(s) { const t = SND.ctx.currentTime, g = SND.duck.gain; g.cancelScheduledValues(t); g.setTargetAtTime(0.45, t, 0.02); g.setTargetAtTime(1, t + s, 0.4); },

  // where a sound comes from: quieter and duller far away, panned to its side
  at(x, y, reach) {
    const c = SND.ctx, g = c.createGain(), f = VOICE.filt(c, 'lowpass', 16000); let v = 1, pan = 0;
    if (x !== undefined && p) { const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); v = 1 / (1 + Math.pow(d / (reach || 420), 1.6)); f.frequency.value = 900 + 15000 * Math.pow(v, 2); if (d > 15) pan = clamp((dx * cam.s - dy * cam.c) / d, -1, 1) * Math.min(1, d / 120) * 0.75; }
    g.gain.value = v; f.connect(g); let o = g; if (c.createStereoPanner && pan) { o = c.createStereoPanner(); o.pan.value = pan; g.connect(o); }
    o.connect(SND.fx); o.connect(SND.verb); o.connect(SND.echo); return f;
  },
  // building blocks for effects
  nz(out, t, dur, g, type, f0, f1, q, att) { const c = SND.ctx, n = VOICE.noise(c, t, dur + 0.05), f = VOICE.filt(c, type, f0, q), e = VOICE.env(c, t, att || 0.003, g, 0.005, dur); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur); n.connect(f).connect(e).connect(out); },
  tn(out, t, dur, g, type, f0, f1, att) { const c = SND.ctx, o = VOICE.osc(c, type, f0, t, t + dur + 0.1), e = VOICE.env(c, t, att || 0.003, g, 0.005, dur); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur); o.connect(e).connect(out); },
  boom(x, y, size) {
    if (!SND.ok()) return; const o = SND.at(x, y, 600), t = SND.ctx.currentTime, k = SND.kit.boom / Math.sqrt(size || 1) * (0.94 + Math.random() * 0.12);
    SND.nz(o, t, 0.05, 0.7, 'highpass', 1800); SND.nz(o, t, 0.75, 0.95, 'lowpass', 2600 * k, 130); SND.tn(o, t, 0.5, 0.9, 'sine', 150 * k, 34 * k); SND.nz(o, t + 0.05, 1.5, 0.22, 'lowpass', 420 * k, 90);
  },
  reload() { if (!SND.ok()) return; const o = SND.at(), t = SND.ctx.currentTime; SND.nz(o, t, 0.05, 0.12, 'bandpass', 900, 500, 2); SND.tn(o, t + 0.07, 0.08, 0.10, 'triangle', 420, 260); SND.nz(o, t + 0.07, 0.04, 0.12, 'bandpass', 2600, 0, 4); },
  dry() { if (!SND.ok()) return; SND.nz(SND.at(), SND.ctx.currentTime, 0.04, 0.10, 'bandpass', 1500, 0, 5); },
  lock() { if (!SND.ok()) return; const o = SND.at(), t = SND.ctx.currentTime; SND.tn(o, t, 0.07, 0.10, 'sine', 1180); SND.tn(o, t + 0.07, 0.12, 0.10, 'sine', 1770); },
  splash(x, y, size) { if (!SND.ok()) return; const o = SND.at(x, y), t = SND.ctx.currentTime, s = size || 0.6; SND.nz(o, t, 0.45 + 0.4 * s, 0.42 * s, 'bandpass', 1500, 500, 0.7, 0.012); SND.nz(o, t + 0.12, 0.7, 0.16 * s, 'highpass', 2600, 0, 0, 0.08); SND.tn(o, t, 0.2, 0.3 * s, 'sine', 160, 60); },
  thud(x, y) { if (!SND.ok()) return; const o = SND.at(x, y), t = SND.ctx.currentTime; SND.nz(o, t, 0.3, 0.6, 'lowpass', 500, 120); SND.tn(o, t, 0.25, 0.5, 'sine', 120, 48); SND.nz(o, t + 0.08, 0.4, 0.12, 'bandpass', 1400, 500, 1); },
  hit(x, y, mine) {   // a ball going through oak
    if (!SND.ok()) return; const o = SND.at(x, y, 700), t = SND.ctx.currentTime; SND.tn(o, t, 0.4, mine ? 0.9 : 0.6, 'sine', 170, 45); SND.nz(o, t, 0.3, 0.7, 'lowpass', 1500, 200);
    for (let i = 0; i < 7; i++) { const a = t + 0.02 + Math.random() * 0.28; SND.nz(o, a, 0.05 + Math.random() * 0.06, 0.35 * (1 - i / 9), 'bandpass', 700 + Math.random() * 2200, 0, 5); } if (mine) SND.duckFor(0.5);
  },
  explode(x, y, size) {
    if (!SND.ok()) return; const o = SND.at(x, y, 900), t = SND.ctx.currentTime, k = 1 / Math.sqrt(size || 1); SND.duckFor(0.9);
    SND.nz(o, t, 1.9, 1.1, 'lowpass', 2200, 70); SND.tn(o, t, 1.2, 1, 'sine', 110 * k, 26); SND.nz(o, t + 0.16, 0.9, 0.6, 'lowpass', 1200, 110); for (let i = 0; i < 14; i++) SND.nz(o, t + 0.2 + Math.random() * 1.3, 0.07, 0.25 * Math.random(), 'bandpass', 500 + Math.random() * 1800, 0, 6);
    SND.tn(o, t + 0.8, 2.2, 0.10, 'sawtooth', 90 * k, 38, 0.6);
  },
  whistle(x, y, dur) {   // a ball on its way to you, falling in pitch as it comes
    if (!SND.ok()) return; const o = SND.at(x, y, 900), t = SND.ctx.currentTime, d = Math.max(0.3, dur); const c = SND.ctx, w = VOICE.osc(c, 'sine', 1500, t, t + d), e = c.createGain(); w.frequency.exponentialRampToValueAtTime(520, t + d); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(0.19, t + d * 0.92); e.gain.linearRampToValueAtTime(0.0001, t + d); w.connect(e).connect(o);
    const n = VOICE.noise(c, t, d), f = VOICE.filt(c, 'bandpass', 2400, 5), g = c.createGain(); f.frequency.exponentialRampToValueAtTime(800, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + d * 0.92); g.gain.linearRampToValueAtTime(0.0001, t + d); n.connect(f).connect(g).connect(o);
  },
  taunt(x, y, dur) {   // "run out the guns": rumbling carriages and a drum beat that quickens, from the ship about to fire
    if (!SND.ok()) return; const o = SND.at(x, y, 700), t = SND.ctx.currentTime; SND.nz(o, t, dur * 0.8, 0.5, 'lowpass', 190, 260, 1, dur * 0.4); for (let i = 0; i < 5; i++) SND.tn(o, t + dur * (1 - Math.pow(1 - i / 5, 1.5)), 0.09, 0.36 + i * 0.07, 'triangle', 210, 110);
  },
  thunder(near) {
    if (!SND.ok()) return; const o = SND.at(), t = SND.ctx.currentTime, r = 0.6 + Math.random() * 0.5; if (near > 0.8) { SND.nz(o, t, 0.12, 1, 'highpass', 1400); SND.nz(o, t, 0.6, 0.9, 'lowpass', 5000, 300); SND.duckFor(1); }
    SND.nz(o, t + (1 - near) * 0.2, 3.2 * r, 0.85 * near, 'lowpass', 260, 60, 0, 0.05 + (1 - near) * 0.5); SND.nz(o, t + 0.5, 2.4 * r, 0.55 * near, 'lowpass', 170, 70, 0, 0.3); SND.nz(o, t + 1.2, 2.2 * r, 0.35 * near, 'lowpass', 140, 60, 0, 0.4);
  },
  charge(x, y, dur) {   // static building before a strike: rising hum, quickening crackle
    if (!SND.ok()) return; const o = SND.at(x, y, 500), t = SND.ctx.currentTime, c = SND.ctx; for (const [f, g] of [[110, 0.17], [331, 0.075]]) { const a = VOICE.osc(c, 'sawtooth', f, t, t + dur), e = c.createGain(); a.frequency.exponentialRampToValueAtTime(f * 3.2, t + dur); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(g, t + dur * 0.95); e.gain.linearRampToValueAtTime(0.0001, t + dur); a.connect(e).connect(o); }
    for (let i = 0; i < 38; i++) { const u = Math.pow(Math.random(), 0.55); SND.nz(o, t + u * dur, 0.015 + Math.random() * 0.02, 0.22 + 0.6 * u, 'highpass', 2500 + Math.random() * 3500); }
  },
  bubbles(x, y, dur) { if (!SND.ok()) return; const o = SND.at(x, y, 260), t = SND.ctx.currentTime; for (let i = 0; i < 12; i++) { const f = 180 + Math.random() * 380; SND.tn(o, t + Math.random() * dur, 0.07, 0.16, 'sine', f, f * 1.9); } SND.tn(o, t + 0.2, dur * 0.8, 0.12, 'sawtooth', 48, 62, dur * 0.3); },
  snap(x, y) { if (!SND.ok()) return; const o = SND.at(x, y), t = SND.ctx.currentTime; SND.tn(o, t, 0.5, 0.32, 'sawtooth', 95, 55, 0.05); SND.nz(o, t, 0.5, 0.35, 'bandpass', 480, 260, 2, 0.05); SND.nz(o, t + 0.62, 0.06, 0.8, 'bandpass', 1300, 0, 2); SND.tn(o, t + 0.62, 0.08, 0.5, 'triangle', 320, 120); },
  rumble(dur) { if (!SND.ok()) return; const o = SND.at(), t = SND.ctx.currentTime; SND.nz(o, t, dur, 1.6, 'lowpass', 140, 520, 0.8, dur * 0.85); SND.tn(o, t, dur, 0.22, 'sine', 42, 64, dur * 0.8); },
  crash() { if (!SND.ok()) return; const o = SND.at(), t = SND.ctx.currentTime; SND.nz(o, t, 1.6, 0.9, 'lowpass', 1800, 160, 0, 0.03); SND.nz(o, t + 0.1, 1.4, 0.3, 'highpass', 2200, 0, 0, 0.15); SND.tn(o, t, 0.6, 0.6, 'sine', 80, 32); },
  creak(v) { const o = SND.at(), t = SND.ctx.currentTime, f = 90 + Math.random() * 70, n = 5 + Math.floor(Math.random() * 6); let a = t; for (let i = 0; i < n; i++) { SND.nz(o, a, 0.04, 0.05 * v, 'bandpass', f * (5 + i * 0.25), 0, 16); SND.tn(o, a, 0.035, 0.02 * v, 'sawtooth', f + i * 4); a += 0.05 + Math.random() * 0.05; } },
  call(who) {
    const c = SND.ctx, a = Math.random() * 6.28, o = p ? SND.at(p.x + Math.cos(a) * 260, p.y + Math.sin(a) * 260) : SND.at(), t = c.currentTime, n = 2 + Math.floor(Math.random() * 3);
    const cry = (at, d, f0, f1, f2, g, type) => { const q = VOICE.osc(c, type || 'triangle', f0, at, at + d + 0.1), e = VOICE.env(c, at, 0.03, g, d * 0.5, d * 0.5), l = VOICE.filt(c, 'bandpass', f1 * 1.4, 1.2); q.frequency.linearRampToValueAtTime(f1, at + d * 0.3); q.frequency.exponentialRampToValueAtTime(f2, at + d); q.connect(l).connect(e).connect(o); };
    if (who === 'gull') for (let i = 0; i < n; i++) cry(t + i * 0.38, 0.3, 900, 1500 - i * 60, 850, 0.10, 'sawtooth'); else if (who === 'ibis') for (let i = 0; i < n; i++) cry(t + i * 0.3, 0.16, 420, 520, 380, 0.09, 'sawtooth'); else if (who === 'parrot') for (let i = 0; i < n + 1; i++) cry(t + i * 0.17 + Math.random() * 0.05, 0.1, 2100, 2900 - (i % 2) * 700, 1700, 0.055);
  },
  dolphin(x, y) { if (!SND.ok()) return; const o = SND.at(x, y), t = SND.ctx.currentTime; for (let i = 0; i < 3; i++) SND.tn(o, t + i * 0.09, 0.08, 0.035, 'sine', 2600 + Math.random() * 900, 4200 + Math.random() * 900, 0.02); },
  whale() { if (!SND.ok()) return; const o = SND.at(), t = SND.ctx.currentTime; SND.tn(o, t, 1.7, 0.14, 'triangle', 150, 235, 0.5); SND.tn(o, t + 1.5, 2.0, 0.12, 'triangle', 240, 95, 0.4); },
  tap() { if (!SND.ok()) return; const o = SND.at(), t = SND.ctx.currentTime; SND.tn(o, t, 0.12, 0.12, 'triangle', 520, 780); },
  // short stings in the key of the sea you're on
  ending(win) {
    if (!SND.ctx) return; SND.stopMusic(0.8); SND.cur = null; if (!SND.ok()) return;
    const t = SND.ctx.currentTime + 0.35, tonic = [62, 62, 62, 64, 60][Math.max(0, SND.want || 0)], v = [['steelpan', 0.3], ['fiddle', 0.2], ['oud', 0.34], ['bell', 0.26], ['brass', 0.3]][Math.max(0, SND.want || 0)], b = 0.2, bus = SND.ctx.createGain(); bus.gain.value = 0.8; bus.connect(SND.fx); bus.connect(SND.verb);
    if (win) { [[0, -5, 1], [1, 0, 1], [2, 2, 1], [3, 4, 2], [5, 7, 1], [6, 12, 6]].forEach(([q, m, d]) => { VOICE[v[0]](SND.ctx, bus, t + q * b, hz(tonic + 12 + m), d * b, v[1]); VOICE.brass(SND.ctx, bus, t + q * b, hz(tonic + m), d * b, 0.16); }); for (const m of [0, 4, 7]) VOICE.strings(SND.ctx, bus, t + 6 * b, hz(tonic + m), 2, 0.12); for (const q of [3, 5, 6]) VOICE.drum(SND.ctx, bus, t + q * b, 62, 0.2, 0.7); VOICE.swell(SND.ctx, bus, t + 2 * b, 1, 4 * b, 0.12); }
    else { [[0, 7, 2], [2, 3, 2], [4, 2, 2], [6, 0, 6]].forEach(([q, m, d]) => { VOICE[v[0]](SND.ctx, bus, t + q * b * 1.5, hz(tonic + m), d * b * 1.4, v[1]); }); for (const m of [0, 3, 7]) VOICE.choir(SND.ctx, bus, t + 6 * b * 1.5, hz(tonic - 12 + m), 2.4, 0.13); VOICE.drum(SND.ctx, bus, t + 9 * b, 44, 0.2, 0.9); }
  },
};
try { SND.muted = localStorage.getItem('ships.muted') === '1'; } catch (e) {}
