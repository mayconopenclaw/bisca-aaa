/* Playwright tests for the embedded background music (v6).
   usage: NODE_PATH=$(npm root -g) node tests/music.js [dist/bisca-v6.html] [tag] */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');

const FILE = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'bisca-v6.html'));
const TAG = process.argv[3] || 'music';
const errors = [];
let checks = 0;

function ok(cond, msg) { assert.ok(cond, msg); checks++; }

async function waitUntil(page, fn, arg, timeout) {
  const start = Date.now();
  while (Date.now() - start < (timeout || 5000)) {
    if (await page.evaluate(fn, arg)) return true;
    await page.waitForTimeout(40);
  }
  return false;
}

(async function () {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const reqs = [];
    page.on('console', function (m) { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    page.on('pageerror', function (e) { errors.push('pageerror: ' + e.message); });
    page.on('request', function (r) {
      const u = r.url();
      reqs.push(u);
      if (!u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')) errors.push('external request: ' + u);
    });

    await page.goto('file://' + FILE);
    await page.waitForTimeout(300);

    /* ---- static: audio embedded, element prepared, nothing playing yet ---- */
    const init = await page.evaluate(function () {
      const el = document.getElementById('bg-music');
      const a = BISCA_TEST.bgm();
      return {
        bgmType: typeof window.BISCA_BGM,
        bgmPrefix: (window.BISCA_BGM || '').slice(0, 23),
        bgmLen: (window.BISCA_BGM || '').length,
        el: !!el,
        loop: el ? el.loop : null,
        ariaHidden: el ? el.getAttribute('aria-hidden') : null,
        paused: el ? el.paused : null,
        state: a,
        ox: document.documentElement.scrollWidth - window.innerWidth
      };
    });
    ok(init.bgmType === 'string' && init.bgmPrefix === 'data:audio/mpeg;base64,' && init.bgmLen > 1000000,
      'embedded music: BISCA_BGM is an embedded MP3 data URI (>1 MB base64)');
    ok(init.el && init.loop === true && init.ariaHidden === 'true', 'embedded music: <audio id="bg-music"> exists, loops and is aria-hidden');
    ok(init.paused === true && init.state && init.state.started === false && init.state.hasSrc === true,
      'embedded music: loaded but not started before any user gesture');
    ok(init.state && init.state.volume === 0, 'embedded music: starts silent (fade-in from volume 0)');
    ok(init.ox <= 0, 'embedded music: element adds no horizontal overflow');

    /* ---- first gesture starts playback (autoplay policy satisfied by the click) ---- */
    await page.click('#btn-rules');
    await page.waitForTimeout(500);
    let s = await page.evaluate(function () {
      const el = document.getElementById('bg-music');
      return { st: BISCA_TEST.bgm(), dur: el.duration, t: el.currentTime, rs: el.readyState, src: el.src.slice(0, 23) };
    });
    ok(s.st.started === true && s.st.paused === false, 'first gesture: music starts playing');
    ok(s.src === 'data:audio/mpeg;base64,', 'embedded music: audio element plays from the embedded data URI');
    ok(isFinite(s.dur) && s.dur > 60 && s.dur < 75, 'embedded music: decoded loop duration ~67.8s (got ' + s.dur + ')');
    ok(s.st.loop === true, 'embedded music: loop enabled');
    ok(s.t > 0.1, 'embedded music: playhead advances');
    ok(await waitUntil(page, function () { return BISCA_TEST.bgm().volume >= 0.4; }, null, 3500),
      'embedded music: volume fades in to the configured background level (~0.42)');

    /* ---- loop wraps near the end without stopping ---- */
    await page.evaluate(function () {
      const el = document.getElementById('bg-music');
      el.currentTime = el.duration - 1.0;
    });
    await page.waitForTimeout(2300);
    const lp = await page.evaluate(function () {
      const el = document.getElementById('bg-music');
      return { t: el.currentTime, paused: el.paused, ended: el.ended };
    });
    ok(lp.paused === false && lp.ended === false && lp.t < 3,
      'loop: playback wraps from the end back to the start without stopping (t=' + lp.t.toFixed(2) + ')');

    /* ---- mute pauses music and silences it; unmute resumes from the same point ---- */
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    const before = await page.evaluate(function () { return BISCA_TEST.bgm().currentTime; });
    await page.click('#btn-sound-menu');
    ok(await waitUntil(page, function () { return document.getElementById('bg-music').paused === true; }, null, 2000),
      'mute: music pauses when sound is turned off');
    const muted = await page.evaluate(function () {
      return { a: BISCA_TEST.bgm(), prefs: JSON.parse(localStorage.getItem('bisca.prefs.v1') || '{}'), label: document.getElementById('btn-sound-menu').getAttribute('aria-label') };
    });
    ok(muted.a.volume === 0 && muted.prefs.muted === true && muted.label === 'Ativar som',
      'mute: volume drops to 0, pref persisted, button label updated');

    await page.click('#btn-sound-menu');
    ok(await waitUntil(page, function () { const a = BISCA_TEST.bgm(); return a.paused === false && a.volume > 0.05; }, null, 2000),
      'unmute: music resumes playing');
    const resumed = await page.evaluate(function () { return BISCA_TEST.bgm(); });
    ok(resumed.currentTime >= before - 0.2 && resumed.currentTime < before + 3,
      'unmute: playback resumes from where it paused (no restart)');
    ok(await waitUntil(page, function () { return BISCA_TEST.bgm().volume >= 0.4; }, null, 2500),
      'unmute: volume fades back to background level');

    /* ---- persisted mute: a reload with muted=true does not start music on first gesture ---- */
    await page.evaluate(function () { localStorage.setItem('bisca.prefs.v1', JSON.stringify({ muted: true, difficulty: 'medio', cardStyle: 'classico' })); });
    await page.reload();
    await page.waitForTimeout(300);
    await page.click('#btn-stats');
    await page.waitForTimeout(500);
    const pm = await page.evaluate(function () {
      const el = document.getElementById('bg-music');
      return { st: BISCA_TEST.bgm(), paused: el.paused, label: document.getElementById('btn-sound-menu').getAttribute('aria-label') };
    });
    ok(pm.st.started === false && pm.paused === true && pm.label === 'Ativar som',
      'persisted mute: music stays off after reload even after a click');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    await page.click('#btn-sound-menu');
    ok(await waitUntil(page, function () { return BISCA_TEST.bgm().paused === false; }, null, 2000),
      'persisted mute: turning sound on starts the music');
    await page.waitForTimeout(2500);
    const fin = await page.evaluate(function () { return { v: BISCA_TEST.bgm().volume, t: BISCA_TEST.bgm().currentTime }; });
    ok(fin.v >= 0.4 && fin.t > 1, 'persisted mute: fades in and advances once enabled');

    ok(reqs.every(function (u) { return u.startsWith('file:') || u.startsWith('data:') || u.startsWith('blob:'); }),
      'no network requests: music comes from the embedded data URI');
    ok(errors.length === 0, 'no console/page errors or external requests:\n' + errors.join('\n'));
  } finally {
    await browser.close();
  }
  console.log('\nPASS  ' + checks + ' checks · ' + TAG + ' · ' + path.basename(FILE));
})().catch(function (err) {
  console.error('\nFAILED after ' + checks + ' checks:', err && err.stack || err);
  if (errors.length) console.error('Collected errors:\n' + errors.join('\n'));
  process.exit(1);
});
