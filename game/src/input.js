// Pointer + keyboard input. Mouse is primary; arrow keys move a tile
// cursor and Enter confirms, so the whole battle is keyboard-playable.
import { BOARD, VIEW } from './config.js';

export function attachInput(canvas, handlers) {
  const toView = (e) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * VIEW.w / r.width,
      y: (e.clientY - r.top) * VIEW.h / r.height,
    };
  };
  canvas.addEventListener('pointermove', (e) => handlers.onMove(toView(e)));
  canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); handlers.onClick(toView(e)); });
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    handlers.onKey(k);
  });
}

export function tileAtPoint(p) {
  const x = Math.floor((p.x - BOARD.x) / BOARD.tile);
  const y = Math.floor((p.y - BOARD.y) / BOARD.tile);
  if (x < 0 || y < 0 || x >= BOARD.cols || y >= BOARD.rows) return null;
  return { x, y };
}
