/* Playwright UI tests for Bisca. usage: NODE_PATH=$(npm root -g) node tests/play.js [dist/bisca-v1.html] [tag] */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

const FILE = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'bisca-v1.html'));
const TAG = process.argv[3] || 'play';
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

async function newPage(browser, viewport) {
  const page = await browser.newPage({ viewport: viewport || { width: 1280, height: 800 } });
  page.on('console', function (m) { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', function (e) { errors.push('pageerror: ' + e.message); });
  const reqs = [];
  page.on('request', function (r) {
    const u = r.url();
    reqs.push(u);
    if (!u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')) errors.push('external request: ' + u);
  });
  return { page, reqs };
}

async function fullMatch(page) {
  let steps = 0;
  for (;;) {
    if (++steps > 900) throw new Error('fullMatch: step guard');
    const snap = await page.evaluate(function () {
      const s = BISCA_TEST.state(); const d = BISCA_TEST.dom();
      return { phase: s && s.phase, turn: s && s.turn, modalOpen: d.modalOpen, modalTitle: d.modalTitle, busy: d.busy };
    });
    if (snap.modalOpen) {
      if (snap.modalTitle === 'Vitória' || snap.modalTitle === 'Derrota') return snap;
      const next = await page.$('#modal-body [data-action="next-deal"]');
      if (next) { await next.click(); } else { /* unclosable unknown modal */ }
      await page.waitForTimeout(80);
      continue;
    }
    if (snap.phase === 'play' && snap.turn === 0) {
      const idx = await page.evaluate(function () {
        const s = BISCA_TEST.state();
        return BISCA_TEST.engine.legalMoves(s, 0)[0];
      });
      await page.evaluate(function (i) { return BISCA_TEST.play(i); }, idx);
      continue;
    }
    if (snap.phase === 'dealEnd' && !snap.modalOpen) {
      // modal should have appeared; give it a tick
      await page.waitForTimeout(150);
      continue;
    }
    await page.waitForTimeout(40);
  }
}

(async () => {
  /* ---- static deliverable checks ---- */
  const html = fs.readFileSync(FILE, 'utf8');
  ok(!/https?:\/\//.test(html), 'no http(s) URLs in the built file');
  ok(!/<script[^>]+src=/i.test(html), 'no external scripts');
  ok(!/<link[^>]+href=/i.test(html), 'no external stylesheets/fonts');
  ok(/id="player-hand"/.test(html) && /BISCA_TEST/.test(html), 'single-file content present');

  const browser = await chromium.launch();
  try {
    /* ================= desktop full match ================= */
    const { page, reqs } = await newPage(browser);
    await page.goto('file://' + FILE);
    await page.waitForTimeout(400);

    let dom = await page.evaluate(function () { return BISCA_TEST.dom(); });
    ok(dom.screen === 'menu', 'starts on menu');
    ok(await page.isVisible('#btn-play'), 'play button visible');

    // difficulty seg
    await page.click('.seg-btn[data-diff="facil"]');
    dom = await page.evaluate(function () { return BISCA_TEST.dom(); });
    ok((await page.getAttribute('.seg-btn[data-diff="facil"]', 'aria-checked')) === 'true', 'difficulty toggles');

    // rules modal
    await page.click('#btn-rules');
    await page.waitForTimeout(200);
    ok((await page.textContent('#modal-title')).trim().length > 0, 'rules modal opens');
    ok(await page.isVisible('.vals .val'), 'rules show card values');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    ok(!(await page.evaluate(function () { return BISCA_TEST.dom().modalOpen; })), 'Esc closes rules');

    // stats modal
    await page.click('#btn-stats');
    await page.waitForTimeout(150);
    ok((await page.textContent('#modal-title')).includes('Estatísticas'), 'stats modal opens');
    await page.click('#modal-body [data-action="close-modal"]');
    await page.waitForTimeout(120);

    // start match with fixed seed via UI button
    await page.click('#btn-play');
    await page.waitForTimeout(350);
    dom = await page.evaluate(function () { return BISCA_TEST.dom(); });
    ok(dom.screen === 'game', 'game screen after play');
    let st = await page.evaluate(function () { return BISCA_TEST.state(); });
    ok(st !== null && st.phase === 'play', 'match created');
    ok(st.difficulty === 'facil', 'difficulty persisted from menu');

    // normal-speed: first move by real click, verify AI replies
    const handBefore = await page.$$eval('#player-hand .hand-card', function (els) { return els.length; });
    ok(handBefore === 3, '3 cards in hand');
    const firstIdx = await page.evaluate(function () { return BISCA_TEST.engine.legalMoves(BISCA_TEST.state(), 0)[0]; });
    const cardBox = await page.locator('#player-hand .hand-card[data-idx="' + firstIdx + '"]').boundingBox();
    ok(cardBox && cardBox.width > 40 && cardBox.height > 60, 'hand card has a real box');
    await page.evaluate(function () { BISCA_TEST.speed(0.03); });
    await page.click('#player-hand .hand-card[data-idx="' + firstIdx + '"]');
    await waitUntil(page, function () {
      const s = BISCA_TEST.state(); return s.turn === 0 && s.tricksInDeal >= 1;
    }, null, 6000);
    st = await page.evaluate(function () { return BISCA_TEST.state(); });
    ok(st.tricksInDeal >= 1, 'a full trick was played (player + AI)');

    // finish the match at fast speed
    const finalSnap = await fullMatch(page);
    st = await page.evaluate(function () { return BISCA_TEST.state(); });
    ok(st.phase === 'matchEnd', 'match reached matchEnd');
    ok(st.quedas[st.winner] >= 3, 'winner has at least 3 quedas');
    ok(finalSnap.modalTitle === (st.winner === 0 ? 'Vitória' : 'Derrota'), 'result modal matches winner');
    const histSum = st.history.reduce(function (a, h) { return a + h.points[0] + h.points[1]; }, 0);
    ok(histSum === 120 * st.history.length, 'every deal accounted for 120 points');
    const stats = await page.evaluate(function () { return JSON.parse(localStorage.getItem('bisca.stats.v1') || '{}'); });
    ok((stats.w | 0) + (stats.l | 0) >= 1, 'match recorded in localStorage');

    // play again
    await page.click('#modal-body [data-action="play-again"]');
    await page.waitForTimeout(500);
    dom = await page.evaluate(function () { return BISCA_TEST.dom(); });
    st = await page.evaluate(function () { return BISCA_TEST.state(); });
    ok(!dom.modalOpen && st && st.phase === 'play' && st.dealNo === 1, 'play again starts a fresh match');

    // quit confirm via home
    await page.click('#btn-home');
    await page.waitForTimeout(200);
    ok((await page.textContent('#modal-title')).includes('Deixar a'), 'quit confirmation opens');
    await page.click('#modal-body [data-action="to-menu"]');
    await page.waitForTimeout(250);
    dom = await page.evaluate(function () { return BISCA_TEST.dom(); });
    ok(dom.screen === 'menu', 'returns to menu');

    // check no external requests happened
    ok(reqs.every(function (u) { return u.startsWith('file:') || u.startsWith('data:') || u.startsWith('blob:'); }), 'no network requests');

    /* ================= swap + illegal move (forced states) ================= */
    await page.evaluate(function () {
      const E = BISCA_TEST.engine;
      const C = function (id) { const p = id.split('|'); return { id: id, r: p[0], s: p[1] }; };
      const rest = E.ALL.filter(function (c) { return ['7|copas'].indexOf(c.id) < 0; }).map(function (c) { return { id: c.id, r: c.r, s: c.s }; });
      const st = E.createMatch({ seed: 91 });
      st.hands = [[C('2|copas'), C('A|ouros'), C('3|paus')], [C('5|espadas'), C('6|paus'), C('4|paus')]];
      st.deck = [C('7|copas')].concat(rest.filter(function (c) {
        return ['2|copas', 'A|ouros', '3|paus', '5|espadas', '6|paus', '4|paus'].indexOf(c.id) < 0;
      }));
      st.vira = st.deck[0]; st.trump = 'copas'; st.turn = 0; st.leader = 0; st.trick = [];
      st.phase = 'play'; st.points = [0, 0]; st.seen = []; st.dealNo = 1; st.quedas = [0, 0];
      BISCA_TEST.loadState(st);
    });
    await page.waitForTimeout(200);
    dom = await page.evaluate(function () { return BISCA_TEST.dom(); });
    ok(dom.swapVisible === true, 'swap button shows when holding the 2 of trumps');
    ok(await page.isVisible('#btn-swap'), 'swap button visible');
    await page.click('#btn-swap');
    await page.waitForTimeout(150);
    st = await page.evaluate(function () { return BISCA_TEST.state(); });
    ok(st.hands[0].some(function (c) { return c.id === '7|copas'; }), 'vira moved into the hand');
    ok(st.deck[0].id === '2|copas' && st.vira.id === '2|copas', '2 became the new vira');
    ok(st.trump === 'copas', 'trump suit unchanged after swap');
    dom = await page.evaluate(function () { return BISCA_TEST.dom(); });
    ok(dom.swapVisible === false, 'swap button hides after swap');

    // illegal move: must follow suit
    await page.evaluate(function () {
      const E = BISCA_TEST.engine;
      const C = function (id) { const p = id.split('|'); return { id: id, r: p[0], s: p[1] }; };
      const st = E.createMatch({ seed: 92 });
      st.hands = [[C('2|copas'), C('3|espadas'), C('4|paus')], [C('6|ouros'), C('2|paus'), C('5|paus')]];
      const used = ['2|copas', '3|espadas', '4|paus', '6|ouros', '2|paus', '5|paus', '7|copas'];
      st.deck = [C('7|copas')].concat(E.ALL.filter(function (c) { return used.indexOf(c.id) < 0 && c.id !== '7|copas'; }).map(function (c) { return { id: c.id, r: c.r, s: c.s }; }));
      st.vira = st.deck[0]; st.trump = 'copas'; st.turn = 0; st.leader = 1; st.trick = [{ by: 1, card: C('7|espadas') }];
      st.phase = 'play'; st.seen = ['7|espadas']; st.dealNo = 1;
      BISCA_TEST.loadState(st);
    });
    await page.waitForTimeout(200);
    const beforeIllegal = await page.evaluate(function () { return BISCA_TEST.state().hands[0].length; });
    const illegalOk = await page.evaluate(function () { return BISCA_TEST.play(0); });
    await page.waitForTimeout(150);
    st = await page.evaluate(function () { return BISCA_TEST.state(); });
    ok(illegalOk === false || st.hands[0].length === beforeIllegal, 'illegal off-suit play rejected');
    ok(await page.isVisible('.toast'), 'toast explains the rule');
    const legalIdx = await page.evaluate(function () {
      const s = BISCA_TEST.state(); const E = BISCA_TEST.engine;
      return E.legalMoves(s, 0).find(function (i) { return s.hands[0][i].s === 'espadas'; });
    });
    ok(typeof legalIdx === 'number', 'follow-suit card is legal');
    const beforeHand = st.hands[0].length;
    await page.evaluate(function (i) { return BISCA_TEST.play(i); }, legalIdx);
    st = await page.evaluate(function () { return BISCA_TEST.state(); });
    ok(st.hands[0].length <= beforeHand && (st.tricksInDeal >= 1 || st.trick.length === 1 || st.phase !== 'play'), 'legal card advances the game');

    /* ---- rules in the UI: swap while responding, visibility, follow-suit recomputed ---- */
    const swapState = await page.evaluate(function () {
      const E = BISCA_TEST.engine;
      const C = function (id) { const q = id.split('|'); return { id: id, r: q[0], s: q[1] }; };
      const human = [C('2|copas'), C('A|ouros')];
      const opp = [C('7|espadas'), C('3|paus')];
      const trick = [{ by: 1, card: C('6|paus') }];
      const seen = ['6|paus'];
      const used = human.concat(opp).map(function (c) { return c.id; }).concat(seen);
      const st = E.createMatch({ seed: 93 });
      st.hands = [human, opp];
      st.deck = [C('5|paus')].concat(E.ALL.filter(function (c) { return used.indexOf(c.id) < 0 && c.id !== '5|paus'; })
        .map(function (c) { return { id: c.id, r: c.r, s: c.s }; }));
      st.vira = st.deck[0]; st.trump = 'copas'; st.turn = 0; st.leader = 1; st.phase = 'play';
      st.trick = trick; st.seen = seen; st.points = [10, 11]; st.tricksInDeal = 2; st.quedas = [0, 0]; st.dealNo = 1;
      BISCA_TEST.speed(0);
      BISCA_TEST.loadState(st);
      return { vis: BISCA_TEST.dom().swapVisible, legal: E.legalMoves(BISCA_TEST.state(), 0) };
    });
    ok(swapState.vis === true && swapState.legal.length === 2, 'swap button shows while responding, human is void in the led suit');
    await page.click('#btn-swap');
    await page.waitForTimeout(150);
    const swapAfter = await page.evaluate(function () { return { st: BISCA_TEST.state(), vis: BISCA_TEST.dom().swapVisible }; });
    st = swapAfter.st;
    ok(st.hands[0].some(function (c) { return c.id === '5|paus'; }) && st.vira.id === '2|copas' && st.deck[0].id === '2|copas' &&
      st.trump === 'copas' && st.trick.length === 1 && swapAfter.vis === false,
      'UI: swap while responding moves the vira into the hand, 2 becomes the vira, trick and trump unchanged, button hides');
    const respLegacy = await page.evaluate(function () {
      const E = BISCA_TEST.engine;
      const s = BISCA_TEST.state();
      const illegal = Array.from(document.querySelectorAll('#player-hand .hand-card.illegal')).map(function (b) { return b.dataset.id; });
      const badIdx = s.hands[0].findIndex(function (c) { return c.id === 'A|ouros'; });
      return { illegal: illegal, legal: E.legalMoves(s, 0).map(function (i) { return s.hands[0][i].id; }), badIdx: badIdx };
    });
    ok(respLegacy.legal.length === 1 && respLegacy.legal[0] === '5|paus' && respLegacy.illegal.length === 1 && respLegacy.illegal[0] === 'A|ouros',
      'UI: after the swap only the received vira follows the led suit (A|ouros marked illegal)');
    const playBad = await page.evaluate(function (i) { return BISCA_TEST.playBtn(i); }, respLegacy.badIdx);
    const afterBad = await page.evaluate(function () { return { hand: BISCA_TEST.state().hands[0].length, trick: BISCA_TEST.state().trick.length, toast: !!document.querySelector('.toast') }; });
    const playGood = await page.evaluate(function () { const s = BISCA_TEST.state(); return BISCA_TEST.play(s.hands[0].findIndex(function (c) { return c.id === '5|paus'; })); });
    await page.waitForTimeout(200);
    st = await page.evaluate(function () { return BISCA_TEST.state(); });
    ok(playBad === false && afterBad.hand === 2 && afterBad.trick === 1 && afterBad.toast === true, 'UI: illegal card after the swap is refused with a toast and no state change');
    ok(playGood !== false && st.tricksInDeal === 3 && st.points[0] + st.points[1] === 21 && st.deck.length === 33 && st.vira.id === '2|copas',
      'UI: following suit with the received vira completes the trick, draws two cards and keeps the new vira at the bottom');

    await page.close();

    /* ================= mobile ================= */
    const m = await newPage(browser, { width: 390, height: 844 });
    const mp = m.page;
    await mp.goto('file://' + FILE);
    await mp.waitForTimeout(350);
    dom = await mp.evaluate(function () { return BISCA_TEST.dom(); });
    ok(dom.overflowX <= 0 && dom.overflowY <= 0, 'mobile menu: no overflow (' + dom.overflowX + ',' + dom.overflowY + ')');
    await mp.click('#btn-play');
    await mp.waitForTimeout(500);
    dom = await mp.evaluate(function () { return BISCA_TEST.dom(); });
    ok(dom.screen === 'game', 'mobile: game started');
    ok(dom.overflowX <= 0, 'mobile game: no horizontal overflow (got ' + dom.overflowX + ')');
    const boxes = await mp.evaluate(function () {
      function box(sel) { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }
      return {
        vw: window.innerWidth, vh: window.innerHeight,
        topbar: box('.topbar'), hand: box('#player-hand'), seat: box('.seat-player'),
        opp: box('#opp-hand'), trick: box('#trick-cards'), deck: box('.deck-zone'),
        top: box('.topbar'), score: box('.scoreboard')
      };
    });
    ok(boxes.score.l >= -1 && boxes.score.r <= boxes.vw + 1, 'mobile: scoreboard fits horizontally');
    ok(boxes.hand.b <= boxes.vh + 1, 'mobile: hand inside the viewport');
    ok(boxes.deck.t >= boxes.topbar.b - 1 && boxes.deck.b <= boxes.seat.t + 1, 'mobile: deck zone between topbar and hand');
    ok(boxes.deck.r <= boxes.vw + 1 && boxes.trick.l >= -1, 'mobile: table center fits');

    // play a full deal at fast speed on mobile, opening modal and next deal
    await mp.evaluate(function () { BISCA_TEST.speed(0.02); });
    for (let i = 0; i < 80; i++) {
      const d = await mp.evaluate(function () {
        const s = BISCA_TEST.state(); const dom = BISCA_TEST.dom();
        return { phase: s.phase, turn: s.turn, modal: dom.modalOpen, title: dom.modalTitle };
      });
      if (d.modal && d.phase === 'dealEnd') {
        ok((await mp.evaluate(function () { return BISCA_TEST.dom().overflowX; })) <= 0, 'mobile: deal modal no overflow-x');
        await mp.click('#modal-body [data-action="next-deal"]');
        await mp.waitForTimeout(250);
        ok(!(await mp.evaluate(function () { return BISCA_TEST.dom().modalOpen; })), 'mobile: next deal modal closes');
        break;
      }
      if (d.modal && d.phase === 'matchEnd') break;
      if (d.phase === 'play' && d.turn === 0) {
        const idx = await mp.evaluate(function () { const s = BISCA_TEST.state(); return BISCA_TEST.engine.legalMoves(s, 0)[0]; });
        await mp.evaluate(function (i) { return BISCA_TEST.play(i); }, idx);
      } else {
        await mp.waitForTimeout(30);
      }
    }
    const mst = await mp.evaluate(function () { return BISCA_TEST.state(); });
    ok(mst.dealNo >= 2 || mst.phase === 'matchEnd', 'mobile: deal advanced to the next hand');

    // double-tap zoom is prevented by viewport meta; ensure touch target sizes
    const cardBoxM = await mp.locator('#player-hand .hand-card').first().boundingBox();
    ok(cardBoxM && cardBoxM.width >= 56 && cardBoxM.height >= 80, 'mobile: cards are comfortably tappable');
    await mp.close();

    /* ================= keyboard-only flow ================= */
    const k = await newPage(browser, { width: 1366, height: 860 });
    const kp = k.page;
    await kp.goto('file://' + FILE);
    await kp.waitForTimeout(350);
    let focused = '';
    for (let i = 0; i < 30; i++) {
      await kp.keyboard.press('Tab');
      focused = await kp.evaluate(function () { return document.activeElement ? (document.activeElement.id || document.activeElement.className) : ''; });
      if (focused === 'btn-play') break;
    }
    ok(focused === 'btn-play', 'keyboard: can Tab to the Play button (got ' + focused + ')');
    await kp.keyboard.press('Enter');
    await kp.waitForTimeout(500);
    let kd = await kp.evaluate(function () { return BISCA_TEST.dom(); });
    ok(kd.screen === 'game', 'keyboard: Enter starts the match');

    let focusedCard = false;
    for (let i = 0; i < 20; i++) {
      await kp.keyboard.press('Tab');
      const cls = await kp.evaluate(function () { return document.activeElement ? document.activeElement.className : ''; });
      if (String(cls).indexOf('hand-card') >= 0) { focusedCard = true; break; }
    }
    ok(focusedCard, 'keyboard: can Tab to a hand card');
    const beforeKey = await kp.evaluate(function () { return BISCA_TEST.state().hands[0].length; });
    await kp.keyboard.press('ArrowRight');
    await kp.keyboard.press('Enter');
    const moved = await waitUntil(kp, function (n) {
      const s = BISCA_TEST.state(); return s.hands[0].length < n || s.tricksInDeal >= 1;
    }, beforeKey, 4000);
    ok(moved, 'keyboard: Arrow + Enter plays a card');
    const kstate = await kp.evaluate(function () { return BISCA_TEST.state(); });
    ok(kstate.tricksInDeal >= 0 && kstate.phase === 'play', 'keyboard: game continues');
    await kp.close();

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
