/* Card style selector & card styles tests. usage: NODE_PATH=$(npm root -g) node tests/card-styles.js [dist/bisca-cs2.html] [tag] */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

const FILE = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'bisca-cs2.html'));
const TAG = process.argv[3] || 'card-styles';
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
  await page.waitForTimeout(350);
  return page;
}

async function setDeal(page, opts) {
  await page.evaluate(function (o) {
    const E = BISCA_TEST.engine;
    const C = function (id) { const q = id.split('|'); return { id: id, r: q[0], s: q[1] }; };
    const st = E.createMatch({ seed: o.seed || 5 });
    st.hands = [o.hand0.map(C), o.hand1.map(C)];
    st.trick = [];
    st.seen = [];
    st.turn = 0; st.leader = 0;
    const used = {};
    st.hands[0].concat(st.hands[1]).forEach(function (c) { used[c.id] = 1; });
    const v = C(o.vira || '6|copas'); used[v.id] = 1;
    st.deck = [v].concat(E.ALL.filter(function (c) { return !used[c.id]; }).map(function (c) { return { id: c.id, r: c.r, s: c.s }; }));
    st.vira = v; st.trump = o.trump || 'copas';
    st.points = [0, 0]; st.quedas = [0, 0]; st.target = 3;
    st.dealNo = 1; st.tricksInDeal = 0;
    st.phase = 'play'; st.dealResult = null; st.history = []; st.lastTrick = null; st.winner = null;
    BISCA_TEST.speed(o.speed == null ? 0 : o.speed);
    BISCA_TEST.loadState(st);
  }, opts);
  await page.waitForTimeout(180);
}

