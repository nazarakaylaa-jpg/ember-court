// Headless AI-vs-AI play-test of the exact engine the browser ships.
// Run: node test/playtest.mjs   (300 seeded duels, deterministic)
import { newDuel, aiTurn } from '../game/src/engine.js';

let wins = { player: 0, rival: 0 }, rounds = 0, combos = 0, unfinished = 0;
for (let seed = 1; seed <= 300; seed++) {
  const s = newDuel(seed);
  let guard = 0;
  while (!s.over && guard++ < 200) {
    aiTurn(s, 'player');
    if (s.over) break;
    aiTurn(s, 'rival');
  }
  if (!s.over) unfinished++; else wins[s.winner]++;
  rounds += s.round;
  combos += s.player.combos + s.rival.combos;
}
console.log(JSON.stringify({
  duels: 300, wins, unfinished,
  avgRounds: +(rounds / 300).toFixed(1),
  avgCourtCombosPerDuel: +(combos / 300).toFixed(2),
}));
if (unfinished > 0 || wins.player === 0 || wins.rival === 0) process.exit(1);
