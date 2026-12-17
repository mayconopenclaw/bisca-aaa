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
    rele: function () {
      [783.99, 987.77, 1174.66, 1567.98].forEach(function (f, i) {
        tone({ freq: f, dur: 0.24, type: 'triangle', gain: 0.055, delay: i * 0.06 });
      });
      tone({ freq: 392, dur: 0.42, type: 'sine', gain: 0.045, delay: 0.02 });
      noise({ dur: 0.42, gain: 0.032, freq: 6200, type: 'highpass', delay: 0.06 });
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

  /* ---------- background music: embedded lounge loop (window.BISCA_BGM) ---------- */
  const MUSIC_VOLUME = 0.42;
  let bgEl = null, bgStarted = false, bgFade = 0, bgPauseTimer = 0;

  function bg() {
    if (bgEl) return bgEl;
    if (typeof document === 'undefined' || !root.BISCA_BGM) return null;
    const el = document.getElementById('bg-music');
    if (!el) return null;
    el.loop = true;
    el.preload = 'auto';
    if (!el.getAttribute('src')) el.src = root.BISCA_BGM;
    try { el.volume = 0; } catch (e) { /* ignore */ }
    bgEl = el;
    return bgEl;
  }

  function fadeBg(to, ms) {
    const el = bg(); if (!el) return;
    if (bgFade) { clearInterval(bgFade); bgFade = 0; }
    const from = el.volume;
    try { el.volume = Math.max(0, Math.min(1, from)); } catch (e) {}
    if (!ms) { try { el.volume = to; } catch (e) {} return; }
    const t0 = Date.now();
    bgFade = setInterval(function () {
      const k = Math.min(1, (Date.now() - t0) / ms);
      try { el.volume = Math.max(0, Math.min(1, from + (to - from) * k)); } catch (e) {}
      if (k >= 1) { clearInterval(bgFade); bgFade = 0; }
    }, 40);
  }

  function startMusic() {
    const el = bg(); if (!el || muted) return false;
    if (bgPauseTimer) { clearTimeout(bgPauseTimer); bgPauseTimer = 0; }
    bgStarted = true;
    if (el.paused) {
      const p = el.play();
      if (p && p.catch) p.catch(function () { /* autoplay blocked until a gesture */ });
      fadeBg(MUSIC_VOLUME, el.currentTime > 0.05 ? 900 : 2200);
    } else if (el.volume < MUSIC_VOLUME) {
      fadeBg(MUSIC_VOLUME, 900);
    }
    return true;
  }

  function pauseMusic() {
    const el = bg(); if (!el) return;
    if (bgPauseTimer) { clearTimeout(bgPauseTimer); bgPauseTimer = 0; }
    if (el.paused) { fadeBg(0, 0); return; }
    fadeBg(0, 260);
    bgPauseTimer = setTimeout(function () {
      bgPauseTimer = 0;
      if (muted && el && !el.paused) { try { el.pause(); } catch (e) {} }
    }, 320);
  }

  root.BiscaAudio = {
    play: function (name) { const f = SFX[name]; if (f) f(); },
    unlock: function () { ac(); },
    setMuted: function (m) {
      muted = !!m;
      if (muted) {
        if (ctx) { try { master.gain.value = 0; } catch (e) {} }
        pauseMusic();
      } else {
        if (ctx) { try { master.gain.value = 0.55; } catch (e) {} }
        if (bgStarted) startMusic();
      }
    },
    isMuted: function () { return muted; },
    startMusic: startMusic,
    pauseMusic: pauseMusic,
    MUSIC_VOLUME: MUSIC_VOLUME,
    bgmState: function () {
      const el = bg();
      if (!el) return null;
      return {
        started: bgStarted, paused: el.paused, currentTime: el.currentTime,
        volume: el.volume, loop: el.loop, hasSrc: !!el.getAttribute('src')
      };
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
