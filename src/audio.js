/* BISCA AUDIO — procedural WebAudio SFX (no assets). window.BiscaAudio */
(function (root) {
  'use strict';
  let ctx = null, master = null, muted = false;

  function ac() {
    if (muted) return null;
    try {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.55;
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch (e) { return null; }
  }

  function tone(o) {
    const c = ac(); if (!c) return;
    try {
      const t0 = c.currentTime + (o.delay || 0);
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.freq, t0);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + (o.dur || 0.15));
      const peak = o.gain == null ? 0.08 : o.gain;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(peak, t0 + (o.attack || 0.008));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.dur || 0.15));
      osc.connect(g); g.connect(master);
      osc.start(t0); osc.stop(t0 + (o.dur || 0.15) + 0.03);
    } catch (e) { /* silent */ }
  }

  function noise(o) {
    const c = ac(); if (!c) return;
    try {
      const t0 = c.currentTime + (o.delay || 0);
      const dur = o.dur || 0.12;
      const len = Math.max(1, Math.floor(c.sampleRate * dur));
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, o.decay || 2);
      const src = c.createBufferSource(); src.buffer = buf;
      const f = c.createBiquadFilter();
      f.type = o.type || 'bandpass';
      f.frequency.setValueAtTime(o.freq || 2200, t0);
      if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(60, o.to), t0 + dur);
      f.Q.value = o.q || 0.8;
      const g = c.createGain();
      g.gain.setValueAtTime(o.gain == null ? 0.12 : o.gain, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t0); src.stop(t0 + dur + 0.02);
    } catch (e) { /* silent */ }
  }

  const SFX = {
    click: function () { tone({ freq: 720, to: 520, dur: 0.05, type: 'triangle', gain: 0.045 }); },
    deal: function () {
      noise({ dur: 0.1, gain: 0.09, freq: 1400, to: 3200, type: 'bandpass' });
      tone({ freq: 180, to: 120, dur: 0.08, type: 'sine', gain: 0.06, delay: 0.03 });
    },
    play: function () {
      noise({ dur: 0.075, gain: 0.13, freq: 2600, to: 1200, type: 'bandpass', decay: 2.6 });
      tone({ freq: 150, to: 95, dur: 0.07, type: 'sine', gain: 0.07 });
    },
    ai: function () {
      noise({ dur: 0.08, gain: 0.09, freq: 1700, to: 900, type: 'bandpass', decay: 2.4 });
      tone({ freq: 130, to: 85, dur: 0.07, type: 'sine', gain: 0.055 });
    },
    trick: function () {
      noise({ dur: 0.06, gain: 0.05, freq: 3200, to: 1800 });
      tone({ freq: 520, dur: 0.06, type: 'sine', gain: 0.03, delay: 0.02 });
    },
    win: function () {
      tone({ freq: 523.25, dur: 0.16, type: 'triangle', gain: 0.07 });
      tone({ freq: 659.25, dur: 0.2, type: 'triangle', gain: 0.06, delay: 0.07 });
      tone({ freq: 783.99, dur: 0.28, type: 'sine', gain: 0.055, delay: 0.14 });
    },
    lose: function () {
      tone({ freq: 293.66, dur: 0.2, type: 'sine', gain: 0.055 });
      tone({ freq: 220, dur: 0.3, type: 'sine', gain: 0.05, delay: 0.1 });
    },
    swap: function () {
      noise({ dur: 0.09, gain: 0.08, freq: 1800, to: 4200 });
      tone({ freq: 440, to: 880, dur: 0.12, type: 'triangle', gain: 0.05 });
    },
    error: function () {
      tone({ freq: 180, to: 130, dur: 0.14, type: 'square', gain: 0.03 });
    },
    dealEnd: function () {
      tone({ freq: 392, dur: 0.18, type: 'triangle', gain: 0.06 });
      tone({ freq: 523.25, dur: 0.24, type: 'triangle', gain: 0.055, delay: 0.1 });
    },
    matchWin: function () {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach(function (f, i) { tone({ freq: f, dur: 0.34, type: 'triangle', gain: 0.075, delay: i * 0.11 }); });
      tone({ freq: 261.63, dur: 0.7, type: 'sine', gain: 0.06, delay: 0.05 });
      noise({ dur: 0.5, gain: 0.035, freq: 5200, type: 'highpass', delay: 0.3 });
    },
    matchLose: function () {
      [392, 349.23, 293.66, 261.63].forEach(function (f, i) { tone({ freq: f, dur: 0.3, type: 'sine', gain: 0.06, delay: i * 0.13 }); });
    }
  };

  root.BiscaAudio = {
    play: function (name) { const f = SFX[name]; if (f) f(); },
    unlock: function () { ac(); },
    setMuted: function (m) { muted = !!m; if (muted && ctx) { try { master.gain.value = 0; } catch (e) {} } else if (ctx) { try { master.gain.value = 0.55; } catch (e) {} } },
    isMuted: function () { return muted; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
