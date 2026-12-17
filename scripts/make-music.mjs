// Generates the bundled, royalty-free background music beds for ClipForge.
// Usage: node scripts/make-music.mjs [ffmpegPath]
// Output: resources/music/<genre>.mp3 (5 instrumental loops, 44.1 kHz stereo).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'resources', 'music');
const ffmpeg = process.argv[2] || 'ffmpeg';
fs.mkdirSync(outDir, { recursive: true });

const SR = 44100;
const TAU = Math.PI * 2;

function midi(n) {
  return 440 * Math.pow(2, (n - 69) / 12);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createMix(duration) {
  const n = Math.ceil(duration * SR) + SR;
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  return { L, R, n };
}

/** Add a synthesized note. */
function addTone(mix, start, dur, freq, o = {}) {
  const {
    wave = 'sine',
    amp = 0.1,
    attack = 0.01,
    decay = 0.2,
    sustain = 0.6,
    release = 0.25,
    pan = 0,
    lowpass = 6000,
    detune = 0,
    vib = 0,
    vibRate = 5,
    harmonic = 0,
  } = o;
  const f = freq * Math.pow(2, detune / 1200);
  const i0 = Math.max(0, Math.round(start * SR));
  const total = Math.round((dur + release) * SR);
  const end = Math.min(mix.n, i0 + total);
  if (end <= i0) return;
  const lpA = Math.exp((-TAU * lowpass) / SR);
  let lp = 0;
  let lp2 = 0;
  const attackS = Math.max(1, attack * SR);
  const decayS = Math.max(1, decay * SR);
  const holdS = Math.max(0, (dur - attack - decay) * SR);
  const releaseS = Math.max(1, release * SR);
  const left = Math.cos(((pan + 1) * Math.PI) / 4);
  const right = Math.sin(((pan + 1) * Math.PI) / 4);
  const ph0 = (freq * 0.137 + start * 0.71) % 1;
  for (let i = 0; i < end - i0; i++) {
    let env;
    if (i < attackS) env = i / attackS;
    else if (i < attackS + decayS) env = 1 - ((i - attackS) / decayS) * (1 - sustain);
    else if (i < attackS + decayS + holdS) env = sustain;
    else env = sustain * Math.max(0, 1 - (i - attackS - decayS - holdS) / releaseS);
    const t = i / SR;
    let phase = f * t + ph0;
    if (vib) phase += (vib / (TAU * vibRate)) * Math.sin(TAU * vibRate * t);
    const p = phase - Math.floor(phase);
    let s;
    if (wave === 'sine') s = Math.sin(TAU * p);
    else if (wave === 'triangle') s = 1 - 4 * Math.abs(p - 0.5);
    else if (wave === 'saw') s = 2 * p - 1;
    else if (wave === 'square') s = p < 0.5 ? 1 : -1;
    else s = Math.sin(TAU * p);
    if (harmonic) s += harmonic * Math.sin(TAU * p * 2) + harmonic * 0.5 * Math.sin(TAU * p * 3);
    lp = s * (1 - lpA) + lp * lpA;
    lp2 = lp * (1 - lpA) + lp2 * lpA;
    let out = lp2 * env * amp;
    const idx = i0 + i;
    if (idx >= 0 && idx < mix.n) {
      mix.L[idx] += out * left;
      mix.R[idx] += out * right;
    }
  }
}

function addNoise(mix, start, dur, o = {}) {
  const { amp = 0.08, decay = 0.08, highpass = 3000, pan = 0, seed = 1, tone = 0 } = o;
  const rand = mulberry32(seed);
  const i0 = Math.max(0, Math.round(start * SR));
  const total = Math.round(dur * SR);
  const end = Math.min(mix.n, i0 + total);
  const hpA = Math.exp((-TAU * highpass) / SR);
  let lp = 0;
  const left = Math.cos(((pan + 1) * Math.PI) / 4);
  const right = Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < end - i0; i++) {
    const t = i / SR;
    const env = Math.exp(-t / Math.max(0.005, decay));
    const white = rand() * 2 - 1;
    lp = white * (1 - hpA) + lp * hpA;
    let s = white - lp;
    if (tone) s += tone * Math.sin(TAU * 180 * t) * Math.exp(-t / 0.05);
    const out = s * env * amp;
    const idx = i0 + i;
    if (idx >= 0 && idx < mix.n) {
      mix.L[idx] += out * left;
      mix.R[idx] += out * right;
    }
  }
}

