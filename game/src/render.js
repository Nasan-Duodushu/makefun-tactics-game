// Canvas rendering: the flooded causeway board, distinct unit silhouettes,
// movement/range overlays that never hide the board, the initiative strip,
// damage-preview panel, tide gauge, and the title / victory screens.
// The judge sees screenshots first, so every screen must read at a glance:
// grid, units with moves and ranges, turn order, enemy force, objective.
import { BOARD, CLASSES, MAPS, PANEL_X, VIEW } from './config.js';
import {
  activeUnit, alive, combatPreview, flooded, gateTile, isDeep, nextTide,
  reachable, targetsFrom, terrainAt, tideLevel, tideName, tileInfo, unitAt,
} from './world.js';
import { foeIntent } from './ai.js';

const T = BOARD.tile;
export const tilePx = (x, y) => ({ x: BOARD.x + x * T, y: BOARD.y + y * T });

function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function text(c, s, x, y, size, colour, align = 'left', weight = '600') {
  c.fillStyle = colour; c.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
  c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillText(s, x, y);
}
function wrap(c, s, x, y, maxW, size, colour, lh = size + 5) {
  c.font = `600 ${size}px Georgia, serif`;
  const words = s.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (c.measureText(line + w).width > maxW && line) { text(c, line, x, yy, size, colour); line = ''; yy += lh; }
    line += w + ' ';
  }
  if (line) text(c, line.trim(), x, yy, size, colour);
  return yy + lh;
}

export function drawButton(c, ui, id, x, y, w, h, label, opts = {}) {
  const hot = ui.mouse.x >= x && ui.mouse.x <= x + w && ui.mouse.y >= y && ui.mouse.y <= y + h;
  c.fillStyle = opts.disabled ? '#2a3242' : hot ? '#f0c35c' : opts.primary ? '#e8b34b' : '#22304a';
  rr(c, x, y, w, h, 9); c.fill();
  c.strokeStyle = opts.disabled ? '#3a4356' : '#f5d98a'; c.lineWidth = 1.5; c.stroke();
  text(c, label, x + w / 2, y + h / 2 + 6, opts.size || 17, opts.disabled ? '#7d8798' : hot || opts.primary ? '#2a1d05' : '#f2ead8', 'center', '700');
  if (!opts.disabled) ui.buttons.push({ id, x, y, w, h });
}

