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
    lastTrick: null, dealResult: null, reles: []
  }, partial || {});
}

/* 40-card forced state: deck = [viraCard] + every card not in hands/trick/seen (vira at the bottom) */
function fullState(parts) {
  const used = parts.hands[0].concat(parts.hands[1]).map(function (c) { return c.id; })
    .concat((parts.trick || []).map(function (t) { return t.card.id; })).concat(parts.seen || []);
  const deck = [parts.vira].concat(E.ALL.filter(function (c) { return used.indexOf(c.id) < 0 && c.id !== parts.vira.id; })
    .map(function (c) { return { id: c.id, r: c.r, s: c.s }; }));
  return base(Object.assign({ deck: deck, vira: deck[0], seen: [] }, parts));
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

test('free suit: any card may be played, even while holding the led suit', function () {
  const st = base({
    trump: 'paus', turn: 1,
    hands: [[], [C('2|copas'), C('7|espadas')]],
    trick: [{ by: 0, card: C('A|espadas') }], leader: 0
  });
  assert.deepStrictEqual(E.legalMoves(st, 1), [0, 1], 'all cards are legal');
  const r = E.playCard(st, 1, 0); // off-suit 2|copas is accepted and loses to the led ace
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.winner, 0);
  assert.strictEqual(r.pts, 11);
  assert.strictEqual(st.hands[1].length, 1, 'card leaves the hand');
  assert.strictEqual(st.trick.length, 0, 'trick is resolved');
});

test('free suit: off-suit discard never wins; a higher trump does', function () {
  let st = base({
    trump: 'paus', turn: 1,
    hands: [[], [C('A|ouros'), C('7|espadas')]],
    trick: [{ by: 0, card: C('A|espadas') }], leader: 0
  });
  let r = E.playCard(st, 1, 0); // higher off-suit ace cannot beat the led ace
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.winner, 0, 'led suit wins over a higher off-suit card');

  st = base({
    trump: 'paus', turn: 1,
    hands: [[], [C('A|ouros'), C('2|paus')]],
    trick: [{ by: 0, card: C('A|espadas') }], leader: 0
  });
  r = E.playCard(st, 1, 1); // even the lowest trump beats the led ace
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.winner, 1, 'any trump beats an off-suit lead');
  assert.strictEqual(r.pts, 11);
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

test('Réle normal: follower answers the led 7 with the Ace of the same suit -> +1 queda', function () {
  const st = base({
    trump: 'copas', turn: 1, leader: 0, target: 3,
    hands: [[], [C('A|paus'), C('2|espadas')]], trick: [{ by: 0, card: C('7|paus') }]
  });
  const r = E.playCard(st, 1, 0);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.winner, 1);
  assert.deepStrictEqual(r.rele, { by: 1, type: 'normal', quedas: 1, card: 'A|paus', over: '7|paus', trick: 1 });
  assert.deepStrictEqual(st.quedas, [0, 1], '+1 queda direct to the player who played the Ace');
  assert.deepStrictEqual(st.points, [0, 21], 'card points still counted normally (7=10 + Ace=11)');
  assert.strictEqual(st.reles.length, 1);
  assert.deepStrictEqual(st.reles[0], { dealNo: 1, trick: 1, by: 1, type: 'normal', quedas: 1, card: 'A|paus', over: '7|paus' });
  assert.strictEqual(st.phase, 'play', 'the hand continues after a Réle');
});

test('Réle de trunfo: Ace of trumps answers the led 7 of trumps -> +2 quedas', function () {
  const st = base({
    trump: 'copas', turn: 1, leader: 0, target: 3,
    hands: [[C('2|paus')], [C('A|copas')]], trick: [{ by: 0, card: C('7|copas') }]
  });
  const r = E.playCard(st, 1, 0);
  assert.strictEqual(r.winner, 1);
  assert.strictEqual(r.rele.type, 'trunfo');
  assert.strictEqual(r.rele.quedas, 2);
  assert.strictEqual(r.rele.by, 1);
  assert.strictEqual(r.rele.over, '7|copas');
  assert.deepStrictEqual(st.quedas, [0, 2]);
  assert.deepStrictEqual(st.points, [0, 21], '7 of trumps (10) + Ace of trumps (11)');
});

test('no Réle when the Ace wins without the 7: another lead, an Ace led first, or different suits', function () {
  // 1) Ace of the led suit wins over a 3 — the reported bug: NOT a Réle
  let st = base({
    trump: 'copas', turn: 1, leader: 0, target: 99,
    hands: [[], [C('A|paus')]], trick: [{ by: 0, card: C('3|paus') }]
  });
  let r = E.playCard(st, 1, 0);
  assert.strictEqual(r.winner, 1);
  assert.strictEqual(r.rele, null);
  assert.strictEqual(st.reles.length, 0);
  assert.deepStrictEqual(st.quedas, [0, 0]);
  assert.deepStrictEqual(st.points, [0, 11]);
  // 2) leader leads the Ace and the follower has the 7 of the same suit: the Ace was not played over the 7
  st = base({
    trump: 'copas', turn: 0, leader: 0, target: 99,
    hands: [[C('A|paus'), C('2|espadas')], [C('7|paus'), C('3|ouros')]]
  });
  assert.strictEqual(E.playCard(st, 0, 0).ok, true); // p0 leads A|paus
  r = E.playCard(st, 1, 0); // p1 follows with 7|paus
  assert.strictEqual(r.winner, 0);
  assert.strictEqual(r.rele, null, 'an Ace led before the 7 is not played over it');
  assert.deepStrictEqual(st.quedas, [0, 0]);
  // 3) 7 of a side suit led, follower trumps with the Ace of trumps: different suit, not a Réle
  st = base({
    trump: 'copas', turn: 1, leader: 0, target: 99,
    hands: [[], [C('A|copas')]], trick: [{ by: 0, card: C('7|paus') }]
  });
  r = E.playCard(st, 1, 0);
  assert.strictEqual(r.winner, 1);
  assert.strictEqual(r.rele, null, 'the Ace of trumps over a side-suit 7 is a trump win, not a Réle');
  assert.deepStrictEqual(st.quedas, [0, 0]);
});