function addKick(mix, start, amp = 0.5, tail = 0.22) {
  const i0 = Math.max(0, Math.round(start * SR));
  const end = Math.min(mix.n, i0 + Math.round((tail + 0.08) * SR));
  let phase = 0;
  for (let i = 0; i < end - i0; i++) {
    const t = i / SR;
    const f = 46 + 105 * Math.exp(-t / 0.035);
    phase += (TAU * f) / SR;
    const env = Math.exp(-t / tail) * Math.min(1, t / 0.003);
    const s = Math.sin(phase) * env * amp + (t < 0.004 ? (Math.random() * 2 - 1) * 0.08 * (1 - t / 0.004) : 0);
    const idx = i0 + i;
    if (idx < mix.n) {
      mix.L[idx] += s;
      mix.R[idx] += s;
    }
  }
}

function addSnare(mix, start, amp = 0.22, seed = 7) {
  addNoise(mix, start, 0.2, { amp, decay: 0.055, highpass: 1200, seed, tone: 0.5 });
  addTone(mix, start, 0.09, 185, { wave: 'triangle', amp: amp * 0.7, attack: 0.002, decay: 0.07, sustain: 0.05, release: 0.05 });
}

function addHat(mix, start, amp = 0.055, open = false, pan = 0.15, seed = 3) {
  addNoise(mix, start, open ? 0.28 : 0.09, { amp, decay: open ? 0.11 : 0.025, highpass: 7000, pan, seed });
}

