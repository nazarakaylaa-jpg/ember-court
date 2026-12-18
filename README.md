# Ember Court — Duel of the Lantern Kings

**One-sentence rule:** spend lantern-energy to play suit cards that strike,
guard, mend and draw — chain **3 cards of one suit** in a turn to ignite a
**Court Combo**, and burn King Vesskar's lantern down before he burns yours.

![Title screen](screenshots/1-title.jpg)
![The table mid-combo](screenshots/2-table-combo.jpg)

## How to play

- You and King Vesskar start at **42 life** with a 36-card deck and a 5-card hand.
- Each turn you get lantern-energy (3, growing to 6 as rounds pass). Every card
  shows its **cost** (gold coin), **suit glyph**, and **value** (⚔ strike,
  ⛨ guard, ✚ mend, ▤ draw, ✦ energy) in large type.
- **Click a card** or press **1–8** to play it. **Enter** ends your turn; the
  King then plays his whole hand back at you, card by card. **R** starts a new duel.
- At end of turn you draw 2. Shields absorb damage, then fade by half each turn.
  Empty decks reshuffle from the discard.

## The four courts (suit combos)

Playing a third card of one suit in a single turn ignites that court's combo —
the suit-chain tracker above your hand shows your progress (●●○):

| Suit | Cards do | Court Combo (3 in a turn) |
|---|---|---|
| ◆ **Ember** | heavy strikes, free kindling | **+7 damage** |
| ● **Tide** | mend + guard | **heal 6, +6 shield** |
| ▲ **Thorn** | guard + strikes | **+5 shield, reflect 4** |
| ★ **Star** | draw + energy tricks | **draw 2, +1 energy** |

Depth comes from sequencing: free 0-cost cards feed chains, Star draw digs for
the third suit card, Thorn reflect punishes the King's big strikes, and the
King enrages at low life (+1 damage) and burns hotter from round 8 — so
stalling behind Tidewalls eventually loses. His AI finishes its own combos,
heals when hurt, guards when low, and takes lethal when it sees it.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
node test/playtest.mjs # 300 seeded AI-vs-AI duels through the shipped engine
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```

Static files only, no network, no libraries: `game/index.html` +
`game/src/engine.js` (pure deterministic rules) + `game/src/main.js` (DOM
table, animations, WebAudio synth sound). The same engine powers the browser
game and the headless play-test, so what is tested is what ships:
300 duels, 131 player wins / 169 King wins with both sides AI-driven
(a human planning combos does better), ~10 rounds and ~2.4 Court Combos
per duel, zero unfinished games.

## Screenshots

1. `screenshots/1-title.jpg` — title screen with the four courts
2. `screenshots/2-table-combo.jpg` — the table: both hands, life, shields,
   energy, suit chain, and an Ember Court Combo banner
3. `screenshots/3-victory.jpg` — victory screen
4. `screenshots/4-defeat.jpg` — defeat screen

All names, art (CSS/SVG-free glyphs and gradients) and sounds (WebAudio) are
original. MIT licensed — see `LICENSE`.
