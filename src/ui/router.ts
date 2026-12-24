import { useSyncExternalStore } from 'react';
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
if (typeof window !== 'undefined') window.addEventListener('popstate', emit);
export function go(to: string, replace = false) {
  if (to === location.pathname + location.search) return;
  const samePage = to.split('?')[0] === location.pathname;
  history[replace ? 'replaceState' : 'pushState']({ in: true }, '', to); emit(); if (!samePage) scrollTo(0, 0);
}
/** Retour naturel, sans jamais sortir de l'application. */
export const back = (fallback = '/') => (history.state?.in && history.length > 1 ? history.back() : go(fallback, true));
export function useRoute() {
  const url = useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => location.pathname + location.search);
  const [path, q = ''] = url.split('?');
  return { path, parts: path.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(q), url };
}
