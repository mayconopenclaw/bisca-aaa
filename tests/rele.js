/* Playwright tests for the Réle rule (v8):
   Réle = follower answers the opponent's led 7 with the Ace of the same suit -> +1 queda
   (normal suit) / +2 (7 of trumps). It adds to the scoreboard but never ends the match
   mid-deal: the hand goes on and the target is checked when the hand is complete.
   usage: NODE_PATH=$(npm root -g) node tests/rele.js [dist/bisca-rele.html] [tag] */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');

const FILE = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'bisca-rele.html'));
const TAG = process.argv[3] || 'rele';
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
  page.on('request', function (r) {
    const u = r.url();
    if (!u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')) errors.push('external request: ' + u);
  });
  await page.goto('file://' + FILE);
  await page.waitForTimeout(300);
  return page;
}

async function loadState(page, o) {
  await page.evaluate(function (o) {
    const E = BISCA_TEST.engine;
    const C = function (id) { const p = id.split('|'); return { id: id, r: p[0], s: p[1] }; };
    const st = E.createMatch({ seed: o.seed || 1, difficulty: o.difficulty || 'medio', target: o.target || 3 });
    st.hands = [[].concat(o.hands[0]).map(C), [].concat(o.hands[1]).map(C)];
    st.deck = (o.deck || []).map(C);
    st.vira = o.vira ? C(o.vira) : (st.deck.length ? st.deck[0] : null);
    st.trump = o.trump || 'copas';
    st.trick = (o.trick || []).map(function (t) { return { by: t.by, card: C(t.card) }; });
    st.seen = (o.seen || []).map(C);
    st.turn = o.turn == null ? 0 : o.turn;
    st.leader = o.leader == null ? 0 : o.leader;
    st.tricksInDeal = o.tricksInDeal || 0;
    st.points = o.points || [0, 0];
    st.captured = [0, 0];
    st.quedas = o.quedas || [0, 0];
    st.target = o.target || 3;
    st.dealNo = o.dealNo || 1;
    st.history = [];
    st.reles = [];
    st.dealResult = null;
    st.lastTrick = null;
    st.winner = null;
    st.phase = 'play';
    BISCA_TEST.speed(o.speed == null ? 0.02 : o.speed);
    BISCA_TEST.loadState(st);
  }, o);
  await page.waitForTimeout(160);
}

