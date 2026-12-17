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

async function newPage(browser, viewport, extra) {
  const page = await browser.newPage(Object.assign({ viewport: viewport || { width: 1280, height: 800 } }, extra || {}));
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

async function settleHuman(page, timeout) {
  return waitUntil(page, function () {
    const s = BISCA_TEST.state(); const d = BISCA_TEST.dom();
    return !!s && s.phase === 'play' && s.turn === 0 && !d.busy && !d.pending && !d.modalOpen;
  }, null, timeout || 6000);
}

async function tapCard(page, idx, touch) {
  const b = await page.locator('#player-hand .hand-card[data-idx="' + idx + '"]').boundingBox();
  assert.ok(b, 'card box missing for idx ' + idx);
  if (touch) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  else await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
}

async function setNearDealState(page, opts) {
  await page.evaluate(function (o) {
    const E = BISCA_TEST.engine;
    const C = function (id) { const q = id.split('|'); return { id: id, r: q[0], s: q[1] }; };
    const st = E.createMatch({ seed: o.seed || 5 });
    st.hands = [o.hand0.map(C), o.hand1.map(C)];
    st.trick = (o.trick || []).map(function (t) { return { by: 1, card: C(t) }; });
    st.seen = o.trick ? o.trick.slice() : [];
    st.turn = 0; st.leader = o.leader == null ? 0 : o.leader;
    if (o.fillDeck) {
      const used = {};
      st.hands[0].concat(st.hands[1]).forEach(function (c) { used[c.id] = 1; });
      st.trick.forEach(function (t) { used[t.card.id] = 1; });
      const v = C(o.vira || '6|copas');
      used[v.id] = 1;
      st.deck = [v].concat(E.ALL.filter(function (c) { return !used[c.id]; }).map(function (c) { return { id: c.id, r: c.r, s: c.s }; }));
    } else {
      st.deck = (o.deck || []).map(C);
    }
    st.vira = o.vira ? C(o.vira) : (st.deck.length ? st.deck[0] : null);
    st.trump = o.trump || 'copas';
    st.points = o.points || [0, 0];
    st.quedas = o.quedas || [0, 0];
    st.target = o.target || 3;
    st.dealNo = o.dealNo || 1;
    st.tricksInDeal = o.tricksInDeal == null ? 0 : o.tricksInDeal;
    st.phase = 'play'; st.dealResult = null; st.history = [];
    st.lastTrick = null; st.winner = null;
    if (o.difficulty) st.difficulty = o.difficulty;
    BISCA_TEST.speed(o.speed == null ? 0 : o.speed);
    BISCA_TEST.loadState(st);
  }, opts);
  await page.waitForTimeout(80);
}

async function probeLayout(page) {
  return page.evaluate(function () {
    function R(el) { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; }
    const dom = BISCA_TEST.dom();
    const cards = Array.from(document.querySelectorAll('#player-hand .hand-card')).map(function (el, i) {
      const q = R(el);
      const hitEl = document.elementFromPoint(q.x + q.w / 2, q.y + q.h / 2);
      const hit = !!(hitEl && hitEl.closest && hitEl.closest('.hand-card') === el);
      return { idx: Number(el.dataset.idx), x: q.x, y: q.y, r: q.r, b: q.b, w: q.w, h: q.h, illegal: el.classList.contains('illegal'), hit: hit };
    });
    const overlaps = [];
    for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i], c = cards[j];
      if (Math.min(a.r, c.r) - Math.max(a.x, c.x) > 1 && Math.min(a.b, c.b) - Math.max(a.y, c.y) > 1) overlaps.push([i, j]);
    }
    const barSel = ['#turn-pill', '#hand-hint', '#btn-swap'];
    const bar = barSel.map(function (sel) {
      const el = document.querySelector(sel);
      if (!el || el.hidden || !el.offsetParent) return null;
      return Object.assign({ sel: sel }, R(el));
    }).filter(Boolean);
    const barOverlap = [];
    for (let i = 0; i < bar.length; i++) for (let j = i + 1; j < bar.length; j++) {
      const a = bar[i], c = bar[j];
      if (Math.min(a.r, c.r) - Math.max(a.x, c.x) > 1 && Math.min(a.b, c.b) - Math.max(a.y, c.y) > 1) barOverlap.push([a.sel, c.sel]);
    }
    const scoreEl = document.querySelector('.scoreboard');
    const handEl = document.querySelector('#player-hand');
    return {
      dom: { ox: dom.overflowX, oy: dom.overflowY, vw: dom.vw, vh: dom.vh, swapVisible: dom.swapVisible },
      cards: cards, overlaps: overlaps, bar: bar, barOverlap: barOverlap,
      score: scoreEl ? R(scoreEl) : null, hand: handEl ? R(handEl) : null
    };
  });
}