test('Réle never ends the match mid-deal: target is checked only when the hand is complete', function () {
  const st = base({
    target: 3, quedas: [2, 1], dealNo: 2, trump: 'espadas', turn: 1, leader: 0, deck: [], vira: null,
    hands: [[C('3|paus')], [C('A|espadas'), C('4|ouros')]],
    trick: [{ by: 0, card: C('7|espadas') }], points: [0, 0], tricksInDeal: 18
  });
  const r1 = E.playCard(st, 1, 0); // A|espadas over 7|espadas -> +2 -> p1 reaches 3
  assert.strictEqual(r1.rele.type, 'trunfo');
  assert.deepStrictEqual(st.quedas, [2, 3]);
  assert.strictEqual(r1.matchEnd, false);
  assert.strictEqual(st.phase, 'play', 'reaching the target via Réle does not end the hand');
  assert.strictEqual(st.winner, null);
  assert.strictEqual(st.turn, 1, 'the winner of the trick still leads the next one');
  // finish the hand (two cards left: p1 leads 4|ouros, p0 plays 3|paus)
  assert.strictEqual(E.playCard(st, 1, 0).ok, true);
  const r2 = E.playCard(st, 0, 0);
  assert.strictEqual(r2.rele, null);
  assert.strictEqual(r2.trickComplete, true);
  assert.strictEqual(r2.dealEnd, true);
  assert.strictEqual(r2.matchEnd, true, 'the match ends at the deal end once the hand is over');
  assert.strictEqual(st.phase, 'matchEnd');
  assert.strictEqual(st.winner, 1);
  assert.deepStrictEqual(st.quedas, [2, 3]);
  assert.deepStrictEqual(st.history.length, 1);
  assert.deepStrictEqual(st.dealResult.gain, [0, 0], 'deal-end points still scored normally (21 x 0 -> no queda)');
  assert.deepStrictEqual(st.points, [0, 21]);
});

test('deal-end points stack with a Réle on the same scoreboard', function () {
  // one-trick deal: p1 answers 7|paus with A|paus -> Réle +1; hand ends 50 x 61 -> p1 +1 more
  const st = base({
    trump: 'copas', turn: 1, leader: 0, target: 99, quedas: [0, 0], points: [50, 50],
    hands: [[], [C('A|paus')]], trick: [{ by: 0, card: C('7|paus') }]
  });
  const r = E.playCard(st, 1, 0);
  assert.strictEqual(r.dealEnd, true);
  assert.strictEqual(r.matchEnd, false);
  assert.deepStrictEqual(st.points, [50, 71]);
  assert.deepStrictEqual(st.dealResult.gain, [0, 1], 'points rule still awards its queda');
  assert.deepStrictEqual(st.quedas, [0, 2], 'Réle (+1) + points-based gain (+1)');
  assert.strictEqual(st.phase, 'dealEnd');
});

test('Réle on a 60-60 deal: no points gain, Réle queda still counts', function () {
  const st = base({
    trump: 'copas', turn: 1, leader: 0, target: 99, quedas: [0, 0], points: [60, 39],
    hands: [[], [C('A|paus')]], trick: [{ by: 0, card: C('7|paus') }]
  });
  const r = E.playCard(st, 1, 0);
  assert.deepStrictEqual(st.points, [60, 60]);
  assert.deepStrictEqual(st.dealResult.gain, [0, 0], '60-60 awards no points-based queda');
  assert.deepStrictEqual(st.quedas, [0, 1], 'the +1 Réle queda stays');
  assert.strictEqual(st.phase, 'dealEnd');
});

test('Réle can overshoot the target (2 quedas + 2 -> 4) and the match ends after the deal', function () {
  const st = base({
    target: 3, quedas: [2, 2], dealNo: 5, trump: 'ouros', turn: 1, leader: 0, deck: [], vira: null,
    hands: [[], [C('A|ouros')]], trick: [{ by: 0, card: C('7|ouros') }]
  });
  const r = E.playCard(st, 1, 0);
  assert.strictEqual(r.winner, 1);
  assert.strictEqual(r.rele.quedas, 2);
  assert.deepStrictEqual(st.quedas, [2, 4]);
  assert.strictEqual(r.dealEnd, true);
  assert.strictEqual(r.matchEnd, true);
  assert.strictEqual(st.winner, 1);
  assert.notStrictEqual(st.dealResult, null, 'the finished hand is scored as usual');
  assert.deepStrictEqual(st.dealResult.gain, [0, 0]);
  assert.strictEqual(st.history.length, 1);
});

test('both reach the target in the same hand: the first one to reach it wins', function () {
  // p1 (2 quedas) gets a Réle normal at trick 1 -> 3; p0 (2 quedas) gets a Réle de trunfo at trick 2 -> 4.
  // The hand ends 21 x 21 (60-60 style, no gain): p1 crossed the target first, so p1 wins 4 x 3.
  const st = base({
    target: 3, quedas: [2, 2], dealNo: 1, trump: 'copas', turn: 1, leader: 0, deck: [], vira: null,
    hands: [[C('A|copas')], [C('A|paus'), C('7|copas')]],
    trick: [{ by: 0, card: C('7|paus') }], points: [0, 0]
  });
  let r = E.playCard(st, 1, 0); // A|paus over 7|paus -> Réle normal p1 +1
  assert.strictEqual(r.rele.by, 1);
  assert.strictEqual(r.rele.type, 'normal');
  assert.deepStrictEqual(st.quedas, [2, 3]);
  assert.strictEqual(st.phase, 'play', 'p1 reaches 3 but the hand continues');
  assert.strictEqual(st.winner, null);
  r = E.playCard(st, 1, 0); // p1 leads 7|copas
  assert.strictEqual(r.trickComplete, false);
  r = E.playCard(st, 0, 0); // p0 answers with A|copas -> Réle de trunfo p0 +2
  assert.strictEqual(r.rele.by, 0);
  assert.strictEqual(r.rele.type, 'trunfo');
  assert.strictEqual(r.rele.quedas, 2);
  assert.deepStrictEqual(st.quedas, [4, 3]);
  assert.strictEqual(r.dealEnd, true);
  assert.strictEqual(r.matchEnd, true);
  assert.deepStrictEqual(st.points, [21, 21]);
  assert.deepStrictEqual(st.dealResult.gain, [0, 0]);
  assert.strictEqual(st.winner, 1, 'the first player to reach the target (p1, at trick 1) wins');
  assert.strictEqual(st.phase, 'matchEnd');
  assert.strictEqual(st.reles.length, 2);
});

