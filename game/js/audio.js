// Kampung Cup — tiny synthesized sound effects (WebAudio, no assets).
// Every sound is built from oscillators / filtered noise at play time,
// so the game needs no audio files and no network.

let ctx = null;
let muted = false;

function ac() {
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      ctx = null;
    }
  }
  if (ctx && ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function unlockAudio() {
  ac();
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
  const c = ac();
  if (!c || muted) return;
  const t0 = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo !== null) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function noise(dur, vol = 0.2, freq = 1200, delay = 0) {
  const c = ac();
  if (!c || muted) return;
  const t0 = c.currentTime + delay;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 0.8;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(c.destination);
  src.start(t0);
}

export const sfx = {
  kick(power = 0.5) {
    noise(0.09, 0.1 + power * 0.16, 300 + power * 300);
    tone(150 + power * 60, 0.09, 'triangle', 0.12, 60);
  },
  pass() {
    tone(420, 0.07, 'triangle', 0.1, 300);
  },
  bounce() {
    tone(180, 0.06, 'sine', 0.08, 90);
  },
  whistle(times = 1) {
    for (let i = 0; i < times; i++) tone(2350, 0.28, 'square', 0.05, 2100, i * 0.34);
  },
  fullTime() {
    tone(2350, 0.3, 'square', 0.05, 2100, 0);
    tone(2350, 0.3, 'square', 0.05, 2100, 0.36);
    tone(2350, 0.75, 'square', 0.06, 2000, 0.72);
  },
  goal() {
    // crowd swell + little celebration arpeggio
    noise(1.4, 0.22, 900);
    noise(1.1, 0.14, 2400, 0.1);
    tone(523, 0.16, 'triangle', 0.14, null, 0.05);
    tone(659, 0.16, 'triangle', 0.14, null, 0.2);
    tone(784, 0.3, 'triangle', 0.16, null, 0.35);
  },
  foul() {
    tone(2350, 0.18, 'square', 0.05, 2200);
    tone(300, 0.22, 'sawtooth', 0.06, 160, 0.05);
  },
  click() {
    tone(700, 0.05, 'triangle', 0.08, 500);
  },
};