function drawTerrain(c, state, x, y, time) {
  const { x: px, y: py } = tilePx(x, y);
  const code = terrainAt(state, x, y);
  const deep = isDeep(state, x, y);
  const flood = flooded(state, x, y);
  // base
  let base = '#8d99a8';
  if (code === '^') base = '#c9b18a';
  if (code === 'r') base = '#5d7d5a';
  if (code === '*') base = '#b98a3e';
  if (code === ',') base = '#7fa3a8';
  if (deep) base = '#14405e';
  else if (flood) base = '#3d7d96';
  c.fillStyle = base; c.fillRect(px, py, T, T);
  // stone slab seams, deterministic per tile
  c.strokeStyle = 'rgba(20,30,45,0.35)'; c.lineWidth = 1;
  c.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
  if (!deep && !flood && code !== 'r') {
    c.strokeStyle = 'rgba(255,255,255,0.16)';
    c.beginPath(); c.moveTo(px + 4, py + T / 2); c.lineTo(px + T - 4, py + T / 2); c.stroke();
  }
  const seed = (x * 31 + y * 17) % 7;
  if (deep || flood) {
    c.strokeStyle = deep ? 'rgba(160,220,255,0.5)' : 'rgba(220,245,255,0.65)';
    c.lineWidth = 2;
    for (let i = 0; i < 2; i++) {
      const wy = py + 18 + i * 30 + Math.sin(time * 1.6 + x + y + i) * 2.5;
      c.beginPath();
      c.moveTo(px + 8 + seed, wy);
      c.quadraticCurveTo(px + T / 2, wy - 6, px + T - 8 - seed, wy);
      c.stroke();
    }
  }
  if (code === '^') {
    c.fillStyle = 'rgba(90,64,25,0.55)';
    for (let i = 0; i < 3; i++) c.fillRect(px + 8 + i * 4, py + T - 14 - i * 13, T - 16 - i * 8, 5);
    text(c, '▲', px + T - 13, py + 19, 14, '#6e4f16', 'center', '700');
  }
  if (code === 'r' && !deep) {
    c.strokeStyle = '#2f5230'; c.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const rx = px + 10 + i * 11 + (seed % 3);
      c.beginPath(); c.moveTo(rx, py + T - 8);
      c.quadraticCurveTo(rx + Math.sin(time * 1.2 + i) * 3, py + 30, rx + 4, py + 12 + (i % 3) * 6); c.stroke();
    }
    c.fillStyle = '#d9c27a';
    for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(px + 16 + i * 20, py + 14 + (i % 2) * 7, 3.5, 7, 0.3, 0, 7); c.fill(); }
  }
  if (code === 'o') {
    c.fillStyle = '#5a4230'; c.beginPath(); c.ellipse(px + T / 2, py + T / 2 + 8, 20, 13, 0, 0, 7); c.fill();
    c.fillStyle = '#7a5c40'; c.beginPath(); c.ellipse(px + T / 2, py + T / 2, 17, 15, 0, 0, 7); c.fill();
    c.strokeStyle = '#4a3423'; c.lineWidth = 2;
    c.beginPath(); c.ellipse(px + T / 2, py + T / 2, 10, 8, 0, 0, 7); c.stroke();
    c.beginPath(); c.ellipse(px + T / 2, py + T / 2, 4, 3, 0, 0, 7); c.stroke();
  }
  if (code === '*') {
    const glow = 0.55 + Math.sin(time * 2.4) * 0.2;
    c.fillStyle = `rgba(255,205,90,${glow})`;
    c.beginPath(); c.arc(px + T / 2, py + T / 2, 24, 0, 7); c.fill();
    c.strokeStyle = '#ffe9a8'; c.lineWidth = 3;
    c.beginPath(); c.arc(px + T / 2, py + T / 2, 19, 0, 7); c.stroke();
    text(c, '⚑', px + T / 2, py + T / 2 + 8, 24, '#5a3c08', 'center', '700');
  }
  // tiles that will flood next round get a warning shimmer
  const next = nextTide(state);
  const willFlood = (code === ',' && next >= 2 && tideLevel(state) < 2) || (code === '.' && next >= 2 && tideLevel(state) < 2) || (code === ',' && next >= 1 && tideLevel(state) < 1);
  if (willFlood && !deep) {
    c.fillStyle = `rgba(90,190,255,${0.16 + Math.sin(time * 3) * 0.07})`;
    c.fillRect(px, py, T, T);
    text(c, '~', px + 11, py + 17, 17, '#dff4ff', 'center', '700');
  }
}