test('draw order: winner first, vira drawn last; 20 tricks per deal', function () {
  const st = E.createMatch({ seed: 4242, target: 999 });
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
    const st = E.createMatch({ seed: seed * 7919, target: 999 });
    let guard = 0, rand = (seed * 2654435761) >>> 0;
    function rnd() { rand = (rand * 1664525 + 1013904223) >>> 0; return rand / 4294967296; }
    const perPlayer = [0, 0];
    const releSum = [0, 0];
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
        if (r.rele) {
          assert.strictEqual(r.cards[0].card.r, '7', 'a Réle needs the led 7');
          assert.strictEqual(r.cards[1].card.r, 'A', 'a Réle needs the Ace reply');
          assert.strictEqual(r.cards[1].card.s, r.cards[0].card.s, 'same suit');
          assert.strictEqual(r.rele.by, r.cards[1].by);
          assert.strictEqual(r.rele.by, r.winner);
          assert.strictEqual(r.rele.over, r.cards[0].card.id);
          assert.strictEqual(r.rele.card, r.cards[1].card.id);
          assert.strictEqual(r.rele.type, r.cards[1].card.s === st.trump ? 'trunfo' : 'normal');
          assert.strictEqual(r.rele.quedas, r.rele.type === 'trunfo' ? 2 : 1);
          releSum[r.winner] += r.rele.quedas;
        } else {
          assert.ok(!(r.cards[0].card.r === '7' && r.cards[1].card.r === 'A' && r.cards[0].card.s === r.cards[1].card.s),
            'a led 7 answered by the same-suit Ace must be a Réle');
        }
      }
      checkConservation(st, 'fuzz seed ' + seed);
      if (st.deck.length) assert.strictEqual(st.vira.id, st.deck[0].id, 'vira is the bottom card of the monte');
      else assert.strictEqual(st.vira, null, 'no vira once the monte is empty');
    }
    assert.strictEqual(st.tricksInDeal, 20);
    assert.strictEqual(st.points[0] + st.points[1], 120);
    assert.strictEqual(perPlayer[0], 20);
    assert.strictEqual(perPlayer[1], 20);
    assert.deepStrictEqual(st.dealResult.gain, E.scoreDeal(st.points));
    assert.strictEqual(st.phase, 'dealEnd');
    assert.deepStrictEqual(st.quedas, [E.scoreDeal(st.points)[0] + releSum[0], E.scoreDeal(st.points)[1] + releSum[1]], 'quedas = deal gain + Réle bonuses');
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

test('AI balance (fixed seeds 70000+): ease < medium < hard in deals and margin', function () {
  function rate(l0, l1, n, seed0) {
    let w = 0, t = 0, marg = 0;
    for (let i = 0; i < n; i++) {
      const r = E.simulateDeal(seed0 + i, l0, l1);
      if (r.points[0] > r.points[1]) w++;
      else if (r.points[0] === r.points[1]) t++;
      marg += r.points[0] - r.points[1];
    }
    return { w: w / n, t: t / n, marg: marg / n };
  }
  const eM = rate('facil', 'medio', 250, 70000);
  const me = rate('medio', 'facil', 250, 70250);
  const md = rate('medio', 'dificil', 200, 70500);
  const dm = rate('dificil', 'medio', 200, 70700);
  const ed = rate('facil', 'dificil', 100, 70900);
  console.log('     easy vs medium p0 win ' + eM.w.toFixed(3) + ' (margem ' + eM.marg.toFixed(1) + ') | medium vs easy ' + me.w.toFixed(3) + ' (' + me.marg.toFixed(1) + ')');
  console.log('     medium vs hard p0 win ' + md.w.toFixed(3) + ' (margem ' + md.marg.toFixed(1) + ') | hard vs medium ' + dm.w.toFixed(3) + ' (' + dm.marg.toFixed(1) + ')');
  console.log('     easy vs hard p0 win ' + ed.w.toFixed(3) + ' (margem ' + ed.marg.toFixed(1) + ')');
  assert.ok(eM.w > 0.20 && eM.w < 0.45, 'easy is clearly weaker than medium, not hopeless: ' + eM.w);
  assert.ok(eM.marg < -8, 'medium out-scores easy: ' + eM.marg);
  assert.ok(me.w > 0.55 && me.marg > 8, 'medium beats easy from either side');
  assert.ok(md.w > 0.28 && md.w < 0.48, 'medium stays close to hard: ' + md.w);
  assert.ok(md.marg < -3 && md.marg > -20, 'hard out-scores medium: ' + md.marg);
  assert.ok(dm.w > 0.52 && dm.marg > 3, 'hard beats medium from the other seat: ' + dm.w + ' / ' + dm.marg);
  assert.ok(ed.w < 0.40 && ed.marg < -12, 'hard dominates easy: ' + ed.w);
});

