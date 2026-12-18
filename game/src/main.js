// EMBER COURT UI: DOM table over the pure engine in engine.js.
// Animates every engine event (played card, damage, combo, heal) and drives
// the rival AI one card at a time so the player can read his whole turn.
import { SUITS, newDuel, playCard, endTurn, aiChoose, buildDeck, seededRng } from './engine.js';

const $ = (id) => document.getElementById(id);
const KIND_LABEL = { attack: 'Strike', block: 'Guard', heal: 'Mend', draw: 'Draw', energy: 'Energy' };
const KIND_ICON = { attack: '⚔', block: '⛨', heal: '✚', draw: '▤', energy: '✦' };

let state = null;
let busy = false;          // true while the rival is taking his turn
let lastPlayed = { player: null, rival: null };
let seed = (Date.now() % 100000) + 1;

// ---------- tiny WebAudio synth, no files ----------
let audioCtx = null;
function tone(freq, dur = 0.12, type = 'triangle', gain = 0.06, slide = 0) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), audioCtx.currentTime + dur);
    g.gain.setValueAtTime(gain, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
    o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + dur);
  } catch (e) { /* sound is optional */ }
}
const sfx = {
  play: () => tone(520, 0.09, 'triangle', 0.05, 240),
  hit: () => tone(160, 0.18, 'sawtooth', 0.07, -90),
  shield: () => tone(330, 0.14, 'sine', 0.06, 120),
  heal: () => { tone(660, 0.16, 'sine', 0.05); setTimeout(() => tone(880, 0.2, 'sine', 0.05), 90); },
  combo: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.07), i * 85)),
  win: () => [392, 523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.34, 'triangle', 0.08), i * 130)),
  loss: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.36, 'sine', 0.07), i * 160)),
};

// ---------- card faces ----------
function cardEl(card, { small = false, keyHint = null, affordable = true } = {}) {
  const suit = SUITS[card.suit];
  const el = document.createElement('div');
  el.className = 'card' + (small ? ' small' : '') + (affordable ? '' : ' unaffordable');
  el.style.setProperty('--c', suit.color);
  el.title = `${card.name} — ${suit.name} suit, cost ${card.cost}: ${KIND_LABEL[card.kind]} ${card.amount}`;
  el.innerHTML =
    `<div class="cost">${card.cost}</div>` +
    `<div class="suitGlyph">${suit.glyph}</div>` +
    `<div class="cname">${card.name}</div>` +
    `<div class="amount">${KIND_ICON[card.kind]} ${card.amount}</div>` +
    `<div class="kind">${KIND_LABEL[card.kind]} · ${suit.name}</div>` +
    `<div class="flavour">${card.flavour}</div>` +
    (keyHint ? `<div class="keyHint">${keyHint}</div>` : '');
  return el;
}

function sampleCards() {
  const deck = buildDeck(seededRng(7));
  const pick = (name) => deck.find((c) => c.name === name);
  return ['Pyre Decree', 'Moonwell', 'Hedge Knight', 'Falling Crown', 'Emberbrand'].map(pick);
}

