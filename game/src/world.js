// Battle state and rules: terrain, tide flooding, movement reach,
// combat preview maths, pushes into deep water, and win/lose checks.
// Pure logic — no drawing, no input — so the AI and the UI share one truth.
import { BOARD, CLASSES, FOES, MAPS, NAMES, TERRAIN } from './config.js';
import { clamp, makeRng, manhattan } from './random.js';

let uid = 1;
function makeUnit(kind, side, x, y) {
  const base = side === 'player' ? CLASSES[kind] : FOES[kind];
  return {
    id: uid++, kind, side, x, y, px: x, py: y,
    name: side === 'player' ? NAMES[kind] : base.name,
    hp: base.hp, maxHp: base.hp, move: base.move, range: base.range,
    dmg: base.dmg, hit: base.hit, speed: base.speed,
    colour: base.colour, dark: base.dark, weapon: base.weapon,
    flies: !!base.flies, acted: false, moved: false, mark: 0, flash: 0, dead: false,
  };
}

export function newBattle(mapIndex, seed) {
  uid = 1;
  const map = MAPS[mapIndex];
  const kinds = ['breakwater', 'gullwing', 'signalist', 'tidecaller'];
  const units = kinds.map((k, i) => makeUnit(k, 'player', map.squad[i][0], map.squad[i][1]));
  for (const [kind, x, y] of map.foes) units.push(makeUnit(kind, 'foe', x, y));
  const state = {
    mapIndex, map, seed, rng: makeRng(seed), units,
    round: 1, phase: 'player', order: [], turnIdx: 0, activeId: null,
    selected: null, mode: 'move', hover: null, log: [], fx: [], floaters: [],
    bellHeld: 0, over: null, shake: 0, time: 0, kills: 0, damageDealt: 0,
  };
  startRound(state);
  log(state, `${map.title} — ${map.objective}`);
  log(state, `Tide ${tideName(tideLevel(state))}. Watch the low stones.`);
  return state;
}

export function log(state, text) {
  state.log.unshift(text);
  if (state.log.length > 7) state.log.pop();
}

export const tideLevel = (state) => state.map.tide[(state.round - 1) % state.map.tide.length];
export const nextTide = (state) => state.map.tide[state.round % state.map.tide.length];
export const tideName = (lv) => ['low', 'rising', 'HIGH'][lv];

export function terrainAt(state, x, y) {
  if (x < 0 || y < 0 || x >= BOARD.cols || y >= BOARD.rows) return null;
  return state.map.rows[y][x];
}

// A tile floods when the tide reaches its sill. Flooded stone is shallow
// (slow, no defence); flooded wash becomes deep channel (impassable,
// and lethal to be shoved into at high tide).
export function flooded(state, x, y) {
  const t = terrainAt(state, x, y);
  const lv = tideLevel(state);
  if (t === ',') return lv >= 1;
  if (t === '.') return lv >= 2;
  return false;
}
export function isDeep(state, x, y) {
  const t = terrainAt(state, x, y);
  if (t === '~') return true;
  if (t === ',' && tideLevel(state) >= 2) return true;
  return false;
}
export function tileInfo(state, x, y) {
  const t = terrainAt(state, x, y);
  if (!t) return null;
  if (isDeep(state, x, y) && t !== '~') return { name: 'Flooded wash — deep!', cost: 99, def: 0, high: false, code: '~' };
  if (flooded(state, x, y)) return { name: 'Flooded stone', cost: 2, def: 0, high: false, code: ',' };
  return { ...TERRAIN[t], code: t };
}

export const unitAt = (state, x, y) => state.units.find((u) => !u.dead && u.x === x && u.y === y) || null;
export const alive = (state, side) => state.units.filter((u) => !u.dead && u.side === side);

function passable(state, unit, x, y, ignoreUnits) {
  const info = tileInfo(state, x, y);
  if (!info) return false;
  if (info.code === 'o') return false;
  if (isDeep(state, x, y) && !unit.flies) return false;
  const occ = unitAt(state, x, y);
  if (occ && occ.id !== unit.id && !ignoreUnits) return occ.side === unit.side; // may pass allies, not stop
  return true;
}
function stepCost(state, unit, x, y) {
  if (unit.flies) return 1;
  return tileInfo(state, x, y).cost;
}

// Dijkstra reach: every tile the unit can end on, with its cheapest path.
export function reachable(state, unit, budget = unit.move) {
  const key = (x, y) => y * BOARD.cols + x;
  const dist = new Map([[key(unit.x, unit.y), 0]]);
  const prev = new Map();
  const queue = [[0, unit.x, unit.y]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, x, y] = queue.shift();
    if (d > dist.get(key(x, y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!passable(state, unit, nx, ny)) continue;
      const nd = d + stepCost(state, unit, nx, ny);
      if (nd > budget) continue;
      if (nd < (dist.get(key(nx, ny)) ?? 99)) {
        dist.set(key(nx, ny), nd);
        prev.set(key(nx, ny), [x, y]);
        queue.push([nd, nx, ny]);
      }
    }
  }
  const out = new Map();
  for (const [k, d] of dist) {
    const x = k % BOARD.cols, y = Math.floor(k / BOARD.cols);
    const occ = unitAt(state, x, y);
    if (occ && occ.id !== unit.id) continue; // cannot stop on anyone
    const path = [];
    let cur = [x, y];
    while (cur) { path.unshift(cur); cur = prev.get(key(cur[0], cur[1])); }
    out.set(k, { x, y, cost: d, path });
  }
  return out;
}

