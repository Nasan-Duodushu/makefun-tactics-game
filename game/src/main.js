// Saltwake Accord — game loop and turn orchestration.
// Initiative order interleaves keepers and husks; the player moves, then
// attacks or uses an ability, with damage previewed before committing.
// Enemy activations animate through the same movement/combat rules.
import { BOARD, CLASSES, MAPS, VIEW } from './config.js';
import {
  activeUnit, alive, burst, checkEnd, combatPreview, endActivation, hurt,
  isDeep, log, newBattle, pushUnit, rangeFrom, reachable, resolveAttack,
  targetsFrom, unitAt,
} from './world.js';
import { planFoe } from './ai.js';
import { drawBattle, drawTitle } from './render.js';
import { attachInput, tileAtPoint } from './input.js';
import { ensureAudio, sfx } from './audio.js';
import { stageShot } from './shots.js';
import { manhattan } from './random.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW.w; canvas.height = VIEW.h;
const status = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);

const game = {
  screen: 'title',
  state: null,
  ui: {
    mouse: { x: -99, y: -99 }, buttons: [], hover: null, mode: 'move',
    moved: false, canUndo: false, preview: null, abilityTargets: [],
    anim: null, mapIndex: 0, noAttack: false,
  },
  undo: null, foeTimer: 0, time: 0,
};

function startBattle(mapIndex) {
  game.state = newBattle(mapIndex, seed + mapIndex * 101);
  game.screen = 'battle';
  resetTurnUi();
  const a = activeUnit(game.state);
  game.ui.hover = a ? { x: a.x, y: a.y } : null;
  status.textContent = `${MAPS[mapIndex].title}. ${MAPS[mapIndex].objective}`;
  maybeFoeTurn();
}
game.startBattle = startBattle;

function resetTurnUi() {
  game.ui.mode = 'move'; game.ui.moved = false; game.ui.canUndo = false;
  game.ui.abilityTargets = []; game.ui.noAttack = false; game.undo = null;
}

function abilityTargets(state, unit) {
  const foes = alive(state, 'foe'), allies = alive(state, 'player');
  switch (unit.kind) {
    case 'breakwater': return foes.filter((f) => manhattan(unit, f) === 1);
    case 'gullwing': return foes.filter((f) => manhattan(unit, f) === 1);
    case 'signalist': return foes.filter((f) => manhattan(unit, f) <= rangeFrom(state, unit, unit.x, unit.y) + 1);
    case 'tidecaller': return [
      ...allies.filter((a) => manhattan(unit, a) <= 3 && a.hp < a.maxHp),
      ...foes.filter((f) => manhattan(unit, f) <= 2),
    ];
    default: return [];
  }
}

function buildPreview() {
  const s = game.state, ui = game.ui;
  ui.preview = null;
  if (!s || game.screen !== 'battle' || !ui.hover || s.over) return;
  const active = activeUnit(s);
  const target = unitAt(s, ui.hover.x, ui.hover.y);
  if (!active || active.side !== 'player' || !target || target.id === active.id) return;
  if (ui.mode === 'ability' && ui.abilityTargets.some((u) => u.id === target.id)) {
    const cls = CLASSES[active.kind];
    let lines = [];
    if (active.kind === 'breakwater' || (active.kind === 'tidecaller' && target.side === 'foe')) {
      const dx = Math.sign(target.x - active.x), dy = Math.sign(target.y - active.y);
      const deep = isDeep(s, target.x + dx, target.y + dy);
      lines = deep
        ? ['Into DEEP WATER: 6 damage, no counter!', 'The tide does the killing.']
        : ['Push 1 tile. Blocked pushes deal 3.'];
    } else if (active.kind === 'signalist') lines = ['Mark for 2 rounds: allies deal +3 dmg.', 'No damage now — set up the kill.'];
    else if (active.kind === 'gullwing') {
      const p = combatPreview(s, active, target);
      lines = [`${p.hit}% to hit for ${p.dmg} dmg`, 'Then move again up to 3 tiles.'];
    } else lines = [`Heal ${target.name} for 10 HP (to ${Math.min(target.maxHp, target.hp + 10)}/${target.maxHp}).`];
    ui.preview = { title: `✦ ${cls.ability} → ${target.name}`, lines, h: 76 };
    return;
  }
  if (target.side === 'foe' && !ui.noAttack &&
      targetsFrom(s, active, active.x, active.y).some((f) => f.id === target.id)) {
    const p = combatPreview(s, active, target);
    const lines = [
      `${active.weapon}: ${p.hit}% to hit · ${p.dmg} dmg${p.lethal ? ' · LETHAL' : ` · leaves ${target.hp - p.dmg} HP`}`,
      ...p.notes.map((n) => '· ' + n),
      p.canCounter && !p.lethal ? `Counter: ${p.counterHit}% for ${p.counterDmg} dmg` : 'No counterattack.',
    ];
    ui.preview = { title: `⚔ ${active.name} → ${target.name} (${target.hp} HP)`, lines, h: 52 + lines.length * 20 };
  }
}