// ---------- rendering ----------
function render() {
  const p = state.player, r = state.rival;
  $('roundNum').textContent = state.round;
  $('turnLabel').textContent = state.over ? 'Duel over' : busy ? 'King Vesskar is playing…' : 'Your turn — play cards, then End Turn';
  $('rivalHpFill').style.width = Math.max(0, (r.hp / r.maxHp) * 100) + '%';
  $('playerHpFill').style.width = Math.max(0, (p.hp / p.maxHp) * 100) + '%';
  $('rivalHpText').textContent = `♥ ${Math.max(0, r.hp)} / ${r.maxHp}`;
  $('playerHpText').textContent = `♥ ${Math.max(0, p.hp)} / ${p.maxHp}`;
  $('rivalShield').textContent = r.shield > 0 ? `⛨ Shield ${r.shield}` : '';
  $('playerShield').textContent = p.shield > 0 ? `⛨ Shield ${p.shield}` : '';
  $('rivalDeck').textContent = r.deck.length;
  $('playerDeck').textContent = p.deck.length;
  $('playerDiscard').textContent = p.discard.length;
  $('rivalHand').innerHTML = r.hand.map(() => '<div class="back">♜</div>').join('');

  const hand = $('hand');
  hand.innerHTML = '';
  p.hand.forEach((card, i) => {
    const el = cardEl(card, { keyHint: i + 1, affordable: !busy && !state.over && card.cost <= p.energy });
    el.addEventListener('click', () => humanPlay(i));
    hand.appendChild(el);
  });

  let orbs = '';
  for (let i = 0; i < p.maxEnergy; i++) orbs += i < p.energy ? '✦' : '<span class="spent">✦</span>';
  if (p.energy > p.maxEnergy) orbs += '✦'.repeat(p.energy - p.maxEnergy);
  $('orbs').innerHTML = orbs + ` <span style="font-size:16px;color:#ffd9a0">${p.energy}</span>`;

  for (const side of ['player', 'rival']) {
    const slot = $(side + 'Played');
    slot.innerHTML = '';
    if (lastPlayed[side]) {
      const el = cardEl(lastPlayed[side], { small: true });
      el.classList.add('flyIn');
      slot.appendChild(el);
    } else {
      slot.innerHTML = `<div class="emptySlot">${side === 'player' ? 'your played card lands here' : 'his played card lands here'}</div>`;
    }
  }

  $('chain').innerHTML = '<span style="letter-spacing:1px">SUIT CHAIN</span>' + Object.entries(SUITS).map(([k, su]) => {
    const n = Math.min(3, p.suitsThisTurn[k] || 0);
    return `<span class="chip"><b style="color:${su.color}">${su.glyph}</b> ${'●'.repeat(n)}${'○'.repeat(3 - n)}</span>`;
  }).join('');
  $('log').innerHTML = state.log.slice(-9).map((m) =>
    `<div class="${m.includes('COMBO') ? 'combo' : ''}">${m}</div>`).join('');
  $('endTurn').disabled = busy || state.over;
}

function floater(side, text, color) {
  const anchor = $(side + 'Portrait').getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'floater';
  el.textContent = text;
  el.style.color = color;
  el.style.left = (anchor.left + anchor.width / 2 - 30) + 'px';
  el.style.top = (anchor.top - 6) + 'px';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1300);
}

function showCombo(text) {
  const b = $('comboBanner');
  b.textContent = '✦ ' + text + ' ✦';
  b.classList.remove('show');
  void b.offsetWidth; // restart the pop animation
  b.classList.add('show');
  clearTimeout(showCombo._t);
  showCombo._t = setTimeout(() => b.classList.remove('show'), 2600);
}

function applyEvents(events) {
  for (const ev of events || []) {
    if (ev.type === 'play') { lastPlayed[ev.side] = ev.card; sfx.play(); }
    if (ev.type === 'damage' && ev.amount > 0) {
      floater(ev.side, '−' + ev.amount, '#ff6a4d'); sfx.hit();
      const port = $(ev.side + 'Portrait');
      port.classList.remove('shake'); void port.offsetWidth; port.classList.add('shake');
    }
    if (ev.type === 'damage' && ev.amount === 0 && ev.absorbed > 0) floater(ev.side, 'blocked', '#9adcff');
    if (ev.type === 'heal' && ev.amount > 0) { floater(ev.side, '+' + ev.amount + ' ♥', '#5ee88a'); sfx.heal(); }
    if (ev.type === 'shield') { floater(ev.side, '⛨ +' + ev.amount, '#9adcff'); sfx.shield(); }
    if (ev.type === 'combo') { showCombo(ev.text); sfx.combo(); }
  }
}

// ---------- turn flow ----------
function humanPlay(i) {
  if (busy || state.over || state.turn !== 'player') return;
  const events = playCard(state, 'player', i);
  if (!events) { tone(140, 0.1, 'square', 0.04); return; }
  applyEvents(events);
  render();
  if (state.over) showEnd();
}

async function rivalTurn() {
  busy = true; render();
  await wait(650);
  let guard = 0;
  while (!state.over && guard++ < 20) {
    const i = aiChoose(state, 'rival');
    if (i < 0) break;
    applyEvents(playCard(state, 'rival', i));
    render();
    await wait(880);
  }
  if (!state.over) endTurn(state, 'rival');
  busy = false;
  render();
  if (state.over) showEnd();
}

const wait = (ms) => new Promise((res) => setTimeout(res, ms));

