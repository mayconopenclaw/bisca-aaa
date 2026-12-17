/* Extra viewport captures + DOM measurements for visual audit. usage: node tests/shots-extra.js dist/bisca-r3b.html r3b */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const FILE = path.resolve(process.argv[2]);
const TAG = process.argv[3] || 'r3b';
const OUT = path.join(__dirname, '..', 'reviews', TAG);
fs.mkdirSync(OUT, { recursive: true });

const VPS = [
  { name: '1280x720', w: 1280, h: 720 },
  { name: '1280x800', w: 1280, h: 800 },
  { name: '1440x810', w: 1440, h: 810 },
  { name: '390x844', w: 390, h: 844, mobile: true },
  { name: '360x740', w: 360, h: 740, mobile: true },
  { name: '768x1024', w: 768, h: 1024, touch: true },
  { name: '844x390', w: 844, h: 390, mobile: true, land: true }
];

const MEASURE = `(() => {
  const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom), disp: cs.display, vis: cs.visibility, op: cs.opacity }; };
  const root = document.documentElement;
  const vw = window.innerWidth, vh = window.innerHeight;
  const sels = ['.topbar', '.scoreboard', '.seat-opp', '.table-center', '.trick-zone', '.deck-zone', '.seat-player', '.player-bar', '.player-hand', '#btn-swap', '.modal-card', '.modal-scroll'];
  const rects = {}; sels.forEach(s => { const q = r(s); if (q && q.disp !== 'none') rects[s] = q; });
  const cards = Array.from(document.querySelectorAll('#player-hand .hand-card')).map(e => { const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) }; });
  const oppCards = Array.from(document.querySelectorAll('#opp-hand .card')).map(e => { const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) }; });
  const modal = document.querySelector('#modal-root:not([hidden]) .modal-card');
  let modalInfo = null;
  if (modal) { const mb = modal.getBoundingClientRect(); const sc = document.querySelector('#modal-scroll'); const t = document.querySelector('#modal-title'); const cl = document.querySelector('#modal-close');
    let titleRects = []; if (t) { const rg = document.createRange(); rg.selectNodeContents(t); titleRects = Array.from(rg.getClientRects()).map(x => ({ x: Math.round(x.x), y: Math.round(x.y), right: Math.round(x.right), bottom: Math.round(x.bottom) })); }
    const clb = cl ? cl.getBoundingClientRect() : null;
    const overlapClose = clb && titleRects.some(tr => !(tr.right < clb.left || tr.x > clb.right || tr.bottom < clb.top || tr.y > clb.bottom));
    modalInfo = { x: Math.round(mb.x), y: Math.round(mb.y), w: Math.round(mb.width), h: Math.round(mb.height), right: Math.round(mb.right), bottom: Math.round(mb.bottom), scrollH: sc ? sc.scrollHeight : 0, clientH: sc ? sc.clientHeight : 0, scrollW: sc ? sc.scrollWidth : 0, clientW: sc ? sc.clientWidth : 0, canScroll: modal.classList.contains('can-scroll'), overlapClose: !!overlapClose, fadeOp: getComputedStyle(document.querySelector('.modal-fade')).opacity };
  }
  // clipped text nodes (nonzero text, overflow hidden / scroll wider than client)
  const clipped = [];
  document.querySelectorAll('#screen-menu *, #screen-game *, #modal-body *').forEach(e => {
    if (e.children.length && !e.matches('.btn, .score-pts, .card, .hand-card, .q-row, .q-side, .stat, .val, .seg-btn, .brand, .seat-name, .turn-pill, .trick-prompt')) return;
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const txt = (e.textContent || '').trim();
    if (!txt) return;
    if (e.scrollWidth > e.clientWidth + 1 && cs.overflowX !== 'visible') clipped.push({ cls: e.className, id: e.id, t: txt.slice(0, 30), sw: e.scrollWidth, cw: e.clientWidth });
    if (e.scrollHeight > e.clientHeight + 2 && (cs.overflowY === 'hidden' || cs.overflowY === 'clip')) clipped.push({ cls: e.className, id: e.id, t: txt.slice(0, 30), sh: e.scrollHeight, ch: e.clientHeight });
  });
  const outside = [];
  document.querySelectorAll('#screen-menu *, #screen-game *').forEach(e => {
    const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return;
    if (e.closest('.bg-felt, .table-ring, .trick-mark, .float-layer, .sr-only, .opp-hand, #modal-root')) return;
    if (e.matches('.card, .card *')) return;
    const b = e.getBoundingClientRect();
    if (b.width < 2 || b.height < 2) return;
    if (b.left < -1 || b.top < -1 || b.right > vw + 1 || b.bottom > vh + 1) {
      if (e.closest('.player-hand') || e.closest('.opp-hand')) return;
      outside.push({ tag: e.tagName, cls: (e.className && e.className.toString().slice(0, 40)), id: e.id, l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), t0: (e.textContent || '').trim().slice(0, 24) });
    }
  });
  return { vw, vh, overflowX: root.scrollWidth - vw, overflowY: root.scrollHeight - vh, rects, cards, oppCards, modalInfo, clipped: clipped.slice(0, 8), outside: outside.slice(0, 8) };
})()`;

