/* Réle visuals: rules modal, Réle float, mid-deal match end modal, deal modal with Réle line. */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const FILE = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'bisca-rele.html'));
const TAG = process.argv[3] || 'rele';
const OUT = path.join(__dirname, '..', 'reviews', TAG);
fs.mkdirSync(OUT, { recursive: true });

const C = function (id) { const p = id.split('|'); return { id: id, r: p[0], s: p[1] }; };

async function loadState(page, o) {
  await page.evaluate(function (o) {
    const E = BISCA_TEST.engine;
    const C = function (id) { const p = id.split('|'); return { id: id, r: p[0], s: p[1] }; };
    const st = E.createMatch({ seed: o.seed || 1, difficulty: 'medio', target: o.target || 3 });
    st.hands = [o.hands[0].map(C), o.hands[1].map(C)];
    st.deck = (o.deck || []).map(C);
    st.vira = o.vira ? C(o.vira) : (st.deck.length ? st.deck[0] : null);
    st.trump = o.trump || 'copas';
    st.trick = (o.trick || []).map(function (t) { return { by: t.by, card: C(t.card) }; });
    st.seen = (o.seen || []).map(C);
    st.turn = o.turn == null ? 0 : o.turn;
    st.leader = o.leader == null ? 0 : o.leader;
    st.tricksInDeal = o.tricksInDeal || 0;
    st.points = o.points || [0, 0]; st.captured = [0, 0]; st.quedas = o.quedas || [0, 0];
    st.target = o.target || 3; st.dealNo = o.dealNo || 1;
    st.history = []; st.reles = []; st.dealResult = null; st.lastTrick = null; st.winner = null; st.phase = 'play';
    BISCA_TEST.speed(o.speed == null ? 0.5 : o.speed);
    BISCA_TEST.loadState(st);
  }, o);
  await page.waitForTimeout(180);
}

(async () => {
  const browser = await chromium.launch();
  const logs = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', function (m) { if (m.type() === 'error') logs.push(m.text()); });
  page.on('pageerror', function (e) { logs.push(e.message); });
  await page.goto('file://' + FILE);
  await page.waitForTimeout(350);

  // 1) rules modal
  await page.click('#btn-rules');
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, '01-rules-rele-desktop.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 2) human Réle normal float (slow motion to catch it)
  await loadState(page, {
    seed: 201, trump: 'copas', hands: [['A|paus', '2|espadas'], ['7|copas', '4|paus']],
    trick: [{ by: 1, card: '3|paus' }], seen: ['3|paus'], turn: 0, leader: 1, tricksInDeal: 3,
    points: [50, 50], quedas: [0, 0], target: 3, speed: 1
  });
  await page.evaluate(function () { return BISCA_TEST.playBtn(0); });
  await page.waitForSelector('.float-rele', { timeout: 3000 });
  await page.waitForTimeout(250);
  const fr = await page.evaluate(function () {
    const f = document.querySelector('.float-rele').getBoundingClientRect();
    const s = document.querySelector('.scoreboard').getBoundingClientRect();
    const g = document.querySelector('.float-gain');
    const gr = g ? g.getBoundingClientRect() : null;
    return { f: [Math.round(f.left), Math.round(f.top), Math.round(f.width), Math.round(f.height)], s: [Math.round(s.left), Math.round(s.top), Math.round(s.right), Math.round(s.bottom)], gr: gr ? [Math.round(gr.left), Math.round(gr.top), Math.round(gr.right), Math.round(gr.bottom)] : null };
  });
  console.log('float-rele rect', JSON.stringify(fr));
  await page.screenshot({ path: path.join(OUT, '02-rele-normal-float.png') });
  await page.waitForTimeout(2600);

  // 3) match end by Réle de trunfo (mid-deal)
  await loadState(page, {
    seed: 202, trump: 'espadas', vira: '6|espadas', deck: ['6|espadas', '5|paus'],
    hands: [['A|espadas', '2|paus'], ['7|copas', '3|ouros']],
    trick: [{ by: 1, card: '4|copas' }], seen: ['4|copas'], turn: 0, leader: 1, tricksInDeal: 4,
    points: [20, 10], quedas: [1, 0], target: 3, dealNo: 3, speed: 0.25
  });
  await page.evaluate(function () { return BISCA_TEST.playBtn(0); });
  await page.waitForFunction(function () { const d = BISCA_TEST.dom(); return d.modalOpen && d.modalTitle === 'Vitória'; }, null, { timeout: 5000 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT, '03-match-end-rele-desktop.png') });

  // 4) AI Réle normal -> deal modal with Réle line
  await page.evaluate(function () { BISCA_TEST.closeModal(); });
  await loadState(page, {
    seed: 203, trump: 'copas', hands: [['3|paus'], ['A|paus']], deck: [], vira: null,
    turn: 0, leader: 0, points: [0, 0], quedas: [0, 0], target: 99, speed: 0.25
  });
  await page.evaluate(function () { return BISCA_TEST.playBtn(0); });
  await page.waitForFunction(function () { const d = BISCA_TEST.dom(); return d.modalOpen; }, null, { timeout: 5000 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT, '04-deal-modal-rele-line.png') });
  await page.close();

  // 5) mobile shots: rules + match-end réle
  const m = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  m.on('console', function (x) { if (x.type() === 'error') logs.push('mobile: ' + x.text()); });
  m.on('pageerror', function (e) { logs.push('mobile: ' + e.message); });
  await m.goto('file://' + FILE);
  await m.waitForTimeout(350);
  await m.locator('#btn-rules').tap();
  await m.waitForTimeout(450);
  await m.screenshot({ path: path.join(OUT, '05-rules-rele-mobile.png') });
  await m.keyboard.press('Escape');
  await m.waitForTimeout(200);
  await loadState(m, {
    seed: 202, trump: 'espadas', vira: '6|espadas', deck: ['6|espadas', '5|paus'],
    hands: [['A|espadas', '2|paus'], ['7|copas', '3|ouros']],
    trick: [{ by: 1, card: '4|copas' }], seen: ['4|copas'], turn: 0, leader: 1, tricksInDeal: 4,
    points: [20, 10], quedas: [1, 0], target: 3, dealNo: 3, speed: 0.25
  });
  await m.evaluate(function () { return BISCA_TEST.playBtn(0); });
  await m.waitForFunction(function () { const d = BISCA_TEST.dom(); return d.modalOpen && d.modalTitle === 'Vitória'; }, null, { timeout: 5000 });
  await m.waitForTimeout(350);
  await m.screenshot({ path: path.join(OUT, '06-match-end-rele-mobile.png') });
  await m.close();

  await browser.close();
  console.log('logs', logs.length ? logs : 'none');
})();
