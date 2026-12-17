/* Playwright accessibility tests for Bisca.
   usage: NODE_PATH=$(npm root -g) node tests/a11y.js [dist/bisca-r2c.html] [tag]
   Covers: touch targets, key-text contrast, keyboard focus trap/return, ARIA, reduced motion,
   viewports 360x740 / 390x844 / 768x1024 / 844x390, console errors and external requests. */
'use strict';
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');

const FILE = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'bisca-r2c.html'));
const TAG = process.argv[3] || 'a11y';
const errors = [];
let checks = 0;

function ok(cond, msg) { assert.ok(cond, msg); checks++; }

async function waitUntil(page, fn, arg, timeout) {
  const start = Date.now();
  while (Date.now() - start < (timeout || 6000)) {
    if (await page.evaluate(fn, arg)) return true;
    await page.waitForTimeout(40);
  }
  return false;
}

async function newPage(browser, viewport, extra) {
  const ctx = await browser.newContext(Object.assign({ viewport: viewport || { width: 1280, height: 800 } }, extra || {}));
  const page = await ctx.newPage();
  page.on('console', function (m) { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', function (e) { errors.push('pageerror: ' + e.message); });
  page.on('request', function (r) {
    const u = r.url();
    if (!u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')) errors.push('external request: ' + u);
  });
  await page.goto('file://' + FILE);
  await page.waitForTimeout(320);
  return { ctx, page };
}

async function setDeal(page, opts) {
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
      const v = C(o.vira || '6|copas'); used[v.id] = 1;
      st.deck = [v].concat(E.ALL.filter(function (c) { return !used[c.id]; }).map(function (c) { return { id: c.id, r: c.r, s: c.s }; }));
    } else {
      st.deck = (o.deck || []).map(C);
    }
    st.vira = o.vira ? C(o.vira) : (st.deck.length ? st.deck[0] : null);
    st.trump = o.trump || 'copas';
    st.points = o.points || [0, 0]; st.quedas = o.quedas || [0, 0]; st.target = o.target || 3;
    st.dealNo = o.dealNo || 1; st.tricksInDeal = o.tricksInDeal == null ? 0 : o.tricksInDeal;
    st.phase = 'play'; st.dealResult = null; st.history = []; st.lastTrick = null; st.winner = null;
    if (o.difficulty) st.difficulty = o.difficulty;
    BISCA_TEST.speed(o.speed == null ? 0 : o.speed);
    BISCA_TEST.loadState(st);
  }, opts);
  await page.waitForTimeout(140);
}

async function settleHuman(page, timeout) {
  return waitUntil(page, function () {
    const s = BISCA_TEST.state(); const d = BISCA_TEST.dom();
    return !!s && s.phase === 'play' && s.turn === 0 && !d.busy && !d.pending && !d.modalOpen;
  }, null, timeout || 6000);
}