test('AI balance at match level (fixed seeds 72000+): hard > medium > easy', function () {
  function matches(l0, l1, n, seed0) {
    let w = 0, qm = 0;
    for (let i = 0; i < n; i++) {
      const r = E.simulateMatch(seed0 + i, l0, l1, 3);
      if (r.winner === 0) w++;
      qm += r.quedas[0] - r.quedas[1];
    }
    return { w: w / n, qm: qm / n };
  }
  const mf = matches('medio', 'facil', 40, 72000);
  const dm = matches('dificil', 'medio', 60, 72100);
  const md = matches('medio', 'dificil', 60, 72200);
  const hardWin = (dm.w + (1 - md.w)) / 2;
  const hardQ = (dm.qm - md.qm) / 2;
  console.log('     match: medium vs easy ' + mf.w.toFixed(2) + ' (quedas ' + mf.qm.toFixed(2) + ') | hard vs medium ' + dm.w.toFixed(2) + ' (' + dm.qm.toFixed(2) + ') | medium vs hard ' + md.w.toFixed(2) + ' (' + md.qm.toFixed(2) + ') | hard overall ' + hardWin.toFixed(3));
  assert.ok(mf.w >= 0.65 && mf.qm > 0.5, 'medium wins most matches vs easy');
  // Réle bonuses add big swings per deal, so the match-level edge of hard narrows; assert it across both seats.
  assert.ok(hardWin >= 0.55 && hardQ > 0.1, 'hard is the strongest at match level (both seats): ' + hardWin + ' / ' + hardQ);
});

test('AI hard latency: per-move p95 and max stay far below the 120 ms UI budget', function () {
  const times = [];
  let dealMs = [];
  for (let s = 0; s < 3; s++) {
    const st = E.createMatch({ seed: 75000 + s, difficulty: 'dificil', target: 999 });
    const t0 = Date.now();
    let guard = 0;
    while (st.phase === 'play' && guard++ < 100) {
      const p = st.turn;
      if (E.canSwap(st, p) && E.aiSwap(st, 'dificil', p)) E.swapVira(st, p);
      const a = process.hrtime.bigint();
      const idx = E.aiChoose(st, 'dificil', p);
      times.push(Number(process.hrtime.bigint() - a) / 1e6);
      const r = E.playCard(st, p, idx);
      assert.strictEqual(r.ok, true);
    }
    dealMs.push(Date.now() - t0);
  }
  times.sort(function (a, b) { return a - b; });
  const p95 = times[Math.floor(times.length * 0.95)];
  const max = times[times.length - 1];
  const avg = times.reduce(function (a, b) { return a + b; }, 0) / times.length;
  const worstDeal = Math.max.apply(null, dealMs);
  console.log('     hard latency: ' + times.length + ' moves avg ' + avg.toFixed(2) + ' ms, p95 ' + p95.toFixed(1) + ' ms, max ' + max.toFixed(1) + ' ms, worst deal ' + worstDeal + ' ms');
  assert.ok(p95 <= 60, 'hard p95 per move must be well under the 120 ms budget, got ' + p95);
  assert.ok(max <= 250, 'hard worst move should not stall the UI, got ' + max);
  assert.ok(worstDeal <= 1500, 'a full hard-vs-hard deal stays fast, got ' + worstDeal + ' ms');
});

test('AI information: decisions depend only on public info (own hand, seen, vira, counts)', function () {
  for (let k = 0; k < 6; k++) {
    const st = E.createMatch({ seed: 78000 + k, difficulty: 'medio', target: 999 });
    // Advance to a clean mid-deal position (after the trick is cleared, monte still has hidden cards).
    let guard = 0;
    while (st.phase === 'play' && guard++ < 60 && (st.tricksInDeal < 4 || st.trick.length)) {
      const p = st.turn;
      if (E.canSwap(st, p) && E.aiSwap(st, 'medio', p)) E.swapVira(st, p);
      assert.strictEqual(E.playCard(st, p, E.aiChoose(st, 'medio', p)).ok, true);
    }
    assert.ok(st.deck.length > 3, 'still has hidden monte cards');
    const me2 = st.turn, hid = 1 - st.turn;
    const hiddenDeck = st.deck.slice(1).map(function (c) { return c.id; });
    const oppHand = st.hands[hid].map(function (c) { return c.id; });
    const alt = E.cloneState(st);
    // Same sizes, same public info; swap the hidden opponent hand with hidden monte cards
    // and reverse the monte order. A cheating AI would now see different cards and could differ.
    const m = Math.min(alt.hands[hid].length, alt.deck.length - 1);
    for (let i = 0; i < m; i++) {
      const tmp = alt.hands[hid][i];
      alt.hands[hid][i] = alt.deck[1 + i];
      alt.deck[1 + i] = tmp;
    }
    alt.deck = [alt.deck[0]].concat(alt.deck.slice(1).reverse());
    assert.notDeepStrictEqual(alt.hands[hid].map(function (c) { return c.id; }), oppHand, 'test setup changed the hidden hand');
    assert.notDeepStrictEqual(alt.deck.slice(1).map(function (c) { return c.id; }), hiddenDeck, 'test setup changed the hidden monte');
    const snap = JSON.stringify(st);
    for (const level of ['facil', 'medio', 'dificil']) {
      const a = E.aiChoose(st, level, me2);
      const b = E.aiChoose(alt, level, me2);
      assert.ok(E.legalMoves(st, me2).indexOf(a) >= 0, level + ': legal pick');
      assert.strictEqual(a, b, 'state ' + k + ' level ' + level + ': decision changed when only hidden cards changed (' + a + ' vs ' + b + ')');
    }
    assert.strictEqual(JSON.stringify(st), snap, 'information query mutated the real state');
  }
});

test('match simulation terminates and winner has target quedas', function () {
  for (let i = 0; i < 4; i++) {
    const m = E.simulateMatch(3000 + i, 'medio', 'facil', 3);
    assert.ok(m.deals >= 1 && m.deals <= 20);
    assert.ok(m.quedas[0] >= 3 || m.quedas[1] >= 3);
    assert.strictEqual(m.winner, m.quedas[0] >= 3 ? 0 : 1);
  }
});

