# BISCA — single-file HTML game (AAA)

Deliverable: **one self-contained HTML** (zero network requests), pt-BR, works from `file://`,
desktop 1280×720 + mobile 390×844. Source is multi-file; `build.py` inlines everything.

## Repo layout
```
src/engine.js      pure rules + AI (no DOM; also loadable in Node via require)
src/audio.js       procedural WebAudio SFX (window.BiscaAudio)
src/ui.js          DOM rendering, flow, modals, persistence, test hooks
src/style.css      all CSS (procedural card art, table, animations)
src/index.tpl.html shell with {{CSS}} / {{JS}} placeholders + hidden SVG suit symbols
build.py           concat src -> dist/bisca-<tag>.html
tests/engine.test.js  node: rules, fuzz, AI balance
tests/play.js      Playwright: UI flow, console errors, mobile, a11y basics
tests/shots.js     Playwright: screenshots every screen/state -> reviews/<tag>/
```
Build: `python3 build.py <tag>` → `dist/bisca-<tag>.html`.
Run node tests: `node tests/engine.test.js`.
Run UI tests: `export NODE_PATH=$(npm root -g); node tests/play.js dist/bisca-<tag>.html <tag>`.

## Rules (authoritative for this build)
- 40-card deck: ranks A, 7, R (Rei), V (Valete), D (Dama), 6, 5, 4, 3, 2 × suits Copas, Espadas, Ouros, Paus.
- Points: A=11, 7=10, R=4, V=3, D=2, rest 0 → **120 per deal**. Strength: A>7>R>V>D>6>5>4>3>2.
- 2 players (0 = human, 1 = AI). 3 cards each. Next card is the **vira** (turned face-up at
  the bottom of the monte); its suit is the **trump** for the whole deal. 34 cards in the monte including vira.
- Trick (free-suit house rule, v5): leader plays any card; the follower may also play **any card, of any
  suit** — there is no obligation to follow suit (variant requested by the user). Highest trump wins;
  else highest card of the led suit; an off-suit discard never wins. Winner collects both cards' points.
  `legalMoves(st, p)` therefore returns every index of the hand.
- After a trick, if the monte has cards: winner draws first, then loser (from the top; the vira is
  the last card drawn). 20 tricks per deal (3 + 17 drawn = 20 cards each).
- **Swap**: a player holding the 2 of trumps, on their turn, while the monte has more than one
  card (i.e. `deck.length > 1`), may swap that 2 for the vira (`E.canSwap` / `E.swapVira`);
  the 2 becomes the new vira, the trump suit does not change. Still plays a card afterwards.
- Deal scoring → **quedas**: 61–90 pts = 1; 91–119 = 2; 120 = 3; 60–60 = nobody scores.
  Match: first to **3 quedas** wins. Leader alternates by deal (deal 1 = human, deal 2 = AI…).