async function probeModal(page) {
  return page.evaluate(function () {
    const d = BISCA_TEST.dom();
    const card = document.querySelector('.modal-card');
    const sc = document.querySelector('#modal-scroll');
    const c = card.getBoundingClientRect();
    const btns = Array.from(document.querySelectorAll('#modal-body .btn')).filter(function (b) { return b.offsetParent; }).map(function (b) {
      const r = b.getBoundingClientRect();
      return { x: r.left, y: r.top, r: r.right, b: r.bottom, action: b.dataset.action || null };
    });
    const btnOverlaps = [];
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
      const a = btns[i], z = btns[j];
      if (Math.min(a.r, z.r) - Math.max(a.x, z.x) > 1 && Math.min(a.b, z.b) - Math.max(a.y, z.y) > 1) btnOverlaps.push([i, j]);
    }
    const btnOut = btns.filter(function (b) { return b.x < c.left - 1 || b.r > c.right + 1; }).length;
    const btnBelow = btns.filter(function (b) { return b.b > c.bottom + 1; }).length;
    return {
      open: d.modalOpen, title: d.modalTitle, ox: d.overflowX, oy: d.overflowY, vw: innerWidth, vh: innerHeight,
      card: { x: c.left, y: c.top, r: c.right, b: c.bottom, w: c.width, h: c.height },
      cardFits: c.left >= -1 && c.right <= innerWidth + 1 && c.top >= -1 && c.bottom <= innerHeight + 1,
      scrollW: sc.scrollWidth, clientW: sc.clientWidth, scrollH: sc.scrollHeight, clientH: sc.clientHeight,
      btns: btns, btnOverlaps: btnOverlaps, btnOut: btnOut, btnBelow: btnBelow,
      closeHidden: document.querySelector('#modal-close').hidden
    };
  });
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
    const playFocus = await kp.evaluate(function () { const cs = getComputedStyle(document.activeElement); return { style: cs.outlineStyle, width: cs.outlineWidth }; });
    ok(playFocus.style === 'solid' && parseFloat(playFocus.width) > 0, 'keyboard: Play button shows a visible focus ring');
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

    /* keyboard: focus restoration, arrows, Space, Esc focus return */
    await kp.evaluate(function () { BISCA_TEST.speed(0.02); });
    ok(await settleHuman(kp, 7000), 'keyboard: turn settles after the keyboard play');
    await kp.waitForTimeout(320);
    const kf = await kp.evaluate(function () {
      const ae = document.activeElement;
      const inHand = ae && ae.classList && ae.classList.contains('hand-card');
      return {
        inHand: !!inHand, cls: ae ? String(ae.className) : '', id: ae && ae.dataset ? ae.dataset.id : null,
        illegal: ae ? ae.classList.contains('illegal') : true,
        shadow: inHand ? getComputedStyle(ae.querySelector('.card')).boxShadow : ''
      };
    });
    ok(kf.inHand && !kf.illegal, 'keyboard: focus returns to a legal hand card after playing');
    ok(kf.shadow.indexOf('242, 219, 160') >= 0, 'keyboard: focused card shows the gold focus ring');
    await kp.keyboard.press('ArrowLeft');
    const kLeft = await kp.evaluate(function () { const ae = document.activeElement; return { inHand: ae.classList.contains('hand-card'), id: ae.dataset.id }; });
    ok(kLeft.inHand && kLeft.id !== kf.id, 'keyboard: ArrowLeft moves focus to another hand card');
    await kp.keyboard.press('ArrowRight');
    const kRight = await kp.evaluate(function () { const ae = document.activeElement; return { inHand: ae.classList.contains('hand-card'), id: ae.dataset.id }; });
    ok(kRight.inHand && kRight.id === kf.id, 'keyboard: ArrowRight returns focus to the original card');
    const preSpace = await kp.evaluate(function () {
      const s = BISCA_TEST.state(); const ae = document.activeElement;
      return { tricks: s.tricksInDeal, id: ae.dataset.id, legal: BISCA_TEST.engine.legalMoves(s, 0).map(function (i) { return s.hands[0][i].id; }) };
    });
    ok(preSpace.legal.indexOf(preSpace.id) >= 0, 'keyboard: focused card is a legal move before Space');
    await kp.keyboard.press('Space');
    ok(await waitUntil(kp, function (n) { const s = BISCA_TEST.state(); return s.tricksInDeal > n || s.hands[0].length < 3; }, preSpace.tricks, 5000), 'keyboard: Space plays the focused card');
    ok(await settleHuman(kp, 7000), 'keyboard: flow settles after Space');
    const kAfterSpace = await kp.evaluate(function () {
      const ae = document.activeElement;
      return { inHand: !!(ae && ae.classList && ae.classList.contains('hand-card')), illegal: ae ? ae.classList.contains('illegal') : true };
    });
    ok(kAfterSpace.inHand && !kAfterSpace.illegal, 'keyboard: focus returns to a legal card after Space');
    await kp.click('#btn-rules-game');
    await kp.waitForTimeout(180);
    ok(await kp.evaluate(function () { return BISCA_TEST.dom().modalOpen; }), 'keyboard: rules modal opens from the game');
    await kp.keyboard.press('Escape');
    await kp.waitForTimeout(160);
    const kBack = await kp.evaluate(function () { return { open: BISCA_TEST.dom().modalOpen, cls: String(document.activeElement.className) }; });
    ok(!kBack.open, 'keyboard: Esc closes a closable modal');
    ok(kBack.cls.indexOf('hand-card') >= 0, 'keyboard: closing the modal returns focus to the hand');
    await kp.close();

    /* ================= UI flow: full match with real clicks ================= */
    {
      const g = await newPage(browser, { width: 1280, height: 800 });
      const gp = g.page;
      await gp.addInitScript(function () { Math.random = function () { return 42.5 / 4294967295; }; });
      await gp.goto('file://' + FILE);
      await gp.waitForTimeout(300);
      await gp.evaluate(function () { try { localStorage.clear(); } catch (e) { /* ignore */ } });
      await gp.reload();
      await gp.waitForTimeout(250);
      await gp.click('.seg-btn[data-diff="facil"]');
      await gp.click('#btn-play');
      await gp.waitForTimeout(250);
      let gst = await gp.evaluate(function () { return BISCA_TEST.state(); });
      ok(gst && gst.phase === 'play' && gst.difficulty === 'facil' && gst.seed === 42, 'real-click match: menu difficulty and seed applied on start');
      await gp.evaluate(function () { BISCA_TEST.speed(0.02); });
      let resultTitle = '', humanClicks = 0;
      for (let guard = 0; guard < 900; guard++) {
        const snap = await gp.evaluate(function () {
          const s = BISCA_TEST.state(); const d = BISCA_TEST.dom();
          return s ? { phase: s.phase, turn: s.turn, modal: d.modalOpen, title: d.modalTitle, busy: d.busy, pending: d.pending } : null;
        });
        if (!snap) break;
        if (snap.modal) {
          if (snap.title === 'Vitória' || snap.title === 'Derrota') { resultTitle = snap.title; break; }
          const nextBtn = gp.locator('#modal-body [data-action="next-deal"]');
          if (await nextBtn.count()) { await nextBtn.click(); await gp.waitForTimeout(20); continue; }
          throw new Error('real-click match: unexpected modal ' + snap.title);
        }
        if (snap.phase === 'play' && snap.turn === 0 && !snap.busy && !snap.pending) {
          const idx = await gp.evaluate(function () { return BISCA_TEST.engine.legalMoves(BISCA_TEST.state(), 0)[0]; });
          await tapCard(gp, idx);
          humanClicks++;
          await gp.waitForTimeout(10);
          continue;
        }
        await gp.waitForTimeout(10);
      }
      ok(resultTitle === 'Vitória' || resultTitle === 'Derrota', 'real-click full match: reached the result modal (' + resultTitle + ')');
      gst = await gp.evaluate(function () { return BISCA_TEST.state(); });
      ok(humanClicks >= 20 && gst.phase === 'matchEnd' && gst.winner !== null && gst.quedas[gst.winner] >= 3,
        'real-click full match: cards/modals played to matchEnd with a winner (' + humanClicks + ' card clicks)');
      ok(resultTitle === (gst.winner === 0 ? 'Vitória' : 'Derrota'), 'real-click full match: result title matches the winner');
      const ghist = gst.history.reduce(function (a, h) { return a + h.points[0] + h.points[1]; }, 0);
      ok(ghist === 120 * gst.history.length && gst.history.length === gst.dealNo, 'real-click full match: every deal scores 120 points');
      const gstats = await gp.evaluate(function () { return JSON.parse(localStorage.getItem('bisca.stats.v1') || 'null'); });
      const gf = gstats && gstats.by ? gstats.by.facil : null;
      ok(gf && (gst.winner === 0 ? (gf.w === 1 && gf.l === 0) : (gf.w === 0 && gf.l === 1)) && gstats.w + gstats.l === 1,
        'real-click full match: result recorded once under the chosen difficulty');
      await gp.click('#modal-body [data-action="open-stats"]');
      await gp.waitForTimeout(140);
      ok((await gp.textContent('#modal-title')).includes('Estatísticas'), 'result modal: Estatísticas opens');
      ok((await gp.textContent('#modal-body [data-action]')).includes('Ver resultado'), 'stats from result: offers Ver resultado');
      await gp.click('#modal-body [data-action="show-result"]');
      await gp.waitForTimeout(140);
      ok((await gp.textContent('#modal-title')).trim() === resultTitle, 'stats: Ver resultado returns to the result modal');
      await gp.click('#modal-body [data-action="open-stats"]');
      await gp.waitForTimeout(120);
      await gp.keyboard.press('Escape');
      await gp.waitForTimeout(140);
      ok((await gp.textContent('#modal-title')).trim() === resultTitle && await gp.evaluate(function () { return BISCA_TEST.dom().modalOpen; }),
        'stats: Esc from Estatísticas reopens the result modal');
      await gp.click('#modal-body [data-action="play-again"]');
      await gp.waitForTimeout(260);
      gst = await gp.evaluate(function () { return BISCA_TEST.state(); });
      const gd2 = await gp.evaluate(function () { return BISCA_TEST.dom(); });
      ok(gst.phase === 'play' && gst.dealNo === 1 && gst.difficulty === 'facil' && !gd2.modalOpen,
        'Jogar novamente starts a fresh match with the current difficulty');
      const gstats2 = await gp.evaluate(function () { return JSON.parse(localStorage.getItem('bisca.stats.v1') || 'null'); });
      ok(gstats2 && gstats2.w + gstats2.l === 1, 'Jogar novamente does not double-record statistics');
      await gp.close();
    }

    /* ================= 60-60 deal modal (non-closable) ================= */
    {
      const h = await newPage(browser);
      const hp = h.page;
      await hp.goto('file://' + FILE);
      await hp.waitForTimeout(300);
      await setNearDealState(hp, {
        seed: 5, hand0: ['3|paus'], hand1: ['4|paus'], deck: [], vira: null, trump: 'copas',
        points: [60, 60], quedas: [1, 1], dealNo: 2, tricksInDeal: 19, speed: 0
      });
      const idx60 = await hp.evaluate(function () { return BISCA_TEST.engine.legalMoves(BISCA_TEST.state(), 0)[0]; });
      await tapCard(hp, idx60);
      ok(await waitUntil(hp, function () { return BISCA_TEST.dom().modalOpen; }, null, 4000), '60-60: deal modal opens');
      let hd = await hp.evaluate(function () {
        const s = BISCA_TEST.state(); const d = BISCA_TEST.dom();
        return {
          title: (document.getElementById('modal-title') || {}).textContent, gain: document.querySelector('.quedas-gain').textContent,
          quedas: s.quedas.slice(), phase: s.phase, gainArr: s.dealResult ? s.dealResult.gain : null,
          closeHidden: document.getElementById('modal-close').hidden
        };
      });
      ok(hd.title === 'Mão empatada', '60-60: title says Mão empatada');
      ok(hd.gain.indexOf('Ninguém marca queda') >= 0 && hd.gain.indexOf('60 a 60') >= 0, '60-60: text says nobody scores a queda (60 a 60)');
      ok(hd.quedas[0] === 1 && hd.quedas[1] === 1 && hd.gainArr && hd.gainArr[0] === 0 && hd.gainArr[1] === 0 && hd.phase === 'dealEnd',
        '60-60: quedas unchanged and phase is dealEnd');
      ok(hd.closeHidden === true, '60-60: deal modal has no visible close button');
      await hp.mouse.click(4, 4);
      await hp.waitForTimeout(100);
      ok(await hp.evaluate(function () { return BISCA_TEST.dom().modalOpen; }), '60-60: backdrop click does not close the deal modal');
      await hp.keyboard.press('Escape');
      await hp.waitForTimeout(100);
      ok(await hp.evaluate(function () { return BISCA_TEST.dom().modalOpen; }), '60-60: Esc does not close the deal modal');
      await hp.evaluate(function () { document.getElementById('modal-close').click(); });
      await hp.waitForTimeout(80);
      ok(await hp.evaluate(function () { return BISCA_TEST.dom().modalOpen; }), '60-60: X handler does not close the deal modal');
      await hp.click('#modal-body [data-action="next-deal"]');
      ok(await waitUntil(hp, function () { const d = BISCA_TEST.dom(); const s = BISCA_TEST.state(); return !d.modalOpen && s.phase === 'play'; }, null, 3000),
        '60-60: Próxima mão closes the modal and starts the next deal');
      hd = await hp.evaluate(function () {
        const s = BISCA_TEST.state();
        return { dealNo: s.dealNo, hand0: s.hands[0].length, hand1: s.hands[1].length, deck: s.deck.length, quedas: s.quedas.slice() };
      });
      ok(hd.dealNo === 3 && hd.hand0 === 3 && hd.hand1 === 3 && hd.deck === 34 && hd.quedas[0] === 1 && hd.quedas[1] === 1,
        '60-60: next deal is fresh (3 cards each, 34 in deck) and quedas stayed 1-1');
      await hp.close();
    }

    /* ================= quit confirmation guarded while AI plays ================= */
    {
      const q = await newPage(browser);
      const qp = q.page;
      await qp.goto('file://' + FILE);
      await qp.waitForTimeout(300);
      await setNearDealState(qp, {
        seed: 8, hand0: ['A|copas', '3|paus', '4|ouros'], hand1: ['7|espadas', 'D|paus', '5|ouros'],
        fillDeck: true, vira: '6|paus', trump: 'paus', speed: 1
      });
      const idxQ = await qp.evaluate(function () { return BISCA_TEST.engine.legalMoves(BISCA_TEST.state(), 0)[0]; });
      await tapCard(qp, idxQ);
      ok(await waitUntil(qp, function () { const s = BISCA_TEST.state(); const d = BISCA_TEST.dom(); return d.busy && s.turn === 1; }, null, 2000),
        'quit guard: AI is thinking (busy, turn 1) after the human play');
      await qp.click('#btn-home');
      await qp.waitForTimeout(40);
      let qd = await qp.evaluate(function () {
        const toasts = Array.from(document.querySelectorAll('.toast')).map(function (t) { return t.textContent; });
        return { modal: BISCA_TEST.dom().modalOpen, toasts: toasts, busy: BISCA_TEST.dom().busy, turn: BISCA_TEST.state().turn };
      });
      ok(qd.modal === false, 'quit guard: clicking back during the AI turn does not open the quit modal');
      ok(qd.toasts.some(function (t) { return t.indexOf('Aguarde a vaza terminar') >= 0; }), 'quit guard: explains with a toast to wait for the trick');
      ok(await settleHuman(qp, 9000), 'quit guard: AI finishes the trick and returns the turn to the human (flow not stuck)');
      const qAfter = await qp.evaluate(function () {
        const s = BISCA_TEST.state(); const d = BISCA_TEST.dom();
        return { tricks: s.tricksInDeal, modal: d.modalOpen, phase: s.phase, hand: s.hands[0].length };
      });
      ok(qAfter.tricks === 1 && qAfter.modal === false && qAfter.phase === 'play' && qAfter.hand === 3,
        'quit guard: AI completed its play and no hand modal replaced the quit dialog');
      await qp.click('#btn-home');
      await qp.waitForTimeout(140);
      qd = await qp.evaluate(function () { const d = BISCA_TEST.dom(); return { open: d.modalOpen, title: d.modalTitle }; });
      ok(qd.open && qd.title.indexOf('Deixar a') >= 0, 'quit guard: idle human turn opens Deixar a mesa?');
      await qp.click('#modal-body [data-action="close-modal"]');
      await qp.waitForTimeout(120);
      ok(!(await qp.evaluate(function () { return BISCA_TEST.dom().modalOpen; })), 'quit guard: Continuar jogando closes the dialog');
      await qp.click('#btn-home');
      await qp.waitForTimeout(140);
      await qp.keyboard.press('Escape');
      await qp.waitForTimeout(120);
      ok(!(await qp.evaluate(function () { return BISCA_TEST.dom().modalOpen; })), 'quit guard: Esc closes the closable quit dialog');
      await qp.close();
    }

    /* ================= double click / click during AI turn / animation ================= */
    {
      const r = await newPage(browser);
      const rp = r.page;
      await rp.goto('file://' + FILE);
      await rp.waitForTimeout(300);
      const rapidOpts = {
        seed: 7, hand0: ['A|copas', '3|paus', '4|ouros'], hand1: ['7|espadas', 'D|paus', '5|ouros'],
        fillDeck: true, vira: '6|copas', trump: 'copas', speed: 1
      };
      // A) rapid double click on the same card
      await setNearDealState(rp, rapidOpts);
      await rp.waitForTimeout(60);
      let idxR = await rp.evaluate(function () { return BISCA_TEST.engine.legalMoves(BISCA_TEST.state(), 0)[0]; });
      const rb = await rp.locator('#player-hand .hand-card[data-idx="' + idxR + '"]').boundingBox();
      await rp.mouse.click(rb.x + rb.width / 2, rb.y + rb.height / 2);
      await rp.mouse.click(rb.x + rb.width / 2, rb.y + rb.height / 2);
      const rMid = await rp.evaluate(function () {
        const s = BISCA_TEST.state(); const d = BISCA_TEST.dom();
        return { busy: d.busy, tricks: s.tricksInDeal, hand: s.hands[0].length };
      });
      ok(rMid.busy === true && rMid.tricks === 0 && rMid.hand >= 2, 'double click: second click is swallowed during the play transition');
      ok(await settleHuman(rp, 9000), 'double click: flow settles back to the human turn');
      let rAfter = await rp.evaluate(function () { const s = BISCA_TEST.state(); return { tricks: s.tricksInDeal, hand: s.hands[0].length, points: s.points[0] + s.points[1], last: s.lastTrick ? s.lastTrick.pts : null, phase: s.phase }; });
      ok(rAfter.tricks === 1 && rAfter.hand === 3 && rAfter.points === rAfter.last && rAfter.phase === 'play',
        'double click: only one card was played (one trick, hand refilled) and the game is not stuck');
      // B) click during the AI turn
      await setNearDealState(rp, rapidOpts);
      await rp.waitForTimeout(60);
      idxR = await rp.evaluate(function () { return BISCA_TEST.engine.legalMoves(BISCA_TEST.state(), 0)[0]; });
      await tapCard(rp, idxR);
      ok(await waitUntil(rp, function () { const s = BISCA_TEST.state(); const d = BISCA_TEST.dom(); return d.busy && s.turn === 1 && s.trick.length === 1; }, null, 2000),
        'AI-turn click: AI turn confirmed with an open trick');
      const aBefore = await rp.evaluate(function () { return JSON.stringify(BISCA_TEST.state()); });
      const aiBox = await rp.locator('#player-hand .hand-card').first().boundingBox();
      if (aiBox) await rp.mouse.click(aiBox.x + aiBox.width / 2, aiBox.y + aiBox.height / 2);
      await rp.waitForTimeout(70);
      const aAfter = await rp.evaluate(function () { return JSON.stringify(BISCA_TEST.state()); });
      ok(aBefore === aAfter, 'AI-turn click: clicking your hand during the AI turn changes nothing');
      ok(await settleHuman(rp, 9000), 'AI-turn click: flow settles without getting stuck');
      rAfter = await rp.evaluate(function () { const s = BISCA_TEST.state(); return { tricks: s.tricksInDeal, hand: s.hands[0].length, points: s.points[0] + s.points[1], last: s.lastTrick ? s.lastTrick.pts : null }; });
      ok(rAfter.tricks === 1 && rAfter.hand === 3 && rAfter.points === rAfter.last, 'AI-turn click: exactly one trick was played');
      // C) click during trick reveal animation (pending)
      await setNearDealState(rp, rapidOpts);
      await rp.waitForTimeout(60);
      idxR = await rp.evaluate(function () { return BISCA_TEST.engine.legalMoves(BISCA_TEST.state(), 0)[0]; });
      await tapCard(rp, idxR);
      ok(await waitUntil(rp, function () { return BISCA_TEST.dom().pending; }, null, 4000), 'animation click: trick reveal animation is running');
      const pBefore = await rp.evaluate(function () { return JSON.stringify(BISCA_TEST.state()); });
      const pBox = await rp.locator('#player-hand .hand-card').first().boundingBox();
      if (pBox) await rp.mouse.click(pBox.x + pBox.width / 2, pBox.y + pBox.height / 2);
      await rp.waitForTimeout(70);
      const pAfter = await rp.evaluate(function () { return JSON.stringify(BISCA_TEST.state()); });
      ok(pBefore === pAfter, 'animation click: clicking during the trick animation changes nothing');
      ok(await settleHuman(rp, 9000), 'animation click: flow settles after the animation');
      rAfter = await rp.evaluate(function () { const s = BISCA_TEST.state(); return { tricks: s.tricksInDeal, hand: s.hands[0].length, points: s.points[0] + s.points[1], last: s.lastTrick ? s.lastTrick.pts : null }; });
      ok(rAfter.tricks === 1 && rAfter.hand === 3 && rAfter.points === rAfter.last, 'animation click: exactly one trick was played');
      await rp.close();
    }

    /* ================= swap button availability ================= */
    {
      const s = await newPage(browser);
      const sp2 = s.page;
      await sp2.goto('file://' + FILE);
      await sp2.waitForTimeout(300);
      // deck.length === 1: no swap button
      await setNearDealState(sp2, {
        seed: 91, hand0: ['2|copas', 'A|ouros', '3|paus'], hand1: ['7|espadas', 'D|paus', '5|ouros'],
        deck: ['4|copas'], vira: '4|copas', trump: 'copas', speed: 0
      });
      let sd = await sp2.evaluate(function () {
        const s = BISCA_TEST.state();
        return { deck: s.deck.length, can: BISCA_TEST.engine.canSwap(s, 0), vis: BISCA_TEST.dom().swapVisible, hidden: document.getElementById('btn-swap').hidden };
      });
      ok(sd.deck === 1 && sd.can === false && sd.vis === false && sd.hidden === true, 'swap: no button when deck.length === 1');
      await sp2.evaluate(function () { BISCA_TEST.swap(); });
      await sp2.waitForTimeout(80);
      sd = await sp2.evaluate(function () {
        const s = BISCA_TEST.state();
        return { hand2: s.hands[0].some(function (c) { return c.id === '2|copas'; }), vira: s.vira.id, toasts: Array.from(document.querySelectorAll('.toast')).map(function (t) { return t.textContent; }) };
      });
      ok(sd.hand2 && sd.vira === '4|copas' && sd.toasts.some(function (t) { return t.indexOf('não está disponível') >= 0; }), 'swap: unavailable swap does nothing and explains it');
      // swap button hidden while busy even though canSwap is still true during the play transition
      await setNearDealState(sp2, {
        seed: 92, hand0: ['2|copas', 'A|ouros', '3|paus'], hand1: ['7|espadas', 'D|paus', '5|ouros'],
        fillDeck: true, vira: '4|copas', trump: 'copas', speed: 1
      });
      await sp2.waitForTimeout(60);
      let sw = await sp2.evaluate(function () { const s = BISCA_TEST.state(); return { can: BISCA_TEST.engine.canSwap(s, 0), vis: BISCA_TEST.dom().swapVisible }; });
      ok(sw.can === true && sw.vis === true, 'swap: button appears when E.canSwap(st,0) and idle');
      const idxA = await sp2.evaluate(function () { const s = BISCA_TEST.state(); return s.hands[0].findIndex(function (c) { return c.id === 'A|ouros'; }); });
      await tapCard(sp2, idxA);
      await sp2.waitForTimeout(30);
      sw = await sp2.evaluate(function () {
        const s = BISCA_TEST.state(); const d = BISCA_TEST.dom();
        return { busy: d.busy, can: BISCA_TEST.engine.canSwap(s, 0), hand2: s.hands[0].some(function (c) { return c.id === '2|copas'; }), vis: d.swapVisible, hidden: document.getElementById('btn-swap').hidden };
      });
      ok(sw.busy === true && sw.can === true && sw.hand2 === true && sw.vis === false && sw.hidden === true,
        'swap: button hides immediately while busy even if canSwap is still true');
      ok(await settleHuman(sp2, 9000), 'swap: flow settles after the play');
      const swEnd = await sp2.evaluate(function () {
        const s = BISCA_TEST.state(); const d = BISCA_TEST.dom();
        const expected = BISCA_TEST.engine.canSwap(s, 0) && !d.busy && !d.pending && !d.modalOpen;
        return { expected: expected, vis: d.swapVisible, tricks: s.tricksInDeal };
      });
      ok(swEnd.tricks === 1 && swEnd.vis === swEnd.expected, 'swap: visibility after settling matches canSwap and idle state');
      await sp2.close();
    }

    /* ================= persistence: prefs + stats accumulation + reload ================= */
    {
      const p = await newPage(browser);
      const pp = p.page;
      await pp.goto('file://' + FILE);
      await pp.waitForTimeout(300);
      await pp.evaluate(function () { try { localStorage.clear(); } catch (e) { /* ignore */ } });
      await pp.reload();
      await pp.waitForTimeout(250);
      await pp.click('#btn-sound-menu');
      await pp.click('.seg-btn[data-diff="dificil"]');
      let pd = await pp.evaluate(function () {
        return {
          prefs: JSON.parse(localStorage.getItem('bisca.prefs.v1') || 'null'),
          pressed: document.getElementById('btn-sound-menu').getAttribute('aria-pressed'),
          use: document.querySelector('#btn-sound-menu use').getAttribute('href'),
          checked: document.querySelector('.seg-btn[data-diff="dificil"]').getAttribute('aria-checked')
        };
      });
      ok(pd.prefs && pd.prefs.difficulty === 'dificil' && pd.prefs.muted === true, 'persistence: difficulty and sound preferences saved to localStorage');
      ok(pd.pressed === 'false' && pd.use === '#ui-mute' && pd.checked === 'true', 'persistence: UI reflects muted sound and Difícil selection');
      await pp.reload();
      await pp.waitForTimeout(300);
      pd = await pp.evaluate(function () {
        return {
          checked: document.querySelector('.seg-btn[data-diff="dificil"]').getAttribute('aria-checked'),
          hint: document.getElementById('diff-hint').textContent,
          pressed: document.getElementById('btn-sound-menu').getAttribute('aria-pressed'),
          use: document.querySelector('#btn-sound-menu use').getAttribute('href')
        };
      });
      ok(pd.checked === 'true' && pd.hint.indexOf('simula') >= 0, 'persistence: reload keeps the chosen difficulty');
      ok(pd.pressed === 'false' && pd.use === '#ui-mute', 'persistence: reload keeps the sound setting');
      const winState = {
        seed: 12, hand0: ['3|paus'], hand1: ['4|paus'], deck: [], vira: null, trump: 'copas',
        points: [61, 0], quedas: [0, 0], target: 1, dealNo: 1, tricksInDeal: 19, difficulty: 'dificil', speed: 0
      };
      await setNearDealState(pp, winState);
      await pp.evaluate(async function () {
        const s = BISCA_TEST.state();
        await BISCA_TEST.play(BISCA_TEST.engine.legalMoves(s, 0)[0]);
      });
      ok(await waitUntil(pp, function () { const d = BISCA_TEST.dom(); return d.modalOpen && d.modalTitle === 'Vitória'; }, null, 3000), 'persistence: match 1 ends with Vitória modal');
      let ps = await pp.evaluate(function () { return JSON.parse(localStorage.getItem('bisca.stats.v1') || 'null'); });
      ok(ps && ps.by.dificil.w === 1 && ps.by.dificil.l === 0 && ps.w === 1 && ps.l === 0, 'persistence: win recorded under Difícil (1)');
      await pp.reload();
      await pp.waitForTimeout(300);
      ps = await pp.evaluate(function () { return { stats: JSON.parse(localStorage.getItem('bisca.stats.v1') || 'null'), checked: document.querySelector('.seg-btn[data-diff="dificil"]').getAttribute('aria-checked') }; });
      ok(ps.stats && ps.stats.by.dificil.w === 1 && ps.stats.w === 1 && ps.checked === 'true', 'persistence: statistics and difficulty survive a page reload');
      await setNearDealState(pp, winState);
      await pp.evaluate(async function () {
        const s = BISCA_TEST.state();
        await BISCA_TEST.play(BISCA_TEST.engine.legalMoves(s, 0)[0]);
      });
      ok(await waitUntil(pp, function () { const d = BISCA_TEST.dom(); return d.modalOpen && d.modalTitle === 'Vitória'; }, null, 3000), 'persistence: match 2 ends with Vitória modal');
      ps = await pp.evaluate(function () { return JSON.parse(localStorage.getItem('bisca.stats.v1') || 'null'); });
      ok(ps && ps.by.dificil.w === 2 && ps.by.dificil.l === 0 && ps.w === 2 && ps.l === 0, 'persistence: statistics accumulate per difficulty (2 wins on Difícil)');
      await pp.click('#modal-body [data-action="play-again"]');
      await pp.waitForTimeout(260);
      const pAfter = await pp.evaluate(function () { const s = BISCA_TEST.state(); const d = BISCA_TEST.dom(); const stats = JSON.parse(localStorage.getItem('bisca.stats.v1') || 'null'); return { phase: s.phase, diff: s.difficulty, deal: s.dealNo, modal: d.modalOpen, total: stats.w + stats.l }; });
      ok(pAfter.phase === 'play' && pAfter.diff === 'dificil' && pAfter.deal === 1 && !pAfter.modal, 'persistence: Jogar novamente uses the current difficulty (Difícil)');
      ok(pAfter.total === 2, 'persistence: Jogar novamente keeps statistics unchanged');
      await pp.close();
    }

    /* ================= mobile 390x844: layout, touch, modals, resize ================= */
    {
      const mh = await newPage(browser, { width: 390, height: 844 }, { hasTouch: true, isMobile: true });
      const mb = mh.page;
      await mb.goto('file://' + FILE);
      await mb.waitForTimeout(350);
      let ml = await probeLayout(mb);
      ok(ml.dom.ox <= 0 && ml.dom.oy <= 0, 'mobile 390: menu has no overflow');
      await mb.locator('#btn-play').tap();
      await mb.waitForTimeout(350);
      await mb.evaluate(function () { BISCA_TEST.speed(0.02); });
      ok(await settleHuman(mb, 6000), 'mobile 390: match starts and human turn is ready');
      await mb.waitForTimeout(650);
      ml = await probeLayout(mb);
      ok(ml.dom.ox <= 0 && ml.dom.oy <= 0, 'mobile 390: game has no overflow');
      ok(ml.cards.length === 3 && ml.cards.every(function (c) { return c.w >= 44 && c.h >= 80; }), 'mobile 390: hand cards meet touch size');
      ok(ml.overlaps.length === 0, 'mobile 390: hand card buttons do not overlap');
      ok(ml.cards.every(function (c) { return c.x >= -1 && c.r <= ml.dom.vw + 1 && c.hit; }), 'mobile 390: card centers are on-screen and hit-testable');
      ok(ml.barOverlap.length === 0, 'mobile 390: hand bar controls do not overlap');
      ok(ml.hand && ml.hand.b <= ml.dom.vh + 1 && ml.score && ml.score.x >= -1 && ml.score.r <= ml.dom.vw + 1, 'mobile 390: hand and scoreboard fit the viewport');
      let midx = await mb.evaluate(function () { return BISCA_TEST.engine.legalMoves(BISCA_TEST.state(), 0)[0]; });
      await tapCard(mb, midx, true);
      ok(await waitUntil(mb, function () { const s = BISCA_TEST.state(); return s.tricksInDeal >= 1 || s.hands[0].length < 3; }, null, 5000), 'mobile 390: tapping a legal card plays it');
      ok(await settleHuman(mb, 6000), 'mobile 390: touch play settles');
      const mAfterTap = await mb.evaluate(function () { const s = BISCA_TEST.state(); return { tricks: s.tricksInDeal, hand: s.hands[0].length, points: s.points[0] + s.points[1], last: s.lastTrick ? s.lastTrick.pts : null }; });
      ok(mAfterTap.tricks === 1 && mAfterTap.points === mAfterTap.last, 'mobile 390: tap played exactly one trick');

      // mixed legal/illegal cards: no overlap, hint, illegal tap rejected, legal tap plays
      await setNearDealState(mb, {
        seed: 93, hand0: ['A|copas', '3|paus', '4|ouros'], hand1: ['7|copas', 'D|paus', '5|ouros'],
        deck: ['6|paus'], vira: '6|paus', trump: 'paus', trick: ['7|copas'], leader: 1, tricksInDeal: 5, speed: 0.02
      });
      await mb.waitForTimeout(650);
      ml = await probeLayout(mb);
      ok(ml.cards.length === 3 && ml.cards.filter(function (c) { return !c.illegal; }).length === 1 && ml.cards.filter(function (c) { return c.illegal; }).length === 2,
        'mobile 390: follow-suit state marks 1 legal and 2 illegal cards');
      ok(ml.overlaps.length === 0 && ml.barOverlap.length === 0, 'mobile 390: legal and illegal cards / bar do not overlap');
      ok(ml.cards.every(function (c) { return c.hit && c.x >= -1 && c.r <= ml.dom.vw + 1; }), 'mobile 390: every card (legal and illegal) is tappable at its center');
      const mHint = await mb.evaluate(function () { const el = document.getElementById('hand-hint'); return { hidden: el.hidden, text: el.textContent }; });
      ok(!mHint.hidden && mHint.text.indexOf('Siga o naipe') >= 0, 'mobile 390: hand hint asks to follow suit');
      const illegalCard = ml.cards.find(function (c) { return c.illegal; });
      const mBeforeIllegal = await mb.evaluate(function () { return JSON.stringify(BISCA_TEST.state()); });
      await mb.touchscreen.tap(illegalCard.x + illegalCard.w / 2, illegalCard.y + illegalCard.h / 2);
      await mb.waitForTimeout(150);
      const mIllegal = await mb.evaluate(function () {
        return { state: JSON.stringify(BISCA_TEST.state()), toasts: Array.from(document.querySelectorAll('.toast')).map(function (t) { return t.textContent; }) };
      });
      ok(mIllegal.state === mBeforeIllegal && mIllegal.toasts.some(function (t) { return t.indexOf('Siga o naipe') >= 0; }), 'mobile 390: tapping an illegal card is rejected with a toast and no state change');
      const legalCard = ml.cards.find(function (c) { return !c.illegal; });
      await mb.touchscreen.tap(legalCard.x + legalCard.w / 2, legalCard.y + legalCard.h / 2);
      ok(await waitUntil(mb, function () { const s = BISCA_TEST.state(); return s.tricksInDeal > 5; }, null, 5000), 'mobile 390: tapping the legal card plays it');
      ok(await settleHuman(mb, 6000), 'mobile 390: legal tap settles');
      const mAfterLegal = await mb.evaluate(function () { const s = BISCA_TEST.state(); return { tricks: s.tricksInDeal, points: s.points[0], viraInHand: s.hands[0].some(function (c) { return c.id === '6|paus'; }) }; });
      ok(mAfterLegal.tricks === 6 && mAfterLegal.points === 21 && mAfterLegal.viraInHand, 'mobile 390: legal tap wins the trick, scores 21 and draws the vira');

      // swap bar at 390
      await setNearDealState(mb, {
        seed: 94, hand0: ['2|copas', 'A|ouros', '3|paus'], hand1: ['7|espadas', 'D|paus', '5|ouros'],
        fillDeck: true, vira: '4|copas', trump: 'copas', speed: 0
      });
      await mb.waitForTimeout(650);
      ml = await probeLayout(mb);
      ok(ml.dom.swapVisible === true && ml.bar.some(function (b) { return b.sel === '#btn-swap'; }) && ml.barOverlap.length === 0,
        'mobile 390: swap button visible and not overlapping the turn pill');
      const swapRect = ml.bar.find(function (b) { return b.sel === '#btn-swap'; });
      await mb.touchscreen.tap((swapRect.x + swapRect.r) / 2, (swapRect.y + swapRect.b) / 2);
      await mb.waitForTimeout(160);
      const mSwap = await mb.evaluate(function () { const s = BISCA_TEST.state(); const d = BISCA_TEST.dom(); return { vira: s.vira.id, hasVira: s.hands[0].some(function (c) { return c.id === '4|copas'; }), vis: d.swapVisible }; });
      ok(mSwap.vira === '2|copas' && mSwap.hasVira && mSwap.vis === false, 'mobile 390: tapping the swap button performs the swap and hides it');

      // rules modal at 390
      await mb.locator('#btn-rules-game').tap();
      await mb.waitForTimeout(220);
      let pm = await probeModal(mb);
      ok(pm.open && pm.title.indexOf('vaza') >= 0, 'mobile 390: rules modal opens');
      ok(pm.cardFits && pm.ox <= 0 && pm.oy <= 0 && pm.btnOut === 0 && pm.btnOverlaps.length === 0, 'mobile 390: rules modal fits the viewport, no button overlap');
      ok(pm.scrollW <= pm.clientW + 1 && pm.scrollH > pm.clientH, 'mobile 390: rules modal scrolls vertically without horizontal overflow');
      await mb.evaluate(function () { const sc = document.getElementById('modal-scroll'); sc.scrollTop = sc.scrollHeight; });
      await mb.waitForTimeout(100);
      pm = await probeModal(mb);
      ok(pm.btnBelow === 0, 'mobile 390: rules modal bottom button is reachable after scrolling');
      await mb.keyboard.press('Escape');
      await mb.waitForTimeout(140);
      ok(!(await mb.evaluate(function () { return BISCA_TEST.dom().modalOpen; })), 'mobile 390: Esc closes the rules modal');

      // 60-60 deal modal at 390
      await setNearDealState(mb, {
        seed: 5, hand0: ['3|paus'], hand1: ['4|paus'], deck: [], vira: null, trump: 'copas',
        points: [60, 60], quedas: [1, 1], dealNo: 2, tricksInDeal: 19, speed: 0
      });
      await mb.waitForTimeout(650);
      const m60box = await mb.locator('#player-hand .hand-card').first().boundingBox();
      await mb.touchscreen.tap(m60box.x + m60box.width / 2, m60box.y + m60box.height / 2);
      ok(await waitUntil(mb, function () { return BISCA_TEST.dom().modalOpen; }, null, 4000), 'mobile 390: deal modal opens');
      pm = await probeModal(mb);
      ok(pm.title === 'Mão empatada' && pm.cardFits && pm.ox <= 0 && pm.scrollW <= pm.clientW + 1, 'mobile 390: deal modal fits the viewport');
      ok(pm.btnOverlaps.length === 0 && pm.btnOut === 0 && pm.btnBelow === 0 && pm.closeHidden === true, 'mobile 390: deal modal button fits and X is hidden');
      await mb.locator('#modal-body [data-action="next-deal"]').tap();
      ok(await waitUntil(mb, function () { const d = BISCA_TEST.dom(); const s = BISCA_TEST.state(); return !d.modalOpen && s.phase === 'play'; }, null, 3000), 'mobile 390: Próxima mão advances');
      const mNext = await mb.evaluate(function () { const s = BISCA_TEST.state(); return { deal: s.dealNo, quedas: s.quedas.slice(), hand: s.hands[0].length }; });
      ok(mNext.deal === 3 && mNext.quedas[0] === 1 && mNext.quedas[1] === 1 && mNext.hand === 3, 'mobile 390: next deal fresh and quedas unchanged');

      // result + stats modals at 390
      await setNearDealState(mb, {
        seed: 12, hand0: ['3|paus'], hand1: ['4|paus'], deck: [], vira: null, trump: 'copas',
        points: [61, 0], quedas: [2, 1], target: 3, dealNo: 5, tricksInDeal: 19, speed: 0
      });
      await mb.waitForTimeout(650);
      const mResBox = await mb.locator('#player-hand .hand-card').first().boundingBox();
      await mb.touchscreen.tap(mResBox.x + mResBox.width / 2, mResBox.y + mResBox.height / 2);
      ok(await waitUntil(mb, function () { const d = BISCA_TEST.dom(); return d.modalOpen && d.modalTitle === 'Vitória'; }, null, 4000), 'mobile 390: match result modal opens');
      pm = await probeModal(mb);
      ok(pm.cardFits && pm.ox <= 0 && pm.oy <= 0 && pm.btnOut === 0 && pm.btnOverlaps.length === 0 && pm.scrollW <= pm.clientW + 1, 'mobile 390: result modal fits and buttons do not overlap');
      await mb.locator('#modal-body [data-action="open-stats"]').tap();
      await mb.waitForTimeout(180);
      pm = await probeModal(mb);
      ok(pm.open && pm.title === 'Estatísticas' && pm.cardFits && pm.ox <= 0 && pm.btnOut === 0 && pm.btnOverlaps.length === 0 && pm.scrollW <= pm.clientW + 1,
        'mobile 390: stats modal fits and opens from the result');
      await mb.locator('#modal-body [data-action="show-result"]').tap();
      await mb.waitForTimeout(160);
      ok((await mb.evaluate(function () { const d = BISCA_TEST.dom(); return d.modalTitle; })) === 'Vitória', 'mobile 390: Ver resultado returns to the result modal');

      // resize 360x740 and back to desktop
      await setNearDealState(mb, {
        seed: 95, hand0: ['A|copas', '3|paus', '4|ouros'], hand1: ['7|espadas', 'D|paus', '5|ouros'],
        fillDeck: true, vira: '6|copas', trump: 'copas', speed: 0.02
      });
      await mb.waitForTimeout(650);
      await mb.setViewportSize({ width: 360, height: 740 });
      await mb.waitForTimeout(250);
      ml = await probeLayout(mb);
      ok(ml.dom.ox <= 0 && ml.dom.oy <= 0 && ml.dom.vw === 360, 'resize 360x740: no overflow');
      ok(ml.cards.length === 3 && ml.overlaps.length === 0 && ml.barOverlap.length === 0, 'resize 360x740: cards and bar do not overlap');
      ok(ml.cards.every(function (c) { return c.w >= 44 && c.h >= 80 && c.x >= -1 && c.r <= ml.dom.vw + 1 && c.hit; }), 'resize 360x740: cards stay tappable inside the viewport');
      await mb.locator('#btn-rules-game').tap();
      await mb.waitForTimeout(220);
      pm = await probeModal(mb);
      ok(pm.cardFits && pm.ox <= 0 && pm.btnOut === 0 && pm.btnOverlaps.length === 0 && pm.scrollW <= pm.clientW + 1, 'resize 360x740: rules modal still fits');
      await mb.keyboard.press('Escape');
      await mb.waitForTimeout(140);
      await mb.setViewportSize({ width: 1280, height: 800 });
      await mb.waitForTimeout(300);
      ml = await probeLayout(mb);
      ok(ml.dom.ox <= 0 && ml.dom.oy <= 0 && ml.dom.vw === 1280, 'resize back to desktop: no overflow');
      ok(ml.cards.length === 3 && ml.overlaps.length === 0 && ml.barOverlap.length === 0, 'resize back to desktop: cards and bar do not overlap');
      ok(ml.cards.every(function (c) { return c.w >= 100 && c.hit && c.x >= -1 && c.r <= ml.dom.vw + 1; }), 'resize back to desktop: hand returns to desktop card size and stays clickable');
      ok(ml.score && ml.score.x >= -1 && ml.score.r <= ml.dom.vw + 1, 'resize back to desktop: scoreboard fits');
      await mb.close();
    }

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