function buildTrack(def) {
  const beat = 60 / def.bpm;
  const bar = beat * 4;
  const bars = def.bars ?? 8;
  const duration = bars * bar;
  const mix = createMix(duration);
  const step = bar / 16;
  const chordList = def.chords;
  const rng = mulberry32(def.seed ?? 1);

  for (let b = 0; b < bars; b++) {
    const barStart = b * bar;
    const chord = chordList[b % chordList.length];
    const root = chord[0];

    // Pad / strings bed
    if (def.pad !== false) {
      const p = def.pad ?? {};
      for (let n = 0; n < chord.length; n++) {
        const note = chord[n];
        addTone(mix, barStart, bar, midi(note), {
          wave: p.wave ?? 'sine',
          amp: (p.amp ?? 0.055) * (n === 0 ? 1.1 : 0.85),
          attack: p.attack ?? 0.5,
          decay: 0.5,
          sustain: 0.82,
          release: p.release ?? 0.6,
          pan: (n - (chord.length - 1) / 2) * 0.24,
          lowpass: p.lowpass ?? 1400,
          detune: -5,
          harmonic: p.harmonic ?? 0.15,
        });
        addTone(mix, barStart, bar, midi(note), {
          wave: p.wave ?? 'sine',
          amp: (p.amp ?? 0.055) * (n === 0 ? 1.1 : 0.85),
          attack: p.attack ?? 0.5,
          decay: 0.5,
          sustain: 0.82,
          release: p.release ?? 0.6,
          pan: -(n - (chord.length - 1) / 2) * 0.24,
          lowpass: p.lowpass ?? 1400,
          detune: 5,
          harmonic: p.harmonic ?? 0.15,
        });
      }
    }

    // Bass
    if (def.bass !== false) {
      const bs = def.bass ?? {};
      const pattern = bs.pattern ?? 'half';
      const hits = [];
      if (pattern === 'half') hits.push([0, 1.7], [8, 1.5]);
      else if (pattern === 'pulse') hits.push([0, 3.4], [8, 3.0], [14, 1.0]);
      else if (pattern === 'eighths') {
        for (const s of [0, 3, 6, 8, 11, 14]) hits.push([s, 1.6]);
      } else if (pattern === 'sync') {
        for (const s of [0, 2.5, 4, 7, 8, 10.5, 12, 14.5]) hits.push([s, 1.2]);
      }
      const notes = bs.notes ?? [0];
      for (const [s, len] of hits) {
        const octave = notes[Math.floor(s / 2) % notes.length] ?? 0;
        addTone(mix, barStart + s * step, len * step, midi(root - 12 + octave), {
          wave: bs.wave ?? 'triangle',
          amp: bs.amp ?? 0.2,
          attack: 0.008,
          decay: 0.14,
          sustain: 0.55,
          release: 0.09,
          lowpass: bs.lowpass ?? 380,
          pan: 0,
        });
      }
    }

    // Pluck / piano arpeggio
    if (def.pluck !== false) {
      const pl = def.pluck ?? {};
      const pattern = pl.pattern ?? [0, 2, 4, 6, 8, 10, 12, 14];
      const tones = pl.tones ?? [0, 1, 2, 3];
      const octave = pl.octave ?? 12;
      pattern.forEach((s, idx) => {
        const toneIdx = tones[idx % tones.length];
        const note = chord[toneIdx % chord.length];
        const velocity = 0.75 + rng() * 0.25;
        addTone(mix, barStart + s * step, pl.len ?? step * 1.8, midi(note + octave), {
          wave: pl.wave ?? 'triangle',
          amp: (pl.amp ?? 0.075) * velocity,
          attack: pl.attack ?? 0.006,
          decay: pl.decay ?? 0.22,
          sustain: pl.sustain ?? 0.08,
          release: pl.release ?? 0.35,
          lowpass: pl.lowpass ?? 4200,
          pan: pl.pan ?? ((idx % 2 === 0 ? -1 : 1) * 0.18),
          vib: pl.vib ?? 0,
          harmonic: pl.harmonic ?? 0.25,
        });
      });
    }

    // Extra melodic layer (sparse high notes, pulses, etc.)
    if (def.lead) {
      const ld = def.lead;
      for (const [s, idx, len] of ld.notes) {
        const note = chord[idx % chord.length] + (ld.octave ?? 12);
        addTone(mix, barStart + s * step, len * step, midi(note), {
          wave: ld.wave ?? 'sine',
          amp: ld.amp ?? 0.05,
          attack: ld.attack ?? 0.02,
          decay: ld.decay ?? 0.4,
          sustain: ld.sustain ?? 0.1,
          release: ld.release ?? 0.6,
          lowpass: ld.lowpass ?? 3600,
          pan: ld.pan ?? 0.2,
          harmonic: ld.harmonic ?? 0.1,
        });
      }
    }

    // Drums
    if (def.drums) {
      const d = def.drums;
      for (const s of d.kick ?? []) addKick(mix, barStart + s * step, d.kickAmp ?? 0.42, d.kickTail ?? 0.2);
      for (const s of d.snare ?? []) addSnare(mix, barStart + s * step, d.snareAmp ?? 0.17, 11 + b + s);
      for (const s of d.clap ?? []) addSnare(mix, barStart + s * step, d.clapAmp ?? 0.14, 31 + b + s);
      for (const s of d.hat ?? []) addHat(mix, barStart + s * step + (d.swing ?? 0) * (s % 2 ? step : 0), d.hatAmp ?? 0.04, false, (s % 2 ? 1 : -1) * 0.15, 41 + b * 3 + s);
      for (const s of d.openHat ?? []) addHat(mix, barStart + s * step, d.openHatAmp ?? 0.045, true, 0.12, 71 + b + s);
    }
  }

  // Texture: vinyl crackle for lofi
  if (def.vinyl) {
    const rand = mulberry32(def.seed ?? 99);
    let lp = 0;
    for (let i = 0; i < mix.L.length; i++) {
      const white = rand() * 2 - 1;
      lp = lp * 0.92 + white * 0.08;
      const crackle = rand() < 0.0004 ? (rand() * 2 - 1) * 0.16 : 0;
      const v = (lp * 0.018 + crackle) * (0.7 + 0.3 * Math.sin(i / SR / 3.1));
      mix.L[i] += v;
      mix.R[i] += v * 0.9;
    }
  }

  // Overall gentle fade in/out at the edges to avoid clicks.
  const fade = Math.round(0.02 * SR);
  for (let i = 0; i < fade; i++) {
    const g = i / fade;
    mix.L[i] *= g;
    mix.R[i] *= g;
    const j = mix.n - 1 - i;
    if (j >= 0) {
      mix.L[j] *= g;
      mix.R[j] *= g;
    }
  }

  // Normalize + soft clip to a consistent, pleasant level.
  let peak = 0;
  for (let i = 0; i < mix.n; i++) {
    peak = Math.max(peak, Math.abs(mix.L[i]), Math.abs(mix.R[i]));
  }
  const gain = peak > 0 ? 0.82 / peak : 1;
  for (let i = 0; i < mix.n; i++) {
    mix.L[i] = Math.tanh(mix.L[i] * gain * 1.15) / 1.15;
    mix.R[i] = Math.tanh(mix.R[i] * gain * 1.15) / 1.15;
  }
  return { L: mix.L, R: mix.R, n: mix.n, duration };
}

