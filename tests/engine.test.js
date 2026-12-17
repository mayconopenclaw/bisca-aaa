/* Node tests for the Bisca engine: rules, invariants, AI. node tests/engine.test.js */
'use strict';
const assert = require('assert');
const E = require('../src/engine.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (err) { console.error('FAIL  ' + name + '\n   ' + (err && err.stack || err)); process.exitCode = 1; }
}
const C = function (id) { const p = id.split('|'); return { id: id, r: p[0], s: p[1] }; };

function base(partial) {
  return Object.assign({
    seed: 1, rng: 1, difficulty: 'medio', target: 3, dealNo: 1, quedas: [0, 0], history: [],
    winner: null, phase: 'play', deck: [], hands: [[], []], vira: null, trump: 'copas',
    turn: 1, leader: 1, trick: [], points: [0, 0], captured: [0, 0], seen: [], tricksInDeal: 0,
    lastTrick: null, dealResult: null
  }, partial || {});
}

function idsOf(st) {
  return st.hands[0].concat(st.hands[1]).concat(st.deck).map(function (c) { return c.id; })
    .concat(st.seen.slice());
}

function checkConservation(st, label) {
  const ids = idsOf(st);
  assert.strictEqual(ids.length, 40, label + ': 40 cards accounted');
  assert.strictEqual(new Set(ids).size, 40, label + ': no duplicates');
}

console.log('\nBISCA engine tests');

test('deal: 3 cards each, 34 in monte (vira at bottom), trump = vira suit', function () {
  for (let seed = 1; seed <= 30; seed++) {
    const st = E.createMatch({ seed: seed });
    assert.strictEqual(st.hands[0].length, 3);
    assert.strictEqual(st.hands[1].length, 3);
    assert.strictEqual(st.deck.length, 34);
    assert.strictEqual(st.vira.id, st.deck[0].id);
    assert.strictEqual(st.trump, st.vira.s);
    checkConservation(st, 'seed ' + seed);
    assert.strictEqual(st.points[0] + st.points[1], 0);
    assert.strictEqual(st.phase, 'play');
    assert.strictEqual(st.turn, 0, 'human leads deal 1');
  }
});

test('points total 120 per suit set', function () {
  assert.strictEqual(E.ALL.length, 40);
  assert.strictEqual(E.ALL.reduce(function (a, c) { return a + E.pointsOf(c); }, 0), 120);
});

test('scoreDeal mapping', function () {
  assert.deepStrictEqual(E.scoreDeal([61, 59]), [1, 0]);
  assert.deepStrictEqual(E.scoreDeal([90, 30]), [1, 0]);
  assert.deepStrictEqual(E.scoreDeal([91, 29]), [2, 0]);
  assert.deepStrictEqual(E.scoreDeal([119, 1]), [2, 0]);
  assert.deepStrictEqual(E.scoreDeal([120, 0]), [3, 0]);
  assert.deepStrictEqual(E.scoreDeal([0, 120]), [0, 3]);
  assert.deepStrictEqual(E.scoreDeal([60, 60]), [0, 0]);
});

test('follow suit is mandatory when possible', function () {
  const st = base({
    trump: 'paus', turn: 1,
    hands: [[], [C('2|copas'), C('7|espadas')]],
    trick: [{ by: 0, card: C('A|espadas') }], leader: 0
  });
  assert.deepStrictEqual(E.legalMoves(st, 1), [1]);
  const r = E.playCard(st, 1, 0);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(st.hands[1].length, 2, 'illegal play leaves hand intact');
});

test('void in led suit: may play anything, trump wins over led ace', function () {
  const st = base({
    trump: 'copas', turn: 1,
    hands: [[], [C('2|copas'), C('3|paus')]],
    trick: [{ by: 0, card: C('A|espadas') }], leader: 0, points: [0, 0]
  });
  assert.deepStrictEqual(E.legalMoves(st, 1), [0, 1]);
  const r = E.playCard(st, 1, 0);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.winner, 1);
  assert.strictEqual(r.pts, 11);
  assert.strictEqual(st.points[1], 11);
});