- **Réle** (v8 house rule, corrected): the leader leads the **7** of a suit and the follower answers
  with the **Ace of that same suit**, winning the trick → the follower receives quedas straight on the
  match scoreboard: **+1** normal 7, **+2** 7 of trumps (`E.RELE`). The bonus belongs to whoever played
  the Ace (in a doubles edition it would go to that player's team; here each player is a team). `playCard`
  returns `rele: { by, type: 'normal'|'trunfo', quedas, card, over, trick } | null` and appends
  `{ dealNo, trick, by, type, quedas, card, over }` to `st.reles` (`over` = the led 7). Any other Ace win
  (no 7 in the trick, Ace led before the 7, or 7 and Ace in different suits) is **not** a Réle.
  **A Réle never ends the match mid-deal**: the hand is played to the end, the deal points are scored
  normally and the target is checked only then (`phase: 'dealEnd' | 'matchEnd'`; `dealResult` and
  `history` always exist for a finished hand). If both players are at/above the target at that deal end,
  the winner is whoever reached it first in chronological order of Réle bonuses and deal gains
  (`firstToTarget`). The deal scoring still applies on top of any Réle quedas.
- Difficulty: `facil` | `medio` | `dificil` (AI strength: `facil` random + naive greedy;
  `medio` heuristic + exact alpha-beta endgame once the monte is empty; `dificil` Monte Carlo
  over N=32 determinized worlds shared by all legal moves (common random numbers) + exact
  endgame). Determinization may only use public information (own hand, `seen`, vira, sizes).
  `aiChoose`/`aiSwap` are pure queries: they never mutate the state and never consume the shuffle
  RNG (deal order depends only on the seed and the deal number); `aiChoose` returns `-1` when it is
  not that player's turn or the phase is not `play`.

## Card styles (approved design extension)

- Menu radiogroup `#style-seg` (label `#style-label` "Estilo das cartas") with three
  `.style-btn[data-style]` radios: `classico` (default), `lusitano`, `clube`.
  `.seg-btn` remains reserved for the difficulty radios (tests count them).
- `ui.cardStyle` is part of `bisca.prefs.v1` (`{ difficulty, muted, cardStyle }`);
  unknown/missing values fall back to `classico`. `CARD_STYLE_ORDER = [classico, lusitano, clube]`.
- Card faces get `.style-<id>` + existing `.face .suit-* .rank-*`; backs get
  `.card.back.style-<id>`; every card element carries `data-style`.
- Lusitano: paper stock, frame `.ls-frame`, suit symbols `#ls-{copas,espadas,ouros,paus}`,
  court panels `.ls-court` with `.ls-figure use[href="#ls-{rei,dama,valete}"]` + `.ls-ribbon`;
  num cards `.ls-art.ls-pips` (`.pip` 22%, ace 56%), ace ring `.ls-ace-ring`; back `.back-ring`.
- Clube: flat French suits `#cl-*`, spine `.cl-spine`, sans indices `.idx .r`,
  num cards `.cl-art.cl-pips` (`.pip` 21%, ace 48%) in `.cl-ace`; court panel `.cl-court`
  with crown svg, `.cl-letter`, `.cl-rule`, `.cl-name`, `.cl-suit`; back `.back-dot`.
- Classic markup is unchanged (`.court`, `.card-art`, `.back-inner`).
- Live preview: `#hero-fan` is rebuilt with the selected style; changing style mid-deal
  (via `BISCA_TEST.setStyle`) re-renders hand/trick/vira/monte/backs.
- Compact responsive rules: ≤740px height hides `.brand-sub` on narrow phones and shrinks
  the fan; landscape ≤520px hides `.diff-hint` and tightens the panel so the menu still fits.

## Background music (v6, approved extension)

- Track: `audio/bgm-loop.mp3` — instrumental casino-lounge loop generated with Gemini
  `lyria-4` (see `audio/README.md` for prompt, interaction id and processing): 67.826 s,
  44.1 kHz stereo, 96 kbps MP3 (`-20.3 LUFS`, TP −5.8 dBFS), seamless loop (equal-power
  tail→head fold aligned to 26 bars at 92 BPM).
- Build embeds the MP3 as a base64 data URI: `build.py` injects it into the template
  placeholder `{{BGM_URI}}` → `<script>window.BISCA_BGM = "data:audio/mpeg;base64,…"</script>`,
  plus `<audio id="bg-music" loop preload="auto" aria-hidden="true"></audio>` in the DOM.
  No network request; works over `file://`; `tests/play.js` "no http(s) URLs" still holds.
- `BiscaAudio` additions: `startMusic()` (no-op when muted or no BGM), `pauseMusic()`,
  `MUSIC_VOLUME = 0.42`, `bgmState()` → `{started, paused, currentTime, volume, loop, hasSrc}`.
  Music begins on the first user gesture (`pointerdown`/`keydown`, capture phase, one-shot)
  or when sound is enabled via the existing sound button; fade-in ~2.2 s (0.9 s when
  resuming), mute fades out in 0.26 s and pauses, unmute resumes at the saved `currentTime`.
- The existing sound toggle (`#btn-sound`, `#btn-sound-menu`) controls SFX **and** music;
  labels/aria-pressed semantics stay unchanged (`Desativar som`/`Ativar som`). `muted`
  remains persisted in `bisca.prefs.v1`; a muted reload never starts music.
- Test hook: `BISCA_TEST.bgm()` returns the `BiscaAudio.bgmState()` snapshot. Covered by
  `tests/music.js` (embedded URI, first-gesture start, ~67.8 s duration, loop wrap, fade-in,
  mute/unmute resume, persisted mute, zero external requests).

## Test hooks (do not remove)
`window.BISCA_TEST`:
- `start({seed, difficulty, target})`, `state()` (deep clone), `loadState(obj)` / `patch(obj)`, `speed(0|1)`
- `play(idx)` → Promise (full UI flow including AI reply + trick animation/modal), `swap()` (human swap),
  `aiStep()` maybe; `engine` (the `BiscaEngine` API), `dom()` (layout probe: overflow, ids, `cardStyle`)
- `state()` includes `quedas`, `reles` (all Réle bonuses with `dealNo/trick/by/type/quedas/card/over`), `history`.
`setStyle(style)` → applies a card style (`classico|lusitano|clube`, unknown falls back to `classico`) and
  re-renders the live table; returns the effective style
- `window.BiscaEngine` is the engine (also `module.exports` in Node).

## Engine API
`createMatch({seed,difficulty,target})`, `startDeal(st)`, `nextDeal(st)`, `playCard(st,p,idx)` →
`{ok, error?, trickComplete, winner?, pts?, cards?, dealEnd?, matchEnd?}`,
`legalMoves(st,p)`, `canSwap(st,p)`, `swapVira(st,p)`, `aiChoose(st,level,p)`, `aiSwap(st,level,p)`,
`simulateDeal(seed,level0,level1)`, `scoreDeal([a,b])`, `handOrder(st)` (player 0, sorted indices: trumps last),
`cloneState(st)`, `pointsOf/strengthOf/cardName`, `SUITS`, `RANKS`, `VERSION`.

## Design direction
Deep green felt table, gold art-deco accents, cream cards with 4-colour Spanish suits (copas red,
espadas navy, ouros gold, paus green), navy card backs with gold pattern. No external fonts/images/sounds.
Motion: deal, card play, trick reveal, winner glow, score count. pt-BR UI. Keyboard: cards are buttons,
arrow keys move, Enter/Space play, Esc closes modal. Persist stats + prefs in localStorage.