(async () => {
  const browser = await chromium.launch();

  /* ---------- 1) menu selector, persistence, keyboard ---------- */
  {
    const page = await newPage(browser);
    const sem = await page.evaluate(function () {
      const seg = document.querySelector('#style-seg');
      const btns = Array.from(document.querySelectorAll('.style-btn'));
      const fan = Array.from(document.querySelectorAll('#hero-fan .card')).map(function (c) { return c.className; });
      return {
        role: seg ? seg.getAttribute('role') : null,
        label: (document.querySelector('#style-label') || {}).textContent,
        n: btns.length,
        labels: btns.map(function (b) { return b.textContent.trim(); }),
        checked: btns.filter(function (b) { return b.getAttribute('aria-checked') === 'true'; }).map(function (b) { return b.dataset.style; }),
        fan: fan,
        dom: BISCA_TEST.dom().cardStyle,
        prefs: localStorage.getItem('bisca.prefs.v1')
      };
    });
    ok(sem.role === 'radiogroup' && sem.label === 'Estilo das cartas' && sem.n === 3, 'menu exposes the card style radiogroup with 3 options');
    ok(sem.labels.join('|') === 'Clássico|Lusitano|Clube', 'card style options are labelled Clássico, Lusitano, Clube');
    ok(sem.checked.length === 1 && sem.checked[0] === 'classico' && sem.dom === 'classico', 'Clássico is the default card style');
    ok(sem.fan.length === 3 && sem.fan.every(function (c) { return c.indexOf('style-classico') >= 0; }), 'hero fan previews the Clássico style by default');

    await page.click('.style-btn[data-style="lusitano"]');
    await page.waitForTimeout(300);
    let st = await page.evaluate(function () {
      const fan = Array.from(document.querySelectorAll('#hero-fan .card'));
      const last = fan[2];
      return {
        checked: document.querySelector('.style-btn[aria-checked="true"]').dataset.style,
        dom: BISCA_TEST.dom().cardStyle,
        prefs: JSON.parse(localStorage.getItem('bisca.prefs.v1') || '{}').cardStyle,
        fan: fan.map(function (c) { return c.className; }),
        fanCourt: last ? { court: !!last.querySelector('.ls-court'), ribbon: (last.querySelector('.ls-ribbon') || {}).textContent, href: (last.querySelector('.ls-figure use') || { getAttribute: function () { return ''; } }).getAttribute('href') } : null,
        fanIcon: last ? ((last.querySelector('.idx .ico use') || { getAttribute: function () { return ''; } }).getAttribute('href')) : null
      };
    });
    ok(st.checked === 'lusitano' && st.dom === 'lusitano' && st.prefs === 'lusitano', 'clicking Lusitano updates state and persists the preference');
    ok(st.fan.every(function (c) { return c.indexOf('style-lusitano') >= 0; }) && st.fanCourt && st.fanCourt.court && st.fanCourt.ribbon === 'Dama' && st.fanCourt.href === '#ls-dama' && st.fanIcon === '#ls-espadas', 'hero fan previews the Lusitano style live with its own symbols');

    await page.focus('.style-btn[data-style="lusitano"]');
    await page.keyboard.press('ArrowRight');
    st = await page.evaluate(function () { return { checked: document.querySelector('.style-btn[aria-checked="true"]').dataset.style, focus: document.activeElement.dataset.style, dom: BISCA_TEST.dom().cardStyle }; });
    ok(st.checked === 'clube' && st.focus === 'clube' && st.dom === 'clube', 'keyboard: ArrowRight selects Clube and keeps focus');
    await page.keyboard.press('Home');
    st = await page.evaluate(function () { return document.querySelector('.style-btn[aria-checked="true"]').dataset.style; });
    ok(st === 'classico', 'keyboard: Home selects Clássico');
    await page.keyboard.press('ArrowLeft');
    st = await page.evaluate(function () { return { checked: document.querySelector('.style-btn[aria-checked="true"]').dataset.style, focus: document.activeElement.dataset.style }; });
    ok(st.checked === 'clube' && st.focus === 'clube', 'keyboard: ArrowLeft wraps from Clássico to Clube');
    await page.keyboard.press('End');
    st = await page.evaluate(function () { return { checked: document.querySelector('.style-btn[aria-checked="true"]').dataset.style, tabs: Array.from(document.querySelectorAll('.style-btn')).map(function (b) { return b.tabIndex; }) }; });
    ok(st.checked === 'clube' && st.tabs.join(',') === '-1,-1,0', 'card style radios use roving tabindex');

    /* start a match through the real button with Clube selected */
    await page.click('#btn-play');
    await page.waitForTimeout(500);
    const started = await page.evaluate(function () {
      const cards = Array.from(document.querySelectorAll('#player-hand .card'));
      return { screen: BISCA_TEST.dom().screen, style: BISCA_TEST.dom().cardStyle, styles: cards.map(function (c) { return c.dataset.style; }) };
    });
    ok(started.screen === 'game' && started.style === 'clube' && started.styles.length === 3 && started.styles.every(function (s) { return s === 'clube'; }), 'starting a match uses the selected Clube style on every hand card');

    await setDeal(page, { hand0: ['A|ouros', 'D|espadas', 'D|copas'], hand1: ['6|copas', '5|espadas', '4|paus'], vira: '7|copas', trump: 'copas' });
    let game = await page.evaluate(function () {
      const cards = Array.from(document.querySelectorAll('#player-hand .card'));
      const find = function (r, su) { return cards.find(function (c) { return c.classList.contains('rank-' + r) && c.classList.contains('suit-' + su); }) || null; };
      const dsp = find('D', 'espadas');
      const ao = find('A', 'ouros');
      const uses = Array.from(document.querySelectorAll('#screen-game svg use')).map(function (u) { return u.getAttribute('href'); });
      const monte = document.querySelector('#monte-slot .card.back');
      const opps = Array.from(document.querySelectorAll('#opp-hand .card.back'));
      return {
        screen: BISCA_TEST.dom().screen, style: BISCA_TEST.dom().cardStyle,
        styles: cards.map(function (c) { return c.dataset.style; }),
        spines: cards.filter(function (c) { return !!c.querySelector('.cl-spine'); }).length,
        dsp: dsp ? {
          court: !!dsp.querySelector('.cl-court'),
          letter: (dsp.querySelector('.cl-letter') || {}).textContent,
          name: (dsp.querySelector('.cl-name') || {}).textContent,
          crown: !!dsp.querySelector('svg.cl-crown'),
          suit: (dsp.querySelector('.cl-suit use') || { getAttribute: function () { return ''; } }).getAttribute('href')
        } : null,
        ao: ao ? { ace: !!ao.querySelector('.cl-art.cl-ace'), href: (ao.querySelector('.cl-art .pip use') || { getAttribute: function () { return ''; } }).getAttribute('href'), pips: ao.querySelectorAll('.cl-art .pip').length } : null,
        missing: uses.filter(function (h) { return !document.getElementById(String(h).slice(1)); }),
        vira: (document.querySelector('#vira-slot .card') || {}).className || '',
        monte: monte ? { cls: monte.className, dot: !!monte.querySelector('.back-dot') } : null,
        opp: { n: opps.length, styles: opps.map(function (o) { return o.dataset.style; }), dots: opps.filter(function (o) { return !!o.querySelector('.back-dot'); }).length }
      };
    });
    ok(game.styles.length === 3 && game.styles.every(function (s) { return s === 'clube'; }), 'Clube style applies to the whole crafted hand');
    ok(game.spines === 3, 'Clube hand cards render the coloured spine');
    ok(game.dsp && game.dsp.court && game.dsp.letter === 'D' && game.dsp.name === 'Dama' && game.dsp.crown && game.dsp.suit === '#cl-espadas', 'Clube court card shows crown, rank letter, name and suit');
    const upper = await page.evaluate(function () { const n = document.querySelector('#player-hand .cl-name'); return n ? getComputedStyle(n).textTransform : null; });
    ok(upper === 'uppercase', 'Clube court name is displayed uppercase');
    ok(game.ao && game.ao.ace && game.ao.pips === 1 && game.ao.href === '#cl-ouros', 'Clube ace renders a single large suit pip');
    ok(game.vira.indexOf('style-clube') >= 0, 'vira card uses the Clube style');
    ok(game.monte && game.monte.cls.indexOf('style-clube') >= 0 && game.monte.dot, 'monte back uses the Clube style');
    ok(game.opp.n === 3 && game.opp.styles.every(function (s) { return s === 'clube'; }) && game.opp.dots === 3, 'opponent backs use the Clube style');
    ok(game.missing.length === 0, 'all symbol references in the game resolve');

    /* play a card and confirm the trick cards keep the style */
    await page.evaluate(function () { BISCA_TEST.speed(0.3); });
    await page.click('#player-hand .hand-card');
    await waitUntil(page, function () { return document.querySelectorAll('#trick-cards .card').length >= 1; }, null, 1500);
    const trick = await page.evaluate(function () {
      const cards = Array.from(document.querySelectorAll('#trick-cards .card'));
      return { n: cards.length, styles: cards.map(function (c) { return c.dataset.style; }) };
    });
    ok(trick.n >= 1 && trick.styles.every(function (s) { return s === 'clube'; }), 'played cards in the trick zone use the Clube style');
    await waitUntil(page, function () { const s = BISCA_TEST.state(); const d = BISCA_TEST.dom(); return s && s.phase === 'play' && s.turn === 0 && !d.busy && !d.pending; }, null, 6000);

    /* reload: preference persists */
    await page.reload();
    await page.waitForTimeout(400);
    const after = await page.evaluate(function () {
      const fan = Array.from(document.querySelectorAll('#hero-fan .card'));
      return { checked: document.querySelector('.style-btn[aria-checked="true"]').dataset.style, dom: BISCA_TEST.dom().cardStyle, fan: fan.map(function (c) { return c.className; }) };
    });
    ok(after.checked === 'clube' && after.dom === 'clube' && after.fan.every(function (c) { return c.indexOf('style-clube') >= 0; }), 'Clube choice survives a reload');

    /* ---------- 2) Lusitano & Clássico specifics on a crafted deal ---------- */
    await page.click('.style-btn[data-style="lusitano"]');
    await page.waitForTimeout(200);
    await setDeal(page, { hand0: ['A|ouros', 'R|espadas', 'V|paus'], hand1: ['6|copas', '5|espadas', '4|paus'], vira: '7|copas', trump: 'copas' });
    const lu = await page.evaluate(function () {
      const cards = Array.from(document.querySelectorAll('#player-hand .card'));
      const by = function (r) { return cards.find(function (c) { return c.classList.contains('rank-' + r); }); };
      const info = function (c) {
        const court = c.querySelector('.ls-court');
        const rib = c.querySelector('.ls-ribbon');
        const fig = c.querySelector('.ls-figure use');
        const cr = c.getBoundingClientRect();
        const rr = rib ? rib.getBoundingClientRect() : null;
        const cor = court ? court.getBoundingClientRect() : null;
        return {
          cls: c.className, frame: !!c.querySelector('.ls-frame'), court: !!court,
          ribbon: rib ? rib.textContent : null, fig: fig ? fig.getAttribute('href') : null,
          ribbonInsideCard: rr ? (rr.left >= cr.left - .5 && rr.right <= cr.right + .5 && rr.top >= cr.top - .5 && rr.bottom <= cr.bottom + .5) : true,
          ribbonInsideCourt: rr && cor ? (rr.left >= cor.left - .5 && rr.right <= cor.right + .5 && rr.top >= cor.top - .5 && rr.bottom <= cor.bottom + .5) : true,
          icon: (c.querySelector('.idx .ico use') || { getAttribute: function () { return ''; } }).getAttribute('href')
        };
      };
      const ace = by('A');
      return {
        st: cards.map(function (c) { return c.dataset.style; }),
        ki: info(by('R')), va: info(by('V')),
        ace: { ring: !!ace.querySelector('.ls-ace-ring'), art: !!ace.querySelector('.ls-art.ls-ace'), pips: ace.querySelectorAll('.ls-art .pip').length, href: (ace.querySelector('.ls-art .pip use') || { getAttribute: function () { return ''; } }).getAttribute('href') },
        vira: (document.querySelector('#vira-slot .card') || {}).className || '',
        backs: Array.from(document.querySelectorAll('#opp-hand .card.back, #monte-slot .card.back')).map(function (b) { return { cls: b.className, ring: !!b.querySelector('.back-ring') }; })
      };
    });
    ok(lu.st.length === 3 && lu.st.every(function (s) { return s === 'lusitano'; }), 'Lusitano style applies to the whole hand');
    ok(lu.ki.frame && lu.ki.court && lu.ki.ribbon === 'Rei' && lu.ki.fig === '#ls-rei' && lu.ki.icon === '#ls-espadas', 'Lusitano Rei card shows frame, court panel, ribbon and figure');
    ok(lu.va.court && lu.va.ribbon === 'Valete' && lu.va.fig === '#ls-valete', 'Lusitano Valete card shows its own figure and ribbon');
    ok(lu.ki.ribbonInsideCard && lu.ki.ribbonInsideCourt && lu.va.ribbonInsideCard && lu.va.ribbonInsideCourt, 'Lusitano name ribbon stays inside the card and the court panel');
    ok(lu.ace.ring && lu.ace.art && lu.ace.pips === 1 && lu.ace.href === '#ls-ouros', 'Lusitano ace shows the medallion ring and a single suit pip');
    ok(lu.vira.indexOf('style-lusitano') >= 0 && lu.backs.length >= 4 && lu.backs.every(function (b) { return b.cls.indexOf('style-lusitano') >= 0 && b.ring; }), 'Lusitano vira and backs render with their style');

    /* live style switch on an ongoing deal (test hook) */
    await page.evaluate(function () { BISCA_TEST.setStyle('clube'); });
    await page.waitForTimeout(200);
    let sw = await page.evaluate(function () {
      const hand = Array.from(document.querySelectorAll('#player-hand .card'));
      return { style: BISCA_TEST.dom().cardStyle, hand: hand.map(function (c) { return c.dataset.style + ':' + !!c.querySelector('.cl-court') + ':' + !!c.querySelector('.ls-court'); }), vira: (document.querySelector('#vira-slot .card') || {}).dataset.style, opp: (document.querySelector('#opp-hand .card') || {}).dataset.style };
    });
    ok(sw.style === 'clube' && sw.hand.length === 3 && sw.hand.every(function (s) { return s === 'clube:false:false' || s === 'clube:true:false'; }) && sw.hand.some(function (s) { return s.indexOf('clube:true') === 0; }), 'switching style mid-deal re-renders the hand with the new court art and no leftovers');
    ok(sw.vira === 'clube' && sw.opp === 'clube', 'switching style mid-deal re-renders vira and opponent backs');

    sw = await page.evaluate(function () { const r = BISCA_TEST.setStyle('inexistente'); return { ret: r, dom: BISCA_TEST.dom().cardStyle, back: document.querySelector('#player-hand .card').dataset.style }; });
    ok(sw.ret === 'classico' && sw.dom === 'classico' && sw.back === 'classico', 'unknown style names fall back to Clássico');

    const cl = await page.evaluate(function () {
      const cards = Array.from(document.querySelectorAll('#player-hand .card'));
      return { court: cards.filter(function (c) { return !!c.querySelector('.court'); }).length, art: cards.filter(function (c) { return !!c.querySelector('.card-art'); }).length, stray: document.querySelectorAll('#player-hand .ls-court, #player-hand .cl-court').length, icon: (cards[0].querySelector('.idx .ico use') || { getAttribute: function () { return ''; } }).getAttribute('href'), backs: Array.from(document.querySelectorAll('#opp-hand .card.back')).map(function (b) { return !!b.querySelector('.back-inner'); }) };
    });
    ok(cl.court === 2 && cl.art === 1 && cl.stray === 0 && cl.icon.indexOf('#si-') === 0 && cl.backs.every(Boolean), 'Clássico keeps its original markup and symbols when re-selected');

    await page.close();
  }

  /* ---------- 3) responsive: selector targets and fit ---------- */
  for (const vp of [{ name: 'phone', w: 390, h: 844 }, { name: 'small', w: 360, h: 740 }, { name: 'tablet', w: 768, h: 1024 }, { name: 'landscape', w: 844, h: 390 }]) {
    const page = await newPage(browser, { width: vp.w, height: vp.h });
    const m = await page.evaluate(function () {
      const root = document.documentElement;
      const ms = document.querySelector('.menu-screen');
      const btns = Array.from(document.querySelectorAll('.style-btn')).map(function (b) {
        const r = b.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { w: Math.round(r.width), h: Math.round(r.height), l: r.left, r: r.right, t: r.top, b: r.bottom, hit: !!(hit && hit.closest && hit.closest('.style-btn') === b) };
      });
      const seg = document.querySelector('#style-seg').getBoundingClientRect();
      const play = document.querySelector('#btn-play').getBoundingClientRect();
      const label = document.querySelector('.style-label').getBoundingClientRect();
      const fan = document.querySelector('#hero-fan');
      const fanVisible = fan && fan.offsetParent !== null && fan.getBoundingClientRect().width > 0;
      const fanR = fanVisible ? fan.getBoundingClientRect() : null;
      const kick = document.querySelector('.brand-kicker').getBoundingClientRect();
      return {
        ox: root.scrollWidth - innerWidth, oy: root.scrollHeight - innerHeight,
        fits: ms.scrollHeight <= ms.clientHeight + 1,
        btns: btns, seg: { t: seg.top, b: seg.bottom }, play: { t: play.top }, label: { t: label.top, b: label.bottom },
        gapLabel: seg.top - label.bottom, gapPlay: play.top - seg.bottom,
        fanOverlapKicker: fanR ? Math.round(fanR.bottom - kick.top) : null, fanVisible: fanVisible
      };
    });
    ok(m.ox <= 0 && m.oy <= 0, vp.name + ': no page overflow with the style selector (' + m.ox + '/' + m.oy + ')');
    ok(m.fits, vp.name + ': menu fits without vertical scroll with the style selector');
    ok(m.btns.length === 3 && m.btns.every(function (b) { return b.h >= 44 && b.w >= 44 && b.hit && b.l >= -1 && b.r <= vp.w + 1; }), vp.name + ': style targets are at least 44px, on screen and hit-testable');
    ok(m.btns[0].r <= m.btns[1].l + .5 && m.btns[1].r <= m.btns[2].l + .5, vp.name + ': style targets do not overlap');
    ok(m.gapLabel >= 0 && m.gapPlay >= 0 && m.label.t >= 0, vp.name + ': style label and controls stack without overlap');
    ok(m.fanOverlapKicker == null || m.fanOverlapKicker <= 0, vp.name + ': hero fan does not overlap the brand kicker');
    await page.close();
  }

  /* ---------- 4) mobile in-game rendering with the new styles ---------- */
  for (const style of ['lusitano', 'clube']) {
    const page = await newPage(browser, { width: 390, height: 844 });
    await page.click('.style-btn[data-style="' + style + '"]');
    await page.waitForTimeout(200);
    await setDeal(page, { hand0: ['A|ouros', 'D|copas', 'R|espadas'], hand1: ['6|copas', '5|espadas', '4|paus'], vira: '7|copas', trump: 'copas' });
    const g = await page.evaluate(function (style) {
      const cards = Array.from(document.querySelectorAll('#player-hand .card'));
      const info = cards.map(function (c) {
        const cr = c.getBoundingClientRect();
        const out = { w: Math.round(cr.width), h: Math.round(cr.height), style: c.dataset.style };
        const sel = style === 'lusitano' ? ['.ls-frame', '.ls-court', '.ls-ribbon'] : ['.cl-court', '.cl-crown', '.cl-letter', '.cl-rule', '.cl-name', '.cl-suit'];
        out.issues = [];
        sel.forEach(function (s) {
          const e = c.querySelector(s);
          if (!e) return;
          const r = e.getBoundingClientRect();
          if (r.width < 1 || r.height < 1 || r.left < cr.left - .5 || r.right > cr.right + .5 || r.top < cr.top - .5 || r.bottom > cr.bottom + .5) out.issues.push(s + ':' + [r.left - cr.left, r.top - cr.top, r.width, r.height].map(function (n) { return Math.round(n); }).join('/'));
        });
        return out;
      });
      const dom = BISCA_TEST.dom();
      return { cards: info, ox: dom.overflowX, oy: dom.overflowY, style: dom.cardStyle, vira: (document.querySelector('#vira-slot .card') || {}).dataset.style };
    }, style);
    ok(g.style === style && g.cards.length === 3 && g.cards.every(function (c) { return c.style === style && c.w >= 60 && c.h >= 80; }), style + ' mobile: hand cards render at usable size');
    ok(g.cards.every(function (c) { return c.issues.length === 0; }), style + ' mobile: card art stays inside the card bounds' + g.cards.map(function (c) { return ' [' + c.issues.join(' ') + ']'; }).join(''));
    ok(g.ox <= 0 && g.oy <= 0 && g.vira === style, style + ' mobile: no overflow and vira matches the style');
    await page.close();
  }

  await browser.close();
  if (errors.length) { console.error('errors:\n' + errors.join('\n')); process.exit(1); }
  console.log('PASS  ' + checks + ' checks · ' + TAG + ' · ' + path.basename(FILE));
})().catch(function (e) { console.error('FAIL', e && e.stack || e); console.error('errors so far:\n' + errors.join('\n')); process.exit(1); });
