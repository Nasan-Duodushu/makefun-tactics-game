// Screenshot staging (?shot=start|play|end&seed=N): poses real game states
// in the real renderer — a mid-battle decision with move overlay and damage
// preview, the title, and the victory screen. Nothing is composited.
import { alive, unitAt } from './world.js';

export function stageShot(kind, game) {
  if (kind === 'start') { game.screen = 'title'; return; }
  game.startBattle(0);
  const s = game.state;
  // Mid-battle: round 2, tide rising, both sides bloodied, one foe marked.
  s.round = 3;
  const byKind = (k) => s.units.find((u) => u.kind === k);
  const sig = byKind('signalist');
  sig.x = 3; sig.y = 1; sig.px = 3; sig.py = 1; // on the beacon stair: range 4
  const bw = byKind('breakwater'); bw.x = 4; bw.y = 3; bw.px = 4; bw.py = 3; bw.hp = 21;
  const gw = byKind('gullwing'); gw.x = 6; gw.y = 5; gw.px = 6; gw.py = 5; gw.hp = 14;
  const tc = byKind('tidecaller'); tc.x = 2; tc.y = 5; tc.px = 2; tc.py = 5;
  const foes = alive(s, 'foe');
  foes[0].x = 5; foes[0].y = 2; foes[0].px = 5; foes[0].py = 2; foes[0].hp = 9; foes[0].mark = 2;
  foes[1].x = 8; foes[1].y = 4; foes[1].px = 8; foes[1].py = 4; foes[1].hp = 12;
  foes[2].x = 8; foes[2].y = 3; foes[2].px = 8; foes[2].py = 3;
  // Sera to act, cursor on the marked husk so the preview panel shows.
  s.order = [sig.id, ...s.order.filter((id) => id !== sig.id)];
  s.turnIdx = 0; s.activeId = sig.id; s.phase = 'player';
  game.ui.mode = 'move'; game.ui.moved = false;
  game.ui.hover = { x: foes[0].x, y: foes[0].y };
  s.log = [
    'Sera marks the Salt Husk — allies deal +3 dmg.',
    'Maren shoves a husk toward the channel.',
    'Round 3. Tide rising — low stone floods at high tide.',
    'The Lower Gate — defeat every husk.',
  ];
  if (kind === 'end') {
    s.round = 6; s.kills = 6; s.damageDealt = 74; s.over = 'win';
    for (const f of foes) f.dead = true;
    game.ui.hover = null;
  }
  void unitAt;
}