// Attack range from a tile: high ground stretches ranged weapons by 1.
export function rangeFrom(state, unit, x, y) {
  const info = tileInfo(state, x, y);
  return unit.range + (info && info.high && unit.range > 1 ? 1 : 0);
}
export function targetsFrom(state, unit, x, y) {
  const r = rangeFrom(state, unit, x, y);
  return alive(state, unit.side === 'player' ? 'foe' : 'player')
    .filter((t) => manhattan({ x, y }, t) <= r && manhattan({ x, y }, t) >= 1);
}

// The preview the player sees before committing — and the exact maths the
// attack resolves with. Every modifier is named so a miss is explainable.
export function combatPreview(state, attacker, defender, fromX = attacker.x, fromY = attacker.y) {
  const aTile = tileInfo(state, fromX, fromY);
  const dTile = tileInfo(state, defender.x, defender.y);
  const notes = [];
  let hit = attacker.hit;
  let dmg = attacker.dmg;
  if (aTile.high && !dTile.high) { hit += 10; dmg += 2; notes.push('high ground +10 hit, +2 dmg'); }
  if (dTile.high && !aTile.high) { hit -= 10; notes.push('shooting uphill −10 hit'); }
  if (dTile.code === 'r') { hit -= 15; dmg -= 1; notes.push('reed cover −15 hit'); }
  if (dTile.def && dTile.code !== 'r') { dmg -= dTile.def; notes.push(`${dTile.name.toLowerCase()} −${dTile.def} dmg`); }
  // Flanking: an ally of the attacker adjacent to the defender, opposite-ish.
  const flank = alive(state, attacker.side).some((u) =>
    u.id !== attacker.id && manhattan(u, defender) === 1);
  if (flank && attacker.range === 1) { hit += 10; dmg += 2; notes.push('flanked +10 hit, +2 dmg'); }
  if (defender.mark > 0 && attacker.side === 'player') { dmg += 3; notes.push('lantern mark +3 dmg'); }
  if (flooded(state, defender.x, defender.y)) { hit += 10; notes.push('standing in flood +10 hit'); }
  hit = clamp(hit, 5, 100);
  dmg = Math.max(1, dmg);
  // Counterattack if the defender survives and can reach back.
  const canCounter = manhattan(defender, { x: fromX, y: fromY }) <= rangeFrom(state, defender, defender.x, defender.y);
  return {
    hit, dmg, notes, canCounter,
    counterHit: canCounter ? clamp(defender.hit - 10, 5, 100) : 0,
    counterDmg: canCounter ? Math.max(1, Math.round(defender.dmg * 0.7)) : 0,
    lethal: dmg >= defender.hp,
  };
}

export function startRound(state) {
  for (const u of state.units) { u.acted = false; u.moved = false; if (u.mark > 0) u.mark--; }
  // Initiative order is the turn order shown across the top of the board.
  state.order = state.units.filter((u) => !u.dead)
    .sort((a, b) => b.speed - a.speed || a.id - b.id).map((u) => u.id);
  state.turnIdx = 0;
  advance(state);
}

export function activeUnit(state) {
  return state.units.find((u) => u.id === state.activeId) || null;
}

// Move to the next living unit in initiative order; wrap into a new round.
export function advance(state) {
  while (state.turnIdx < state.order.length) {
    const u = state.units.find((x) => x.id === state.order[state.turnIdx]);
    if (u && !u.dead && !u.acted) {
      state.activeId = u.id;
      state.phase = u.side;
      state.mode = 'move';
      state.selected = u.side === 'player' ? u.id : null;
      return u;
    }
    state.turnIdx++;
  }
  // Round end: the bell objective and the tide both resolve here.
  if (state.map.id === 'bell') {
    const gate = gateTile(state);
    const holder = gate && unitAt(state, gate.x, gate.y);
    if (holder && holder.side === 'player') {
      state.bellHeld++;
      log(state, `The bell tolls (${state.bellHeld}/3). Keep holding the gate.`);
      if (state.bellHeld >= 3) { state.over = 'win'; return null; }
    }
  }
  state.round++;
  const lv = tideLevel(state);
  log(state, `Round ${state.round}. Tide ${tideName(lv)}${lv === 2 ? ' — low stone is under water!' : ''}`);
  // Anyone caught standing in newly-deep water is swept: damage + washed
  // to the nearest dry tile. The tide is a weapon for both sides.
  for (const u of state.units) {
    if (!u.dead && !u.flies && isDeep(state, u.x, u.y)) {
      hurt(state, u, 5, 'swept by the tide');
      const dry = nearestDry(state, u);
      if (dry) { u.x = dry.x; u.y = dry.y; }
    }
  }
  if (checkEnd(state)) return null;
  startRound(state);
  return activeUnit(state);
}