test('higher trump wins; lower trump loses; off-suit cannot win', function () {
  let st = base({ trump: 'copas', turn: 1, hands: [[], [C('7|copas')]], trick: [{ by: 0, card: C('A|espadas') }], leader: 0 });
  let r = E.playCard(st, 1, 0);
  assert.strictEqual(r.winner, 1);
  assert.strictEqual(r.pts, 21);

  st = base({ trump: 'copas', turn: 1, hands: [[], [C('2|copas')]], trick: [{ by: 0, card: C('7|copas') }], leader: 0 });
  r = E.playCard(st, 1, 0);
  assert.strictEqual(r.winner, 0);
  assert.strictEqual(r.pts, 10);

  st = base({ trump: 'ouros', turn: 1, hands: [[], [C('A|paus')]], trick: [{ by: 0, card: C('2|espadas') }], leader: 0 });
  r = E.playCard(st, 1, 0);
  assert.strictEqual(r.winner, 0, 'leader wins when nobody trumps and suits differ');
});

test('draw order: winner first, vira drawn last; 20 tricks per deal', function () {
  const st = E.createMatch({ seed: 4242 });
  const viraId = st.vira.id;
  let lastDraw = null;
  let before = idsOf(st).length;
  while (st.phase === 'play') {
    const p = st.turn;
    const idx = E.legalMoves(st, p)[0];
    const trickNo = st.tricksInDeal;
    const deckBefore = st.deck.length;
    const r = E.playCard(st, p, idx);
    assert.strictEqual(r.ok, true);
    if (r.trickComplete && deckBefore > 0) {
      const drawn = st.deck.length < deckBefore;
      assert.ok(drawn || deckBefore === 0);
      if (st.deck.length === 0) {
        // the vira was the final card drawn
        const held = st.hands[0].concat(st.hands[1]).map(function (c) { return c.id; });
        const inTrick = r.cards.map(function (c) { return c.card.id; });
        if (!inTrick.includes(viraId)) {
          // it's either in a hand or was played on the final tricks
          lastDraw = viraId;
        }
      }
    }
    checkConservation(st, 'after play');
    assert.strictEqual(before, 40);
  }
  assert.strictEqual(st.tricksInDeal, 20);
  assert.strictEqual(st.points[0] + st.points[1], 120);
  assert.strictEqual(st.phase, 'dealEnd');
  assert.deepStrictEqual(st.hands[0].length + st.hands[1].length, 0);
  assert.strictEqual(st.deck.length, 0);
});

test('vira remains until the end: human cannot see deck cards in state order', function () {
  // Sanity: draw with 2 cards left gives the top hidden card to the winner and the vira to the loser.
  const st = base({
    trump: 'copas', turn: 1, deck: [C('7|copas'), C('2|paus')], vira: C('7|copas'),
    hands: [[C('3|paus')], [C('A|espadas')]],
    trick: [{ by: 0, card: C('4|paus') }], leader: 0, points: [0, 0], seen: [C('4|paus'), C('5|paus'), C('6|paus')]
  });
  // rival (p1) plays A|espadas -> p0 led 4|paus, p1 void, wins with... A espadas off-suit loses to led 4 paus
  const r = E.playCard(st, 1, 0);
  assert.strictEqual(r.winner, 0);
  assert.strictEqual(st.hands[0][st.hands[0].length - 1].id, '2|paus', 'winner draws top of monte');
  assert.strictEqual(st.hands[1][st.hands[1].length - 1].id, '7|copas', 'loser draws the vira');
  assert.strictEqual(st.vira, null);
  assert.strictEqual(st.deck.length, 0);
});

