// EMBER COURT engine: pure, deterministic, no DOM. Used by the browser UI
// and by the headless AI-vs-AI play-test, so what is tested is what ships.
//
// One-sentence rule: spend lantern-energy to play suit cards that strike,
// guard, mend and draw; chain three cards of one suit in a turn to ignite a
// Court Combo, and burn the rival Lantern King down before he burns you.

export const SUITS = {
  ember: { name: 'Ember', glyph: '◆', color: '#ff7a3c', combo: 'Ember Court: +7 damage' },
  tide:  { name: 'Tide',  glyph: '●', color: '#39c2d7', combo: 'Tide Court: heal 6, +6 shield' },
  thorn: { name: 'Thorn', glyph: '▲', color: '#7ed957', combo: 'Thorn Court: +5 shield, reflect 4' },
  star:  { name: 'Star',  glyph: '★', color: '#ffd23c', combo: 'Star Court: draw 2, +1 energy' },
};

// cost, kind, amount, name, flavour shown on the card face.
const TEMPLATES = [
  // Ember: raw fire
  ['ember',1,'attack',5,'Cinder Jab','A spark with intent.'],
  ['ember',1,'attack',4,'Lantern Lash','Whip the flame sideways.'],
  ['ember',2,'attack',8,'Emberbrand','Brand the rival court.'],
  ['ember',2,'attack',7,'Coal Volley','Three coals, one arc.'],
  ['ember',3,'attack',12,'Pyre Decree','The court has spoken.'],
  ['ember',0,'attack',2,'Kindling','Free, and it counts.'],
  // Tide: mend + guard
  ['tide',1,'heal',6,'Cool Draught','Steam off the brow.'],
  ['tide',1,'block',7,'Tidewall','The harbour holds.'],
  ['tide',2,'heal',10,'Moonwell','Drink deep, stand tall.'],
  ['tide',2,'block',11,'Deepwater Aegis','Pressure becomes armour.'],
  ['tide',3,'heal',14,'Second Dawn','The lantern relights itself.'],
  ['tide',0,'block',3,'Mist Veil','Hard to hit what fades.'],
  // Thorn: guard + bite back
  ['thorn',1,'block',6,'Briar Screen','Thorns face outward.'],
  ['thorn',1,'attack',4,'Thorn Dart','Small hole, big lesson.'],
  ['thorn',2,'block',9,'Hedge Knight','He never moves.'],
  ['thorn',2,'attack',8,'Vine Snare','Roots find ankles.'],
  ['thorn',3,'attack',11,'Gallows Oak','Old wood, older grudges.'],
  ['thorn',0,'attack',2,'Splinter','It counts for the court.'],
  // Star: draw + energy + tricks
  ['star',1,'draw',2,'Star Chart','Read tomorrow early.'],
  ['star',1,'attack',5,'Comet Tail','It arrives burning.'],
  ['star',2,'draw',3,'Astral Ledger','Every debt recorded.'],
  ['star',2,'energy',2,'Nova Spark','Borrow light from later.'],
  ['star',3,'attack',13,'Falling Crown','Gravity is a verdict.'],
  ['star',0,'draw',1,'Wishing Chip','One small wish.'],
];

export function buildDeck(rng) {
  const deck = [];
  let id = 0;
  for (const [suit, cost, kind, amount, name, flavour] of TEMPLATES) {
    deck.push({ id: id++, suit, cost, kind, amount, name, flavour });
    // second copy of the cheap workhorses so combos are reachable
    if (cost <= 1) deck.push({ id: id++, suit, cost, kind, amount, name, flavour });
  }
  shuffle(deck, rng);
  return deck;
}