function animatePath(unit, path, done) {
  if (!path || path.length < 2) { unit.px = unit.x; unit.py = unit.y; done && done(); return; }
  game.ui.anim = { unit, path, seg: 0, t: 0, done };
  sfx.move();
}

function finishActivation(unit) {
  if (unit.move !== (CLASSES[unit.kind]?.move ?? unit.move)) unit.move = CLASSES[unit.kind].move;
  resetTurnUi();
  endActivation(game.state, unit);
  const a = activeUnit(game.state);
  if (a && a.side === 'player') game.ui.hover = { x: a.x, y: a.y };
  if (game.state.over) { game.state.over === 'win' ? sfx.win() : sfx.lose(); }
  maybeFoeTurn();
}

function maybeFoeTurn() {
  const s = game.state;
  if (!s || s.over) return;
  const a = activeUnit(s);
  if (a && a.side === 'foe') game.foeTimer = 0.55;
}

function runFoeTurn() {
  const s = game.state, foe = activeUnit(s);
  if (!foe || foe.side !== 'foe' || s.over) return;
  const plan = planFoe(s, foe);
  const path = plan ? plan.tile.path : [[foe.x, foe.y]];
  if (plan) { foe.x = plan.tile.x; foe.y = plan.tile.y; }
  animatePath(foe, path, () => {
    const target = plan && plan.target && !plan.target.dead &&
      targetsFrom(s, foe, foe.x, foe.y).some((t) => t.id === plan.target.id) ? plan.target : null;
    if (target) {
      const r = resolveAttack(s, foe, target);
      r.hit ? sfx.hit() : sfx.miss();
      game.ui.anim = { wait: 0.5, done: () => finishActivation(foe) };
    } else {
      log(s, `${foe.name} advances.`);
      finishActivation(foe);
    }
  });
}

