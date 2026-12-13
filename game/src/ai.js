// Enemy planning. Each foe scores every tile it can reach by the best
// attack it could make from there (expected damage, kill bonus, focus on
// the wounded, prefer cover and high ground, fear flooded tiles and the
// Breakwater's shove), then walks the chosen path. The same plan drives
// the intent telegraph the player sees on hover, so the AI never cheats
// invisibly: what it shows is what it does.
import { alive, combatPreview, flooded, isDeep, reachable, terrainAt, targetsFrom, tileInfo } from './world.js';
import { BOARD } from './config.js';
import { manhattan } from './random.js';

export function planFoe(state, foe) {
  const reach = reachable(state, foe);
  let best = null;
  for (const tile of reach.values()) {
    let score = -tile.cost * 0.15;
    const info = tileInfo(state, tile.x, tile.y);
    if (info.high) score += 2.5;
    if (info.code === 'r') score += 2;
    if (flooded(state, tile.x, tile.y)) score -= 4; // the tide will take this tile
    // Stay out of shove-into-water geometry when a dry alternative exists.
    const targets = targetsFrom(state, foe, tile.x, tile.y);
    let target = null;
    for (const t of targets) {
      const p = combatPreview(state, foe, t, tile.x, tile.y);
      let s = (p.hit / 100) * p.dmg * 2;
      if (p.lethal) s += 14;
      s += (1 - t.hp / t.maxHp) * 5;          // finish the wounded
      if (t.kind === 'tidecaller') s += 3;    // hunt the mender
      if (t.kind === 'signalist') s += 2;
      s -= (p.counterHit / 100) * p.counterDmg * 1.1;
      if (!target || s > target.score) target = { unit: t, score: s, preview: p };
    }
    if (target) score += target.score;
    else {
      // No attack from here: close real path distance (around channels and
      // pilings) to the nearest opponent, not straight-line distance —
      // otherwise foes camp on the wrong shore forever.
      score -= pathDistance(state, foe, tile) * 1.4;
    }
    if (!best || score > best.score) best = { tile, target: target ? target.unit : null, score };
  }
  return best;
}

// One-line intent shown when the player hovers a foe.
export function foeIntent(state, foe) {
  const plan = planFoe(state, foe);
  if (!plan) return 'Waits.';
  if (plan.target) return `Intends: strike ${plan.target.name}.`;
  return 'Intends: advance on the keepers.';
}

// BFS distance from a tile to the nearest opponent over passable ground.
function pathDistance(state, unit, from) {
  const targets = new Set(alive(state, unit.side === 'player' ? 'foe' : 'player')
    .map((u) => u.y * BOARD.cols + u.x));
  const seen = new Map([[from.y * BOARD.cols + from.x, 0]]);
  const queue = [[from.x, from.y]];
  while (queue.length) {
    const [x, y] = queue.shift();
    const d = seen.get(y * BOARD.cols + x);
    if (targets.has(y * BOARD.cols + x)) return d;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = ny * BOARD.cols + nx;
      if (nx < 0 || ny < 0 || nx >= BOARD.cols || ny >= BOARD.rows || seen.has(k)) continue;
      if (terrainAt(state, nx, ny) === 'o') continue;
      if (isDeep(state, nx, ny) && !unit.flies) continue;
      seen.set(k, d + 1); queue.push([nx, ny]);
    }
  }
  return 30;
}