(async () => {
  const browser = await chromium.launch();

  /* ---------- 1) human Réle normal (+1): points kept, hand continues even at 3 quedas ---------- */
  {
    const page = await newPage(browser);
    await page.evaluate(function () { try { localStorage.clear(); } catch (e) {} });
    await loadState(page, {
      seed: 301, trump: 'copas', hands: [['A|paus', '2|espadas'], ['7|copas', '4|paus']],
      trick: [{ by: 1, card: '7|paus' }], seen: ['7|paus'], turn: 0, leader: 1, tricksInDeal: 4,
      points: [50, 50], quedas: [2, 2], target: 3, dealNo: 2
    });
    await page.evaluate(function () {
      window.__srLog = [];
      const el = document.getElementById('sr-live');
      new MutationObserver(function () { if (el.textContent) window.__srLog.push(el.textContent); }).observe(el, { childList: true, characterData: true, subtree: true });
    });
    const res = await page.evaluate(function () { return BISCA_TEST.playBtn(0); });
    await page.waitForTimeout(150);
    ok(res === true, 'réle normal: the Ace of the same suit over the led 7 is accepted');
    const st = await page.evaluate(function () {
      const s = BISCA_TEST.state();
      const d = BISCA_TEST.dom();
      const toast = Array.from(document.querySelectorAll('.toast')).map(function (t) { return t.textContent; }).join(' | ');
      const fl = document.querySelector('.float-rele');
      const fg = document.querySelector('.float-gain');
      return {
        phase: s.phase, quedas: s.quedas.slice(), points: s.points.slice(), reles: s.reles, turn: s.turn,
        tricks: s.tricksInDeal, dealResult: s.dealResult, winner: s.winner,
        toast: toast, releFloat: fl ? fl.textContent : null, gainFloat: fg ? fg.textContent : null,
        dotsOn: document.querySelectorAll('#quedas-you i.on').length,
        srYou: document.getElementById('score-sr-you').textContent,
        pulse: document.querySelector('.score-you').classList.contains('rele-pop'),
        live: (window.__srLog || []).concat(document.getElementById('sr-live').textContent).join(' | '),
        prompt: document.getElementById('trick-prompt').textContent,
        modal: d.modalOpen, title: d.modalTitle
      };
    });
    ok(st.phase === 'play' && st.winner === null && !st.modal && st.title === null,
      'réle normal: reaching 3 quedas via Réle does NOT end the match mid-deal — the hand continues');
    ok(st.quedas[0] === 3 && st.quedas[1] === 2, 'réle normal: +1 queda goes straight to the scoreboard (3 x 2)');
    ok(st.points[0] === 71 && st.points[1] === 50 && st.tricks === 5, 'réle normal: card points still counted (7=10 + Ace=11 -> 71 x 50)');
    ok(st.reles.length === 1 && st.reles[0].by === 0 && st.reles[0].type === 'normal' && st.reles[0].quedas === 1 &&
      st.reles[0].card === 'A|paus' && st.reles[0].over === '7|paus', 'réle normal: recorded for the Ace player, over the led 7');
    ok(st.turn === 0 && st.dealResult === null && st.modal === false, 'réle normal: the winner of the trick still leads the next trick, no modal');
    ok(/Réle! \+1 queda para você/.test(st.toast), 'réle normal: toast announces "Réle! +1 queda para você" (' + st.toast + ')');
    ok(st.releFloat && /Réle/.test(st.releFloat) && /\+1\s*queda/i.test(st.releFloat), 'réle normal: golden Réle float appears with +1 queda');
    ok(st.gainFloat && st.gainFloat.indexOf('+21') >= 0, 'réle normal: normal trick points float (+21) still shown');
    ok(st.dotsOn === 3 && /Você: 71 pontos, 3 de 3 quedas/.test(st.srYou), 'réle normal: scoreboard dots and sr text updated (3 de 3 quedas)');
    ok(st.pulse, 'réle normal: scoring side pulses to show the bonus');
    ok(/Réle: \+1 queda\./.test(st.live), 'réle normal: aria-live announces the Réle (' + st.live + ')');
    await page.waitForTimeout(300);
    ok(!(await page.evaluate(function () { return BISCA_TEST.dom().modalOpen; })), 'réle normal: still no modal after the animation settles');
    await page.close();
  }

  /* ---------- 2) match ends only when the hand is complete (Réle de trunfo at hand end) ---------- */
  {
    const page = await newPage(browser);
    await page.evaluate(function () { try { localStorage.clear(); } catch (e) {} });
    await loadState(page, {
      seed: 302, trump: 'espadas', deck: [], vira: null,
      hands: [['A|espadas'], []], trick: [{ by: 1, card: '7|espadas' }], seen: ['7|espadas'],
      turn: 0, leader: 1, tricksInDeal: 19, points: [0, 0], quedas: [1, 2], target: 3, dealNo: 3
    });
    await page.evaluate(function () { return BISCA_TEST.playBtn(0); });
    ok(await waitUntil(page, function () { const d = BISCA_TEST.dom(); return d.modalOpen && d.modalTitle === 'Vitória'; }, null, 4000),
      'réle de trunfo at the last trick: the hand ends, the targets are checked and the victory modal opens');
    const r = await page.evaluate(function () {
      const s = BISCA_TEST.state();
      const body = document.getElementById('modal-body').innerText.replace(/\s+/g, ' ');
      return {
        phase: s.phase, winner: s.winner, quedas: s.quedas.slice(), points: s.points.slice(),
        dealResult: s.dealResult, history: s.history.length, tricks: s.tricksInDeal, reles: s.reles,
        title: document.getElementById('modal-title').textContent, body: body,
        nextBtn: document.querySelectorAll('#modal-body [data-action="next-deal"]').length,
        againBtn: document.querySelectorAll('#modal-body [data-action="play-again"]').length,
        toast: Array.from(document.querySelectorAll('.toast')).map(function (t) { return t.textContent; }).join(' | '),
        releFloat: (document.querySelector('.float-rele') || {}).textContent || '',
        srYou: document.getElementById('score-sr-you').textContent,
        stats: JSON.parse(localStorage.getItem('bisca.stats.v1') || 'null')
      };
    });
    ok(r.phase === 'matchEnd' && r.winner === 0 && r.quedas[0] === 3 && r.quedas[1] === 2 && r.tricks === 20,
      'réle de trunfo: scoreboard jumps 1 -> 3 and the match ends only after the 20th trick');
    ok(r.points[0] === 21 && r.points[1] === 0, 'réle de trunfo: card points still counted (21 x 0)');
    ok(r.reles.length === 1 && r.reles[0].type === 'trunfo' && r.reles[0].quedas === 2 && r.reles[0].by === 0 &&
      r.reles[0].over === '7|espadas', 'réle de trunfo: recorded as type trunfo, +2 quedas, over the 7 of trumps');
    ok(r.dealResult !== null && r.history === 1, 'the finished hand is scored as usual (history entry exists)');
    ok(r.dealResult && r.dealResult.gain[0] === 0 && r.dealResult.gain[1] === 0, 'hand 21 x 0 awards no points-based queda');
    ok(r.title === 'Vitória' && /Você 21 × 0 Oponente/.test(r.body), 'victory modal shows the completed hand score (21 x 0) and final quedas');
    ok(/Réles na última mão/.test(r.body) && /Você \+2/.test(r.body) && !/decidida por/i.test(r.body),
      'victory modal lists the Réles of the last hand instead of claiming the match ended mid-deal');
    ok(r.nextBtn === 0 && r.againBtn === 1, 'match end: no "Próxima mão" button, only play again/menu');
    ok(/Réle de trunfo! \+2 quedas para você/.test(r.toast), 'réle de trunfo: toast announces +2 quedas (' + r.toast + ')');
    ok(/\+2\s*quedas/i.test(r.releFloat) && /RÉLE DE TRUNFO/i.test(r.releFloat), 'réle de trunfo: golden float shows the trump variant and +2 quedas');
    ok(/Você: 21 pontos, 3 de 3 quedas/.test(r.srYou), 'réle de trunfo: scoreboard sr text shows 3 de 3 quedas');
    const sf = r.stats && r.stats.by ? r.stats.by.medio : null;
    ok(sf && sf.w === 1 && sf.l === 0 && r.stats.w + r.stats.l === 1, 'réle de trunfo: match recorded once in the stats');
    await page.close();
  }

  /* ---------- 3) AI Réle normal -> deal modal lists it; low-score copy is not "60 a 60" ---------- */
  {
    const page = await newPage(browser);
    await loadState(page, {
      seed: 303, trump: 'copas', hands: [['7|paus'], ['A|paus']], deck: [], vira: null,
      turn: 0, leader: 0, points: [0, 0], quedas: [0, 0], target: 99
    });
    await page.evaluate(function () { return BISCA_TEST.playBtn(0); });
    ok(await waitUntil(page, function () { const d = BISCA_TEST.dom(); return d.modalOpen && d.modalTitle === 'O oponente levou a mão'; }, null, 4000),
      'AI réle: the human leads the 7, the AI answers with the Ace, wins the hand and the deal modal opens');
    const r = await page.evaluate(function () {
      const s = BISCA_TEST.state();
      const body = document.getElementById('modal-body').innerText.replace(/\s+/g, ' ');
      return {
        phase: s.phase, quedas: s.quedas.slice(), points: s.points.slice(), reles: s.reles, body: body,
        toast: Array.from(document.querySelectorAll('.toast')).map(function (t) { return t.textContent; }).join(' | '),
        srAi: document.getElementById('score-sr-ai').textContent,
        qnums: Array.from(document.querySelectorAll('.q-num')).map(function (e) { return e.textContent; })
      };
    });
    ok(r.phase === 'dealEnd' && r.quedas[0] === 0 && r.quedas[1] === 1 && r.points[1] === 21, 'AI réle: opponent gets +1 queda (0 x 1) and 21 points');
    ok(r.reles.length === 1 && r.reles[0].by === 1 && r.reles[0].type === 'normal' && r.reles[0].over === '7|paus', 'AI réle: bonus belongs to whoever played the Ace over the 7 (the AI)');
    ok(/Réle nesta mão/.test(r.body) && /Oponente/.test(r.body) && /\+1/.test(r.body), 'deal modal lists the Réle bonus of the hand');
    ok(/Nenhum dos dois chegou a 61 pontos/.test(r.body) && !/60 a 60/.test(r.body), 'deal modal no longer says "60 a 60" for a low 0 x 21 hand');
    ok(r.qnums.join('x') === '0x1' && /Oponente: 21 pontos, 1 de 99 quedas/.test(r.srAi), 'deal modal queda board shows 0 x 1 and the sr text matches');
    ok(/Réle! \+1 queda para o oponente/.test(r.toast), 'AI réle: toast announces the opponent bonus (' + r.toast + ')');
    await page.close();
  }

  /* ---------- 4) NO Réle when the Ace wins without the 7 (the reported bug) ---------- */
  {
    const page = await newPage(browser);
    await loadState(page, {
      seed: 304, trump: 'copas', hands: [['A|paus', '2|espadas'], ['7|copas', '4|paus']],
      trick: [{ by: 1, card: '3|paus' }], seen: ['3|paus'], turn: 0, leader: 1, tricksInDeal: 2,
      points: [0, 0], quedas: [0, 0], target: 3
    });
    await page.evaluate(function () { return BISCA_TEST.playBtn(0); });
    await page.waitForTimeout(250);
    const r = await page.evaluate(function () {
      const s = BISCA_TEST.state();
      return {
        quedas: s.quedas.slice(), points: s.points.slice(), reles: s.reles.length,
        lastWinner: s.lastTrick ? s.lastTrick.winner : null,
        toasts: Array.from(document.querySelectorAll('.toast')).map(function (t) { return t.textContent; }),
        float: !!document.querySelector('.float-rele'),
        live: document.getElementById('sr-live').textContent,
        prompt: document.getElementById('trick-prompt').textContent
      };
    });
    ok(r.lastWinner === 0 && r.points[0] === 11 && r.quedas[0] === 0 && r.quedas[1] === 0 && r.reles === 0,
      'Ace of the led suit winning over a 3 (no 7): NOT a Réle — no quedas awarded');
    ok(r.toasts.every(function (t) { return t.indexOf('Réle') < 0; }) && !r.float && r.live.indexOf('Réle') < 0,
      'no Réle toast/float/aria-live when there is no 7 in the trick');
    ok(/Você abre a vaza/.test(r.prompt), 'the human won the trick normally and leads the next one');

    // trump Ace over a non-7 also gives no Réle
    await loadState(page, {
      seed: 305, trump: 'copas', hands: [['A|copas', '2|espadas'], ['7|ouros', '4|paus']],
      trick: [{ by: 1, card: '3|copas' }], seen: ['3|copas'], turn: 0, leader: 1, tricksInDeal: 2,
      points: [0, 0], quedas: [0, 0], target: 3
    });
    await page.evaluate(function () { return BISCA_TEST.playBtn(0); });
    await page.waitForTimeout(250);
    const r2 = await page.evaluate(function () {
      const s = BISCA_TEST.state();
      return { quedas: s.quedas.slice(), reles: s.reles.length, lastWinner: s.lastTrick ? s.lastTrick.winner : null, float: !!document.querySelector('.float-rele') };
    });
    ok(r2.lastWinner === 0 && r2.quedas[0] === 0 && r2.quedas[1] === 0 && r2.reles === 0 && !r2.float,
      'Ace of trumps winning over a 3 (no 7 of trumps): also NOT a Réle');
    await page.close();
  }

  /* ---------- 5) rules modal documents the corrected Réle and still fits 1280x720 ---------- */
  {
    const page = await newPage(browser, { width: 1280, height: 720 });
    await page.click('#btn-rules');
    await page.waitForTimeout(420);
    const r = await page.evaluate(function () {
      const sc = document.getElementById('modal-scroll');
      const rele = document.querySelector('.rules-rele');
      const txt = rele ? rele.innerText.replace(/\s+/g, ' ') : '';
      return { txt: txt, sh: sc.scrollHeight, ch: sc.clientHeight, ox: document.documentElement.scrollWidth - innerWidth, sw: sc.scrollWidth, cw: sc.clientWidth };
    });
    ok(/puxa o\s+7/i.test(r.txt) && /Ás do mesmo naipe/i.test(r.txt) && /Réle/i.test(r.txt), 'rules modal: Réle is defined as the Ace of the same suit over the led 7');
    ok(/normal/i.test(r.txt) && /\+1\s*queda/i.test(r.txt) && /trunfo/i.test(r.txt) && /\+2\s*quedas/i.test(r.txt), 'rules modal has the Réle table (+1 normal / +2 trunfo)');
    ok(/não encerra a partida na hora/i.test(r.txt) && /3 quedas/i.test(r.txt), 'rules modal: Réle does not end the match immediately (checked at hand end)');
    ok(r.sh <= r.ch + 1, 'rules modal fits 1280x720 without scroll with the new section (' + r.sh + '/' + r.ch + ')');
    ok(r.ox <= 0 && r.sw <= r.cw + 1, 'rules modal has no horizontal overflow');
    await page.close();
  }

  await browser.close();
  if (errors.length) { console.error('errors:\n' + errors.join('\n')); process.exit(1); }
  console.log('PASS  ' + checks + ' checks · ' + TAG + ' · ' + path.basename(FILE));
})().catch(function (e) { console.error('FAIL', e && e.stack || e); console.error('errors so far:\n' + errors.join('\n')); process.exit(1); });