export function gateTile(state) {
  for (let y = 0; y < BOARD.rows; y++)
    for (let x = 0; x < BOARD.cols; x++)
      if (state.map.rows[y][x] === '*') return { x, y };
  return null;
}

function nearestDry(state, unit) {
  let best = null, bestD = 99;
  for (let y = 0; y < BOARD.rows; y++) for (let x = 0; x < BOARD.cols; x++) {
    if (isDeep(state, x, y) || terrainAt(state, x, y) === 'o' || unitAt(state, x, y)) continue;
    const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
    if (d < bestD) { bestD = d; best = { x, y }; }
  }
  return best;
}

export function hurt(state, unit, amount, why) {
  unit.hp -= amount;
  unit.flash = 1;
  state.floaters.push({ x: unit.x, y: unit.y, text: `-${amount}`, colour: '#ff6b6b', t: 0 });
  if (unit.hp <= 0 && !unit.dead) {
    unit.dead = true; unit.hp = 0;
    if (unit.side === 'foe') state.kills++;
    log(state, `${unit.name} ${why === 'swept by the tide' ? 'is taken by the sea' : 'falls'}.`);
    burst(state, unit.x, unit.y, unit.colour, 22);
  }
}

export function burst(state, x, y, colour, n = 12) {
  for (let i = 0; i < n; i++) {
    const a = state.rng.next() * Math.PI * 2, sp = 0.4 + state.rng.next() * 1.6;
    state.fx.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.6, t: 0, life: 0.5 + state.rng.next() * 0.5, colour });
  }
}

// Resolve one attack with its preview maths. Returns a report for the log.
export function resolveAttack(state, attacker, defender) {
  const p = combatPreview(state, attacker, defender);
  const report = { hit: false, dmg: 0, counter: null, preview: p };
  burst(state, defender.x, defender.y, '#ffd166', 8);
  if (state.rng.chance(p.hit)) {
    report.hit = true; report.dmg = p.dmg;
    if (attacker.side === 'player') state.damageDealt += p.dmg;
    hurt(state, defender, p.dmg, 'struck');
    log(state, `${attacker.name} hits ${defender.name} for ${p.dmg}${p.lethal ? ' — down!' : ''}`);
  } else {
    state.floaters.push({ x: defender.x, y: defender.y, text: 'MISS', colour: '#cfe3ff', t: 0 });
    log(state, `${attacker.name} misses ${defender.name} (${p.hit}%${p.notes.length ? '; ' + p.notes[0] : ''}).`);
  }
  if (!defender.dead && p.canCounter) {
    if (state.rng.chance(p.counterHit)) {
      report.counter = p.counterDmg;
      hurt(state, attacker, p.counterDmg, 'countered');
      log(state, `${defender.name} counters for ${p.counterDmg}.`);
    } else {
      state.floaters.push({ x: attacker.x, y: attacker.y, text: 'MISS', colour: '#cfe3ff', t: 0 });
      log(state, `${defender.name}'s counter misses.`);
    }
  }
  checkEnd(state);
  return report;
}

// Shove / Surge: push the target one tile away from the pusher. Deep water
// is the payoff — heavy damage and no counterattack, the signature combo.
export function pushUnit(state, pusher, target) {
  const dx = Math.sign(target.x - pusher.x), dy = Math.sign(target.y - pusher.y);
  const nx = target.x + dx, ny = target.y + dy;
  if (nx < 0 || ny < 0 || nx >= BOARD.cols || ny >= BOARD.rows) {
    hurt(state, target, 4, 'slammed'); log(state, `${target.name} is slammed into the harbour wall for 4.`);
    return 'wall';
  }
  if (isDeep(state, nx, ny) && !target.flies) {
    target.x = nx; target.y = ny;
    hurt(state, target, 6, 'drowned');
    burst(state, nx, ny, '#7fd4ff', 26);
    log(state, `${pusher.name} shoves ${target.name} into deep water — 6 dmg!`);
    if (!target.dead) { const dry = nearestDry(state, target); if (dry) { target.x = dry.x; target.y = dry.y; } }
    checkEnd(state);
    return 'deep';
  }
  if (terrainAt(state, nx, ny) === 'o' || unitAt(state, nx, ny)) {
    hurt(state, target, 3, 'slammed'); log(state, `${target.name} crashes into an obstacle for 3.`);
    return 'blocked';
  }
  target.x = nx; target.y = ny;
  log(state, `${pusher.name} shoves ${target.name} back.`);
  return 'moved';
}

export function checkEnd(state) {
  if (state.over) return state.over;
  if (alive(state, 'foe').length === 0) state.over = 'win';
  else if (alive(state, 'player').length === 0) state.over = 'lose';
  return state.over;
}

export function endActivation(state, unit) {
  unit.acted = true;
  state.turnIdx++;
  if (!checkEnd(state)) advance(state);
}