export function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// mulberry32: tiny seeded rng, same seed = same duel.
export function seededRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function newDuel(seed = 1) {
  const rng = seededRng(seed);
  const mk = (name, title) => ({
    name, title, hp: 42, maxHp: 42, shield: 0, reflect: 0,
    deck: buildDeck(rng), hand: [], discard: [], energy: 0, maxEnergy: 3,
    suitsThisTurn: {}, combos: 0,
  });
  const state = {
    rng, round: 1, turn: 'player', over: false, winner: null,
    player: mk('You', 'Keeper of the Ember Court'),
    rival: mk('King Vesskar', 'the Ashen Lantern King'),
    log: [], lastPlayed: null, comboBanner: null,
  };
  drawCards(state, state.player, 5);
  drawCards(state, state.rival, 5);
  startTurn(state, state.player);
  log(state, 'The duel begins. Chain 3 cards of one suit for a Court Combo.');
  return state;
}

export function log(state, msg) {
  state.log.push(msg);
  if (state.log.length > 40) state.log.shift();
}

export function drawCards(state, who, n) {
  for (let i = 0; i < n; i++) {
    if (who.deck.length === 0) {
      if (who.discard.length === 0) return;
      who.deck = shuffle(who.discard.splice(0), state.rng);
      log(state, who.name + ' reshuffles the discard into a new deck.');
    }
    if (who.hand.length < 8) who.hand.push(who.deck.pop());
    else who.discard.push(who.deck.pop());
  }
}

export function startTurn(state, who) {
  who.maxEnergy = Math.min(6, 3 + Math.floor((state.round - 1) / 2));
  who.energy = who.maxEnergy;
  who.shield = Math.floor(who.shield / 2); // guard fades, never fully vanishes
  who.suitsThisTurn = {};
}

function damage(state, target, amount, sourceName) {
  let left = amount;
  const absorbed = Math.min(target.shield, left);
  target.shield -= absorbed; left -= absorbed;
  target.hp -= left;
  if (target.reflect > 0 && left > 0) {
    const back = target.reflect;
    target.reflect = 0;
    return { dealt: left, absorbed, reflect: back };
  }
  return { dealt: left, absorbed, reflect: 0 };
}

function checkOver(state) {
  if (state.rival.hp <= 0 && state.player.hp > 0) { state.over = true; state.winner = 'player'; }
  else if (state.player.hp <= 0) { state.over = true; state.winner = 'rival'; }
  if (state.over) log(state, state.winner === 'player'
    ? 'King Vesskar\'s lantern gutters out. The Ember Court is yours.'
    : 'Your lantern drowns in ash. King Vesskar keeps the court.');
  return state.over;
}