function doAbility(active, target) {
  const s = game.state;
  game.ui.mode = 'move'; game.ui.abilityTargets = [];
  if (active.kind === 'breakwater') {
    const r = pushUnit(s, active, target);
    r === 'deep' ? sfx.splash() : sfx.hit();
    game.ui.anim = { wait: 0.45, done: () => finishActivation(active) };
  } else if (active.kind === 'signalist') {
    target.mark = 2;
    burst(s, target.x, target.y, '#ffd166', 14);
    log(s, `${active.name} marks ${target.name} — allies deal +3 dmg.`);
    sfx.bell();
    game.ui.anim = { wait: 0.4, done: () => finishActivation(active) };
  } else if (active.kind === 'gullwing') {
    const r = resolveAttack(s, active, target);
    r.hit ? sfx.hit() : sfx.miss();
    // Swoop: strike, then a fresh 3-tile move; no second attack.
    active.move = 3; game.ui.moved = false; game.ui.noAttack = true; game.ui.canUndo = false;
    log(s, `${active.name} swoops away — move up to 3, then Wait.`);
    if (checkEnd(s)) finishActivation(active);
  } else if (active.kind === 'tidecaller' && target.side === 'player') {
    target.hp = Math.min(target.maxHp, target.hp + 10);
    target.flash = 1;
    s.floaters.push({ x: target.x, y: target.y, text: '+10', colour: '#7dd87d', t: 0 });
    burst(s, target.x, target.y, '#7dd87d', 14);
    log(s, `${active.name} mends ${target.name} for 10.`);
    sfx.heal();
    game.ui.anim = { wait: 0.4, done: () => finishActivation(active) };
  } else if (active.kind === 'tidecaller') {
    const r = pushUnit(s, active, target);
    r === 'deep' ? sfx.splash() : sfx.hit();
    game.ui.anim = { wait: 0.45, done: () => finishActivation(active) };
  }
}

function clickTile(tile) {
  const s = game.state, ui = game.ui;
  if (!s || s.over || ui.anim || s.phase !== 'player') return;
  const active = activeUnit(s);
  if (!active || active.side !== 'player') return;
  const target = unitAt(s, tile.x, tile.y);
  if (ui.mode === 'ability') {
    if (target && ui.abilityTargets.some((u) => u.id === target.id)) { doAbility(active, target); return; }
    ui.mode = 'move'; ui.abilityTargets = []; return;
  }
  if (target && target.side === 'foe' && !ui.noAttack &&
      targetsFrom(s, active, active.x, active.y).some((f) => f.id === target.id)) {
    const r = resolveAttack(s, active, target);
    r.hit ? sfx.hit() : sfx.miss();
    ui.anim = { wait: 0.5, done: () => finishActivation(active) };
    return;
  }
  if (!ui.moved) {
    const reach = reachable(s, active);
    const dest = reach.get(tile.y * BOARD.cols + tile.x);
    if (dest && (dest.x !== active.x || dest.y !== active.y)) {
      game.undo = { x: active.x, y: active.y };
      active.x = dest.x; active.y = dest.y;
      ui.moved = true; ui.canUndo = !ui.noAttack;
      animatePath(active, dest.path, () => {
        if (ui.noAttack) finishActivation(active);
      });
    }
  }
}

function clickButton(id) {
  const s = game.state, ui = game.ui;
  ensureAudio();
  if (id.startsWith('map')) { ui.mapIndex = Number(id.slice(3)); sfx.select(); return; }
  if (id === 'start') { sfx.bell(); startBattle(ui.mapIndex); return; }
  if (id === 'title') { game.screen = 'title'; return; }
  if (id === 'retry') { startBattle(s.mapIndex); return; }
  if (id === 'next') { ui.mapIndex = s.mapIndex + 1; startBattle(ui.mapIndex); return; }
  if (!s || s.over || ui.anim || s.phase !== 'player') return;
  const active = activeUnit(s);
  if (id === 'wait' && active) { log(s, `${active.name} waits.`); finishActivation(active); }
  if (id === 'undo' && active && game.undo) {
    active.x = game.undo.x; active.y = game.undo.y; active.px = active.x; active.py = active.y;
    ui.moved = false; ui.canUndo = false; game.undo = null; sfx.select();
  }
  if (id === 'ability' && active) {
    if (ui.mode === 'ability') { ui.mode = 'move'; ui.abilityTargets = []; }
    else {
      ui.abilityTargets = abilityTargets(s, active);
      if (ui.abilityTargets.length) { ui.mode = 'ability'; sfx.select(); }
      else log(s, `${active.name}: no ability target in reach.`);
    }
  }
}