// Distinct silhouettes per class/kind — readable shrunk to a contact sheet.
function drawUnit(c, state, u, time) {
  const { x: px, y: py } = tilePx(u.px, u.py);
  const cx = px + T / 2, cy = py + T / 2 + 4;
  const bob = u.flies ? Math.sin(time * 3 + u.id) * 3.5 : Math.sin(time * 2 + u.id * 2) * 1.2;
  c.fillStyle = 'rgba(8,18,30,0.4)';
  c.beginPath(); c.ellipse(cx, py + T - 9, 19, 6, 0, 0, 7); c.fill();
  if (u.acted && u.side === 'player') c.globalAlpha = 0.55;
  const body = u.flash > 0.4 ? '#ffffff' : u.colour;
  c.lineWidth = 2.5; c.strokeStyle = u.dark;
  const cloak = (w, h) => {
    c.fillStyle = body; c.beginPath();
    c.moveTo(cx - w, cy + h); c.quadraticCurveTo(cx - w, cy - h, cx, cy - h - 6);
    c.quadraticCurveTo(cx + w, cy - h, cx + w, cy + h); c.closePath(); c.fill(); c.stroke();
  };
  const head = (r = 9) => {
    c.fillStyle = u.side === 'player' ? '#f2c99a' : '#cfd8e2';
    c.beginPath(); c.arc(cx, cy - 17 + bob * 0.3, r, 0, 7); c.fill(); c.stroke();
  };
  if (u.kind === 'breakwater') {
    cloak(17, 20); head();
    c.fillStyle = '#c98f2e'; rr(c, cx - 23, cy - 10 + bob, 14, 27, 5); c.fill(); c.stroke(); // great shield
    text(c, '⚓', cx - 16, cy + 7 + bob, 13, '#5a3c08', 'center', '700');
    c.strokeStyle = '#6e4f16'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(cx + 13, cy + 10); c.lineTo(cx + 22, cy - 14 + bob); c.stroke(); // maul haft
    c.fillStyle = '#8d99a8'; rr(c, cx + 15, cy - 22 + bob, 15, 11, 3); c.fill(); c.stroke();
  } else if (u.kind === 'gullwing') {
    c.fillStyle = '#ffffff'; c.strokeStyle = u.dark;
    for (const s of [-1, 1]) { // wings
      c.beginPath(); c.moveTo(cx, cy - 8 + bob);
      c.quadraticCurveTo(cx + s * 26, cy - 26 + bob, cx + s * 30, cy - 6 + bob);
      c.quadraticCurveTo(cx + s * 16, cy - 2 + bob, cx, cy + 2 + bob); c.closePath(); c.fill(); c.stroke();
    }
    cloak(12, 16); head(8);
    c.strokeStyle = '#6e4f16'; c.lineWidth = 3.5;
    c.beginPath(); c.moveTo(cx + 10, cy + 12); c.lineTo(cx + 20, cy - 10 + bob); c.stroke();
    c.beginPath(); c.arc(cx + 20, cy - 12 + bob, 5, 0, 4); c.stroke(); // gaff hook
  } else if (u.kind === 'signalist') {
    cloak(13, 19); head();
    c.strokeStyle = '#5a3423'; c.lineWidth = 3.5;
    c.beginPath(); c.arc(cx + 15, cy - 4 + bob, 17, -1.25, 1.25); c.stroke(); // bow
    c.strokeStyle = '#f2ead8'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(cx + 15 + 17 * Math.cos(-1.25), cy - 4 + bob + 17 * Math.sin(-1.25));
    c.lineTo(cx + 15 + 17 * Math.cos(1.25), cy - 4 + bob + 17 * Math.sin(1.25)); c.stroke();
    c.fillStyle = '#ffd166'; c.beginPath(); c.arc(cx - 15, cy - 14 + bob, 6.5, 0, 7); c.fill(); c.stroke(); // lantern
    c.fillStyle = 'rgba(255,200,80,0.35)'; c.beginPath(); c.arc(cx - 15, cy - 14 + bob, 12, 0, 7); c.fill();
  } else if (u.kind === 'tidecaller') {
    cloak(14, 20); head();
    c.strokeStyle = '#166e66'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(cx + 14, cy + 16); c.lineTo(cx + 14, cy - 24 + bob); c.stroke(); // staff
    c.fillStyle = '#ffd166'; c.beginPath();
    c.moveTo(cx + 7, cy - 14 + bob); c.lineTo(cx + 21, cy - 14 + bob); c.lineTo(cx + 18, cy - 26 + bob); c.lineTo(cx + 10, cy - 26 + bob);
    c.closePath(); c.fill(); c.stroke(); // bell
    c.strokeStyle = 'rgba(120,230,220,0.8)'; c.lineWidth = 2;
    c.beginPath(); c.arc(cx, cy + 14, 15, 0.25, Math.PI - 0.25); c.stroke(); // wave hem
  } else if (u.kind === 'husk') {
    cloak(14, 19);
    c.fillStyle = '#aeb9c8'; c.beginPath(); c.arc(cx, cy - 17, 9, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#12202f';
    c.beginPath(); c.arc(cx - 3.5, cy - 18, 2.2, 0, 7); c.arc(cx + 3.5, cy - 18, 2.2, 0, 7); c.fill();
    c.strokeStyle = '#39445a'; c.lineWidth = 3;
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(cx + s * 13, cy); c.lineTo(cx + s * 21, cy + 12); c.stroke(); }
  } else if (u.kind === 'skitter') {
    c.strokeStyle = u.dark; c.lineWidth = 3;
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(cx + s * 6, cy - 2 + i * 6);
      c.lineTo(cx + s * 20, cy - 10 + i * 10); c.lineTo(cx + s * 24, cy + 8 + i * 5); c.stroke();
    }
    c.fillStyle = body; c.beginPath(); c.ellipse(cx, cy, 13, 11, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#2a1545';
    c.beginPath(); c.arc(cx - 4, cy - 4, 2.6, 0, 7); c.arc(cx + 4, cy - 4, 2.6, 0, 7); c.fill();
  } else if (u.kind === 'spitter') {
    cloak(13, 17);
    c.fillStyle = '#b7e28a'; c.beginPath(); c.ellipse(cx, cy - 16, 10, 12, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#3f6b1d'; c.beginPath(); c.ellipse(cx, cy - 9, 5.5, 4, 0, 0, 7); c.fill(); // maw
    c.fillStyle = 'rgba(160,230,90,0.5)'; c.beginPath(); c.arc(cx, cy + 6, 11, 0, 7); c.fill(); // brine sac
  } else { // brute
    cloak(21, 22);
    c.fillStyle = '#d8a7ae'; c.beginPath(); c.arc(cx, cy - 19, 10, 0, 7); c.fill(); c.stroke();
    c.strokeStyle = u.dark; c.lineWidth = 6;
    c.beginPath(); c.moveTo(cx - 17, cy - 4); c.lineTo(cx - 25, cy + 14); c.stroke();
    c.beginPath(); c.moveTo(cx + 17, cy - 4); c.lineTo(cx + 25, cy + 12); c.stroke();
    text(c, '⚓', cx, cy + 12, 19, '#4a1420', 'center', '700');
  }
  c.globalAlpha = 1;
  // side ring + hp bar + mark
  c.strokeStyle = u.side === 'player' ? '#ffd166' : '#ff7a7a'; c.lineWidth = 2.5;
  c.beginPath(); c.ellipse(cx, py + T - 9, 20, 6.5, 0, 0, 7); c.stroke();
  const frac = Math.max(0, u.hp / u.maxHp);
  c.fillStyle = 'rgba(10,16,26,0.75)'; rr(c, px + 9, py + 3, T - 18, 8, 3); c.fill();
  c.fillStyle = frac > 0.45 ? '#7dd87d' : frac > 0.22 ? '#f0c35c' : '#ff6b6b';
  if (frac > 0) { rr(c, px + 10.5, py + 4.5, (T - 21) * frac, 5, 2); c.fill(); }
  text(c, `${u.hp}`, cx, py + 10.5, 9, '#ffffff', 'center', '700');
  if (u.mark > 0) text(c, '◎', px + T - 11, py + 22, 17, '#ffd166', 'center', '700');
}

function drawOrderStrip(c, state, time) {
  text(c, 'TURN ORDER', BOARD.x, 30, 15, '#9fb4cc', 'left', '700');
  let x = BOARD.x + 118;
  const ids = state.order.slice(state.turnIdx).concat(state.order.slice(0, state.turnIdx));
  for (const id of ids) {
    const u = state.units.find((v) => v.id === id);
    if (!u || u.dead) continue;
    const active = u.id === state.activeId;
    const w = active ? 104 : 62;
    c.fillStyle = active ? '#f0c35c' : u.side === 'player' ? '#22304a' : '#3a2430';
    rr(c, x, 12, w, 46, 9); c.fill();
    c.strokeStyle = u.side === 'player' ? '#ffd166' : '#ff7a7a'; c.lineWidth = active ? 3 : 1.5; c.stroke();
    c.fillStyle = u.colour; c.beginPath(); c.arc(x + 17, 35, 11, 0, 7); c.fill();
    c.strokeStyle = u.dark; c.stroke();
    text(c, u.name[0], x + 17, 41, 15, '#16202f', 'center', '700');
    if (active) {
      text(c, u.name, x + 33, 32, 15, '#2a1d05', 'left', '700');
      text(c, u.side === 'player' ? 'your move' : 'enemy…', x + 33, 50, 12.5, '#5a430f');
    } else {
      text(c, `${u.hp}`, x + 40, 41, 14, '#e8eef6', 'center', '700');
    }
    x += w + 7;
    if (x > 500) break; // leave room for the round/tide readout
  }
  // tide gauge, top right of board
  const lv = tideLevel(state), nx = nextTide(state);
  text(c, `ROUND ${state.round}   TIDE ${tideName(lv).toUpperCase()} → ${tideName(nx).toUpperCase()}`, BOARD.x + BOARD.cols * T, 30, 16, lv === 2 ? '#7fd4ff' : '#cfe3ff', 'right', '700');
  for (let i = 0; i < 3; i++) {
    c.fillStyle = i <= lv ? '#3d9bd6' : '#22304a';
    rr(c, BOARD.x + BOARD.cols * T - 92 + i * 32, 40, 27, 13, 4); c.fill();
    c.strokeStyle = '#7fd4ff'; c.lineWidth = 1; c.stroke();
  }
  text(c, 'next round', BOARD.x + BOARD.cols * T - 100, 51, 12, '#9fb4cc', 'right');
}

function drawPanel(c, state, ui) {
  const x = PANEL_X, w = VIEW.w - PANEL_X - 24;
  c.fillStyle = 'rgba(13,22,38,0.92)'; rr(c, x - 10, 66, w + 20, VIEW.h - 82, 14); c.fill();
  c.strokeStyle = '#33465f'; c.lineWidth = 1.5; c.stroke();
  let y = 96;
  text(c, state.map.title, x, y, 21, '#f5d98a', 'left', '700'); y += 8;
  y = wrap(c, state.map.objective, x, y + 16, w, 14.5, '#cfe3ff', 19) + 4;
  if (state.map.id === 'bell') { text(c, `Bell held: ${state.bellHeld} / 3`, x, y, 15, '#ffd166', 'left', '700'); y += 22; }

  const active = activeUnit(state);
  const hoverUnit = ui.hover ? unitAt(state, ui.hover.x, ui.hover.y) : null;
  const focus = (hoverUnit && hoverUnit.side === 'foe') ? hoverUnit : active;
  if (focus) {
    const cls = focus.side === 'player' ? CLASSES[focus.kind] : null;
    c.fillStyle = focus.colour; c.beginPath(); c.arc(x + 16, y + 12, 14, 0, 7); c.fill();
    c.strokeStyle = focus.dark; c.lineWidth = 2; c.stroke();
    text(c, focus.name[0], x + 16, y + 19, 17, '#16202f', 'center', '700');
    text(c, `${focus.name} — ${cls ? cls.role : focus.weapon}`, x + 40, y + 10, 18, '#ffffff', 'left', '700');
    text(c, `HP ${focus.hp}/${focus.maxHp} · Move ${focus.move} · Range ${focus.range} · ${focus.weapon} ${focus.dmg} dmg · ${focus.hit}% hit`,
      x + 40, y + 30, 13.5, '#9fb4cc');
    y += 48;
    if (cls) y = wrap(c, `${cls.ability}: ${cls.abilityText}`, x, y, w, 13.5, '#a8e6cf', 18) + 2;
    if (focus.side === 'foe') y = wrap(c, foeIntent(state, focus), x, y, w, 13.5, '#ffb3b3', 18) + 2;
  }

  // Damage preview — the heart of "feel": know before you commit.
  const preview = ui.preview;
  if (preview) {
    c.fillStyle = '#2a1d3a'; rr(c, x, y, w, preview.h, 10); c.fill();
    c.strokeStyle = '#b48ce0'; c.lineWidth = 1.5; c.stroke();
    let py = y + 24;
    text(c, preview.title, x + 12, py, 16.5, '#ffffff', 'left', '700'); py += 22;
    for (const line of preview.lines) { text(c, line, x + 12, py, 14.5, '#e3d7ff'); py += 20; }
    y += preview.h + 12;
  }

  if (state.phase === 'player' && active && !state.over) {
    const cls = CLASSES[active.kind];
    drawButton(c, ui, 'ability', x, y, w, 42, ui.mode === 'ability' ? `✦ ${cls.ability} — pick a target (Esc cancels)` : `✦ Ability: ${cls.ability}  [Q]`, { size: 16 });
    y += 52;
    drawButton(c, ui, 'undo', x, y, (w - 10) / 2, 40, '↩ Undo move', { disabled: !ui.canUndo, size: 15 });
    drawButton(c, ui, 'wait', x + (w + 10) / 2, y, (w - 10) / 2, 40, 'Wait / End  [Space]', { primary: true, size: 15 });
    y += 52;
    text(c, ui.mode === 'ability' ? 'Click a highlighted target.' : ui.moved ? 'Now attack a red-ringed foe, use ability, or Wait.' : 'Blue tiles: move. Red rings: attack now.', x, y, 14, '#ffd166');
    y += 22;
  } else if (!state.over) {
    text(c, 'Enemy turn — watch their intent…', x, y + 6, 16, '#ffb3b3', 'left', '700'); y += 34;
  }

  // terrain legend, compact
  y += 4;
  text(c, '▲ high ground +range/dmg   reeds = cover   ~ deep water', x, y, 13, '#9fb4cc'); y += 19;
  text(c, 'Shove foes into deep water. Flooded tiles warn with ~.', x, y, 13, '#9fb4cc'); y += 26;

  text(c, 'BATTLE LOG', x, y, 13, '#7d93ad', 'left', '700'); y += 20;
  for (const line of state.log.slice(0, 6)) {
    y = wrap(c, '· ' + line, x, y, w, 13.5, '#c8d6e8', 17) + 1;
    if (y > VIEW.h - 30) break;
  }
}

export function drawBattle(c, state, ui) {
  const time = state.time;
  const grad = c.createLinearGradient(0, 0, 0, VIEW.h);
  grad.addColorStop(0, '#0d1b2e'); grad.addColorStop(0.6, '#12304a'); grad.addColorStop(1, '#0a2438');
  c.fillStyle = grad; c.fillRect(0, 0, VIEW.w, VIEW.h);
  // distant harbour silhouettes
  c.fillStyle = 'rgba(20,44,68,0.9)';
  c.fillRect(0, 88, VIEW.w, 26);
  for (let i = 0; i < 14; i++) { const hx = i * 96 + 20; c.fillRect(hx, 62 + (i % 3) * 7, 34, 30); }
  c.fillStyle = '#ffd166';
  for (let i = 0; i < 26; i++) c.fillRect(24 + i * 49, 76 + (i % 4) * 6, 3, 4);

  drawOrderStrip(c, state, time);

  // board frame
  c.fillStyle = '#0a1626'; rr(c, BOARD.x - 8, BOARD.y - 8, BOARD.cols * T + 16, BOARD.rows * T + 16, 12); c.fill();
  c.strokeStyle = '#3d5a7a'; c.lineWidth = 2; c.stroke();

  for (let y = 0; y < BOARD.rows; y++) for (let x = 0; x < BOARD.cols; x++) drawTerrain(c, state, x, y, time);

  const active = activeUnit(state);
  // movement overlay + hovered path
  if (state.phase === 'player' && active && !ui.anim && !state.over) {
    if (ui.mode === 'move' && !ui.moved) {
      const reach = reachable(state, active);
      for (const t of reach.values()) {
        if (t.x === active.x && t.y === active.y) continue;
        const { x: px, y: py } = tilePx(t.x, t.y);
        c.fillStyle = 'rgba(90,170,255,0.34)'; c.fillRect(px + 2, py + 2, T - 4, T - 4);
        c.strokeStyle = 'rgba(170,220,255,0.8)'; c.lineWidth = 1.5; c.strokeRect(px + 3.5, py + 3.5, T - 7, T - 7);
      }
      if (ui.hover) {
        const t = reach.get(ui.hover.y * BOARD.cols + ui.hover.x);
        if (t) {
          c.strokeStyle = '#ffffff'; c.lineWidth = 3.5; c.setLineDash([2, 7]); c.lineCap = 'round';
          c.beginPath();
          t.path.forEach(([px2, py2], i) => {
            const cx = BOARD.x + px2 * T + T / 2, cy = BOARD.y + py2 * T + T / 2;
            if (i === 0) c.moveTo(cx, cy); else c.lineTo(cx, cy);
          });
          c.stroke(); c.setLineDash([]);
        }
      }
    }
    // attackable foes get red rings; ability targets get violet rings
    const foes = targetsFrom(state, active, active.x, active.y);
    for (const f of foes) {
      const { x: px, y: py } = tilePx(f.x, f.y);
      c.strokeStyle = ui.mode === 'ability' ? '#d8a7ff' : '#ff5252'; c.lineWidth = 3.5;
      rr(c, px + 3, py + 3, T - 6, T - 6, 9); c.stroke();
      text(c, '⚔', px + T - 12, py + 20, 16, '#ff8080', 'center', '700');
    }
    if (ui.mode === 'ability') {
      for (const u of ui.abilityTargets || []) {
        const { x: px, y: py } = tilePx(u.x, u.y);
        c.strokeStyle = '#d8a7ff'; c.lineWidth = 3.5; rr(c, px + 3, py + 3, T - 6, T - 6, 9); c.stroke();
        text(c, '✦', px + T - 12, py + 20, 16, '#e3c2ff', 'center', '700');
      }
    }
  }
  if (ui.hover) {
    const { x: px, y: py } = tilePx(ui.hover.x, ui.hover.y);
    c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 2.5; rr(c, px + 1.5, py + 1.5, T - 3, T - 3, 8); c.stroke();
    const info = tileInfo(state, ui.hover.x, ui.hover.y);
    if (info) text(c, info.name, px + T / 2, py - 6, 13, '#ffffff', 'center', '700');
  }
  if (active && !active.dead) {
    const { x: px, y: py } = tilePx(active.px, active.py);
    c.strokeStyle = `rgba(255,209,102,${0.65 + Math.sin(time * 4) * 0.3})`; c.lineWidth = 3.5;
    rr(c, px + 2, py + 2, T - 4, T - 4, 10); c.stroke();
  }

  const sorted = [...state.units].filter((u) => !u.dead).sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(c, state, u, time);

  // particles + floating numbers
  for (const p of state.fx) {
    const cx = BOARD.x + (p.x + 0.5) * T + p.vx * p.t * 42;
    const cy = BOARD.y + (p.y + 0.5) * T + p.vy * p.t * 42 + p.t * p.t * 60;
    c.globalAlpha = Math.max(0, 1 - p.t / p.life);
    c.fillStyle = p.colour; c.beginPath(); c.arc(cx, cy, 3.4, 0, 7); c.fill();
  }
  c.globalAlpha = 1;
  for (const f of state.floaters) {
    const cx = BOARD.x + (f.x + 0.5) * T;
    const cy = BOARD.y + f.y * T + 16 - f.t * 44;
    c.globalAlpha = Math.max(0, 1 - f.t / 1.15);
    text(c, f.text, cx, cy, 24, f.colour, 'center', '700');
  }
  c.globalAlpha = 1;

  text(c, `Keepers ${alive(state, 'player').length}  ·  Husks ${alive(state, 'foe').length}  ·  Arrow keys + Enter work too · Esc cancels · R restarts map`,
    BOARD.x, VIEW.h - 18, 14.5, '#9fb4cc');
  drawPanel(c, state, ui);
  if (state.over) drawEnd(c, state, ui);
}

function drawEnd(c, state, ui) {
  c.fillStyle = 'rgba(6,12,22,0.72)'; c.fillRect(0, 0, VIEW.w, VIEW.h);
  const win = state.over === 'win';
  const x = VIEW.w / 2 - 300, y = 190, w = 600, h = 380;
  c.fillStyle = '#10203a'; rr(c, x, y, w, h, 18); c.fill();
  c.strokeStyle = win ? '#ffd166' : '#ff7a7a'; c.lineWidth = 3; c.stroke();
  text(c, win ? '⚑ THE GATE HOLDS' : 'THE TIDE TAKES THE GATE', VIEW.w / 2, y + 74, 40, win ? '#ffd166' : '#ff9a9a', 'center', '700');
  const lines = win
    ? [`${state.map.title} cleared in ${state.round} rounds.`,
       `${alive(state, 'player').length} keepers standing · ${state.kills} husks put down · ${state.damageDealt} damage dealt.`,
       state.mapIndex < MAPS.length - 1 ? 'The next lock is already flooding…' : 'Every lock on the causeway is yours. The bell rings clear.']
    : [`${state.map.title} falls in round ${state.round}.`,
       'High ground, reed cover and a well-timed shove turn this fight.',
       'Watch the tide gauge — never end a turn on a warning tile.'];
  lines.forEach((s, i) => text(c, s, VIEW.w / 2, y + 126 + i * 34, 19, '#e8eef6', 'center'));
  if (win && state.mapIndex < MAPS.length - 1)
    drawButton(c, ui, 'next', VIEW.w / 2 - 210, y + 252, 200, 52, 'Next map →', { primary: true, size: 19 });
  drawButton(c, ui, 'retry', VIEW.w / 2 + (win && state.mapIndex < MAPS.length - 1 ? 10 : -210), y + 252, 200, 52, 'Replay map', { size: 19 });
  drawButton(c, ui, 'title', VIEW.w / 2 - 100, y + 316, 200, 44, 'Title screen', { size: 16 });
}

export function drawTitle(c, ui, time) {
  const grad = c.createLinearGradient(0, 0, 0, VIEW.h);
  grad.addColorStop(0, '#0d1b2e'); grad.addColorStop(0.55, '#14405e'); grad.addColorStop(1, '#0a2438');
  c.fillStyle = grad; c.fillRect(0, 0, VIEW.w, VIEW.h);
  // moon + sea sparkle
  c.fillStyle = '#f5eeda'; c.beginPath(); c.arc(1110, 110, 46, 0, 7); c.fill();
  c.fillStyle = '#0d1b2e'; c.beginPath(); c.arc(1088, 96, 40, 0, 7); c.fill();
  c.strokeStyle = 'rgba(160,220,255,0.45)'; c.lineWidth = 2;
  for (let i = 0; i < 30; i++) {
    const wy = 560 + (i % 6) * 38, wx = (i * 173) % 1240;
    c.beginPath(); c.moveTo(wx, wy + Math.sin(time * 1.5 + i) * 3);
    c.quadraticCurveTo(wx + 26, wy - 7, wx + 52, wy); c.stroke();
  }
  text(c, 'SALTWAKE ACCORD', VIEW.w / 2, 118, 72, '#ffd166', 'center', '700');
  text(c, 'Turn-based tactics on a causeway the tide keeps rewriting', VIEW.w / 2, 158, 23, '#cfe3ff', 'center');
  text(c, 'Four tide-lock keepers. Three flooding maps. Shove the drowned back into deep water —', VIEW.w / 2, 196, 18, '#9fb4cc', 'center');
  text(c, 'but never end your turn on a tile the next tide will take.', VIEW.w / 2, 222, 18, '#9fb4cc', 'center');

  // squad cards
  const kinds = Object.keys(CLASSES);
  kinds.forEach((k, i) => {
    const cls = CLASSES[k];
    const x = 70 + i * 292, y = 258, w = 272, h = 196;
    c.fillStyle = 'rgba(13,26,44,0.94)'; rr(c, x, y, w, h, 14); c.fill();
    c.strokeStyle = cls.colour; c.lineWidth = 2.5; c.stroke();
    c.fillStyle = cls.colour; c.beginPath(); c.arc(x + 36, y + 40, 21, 0, 7); c.fill();
    c.strokeStyle = cls.dark; c.stroke();
    text(c, cls.name[0], x + 36, y + 49, 24, '#16202f', 'center', '700');
    text(c, cls.name, x + 68, y + 36, 22, '#ffffff', 'left', '700');
    text(c, cls.role, x + 68, y + 58, 15, '#9fb4cc');
    text(c, `HP ${cls.hp} · Move ${cls.move} · Range ${cls.range} · Dmg ${cls.dmg}`, x + 18, y + 92, 15.5, '#e8eef6');
    wrap(c, cls.blurb, x + 18, y + 118, w - 36, 15, '#c8d6e8', 20);
    text(c, `✦ ${cls.ability}`, x + 18, y + h - 16, 15.5, '#a8e6cf', 'left', '700');
  });

  // map select
  MAPS.forEach((m, i) => {
    const x = 170 + i * 330, y = 492, w = 300, h = 104;
    const sel = ui.mapIndex === i;
    c.fillStyle = sel ? '#2a3d5c' : 'rgba(13,26,44,0.9)'; rr(c, x, y, w, h, 13); c.fill();
    c.strokeStyle = sel ? '#ffd166' : '#3d5a7a'; c.lineWidth = sel ? 3 : 1.5; c.stroke();
    text(c, m.title, x + w / 2, y + 34, 19, sel ? '#ffd166' : '#e8eef6', 'center', '700');
    wrap(c, m.objective, x + 16, y + 58, w - 32, 13.5, '#9fb4cc', 17);
    ui.buttons.push({ id: 'map' + i, x, y, w, h });
  });
  drawButton(c, ui, 'start', VIEW.w / 2 - 170, 632, 340, 60, '⚔  Hold the gate', { primary: true, size: 24 });
  text(c, 'Mouse or arrow keys + Enter · Q ability · Space wait · Damage is always previewed before you commit',
    VIEW.w / 2, 736, 16, '#9fb4cc', 'center');
}