// Play hand[index] for `side` ('player' | 'rival'). Returns an event list the
// UI animates; the engine itself is instant and synchronous.
export function playCard(state, side, index) {
  const me = state[side];
  const foe = side === 'player' ? state.rival : state.player;
  const card = me.hand[index];
  if (!card || state.over || card.cost > me.energy) return null;
  me.hand.splice(index, 1);
  me.energy -= card.cost;
  me.discard.push(card);
  state.lastPlayed = { side, card };
  const events = [{ type: 'play', side, card }];
  const suitCount = (me.suitsThisTurn[card.suit] = (me.suitsThisTurn[card.suit] || 0) + 1);

  const hit = (amount, label) => {
    const r = damage(state, foe, amount, me.name);
    events.push({ type: 'damage', side: side === 'player' ? 'rival' : 'player', amount: r.dealt, absorbed: r.absorbed, label });
    log(state, `${me.name}: ${label} for ${r.dealt}${r.absorbed ? ` (${r.absorbed} blocked)` : ''}.`);
    if (r.reflect > 0) {
      const rr = damage(state, me, r.reflect, foe.name);
      events.push({ type: 'damage', side, amount: rr.dealt, absorbed: rr.absorbed, label: 'Thorn reflect' });
      log(state, `Thorns bite back for ${rr.dealt}.`);
    }
  };

  if (card.kind === 'attack') {
    // Escalation: the Ashen King hits harder as rounds pass and when enraged.
    let bonus = 0;
    if (side === 'rival') bonus = (state.round >= 8 ? 1 : 0) + (me.hp <= 12 ? 1 : 0);
    hit(card.amount + bonus, card.name);
  } else if (card.kind === 'block') {
    me.shield += card.amount;
    events.push({ type: 'shield', side, amount: card.amount });
    log(state, `${me.name}: ${card.name}, +${card.amount} shield.`);
  } else if (card.kind === 'heal') {
    const healed = Math.min(card.amount, me.maxHp - me.hp);
    me.hp += healed;
    events.push({ type: 'heal', side, amount: healed });
    log(state, `${me.name}: ${card.name}, heal ${healed}.`);
  } else if (card.kind === 'draw') {
    drawCards(state, me, card.amount);
    events.push({ type: 'draw', side, amount: card.amount });
    log(state, `${me.name}: ${card.name}, draw ${card.amount}.`);
  } else if (card.kind === 'energy') {
    me.energy += card.amount;
    events.push({ type: 'energy', side, amount: card.amount });
    log(state, `${me.name}: ${card.name}, +${card.amount} energy.`);
  }

  // Court Combo: third card of one suit in a single turn ignites.
  if (suitCount === 3 && !checkOver(state)) {
    me.combos++;
    const suit = SUITS[card.suit];
    state.comboBanner = { side, suit: card.suit, text: suit.combo };
    events.push({ type: 'combo', side, suit: card.suit, text: suit.combo });
    log(state, `${suit.name.toUpperCase()} COURT COMBO — ${suit.combo}.`);
    if (card.suit === 'ember') hit(7, 'Ember Court');
    else if (card.suit === 'tide') { me.hp = Math.min(me.maxHp, me.hp + 6); me.shield += 6; events.push({ type: 'heal', side, amount: 6 }); }
    else if (card.suit === 'thorn') { me.shield += 5; me.reflect += 4; events.push({ type: 'shield', side, amount: 5 }); }
    else if (card.suit === 'star') { drawCards(state, me, 2); me.energy += 1; events.push({ type: 'draw', side, amount: 2 }); }
  }
  checkOver(state);
  return events;
}

export function endTurn(state, side) {
  if (state.over) return;
  const me = state[side];
  drawCards(state, me, 2);
  if (side === 'player') {
    state.turn = 'rival';
    startTurn(state, state.rival);
  } else {
    state.round++;
    state.turn = 'player';
    startTurn(state, state.player);
    if (state.round % 3 === 1 && state.round > 1)
      log(state, `Round ${state.round}: the Ashen King burns hotter.`);
  }
}

// Rival AI: greedily plays its best affordable card, favouring lethal,
// finishing a suit combo, and healing when hurt. Deterministic given state.
export function aiChoose(state, side = 'rival') {
  const me = state[side];
  const foe = side === 'player' ? state.rival : state.player;
  let best = -1, bestScore = -Infinity;
  me.hand.forEach((card, i) => {
    if (card.cost > me.energy) return;
    let s = card.amount * 2 - card.cost;
    if (card.kind === 'attack') s += 4 + (card.amount >= foe.hp + foe.shield ? 100 : 0);
    if (card.kind === 'heal') s = me.hp < me.maxHp - 4 ? card.amount * 2.2 : -5;
    if (card.kind === 'block') s = me.hp < 20 ? card.amount * 1.8 : card.amount;
    if (card.kind === 'draw') s = 7;
    if (card.kind === 'energy') s = me.hand.length > 3 ? 8 : 2;
    const suitN = me.suitsThisTurn[card.suit] || 0;
    if (suitN === 2) s += 18;       // complete the Court Combo
    else if (suitN === 1) s += 4;   // build toward it
    if (card.cost === 0) s += 3;    // free cards first, they feed combos
    if (s > bestScore) { bestScore = s; best = i; }
  });
  return best;
}

// Play a whole AI turn instantly (used by tests; UI animates card by card).
export function aiTurn(state, side = 'rival') {
  let guard = 0;
  while (!state.over && guard++ < 20) {
    const i = aiChoose(state, side);
    if (i < 0) break;
    playCard(state, side, i);
  }
  if (!state.over) endTurn(state, side);
}