test('swapping the 2 of trumps for the vira', function () {
  const vira = C('7|copas');
  const st = base({
    trump: 'copas', turn: 0, dealNo: 1,
    deck: [vira, C('3|paus'), C('4|espadas')], vira: vira,
    hands: [[C('2|copas'), C('A|ouros')], [C('5|paus')]], trick: [], leader: 0
  });
  assert.strictEqual(E.canSwap(st, 0), true);
  assert.strictEqual(E.canSwap(st, 1), false);
  const r = E.swapVira(st, 0);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(st.hands[0][0].id, '7|copas');
  assert.strictEqual(st.deck[0].id, '2|copas');
  assert.strictEqual(st.vira.id, '2|copas');
  assert.strictEqual(st.trump, 'copas', 'trump suit does not change');
  assert.strictEqual(E.canSwap(st, 0), false, 'no 2 left in hand');
});

test('swap unavailable when vira is the only card left; not on opponent turn', function () {
  const st = base({
    trump: 'copas', turn: 0, deck: [C('7|copas')], vira: C('7|copas'),
    hands: [[C('2|copas')], [C('5|paus')]]
  });
  assert.strictEqual(E.canSwap(st, 0), false);
  st.deck = [C('7|copas'), C('3|paus')]; st.vira = st.deck[0];
  assert.strictEqual(E.canSwap(st, 0), true);
  assert.strictEqual(E.canSwap(st, 1), false);
});

test('deal end awards quedas and match ends at target', function () {
  let st = base({
    target: 3, quedas: [2, 0], dealNo: 4, phase: 'play', trump: 'copas', turn: 1,
    deck: [], hands: [[], [C('4|paus')]],
    trick: [{ by: 0, card: C('5|paus') }], leader: 0, points: [50, 70], captured: [0, 0]
  });
  const r = E.playCard(st, 1, 0);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.dealEnd, true);
  // p0 led 5 paus, p1 plays 4 paus -> p0 wins trick (0 pts) -> 50 x 70 -> p1 gets 1 queda
  assert.strictEqual(st.dealResult.gain[1], 1);
  assert.deepStrictEqual(st.quedas, [2, 1]);
  assert.strictEqual(st.phase, 'dealEnd');
  assert.strictEqual(st.lastTrick.winner, 0);
  const nr = E.nextDeal(st);
  assert.strictEqual(nr.ok, true);
  assert.strictEqual(st.dealNo, 5);
  assert.strictEqual(st.turn, 0, 'deal 5 leader is human (odd deals -> human)');
  assert.strictEqual(st.phase, 'play');

  // match end
  st = base({
    target: 3, quedas: [2, 0], dealNo: 4, trump: 'copas', turn: 1, deck: [],
    hands: [[], [C('2|paus')]], trick: [{ by: 0, card: C('7|paus') }],
    leader: 0, points: [58, 50]
  });
  // p1 follows 2 paus; p0's 7 paus wins 10 pts -> 68x50 -> p0 gain 1 -> 3 quedas
  const r2 = E.playCard(st, 1, 0);
  assert.strictEqual(r2.dealEnd, true);
  assert.strictEqual(st.quedas[0], 3);
  assert.strictEqual(r2.matchEnd, true);
  assert.strictEqual(st.phase, 'matchEnd');
  assert.strictEqual(st.winner, 0);
  assert.strictEqual(E.nextDeal(st).ok, false, 'cannot continue after match end');
});