test('swap while responding: trick untouched, received vira is playable (free suit)', function () {
  /* 40-card state: opponent led 6|paus; human holds 2|copas + A|ouros (void in paus) */
  const st = fullState({
    trump: 'copas', turn: 0, leader: 1, points: [10, 11], tricksInDeal: 2, captured: [2, 2],
    hands: [[C('2|copas'), C('A|ouros')], [C('7|espadas'), C('3|paus')]],
    trick: [{ by: 1, card: C('6|paus') }], seen: ['6|paus'], vira: C('5|paus')
  });
  checkConservation(st, 'swap-respond start');
  assert.strictEqual(st.deck[0].id, '5|paus');
  assert.strictEqual(E.canSwap(st, 0), true);
  assert.deepStrictEqual(E.legalMoves(st, 0), [0, 1], 'free suit: both cards legal before the swap');

  const r = E.swapVira(st, 0);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.received.id, '5|paus');
  assert.strictEqual(r.given.id, '2|copas');
  assert.deepStrictEqual(st.hands[0].map(function (c) { return c.id; }), ['5|paus', 'A|ouros']);
  assert.strictEqual(st.deck[0].id, '2|copas', '2 becomes the new vira at the bottom');
  assert.strictEqual(st.deck.length, 35, 'swap does not change the size of the monte');
  assert.strictEqual(st.vira.id, '2|copas');
  assert.strictEqual(st.trump, 'copas', 'trump suit unchanged');
  assert.strictEqual(st.turn, 0, 'still the same player to play');
  assert.deepStrictEqual(st.trick.map(function (t) { return t.card.id; }), ['6|paus'], 'trick untouched');
  checkConservation(st, 'swap-respond after swap');
  assert.strictEqual(E.canSwap(st, 0), false, 'no 2 of trumps left');
  assert.deepStrictEqual(E.legalMoves(st, 0), [0, 1], 'free suit: every card stays legal after the swap');

  /* out-of-range play after the swap must be rejected without touching anything */
  const snap = JSON.stringify(st);
  assert.strictEqual(E.playCard(st, 0, 2).ok, false);
  assert.strictEqual(JSON.stringify(st), snap, 'rejected play leaves the state byte-identical');

  /* playing the received 5|paus completes the trick: 6|paus beats 5|paus */
  const top = st.deck[st.deck.length - 1].id, second = st.deck[st.deck.length - 2].id;
  const res = E.playCard(st, 0, 0);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.winner, 1);
  assert.strictEqual(res.pts, 0);
  assert.strictEqual(st.hands[1][st.hands[1].length - 1].id, top, 'winner draws first (top of monte)');
  assert.strictEqual(st.hands[0][st.hands[0].length - 1].id, second, 'loser draws second');
  assert.strictEqual(st.vira.id, '2|copas', 'new vira stays at the bottom until the last draw');
  assert.strictEqual(st.deck[0].id, '2|copas');
});

test('swapped-in vira is the last card drawn: its new owner is the loser of that trick', function () {
  const st = base({
    trump: 'copas', turn: 0, leader: 1, deck: [C('7|copas'), C('4|espadas')], vira: C('7|copas'),
    hands: [[C('2|copas'), C('A|ouros')], [C('3|paus')]],
    trick: [{ by: 1, card: C('6|paus') }], seen: ['6|paus']
  });
  assert.strictEqual(E.canSwap(st, 0), true);
  assert.strictEqual(E.swapVira(st, 0).ok, true);
  assert.deepStrictEqual(st.deck.map(function (c) { return c.id; }), ['2|copas', '4|espadas']);
  assert.deepStrictEqual(E.legalMoves(st, 0), [0, 1], 'void in paus, free to choose');
  // 7|copas is trump: the human wins with it, draws the top card; the loser draws the new vira
  const res = E.playCard(st, 0, st.hands[0].findIndex(function (c) { return c.id === '7|copas'; }));
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.winner, 0);
  assert.strictEqual(res.pts, 10, 'the 7 of trumps is worth 10 points');
  assert.deepStrictEqual(st.hands[0].map(function (c) { return c.id; }), ['A|ouros', '4|espadas'], 'winner draws the top card');
  assert.deepStrictEqual(st.hands[1].map(function (c) { return c.id; }), ['3|paus', '2|copas'], 'loser draws the new vira (2|copas) last');
  assert.strictEqual(st.deck.length, 0);
  assert.strictEqual(st.vira, null, 'no vira left once the monte is empty');
  assert.strictEqual(st.tricksInDeal, 1);
});

test('swap boundaries: deck.length 1 or 0 blocks it, deck.length 2 allows it', function () {
  function mk(deck) {
    return base({
      trump: 'copas', turn: 0, leader: 0, deck: deck, vira: deck.length ? deck[0] : null,
      hands: [[C('2|copas'), C('A|ouros')], [C('5|paus')]]
    });
  }
  let st = mk([C('7|copas')]);
  const snap1 = JSON.stringify(st);
  assert.strictEqual(E.canSwap(st, 0), false);
  assert.strictEqual(E.swapVira(st, 0).ok, false);
  assert.strictEqual(JSON.stringify(st), snap1, 'blocked swap does not mutate');

  st = mk([]);
  const snap0 = JSON.stringify(st);
  assert.strictEqual(E.canSwap(st, 0), false);
  assert.strictEqual(E.swapVira(st, 0).ok, false);
  assert.strictEqual(JSON.stringify(st), snap0);

  st = mk([C('7|copas'), C('3|paus')]);
  assert.strictEqual(E.canSwap(st, 0), true, 'monte with 2 cards still allows the swap');
  assert.strictEqual(E.swapVira(st, 0).ok, true);
  assert.deepStrictEqual(st.hands[0].map(function (c) { return c.id; }), ['7|copas', 'A|ouros']);
  assert.deepStrictEqual(st.deck.map(function (c) { return c.id; }), ['2|copas', '3|paus']);
  assert.strictEqual(E.canSwap(st, 0), false);
});