const TRACKS = {
  // Warm, relaxed beat for talking-head clips.
  lofi: {
    bpm: 84,
    bars: 8,
    seed: 7,
    chords: [
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [48, 52, 55, 59],
      [55, 59, 62, 64],
    ],
    pad: { wave: 'triangle', amp: 0.055, attack: 0.35, release: 0.5, lowpass: 1100, harmonic: 0.3 },
    bass: { pattern: 'sync', amp: 0.2, lowpass: 340 },
    pluck: { pattern: [0, 3, 6, 10, 12, 14], tones: [0, 1, 2, 3, 2, 1], octave: 12, wave: 'sine', amp: 0.085, decay: 0.35, release: 0.45, lowpass: 3000, harmonic: 0.35 },
    drums: {
      kick: [0, 7, 10],
      snare: [4, 12],
      snareAmp: 0.12,
      hat: [2, 6, 10, 14, 3, 11],
      hatAmp: 0.028,
      swing: 0.12,
    },
    vinyl: true,
  },
  // Wide cinematic bed with a deep pulse.
  cinematic: {
    bpm: 76,
    bars: 8,
    seed: 11,
    chords: [
      [50, 53, 57, 62],
      [46, 50, 53, 58],
      [41, 45, 48, 53],
      [48, 52, 55, 60],
    ],
    pad: { wave: 'saw', amp: 0.042, attack: 0.8, release: 1.0, lowpass: 900, harmonic: 0.15 },
    bass: { pattern: 'pulse', amp: 0.22, wave: 'sine', lowpass: 260, notes: [0, 0, 7] },
    pluck: { pattern: [0, 6, 10], tones: [0, 2, 1], octave: 12, wave: 'sine', amp: 0.07, decay: 0.5, release: 0.8, lowpass: 2600, harmonic: 0.15 },
    lead: { notes: [[0, 2, 2], [8, 1, 2]], octave: 24, wave: 'sine', amp: 0.032, attack: 0.2, decay: 1.2, sustain: 0.2, release: 1.4, lowpass: 3600, pan: -0.15 },
    drums: {
      kick: [0, 8],
      kickAmp: 0.34,
      kickTail: 0.35,
      snare: [],
      hat: [4, 12],
      hatAmp: 0.018,
    },
  },
  // Bright, punchy rhythm for hooks, lists and funny moments.
  upbeat: {
    bpm: 122,
    bars: 8,
    seed: 19,
    chords: [
      [57, 60, 64, 69],
      [53, 57, 60, 65],
      [48, 52, 55, 60],
      [55, 59, 62, 67],
    ],
    pad: { wave: 'saw', amp: 0.032, attack: 0.08, release: 0.25, lowpass: 1600, harmonic: 0.18 },
    bass: { pattern: 'eighths', amp: 0.21, wave: 'square', lowpass: 420, notes: [0, 0, 12, 0] },
    pluck: { pattern: [0, 2, 4, 6, 8, 10, 12, 14], tones: [0, 2, 1, 3, 2, 1, 3, 2], octave: 12, wave: 'triangle', amp: 0.07, decay: 0.15, release: 0.25, lowpass: 5200, harmonic: 0.3 },
    drums: {
      kick: [0, 4, 8, 12],
      kickAmp: 0.45,
      kickTail: 0.16,
      snare: [4, 12],
      snareAmp: 0.16,
      clap: [4, 12],
      clapAmp: 0.09,
      hat: [2, 6, 10, 14],
      hatAmp: 0.04,
      openHat: [2, 6, 10, 14],
      openHatAmp: 0.035,
    },
  },
  // Piano and strings for emotional stories.
  emotional: {
    bpm: 72,
    bars: 8,
    seed: 23,
    chords: [
      [48, 52, 55, 60],
      [47, 50, 55, 59],
      [45, 48, 52, 57],
      [41, 45, 48, 53],
    ],
    pad: { wave: 'triangle', amp: 0.055, attack: 0.7, release: 0.9, lowpass: 1300, harmonic: 0.2 },
    bass: { pattern: 'half', amp: 0.17, wave: 'sine', lowpass: 300 },
    pluck: { pattern: [0, 2, 4, 6, 8, 10, 12, 14], tones: [0, 1, 2, 3, 2, 1, 2, 3], octave: 12, wave: 'triangle', amp: 0.095, attack: 0.008, decay: 0.5, sustain: 0.12, release: 0.8, lowpass: 3400, harmonic: 0.4, pan: 0 },
    lead: { notes: [[0, 2, 4], [8, 3, 3]], octave: 24, wave: 'sine', amp: 0.035, attack: 0.15, decay: 0.8, sustain: 0.3, release: 1.1, lowpass: 3200, pan: -0.2 },
    drums: false,
  },
  // Airy pads and sparse notes for calm explanations.
  calm: {
    bpm: 68,
    bars: 8,
    seed: 29,
    chords: [
      [53, 57, 60, 64],
      [48, 52, 55, 59],
      [50, 53, 57, 60],
      [45, 48, 52, 55],
    ],
    pad: { wave: 'sine', amp: 0.065, attack: 0.9, release: 1.1, lowpass: 1200, harmonic: 0.22 },
    bass: { pattern: 'half', amp: 0.14, wave: 'sine', lowpass: 240 },
    pluck: { pattern: [1, 5, 9, 13], tones: [2, 1, 3, 2], octave: 12, wave: 'sine', amp: 0.085, attack: 0.01, decay: 0.6, sustain: 0.05, release: 1.0, lowpass: 4200, harmonic: 0.18, pan: 0 },
    drums: false,
  },
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-music-'));
for (const [name, def] of Object.entries(TRACKS)) {
  console.log(`Rendering ${name}…`);
  const { L, R, n, duration } = buildTrack(def);
  const raw = path.join(tmp, `${name}.f32`);
  const buf = Buffer.allocUnsafe(n * 2 * 4);
  let off = 0;
  for (let i = 0; i < n; i++) {
    buf.writeFloatLE(L[i], off);
    buf.writeFloatLE(R[i], off + 4);
    off += 8;
  }
  fs.writeFileSync(raw, buf);
  const out = path.join(outDir, `${name}.mp3`);
  execFileSync(
    ffmpeg,
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'f32le',
      '-ar',
      String(SR),
      '-ac',
      '2',
      '-i',
      raw,
      '-t',
      duration.toFixed(3),
      '-codec:a',
      'libmp3lame',
      '-b:a',
      '160k',
      out,
    ],
    { stdio: 'inherit' },
  );
  console.log(`  -> ${path.relative(root, out)} (${(fs.statSync(out).size / 1024).toFixed(0)} KB, ${duration.toFixed(1)} s)`);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log('Done.');
