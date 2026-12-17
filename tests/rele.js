/* Playwright tests for the Réle rule (v7): +1/+2 quedas for an Ace that wins the trick.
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

  /* ---------- 1) human Réle normal: +1 queda, points kept, feedback ---------- */
  {
    const page = await newPage(browser);
    await page.evaluate(function () { try { localStorage.clear(); } catch (e) {} });
    await loadState(page, {
      seed: 201, trump: 'copas', hands: [['A|paus', '2|espadas'], ['7|copas', '4|paus']],
      trick: [{ by: 1, card: '3|paus' }], seen: ['3|paus'], turn: 0, leader: 1, tricksInDeal: 3,
      points: [50, 50], quedas: [0, 0], target: 3
    });
    await page.evaluate(function () {
      window.__srLog = [];
      const el = document.getElementById('sr-live');
      new MutationObserver(function () { if (el.textContent) window.__srLog.push(el.textContent); }).observe(el, { childList: true, characterData: true, subtree: true });
    });
    const res = await page.evaluate(function () { return BISCA_TEST.playBtn(0); });
    await page.waitForTimeout(120);
    ok(res === true, 'réle normal: the Ace of the led suit is accepted as a play');
    const st = await page.evaluate(function () {
      const s = BISCA_TEST.state();
      const toast = Array.from(document.querySelectorAll('.toast')).map(function (t) { return t.textContent; }).join(' | ');
      const fl = document.querySelector('.float-rele');
      const fg = document.querySelector('.float-gain');
      return {
        phase: s.phase, quedas: s.quedas.slice(), points: s.points.slice(), reles: s.reles, turn: s.turn,
        tricks: s.tricksInDeal, dealResult: s.dealResult,
        toast: toast, fast: toast.indexOf('Réle') >= 0,
        releFloat: fl ? fl.textContent : null, gainFloat: fg ? fg.textContent : null,
        dotsOn: document.querySelectorAll('#quedas-you i.on').length,
        srYou: document.getElementById('score-sr-you').textContent,
        pulse: document.querySelector('.score-you').classList.contains('rele-pop'),
        live: (window.__srLog || []).concat(document.getElementById('sr-live').textContent).join(' | '),
        prompt: document.getElementById('trick-prompt').textContent,
        modal: BISCA_TEST.dom().modalOpen
      };
    });
    ok(st.phase === 'play' && st.quedas[0] === 1 && st.quedas[1] === 0, 'réle normal: +1 queda goes straight to the scoreboard (1 x 0)');
    ok(st.points[0] === 61 && st.points[1] === 50 && st.tricks === 4, 'réle normal: card points still counted (61 x 50) and the deal continues');
    ok(st.reles.length === 1 && st.reles[0].by === 0 && st.reles[0].type === 'normal' && st.reles[0].quedas === 1 && st.reles[0].card === 'A|paus', 'réle normal: recorded in state.reles for the ace player');
    ok(st.fast && st.toast.indexOf('+1 queda para você') >= 0, 'réle normal: toast announces "Réle! +1 queda para você" (' + st.toast + ')');
    ok(st.releFloat && /Réle/.test(st.releFloat) && /\+1\s*queda/i.test(st.releFloat), 'réle normal: golden Réle float appears with +1 queda');
    ok(st.gainFloat && st.gainFloat.indexOf('+11') >= 0, 'réle normal: normal trick points float (+11) still shown');
    ok(st.dotsOn === 1 && /Você: 61 pontos, 1 de 3 quedas/.test(st.srYou), 'réle normal: scoreboard dots and sr text updated (1 de 3 quedas)');
    ok(st.pulse, 'réle normal: scoring side pulses to show the bonus');
    ok(/Réle: \+1 queda\./.test(st.live), 'réle normal: aria-live announces the Réle (' + st.live + ')');
    ok(st.dealResult === null && !st.modal, 'réle normal below the target: no deal modal, the trick simply continues');
    await page.close();
  }

  /* ---------- 2) human Réle de trunfo at 1 queda: +2 -> 3, match ends mid-deal ---------- */
  {
    const page = await newPage(browser);
    await page.evaluate(function () { try { localStorage.clear(); } catch (e) {} });
    await loadState(page, {
      seed: 202, trump: 'espadas', vira: '6|espadas', deck: ['6|espadas', '5|paus'],
      hands: [['A|espadas', '2|paus'], ['7|copas', '3|ouros']],
      trick: [{ by: 1, card: '4|copas' }], seen: ['4|copas'], turn: 0, leader: 1, tricksInDeal: 4,
      points: [20, 10], quedas: [1, 0], target: 3, dealNo: 3
    });
    await page.evaluate(function () { return BISCA_TEST.playBtn(0); });
    ok(await waitUntil(page, function () { const d = BISCA_TEST.dom(); return d.modalOpen && d.modalTitle === 'Vitória'; }, null, 4000),
      'réle de trunfo: reaches 3 quedas and opens the victory modal immediately');
    const r = await page.evaluate(function () {
      const s = BISCA_TEST.state();
      const body = document.getElementById('modal-body');
      const texts = Array.from(body.querySelectorAll('*')).filter(function (e) { return !e.children.length; }).map(function (e) { return e.textContent; }).join(' ');
      return {
        phase: s.phase, winner: s.winner, quedas: s.quedas.slice(), points: s.points.slice(),
        dealResult: s.dealResult, history: s.history.length, tricks: s.tricksInDeal,
        reles: s.reles, title: document.getElementById('modal-title').textContent,
        body: texts,
        nextBtn: body.querySelectorAll('[data-action="next-deal"]').length,
        againBtn: body.querySelectorAll('[data-action="play-again"]').length,
        toast: Array.from(document.querySelectorAll('.toast')).map(function (t) { return t.textContent; }).join(' | '),
        releFloat: (document.querySelector('.float-rele') || {}).textContent || '',
        srYou: document.getElementById('score-sr-you').textContent,
        stats: JSON.parse(localStorage.getItem('bisca.stats.v1') || 'null')
      };
    });
    ok(r.phase === 'matchEnd' && r.winner === 0 && r.quedas[0] === 3 && r.quedas[1] === 0, 'réle de trunfo: scoreboard jumps 1 -> 3 and the match ends');
    ok(r.points[0] === 31 && r.points[1] === 10 && r.tricks === 5, 'réle de trunfo: card points still counted (31 x 10)');
    ok(r.reles.length === 1 && r.reles[0].type === 'trunfo' && r.reles[0].quedas === 2 && r.reles[0].by === 0, 'réle de trunfo: recorded as type trunfo, +2 quedas');
    ok(r.dealResult === null && r.history === 0, 'match ended mid-deal: the unfinished deal gets no points-based scoring/history');
    ok(r.title === 'Vitória' && /Partida decidida por/.test(r.body) && /Réle de trunfo \(\.2 quedas\)/.test(r.body.replace(/[\u2212\u2013\u2014-]/, '+')) || /Réle de trunfo/.test(r.body), 'victory modal explains that the match was decided by a Réle de trunfo');
    ok(r.nextBtn === 0 && r.againBtn === 1, 'mid-deal match end: no "Próxima mão" button, only play again/menu');
    ok(/Réle de trunfo! \+2 quedas para você/.test(r.toast), 'réle de trunfo: toast announces +2 quedas (' + r.toast + ')');
    ok(/\+2\s*quedas/i.test(r.releFloat) && /RÉLE DE TRUNFO/i.test(r.releFloat), 'réle de trunfo: golden float shows the trump variant and +2 quedas');
    ok(/Você: 31 pontos, 3 de 3 quedas/.test(r.srYou), 'réle de trunfo: scoreboard sr text shows 3 de 3 quedas');
    const sf = r.stats && r.stats.by ? r.stats.by.medio : null;
    ok(sf && sf.w === 1 && sf.l === 0 && r.stats.w + r.stats.l === 1, 'réle de trunfo: match recorded once in the stats');
    await page.close();
  }

  /* ---------- 3) AI Réle normal: bonus to the opponent, deal modal lists it ---------- */
  {
    const page = await newPage(browser);
    await loadState(page, {
      seed: 203, trump: 'copas', hands: [['3|paus'], ['A|paus']], deck: [], vira: null,
      turn: 0, leader: 0, points: [0, 0], quedas: [0, 0], target: 99
    });
    await page.evaluate(function () { return BISCA_TEST.playBtn(0); });
    ok(await waitUntil(page, function () { const d = BISCA_TEST.dom(); return d.modalOpen && d.modalTitle === 'O oponente levou a mão'; }, null, 4000),
      'AI réle: the deal ends with the opponent winning the hand (modal opens)');
    const r = await page.evaluate(function () {
      const s = BISCA_TEST.state();
      const body = document.getElementById('modal-body').innerText.replace(/\s+/g, ' ');
      return {
        phase: s.phase, quedas: s.quedas.slice(), points: s.points.slice(), reles: s.reles,
        body: body,
        toast: Array.from(document.querySelectorAll('.toast')).map(function (t) { return t.textContent; }).join(' | '),
        srAi: document.getElementById('score-sr-ai').textContent,
        qnums: Array.from(document.querySelectorAll('.q-num')).map(function (e) { return e.textContent; })
      };
    });
    ok(r.phase === 'dealEnd' && r.quedas[0] === 0 && r.quedas[1] === 1 && r.points[1] === 11, 'AI réle: opponent gets +1 queda (0 x 1) and 11 points');
    ok(r.reles.length === 1 && r.reles[0].by === 1 && r.reles[0].type === 'normal', 'AI réle: the bonus belongs to whoever played the Ace (the AI)');
    ok(/Réle nesta mão/.test(r.body) && /Oponente/.test(r.body) && /\+1/.test(r.body), 'deal modal lists the Réle bonus of the hand (' + r.body.slice(0, 200) + ')');
    ok(r.qnums.join('x') === '0x1' && /Oponente: 11 pontos, 1 de 99 quedas/.test(r.srAi), 'deal modal queda board shows 0 x 1 and the sr text matches');
    ok(/Réle! \+1 queda para o oponente/.test(r.toast), 'AI réle: toast announces the opponent bonus (' + r.toast + ')');
    await page.close();
  }

  /* ---------- 4) Ace that loses the trick is not a Réle ---------- */
  {
    const page = await newPage(browser);
    await loadState(page, {
      seed: 204, trump: 'copas', hands: [['A|espadas', '2|paus'], ['6|copas', '4|paus']],
      trick: [{ by: 1, card: '3|copas' }], seen: ['3|copas'], turn: 0, leader: 1, tricksInDeal: 2,
      points: [0, 0], quedas: [0, 0], target: 3
    });
    await page.evaluate(function () { return BISCA_TEST.playBtn(0); });
    await page.waitForTimeout(200);
    const r = await page.evaluate(function () {
      const s = BISCA_TEST.state();
      return {
        quedas: s.quedas.slice(), reles: s.reles.length,
        toasts: Array.from(document.querySelectorAll('.toast')).map(function (t) { return t.textContent; }),
        float: !!document.querySelector('.float-rele'),
        lastWinner: s.lastTrick ? s.lastTrick.winner : null
      };
    });
    ok(r.lastWinner === 1 && r.quedas[0] === 0 && r.quedas[1] === 0 && r.reles === 0, 'off-suit Ace loses the trick: no Réle, no quedas');
    ok(r.toasts.every(function (t) { return t.indexOf('Réle') < 0; }) && !r.float, 'no Réle toast/float when the Ace does not win');
    await page.close();
  }

  /* ---------- 5) rules modal documents the Réle and still fits 1280x720 ---------- */
  {
    const page = await newPage(browser, { width: 1280, height: 720 });
    await page.click('#btn-rules');
    await page.waitForTimeout(420);
    const r = await page.evaluate(function () {
      const sc = document.getElementById('modal-scroll');
      const rele = document.querySelector('.rules-rele');
      const txt = rele ? rele.innerText.replace(/\s+/g, ' ') : '';
      return {
        txt: txt, sh: sc.scrollHeight, ch: sc.clientHeight,
        ox: document.documentElement.scrollWidth - innerWidth,
        sw: sc.scrollWidth, cw: sc.clientWidth
      };
    });
    ok(/Réle/i.test(r.txt) && /normal/i.test(r.txt) && /\+1\s*queda/i.test(r.txt) && /trunfo/i.test(r.txt) && /\+2\s*quedas/i.test(r.txt), 'rules modal has the Réle table (+1 normal / +2 trunfo): ' + r.txt.slice(0, 160));
    ok(/quem jogou o Ás/i.test(r.txt) && /3 quedas/i.test(r.txt) && /termina na hora/i.test(r.txt), 'rules modal states the bonus owner and immediate match end at 3 quedas');
    ok(r.sh <= r.ch + 1, 'rules modal fits 1280x720 without scroll with the new section (' + r.sh + '/' + r.ch + ')');
    ok(r.ox <= 0 && r.sw <= r.cw + 1, 'rules modal has no horizontal overflow');
    await page.close();
  }

  await browser.close();
  if (errors.length) { console.error('errors:\n' + errors.join('\n')); process.exit(1); }
  console.log('PASS  ' + checks + ' checks · ' + TAG + ' · ' + path.basename(FILE));
})().catch(function (e) { console.error('FAIL', e && e.stack || e); console.error('errors so far:\n' + errors.join('\n')); process.exit(1); });