attachInput(canvas, {
  onMove(p) {
    game.ui.mouse = p;
    if (game.screen === 'battle') {
      const t = tileAtPoint(p);
      if (t) game.ui.hover = t;
    }
  },
  onClick(p) {
    ensureAudio();
    game.ui.mouse = p;
    const btn = [...game.ui.buttons].reverse().find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    if (btn) { clickButton(btn.id); return; }
    if (game.screen === 'battle') { const t = tileAtPoint(p); if (t) { game.ui.hover = t; clickTile(t); } }
  },
  onKey(k) {
    ensureAudio();
    const ui = game.ui;
    if (game.screen === 'title') {
      if (k === 'enter' || k === ' ') clickButton('start');
      if (k === '1' || k === '2' || k === '3') ui.mapIndex = Number(k) - 1;
      return;
    }
    const s = game.state;
    if (!s) return;
    if (k === 'r') { startBattle(s.mapIndex); return; }
    if (s.over) { if (k === 'enter') clickButton(s.mapIndex < MAPS.length - 1 && s.over === 'win' ? 'next' : 'retry'); return; }
    const cur = ui.hover || { x: 0, y: 0 };
    if (k === 'arrowleft') ui.hover = { x: Math.max(0, cur.x - 1), y: cur.y };
    else if (k === 'arrowright') ui.hover = { x: Math.min(BOARD.cols - 1, cur.x + 1), y: cur.y };
    else if (k === 'arrowup') ui.hover = { x: cur.x, y: Math.max(0, cur.y - 1) };
    else if (k === 'arrowdown') ui.hover = { x: cur.x, y: Math.min(BOARD.rows - 1, cur.y + 1) };
    else if (k === 'enter' && ui.hover) clickTile(ui.hover);
    else if (k === 'q') clickButton('ability');
    else if (k === ' ') clickButton('wait');
    else if (k === 'escape') { ui.mode = 'move'; ui.abilityTargets = []; }
    else if (k === 'u') clickButton('undo');
  },
});

function update(dt) {
  game.time += dt;
  const s = game.state;
  if (!s) return;
  s.time = game.time;
  for (const u of s.units) u.flash = Math.max(0, u.flash - dt * 2.2);
  s.fx = s.fx.filter((p) => (p.t += dt) < p.life);
  s.floaters = s.floaters.filter((f) => (f.t += dt) < 1.15);
  const anim = game.ui.anim;
  if (anim) {
    if (anim.wait !== undefined) {
      anim.wait -= dt;
      if (anim.wait <= 0) { game.ui.anim = null; anim.done && anim.done(); }
    } else {
      anim.t += dt / 0.13;
      const path = anim.path;
      while (anim.t >= 1 && anim.seg < path.length - 1) { anim.t -= 1; anim.seg++; }
      const a = path[anim.seg], b = path[Math.min(anim.seg + 1, path.length - 1)];
      anim.unit.px = a[0] + (b[0] - a[0]) * Math.min(1, anim.t);
      anim.unit.py = a[1] + (b[1] - a[1]) * Math.min(1, anim.t);
      if (anim.seg >= path.length - 1) {
        anim.unit.px = anim.unit.x; anim.unit.py = anim.unit.y;
        game.ui.anim = null; anim.done && anim.done();
      }
    }
  } else if (game.foeTimer > 0 && !s.over) {
    game.foeTimer -= dt;
    if (game.foeTimer <= 0) runFoeTurn();
  }
  // Keep non-animating units glued to their tiles (pushes, tide sweeps).
  for (const u of s.units) {
    if (!anim || anim.unit !== u) { u.px += (u.x - u.px) * Math.min(1, dt * 10); u.py += (u.y - u.py) * Math.min(1, dt * 10); }
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  game.ui.buttons = [];
  if (game.screen === 'title') drawTitle(ctx, game.ui, game.time);
  else { buildPreview(); drawBattle(ctx, game.state, game.ui); }
  window.__shotReady = true;
  requestAnimationFrame(frame);
}

const shot = params.get('shot');
if (shot) stageShot(shot, game);
requestAnimationFrame(frame);
void hurt;
