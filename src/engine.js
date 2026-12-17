/* BISCA ENGINE — pure rules + AI. No DOM. Loads in browser (window.BiscaEngine) and Node (module.exports). */
(function (root) {
  'use strict';

  const VERSION = '1.3.0';
  /* Réle (house rule): the follower answers the opponent's led 7 with the Ace of the same
     suit and wins the trick -> +1 queda (normal 7) or +2 (7 of trumps). */
  const RELE = { normal: 1, trunfo: 2 };

  const SUITS = [
    { id: 'copas', name: 'Copas', short: 'Copas' },
    { id: 'espadas', name: 'Espadas', short: 'Espadas' },
    { id: 'ouros', name: 'Ouros', short: 'Ouros' },
    { id: 'paus', name: 'Paus', short: 'Paus' }
  ];

  const RANKS = [
    { id: 'A', name: 'Ás', short: 'A', pts: 11, str: 10 },
    { id: '7', name: 'Sete', short: '7', pts: 10, str: 9 },
    { id: 'R', name: 'Rei', short: 'R', pts: 4, str: 8 },
    { id: 'V', name: 'Valete', short: 'V', pts: 3, str: 7 },
    { id: 'D', name: 'Dama', short: 'D', pts: 2, str: 6 },
    { id: '6', name: 'Seis', short: '6', pts: 0, str: 5 },
    { id: '5', name: 'Cinco', short: '5', pts: 0, str: 4 },
    { id: '4', name: 'Quatro', short: '4', pts: 0, str: 3 },
    { id: '3', name: 'Três', short: '3', pts: 0, str: 2 },
    { id: '2', name: 'Dois', short: '2', pts: 0, str: 1 }
  ];

  const RANK = {};
  const SUIT = {};
  RANKS.forEach(function (r) { RANK[r.id] = r; });
  SUITS.forEach(function (s) { SUIT[s.id] = s; });

  const ALL = [];
  for (const s of SUITS) for (const r of RANKS) ALL.push({ id: r.id + '|' + s.id, r: r.id, s: s.id });

  function pointsOf(c) { return RANK[c.r].pts; }
  function strengthOf(c) { return RANK[c.r].str; }
  function cardName(c) { return RANK[c.r].name + ' de ' + SUIT[c.s].name; }
  function cmpCardId(a, b) { return a === b ? 0 : 0; }

  /* ---------- RNG (mulberry32, state stored in st.rng) ---------- */
  function next(st) {
    st.rng = (st.rng + 0x6D2B79F5) | 0;
    let t = st.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function lrand(holder) {
    holder.v = (holder.v + 0x6D2B79F5) | 0;
    let t = holder.v;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function fail(error) { return { ok: false, error: error }; }

  /* ---------- match / deal setup ---------- */
  function createMatch(opts) {
    opts = opts || {};
    let seed = opts.seed != null ? (Number(opts.seed) >>> 0) : ((Math.random() * 0xffffffff) >>> 0);
    const st = {
      seed: seed,
      rng: (seed ^ 0x9e3779b9) | 0,
      difficulty: opts.difficulty || 'medio',
      target: opts.target || 3,
      dealNo: 0,
      quedas: [0, 0],
      history: [],
      reles: [],
      winner: null,
      phase: 'idle'
    };
    startDeal(st);
    return st;
  }

  function shuffleDeck(deck, st) {
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(next(st) * (i + 1));
      const t = deck[i]; deck[i] = deck[j]; deck[j] = t;
    }
  }

  function startDeal(st) {
    st.dealNo += 1;
    const deck = ALL.map(function (c) { return { id: c.id, r: c.r, s: c.s }; });
    shuffleDeck(deck, st);
    const hands = [[], []];
    for (let k = 0; k < 3; k++) {
      for (let p = 0; p < 2; p++) hands[p].push(deck.pop());
    }
    const vira = deck.pop();
    deck.unshift(vira); // vira is at the bottom: drawn last
    st.deck = deck;
    st.hands = hands;
    st.vira = vira;
    st.trump = vira.s;
    st.turn = st.dealNo % 2 === 1 ? 0 : 1; // deal 1: human leads; alternates
    st.leader = st.turn;
    st.trick = [];
    st.points = [0, 0];
    st.captured = [0, 0];
    st.seen = [];
    st.tricksInDeal = 0;
    st.lastTrick = null;
    st.dealResult = null;
    st.phase = 'play';
    return st;
  }

  function nextDeal(st) {
    if (!st || st.phase !== 'dealEnd') return fail('Não há mão encerrada para avançar.');
    startDeal(st);
    return { ok: true, dealNo: st.dealNo, turn: st.turn };
  }

  /* ---------- rules queries ---------- */
  /* Free-suit variant (house rule): the follower may play ANY card, of any suit.
     There is no obligation to follow the led suit; index 0..hand.length-1 are always legal. */
  function legalMoves(st, p) {
    const hand = st.hands[p];
    return hand.map(function (_, i) { return i; });
  }

  function canSwap(st, p) {
    if (!st || st.phase !== 'play' || st.turn !== p) return false;
    if (st.deck.length <= 1) return false;
    return st.hands[p].some(function (c) { return c.r === '2' && c.s === st.trump; });
  }

  function swapVira(st, p) {
    if (!canSwap(st, p)) return fail('Troca indisponível.');
    const hand = st.hands[p];
    const idx = hand.findIndex(function (c) { return c.r === '2' && c.s === st.trump; });
    const two = hand[idx];
    const old = st.deck[0];
    hand[idx] = { id: old.id, r: old.r, s: old.s };
    st.deck[0] = { id: two.id, r: two.r, s: two.s };
    st.vira = st.deck[0];
    return { ok: true, received: old, given: two };
  }

  function scoreDeal(pts) {
    const a = pts[0], b = pts[1];
    if (a === b) return [0, 0];
    const hi = Math.max(a, b);
    if (hi < 61) return [0, 0];
    const q = hi >= 120 ? 3 : hi >= 91 ? 2 : 1;
    return a > b ? [q, 0] : [0, q];
  }

  function trickWinner(ledSuit, trump, cards) {
    // cards: [{by, card}] in play order (2 cards). Free-suit variant: the follower may discard
    // any card; an off-suit card never wins unless it is a trump.
    const a = cards[0], b = cards[1];
    if (a.card.s === b.card.s) return strengthOf(a.card) > strengthOf(b.card) ? a.by : b.by;
    if (b.card.s === trump) return b.by;
    return a.by; // lead is trump, or an off-suit card that the follower did not (or could not) trump
  }

  /* Match winner once the target is reached at a deal end. Normally only one player is at/above
     the target; if both are, the first one to have reached it (in chronological order of Réle
     bonuses and deal gains) wins. */
  function matchWinner(st) {
    const a = st.quedas[0] >= st.target, b = st.quedas[1] >= st.target;
    if (a && !b) return 0;
    if (b && !a) return 1;
    if (!a && !b) return st.quedas[0] > st.quedas[1] ? 0 : 1;
    const first = firstToTarget(st);
    if (first != null) return first;
    if (st.quedas[0] !== st.quedas[1]) return st.quedas[0] > st.quedas[1] ? 0 : 1;
    return st.winner != null ? st.winner : 0;
  }

  function firstToTarget(st) {
    const reles = st.reles || [];
    const gains = {};
    (st.history || []).forEach(function (h) { gains[h.dealNo] = h.gain; });
    let rq = [0, 0], gq = [0, 0];
    reles.forEach(function (r) { rq[r.by] += r.quedas; });
    (st.history || []).forEach(function (h) { gq[0] += h.gain[0]; gq[1] += h.gain[1]; });
    const base = [st.quedas[0] - rq[0] - gq[0], st.quedas[1] - rq[1] - gq[1]];
    const acc = [base[0], base[1]];
    const maxDeal = Math.max(st.dealNo || 1, (st.history && st.history.length) ? st.history[st.history.length - 1].dealNo : 1);
    for (let d = 1; d <= maxDeal; d++) {
      for (const r of reles) {
        if (r.dealNo === d) {
          acc[r.by] += r.quedas;
          if (acc[0] >= st.target) return 0;
          if (acc[1] >= st.target) return 1;
        }
      }
      if (gains[d]) {
        acc[0] += gains[d][0]; acc[1] += gains[d][1];
        if (acc[0] >= st.target) return 0;
        if (acc[1] >= st.target) return 1;
      }
    }
    return null;
  }

  /* ---------- play ---------- */
  function playCard(st, p, idx) {
    if (!st || st.phase !== 'play') return fail('Fase inválida.');
    if (st.turn !== p) return fail('Não é a vez deste jogador.');
    const hand = st.hands[p];
    if (typeof idx !== 'number' || idx < 0 || idx >= hand.length) return fail('Carta inválida.');
    const legal = legalMoves(st, p);
    if (legal.indexOf(idx) < 0) return fail('Jogada inválida.');
    const card = hand[idx];
    hand.splice(idx, 1);
    st.seen.push(card.id);
    st.trick.push({ by: p, card: card });

    if (st.trick.length === 1) {
      st.turn = 1 - p;
      return { ok: true, trickComplete: false, turn: st.turn };
    }

    const cards = st.trick.slice();
    const ledSuit = cards[0].card.s;
    const win = trickWinner(ledSuit, st.trump, cards);
    /* Réle: the leader led the 7 of a suit and the follower answered with the Ace of that
       same suit, winning the trick -> +1 queda (normal suit) or +2 (7 of trumps). */
    let rele = null;
    if (cards[0].card.r === '7' && cards[1].card.r === 'A' && cards[1].card.s === cards[0].card.s && win === cards[1].by) {
      const type = cards[1].card.s === st.trump ? 'trunfo' : 'normal';
      const bonus = RELE[type];
      if (!st.reles) st.reles = [];
      st.quedas[win] += bonus;
      rele = { by: win, type: type, quedas: bonus, card: cards[1].card.id, over: cards[0].card.id, trick: st.tricksInDeal + 1 };
      st.reles.push({ dealNo: st.dealNo, trick: st.tricksInDeal + 1, by: win, type: type, quedas: bonus, card: cards[1].card.id, over: cards[0].card.id });
    }
    const pts = pointsOf(cards[0].card) + pointsOf(cards[1].card);
    st.points[win] += pts;
    st.captured[win] += 2;
    const lose = 1 - win;
    st.lastTrick = { number: st.tricksInDeal + 1, winner: win, pts: pts, cards: cards };
    st.tricksInDeal += 1;
    st.trick = [];
    st.leader = win;
    st.turn = win;

    // draw: winner first, then loser; vira (deck[0]) is last
    if (st.deck.length) st.hands[win].push(st.deck.pop());
    if (st.deck.length) st.hands[lose].push(st.deck.pop());
    st.vira = st.deck.length ? st.deck[0] : null;

    let dealEnd = false, matchEnd = false;
    /* Réle never ends the match by itself: the hand goes on, and the target is checked when
       the deal is complete (after the deal-end points). */
    if (!st.hands[0].length && !st.hands[1].length) {
      st.phase = 'dealEnd';
      dealEnd = true;
      const gain = scoreDeal(st.points);
      st.quedas[0] += gain[0];
      st.quedas[1] += gain[1];
      st.dealResult = { points: [st.points[0], st.points[1]], gain: gain, dealNo: st.dealNo };
      st.history.push({ dealNo: st.dealNo, points: [st.points[0], st.points[1]], gain: gain });
      if (st.quedas[0] >= st.target || st.quedas[1] >= st.target) {
        st.phase = 'matchEnd';
        st.winner = matchWinner(st);
        matchEnd = true;
      }
    }

    return {
      ok: true, trickComplete: true, winner: win, pts: pts, cards: cards, rele: rele,
      dealEnd: dealEnd, matchEnd: matchEnd, phase: st.phase
    };
  }

  /* ---------- hand order for display ---------- */
  function handOrder(st, p) {
    p = p == null ? 0 : p;
    const hand = st.hands[p];
    const suitOrder = SUITS.map(function (s) { return s.id; }).filter(function (s) { return s !== st.trump; });
    suitOrder.push(st.trump);
    return hand.map(function (_, i) { return i; }).sort(function (a, b) {
      const ca = hand[a], cb = hand[b];
      const d = suitOrder.indexOf(ca.s) - suitOrder.indexOf(cb.s);
      if (d) return d;
      return strengthOf(cb) - strengthOf(ca);
    });
  }

  /* ---------- AI ---------- */
  function beats(cand, opp, trump) {
    if (cand.s === opp.s) return strengthOf(cand) > strengthOf(opp);
    return cand.s === trump;
  }

  function winCost(c, trump) {
    return strengthOf(c) + (c.s === trump ? 14 : 0) + pointsOf(c) * 1.2;
  }

  function dumpCost(c, trump) {
    let v = pointsOf(c) * 4 + strengthOf(c) * 0.7 + (c.s === trump ? 10 : 0);
    return v;
  }

  function chooseEndgame(st, p, legal) {
    let best = legal[0], bestVal = -Infinity;
    for (const i of legal) {
      const sim = cloneSim(st);
      playCard(sim, p, i);
      const v = endgameValue(sim, p, -Infinity, Infinity);
      if (v > bestVal + 1e-9) { bestVal = v; best = i; }
    }
    return best;
  }

  function chooseMedium(st, p) {
    const legal = legalMoves(st, p);
    if (!legal.length) return -1;
    // With the monte empty all remaining cards are public: solve the last tricks exactly.
    if (st.deck.length === 0 && legal.length > 1) return chooseEndgame(st, p, legal);
    return chooseMediumCore(st, p, legal);
  }

  function chooseMediumCore(st, p, legal) {
    const hand = st.hands[p];
    const trump = st.trump;
    if (!legal.length) return -1;

    if (!st.trick.length) {
      // LEADING
      let best = legal[0], bestScore = -1e9;
      const trumpCount = hand.filter(function (c) { return c.s === trump; }).length;
      for (const i of legal) {
        const c = hand[i];
        const pts = pointsOf(c), str = strengthOf(c);
        let sc;
        if (c.s === trump) {
          // drawing trumps: boss trumps are fine; low trumps only when it is safe / late.
          // Leading the 7 of trumps is risky: the opponent's Ace of trumps would score a Réle.
          if (c.r === 'A') sc = 20;
          else if (c.r === '7') sc = st.deck.length === 0 ? 14 : 8;
          else if (str >= 7) sc = 2;
          else sc = st.deck.length <= 4 ? 6 : -8;
          if (st.deck.length === 0) sc += str * 1.5;
          if (trumpCount === hand.length) sc += 4;
        } else {
          if (c.r === 'A') sc = 24;            // boss Ace of a side suit: strong lead
          else if (c.r === '7') sc = 16;       // the 7 is strong but can be caught by the Ace (Réle)
          else if (pts >= 2) sc = -4 - pts;    // don't feed points
          else sc = 8 - str * 0.6;             // dump a blank
        }
        if (sc > bestScore) { bestScore = sc; best = i; }
      }
      return best;
    }

    // FOLLOWING
    const opp = st.trick[0].card;
    const oppPts = pointsOf(opp);
    const winners = [], losers = [];
    for (const i of legal) {
      if (beats(hand[i], opp, trump)) winners.push(i); else losers.push(i);
    }
    let pick = -1;
    if (winners.length) {
      winners.sort(function (a, b) { return winCost(hand[a], trump) - winCost(hand[b], trump); });
      // Completing a Réle (Ace of the led suit over the opponent's 7) is always worth it.
      const releWinners = winners.filter(function (i) {
        const c = hand[i];
        return opp.r === '7' && c.r === 'A' && c.s === opp.s;
      });
      const w = winners[0], wc = hand[w];
      const lastTrick = st.deck.length === 0 && hand.length === 1;
      const cheapBlank = wc.s !== trump && strengthOf(wc) <= 5;
      const cheapNonTrump = wc.s !== trump && strIsAtMost(wc, 7);
      if (releWinners.length) pick = releWinners[0];
      else if (lastTrick || oppPts >= 3 || cheapBlank || (oppPts >= 2 && cheapNonTrump)) pick = w;
    }
    if (pick < 0) {
      if (losers.length) {
        losers.sort(function (a, b) { return dumpCost(hand[a], trump) - dumpCost(hand[b], trump); });
        pick = losers[0];
      } else {
        pick = winners[0];
      }
    }
    return pick;
  }

  function strIsAtMost(c, n) { return strengthOf(c) <= n; }

  /* AI dice must not consume st.rng: that stream belongs to the deck shuffle, so an AI
     coin flip would silently reorder every future deal (and aiChoose/aiSwap would stop
     being pure queries). Derive the roll from the visible state instead. */
  function aiRoll(st, p, salt) {
    let h = (0x811c9dc5 ^ (st.seed | 0) ^ Math.imul(st.rng | 0, 0x27d4eb2d)) >>> 0;
    const mix = function (v) { h = Math.imul(h ^ (v | 0), 0x01000193) >>> 0; };
    mix(st.dealNo); mix(st.tricksInDeal); mix(st.turn); mix(p); mix(salt);
    mix(st.points[0] * 131 + st.points[1] * 977 + st.quedas[0] * 17 + st.quedas[1] * 7);
    const text = st.hands[p].map(function (c) { return c.id; }).join(',') + '|' +
      (st.trick.length ? st.trick[0].card.id : '') + '|' + st.hands[1 - p].length;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0; h = Math.imul(h, 0x85ebca6b) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0; h = Math.imul(h, 0xc2b2ae35) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function chooseEasy(st, p) {
    const legal = legalMoves(st, p);
    if (legal.length === 1) return legal[0];
    if (aiRoll(st, p, 1) < 0.5) return legal[Math.floor(aiRoll(st, p, 2) * legal.length)];
    // Greedy but naive: only fights for tricks worth >= 10 points, never plans ahead.
    if (st.trick.length) {
      const opp = st.trick[0].card;
      if (pointsOf(opp) >= 10) {
        const winners = legal.filter(function (i) { return beats(st.hands[p][i], opp, st.trump); });
        if (winners.length) {
          winners.sort(function (a, b) { return winCost(st.hands[p][a], st.trump) - winCost(st.hands[p][b], st.trump); });
          if (aiRoll(st, p, 4) < 0.75) return winners[0];
        }
      }
    }
    return legal[Math.floor(aiRoll(st, p, 2) * legal.length)];
  }

  function cloneState(st) { return JSON.parse(JSON.stringify(st)); }

  /* Fast internal clone for simulation/AI (never exposed): same shape as the public state,
     cards copied shallowly so no branch can alias a played/swapped card. */
  function cloneSim(st) {
    const cp = function (c) { return { id: c.id, r: c.r, s: c.s }; };
    return {
      seed: st.seed, rng: st.rng, difficulty: st.difficulty, target: st.target,
      dealNo: st.dealNo, quedas: [st.quedas[0], st.quedas[1]], history: st.history.slice(),
      winner: st.winner, phase: st.phase,
      deck: st.deck.map(cp),
      hands: [st.hands[0].map(cp), st.hands[1].map(cp)],
      vira: st.vira ? cp(st.vira) : null, trump: st.trump, turn: st.turn, leader: st.leader,
      trick: st.trick.map(function (t) { return { by: t.by, card: cp(t.card) }; }),
      points: [st.points[0], st.points[1]], captured: [st.captured[0], st.captured[1]],
      seen: st.seen.slice(), tricksInDeal: st.tricksInDeal,
      reles: st.reles ? st.reles.slice() : [],
      lastTrick: st.lastTrick, dealResult: st.dealResult
    };
  }

  function determinize(st, p, seed) {
    const sim = cloneSim(st);
    const known = {};
    sim.hands[p].forEach(function (c) { known[c.id] = 1; });
    sim.seen.forEach(function (id) { known[id] = 1; });
    if (sim.vira) known[sim.vira.id] = 1;
    const pool = ALL.filter(function (c) { return !known[c.id]; }).map(function (c) { return { id: c.id, r: c.r, s: c.s }; });
    const holder = { v: seed >>> 0 };
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(lrand(holder) * (i + 1));
      const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    const opp = 1 - p;
    const h = sim.hands[opp].length;
    sim.hands[opp] = pool.slice(0, h);
    const rest = pool.slice(h);
    if (sim.vira) {
      rest.unshift({ id: sim.vira.id, r: sim.vira.r, s: sim.vira.s });
    }
    sim.deck = rest;
    sim.vira = sim.vira ? rest[0] : null;
    return sim;
  }

  function rollout(sim, p) {
    let guard = 0;
    while (sim.phase === 'play' && guard++ < 80) {
      const me = sim.turn;
      if (canSwap(sim, me)) swapVira(sim, me);
      const idx = chooseMediumCore(sim, me, legalMoves(sim, me));
      if (idx < 0) break;
      const r = playCard(sim, me, idx);
      if (!r.ok) break;
    }
    return leafValue(sim, p);
  }

  /* Match-aware leaf value: points scored in the deal plus the current quedas gap.
     A finished match dominates; a Réle bonus (a queda) is worth ~30 points of margin. */
  function leafValue(sim, p) {
    const my = sim.points[p], op = sim.points[1 - p];
    const q = (sim.quedas[p] || 0) - (sim.quedas[1 - p] || 0);
    const base = (my - op) + (my > op ? 6 : 0) + q * 40;
    if (sim.phase === 'matchEnd') return (sim.winner === p ? 800 : -800) + (my - op) * 0.5;
    return base;
  }

  /* Perfect-information minimax for the endgame: once the monte is empty every remaining
     card is either in our hand, in `seen` or in the opponent's hand (unseen), so no
     determinization is needed. Small tree (<=3 cards each), deterministic tie-break. */
  function endgameValue(sim, p, alpha, beta) {
    if (sim.phase !== 'play') return leafValue(sim, p);
    const me = sim.turn;
    const legal = legalMoves(sim, me);
    const maxing = me === p;
    let best = maxing ? -Infinity : Infinity;
    for (const i of legal) {
      const next = cloneSim(sim);
      playCard(next, me, i);
      const v = endgameValue(next, p, alpha, beta);
      if (maxing) {
        if (v > best) best = v;
        if (best > alpha) alpha = best;
      } else {
        if (v < best) best = v;
        if (best < beta) beta = best;
      }
      if (beta <= alpha) break;
    }
    return best;
  }

  function chooseHard(st, p, samples) {
    const legal = legalMoves(st, p);
    if (legal.length === 1) return legal[0];
    if (st.deck.length === 0) return chooseEndgame(st, p, legal);
    const N = samples || 32;
    const base = (st.seed ^ Math.imul(st.dealNo, 0x9e3779b1) ^ Math.imul(st.tricksInDeal + 1, 0x85ebca6b) ^ Math.imul(st.points[0] * 31 + st.points[1] * 131 + 1, 0x27d4eb2d)) >>> 0;
    /* Common random numbers: the same N determinized worlds are used to evaluate every
       legal move, so the comparison is paired (lower variance) and the world is built once. */
    const totals = legal.map(function () { return 0; });
    const counts = legal.map(function () { return 0; });
    for (let k = 0; k < N; k++) {
      const world = determinize(st, p, (base + Math.imul(k + 1, 0x9e3779b1)) >>> 0);
      for (let j = 0; j < legal.length; j++) {
        const sim = cloneSim(world);
        const r = playCard(sim, p, legal[j]);
        if (!r.ok) continue;
        totals[j] += rollout(sim, p);
        counts[j]++;
      }
    }
    let best = legal[0], bestVal = -Infinity;
    for (let j = 0; j < legal.length; j++) {
      const val = counts[j] ? totals[j] / counts[j] : -1e9;
      if (val > bestVal + 1e-9) { bestVal = val; best = legal[j]; }
    }
    return best;
  }

  function aiSwap(st, level, p) {
    p = p == null ? 1 : p;
    level = level || (st && st.difficulty) || 'medio';
    if (!canSwap(st, p)) return false;
    if (level === 'facil') return aiRoll(st, p, 3) < 0.55; // easy sometimes forgets the swap
    return true;
  }

  function aiChoose(st, level, p) {
    p = p == null ? 1 : p;
    if (!st || st.phase !== 'play' || st.turn !== p) return -1;
    level = level || st.difficulty || 'medio';
    if (level === 'facil') return chooseEasy(st, p);
    if (level === 'dificil') return chooseHard(st, p);
    return chooseMedium(st, p);
  }

  /* ---------- headless helpers (tests / balance) ---------- */
  function simulateDeal(seed, level0, level1) {
    level0 = level0 || 'medio';
    level1 = level1 || 'medio';
    const st = createMatch({ seed: seed, difficulty: level1, target: 999 });
    const levels = [level0, level1];
    let guard = 0;
    while (st.phase === 'play' && guard++ < 200) {
      const p = st.turn;
      if (aiSwap(st, levels[p], p)) swapVira(st, p);
      const idx = aiChoose(st, levels[p], p);
      const r = playCard(st, p, idx);
      if (!r.ok) throw new Error('simulação travou: ' + r.error);
    }
    return { points: [st.points[0], st.points[1]], gain: st.dealResult ? st.dealResult.gain : [0, 0], quedasAfter: scoreDeal(st.points) };
  }

  function simulateMatch(seed, level0, level1, target) {
    level0 = level0 || 'medio';
    level1 = level1 || 'medio';
    const st = createMatch({ seed: seed, difficulty: level1, target: target || 3 });
    const levels = [level0, level1];
    let guard = 0;
    while (st.phase !== 'matchEnd' && guard++ < 60) {
      while (st.phase === 'play') {
        const p = st.turn;
        if (aiSwap(st, levels[p], p)) swapVira(st, p);
        const idx = aiChoose(st, levels[p], p);
        const r = playCard(st, p, idx);
        if (!r.ok) throw new Error('simulação travou: ' + r.error);
      }
      if (st.phase === 'dealEnd') nextDeal(st);
    }
    return { winner: st.winner, quedas: [st.quedas[0], st.quedas[1]], deals: st.dealNo, history: st.history, reles: st.reles.slice() };
  }

  /* ---------- exports ---------- */
  const api = {
    VERSION: VERSION, RELE: RELE,
    SUITS: SUITS, RANKS: RANKS, RANK: RANK, SUIT: SUIT, ALL: ALL,
    pointsOf: pointsOf, strengthOf: strengthOf, cardName: cardName,
    createMatch: createMatch, startDeal: startDeal, nextDeal: nextDeal,
    legalMoves: legalMoves, canSwap: canSwap, swapVira: swapVira,
    playCard: playCard, scoreDeal: scoreDeal, trickWinner: trickWinner,
    handOrder: handOrder, cloneState: cloneState,
    aiSwap: aiSwap, aiChoose: aiChoose,
    chooseMedium: chooseMedium, chooseHard: chooseHard,
    simulateDeal: simulateDeal, simulateMatch: simulateMatch
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiscaEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