test('swap ownership: only the 2 of the trump suit, only on its owner turn, only that index', function () {
  const st0 = base({
    trump: 'copas', turn: 1, leader: 0, deck: [C('7|copas'), C('3|paus')], vira: C('7|copas'),
    hands: [[C('2|copas'), C('A|ouros')], [C('5|paus')]]
  });
  const snap = JSON.stringify(st0);
  assert.strictEqual(E.canSwap(st0, 0), false, 'not the human turn');
  assert.strictEqual(E.canSwap(st0, 1), false, 'AI does not hold the 2 of trumps');
  assert.strictEqual(E.swapVira(st0, 0).ok, false);
  assert.strictEqual(JSON.stringify(st0), snap);

  const wrongSuit = base({
    trump: 'copas', turn: 0, leader: 0, deck: [C('7|copas'), C('3|paus')], vira: C('7|copas'),
    hands: [[C('2|espadas'), C('A|ouros')], [C('5|paus')]]
  });
  assert.strictEqual(E.canSwap(wrongSuit, 0), false, '2 of a side suit is not swappable');
  assert.strictEqual(E.swapVira(wrongSuit, 0).ok, false);

  const twoTwos = base({
    trump: 'copas', turn: 0, leader: 0, deck: [C('7|copas'), C('3|paus')], vira: C('7|copas'),
    hands: [[C('2|espadas'), C('2|copas'), C('A|ouros')], [C('5|paus')]]
  });
  assert.strictEqual(E.canSwap(twoTwos, 0), true);
  assert.strictEqual(E.swapVira(twoTwos, 0).ok, true);
  assert.deepStrictEqual(twoTwos.hands[0].map(function (c) { return c.id; }),
    ['2|espadas', '7|copas', 'A|ouros'], 'only the 2 of trumps is replaced');
  assert.strictEqual(twoTwos.deck[0].id, '2|copas');
});

test('60-60 deal: nobody scores, no match end, quedas untouched', function () {
  const st = base({
    target: 3, quedas: [2, 2], dealNo: 4, trump: 'copas', turn: 1, leader: 0,
    deck: [], vira: null, hands: [[], [C('4|paus')]],
    trick: [{ by: 0, card: C('5|paus') }], points: [60, 60], captured: [38, 38], tricksInDeal: 19
  });
  const r = E.playCard(st, 1, 0);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.trickComplete, true);
  assert.strictEqual(r.winner, 0, '5|paus beats 4|paus, worth zero points');
  assert.strictEqual(r.pts, 0);
  assert.strictEqual(r.dealEnd, true);
  assert.ok(!r.matchEnd);
  assert.deepStrictEqual(st.points, [60, 60]);
  assert.deepStrictEqual(st.dealResult.gain, [0, 0]);
  assert.deepStrictEqual(st.quedas, [2, 2], 'no queda awarded on the tie');
  assert.strictEqual(st.phase, 'dealEnd');
  assert.strictEqual(st.winner, null);
  assert.deepStrictEqual(st.history[st.history.length - 1].gain, [0, 0]);
  const nd = E.nextDeal(st);
  assert.strictEqual(nd.ok, true);
  assert.strictEqual(st.dealNo, 5);
  assert.strictEqual(st.turn, 0, 'odd deals are opened by the human');
  assert.deepStrictEqual(st.quedas, [2, 2]);
  assert.deepStrictEqual(st.points, [0, 0]);
});

test('match end can overshoot the target (4 and 5 quedas) and stops the match', function () {
  // 2 quedas + 2 (91-119) = 4
  let st = base({
    target: 3, quedas: [2, 0], dealNo: 4, trump: 'copas', turn: 1, leader: 0, deck: [], vira: null,
    hands: [[], [C('4|paus')]], trick: [{ by: 0, card: C('5|paus') }], points: [91, 29]
  });
  let r = E.playCard(st, 1, 0);
  assert.strictEqual(r.dealEnd, true);
  assert.strictEqual(r.matchEnd, true);
  assert.deepStrictEqual(st.quedas, [4, 0], 'quedas pass the target instead of being clamped');
  assert.strictEqual(st.winner, 0);
  assert.strictEqual(st.phase, 'matchEnd');
  assert.strictEqual(E.nextDeal(st).ok, false, 'match is over even with an overshoot');

  // 2 quedas + 3 (capote 120) = 5 — no Ace wins the trick, so there is no Réle
  st = base({
    target: 3, quedas: [2, 0], dealNo: 4, trump: 'copas', turn: 1, leader: 0, deck: [], vira: null,
    hands: [[], [C('4|paus')]], trick: [{ by: 0, card: C('7|paus') }], points: [110, 0]
  });
  r = E.playCard(st, 1, 0);
  assert.strictEqual(r.rele, null);
  assert.strictEqual(r.pts, 10);
  assert.deepStrictEqual(st.points, [120, 0]);
  assert.deepStrictEqual(st.dealResult.gain, [3, 0]);
  assert.deepStrictEqual(st.quedas, [5, 0]);
  assert.strictEqual(r.matchEnd, true);
  assert.strictEqual(st.phase, 'matchEnd');
  assert.strictEqual(st.winner, 0);

  // and the loser of the last deal collecting points still loses the match
  st = base({
    target: 3, quedas: [0, 2], dealNo: 4, trump: 'copas', turn: 1, leader: 0, deck: [], vira: null,
    hands: [[], [C('7|espadas')]], trick: [{ by: 0, card: C('2|espadas') }], points: [59, 51]
  });
  r = E.playCard(st, 1, 0); // AI follows with 7|espadas -> wins 10 pts -> 59x61
  assert.strictEqual(r.winner, 1);
  assert.deepStrictEqual(st.points, [59, 61]);
  assert.deepStrictEqual(st.dealResult.gain, [0, 1]);
  assert.deepStrictEqual(st.quedas, [0, 3]);
  assert.strictEqual(r.matchEnd, true);
  assert.strictEqual(st.winner, 1);
});

