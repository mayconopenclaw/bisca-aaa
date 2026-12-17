/* Visual gallery for Bisca. usage: NODE_PATH=$(npm root -g) node tests/shots.js dist/bisca-v1.html r0 */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const FILE = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'bisca-v1.html'));
const TAG = process.argv[3] || 'shots';
const OUT = path.join(__dirname, '..', 'reviews', TAG);
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const logs = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', function (m) { if (m.type() === 'error') logs.push('console: ' + m.text()); });
  page.on('pageerror', function (e) { logs.push('pageerror: ' + e.message); });
  const shot = async function (name, p) { await (p || page).screenshot({ path: path.join(OUT, name + '.png') }); console.log('shot', name); };

  await page.goto('file://' + FILE);
  await page.waitForTimeout(700);
  await shot('01-menu-desktop');

  await page.click('#btn-rules');
  await page.waitForTimeout(400);
  await shot('02-rules-desktop');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  await page.click('#btn-stats');
  await page.waitForTimeout(300);
  await shot('03-stats-desktop');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // fresh match (fixed seed, normal speed)
  await page.evaluate(function () { BISCA_TEST.start({ seed: 20261216, difficulty: 'medio' }); });
  await page.waitForTimeout(900);
  await shot('04-game-start');

  // one trick: fire the play without awaiting the flow, catch reveal and winner
  const idx = await page.evaluate(function () { const s = BISCA_TEST.state(); return BISCA_TEST.engine.legalMoves(s, 0)[0]; });
  await page.evaluate(function (i) { BISCA_TEST.play(i); }, idx);
  await page.waitForTimeout(760);
  await shot('05-game-reveal');
  await page.waitForTimeout(450);
  await shot('06-game-winner');
  await page.waitForTimeout(1700);
  await shot('07-game-next-trick');

  // forced swap state
  await page.evaluate(function () {
    const E = BISCA_TEST.engine;
    const C = function (id) { const p = id.split('|'); return { id: id, r: p[0], s: p[1] }; };
    const hand = [C('2|copas'), C('A|ouros'), C('3|paus')];
    const ai = [C('5|espadas'), C('6|paus'), C('4|paus')];
    const used = hand.concat(ai).map(function (c) { return c.id; }).concat(['7|copas']);
    const st = E.createMatch({ seed: 91 });
    st.hands = [hand, ai];
    st.deck = [C('7|copas')].concat(E.ALL.filter(function (c) { return used.indexOf(c.id) < 0; }).map(function (c) { return { id: c.id, r: c.r, s: c.s }; }));
    st.vira = st.deck[0]; st.trump = 'copas'; st.turn = 0; st.leader = 0; st.trick = [];
    st.phase = 'play'; st.points = [0, 0]; st.seen = []; st.dealNo = 1; st.quedas = [0, 0];
    BISCA_TEST.speed(1);
    BISCA_TEST.loadState(st);
  });
  await page.waitForTimeout(500);
  await shot('08-game-swap');

  // play out a deal quickly, show deal modal
  await page.evaluate(function () { BISCA_TEST.speed(0.02); });
  for (let i = 0; i < 400; i++) {
    const d = await page.evaluate(function () {
      const s = BISCA_TEST.state(); const dom = BISCA_TEST.dom();
      return { phase: s.phase, turn: s.turn, modal: dom.modalOpen, title: dom.modalTitle };
    });
    if (d.modal) break;
    if (d.phase === 'play' && d.turn === 0) {
      const j = await page.evaluate(function () { return BISCA_TEST.engine.legalMoves(BISCA_TEST.state(), 0)[0]; });
      await page.evaluate(function (k) { return BISCA_TEST.play(k); }, j);
    } else {
      await page.waitForTimeout(25);
    }
  }
  await page.evaluate(function () { BISCA_TEST.speed(1); });
  await page.waitForTimeout(350);
  await shot('09-modal-deal');

  // force match ending modal (player reaches 3 quedas)
  await page.evaluate(function () {
    const E = BISCA_TEST.engine;
    const C = function (id) { const p = id.split('|'); return { id: id, r: p[0], s: p[1] }; };
    const st = E.createMatch({ seed: 7 });
    st.hands = [[C('A|espadas')], []];
    st.trick = [{ by: 1, card: C('3|copas') }]; st.leader = 1; st.turn = 0;
    st.deck = []; st.vira = null; st.trump = 'copas'; st.points = [80, 20];
    st.quedas = [2, 0]; st.dealNo = 5; st.phase = 'play'; st.seen = ['3|copas'];
    st.tricksInDeal = 0; st.history = [];
    BISCA_TEST.loadState(st);
  });
  await page.waitForTimeout(400);
  await page.evaluate(function () { BISCA_TEST.speed(0.25); return BISCA_TEST.play(0); });
  await page.waitForTimeout(1700);
  await shot('10-modal-match');

  // deal animation mid-flight (play again starts a fresh deal)
  await page.click('#modal-body [data-action="play-again"]');
  await page.waitForTimeout(190);
  await shot('10b-deal-animation');
  await page.waitForTimeout(900);

  // celebration burst: force a win and catch the first moments of the result modal
  await page.evaluate(function () {
    const E = BISCA_TEST.engine;
    const C = function (id) { const p = id.split('|'); return { id: id, r: p[0], s: p[1] }; };
    const st = E.createMatch({ seed: 7 });
    st.hands = [[C('A|espadas')], []];
    st.trick = [{ by: 1, card: C('3|copas') }]; st.leader = 1; st.turn = 0;
    st.deck = []; st.vira = null; st.trump = 'copas'; st.points = [80, 20];
    st.quedas = [2, 0]; st.dealNo = 5; st.phase = 'play'; st.seen = ['3|copas'];
    st.tricksInDeal = 0; st.history = [];
    BISCA_TEST.loadState(st);
  });
  await page.waitForTimeout(400);
  await page.evaluate(function () { BISCA_TEST.speed(0.25); return BISCA_TEST.play(0); });
  await page.waitForFunction(function () { const d = BISCA_TEST.dom(); return d.modalOpen && d.modalTitle === 'Vitória'; }, null, { timeout: 6000 });
  await page.waitForTimeout(420);
  await shot('10c-celebration');
  await page.waitForTimeout(2300);
  await shot('10d-match-settled');

  await page.close();

  // mobile
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const mp = await ctx.newPage();
  mp.on('console', function (m) { if (m.type() === 'error') logs.push('mobile console: ' + m.text()); });
  mp.on('pageerror', function (e) { logs.push('mobile pageerror: ' + e.message); });
  await mp.goto('file://' + FILE);
  await mp.waitForTimeout(700);
  await shot('11-menu-mobile', mp);
  await mp.click('#btn-rules');
  await mp.waitForTimeout(350);
  await shot('12-rules-mobile', mp);
  await mp.keyboard.press('Escape');
  await mp.waitForTimeout(200);
  await mp.evaluate(function () { BISCA_TEST.start({ seed: 20261216, difficulty: 'medio' }); });
  await mp.waitForTimeout(900);
  await shot('13-game-mobile', mp);
  const midx = await mp.evaluate(function () { return BISCA_TEST.engine.legalMoves(BISCA_TEST.state(), 0)[0]; });
  await mp.evaluate(function (i) { BISCA_TEST.play(i); }, midx);
  await mp.waitForTimeout(820);
  await shot('14-game-mobile-trick', mp);
  await mp.waitForTimeout(1700);
  await shot('15-game-mobile-next', mp);
  await ctx.close();

  await browser.close();
  if (logs.length) { console.error('LOGS:\n' + logs.join('\n')); process.exitCode = 1; }
  else console.log('shots ok ->', OUT);
})().catch(function (e) { console.error(e); process.exit(1); });