function showEnd() {
  const won = state.winner === 'player';
  $('endTitle').textContent = won ? 'VICTORY' : 'DEFEAT';
  $('endTitle').style.color = won ? '#ffd23c' : '#ff6a4d';
  $('endSub').textContent = won
    ? '— King Vesskar\'s lantern gutters out. The Ember Court is yours. —'
    : '— Your lantern drowns in ash. King Vesskar keeps the court. —';
  $('endStats').innerHTML =
    `Rounds fought: <b>${state.round}</b> &nbsp;·&nbsp; Your Court Combos: <b>${state.player.combos}</b>` +
    ` &nbsp;·&nbsp; Final life — You <b>${Math.max(0, state.player.hp)} ♥</b> vs King <b>${Math.max(0, state.rival.hp)} ♥</b>`;
  const fan = $('endFan'); fan.innerHTML = '';
  sampleCards().forEach((c) => fan.appendChild(cardEl(c)));
  $('endOverlay').classList.add('show');
  won ? sfx.win() : sfx.loss();
}

function startDuel(newSeed) {
  state = newDuel(newSeed ?? seed);
  busy = false;
  lastPlayed = { player: null, rival: null };
  $('titleOverlay').classList.remove('show');
  $('endOverlay').classList.remove('show');
  $('comboBanner').classList.remove('show');
  render();
}

// ---------- wiring ----------
$('startBtn').addEventListener('click', () => { tone(660, 0.15); startDuel(); });
$('againBtn').addEventListener('click', () => startDuel(++seed));
$('newDuel').addEventListener('click', () => startDuel(++seed));
$('endTurn').addEventListener('click', () => {
  if (busy || state.over || state.turn !== 'player') return;
  endTurn(state, 'player');
  render();
  rivalTurn();
});
document.addEventListener('keydown', (e) => {
  if ($('titleOverlay').classList.contains('show')) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startDuel(); }
    return;
  }
  if (e.key >= '1' && e.key <= '8') humanPlay(Number(e.key) - 1);
  else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('endTurn').click(); }
  else if (e.key === 'r' || e.key === 'R') startDuel(++seed);
});

// ---------- title + screenshot scenes (?shot=title|play|win|loss) ----------
function buildTitle() {
  const fan = $('titleFan'); fan.innerHTML = '';
  sampleCards().forEach((c) => fan.appendChild(cardEl(c)));
  $('suitLegend').innerHTML = Object.values(SUITS).map((s) =>
    `<span><b style="color:${s.color}">${s.glyph} ${s.name}</b> — ${s.combo.split(': ')[1]}</span>`).join('');
}

function shotScene(kind) {
  // Real engine state, arranged mid-duel so every screenshot is the game itself.
  state = newDuel(42);
  const deck = buildDeck(seededRng(99));
  const pick = (name) => deck.find((c) => c.name === name);
  if (kind === 'play') {
    state.round = 4;
    state.player.hp = 31; state.player.shield = 9; state.player.energy = 2; state.player.maxEnergy = 4;
    state.rival.hp = 24; state.rival.shield = 6;
    state.player.hand = ['Pyre Decree', 'Tidewall', 'Star Chart', 'Vine Snare', 'Kindling'].map(pick);
    state.rival.hand = state.rival.hand.slice(0, 5);
    state.player.combos = 1;
    state.player.suitsThisTurn = { ember: 3, tide: 1 };
    lastPlayed = { player: pick('Emberbrand'), rival: pick('Gallows Oak') };
    state.log = [
      'Round 4: the court burns brighter. Energy is now 4.',
      'King Vesskar: Gallows Oak for 5 (6 blocked).',
      'You: Cinder Jab for 5.',
      'You: Lantern Lash for 4.',
      'EMBER COURT COMBO — Ember Court: +7 damage.',
      'You: Emberbrand for 8. King Vesskar at 24 ♥.',
    ];
    render();
    showCombo('EMBER COURT COMBO — +7 damage');
    clearTimeout(showCombo._t); // keep the banner up for the screenshot
  } else if (kind === 'win' || kind === 'loss') {
    state.round = kind === 'win' ? 7 : 9;
    state.player.combos = kind === 'win' ? 3 : 1;
    state.player.hp = kind === 'win' ? 18 : 0;
    state.rival.hp = kind === 'win' ? 0 : 14;
    state.over = true;
    state.winner = kind === 'win' ? 'player' : 'rival';
    lastPlayed = { player: pick('Falling Crown'), rival: pick('Pyre Decree') };
    render();
    showEnd();
  }
  document.body.classList.add('shot-ready');
}

const shot = new URLSearchParams(location.search).get('shot');
buildTitle();
state = newDuel(seed);
render();
if (shot === 'title') {
  $('titleOverlay').classList.add('show');
  document.body.classList.add('shot-ready');
} else if (shot) {
  shotScene(shot);
} else {
  $('titleOverlay').classList.add('show');
}