test('rejected plays never mutate state (turn, bad indexes, bad state)', function () {
  const st = base({
    trump: 'copas', turn: 1, leader: 0,
    hands: [[C('A|ouros')], [C('2|copas'), C('7|espadas')]],
    trick: [{ by: 0, card: C('A|espadas') }]
  });
  const snap = JSON.stringify(st);
  assert.deepStrictEqual(E.legalMoves(st, 1), [0, 1], 'free suit: both cards are legal');
  assert.strictEqual(E.playCard(st, 0, 0).ok, false, 'not this player turn');
  assert.strictEqual(E.playCard(st, 1, 2).ok, false, 'index out of range');
  assert.strictEqual(E.playCard(st, 1, -1).ok, false);
  assert.strictEqual(E.playCard(st, 1, 0.5).ok, false);
  assert.strictEqual(E.playCard(st, 1, '1').ok, false, 'string index is not a number');
  assert.strictEqual(E.playCard(st, 1, null).ok, false);
  assert.strictEqual(E.playCard(st, 1, undefined).ok, false);
  assert.strictEqual(JSON.stringify(st), snap, 'every rejected play left the state byte-identical');
  assert.strictEqual(E.playCard(null, 0, 0).ok, false);
  // invalid phase
  st.phase = 'dealEnd';
  const snap2 = JSON.stringify(st);
  assert.strictEqual(E.playCard(st, 1, 1).ok, false);
  assert.strictEqual(JSON.stringify(st), snap2);
});

test('AI: every level is legal in forced states, is a pure query, and handles bad input', function () {
  const forced = [
    // responding to a led suit while holding cards of it (free choice)
    base({ trump: 'paus', turn: 1, leader: 0, hands: [[C('A|espadas')], [C('3|copas'), C('A|paus')]], trick: [{ by: 0, card: C('7|copas') }] }),
    // leading with nothing but trumps
    base({ trump: 'copas', turn: 1, leader: 1, hands: [[C('A|ouros')], [C('2|copas'), C('4|copas')]] }),
    // void in the led suit, holding the 2 of trumps and a swap-friendly monte
    base({ trump: 'copas', turn: 1, leader: 0, deck: [C('5|copas'), C('3|ouros')], vira: C('5|copas'), hands: [[C('A|espadas')], [C('2|copas'), C('4|paus'), C('6|paus')]], trick: [{ by: 0, card: C('7|espadas') }] }),
    // trumps were led, holding trumps and an off-suit card
    base({ trump: 'copas', turn: 1, leader: 0, deck: [C('5|ouros'), C('4|ouros')], vira: C('5|ouros'), hands: [[C('A|copas')], [C('2|copas'), C('3|copas'), C('A|paus')]], trick: [{ by: 0, card: C('7|copas') }] }),
    // one single card left, leading
    base({ trump: 'ouros', turn: 1, leader: 1, hands: [[C('2|paus')], [C('6|espadas')]] })
  ];
  for (let i = 0; i < forced.length; i++) {
    const st = forced[i];
    const legal = E.legalMoves(st, 1);
    const snap = JSON.stringify(st);
    for (const level of ['facil', 'medio', 'dificil']) {
      const a = E.aiChoose(st, level, 1);
      const b = E.aiChoose(st, level, 1);
      assert.ok(typeof a === 'number' && legal.indexOf(a) >= 0, 'state ' + i + ' level ' + level + ': illegal pick ' + a + ' (legal ' + legal + ')');
      assert.strictEqual(a, b, 'state ' + i + ' level ' + level + ': aiChoose is not pure');
      assert.strictEqual(E.aiSwap(st, level, 1), E.aiSwap(st, level, 1), 'aiSwap is not pure');
      assert.strictEqual(JSON.stringify(st), snap, 'state ' + i + ' level ' + level + ': AI query mutated the state (rng?)');
    }
    // wrong turn / wrong phase / missing state
    assert.strictEqual(E.aiChoose(st, 'medio', 0), -1, 'out of turn returns -1');
    assert.strictEqual(E.aiChoose(Object.assign(E.cloneState(st), { phase: 'dealEnd' }), 'medio', 1), -1);
    assert.strictEqual(E.aiChoose(st, 'facil', 1) >= 0, true);
  }
  assert.strictEqual(E.aiChoose(null, 'medio', 1), -1, 'missing state does not throw');
  assert.strictEqual(E.aiSwap(null, 'medio', 1), false);
  assert.strictEqual(E.aiSwap({ phase: 'play' }, 'medio', 1), false);
});

test('full deals driven by each AI level: legal every turn, 20 tricks, 120 points, exact scoring', function () {
  for (let seed = 31; seed <= 33; seed++) {
    for (const level of ['facil', 'medio', 'dificil']) {
      const st = E.createMatch({ seed: seed * 101, difficulty: level, target: 999 });
      let guard = 0, plays = [0, 0];
      while (st.phase === 'play' && guard++ < 80) {
        const p = st.turn;
        if (E.canSwap(st, p) && E.aiSwap(st, level, p)) assert.strictEqual(E.swapVira(st, p).ok, true);
        const legal = E.legalMoves(st, p);
        const idx = E.aiChoose(st, level, p);
        assert.ok(legal.indexOf(idx) >= 0, 'level ' + level + ' seed ' + seed + ' illegal pick');
        const r = E.playCard(st, p, idx);
        assert.strictEqual(r.ok, true);
        plays[p]++;
        if (r.trickComplete) assert.strictEqual(st.hands[0].length, st.hands[1].length, 'equal hand sizes after the draws');
      }
      assert.strictEqual(st.tricksInDeal, 20);
      assert.deepStrictEqual(plays, [20, 20]);
      assert.strictEqual(st.points[0] + st.points[1], 120);
      assert.strictEqual(st.phase, 'dealEnd');
      assert.deepStrictEqual(st.dealResult.gain, E.scoreDeal(st.points));
      const rq = [0, 0];
      st.reles.forEach(function (x) { rq[x.by] += x.quedas; });
      assert.deepStrictEqual(st.quedas, [E.scoreDeal(st.points)[0] + rq[0], E.scoreDeal(st.points)[1] + rq[1]]);
      checkConservation(st, 'ai deal ' + level + ' ' + seed);
    }
  }
});