(async () => {
  const browser = await chromium.launch();
  const report = {};
  const logs = [];
  for (const vp of VPS) {
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: vp.mobile ? 2 : 1, hasTouch: !!vp.touch || !!vp.mobile, isMobile: !!vp.mobile });
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error') logs.push(vp.name + ' console: ' + m.text()); });
    page.on('pageerror', e => logs.push(vp.name + ' pageerror: ' + e.message));
    const shot = async (name) => { await page.screenshot({ path: path.join(OUT, name + '.png') }); };
    const meas = async () => await page.evaluate(MEASURE);
    const R = {};
    await page.goto('file://' + FILE);
    await page.waitForTimeout(650);
    R.menu = await meas();
    await shot('vp-' + vp.name + '-menu');
    await page.click('#btn-rules');
    await page.waitForTimeout(350);
    R.rules = await meas();
    await shot('vp-' + vp.name + '-rules');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    await page.evaluate(() => BISCA_TEST.start({ seed: 20261216, difficulty: 'medio' }));
    await page.waitForTimeout(850);
    R.game = await meas();
    await shot('vp-' + vp.name + '-game');
    const idx = await page.evaluate(() => BISCA_TEST.engine.legalMoves(BISCA_TEST.state(), 0)[0]);
    await page.evaluate(i => BISCA_TEST.play(i), idx);
    await page.waitForTimeout(800);
    R.trick = await meas();
    await shot('vp-' + vp.name + '-trick');
    await page.waitForTimeout(1700);
    // swap state
    await page.evaluate(() => {
      const E = BISCA_TEST.engine;
      const C = id => { const p = id.split('|'); return { id, r: p[0], s: p[1] }; };
      const hand = [C('2|copas'), C('A|ouros'), C('3|paus')];
      const ai = [C('5|espadas'), C('6|paus'), C('4|paus')];
      const used = hand.concat(ai).map(c => c.id).concat(['7|copas']);
      const st = E.createMatch({ seed: 91 });
      st.hands = [hand, ai];
      st.deck = [C('7|copas')].concat(E.ALL.filter(c => used.indexOf(c.id) < 0).map(c => ({ id: c.id, r: c.r, s: c.s })));
      st.vira = st.deck[0]; st.trump = 'copas'; st.turn = 0; st.leader = 0; st.trick = [];
      st.phase = 'play'; st.points = [0, 0]; st.seen = []; st.dealNo = 1; st.quedas = [0, 0];
      BISCA_TEST.speed(1); BISCA_TEST.loadState(st);
    });
    await page.waitForTimeout(450);
    R.swap = await meas();
    await shot('vp-' + vp.name + '-swap');
    // deal modal
    await page.evaluate(() => BISCA_TEST.showMatchModal());
    await page.waitForTimeout(300);
    R.matchWin = await meas();
    await shot('vp-' + vp.name + '-match-win');
    await ctx.close();
    report[vp.name] = R;
  }
  fs.writeFileSync(path.join(__dirname, '..', 'reviews', TAG, 'measures.json'), JSON.stringify(report, null, 1));
  console.log('extra shots ok', Object.keys(report).join(','), 'logs', logs.length);
  if (logs.length) console.error(logs.join('\n'));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