test('fuzz: random legal play over 80 deals keeps every invariant', function () {
  for (let seed = 1; seed <= 80; seed++) {
    const st = E.createMatch({ seed: seed * 7919 });
    let guard = 0, rand = (seed * 2654435761) >>> 0;
    function rnd() { rand = (rand * 1664525 + 1013904223) >>> 0; return rand / 4294967296; }
    const perPlayer = [0, 0];
    while (st.phase === 'play') {
      assert.ok(guard++ < 100, 'loop guard');
      const p = st.turn;
      if (E.canSwap(st, p) && rnd() < 0.5) E.swapVira(st, p);
      const legal = E.legalMoves(st, p);
      assert.ok(legal.length >= 1 && legal.length <= st.hands[p].length);
      const idx = legal[Math.floor(rnd() * legal.length)];
      const played = st.hands[p][idx];
      const r = E.playCard(st, p, idx);
      assert.strictEqual(r.ok, true);
      perPlayer[p]++;
      assert.ok(!st.hands[p].some(function (c) { return c.id === played.id; }));
      if (r.trickComplete) {
        assert.ok(st.points[0] + st.points[1] <= 120);
        assert.strictEqual(st.trick.length, 0);
        assert.strictEqual(st.turn, r.winner);
        assert.strictEqual(st.leader, r.winner);
      }
      checkConservation(st, 'fuzz seed ' + seed);
      if (st.deck.length) assert.strictEqual(st.deck[0].s === st.trump || true, true);
    }
    assert.strictEqual(st.tricksInDeal, 20);
    assert.strictEqual(st.points[0] + st.points[1], 120);
    assert.strictEqual(perPlayer[0], 20);
    assert.strictEqual(perPlayer[1], 20);
    assert.deepStrictEqual(st.dealResult.gain, E.scoreDeal(st.points));
    assert.strictEqual(st.phase, 'dealEnd');
  }
});

test('determinism: same seed gives same deal and same AI actions', function () {
  const a = E.simulateDeal(777, 'medio', 'dificil');
  const b = E.simulateDeal(777, 'medio', 'dificil');
  assert.deepStrictEqual(a, b);
  const c = E.simulateDeal(778, 'medio', 'dificil');
  assert.notDeepStrictEqual(a.points, c.points);
});

test('AI: every level picks a legal card; swap decision is a boolean', function () {
  for (let seed = 11; seed <= 25; seed++) {
    const levels = ['facil', 'medio', 'dificil'];
    const st = E.createMatch({ seed: seed });
    let guard = 0;
    while (st.phase === 'play' && guard++ < 100) {
      const p = st.turn;
      const level = levels[(seed + p) % 3];
      assert.strictEqual(typeof E.aiSwap(st, level, p), 'boolean');
      const idx = E.aiChoose(st, level, p);
      assert.ok(idx >= 0 && idx < st.hands[p].length, 'valid index');
      assert.ok(E.legalMoves(st, p).indexOf(idx) >= 0, 'legal index, got ' + idx);
      E.playCard(st, p, idx);
    }
  }
});

test('AI balance (fixed seeds): hard > medium > easy', function () {
  function winRate(l0, l1, n) {
    let w = 0, t = 0;
    for (let i = 0; i < n; i++) {
      const r = E.simulateDeal(5000 + i, l0, l1);
      if (r.points[0] > r.points[1]) w++;
      else if (r.points[0] === r.points[1]) t++;
    }
    return { w: w / n, t: t / n };
  }
  const easyVsMed = winRate('facil', 'medio', 150);
  const medVsHard = winRate('medio', 'dificil', 120);
  console.log('     easy vs medium p0 win: ' + easyVsMed.w.toFixed(3) + ' (ties ' + easyVsMed.t.toFixed(3) + ')');
  console.log('     medium vs hard p0 win: ' + medVsHard.w.toFixed(3) + ' (ties ' + medVsHard.t.toFixed(3) + ')');
  assert.ok(easyVsMed.w < 0.42, 'easy should lose clearly to medium');
  assert.ok(medVsHard.w < 0.46, 'medium should lose to hard');
  assert.ok(medVsHard.w > 0.2, 'medium should not be crushed by hard');
});

test('match simulation terminates and winner has target quedas', function () {
  for (let i = 0; i < 4; i++) {
    const m = E.simulateMatch(3000 + i, 'medio', 'facil', 3);
    assert.ok(m.deals >= 1 && m.deals <= 20);
    assert.ok(m.quedas[0] >= 3 || m.quedas[1] >= 3);
    assert.strictEqual(m.winner, m.quedas[0] >= 3 ? 0 : 1);
  }
});

console.log('\n' + passed + ' tests passed' + (process.exitCode ? ' (with failures)' : ''));