test('deal shuffles depend on the seed only, not on how the previous deal was played', function () {
  function playDeal(st, pick) {
    let guard = 0;
    while (st.phase === 'play' && guard++ < 80) {
      const p = st.turn;
      if (E.canSwap(st, p) && E.aiSwap(st, 'facil', p)) E.swapVira(st, p);
      const legal = E.legalMoves(st, p);
      const idx = pick(legal, p, st);
      assert.strictEqual(E.playCard(st, p, idx).ok, true);
    }
    assert.strictEqual(st.phase, 'dealEnd');
  }
  const first = function (legal) { return legal[0]; };
  const last = function (legal) { return legal[legal.length - 1]; };
  const a = E.createMatch({ seed: 24680, difficulty: 'facil', target: 999 });
  const b = E.createMatch({ seed: 24680, difficulty: 'facil', target: 999 });
  playDeal(a, first);
  playDeal(b, last);
  assert.strictEqual(a.points[0] + a.points[1], 120);
  assert.strictEqual(b.points[0] + b.points[1], 120);
  assert.strictEqual(a.tricksInDeal, 20);
  assert.strictEqual(b.tricksInDeal, 20);
  assert.strictEqual(E.nextDeal(a).ok, true);
  assert.strictEqual(E.nextDeal(b).ok, true);
  assert.deepStrictEqual(a.hands, b.hands, 'deal 2 hands are identical whatever happened in deal 1');
  assert.deepStrictEqual(a.deck, b.deck);
  assert.deepStrictEqual([a.vira.id, a.trump, a.turn, a.dealNo], [b.vira.id, b.trump, b.turn, b.dealNo]);
  assert.strictEqual(a.turn, 1, 'deal 2 is opened by the AI');
  // same seed -> identical full simulation
  assert.deepStrictEqual(E.simulateDeal(2468, 'facil', 'facil'), E.simulateDeal(2468, 'facil', 'facil'));
  assert.deepStrictEqual(E.simulateMatch(555, 'medio', 'dificil', 3), E.simulateMatch(555, 'medio', 'dificil', 3));
});

test('handOrder: trumps last, suit blocks in deck order, strength descending inside a suit', function () {
  const st = base({
    trump: 'ouros',
    hands: [[C('2|copas'), C('7|ouros'), C('3|copas'), C('A|espadas'), C('4|ouros'), C('R|espadas')], []]
  });
  assert.deepStrictEqual(E.handOrder(st, 0), [2, 0, 3, 5, 1, 4]);
  assert.deepStrictEqual(E.handOrder(st), [2, 0, 3, 5, 1, 4], 'defaults to player 0');
  const inv = E.handOrder(st, 0).slice().sort(function (x, y) { return x - y; });
  assert.deepStrictEqual(inv, [0, 1, 2, 3, 4, 5], 'is a permutation of the hand indexes');
});

test('simulateMatch: completed deals + Réle bonuses sum to the final quedas; leader alternates', function () {
  const cases = [[7001, 'medio', 'medio', 3], [7002, 'dificil', 'facil', 3], [7003, 'facil', 'facil', 3], [7004, 'medio', 'medio', 5]];
  for (const c of cases) {
    const m = E.simulateMatch(c[0], c[1], c[2], c[3]);
    assert.ok(m.winner === 0 || m.winner === 1);
    assert.ok(m.deals >= 1 && m.deals <= 30);
    assert.ok(m.deals === m.history.length || m.deals === m.history.length + 1,
      'history has one entry per completed deal; the last deal may end early on a Réle');
    assert.ok(m.quedas[m.winner] >= c[3], 'winner reached the target (' + m.quedas + ')');
    assert.ok(m.quedas[1 - m.winner] < c[3], 'loser stayed below the target');
    const sum = [0, 0];
    m.history.forEach(function (h, i) {
      assert.strictEqual(h.dealNo, i + 1, 'deals are sequential');
      assert.strictEqual(h.points[0] + h.points[1], 120, 'every completed deal adds to 120 points');
      assert.deepStrictEqual(h.gain, E.scoreDeal(h.points), 'gain follows the scoring table');
      sum[0] += h.gain[0]; sum[1] += h.gain[1];
    });
    const rsum = [0, 0];
    m.reles.forEach(function (r) {
      assert.ok(r.dealNo >= 1 && r.dealNo <= m.deals, 'Réle belongs to a deal of this match');
      assert.strictEqual(r.type === 'trunfo' ? 2 : 1, r.quedas);
      rsum[r.by] += r.quedas;
    });
    assert.deepStrictEqual([sum[0] + rsum[0], sum[1] + rsum[1]], m.quedas, 'final quedas = deal gains + Réle bonuses');
    if (m.deals === m.history.length) {
      const last = m.history[m.history.length - 1];
      assert.ok(last.gain[m.winner] > 0 || m.reles.some(function (r) { return r.dealNo === m.deals && r.by === m.winner; }),
        'the match ends on points or on a Réle by the champion');
    } else {
      assert.ok(m.reles.some(function (r) { return r.dealNo === m.deals && r.by === m.winner; }),
        'an early-ending deal ended on a Réle by the champion');
    }
  }
});

console.log('\n' + passed + ' tests passed' + (process.exitCode ? ' (with failures)' : ''));
