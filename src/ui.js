/* BISCA UI — rendering, interaction flow, modals, persistence, test hooks */
(function () {
  'use strict';

  const E = window.BiscaEngine;
  const A = window.BiscaAudio;
  const $ = function (sel) { return document.querySelector(sel); };
  const $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  const DIFF_LABEL = { facil: 'Fácil', medio: 'Médio', dificil: 'Difícil' };
  const DIFF_HINT = {
    facil: 'O oponente joga solto, às vezes no impulso. Bom para aprender a mesa e os valores.',
    medio: 'O oponente conta pontos, poupa trunfos e disputa as vazas que valem a pena.',
    dificil: 'O oponente simula as cartas escondidas e escolhe a linha de maior valor esperado.'
  };
  const LS_PREFS = 'bisca.prefs.v1';
  const LS_STATS = 'bisca.stats.v1';
  const CARD_STYLE_LABEL = { classico: 'Clássico', lusitano: 'Lusitano', clube: 'Clube' };
  const CARD_STYLE_ORDER = ['classico', 'lusitano', 'clube'];
  const CARD_STYLE_SYMBOL = { lusitano: 'ls-', clube: 'cl-' };

  const PIP_LAYOUT = {
    'A': [[50, 50, 58]],
    '2': [[50, 24], [50, 76]],
    '3': [[50, 20], [50, 50], [50, 80]],
    '4': [[28, 22], [72, 22], [28, 78], [72, 78]],
    '5': [[28, 22], [72, 22], [50, 50], [28, 78], [72, 78]],
    '6': [[28, 20], [72, 20], [28, 50], [72, 50], [28, 80], [72, 80]],
    '7': [[28, 19], [72, 19], [50, 36], [28, 55], [72, 55], [28, 81], [72, 81]]
  };

  let st = null;
  let SPEED = 1;
  const ui = {
    screen: 'menu', busy: false, pending: null, difficulty: 'medio', muted: false, cardStyle: 'classico',
    kb: false, kbPending: false,
    trickSig: '', handSig: '', oppSig: '', viraSig: '', monteSig: '',
    prevHandIds: null, freshIds: null, recorded: false, viraTimer: 0, srLive: ''
  };
  const modalState = { open: false, closable: true, onClose: null, opener: null, openedByKb: false };
  let kbMode = false;

  /* ---------- small helpers ---------- */
  function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, Math.max(0, ms)); }); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function suitSvg(suit, cls) { return '<svg class="' + (cls || '') + '" aria-hidden="true"><use href="#si-' + suit + '"></use></svg>'; }
  function suitSvgFor(style, suit, cls) {
    const prefix = CARD_STYLE_SYMBOL[style] || 'si-';
    return '<svg class="' + (cls || '') + '" aria-hidden="true"><use href="#' + prefix + suit + '"></use></svg>';
  }
  function dots(n, total) { let s = ''; for (let i = 0; i < total; i++) s += '<i class="' + (i < n ? 'on' : '') + '"></i>'; return s; }
  function randomSeed() { return (Math.random() * 0xffffffff) >>> 0; }
  function prefersReducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }
  /* direction for the deal animation: from the monte to this element's resting slot */
  function dealOffset(el) {
    const src = $('#monte-slot');
    if (!src) return;
    const sr = src.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    if (!sr.width || !er.width) return;
    el.style.setProperty('--fx', ((sr.left + sr.width / 2) - (er.left + er.width / 2)).toFixed(0) + 'px');
    el.style.setProperty('--fy', ((sr.top + sr.height / 2) - (er.top + er.height / 2)).toFixed(0) + 'px');
  }

  /* ---------- cards ---------- */
  function cardAriaLabel(card, opts) {
    opts = opts || {};
    const pts = E.pointsOf(card);
    let s = E.cardName(card) + ', ' + (pts ? pts + ' pontos' : 'sem pontos');
    if (opts.trump) s += ', trunfo';
    return s;
  }

  function cardEl(card, opts) {
    opts = opts || {};
    const style = opts.style || ui.cardStyle || 'classico';
    const el = document.createElement('div');
    el.className = 'card face style-' + style + ' suit-' + card.s + ' rank-' + card.r + (opts.cls ? ' ' + opts.cls : '');
    el.dataset.id = card.id; el.dataset.r = card.r; el.dataset.s = card.s; el.dataset.style = style;
    if (opts.decorative || opts.hidden) {
      el.setAttribute('aria-hidden', 'true');
    } else {
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', opts.label || cardAriaLabel(card, { trump: !!opts.trump }));
    }
    const rank = E.RANK[card.r].short;
    const name = esc(E.RANK[card.r].name);
    const isCourt = card.r === 'R' || card.r === 'V' || card.r === 'D';
    let art;

    if (style === 'lusitano') {
      const icon = function (cls) { return suitSvgFor('lusitano', card.s, cls); };
      if (isCourt) {
        const fig = { R: 'rei', D: 'dama', V: 'valete' }[card.r];
        art = '<div class="ls-court">' +
          '<svg class="ls-figure" viewBox="0 0 100 150" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><use href="#ls-' + fig + '"></use></svg>' +
          '<span class="ls-ribbon">' + name + '</span>' +
          '</div>';
      } else {
        const layout = PIP_LAYOUT[card.r] || [];
        art = '<span class="ls-ace-ring" aria-hidden="true"></span>' +
          '<div class="ls-art' + (card.r === 'A' ? ' ls-ace' : ' ls-pips') + '">' + layout.map(function (p) {
            return '<span class="pip" style="--x:' + p[0] + '%;--y:' + p[1] + '%;--w:' + (p[2] ? 56 : 22) + '%">' + icon('') + '</span>';
          }).join('') + '</div>';
      }
      el.innerHTML = '<span class="ls-frame" aria-hidden="true"></span>' +
        '<span class="idx tl"><span class="r">' + rank + '</span>' + icon('ico') + '</span>' + art +
        '<span class="idx br"><span class="r">' + rank + '</span>' + icon('ico') + '</span>';
      return el;
    }

    if (style === 'clube') {
      const icon = function (cls) { return suitSvgFor('clube', card.s, cls); };
      if (isCourt) {
        art = '<div class="cl-court">' +
          '<svg class="cl-crown" viewBox="0 0 100 60" aria-hidden="true"><path d="M8 50 L4 16 L28 32 L50 6 L72 32 L96 16 L92 50 Z" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/><path d="M10 54 H90" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>' +
          '<span class="cl-letter">' + rank + '</span>' +
          '<span class="cl-rule" aria-hidden="true"></span>' +
          '<span class="cl-name">' + name + '</span>' +
          '<span class="cl-suit" aria-hidden="true">' + icon('') + '</span>' +
          '</div>';
      } else {
        const layout = PIP_LAYOUT[card.r] || [];
        art = '<div class="cl-art' + (card.r === 'A' ? ' cl-ace' : ' cl-pips') + '">' + layout.map(function (p) {
          return '<span class="pip" style="--x:' + p[0] + '%;--y:' + p[1] + '%;--w:' + (p[2] ? 48 : 21) + '%">' + icon('') + '</span>';
        }).join('') + '</div>';
      }
      el.innerHTML = '<span class="cl-spine" aria-hidden="true"></span>' +
        '<span class="idx tl"><span class="r">' + rank + '</span>' + icon('ico') + '</span>' + art +
        '<span class="idx br"><span class="r">' + rank + '</span>' + icon('ico') + '</span>';
      return el;
    }

    /* Clássico (default) */
    if (isCourt) {
      art = '<div class="court">' +
        '<svg class="court-crown" viewBox="0 0 100 60" aria-hidden="true"><path d="M8 50 L4 16 L28 32 L50 6 L72 32 L96 16 L92 50 Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M10 54 H90" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>' +
        '<span class="court-letter">' + rank + '</span>' +
        suitSvg(card.s, 'court-suit') +
        '<span class="court-name">' + name + '</span>' +
        '</div>';
    } else {
      const layout = PIP_LAYOUT[card.r] || [];
      art = '<div class="card-art">' + layout.map(function (p) {
        return '<span class="pip" style="--x:' + p[0] + '%;--y:' + p[1] + '%;--w:' + (p[2] || 24) + '%;--rot:' + (p[3] || 0) + 'deg">' + suitSvg(card.s, '') + '</span>';
      }).join('') + '</div>';
    }
    el.innerHTML =
      '<span class="idx tl"><span>' + rank + '</span>' + suitSvg(card.s, 'ico') + '</span>' +
      art +
      '<span class="idx br"><span>' + rank + '</span>' + suitSvg(card.s, 'ico') + '</span>';
    return el;
  }

  function backEl(cls) {
    const style = ui.cardStyle || 'classico';
    const el = document.createElement('div');
    el.className = 'card back style-' + style + (cls ? ' ' + cls : '');
    el.dataset.style = style;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = style === 'lusitano'
      ? '<span class="back-ring" aria-hidden="true"></span>'
      : (style === 'clube'
        ? '<span class="back-dot" aria-hidden="true"></span>'
        : '<span class="back-inner" aria-hidden="true"><i class="bk tl"></i><i class="bk tr"></i><i class="bk br"></i><i class="bk bl"></i></span>');
    return el;
  }

  function buildHeroFan() {
    const fan = $('#hero-fan');
    if (!fan) return;
    fan.innerHTML = '';
    [{ r: 'A', s: 'copas', id: 'A|copas' }, { r: '7', s: 'ouros', id: '7|ouros' }, { r: 'D', s: 'espadas', id: 'D|espadas' }].forEach(function (c) {
      fan.appendChild(cardEl(c, { decorative: true }));
    });
  }

  /* ---------- persistence ---------- */
  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(LS_PREFS) || '{}');
      if (p.difficulty && DIFF_LABEL[p.difficulty]) ui.difficulty = p.difficulty;
      if (p.muted) ui.muted = true;
      if (p.cardStyle && CARD_STYLE_LABEL[p.cardStyle]) ui.cardStyle = p.cardStyle;
    } catch (e) { /* ignore */ }
  }
  function savePrefs() {
    try { localStorage.setItem(LS_PREFS, JSON.stringify({ difficulty: ui.difficulty, muted: ui.muted, cardStyle: ui.cardStyle })); } catch (e) { /* ignore */ }
  }
  function defaultStats() {
    return { w: 0, l: 0, streak: 0, best: 0, by: { facil: { w: 0, l: 0 }, medio: { w: 0, l: 0 }, dificil: { w: 0, l: 0 } } };
  }
  function loadStats() {
    const base = defaultStats();
    try {
      const s = JSON.parse(localStorage.getItem(LS_STATS) || 'null');
      if (s && typeof s === 'object') {
        base.w = s.w | 0; base.l = s.l | 0; base.streak = s.streak | 0; base.best = s.best | 0;
        ['facil', 'medio', 'dificil'].forEach(function (d) {
          if (s.by && s.by[d]) { base.by[d].w = s.by[d].w | 0; base.by[d].l = s.by[d].l | 0; }
        });
      }
    } catch (e) { /* ignore */ }
    return base;
  }
  function saveStats(s) { try { localStorage.setItem(LS_STATS, JSON.stringify(s)); } catch (e) { /* ignore */ } }
  function recordMatch(winner) {
    const s = loadStats();
    const d = st.difficulty;
    if (winner === 0) {
      s.w += 1; s.by[d].w += 1; s.streak += 1; if (s.streak > s.best) s.best = s.streak;
    } else {
      s.l += 1; s.by[d].l += 1; s.streak = 0;
    }
    saveStats(s);
  }

  /* ---------- sound buttons ---------- */
  function updateSoundButtons() {
    const on = !ui.muted;
    $$('#btn-sound, #btn-sound-menu').forEach(function (b) {
      b.innerHTML = '<svg aria-hidden="true"><use href="#' + (on ? 'ui-sound' : 'ui-mute') + '"></use></svg>';
      b.setAttribute('aria-label', on ? 'Desativar som' : 'Ativar som');
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function toggleSound() {
    ui.muted = !ui.muted;
    A.setMuted(ui.muted);
    if (!ui.muted) A.startMusic();
    savePrefs();
    updateSoundButtons();
    if (!ui.muted) A.play('click');
  }

  /* background music starts on the first user gesture (browser autoplay policy) */
  function armMusicGesture() {
    const kick = function () {
      document.removeEventListener('pointerdown', kick, true);
      document.removeEventListener('keydown', kick, true);
      if (!ui.muted) A.startMusic();
    };
    document.addEventListener('pointerdown', kick, true);
    document.addEventListener('keydown', kick, true);
  }

  /* ---------- screens & menu ---------- */
  function showScreen(name) {
    ui.screen = name;
    $('#screen-menu').hidden = name !== 'menu';
    $('#screen-game').hidden = name !== 'game';
    document.getElementById('app').dataset.screen = name;
  }

  function setDifficulty(d, silent) {
    if (!DIFF_LABEL[d]) d = 'medio';
    ui.difficulty = d;
    const seg = $('#difficulty-seg');
    seg.style.setProperty('--i', String({ facil: 0, medio: 1, dificil: 2 }[d]));
    $$('.seg-btn', seg).forEach(function (b) {
      const on = b.dataset.diff === d;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    $('#diff-hint').textContent = DIFF_HINT[d];
    savePrefs();
    if (!silent) A.play('click');
  }

  function setCardStyle(style, silent) {
    if (!CARD_STYLE_LABEL[style]) style = 'classico';
    const changed = ui.cardStyle !== style;
    ui.cardStyle = style;
    const seg = $('#style-seg');
    if (seg) {
      seg.style.setProperty('--i', String(CARD_STYLE_ORDER.indexOf(style)));
      $$('.style-btn', seg).forEach(function (b) {
        const on = b.dataset.style === style;
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
      });
    }
    savePrefs();
    if (changed || ui.screen === 'menu') buildHeroFan();
    if (st && changed) {
      ui.trickSig = ''; ui.handSig = ''; ui.oppSig = ''; ui.viraSig = ''; ui.monteSig = '';
      ui.prevHandIds = null;
      render();
    }
    if (!silent) A.play('click');
  }

  function renderMenu() {
    setDifficulty(ui.difficulty, true);
    setCardStyle(ui.cardStyle, true);
    const rec = $('#menu-record');
    if (rec) {
      const s = loadStats();
      const total = s.w + s.l;
      if (total > 0) {
        rec.hidden = false;
        rec.innerHTML = '<span>Histórico</span><b>' + s.w + '</b><span>vitórias</span><span class="sep"></span><b>' + s.l + '</b><span>derrotas</span>';
      } else {
        rec.hidden = true;
        rec.innerHTML = '';
      }
    }
  }

  function goMenu() {
    closeModal(true);
    st = null; ui.pending = null; ui.busy = false;
    showScreen('menu');
    renderMenu();
    A.play('click');
    const pb = $('#btn-play');
    if (pb) { try { pb.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }

  function startMatch(opts) {
    opts = opts || {};
    closeModal(true);
    ui.pending = null; ui.busy = false; ui.recorded = false;
    ui.trickSig = ''; ui.handSig = ''; ui.oppSig = ''; ui.viraSig = ''; ui.monteSig = '';
    ui.prevHandIds = null; ui.freshIds = null; ui.kbPending = false;
    st = E.createMatch({
      seed: opts.seed != null ? opts.seed : randomSeed(),
      difficulty: opts.difficulty || ui.difficulty,
      target: opts.target || 3
    });
    ui.difficulty = st.difficulty;
    $( '#float-layer' ).innerHTML = '';
    showScreen('game');
    A.unlock();
    A.play('deal');
    render();
    if (st.turn === 1) kickoff();
  }

  /* ---------- render ---------- */
  function render() {
    if (!st) return;
    renderTopbar();
    renderDeck();
    renderOpponent();
    renderTrick();
    renderHand();
    renderPrompt();
  }

  function renderTopbar() {
    $('#points-you').textContent = st.points[0];
    $('#points-ai').textContent = st.points[1];
    $('#quedas-you').innerHTML = dots(st.quedas[0], st.target);
    $('#quedas-ai').innerHTML = dots(st.quedas[1], st.target);
    const srYou = $('#score-sr-you'), srAi = $('#score-sr-ai');
    if (srYou) srYou.textContent = 'Você: ' + st.points[0] + (st.points[0] === 1 ? ' ponto' : ' pontos') + ', ' + st.quedas[0] + ' de ' + st.target + ' quedas';
    if (srAi) srAi.textContent = 'Oponente: ' + st.points[1] + (st.points[1] === 1 ? ' ponto' : ' pontos') + ', ' + st.quedas[1] + ' de ' + st.target + ' quedas';
    const vazaNo = st.phase === 'play' ? Math.min(20, st.tricksInDeal + (ui.pending ? 0 : 1)) : Math.min(20, st.tricksInDeal);
    $('#trick-count').textContent = 'Vaza ' + vazaNo + '/20';
    $('#match-sub').textContent = 'Mão ' + st.dealNo + ' · ' + DIFF_LABEL[st.difficulty];
    $('#score-target').textContent = 'meta ' + st.target + ' quedas';
    $('#opp-diff').textContent = DIFF_LABEL[st.difficulty];
  }

  function renderOpponent() {
    const wrap = $('#opp-hand');
    const n = st.hands[1].length;
    const sig = 'n' + n;
    if (ui.oppSig !== sig) {
      ui.oppSig = sig;
      wrap.innerHTML = '';
      for (let i = 0; i < n; i++) {
        const b = backEl('small');
        b.style.setProperty('--i', String(i));
        wrap.appendChild(b);
        dealOffset(b);
      }
    }
    let status;
    if (ui.pending) status = ui.pending.phase === 'winner' ? (ui.pending.winner === 0 ? 'vaza sua' : 'vaza do oponente') : 'vaza em disputa';
    else if (st.phase !== 'play') status = 'mão encerrada';
    else if (st.turn === 1) status = 'pensando…';
    else status = n + (n === 1 ? ' carta na mão' : ' cartas na mão');
    $('#opp-status').textContent = status;
  }

  function renderDeck() {
    const viraSlot = $('#vira-slot');
    const vsig = st.vira ? st.vira.id : 'none';
    if (ui.viraSig !== vsig) {
      ui.viraSig = vsig;
      viraSlot.innerHTML = '';
      if (st.vira) {
        const vcard = cardEl(st.vira, { cls: 'vira-enter', label: 'Vira: ' + cardAriaLabel(st.vira, { trump: st.vira.s === st.trump }) });
        viraSlot.appendChild(vcard);
        viraSlot.classList.remove('flash');
        void viraSlot.offsetWidth;
        viraSlot.classList.add('flash');
        clearTimeout(ui.viraTimer);
        ui.viraTimer = setTimeout(function () {
          vcard.classList.remove('vira-enter');
          viraSlot.classList.remove('flash');
        }, 900);
      }
    }
    const hidden = st.deck.length ? st.deck.length - 1 : 0;
    const msig = 'm' + hidden;
    if (ui.monteSig !== msig) {
      ui.monteSig = msig;
      const monte = $('#monte-slot');
      monte.innerHTML = '';
      if (hidden > 0) {
        monte.appendChild(backEl('small'));
        if (hidden > 1) monte.appendChild(backEl('small'));
      }
    }
    const mc = $('#monte-count');
    mc.textContent = hidden;
    mc.style.opacity = hidden ? '1' : '.35';

    const badge = $('#trump-badge');
    badge.dataset.suit = st.trump;
    document.getElementById('trump-use').setAttribute('href', '#si-' + st.trump);
    $('#trump-name').textContent = E.SUIT[st.trump].name;
  }

  function renderTrick() {
    const wrap = $('#trick-cards');
    const target = ui.pending ? ui.pending.cards : st.trick;
    const sig = target.map(function (t) { return t.by + ':' + t.card.id; }).join('|');
    if (sig !== ui.trickSig) {
      ui.trickSig = sig;
      const wanted = {};
      target.forEach(function (t) { wanted[t.card.id] = 1; });
      $$('.card', wrap).forEach(function (ch) { if (!wanted[ch.dataset.id]) wrap.removeChild(ch); });
      target.forEach(function (t) {
        let node = null;
        $$('.card', wrap).forEach(function (ch) { if (ch.dataset.id === t.card.id) node = ch; });
        if (!node) {
          node = cardEl(t.card, { cls: t.by === 0 ? 'from-me' : 'from-ai', label: cardAriaLabel(t.card, { trump: t.card.s === st.trump }) });
          wrap.appendChild(node);
        }
      });
    }
    $$('.card', wrap).forEach(function (ch) {
      ch.classList.remove('winner', 'loser');
      if (ui.pending && ui.pending.phase === 'winner') {
        const t = target.find(function (x) { return x.card.id === ch.dataset.id; });
        if (t) ch.classList.add(t.by === ui.pending.winner ? 'winner' : 'loser');
      }
    });
  }

  function renderHand() {
    const wrap = $('#player-hand');
    const hand = st.hands[0];
    const order = E.handOrder(st, 0);
    const ids = order.map(function (i) { return hand[i].id; });
    const sig = ids.join('|');

    if (!ui.prevHandIds || ids.join('|') !== ui.prevHandIds.join('|')) {
      const prev = ui.prevHandIds || [];
      const fresh = {};
      ids.forEach(function (id) { if (prev.indexOf(id) < 0) fresh[id] = 1; });
      ui.freshIds = fresh;
      ui.prevHandIds = ids.slice();
    }
    const freshNow = ui.freshIds || {};

    const playable = st.phase === 'play' && st.turn === 0 && !ui.busy && !modalState.open;
    const legal = playable ? E.legalMoves(st, 0) : [];

    let rebuilt = false;
    if (sig !== ui.handSig) {
      ui.handSig = sig;
      let focusId = null;
      const ae = document.activeElement;
      if (ae && ae.classList && ae.classList.contains('hand-card')) focusId = ae.dataset.id;
      wrap.innerHTML = '';
      if (!order.length) {
        const empty = document.createElement('div');
        empty.className = 'hand-empty';
        empty.textContent = 'Mão vazia';
        wrap.appendChild(empty);
      }
      const n = order.length, mid = (n - 1) / 2;
      order.forEach(function (idx, pos) {
        const card = hand[idx];
        const isFresh = !!freshNow[card.id];
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'hand-card' + (isFresh ? ' fresh' : ' rehand');
        b.dataset.idx = String(idx);
        b.dataset.id = card.id;
        b.setAttribute('aria-label', 'Jogar ' + cardAriaLabel(card, { trump: card.s === st.trump }));
        b.style.setProperty('--tilt', ((pos - mid) * 2.4).toFixed(2) + 'deg');
        b.style.setProperty('--dy', (Math.abs(pos - mid) * 3).toFixed(1) + 'px');
        b.style.setProperty('--i', String(pos));
        b.appendChild(cardEl(card, { hidden: true }));
        const hint = document.createElement('span');
        hint.className = 'play-hint';
        hint.setAttribute('aria-hidden', 'true');
        hint.textContent = 'Jogar';
        b.appendChild(hint);
        wrap.appendChild(b);
        if (isFresh) dealOffset(b);
      });
      rebuilt = true;
      if (focusId) {
        const again = wrap.querySelector('.hand-card[data-id="' + focusId + '"]');
        if (again && !again.disabled) again.focus({ preventScroll: true });
      }
    }

    ui.freshIds = null;

    $$('.hand-card', wrap).forEach(function (b) {
      const idx = Number(b.dataset.idx);
      const card = hand[idx];
      b.disabled = !playable;
      b.classList.remove('illegal');
      b.classList.toggle('unplayable', !playable);
      if (card) b.setAttribute('aria-label', 'Jogar ' + cardAriaLabel(card, { trump: card.s === st.trump }));
    });

    if (ui.kbPending && playable) {
      const first = wrap.querySelector('.hand-card:not(:disabled)');
      if (first) { ui.kbPending = false; first.focus({ preventScroll: true }); }
    }

    const swapOn = E.canSwap(st, 0) && !ui.busy && !ui.pending && !modalState.open;
    $('#btn-swap').hidden = !swapOn;

    wrap.classList.toggle('my-turn', !!playable);
    const hint = $('#hand-hint');
    if (hint) {
      hint.hidden = !playable || swapOn;
      if (playable && !swapOn) {
        const mouse = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);
        hint.textContent = mouse ? 'Clique numa carta para jogar' : 'Toque numa carta para jogar';
      }
    }

    const pill = $('#turn-pill');
    pill.classList.remove('mine', 'wait');
    if (st.phase === 'play') {
      if (ui.pending) { pill.classList.add('wait'); pill.textContent = ui.pending.phase === 'winner' ? (ui.pending.winner === 0 ? 'Vaza sua' : 'Vaza do oponente') : 'Vaza em disputa…'; }
      else if (st.turn === 0) { pill.classList.add('mine'); pill.textContent = 'Sua vez'; }
      else { pill.classList.add('wait'); pill.textContent = 'Oponente joga…'; }
    } else {
      pill.classList.add('wait');
      pill.textContent = st.phase === 'matchEnd' ? 'Partida encerrada' : 'Mão encerrada';
    }
  }

  function renderPrompt() {
    const p = $('#trick-prompt');
    let txt = '', accent = false, live = '';
    if (ui.pending) {
      if (ui.pending.phase === 'winner') {
        const who = ui.pending.winner === 0 ? 'Você' : 'Oponente';
        const pts = ui.pending.pts;
        const rl = ui.pending.rele;
        txt = who + ' levou a vaza' + (pts ? ' · +' + pts + (pts === 1 ? ' ponto' : ' pontos') : '') + (rl ? ' · Réle +' + rl.quedas : '');
        accent = ui.pending.winner === 0;
        live = who + ' levou a vaza, ' + (pts ? pts + (pts === 1 ? ' ponto' : ' pontos') : 'sem pontos') + '.' +
          (rl ? ' Réle' + (rl.type === 'trunfo' ? ' de trunfo' : '') + ': +' + rl.quedas + (rl.quedas === 1 ? ' queda.' : ' quedas.') : '');
      } else {
        txt = 'Vaza em disputa…';
      }
    } else if (st.phase !== 'play') {
      txt = '';
    } else if (st.turn === 0) {
      accent = true;
      txt = st.trick.length ? 'Você responde à vaza' : 'Você abre a vaza';
    } else {
      txt = 'Oponente pensando…';
    }
    p.textContent = txt;
    p.classList.toggle('accent', accent);
    const sr = $('#sr-live');
    if (sr && live !== ui.srLive) {
      ui.srLive = live;
      sr.textContent = live;
    }
  }

  /* ---------- toasts & floating points ---------- */
  function toast(msg, ms) {
    const host = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.textContent = msg;
    host.appendChild(el);
    while (host.children.length > 3) host.removeChild(host.firstElementChild);
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 320);
    }, ms || 1900);
  }

  function spawnGain(winner, pts) {
    const layer = $('#float-layer');
    if (!layer) return;
    const el = document.createElement('span');
    el.className = 'float-gain' + (winner === 1 ? ' neg' : '') + (pts ? '' : ' zero');
    if (pts) el.innerHTML = '<b>+' + pts + '</b><span>' + (pts === 1 ? 'ponto' : 'pontos') + '</span>';
    else el.innerHTML = '<b>Vaza</b>';
    const win = $('.trick-cards .card.winner');
    const lr = layer.getBoundingClientRect();
    if (win && lr.width) {
      const r = win.getBoundingClientRect();
      el.style.left = (r.left + r.width / 2 - lr.left) + 'px';
      el.style.top = Math.max(24, r.top - lr.top - 18) + 'px';
    }
    layer.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1500);
  }

  /* Réle bonus float, anchored under the scorer's side of the scoreboard */
  function spawnRele(rele) {
    const layer = $('#float-layer');
    if (!layer) return;
    const el = document.createElement('span');
    el.className = 'float-rele' + (rele.type === 'trunfo' ? ' trump' : '');
    el.innerHTML = '<b>Réle' + (rele.type === 'trunfo' ? ' de trunfo' : '') + '</b><span>+' + rele.quedas + (rele.quedas === 1 ? ' queda' : ' quedas') + '</span>';
    const side = $(rele.by === 0 ? '.score-you' : '.score-ai');
    const lr = layer.getBoundingClientRect();
    if (side && lr.width) {
      const r = side.getBoundingClientRect();
      el.style.left = (r.left + r.width / 2 - lr.left) + 'px';
      el.style.top = Math.max(8, r.bottom - lr.top + 14) + 'px';
    }
    layer.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2100);
  }

  function flashQuedas(winner) {
    const side = $(winner === 0 ? '.score-you' : '.score-ai');
    if (!side) return;
    side.classList.remove('rele-pop');
    void side.offsetWidth;
    side.classList.add('rele-pop');
    setTimeout(function () { side.classList.remove('rele-pop'); }, 1400);
  }

  function markCollect(winner) {
    if (prefersReducedMotion()) return;
    $$('#trick-cards .card').forEach(function (ch) {
      ch.classList.add(winner === 0 ? 'collect-me' : 'collect-ai');
    });
  }

  function shake(el) {
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
    setTimeout(function () { el.classList.remove('shake'); }, 340);
  }

  /* ---------- modal ---------- */
  function updateModalFade() {
    const root = $('#modal-root');
    const sc = $('#modal-scroll');
    const card = root && root.querySelector('.modal-card');
    if (!sc || !card) return;
    const more = sc.scrollHeight - sc.clientHeight - sc.scrollTop > 18;
    card.classList.toggle('can-scroll', more);
  }

  function openModal(html, opts) {
    opts = opts || {};
    const root = $('#modal-root');
    const body = $('#modal-body');
    body.className = 'modal-body' + (opts.cls ? ' ' + opts.cls : '');
    body.innerHTML = html;
    const card = root.querySelector('.modal-card');
    card.classList.toggle('wide', !!opts.wide);
    $('#modal-close').hidden = opts.closable === false;
    if (!modalState.open) {
      const ae = document.activeElement;
      modalState.opener = (ae && ae !== document.body && ae !== document.documentElement) ? ae : null;
      modalState.openedByKb = kbMode;
    }
    root.hidden = false;
    const sc = $('#modal-scroll');
    if (sc) sc.scrollTop = 0;
    modalState.open = true;
    modalState.closable = opts.closable !== false;
    modalState.onClose = opts.onClose || null;
    if (st && ui.screen === 'game') render();
    requestAnimationFrame(updateModalFade);
    setTimeout(updateModalFade, 60);
    setTimeout(function () {
      if (!modalState.open) return;
      const f = root.querySelector('[data-autofocus]') || root.querySelector('.modal-actions .btn-primary');
      if (f) { try { f.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }, 50);
  }

  function restoreFocus(el) {
    if (!el || !el.isConnected || el.disabled) return false;
    if (el.offsetParent === null && el !== document.body) return false;
    try { el.focus({ preventScroll: true }); return document.activeElement === el; } catch (e) { return false; }
  }

  function modalFocusables() {
    const card = $('#modal-root .modal-card');
    if (!card) return [];
    return $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', card).filter(function (el) {
      return !el.disabled && el.offsetParent !== null;
    });
  }

  function closeModal(force) {
    const root = $('#modal-root');
    if (!root || root.hidden) return;
    if (!force && !modalState.closable) { A.play('error'); return; }
    const hadFocus = root.contains(document.activeElement);
    const opener = modalState.opener;
    const openedByKb = modalState.openedByKb;
    root.hidden = true;
    modalState.open = false;
    modalState.closable = true;
    modalState.opener = null;
    modalState.openedByKb = false;
    const cb = modalState.onClose;
    modalState.onClose = null;
    if (cb && !force) cb();
    if (modalState.open) return;
    if (st && ui.screen === 'game') {
      if (!force && !openedByKb && !ui.busy && ui.kb && st.phase === 'play' && st.turn === 0 && hadFocus) {
        ui.kbPending = true;
      }
      render();
    }
    const ae = document.activeElement;
    const handTook = !!(ae && ae.classList && ae.classList.contains('hand-card'));
    if (!handTook) {
      const ok = restoreFocus(opener);
      if (!ok && st && ui.screen === 'game' && !ui.busy && st.phase === 'play' && st.turn === 0 && !modalState.open) focusFirstPlayable();
      else if (!ok && ui.screen === 'menu') restoreFocus($('#btn-play'));
    }
  }

  function addQuitModal() {
    if (!st || modalState.open) return false;
    if (ui.busy || ui.pending || (st.phase === 'play' && st.turn === 1)) {
      A.play('error');
      toast('Aguarde a vaza terminar.');
      return false;
    }
    A.play('click');
    openModal(
      '<div class="modal-kicker">Partida em andamento</div>' +
      '<h2 class="modal-title" id="modal-title">Deixar a <em>mesa</em>?</h2>' +
      '<p class="modal-text">A mão atual será descartada e o placar desta partida não será salvo.</p>' +
      '<div class="modal-actions">' +
      '  <button class="btn btn-primary" type="button" data-action="close-modal" data-autofocus>Continuar jogando</button>' +
      '  <button class="btn btn-ghost" type="button" data-action="to-menu">Sair para o menu</button>' +
      '</div>',
      { closable: true }
    );
    return true;
  }

  function quedasBoard(q0, q1, total) {
    const a = Math.max(total, q0), b = Math.max(total, q1);
    const word = total === 1 ? 'queda' : 'quedas';
    return '<div class="q-board" role="group" aria-label="Quedas na partida">' +
      '<div class="q-side' + (q0 > q1 ? ' lead' : '') + '">' +
      '  <span class="q-who" aria-hidden="true">Você</span>' +
      '  <span class="q-row" aria-hidden="true"><span class="quedas big">' + dots(q0, a) + '</span><b class="q-num">' + q0 + '</b></span>' +
      '  <span class="sr-only">Você: ' + q0 + ' de ' + total + ' ' + word + '</span>' +
      '</div>' +
      '<span class="q-vs" aria-hidden="true">×</span>' +
      '<div class="q-side' + (q1 > q0 ? ' lead' : '') + '">' +
      '  <span class="q-who" aria-hidden="true">Oponente</span>' +
      '  <span class="q-row" aria-hidden="true"><span class="quedas big">' + dots(q1, b) + '</span><b class="q-num">' + q1 + '</b></span>' +
      '  <span class="sr-only">Oponente: ' + q1 + ' de ' + total + ' ' + word + '</span>' +
      '</div>' +
      '</div>';
  }

  function dealModalHTML() {
    const dr = st.dealResult || { points: st.points, gain: [0, 0], dealNo: st.dealNo };
    const a = dr.points[0], b = dr.points[1];
    const win = a === b ? -1 : (a > b ? 0 : 1);
    const g = dr.gain;
    let title;
    if (win === -1) title = 'Mão <em>empatada</em>';
    else if (win === 0) title = g[0] >= 3 ? 'Capote! <em>120 pontos</em>' : 'Você levou a <em>mão</em>';
    else title = g[1] >= 3 ? 'Capote do <em>oponente</em>' : 'O oponente levou a <em>mão</em>';
    const gainTxt = g[0] ? 'Você ganhou <b>' + g[0] + (g[0] === 1 ? ' queda' : ' quedas') + '</b>'
      : g[1] ? 'O oponente ganhou <b>' + g[1] + (g[1] === 1 ? ' queda' : ' quedas') + '</b>'
        : (a === b ? 'Ninguém marca queda nesta mão — 60 a 60.' : 'Nenhum dos dois chegou a 61 pontos — nenhuma queda pelos pontos.');
    const dealReles = (st.reles || []).filter(function (r) { return r.dealNo === dr.dealNo; });
    let rl0 = 0, rl1 = 0;
    dealReles.forEach(function (r) { if (r.by === 0) rl0 += r.quedas; else rl1 += r.quedas; });
    const releTxt = (rl0 || rl1)
      ? '<div class="quedas-gain rele-line">Réle nesta mão: ' + (rl0 ? 'Você <b>+' + rl0 + '</b>' : '') +
        (rl0 && rl1 ? ' · ' : '') + (rl1 ? 'Oponente <b>+' + rl1 + '</b>' : '') + '</div>'
      : '';
    return (
      '<div class="modal-kicker">Mão ' + dr.dealNo + ' · encerrada</div>' +
      '<h2 class="modal-title" id="modal-title">' + title + '</h2>' +
      '<div class="score-hero">' +
      '  <div class="side' + (win === 0 ? ' win' : '') + '"><span class="who">Você</span><span class="num">' + a + '</span></div>' +
      '  <span class="x">×</span>' +
      '  <div class="side' + (win === 1 ? ' win' : '') + '"><span class="who">Oponente</span><span class="num">' + b + '</span></div>' +
      '</div>' +
      '<div class="quedas-gain">' + gainTxt + '</div>' + releTxt +
      '<div class="quedas-panel"><span class="q-label">Quedas na partida</span>' +
      quedasBoard(st.quedas[0], st.quedas[1], st.target) +
      '</div>' +
      '<div class="modal-actions"><button class="btn btn-primary" type="button" data-action="next-deal" data-autofocus>Próxima mão <span aria-hidden="true">→</span></button></div>'
    );
  }

  function showDealModal() {
    openModal(dealModalHTML(), { closable: false });
  }

  function celebrateHTML(won) {
    if (prefersReducedMotion()) return '';
    const n = won ? 14 : 8;
    let s = '<div class="celebrate ' + (won ? 'win' : 'lose') + '" aria-hidden="true">';
    if (won) s += '<span class="celebrate-rays"></span><span class="celebrate-glow"></span>';
    for (let i = 0; i < n; i++) {
      const a = Math.round((i / n) * 360 + (Math.random() * 14 - 7));
      const d = Math.round((won ? 66 : 44) + Math.random() * (won ? 52 : 38));
      const sz = ((won ? 3 : 2.2) + Math.random() * 3).toFixed(1);
      const dl = Math.round(Math.random() * (won ? 170 : 420));
      const dur = Math.round((won ? 960 : 1400) + Math.random() * 420);
      s += '<i style="--a:' + a + 'deg;--d:' + d + 'px;--s:' + sz + 'px;--dl:' + dl + 'ms;--dur:' + dur + 'ms"></i>';
    }
    return s + '</div>';
  }

  function matchModalHTML() {
    const won = st.winner === 0;
    const s = loadStats();
    const last = st.history[st.history.length - 1];
    let lastLine = last ? '<div class="quedas-gain">Última mão: <b>Você ' + last.points[0] + ' × ' + last.points[1] + ' Oponente</b></div>' : '';
    const lastReles = (st.reles || []).filter(function (r) { return r.dealNo === st.dealNo; });
    let lr0 = 0, lr1 = 0;
    lastReles.forEach(function (r) { if (r.by === 0) lr0 += r.quedas; else lr1 += r.quedas; });
    if (lr0 || lr1) {
      lastLine += '<div class="quedas-gain rele-line">Réles na última mão: ' + (lr0 ? 'Você <b>+' + lr0 + '</b>' : '') +
        (lr0 && lr1 ? ' · ' : '') + (lr1 ? 'Oponente <b>+' + lr1 + '</b>' : '') + '</div>';
    }
    const streakLine = s.streak > 0
      ? '<div class="quedas-gain">Sequência atual: <b>' + s.streak + '</b> · melhor sequência: <b>' + s.best + '</b></div>'
      : (s.best > 0 ? '<div class="quedas-gain">Melhor sequência: <b>' + s.best + '</b></div>' : '');
    return (
      '<div class="center">' +
      '  <div class="hero-emblem"><svg aria-hidden="true"><use href="#ui-trophy"></use></svg>' + celebrateHTML(won) + '</div>' +
      '  <div class="modal-kicker">Partida encerrada</div>' +
      '  <h2 class="modal-title" id="modal-title">' + (won ? 'Vitória' : 'Derrota') + '</h2>' +
      '</div>' +
      '<p class="modal-text center">' + (won ? 'A mesa foi sua. Você administrou o trunfo e fechou a partida.' : 'O oponente foi mais preciso desta vez. A revanche está logo ali.') + '</p>' +
      '<div class="quedas-panel"><span class="q-label">Quedas finais</span>' +
      quedasBoard(st.quedas[0], st.quedas[1], Math.max(st.target, st.quedas[0], st.quedas[1])) +
      '</div>' +
      lastLine +
      streakLine +
      '<div class="modal-actions">' +
      '  <button class="btn btn-primary" type="button" data-action="play-again" data-autofocus>Jogar novamente</button>' +
      '  <div class="modal-subactions">' +
      '    <button class="btn btn-ghost" type="button" data-action="to-menu">Menu</button>' +
      '    <button class="btn btn-ghost" type="button" data-action="open-stats">Estatísticas</button>' +
      '  </div>' +
      '</div>'
    );
  }

  function showMatchModal() {
    const won = !!(st && st.winner === 0);
    openModal(matchModalHTML(), { closable: true, cls: won ? 'match-win' : 'match-lose' });
    setTimeout(function () {
      $$('#modal-body .celebrate').forEach(function (c) { if (c.parentNode) c.parentNode.removeChild(c); });
    }, 2100);
  }

  function statsHTML() {
    const s = loadStats();
    const total = s.w + s.l;
    const wr = total ? Math.round(100 * s.w / total) + '%' : '—';
    const rows = ['facil', 'medio', 'dificil'].map(function (d) {
      const b = s.by[d];
      return '<div class="diff-row"><b>' + DIFF_LABEL[d] + '</b><span class="wl">' + b.w + ' V · ' + b.l + ' D</span></div>';
    }).join('');
    const inMatch = st && st.phase === 'matchEnd';
    return (
      '<div class="modal-kicker">Seu histórico</div>' +
      '<h2 class="modal-title" id="modal-title">Estatísticas</h2>' +
      '<div class="stat-grid">' +
      '  <div class="stat"><b>' + s.w + '</b><span>Vitórias</span></div>' +
      '  <div class="stat"><b>' + s.l + '</b><span>Derrotas</span></div>' +
      '  <div class="stat"><b>' + wr + '</b><span>Aproveitamento</span></div>' +
      '</div>' +
      '<div class="stat-grid" style="grid-template-columns:1fr 1fr;margin-top:0">' +
      '  <div class="stat"><b>' + s.best + '</b><span>Melhor sequência</span></div>' +
      '  <div class="stat"><b>' + s.streak + '</b><span>Sequência atual</span></div>' +
      '</div>' +
      '<div class="diff-stats">' + rows + '</div>' +
      (total === 0 ? '<p class="modal-text center" style="margin-top:14px">Ainda sem partidas registradas. A mesa está esperando.</p>' : '') +
      '<div class="modal-actions"><button class="btn btn-primary" type="button" data-action="' + (inMatch ? 'show-result' : 'close-modal') + '" data-autofocus>' + (inMatch ? 'Ver resultado' : 'Voltar') + '</button></div>'
    );
  }

  function openStats() {
    const backToResult = !!(st && st.phase === 'matchEnd');
    openModal(statsHTML(), { closable: true, onClose: backToResult ? showMatchModal : null });
  }

  function rulesHTML() {
    return (
      '<div class="rules-head">' +
      '  <div class="modal-kicker">Como jogar</div>' +
      '  <h2 class="modal-title" id="modal-title">A arte da <em>vaza</em></h2>' +
      '  <p class="rules-lead">Bisca: dois jogadores, baralho de 40 cartas. Some mais pontos que o oponente a cada mão e chegue primeiro a 3 quedas.</p>' +
      '</div>' +
      '<div class="rules-grid">' +
      '<div class="rules-col">' +
      '<div class="rules-sec">' +
      '  <h3>O baralho e os pontos</h3>' +
      '  <p>Cada naipe tem dez cartas: <b>Ás, 7, Rei, Valete, Dama, 6, 5, 4, 3 e 2</b>. Ao todo são <b>120 pontos</b> por mão.</p>' +
      '  <div class="vals">' +
      '    <div class="val"><b>A</b><span>Ás · 11</span></div>' +
      '    <div class="val"><b>7</b><span>Sete · 10</span></div>' +
      '    <div class="val"><b>R</b><span>Rei · 4</span></div>' +
      '    <div class="val"><b>V</b><span>Valete · 3</span></div>' +
      '    <div class="val"><b>D</b><span>Dama · 2</span></div>' +
      '  </div>' +
      '  <p style="margin-top:9px">As cartas <b>6, 5, 4, 3 e 2</b> valem zero — mas decidem vazas. A força segue a mesma ordem: <b>Ás &gt; 7 &gt; Rei &gt; Valete &gt; Dama &gt; 6 &gt; 5 &gt; 4 &gt; 3 &gt; 2</b>.</p>' +
      '</div>' +
      '<div class="rules-sec">' +
      '  <h3>A mesa</h3>' +
      '  <ol class="steps">' +
      '    <li><b>Distribuição:</b> três cartas para cada jogador. A carta seguinte é virada — a <b>vira</b> — e define o <b>naipe de trunfo</b> de toda a mão. Ela fica no fundo do monte e é a última a ser comprada.</li>' +
      '    <li><b>Vaza:</b> quem abre joga qualquer carta. O outro também pode jogar <b>qualquer carta, de qualquer naipe</b> — não há obrigação de seguir o naipe. Para vencer, é preciso jogar um trunfo mais alto ou uma carta mais alta do naipe puxado.</li>' +
      '    <li><b>Quem leva:</b> o trunfo mais alto vence; sem trunfo, vence a carta mais alta do naipe puxado. O vencedor soma os pontos das duas cartas e abre a vaza seguinte.</li>' +
      '    <li><b>Compra:</b> depois de cada vaza, enquanto houver monte, quem venceu compra primeiro e o outro em seguida. São 20 vazas por mão.</li>' +
      '  </ol>' +
      '</div>' +
      '</div>' +
      '<div class="rules-col">' +
      '<div class="rules-sec">' +
      '  <h3>A troca do 2 pela vira</h3>' +
      '  <p>Quem tem o <b>2 do naipe de trunfo</b> pode trocá-lo pela vira na sua vez, enquanto houver cartas no monte. O 2 vira a nova vira e o trunfo não muda; depois, jogue normalmente. O botão <b>“Trocar o 2 pela vira”</b> aparece acima da mão quando disponível.</p>' +
      '</div>' +
      '<div class="rules-sec">' +
      '  <h3>Pontuação e quedas</h3>' +
      '  <div class="rules-cols">' +
      '    <p><b>61 a 90 pontos</b> — 1 queda</p>' +
      '    <p><b>91 a 119 pontos</b> — 2 quedas</p>' +
      '    <p><b>120 pontos</b> (capote) — 3 quedas</p>' +
      '    <p><b>60 a 60</b> — ninguém pontua</p>' +
      '  </div>' +
      '  <p style="margin-top:8px">A partida termina quando alguém soma <b>3 quedas</b>. Você abre a primeira vaza da primeira mão; nas mãos seguintes, a saída alterna.</p>' +
      '</div>' +
      '<div class="rules-sec rules-rele">' +
      '  <h3>Réle — bônus de quedas</h3>' +
      '  <p>Se o adversário puxa o <b>7</b> e você responde com o <b>Ás do mesmo naipe</b>, é <b>Réle</b>: o bônus vai direto para as suas quedas, sem mexer nos pontos.</p>' +
      '  <div class="rele-rows">' +
      '    <span><b>Réle normal</b> · Ás sobre o 7 do naipe comum <i>+1 queda</i></span>' +
      '    <span><b>Réle de trunfo</b> · Ás sobre o 7 de trunfo <i>+2 quedas</i></span>' +
      '  </div>' +
      '  <p>O Réle não encerra a partida na hora: a mão segue e, no fim dela, quem tiver <b>3 quedas</b> vence.</p>' +
      '</div>' +
      '<div class="rules-sec">' +
      '  <h3>Controles</h3>' +
      '  <p><b>Mouse ou toque:</b> escolha a carta na sua mão. <b>Teclado:</b> setas para percorrer a mão, Enter ou Espaço para jogar, Esc para fechar janelas.</p>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="modal-actions"><button class="btn btn-primary" type="button" data-action="close-modal" data-autofocus>' + (ui.screen === 'menu' ? 'Entendi, vamos jogar' : 'Voltar ao jogo') + '</button></div>'
    );
  }

  function openRules() {
    A.play('click');
    openModal(rulesHTML(), { closable: true, wide: true });
  }

  /* ---------- play flow ---------- */
  function applyResult(res) {
    if (res && res.ok && res.trickComplete) {
      ui.pending = { cards: res.cards, winner: res.winner, pts: res.pts, phase: 'reveal', rele: res.rele || null };
    }
  }

  async function kickoff() {
    if (!st || st.phase !== 'play' || st.turn !== 1) { render(); return; }
    const own = !ui.busy;
    if (own) ui.busy = true;
    try { await aiTurn(); } finally {
      if (own) ui.busy = false;
      render();
      if (!ui.busy && ui.kb && st && st.phase === 'play' && st.turn === 0 && !modalState.open) focusFirstPlayable();
    }
  }

  async function aiTurn() {
    if (!st || st.phase !== 'play' || st.turn !== 1) return;
    render();
    await sleep(430 * SPEED);
    if (!st || st.phase !== 'play' || st.turn !== 1) return;
    if (E.canSwap(st, 1) && E.aiSwap(st, st.difficulty, 1)) {
      const sw = E.swapVira(st, 1);
      if (sw.ok) {
        A.play('swap');
        toast('O oponente trocou o 2 pela vira.');
        render();
        await sleep(480 * SPEED);
      }
    }
    if (!st || st.phase !== 'play' || st.turn !== 1) return;
    const idx = E.aiChoose(st, st.difficulty, 1);
    const res = E.playCard(st, 1, idx);
    if (!res.ok) { console.error('BISCA AI error:', res.error); return; }
    applyResult(res);
    A.play('ai');
    render();
    await flowAfterPlay(res);
  }

  async function flowAfterPlay(res) {
    if (!res || !res.ok) return;
    if (!res.trickComplete) {
      if (st.turn === 1) await aiTurn();
      return;
    }
    await sleep(440 * SPEED);
    if (!ui.pending) return;
    ui.pending.phase = 'winner';
    render();
    const quiet = res.pts < 6;
    A.play(quiet ? 'trick' : (res.winner === 0 ? 'win' : 'lose'));
    spawnGain(res.winner, res.pts);
    if (res.rele) {
      A.play('rele');
      spawnRele(res.rele);
      flashQuedas(res.rele.by);
      toast((res.rele.type === 'trunfo' ? 'Réle de trunfo! +2 quedas' : 'Réle! +1 queda') + (res.rele.by === 0 ? ' para você' : ' para o oponente'));
    }
    await sleep(460 * SPEED);
    if (ui.pending && SPEED >= 0.5) markCollect(ui.pending.winner);
    await sleep(520 * SPEED);
    ui.pending = null;
    render();
    if (res.dealEnd || res.matchEnd) {
      await sleep(110 * SPEED);
      if (res.matchEnd) {
        if (!ui.recorded) { ui.recorded = true; recordMatch(st.winner); }
        A.play(st.winner === 0 ? 'matchWin' : 'matchLose');
        showMatchModal();
      } else {
        A.play('dealEnd');
        showDealModal();
      }
      return;
    }
    if (st.turn === 1) await aiTurn();
  }

  async function humanPlay(idx, cardBtn) {
    if (!st || ui.busy || st.phase !== 'play' || st.turn !== 0 || modalState.open) return false;
    const legal = E.legalMoves(st, 0);
    if (legal.indexOf(idx) < 0) {
      A.play('error');
      toast('Jogada inválida.');
      if (cardBtn) shake(cardBtn);
      return false;
    }
    ui.busy = true;
    try {
      if (cardBtn) cardBtn.classList.add('played-out');
      render();
      const t = 130 * SPEED;
      if (t > 0) await sleep(t);
      const res = E.playCard(st, 0, idx);
      if (!res.ok) { A.play('error'); return false; }
      applyResult(res);
      A.play('play');
      render();
      await flowAfterPlay(res);
      return true;
    } catch (err) {
      console.error('BISCA play error:', err);
      return false;
    } finally {
      ui.busy = false;
      if (st) render();
      if (ui.kb && st && st.phase === 'play' && st.turn === 0 && !modalState.open) focusFirstPlayable();
    }
  }

  function focusFirstPlayable() {
    const b = $('#player-hand .hand-card:not(:disabled)');
    if (b) b.focus({ preventScroll: true });
  }

  function doSwap() {
    if (!st || ui.busy || modalState.open) return false;
    if (st.phase !== 'play' || st.turn !== 0 || ui.pending) return false;
    const r = E.swapVira(st, 0);
    if (!r.ok) { A.play('error'); toast('A troca não está disponível agora.'); return false; }
    const btn = $('#btn-swap');
    const viaKb = !!(btn && document.activeElement === btn);
    A.play('swap');
    toast('Você trocou o 2 pela vira. O trunfo continua ' + E.SUIT[st.trump].name + '.');
    render();
    if (viaKb) { ui.kb = true; ui.kbPending = false; focusFirstPlayable(); }
    return true;
  }

  async function nextDealFlow() {
    if (!st || st.phase !== 'dealEnd' || ui.busy) return false;
    ui.busy = true;
    try {
      closeModal(true);
      E.nextDeal(st);
      ui.pending = null; ui.trickSig = ''; ui.handSig = ''; ui.oppSig = ''; ui.viraSig = ''; ui.monteSig = '';
      ui.prevHandIds = null; ui.freshIds = null; ui.kbPending = ui.kb;
      $('#float-layer').innerHTML = '';
      A.play('deal');
      render();
      if (st.turn === 1) await kickoff();
      return true;
    } finally {
      ui.busy = false;
      if (st) render();
    }
  }

  /* ---------- bindings ---------- */
  function bind() {
    $$('.seg-btn').forEach(function (b) {
      b.addEventListener('click', function () { setDifficulty(b.dataset.diff); });
    });
    const seg = $('#difficulty-seg');
    seg.addEventListener('keydown', function (ev) {
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[ev.key];
      let i = -1;
      const order = ['facil', 'medio', 'dificil'];
      if (ev.key === 'Home') i = 0;
      else if (ev.key === 'End') i = 2;
      else if (step != null) i = (order.indexOf(ui.difficulty) + step + 3) % 3;
      if (i < 0) return;
      ev.preventDefault();
      setDifficulty(order[i]);
      $$('.seg-btn', seg)[i].focus();
    });

    $$('.style-btn').forEach(function (b) {
      b.addEventListener('click', function () { setCardStyle(b.dataset.style); });
    });
    const styleSeg = $('#style-seg');
    if (styleSeg) {
      styleSeg.addEventListener('keydown', function (ev) {
        const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[ev.key];
        let i = -1;
        if (ev.key === 'Home') i = 0;
        else if (ev.key === 'End') i = CARD_STYLE_ORDER.length - 1;
        else if (step != null) i = (CARD_STYLE_ORDER.indexOf(ui.cardStyle) + step + CARD_STYLE_ORDER.length) % CARD_STYLE_ORDER.length;
        if (i < 0) return;
        ev.preventDefault();
        setCardStyle(CARD_STYLE_ORDER[i]);
        $$('.style-btn', styleSeg)[i].focus();
      });
    }

    $('#btn-play').addEventListener('click', function () { A.play('click'); startMatch({ difficulty: ui.difficulty }); });
    $('#btn-rules').addEventListener('click', openRules);
    $('#btn-rules-game').addEventListener('click', openRules);
    $('#btn-stats').addEventListener('click', function () { A.play('click'); openStats(); });
    $('#btn-sound').addEventListener('click', toggleSound);
    $('#btn-sound-menu').addEventListener('click', toggleSound);
    $('#btn-home').addEventListener('click', function () {
      if (!st) { goMenu(); return; }
      if (st.phase === 'matchEnd') { goMenu(); return; }
      if (modalState.open) return;
      addQuitModal();
    });
    $('#btn-swap').addEventListener('click', doSwap);

    const handWrap = $('#player-hand');
    handWrap.addEventListener('click', function (ev) {
      const b = ev.target.closest('.hand-card');
      if (!b || b.disabled) return;
      if (ev.detail === 0) ui.kb = true;
      humanPlay(Number(b.dataset.idx), b);
    });
    handWrap.addEventListener('keydown', function (ev) {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(ev.key) < 0) return;
      const cards = $$('.hand-card', handWrap).filter(function (x) { return !x.disabled; });
      if (!cards.length) return;
      const cur = cards.indexOf(document.activeElement);
      let next = cur;
      if (ev.key === 'ArrowLeft') next = cur <= 0 ? cards.length - 1 : cur - 1;
      else if (ev.key === 'ArrowRight') next = cur < 0 || cur >= cards.length - 1 ? 0 : cur + 1;
      else if (ev.key === 'Home') next = 0;
      else if (ev.key === 'End') next = cards.length - 1;
      ev.preventDefault();
      ui.kb = true;
      cards[next].focus();
    });
    handWrap.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Spacebar') {
        const b = ev.target.closest('.hand-card');
        if (b && !b.disabled) ui.kb = true;
      }
    });

    $('#modal-close').addEventListener('click', function () { closeModal(false); });
    document.addEventListener('keydown', function () { kbMode = true; }, true);
    document.addEventListener('pointerdown', function () { kbMode = false; }, true);
    $('#modal-scroll').addEventListener('scroll', updateModalFade, { passive: true });
    $('#modal-root').addEventListener('click', function (ev) {
      if (ev.target.dataset && ev.target.dataset.close) closeModal(false);
    });
    $('#modal-body').addEventListener('click', function (ev) {
      if (!modalState.open) return;
      const el = ev.target.closest('[data-action]');
      if (!el) return;
      const action = el.dataset.action;
      if (action === 'close-modal') closeModal(true);
      else if (action === 'next-deal') nextDealFlow();
      else if (action === 'play-again') { closeModal(true); startMatch({ difficulty: ui.difficulty }); }
      else if (action === 'to-menu') goMenu();
      else if (action === 'open-stats') openStats();
      else if (action === 'show-result') showMatchModal();
      else if (action === 'quit') goMenu();
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Tab' && modalState.open) {
        const card = $('#modal-root .modal-card');
        if (!card) return;
        const f = modalFocusables();
        if (!f.length) { ev.preventDefault(); card.focus({ preventScroll: true }); return; }
        const first = f[0], last = f[f.length - 1], ae = document.activeElement;
        if (!card.contains(ae)) { ev.preventDefault(); (ev.shiftKey ? last : first).focus(); return; }
        if (ev.shiftKey && ae === first) { ev.preventDefault(); last.focus(); }
        else if (!ev.shiftKey && ae === last) { ev.preventDefault(); first.focus(); }
        return;
      }
      if (ev.key === 'Escape') {
        if (modalState.open) closeModal(false);
      }
    });
  }

  /* ---------- init ---------- */
  function init() {
    loadPrefs();
    A.setMuted(ui.muted);
    armMusicGesture();
    updateSoundButtons();
    buildHeroFan();
    bind();
    renderMenu();
    showScreen('menu');
    $( '#modal-root' ).hidden = true;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* ---------- test hooks ---------- */
  window.BISCA_TEST = {
    version: E.VERSION + '-ui',
    engine: E,
    start: function (opts) { startMatch(opts || {}); return true; },
    state: function () { return st ? E.cloneState(st) : null; },
    dom: function () {
      const root = document.documentElement;
      const swap = $('#btn-swap');
      return {
        screen: ui.screen, busy: ui.busy, pending: !!ui.pending,
        cardStyle: ui.cardStyle,
        modalOpen: modalState.open,
        modalTitle: (document.getElementById('modal-title') || {}).textContent || null,
        handCount: $$('#player-hand .hand-card').length,
        overflowX: root.scrollWidth - window.innerWidth,
        overflowY: root.scrollHeight - window.innerHeight,
        swapVisible: swap ? !swap.hidden : false,
        turnPill: $('#turn-pill') ? $('#turn-pill').textContent : null,
        prompt: $('#trick-prompt') ? $('#trick-prompt').textContent : null,
        vw: window.innerWidth, vh: window.innerHeight
      };
    },
    speed: function (s) { SPEED = s == null ? 0 : s; return SPEED; },
    bgm: function () { return A.bgmState ? A.bgmState() : null; },
    setStyle: function (s) { setCardStyle(s, true); return ui.cardStyle; },
    play: async function (idx) { await humanPlay(idx, $('#player-hand .hand-card[data-idx="' + idx + '"]')); return st ? E.cloneState(st) : null; },
    playBtn: async function (idx) { const b = $('#player-hand .hand-card[data-idx="' + idx + '"]'); return await humanPlay(idx, b); },
    swap: function () { doSwap(); return st ? E.cloneState(st) : null; },
    nextDeal: async function () { await nextDealFlow(); return st ? E.cloneState(st) : null; },
    loadState: function (obj) {
      st = E.cloneState(obj);
      ui.busy = false; ui.pending = null; ui.trickSig = ''; ui.handSig = ''; ui.oppSig = ''; ui.viraSig = ''; ui.monteSig = '';
      ui.prevHandIds = null; ui.freshIds = null; ui.kbPending = false;
      closeModal(true);
      showScreen('game');
      render();
      return true;
    },
    patch: function (obj) {
      if (!st) return false;
      Object.assign(st, obj);
      ui.trickSig = ''; ui.handSig = ''; ui.oppSig = ''; ui.viraSig = ''; ui.monteSig = '';
      ui.prevHandIds = null; render();
      return true;
    },
    openRules: openRules,
    openStats: openStats,
    closeModal: function () { closeModal(true); },
    showMatchModal: showMatchModal
  };
})();