/* ---------- contrast helpers (WCAG 2.x relative luminance) ---------- */
function parseColor(css) {
  const m = /rgba?\(([^)]+)\)/.exec(css);
  if (!m) throw new Error('unsupported color: ' + css);
  const p = m[1].split(',').map(function (x) { return parseFloat(x); });
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
}
function relLum(rgb) {
  const c = [rgb.r, rgb.g, rgb.b].map(function (v) {
    v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function ratioBlend(fgCss, bgHex) {
  const fg = parseColor(fgCss);
  const bg = { r: parseInt(bgHex.slice(1, 3), 16), g: parseInt(bgHex.slice(3, 5), 16), b: parseInt(bgHex.slice(5, 7), 16) };
  const eff = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
  const l1 = relLum(eff), l2 = relLum(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/* selectors + measured effective backdrop (sampled from rendered pixels; see reviews/r2-a11y.md) */
const MENU_TEXT = [
  ['.menu-credit', '#020d09'], ['.menu-foot', '#071f16'], ['.field-label', '#0a2c20'],
  ['.brand-kicker', '#0e3e2d'], ['.diff-hint', '#0a2b1f'], ['.seg-btn[aria-checked="false"]', '#071d14'],
  ['.style-btn[aria-checked="false"]', '#071d14'], ['.style-label', '#0a2b1f']
];
const RULES_TEXT = [
  ['.modal-kicker', '#0f3527'], ['.rules-lead', '#0e3527'], ['.rules-sec p', '#0b291f'], ['.val span', '#082118']
];
const STATS_TEXT = [
  ['.stat span', '#082319'], ['.diff-row .wl', '#071e16'], ['.modal-kicker', '#0e3527']
];
const GAME_TEXT = [
  ['.hand-hint', '#09251b'], ['.score-target', '#091d15'], ['.zone-label', '#112e21'],
  ['.seat-name', '#253c2d'], ['.seat-status', '#294737'], ['.trump-kicker', '#172e21']
];
const DEAL_TEXT = [[ '.turn-pill', '#07140e' ], ['.modal-kicker', '#0f3527']];

async function contrastPage(page, pairs, minRatio) {
  const out = [];
  for (const pair of pairs) {
    const c = await page.evaluate(function (sel) {
      const el = document.querySelector(sel);
      if (!el || !el.offsetParent) return null;
      const cs = getComputedStyle(el);
      return { color: cs.color, fs: parseFloat(cs.fontSize), fw: cs.fontWeight, text: (el.textContent || '').trim().slice(0, 24) };
    }, pair[0]);
    assert.ok(c, 'contrast probe missing or hidden: ' + pair[0]);
    const r = ratioBlend(c.color, pair[1]);
    out.push({ sel: pair[0], ratio: r, bg: pair[1], color: c.color, fs: c.fs, fw: c.fw, text: c.text });
    ok(r >= (minRatio || 4.5), 'contrast ' + pair[0] + ' = ' + r.toFixed(2) + ':1 (min ' + (minRatio || 4.5) + ':1) on ' + pair[1]);
  }
  return out;
}

/* ---------- layout / target probes ---------- */
async function targetProbe(page, selectors) {
  return page.evaluate(function (sels) {
    const out = {};
    sels.forEach(function (sel) {
      out[sel] = Array.from(document.querySelectorAll(sel)).filter(function (el) {
        return !el.hidden && el.offsetParent !== null;
      }).map(function (el) {
        const b = el.getBoundingClientRect();
        const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
        const hit = document.elementFromPoint(cx, cy);
        return {
          w: Math.round(b.width * 10) / 10, h: Math.round(b.height * 10) / 10,
          x: b.left, y: b.top, r: b.right, b: b.bottom,
          hit: !!(hit && (hit === el || el.contains(hit) || (hit.closest && hit.closest(sel) === el)))
        };
      });
    });
    return out;
  }, selectors);
}

function assertTargets(map, label) {
  Object.keys(map).forEach(function (sel) {
    const list = map[sel];
    if (!list.length) return;
    list.forEach(function (t, i) {
      ok(t.w >= 44 && t.h >= 44, label + ': target ' + sel + '[' + i + '] is ' + t.w + 'x' + t.h + ' (<44)');
    });
  });
}

(async () => {
  const browser = await chromium.launch();
  try {
    /* ============================================================
       1) viewports: touch targets, overflow, small screens/landscape
       ============================================================ */
    const VPS = [
      { name: '390x844', w: 390, h: 844 },
      { name: '360x740', w: 360, h: 740 },
      { name: '768x1024', w: 768, h: 1024 },
      { name: '844x390', w: 844, h: 390 }
    ];
    for (const vp of VPS) {
      const { ctx, page } = await newPage(browser, { width: vp.w, height: vp.h }, { hasTouch: true, isMobile: vp.w < 900 });
      /* menu */
      const menu = await page.evaluate(function () {
        const root = document.documentElement;
        const ms = document.querySelector('.menu-screen');
        const R = function (sel) { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom }; };
        return {
          ox: root.scrollWidth - innerWidth, oy: root.scrollHeight - innerHeight,
          scrollTop: ms.scrollTop, sh: ms.scrollHeight, ch: ms.clientHeight,
          play: R('#btn-play'), last: R('.menu-foot')
        };
      });
      ok(menu.ox <= 0 && menu.oy <= 0, vp.name + ': menu has no page overflow (' + menu.ox + '/' + menu.oy + ')');
      ok(menu.sh <= menu.ch + 1, vp.name + ': menu fits without vertical scroll (' + menu.sh + '/' + menu.ch + ')');
      ok(menu.play && menu.play.b <= vp.h + 1 && menu.last && menu.last.b <= vp.h + 1, vp.name + ': menu controls and footer stay on screen');
      let tg = await targetProbe(page, ['#btn-sound-menu', '.seg-btn', '.style-btn', '#btn-play', '#btn-rules', '#btn-stats']);
      assertTargets(tg, vp.name + ' menu');
      ok(tg['.seg-btn'].length === 3 && tg['.seg-btn'].every(function (t) { return t.hit; }), vp.name + ': menu targets are hit-testable');
      ok(tg['.style-btn'].length === 3 && tg['.style-btn'].every(function (t) { return t.hit; }), vp.name + ': card style targets are hit-testable');

      /* game in swap-available state (also covers hand + swap targets) */
      await setDeal(page, {
        seed: 91, hand0: ['2|copas', 'A|ouros', '3|paus'], hand1: ['5|espadas', '6|paus', '4|paus'],
        fillDeck: true, vira: '7|copas', trump: 'copas', speed: 0
      });
      const game = await page.evaluate(function () {
        const root = document.documentElement;
        const R = function (sel) { const el = document.querySelector(sel); if (!el || el.hidden || !el.offsetParent) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), b: Math.round(b.bottom) }; };
        const rects = {};
        ['.topbar', '.scoreboard', '.seat-opp', '.table-center', '.trick-zone', '.deck-zone', '.seat-player', '.player-bar', '#player-hand'].forEach(function (s) { rects[s] = R(s); });
        const vw = innerWidth, vh = innerHeight;
        const off = Object.keys(rects).filter(function (k) {
          const q = rects[k];
          return !q || q.x < -1 || q.r > vw + 1 || q.y < -1 || q.b > vh + 1;
        });
        const cards = Array.from(document.querySelectorAll('.hand-card')).map(function (el) {
          const b = el.getBoundingClientRect();
          const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          return { w: Math.round(b.width), h: Math.round(b.height), b: b.bottom, hit: !!(hit && hit.closest && hit.closest('.hand-card') === el), illegal: el.classList.contains('illegal') };
        });
        return { ox: root.scrollWidth - innerWidth, oy: root.scrollHeight - innerHeight, vw: vw, vh: vh, rects: rects, off: off, cards: cards, swapVisible: !document.querySelector('#btn-swap').hidden };
      });
      ok(game.ox <= 0 && game.oy <= 0, vp.name + ': game has no page overflow (' + game.ox + '/' + game.oy + ')');
      ok(game.off.length === 0, vp.name + ': all game regions inside viewport (off: ' + game.off.join(',') + ')');
      ok(game.cards.length === 3 && game.cards.every(function (c) { return c.hit && c.b <= vp.h + 1; }), vp.name + ': every hand card is in-viewport and hit-testable');
      ok(game.swapVisible, vp.name + ': swap button visible in swap state');
      tg = await targetProbe(page, ['#btn-home', '#btn-rules-game', '#btn-sound', '.hand-card', '#btn-swap']);
      assertTargets(tg, vp.name + ' game');
      ok(tg['#btn-swap'].every(function (t) { return t.hit; }), vp.name + ': swap button hit-testable');

      /* rules modal */
      await page.click('#btn-rules-game');
      await page.waitForTimeout(420);
      const mod = await page.evaluate(function () {
        const card = document.querySelector('.modal-card');
        const b = card.getBoundingClientRect();
        const dlg = card.getAttribute('role'), lbl = card.getAttribute('aria-labelledby'), title = document.getElementById('modal-title');
        const sc = document.getElementById('modal-scroll');
        const close = document.getElementById('modal-close');
        const cr = close.getBoundingClientRect();
        const visible = Array.from(document.querySelectorAll('#modal-body .btn')).filter(function (el) { return el.offsetParent; }).map(function (el) { const q = el.getBoundingClientRect(); return { w: q.width, h: q.height }; });
        return {
          x: b.left, y: b.top, r: b.right, b: b.bottom, vw: innerWidth, vh: innerHeight,
          dlg: dlg, lbl: lbl, titleTag: title ? title.tagName : null, titleId: title ? title.id : null,
          close: { w: cr.width, h: cr.height, x: cr.left, r: cr.right, y: cr.top, b: cr.bottom },
          btnMin: visible.reduce(function (m, v) { return Math.min(m, v.w, v.h); }, 999),
          ox: document.documentElement.scrollWidth - innerWidth, oy: document.documentElement.scrollHeight - innerHeight,
          scrollW: sc.scrollWidth, clientW: sc.clientWidth
        };
      });
      ok(mod.dlg === 'dialog' && mod.lbl === 'modal-title' && mod.titleId === 'modal-title' && mod.titleTag === 'H2', vp.name + ': rules modal is a labelled dialog with h2 title');
      ok(mod.x >= -1 && mod.y >= -1 && mod.r <= mod.vw + 1 && mod.b <= mod.vh + 1, vp.name + ': rules modal card fits the viewport');
      ok(mod.close.w >= 44 && mod.close.h >= 44, vp.name + ': modal close target >=44 (' + mod.close.w + 'x' + mod.close.h + ')');
      ok(mod.btnMin >= 44, vp.name + ': modal buttons >=44 (' + mod.btnMin + ')');
      ok(mod.ox <= 0 && mod.oy <= 0 && mod.scrollW <= mod.clientW + 1, vp.name + ': modal has no overflow');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
      ok(!(await page.evaluate(function () { return BISCA_TEST.dom().modalOpen; })), vp.name + ': Esc closes the rules modal');
      await ctx.close();
    }

    /* ============================================================
       2) desktop: menu semantics, contrast (menu/rules/stats), keyboard, focus trap/return
       ============================================================ */
    {
      const { ctx, page } = await newPage(browser, { width: 1280, height: 800 });
      const sem = await page.evaluate(function () {
        const menu = document.querySelector('#screen-menu');
        const h1 = document.querySelector('h1');
        const rg = document.querySelector('#difficulty-seg');
        const radios = Array.from(document.querySelectorAll('.seg-btn'));
        const srg = document.querySelector('#style-seg');
        const sradios = Array.from(document.querySelectorAll('.style-btn'));
        return {
          tag: menu.tagName, label: menu.getAttribute('aria-label'),
          srgRole: srg ? srg.getAttribute('role') : null, srgLabel: srg ? srg.getAttribute('aria-labelledby') : null,
          styleLabel: (document.querySelector('#style-label') || {}).textContent || null,
          sradios: sradios.map(function (b) { return { role: b.getAttribute('role'), checked: b.getAttribute('aria-checked'), tab: b.tabIndex, style: b.dataset.style }; }),
          h1: h1 ? h1.tagName + ':' + h1.textContent.trim() : null,
          rgRole: rg.getAttribute('role'), rgLabel: rg.getAttribute('aria-label'), desc: rg.getAttribute('aria-describedby'),
          radios: radios.map(function (b) { return { role: b.getAttribute('role'), checked: b.getAttribute('aria-checked'), tab: b.tabIndex }; }),
          sound: { label: document.querySelector('#btn-sound-menu').getAttribute('aria-label'), pressed: document.querySelector('#btn-sound-menu').getAttribute('aria-pressed') },
          svgs: Array.from(document.querySelectorAll('svg')).filter(function (s) { return s.getAttribute('aria-hidden') !== 'true' && !s.closest('[aria-hidden="true"]'); }).length
        };
      });
      ok(sem.tag === 'MAIN' && sem.label === 'Menu principal', 'menu is a labelled main landmark');
      ok(sem.h1 === 'H1:Bisca', 'menu has the single h1 "Bisca"');
      ok(sem.rgRole === 'radiogroup' && sem.rgLabel === 'Dificuldade do oponente' && sem.desc === 'diff-hint', 'difficulty radiogroup is labelled and described');
      ok(sem.radios.every(function (r) { return r.role === 'radio'; }) && sem.radios.filter(function (r) { return r.checked === 'true'; }).length === 1, 'difficulty radios have one checked item');
      ok(sem.radios.filter(function (r) { return r.tab === 0; }).length === 1 && sem.radios.filter(function (r) { return r.tab === -1; }).length === 2, 'difficulty radios use roving tabindex');
      ok(sem.srgRole === 'radiogroup' && sem.srgLabel === 'style-label' && sem.styleLabel === 'Estilo das cartas', 'card style radiogroup is labelled');
      ok(sem.sradios.length === 3 && sem.sradios.every(function (r) { return r.role === 'radio'; }) && sem.sradios.filter(function (r) { return r.checked === 'true'; }).length === 1 && sem.sradios.filter(function (r) { return r.tab === 0; }).length === 1, 'card style radios have one checked item and roving tabindex');
      ok(sem.sound.pressed === 'true' && sem.sound.label === 'Desativar som', 'menu sound button exposes aria-pressed and label');
      ok(sem.svgs === 0, 'all decorative svgs are aria-hidden');

      const menuContrast = await contrastPage(page, MENU_TEXT);

      /* keyboard: Tab order, seg arrows, sound Space/Enter, focus ring */
      let segFocused = false;
      for (let i = 0; i < 6; i++) {
        await page.keyboard.press('Tab');
        const cls = await page.evaluate(function () { return String(document.activeElement.className || ''); });
        if (cls.indexOf('seg-btn') >= 0) { segFocused = true; break; }
      }
      ok(segFocused, 'keyboard: Tab reaches the difficulty radios');
      const segRing = await page.evaluate(function () { const cs = getComputedStyle(document.activeElement); return { style: cs.outlineStyle, w: parseFloat(cs.outlineWidth) }; });
      ok(segRing.style === 'solid' && segRing.w > 0, 'keyboard: focused segment shows a visible focus ring');
      const checkedBefore = await page.evaluate(function () { return document.activeElement.dataset.diff; });
      await page.keyboard.press('ArrowRight');
      let segNow = await page.evaluate(function () {
        const d = document.activeElement;
        return { diff: d.dataset.diff, checked: d.getAttribute('aria-checked'), hint: document.getElementById('diff-hint').textContent };
      });
      ok(segNow.checked === 'true' && segNow.diff !== checkedBefore && segNow.hint.length > 0, 'keyboard: ArrowRight selects the next difficulty and updates the hint');
      await page.keyboard.press('Home');
      segNow = await page.evaluate(function () { return { diff: document.activeElement.dataset.diff, checked: document.activeElement.getAttribute('aria-checked') }; });
      ok(segNow.diff === 'facil' && segNow.checked === 'true', 'keyboard: Home selects the first difficulty');
      await page.keyboard.press('End');
      segNow = await page.evaluate(function () { return document.activeElement.dataset.diff; });
      ok(segNow === 'dificil', 'keyboard: End selects the last difficulty');
      await page.click('.seg-btn[data-diff="medio"]');

      /* card style radios: Tab from the difficulty controls reaches the checked style */
      await page.focus('.seg-btn[data-diff="medio"]');
      await page.keyboard.press('Tab');
      let stNow = await page.evaluate(function () { const d = document.activeElement; return { style: d.dataset.style || null, checked: d.getAttribute('aria-checked') }; });
      ok(stNow.style === 'classico' && stNow.checked === 'true', 'keyboard: Tab reaches the checked card style radio');
      await page.keyboard.press('ArrowRight');
      stNow = await page.evaluate(function () { const d = document.activeElement; return { style: d.dataset.style, checked: d.getAttribute('aria-checked'), dom: BISCA_TEST.dom().cardStyle }; });
      ok(stNow.style === 'lusitano' && stNow.checked === 'true' && stNow.dom === 'lusitano', 'keyboard: ArrowRight selects Lusitano card style');
      await page.keyboard.press('End');
      stNow = await page.evaluate(function () { return { style: document.activeElement.dataset.style, checked: document.activeElement.getAttribute('aria-checked') }; });
      ok(stNow.style === 'clube' && stNow.checked === 'true', 'keyboard: End selects Clube card style');
      await page.keyboard.press('Home');
      stNow = await page.evaluate(function () { return document.activeElement.dataset.style; });
      ok(stNow === 'classico', 'keyboard: Home returns to Clássico card style');

      await page.focus('#btn-sound-menu');
      await page.keyboard.press('Space');
      ok((await page.getAttribute('#btn-sound-menu', 'aria-pressed')) === 'false' && (await page.getAttribute('#btn-sound-menu', 'aria-label')) === 'Ativar som', 'keyboard: Space toggles sound and updates aria-pressed/label');
      await page.keyboard.press('Enter');
      ok((await page.getAttribute('#btn-sound-menu', 'aria-pressed')) === 'true', 'keyboard: Enter toggles sound back');

      /* rules modal from menu: trap + opener restoration */
      await page.focus('#btn-rules');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(160);
      ok(await page.evaluate(function () { return BISCA_TEST.dom().modalOpen && BISCA_TEST.dom().modalTitle === 'A arte da vaza'; }), 'keyboard: Enter opens the rules modal');
      let inside = true;
      for (let i = 0; i < 10; i++) {
        await page.keyboard.press('Tab');
        const st = await page.evaluate(function () { return !!document.activeElement.closest('.modal-card'); });
        if (!st) inside = false;
      }
      ok(inside, 'focus trap: Tab cycles inside the open modal');
      await page.focus('#modal-close');
      await page.keyboard.press('Shift+Tab');
      let wrap = await page.evaluate(function () { const ae = document.activeElement; return { inCard: !!ae.closest('.modal-card'), isLast: ae.dataset.action === 'close-modal' }; });
      ok(wrap.inCard && wrap.isLast, 'focus trap: Shift+Tab from first wraps to the last control');
      await page.keyboard.press('Tab');
      wrap = await page.evaluate(function () { return document.activeElement.id; });
      ok(wrap === 'modal-close', 'focus trap: Tab from last wraps to the first control');
      const rulesContrast = await contrastPage(page, RULES_TEXT);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(140);
      ok(!(await page.evaluate(function () { return BISCA_TEST.dom().modalOpen; })), 'keyboard: Esc closes the rules modal');
      ok((await page.evaluate(function () { return document.activeElement.id; })) === 'btn-rules', 'focus: closing the modal returns focus to the opener (#btn-rules)');

      /* stats modal opener restoration + contrast */
      await page.focus('#btn-stats');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(180);
      ok(await page.evaluate(function () { return BISCA_TEST.dom().modalTitle === 'Estatísticas'; }), 'keyboard: Enter opens stats');
      const statsContrast = await contrastPage(page, STATS_TEXT);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(140);
      ok((await page.evaluate(function () { return document.activeElement.id; })) === 'btn-stats', 'focus: closing stats returns focus to #btn-stats');

      /* aria snapshot sanity (landmark + heading names) */
      const menuSnap = await page.locator('#screen-menu').ariaSnapshot();
      ok(/main "Menu principal"/.test(menuSnap) && /heading "Bisca" \[level=1\]/.test(menuSnap) && /radiogroup "Dificuldade do oponente"/.test(menuSnap),
        'aria snapshot: menu exposes main landmark, h1 and labelled radiogroup');
      await ctx.close();
    }

    /* ============================================================
       3) desktop game: hint wording, ARIA of score/cards/vira/trick/live region, keyboard play
       ============================================================ */
    {
      const { ctx, page } = await newPage(browser, { width: 1280, height: 800 });
      await setDeal(page, {
        seed: 95, hand0: ['A|copas', '3|paus', '4|ouros'], hand1: ['2|ouros', 'D|paus', '5|espadas'],
        fillDeck: true, vira: '6|copas', trump: 'copas', speed: 0
      });
      const hint = await page.evaluate(function () { const h = document.getElementById('hand-hint'); return { hidden: h.hidden, text: h.textContent }; });
      ok(!hint.hidden && hint.text === 'Clique numa carta para jogar' && hint.text.indexOf('Toque') < 0, 'desktop hint speaks mouse ("Clique...") instead of touch');

      const gameContrast = await contrastPage(page, GAME_TEXT);

      const aria = await page.evaluate(function () {
        const E = BISCA_TEST.engine;
        const s = BISCA_TEST.state();
        const sb = document.querySelector('.scoreboard');
        const srYou = document.getElementById('score-sr-you'), srAi = document.getElementById('score-sr-ai');
        const hand = Array.from(document.querySelectorAll('#player-hand .hand-card'));
        const vira = document.querySelector('#vira-slot .card');
        const regions = Array.from(document.querySelectorAll('#screen-game header, #screen-game main, #screen-game section')).map(function (el) {
          return { tag: el.tagName, label: el.getAttribute('aria-label'), role: el.getAttribute('role') };
        });
        const hiddenSvgs = Array.from(document.querySelectorAll('#screen-game svg')).filter(function (s) {
          return s.getAttribute('aria-hidden') !== 'true' && !s.closest('[aria-hidden="true"]');
        }).length;
        return {
          scoreRole: sb.getAttribute('role'), scoreLabel: sb.getAttribute('aria-label'),
          srYou: srYou.textContent, srAi: srAi.textContent,
          ptsYou: document.getElementById('points-you').getAttribute('aria-hidden'),
          quedasHidden: !!document.getElementById('quedas-you').closest('[aria-hidden="true"]'),
          cards: hand.map(function (b) {
            return {
              label: b.getAttribute('aria-label') || '', disabled: b.disabled,
              innerHidden: b.querySelector('.card').getAttribute('aria-hidden'), hintHidden: b.querySelector('.play-hint').getAttribute('aria-hidden')
            };
          }),
          vira: vira ? { role: vira.getAttribute('role'), label: vira.getAttribute('aria-label') || '' } : null,
          trump: s.trump,
          regions: regions, hiddenSvgs: hiddenSvgs,
          oppHidden: document.getElementById('opp-hand').getAttribute('aria-hidden'),
          monteHidden: document.getElementById('monte-slot').getAttribute('aria-hidden'),
          promptLive: document.getElementById('trick-prompt').getAttribute('aria-live')
        };
      });
      ok(aria.scoreRole === 'group' && aria.scoreLabel === 'Placar', 'scoreboard is a labelled group');
      ok(aria.srYou === 'Você: 0 pontos, 0 de 3 quedas' && aria.srAi === 'Oponente: 0 pontos, 0 de 3 quedas', 'scoreboard exposes textual score/quedas (sr-only)');
      ok(aria.ptsYou === 'true' && aria.quedasHidden, 'visual points/queda dots are aria-hidden');
      ok(aria.cards.length === 3 && aria.cards.every(function (c) { return c.label.indexOf('Jogar ') === 0 && /pontos|sem pontos/.test(c.label) && c.innerHidden === 'true' && c.hintHidden === 'true'; }),
        'hand cards are buttons labelled with card name + points (inner art hidden)');
      const trumpLabels = aria.cards.filter(function (c) { return /, trunfo$/.test(c.label); });
      ok(trumpLabels.length >= 1 && trumpLabels.every(function (c) { return c.label.indexOf('Copas') >= 0; }), 'hand card labels mention trunfo on trump-suit cards');
      ok(aria.vira && aria.vira.role === 'img' && aria.vira.label.indexOf('Vira: ') === 0 && /, trunfo$/.test(aria.vira.label), 'vira card is labelled with name, points and trunfo');
      ok(aria.regions.some(function (r) { return r.tag === 'HEADER'; }) && aria.regions.some(function (r) { return r.tag === 'MAIN'; }) &&
        aria.regions.some(function (r) { return r.tag === 'SECTION' && r.label === 'Sua mão'; }) &&
        aria.regions.some(function (r) { return r.tag === 'SECTION' && r.label === 'Centro da mesa'; }), 'game exposes header/main/labelled section landmarks');
      ok(aria.hiddenSvgs === 0 && aria.oppHidden === 'true' && aria.monteHidden === 'true', 'decorative svgs, opponent hand and monte backs are hidden from AT');
      ok(aria.promptLive === null, 'trick prompt is not a second live region (no duplicate speech)');

      /* keyboard: arrow navigation, Space plays, focus returns to a legal card */
      let cardFocused = false;
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press('Tab');
        if (await page.evaluate(function () { return String(document.activeElement.className || '').indexOf('hand-card') >= 0; })) { cardFocused = true; break; }
      }
      ok(cardFocused, 'keyboard: Tab reaches a hand card');
      const ring = await page.evaluate(function () { return getComputedStyle(document.activeElement.querySelector('.card')).boxShadow; });
      ok(ring.indexOf('242, 219, 160') >= 0, 'keyboard: focused hand card shows the gold focus ring');
      const before = await page.evaluate(function () {
        const ae = document.activeElement;
        return { id: ae.dataset.id, illegal: ae.classList.contains('illegal'), tricks: BISCA_TEST.state().tricksInDeal };
      });
      ok(!before.illegal, 'keyboard: first focused card is legal');
      await page.evaluate(function () {
        window.__srLog = [];
        const el = document.getElementById('sr-live');
        const rec = function () { if (el.textContent) window.__srLog.push(el.textContent); };
        new MutationObserver(rec).observe(el, { childList: true, characterData: true, subtree: true });
        rec();
      });
      await page.keyboard.press('Space');
      ok(await waitUntil(page, function (n) { const s = BISCA_TEST.state(); return s.tricksInDeal > n || s.hands[0].length < 3; }, before.tricks, 5000), 'keyboard: Space plays the focused card');
      ok(await settleHuman(page, 6000), 'keyboard: flow settles back on the human turn');
      const after = await page.evaluate(function () {
        const ae = document.activeElement;
        return { inHand: !!(ae && ae.classList && ae.classList.contains('hand-card')), illegal: ae ? ae.classList.contains('illegal') : true, points: BISCA_TEST.state().points[0], sr: window.__srLog.slice() };
      });
      ok(after.inHand && !after.illegal, 'keyboard: focus returns to a legal hand card after playing');
      const expectLive = after.points ? ('Você levou a vaza, ' + after.points + (after.points === 1 ? ' ponto' : ' pontos') + '.') : 'Você levou a vaza, sem pontos.';
      ok(after.sr.indexOf(expectLive) >= 0 && after.sr.every(function (t) { return /levou a vaza, (sem pontos|\d+ pontos?)\.( Réle( de trunfo)?: \+\d+ quedas?\.)?$/.test(t); }),
        'aria-live: trick result announced once with winner and points (' + JSON.stringify(after.sr) + ')');

      /* rule: free suit — every hand card is playable and labelled as such; trick card images are labelled */
      await setDeal(page, {
        seed: 93, hand0: ['A|copas', '3|paus', '4|ouros'], hand1: ['7|copas', 'D|paus', '5|ouros'],
        deck: ['6|paus'], vira: '6|paus', trump: 'paus', trick: ['7|copas'], leader: 1, tricksInDeal: 5, speed: 0
      });
      const playable = await page.evaluate(function () {
        return Array.from(document.querySelectorAll('#player-hand .hand-card')).map(function (b) {
          return { illegal: b.classList.contains('illegal'), label: b.getAttribute('aria-label') || '', disabled: b.disabled };
        });
      });
      ok(playable.length === 3 && playable.every(function (c) { return !c.illegal && !c.disabled && /^Jogar /.test(c.label) && !/indisponível|siga o naipe/i.test(c.label); }),
        'free suit: every hand card is playable and its accessible name starts with "Jogar"');
      const freeHint = await page.evaluate(function () { return document.getElementById('hand-hint').textContent; });
      ok(!/siga o naipe/i.test(freeHint) && /jogar/.test(freeHint), 'free suit: hand hint does not ask to follow suit');
      const trick = await page.evaluate(function () {
        return Array.from(document.querySelectorAll('#trick-cards .card')).map(function (c) {
          return { role: c.getAttribute('role'), label: c.getAttribute('aria-label') || '' };
        });
      });
      ok(trick.length === 1 && trick[0].role === 'img' && /^Sete de Copas, 10 pontos$/.test(trick[0].label), 'trick cards are labelled images (name + points, trunfo when applicable)');

      /* keyboard swap: Enter activates, toast role=status, focus moves to a legal card */
      await setDeal(page, {
        seed: 94, hand0: ['2|copas', 'A|ouros', '3|paus'], hand1: ['7|espadas', 'D|paus', '5|ouros'],
        fillDeck: true, vira: '4|copas', trump: 'copas', speed: 0
      });
      let swapFocused = false;
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press('Tab');
        if ((await page.evaluate(function () { return document.activeElement.id; })) === 'btn-swap') { swapFocused = true; break; }
      }
      ok(swapFocused, 'keyboard: Tab reaches the swap button');
      const swapRing = await page.evaluate(function () { const cs = getComputedStyle(document.activeElement); return { style: cs.outlineStyle, w: parseFloat(cs.outlineWidth) }; });
      ok(swapRing.style === 'solid' && swapRing.w > 0, 'keyboard: swap button shows a visible focus ring');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(140);
      const sw = await page.evaluate(function () {
        const s = BISCA_TEST.state(); const ae = document.activeElement;
        const t = document.querySelector('.toast');
        return { vira: s.vira.id, inHand: !!(ae && ae.classList && ae.classList.contains('hand-card')), toast: t ? { role: t.getAttribute('role'), text: t.textContent } : null };
      });
      ok(sw.vira === '2|copas', 'keyboard: Enter on swap performs the swap');
      ok(sw.toast && sw.toast.role === 'status' && sw.toast.text.indexOf('Você trocou o 2 pela vira') >= 0, 'toast has role=status and announces the swap');
      ok(sw.inHand, 'keyboard: focus moves to a legal hand card after swapping');

      /* keyboard-opened rules modal from the game returns focus to its opener */
      await page.focus('#btn-rules-game');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(170);
      ok(await page.evaluate(function () { return BISCA_TEST.dom().modalOpen && BISCA_TEST.dom().modalTitle === 'A arte da vaza'; }), 'keyboard: Enter on the help button opens rules from the game');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(140);
      ok((await page.evaluate(function () { return document.activeElement.id; })) === 'btn-rules-game', 'focus: keyboard-opened rules modal returns focus to #btn-rules-game');

      /* quit modal: opener restoration + text contrast */
      await setDeal(page, {
        seed: 95, hand0: ['A|copas', '3|paus', '4|ouros'], hand1: ['7|espadas', 'D|paus', '5|ouros'],
        fillDeck: true, vira: '6|copas', trump: 'copas', speed: 0
      });
      await page.focus('#btn-home');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(160);
      const quit = await page.evaluate(function () { return { open: BISCA_TEST.dom().modalOpen, title: BISCA_TEST.dom().modalTitle, text: document.querySelector('.modal-text') ? getComputedStyle(document.querySelector('.modal-text')).color : null }; });
      ok(quit.open && quit.title === 'Deixar a mesa?' && quit.text, 'quit modal opens with h2 and body text');
      await contrastPage(page, [['.modal-text', '#0b291f'], ['.modal-kicker', '#0f3527']]);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(140);
      ok((await page.evaluate(function () { return document.activeElement.id; })) === 'btn-home', 'focus: closing the quit modal returns focus to #btn-home');

      /* non-closable deal modal: Esc/backdrop do not close, Tab stays inside */
      await setDeal(page, {
        seed: 5, hand0: ['3|paus'], hand1: ['4|paus'], deck: [], vira: null, trump: 'copas',
        points: [60, 60], quedas: [1, 1], dealNo: 2, tricksInDeal: 19, speed: 0
      });
      await page.evaluate(function () { BISCA_TEST.play(0); });
      await page.waitForFunction(function () { const d = BISCA_TEST.dom(); return d.modalOpen && d.modalTitle === 'Mão empatada'; }, null, { timeout: 4000 });
      await page.waitForTimeout(180);
      const dealContrast = await contrastPage(page, DEAL_TEXT);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(100);
      ok(await page.evaluate(function () { return BISCA_TEST.dom().modalOpen; }), 'deal modal (closable:false) ignores Esc');
      await page.evaluate(function () { document.querySelector('.modal-backdrop').click(); });
      await page.waitForTimeout(80);
      ok(await page.evaluate(function () { return BISCA_TEST.dom().modalOpen; }), 'deal modal ignores backdrop click');
      let dealInside = true;
      for (let i = 0; i < 4; i++) {
        await page.keyboard.press('Tab');
        if (!(await page.evaluate(function () { return !!document.activeElement.closest('.modal-card'); }))) dealInside = false;
      }
      ok(dealInside, 'deal modal traps Tab focus inside the dialog');
      const dealBoard = await page.evaluate(function () {
        const b = document.querySelector('.q-board');
        const srs = Array.from(document.querySelectorAll('.q-side .sr-only')).map(function (e) { return e.textContent; });
        const rowsHidden = Array.from(document.querySelectorAll('.q-row')).every(function (e) { return e.getAttribute('aria-hidden') === 'true'; });
        return { role: b.getAttribute('role'), label: b.getAttribute('aria-label'), srs: srs, rowsHidden: rowsHidden };
      });
      ok(dealBoard.role === 'group' && dealBoard.rowsHidden && dealBoard.srs.some(function (t) { return /^Você: 1 de 3 quedas$/.test(t); }) && dealBoard.srs.some(function (t) { return /^Oponente: 1 de 3 quedas$/.test(t); }),
        'modal queda dots are aria-hidden with textual equivalent (1 de 3 quedas)');
      await page.keyboard.press('Enter');
      ok(await waitUntil(page, function () { const d = BISCA_TEST.dom(); const s = BISCA_TEST.state(); return !d.modalOpen && s.phase === 'play'; }, null, 3000), 'keyboard: Enter on "Próxima mão" advances the deal');
      await page.waitForTimeout(140);
      const afterDeal = await page.evaluate(function () {
        const ae = document.activeElement; const s = BISCA_TEST.state();
        return { inHand: !!(ae && ae.classList && ae.classList.contains('hand-card')), illegal: ae ? ae.classList.contains('illegal') : true, deal: s.dealNo };
      });
      ok(afterDeal.deal === 3 && afterDeal.inHand && !afterDeal.illegal, 'keyboard: after deal modal closes focus lands on a hand card');

      /* match-result modal: title, celebration, queda board text */
      await setDeal(page, {
        seed: 7, hand0: ['A|espadas'], hand1: [], trick: ['3|copas'], leader: 1,
        deck: [], vira: null, trump: 'copas', points: [80, 20], quedas: [2, 0], dealNo: 5, tricksInDeal: 0, speed: 0
      });
      await page.evaluate(function () { BISCA_TEST.play(0); });
      await page.waitForFunction(function () { const d = BISCA_TEST.dom(); return d.modalOpen && d.modalTitle === 'Vitória'; }, null, { timeout: 5000 });
      await page.waitForTimeout(300);
      const win = await page.evaluate(function () {
        const s = BISCA_TEST.state();
        const dlg = document.querySelector('.modal-card');
        const title = document.getElementById('modal-title');
        const srs = Array.from(document.querySelectorAll('.q-side .sr-only')).map(function (e) { return e.textContent; });
        return {
          title: title.tagName + ':' + title.textContent, dlgRole: dlg.getAttribute('role'),
          lbl: dlg.getAttribute('aria-labelledby'), srs: srs, quedas: s.quedas.slice(), target: s.target,
          focusIn: !!document.activeElement.closest('.modal-card')
        };
      });
      ok(win.dlgRole === 'dialog' && win.lbl === 'modal-title' && win.title === 'H2:Vitória', 'result modal is a dialog labelled by its h2 title');
      ok(win.focusIn, 'result modal receives focus');
      ok(win.srs.indexOf('Você: ' + win.quedas[0] + ' de ' + win.target + ' quedas') >= 0 && win.srs.indexOf('Oponente: ' + win.quedas[1] + ' de ' + win.target + ' quedas') >= 0,
        'result quedas board exposes textual "X de Y quedas"');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(140);
      await ctx.close();
    }

    /* ============================================================
       4) mobile hint, portrait tap flow still works, reduced motion
       ============================================================ */
    {
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, { hasTouch: true, isMobile: true });
      await setDeal(page, {
        seed: 95, hand0: ['A|copas', '3|paus', '4|ouros'], hand1: ['7|espadas', 'D|paus', '5|ouros'],
        fillDeck: true, vira: '6|copas', trump: 'copas', speed: 0
      });
      const mh = await page.evaluate(function () { const h = document.getElementById('hand-hint'); return { hidden: h.hidden, text: h.textContent }; });
      ok(!mh.hidden && mh.text === 'Toque numa carta para jogar', 'mobile hint speaks touch ("Toque numa carta para jogar")');
      const box = await page.locator('#player-hand .hand-card').first().boundingBox();
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      ok(await waitUntil(page, function (n) { const s = BISCA_TEST.state(); return s.tricksInDeal > n || s.hands[0].length < 3; }, 0, 5000), 'mobile: tapping a card still plays it');
      ok(await settleHuman(page, 6000), 'mobile: tap flow settles');
      await ctx.close();
    }

    {
      const { ctx, page } = await newPage(browser, { width: 1280, height: 800 }, { reducedMotion: 'reduce' });
      const anim = await page.evaluate(function () {
        return { reduce: matchMedia('(prefers-reduced-motion: reduce)').matches, max: document.getAnimations().reduce(function (m, a) { const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming().duration : 0; return Math.max(m, Number(t) || 0); }, 0) };
      });
      ok(anim.reduce, 'reduced motion: media query is active');
      ok(anim.max <= 50, 'reduced motion: menu animations are shortened (max ' + anim.max + 'ms)');
      const hint = await page.evaluate(function () { return document.getElementById('hand-hint').textContent; });
      ok(hint.length > 0, 'reduced motion: hint text present');
      await setDeal(page, {
        seed: 95, hand0: ['A|copas', '3|paus', '4|ouros'], hand1: ['7|espadas', 'D|paus', '5|ouros'],
        fillDeck: true, vira: '6|copas', trump: 'copas', speed: 0.15
      });
      const idx = await page.evaluate(function () { const s = BISCA_TEST.state(); return BISCA_TEST.engine.legalMoves(s, 0)[0]; });
      await page.evaluate(function (i) { BISCA_TEST.play(i); }, idx);
      ok(await waitUntil(page, function () { const s = BISCA_TEST.state(); return s.tricksInDeal >= 1 || s.phase !== 'play'; }, null, 5000), 'reduced motion: game remains playable');
      ok(await settleHuman(page, 6000), 'reduced motion: turn settles');

      /* win modal under reduced motion: no celebration nodes, info still present */
      await page.evaluate(function () {
        BISCA_TEST.speed(0);
        const E = BISCA_TEST.engine;
        const C = function (id) { const q = id.split('|'); return { id: id, r: q[0], s: q[1] }; };
        const st = E.createMatch({ seed: 7 });
        st.hands = [[C('A|espadas')], []]; st.trick = [{ by: 1, card: C('3|copas') }]; st.leader = 1; st.turn = 0;
        st.deck = []; st.vira = null; st.trump = 'copas'; st.points = [80, 20]; st.quedas = [2, 0]; st.dealNo = 5;
        st.phase = 'play'; st.seen = ['3|copas']; st.tricksInDeal = 0; st.history = [];
        BISCA_TEST.loadState(st);
      });
      await page.waitForTimeout(120);
      await page.evaluate(function () { BISCA_TEST.play(0); });
      await page.waitForFunction(function () { const d = BISCA_TEST.dom(); return d.modalOpen && d.modalTitle === 'Vitória'; }, null, { timeout: 5000 });
      await page.waitForTimeout(300);
      const rmWin = await page.evaluate(function () {
        const mod = document.querySelector('.modal-card');
        return {
          celebrate: document.querySelectorAll('.celebrate').length,
          title: document.getElementById('modal-title').textContent,
          info: (mod.textContent || '').indexOf('Quedas finais') >= 0 && (mod.textContent || '').indexOf('Jogar novamente') >= 0,
          focusIn: !!document.activeElement.closest('.modal-card'),
          maxAnim: mod.getAnimations().reduce(function (m, a) { const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming().duration : 0; return Math.max(m, Number(t) || 0); }, 0)
        };
      });
      ok(rmWin.celebrate === 0, 'reduced motion: result modal has no celebration burst elements');
      ok(rmWin.title === 'Vitória' && rmWin.info, 'reduced motion: result info and actions are textual, not animation-only');
      ok(rmWin.maxAnim <= 50, 'reduced motion: modal animations are shortened (max ' + rmWin.maxAnim + 'ms)');
      ok(rmWin.focusIn, 'reduced motion: focus still moves into the result dialog');
      await ctx.close();
    }

    ok(errors.length === 0, 'no console/page errors or external requests:\n' + errors.join('\n'));
  } finally {
    await browser.close();
  }
  console.log('\nPASS  ' + checks + ' checks · ' + TAG + ' · ' + path.basename(FILE));
})().catch(function (err) { console.error(err); process.exit(1); });
