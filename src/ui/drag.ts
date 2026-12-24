import { create } from 'zustand';
import type { Day } from '@/domain/types';
import { buzz } from './store';

/**
 * Glisser-déposer du calendrier. Un même geste marche partout : d'un jour à l'autre,
 * d'une place à l'autre dans la tournée, de la liste d'attente vers un jour. Souris : on tire. Doigt : on garde appuyé, puis on glisse,
 * pour que le défilement normal reste possible.
 */
export interface Item { kind: 'stop' | 'task' | 'visit'; id: string; label: string }
/** `day` null : sans date. `before` : l'arrêt devant lequel on se glisse, null pour la fin, absent si l'ordre ne compte pas. */
export interface Drop { day: Day | null; before?: string | null }
interface S { item?: Item; x: number; y: number; w: number; over?: Drop }
export const useDrag = create<S>(() => ({ x: 0, y: 0, w: 0 }));

function find(x: number, y: number, item: Item): Drop | undefined {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]'); if (!el) return;
  const day = el.dataset.drop || null; if (el.dataset.board === undefined || item.kind === 'task') return { day };
  const next = [...el.querySelectorAll<HTMLElement>('[data-stop]')].find((c) => { if (c.dataset.stop === item.id) return false; const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; });
  return { day, before: next?.dataset.stop ?? null };
}
export function grab(e: React.PointerEvent, item: Item, drop: (i: Item, d: Drop) => void) {
  if (e.button) return;
  const el = e.currentTarget as HTMLElement, r = el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, touch = e.pointerType !== 'mouse';
  let on = false, x = x0, y = y0, raf = 0;
  const begin = () => { on = true; buzz(); document.body.classList.add('dragging'); useDrag.setState({ item, x, y, w: Math.min(r.width, 220), over: find(x, y, item) }); tick(); };
  // Près d'un bord, le calendrier défile tout seul.
  const tick = () => { if (!on) return; let n = document.elementFromPoint(x, y) as HTMLElement | null; while (n && !(n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY))) n = n.parentElement; const b = n?.getBoundingClientRect() ?? { top: 0, bottom: innerHeight }, top = Math.max(0, b.top), bot = Math.min(innerHeight, b.bottom), v = y < top + 44 ? -8 : y > bot - 44 ? 8 : 0; if (v) { (n ?? window).scrollBy(0, v); useDrag.setState({ over: find(x, y, item) }); } raf = requestAnimationFrame(tick); };
  const t = touch ? setTimeout(begin, 280) : undefined;
  const move = (m: PointerEvent) => { x = m.clientX; y = m.clientY; if (!on) { const far = Math.hypot(x - x0, y - y0); if (touch) { if (far > 9) end(false); } else if (far > 4) begin(); return; } useDrag.setState({ x, y, over: find(x, y, item) }); };
  const hold = (m: TouchEvent) => { if (on) m.preventDefault(); }, key = (k: KeyboardEvent) => { if (k.key === 'Escape') { k.stopPropagation(); end(false); } }, up = () => end(true), stop = () => end(false), menu = (m: Event) => m.preventDefault();
  function end(ok: boolean) {
    clearTimeout(t); cancelAnimationFrame(raf); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', stop); removeEventListener('touchmove', hold); removeEventListener('keydown', key, true); removeEventListener('contextmenu', menu);
    if (!on) return; on = false; document.body.classList.remove('dragging'); const { over } = useDrag.getState(); useDrag.setState({ item: undefined, over: undefined });
    const eat = (c: Event) => { c.stopPropagation(); c.preventDefault(); }; addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 60);
    if (ok && over) drop(item, over);
  }
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', stop); addEventListener('touchmove', hold, { passive: false }); addEventListener('keydown', key, true); if (touch) addEventListener('contextmenu', menu);
}
