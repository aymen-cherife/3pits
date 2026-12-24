import { create } from 'zustand';
import { useMemo } from 'react';
import type { Action, BrandId, Id, Role, State, User } from '@/domain/types';
import { DomainError } from '@/domain/types';
import { apply, check, defs } from '@/domain/actions';
import { today, uid } from '@/domain/util';

export interface Session { user: User | null; demo: boolean; jarvis: boolean; mail: boolean; seededOn: string | null; profiles: { id: string; name: string; role: Role; hasPin: boolean; brands: BrandId[] }[] }
export interface Toast { id: Id; text: string; tone: 'ok' | 'bad' | 'info'; undo?: Id; open?: string }
type Sent = Action & { sent?: boolean };
interface Store {
  session?: Session; brand: BrandId; base?: State; view?: State; v: number; team: User[]; outbox: Sent[]; failed: { text: string; at: string }[];
  online: boolean; now: string; toasts: Toast[]; focus?: { kind: string; id: string };
}
export const useStore = create<Store>(() => ({ brand: 'thedate', v: 0, team: [], outbox: [], failed: [], online: true, now: today(), toasts: [] }));
const get = useStore.getState, set = useStore.setState;

const key = (k: string) => `3pits:${get().session?.user?.id}:${get().brand}:${k}`;
const save = (k: string, v: unknown) => { try { localStorage.setItem(key(k), JSON.stringify(v)); } catch { /* stockage plein : le serveur garde tout */ } };
const load = <T,>(k: string): T | undefined => { try { return JSON.parse(localStorage.getItem(key(k)) ?? 'null') ?? undefined; } catch { return; } };

export async function api<T = any>(url: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  let r: Response;
  try { r = await fetch(url, { method, ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }); } catch { throw new NetworkError('Pas de réseau'); }
  if (r.status === 204) return undefined as T;
  const j = await r.json().catch(() => ({}));
  if (r.status >= 500) throw new NetworkError(j.error ?? 'Serveur indisponible');
  if (!r.ok) { if (r.status === 401 && get().session?.user) set({ session: { ...get().session!, user: null } }); throw new DomainError(j.error ?? 'Refusé'); }
  return j;
}
export class NetworkError extends Error {}

/** L'écran montre toujours l'état du serveur plus ce qui attend d'être envoyé. */
function rebuild(base: State, outbox: Sent[]): State {
  let s = base; for (const a of outbox) if (a.type !== 'undo') try { s = apply(s, a).state; } catch { /* sera signalé par le serveur */ } return s;
}
function setBase(v: number, state: State, more: Partial<Store> = {}) {
  const outbox = get().outbox; set({ v, base: state, view: rebuild(state, outbox), ...more }); save('state', { v, state, team: get().team });
}

export function toast(text: string, tone: Toast['tone'] = 'info', more: Partial<Toast> = {}) {
  const id = uid(); set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone, ...more }] }));
  setTimeout(() => dismiss(id), more.undo ? 6000 : tone === 'bad' ? 6500 : 3200);
}
export const dismiss = (id: Id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
/** Le presse-papiers moderne n'existe qu'en https ou sur localhost : ailleurs, on passe par une zone de texte cachée. */
export async function copy(text: string) {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  const t = Object.assign(document.createElement('textarea'), { value: text }); t.style.cssText = 'position:fixed;opacity:0';
  document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); if (!ok) throw new Error('copie refusée');
}
export const buzz = (p: number | number[] = 12) => { try { navigator.vibrate?.(p); } catch { /* iOS */ } };

/** Point d'entrée unique des écritures côté écran. Affiche tout de suite, envoie ensuite. */
export function act(type: string, payload: any, opt: { id?: Id; quiet?: boolean; text?: string; open?: string } = {}): Id | undefined {
  const { session, view, outbox } = get(); if (!session?.user || !view) return;
  const a: Sent = { id: opt.id ?? uid(), type, payload, at: new Date().toISOString(), by: session.user.id };
  try { a.payload = check(type, payload, session.user.role); const r = apply(view, a); const next = [...outbox, a]; set({ view: r.state, outbox: next }); save('outbox', next); buzz(); if (!opt.quiet) toast(opt.text ?? r.text, 'ok', { undo: (defs as any)[type]?.locked ? undefined : a.id, open: opt.open }); }
  catch (e) { buzz([30, 40, 30]); toast(e instanceof DomainError ? e.message : 'Action impossible', 'bad'); if (!(e instanceof DomainError)) console.error(e); return; }
  void flush(); return a.id;
}
export async function undo(target: Id) {
  const { outbox, base, session } = get(), waiting = outbox.find((a) => a.id === target);
  if (waiting && !waiting.sent) { const next = outbox.filter((a) => a.id !== target); set({ outbox: next, view: rebuild(base!, next) }); save('outbox', next); toast('Annulé'); return; }
  await flush();
  try {
    const r = await api('/api/act', { brand: get().brand, actions: [{ id: uid(), type: 'undo', payload: { target }, at: new Date().toISOString() }] });
    setBase(r.v, r.state); const x = r.results[0]; toast(x.ok ? 'Annulé' : x.error, x.ok ? 'ok' : 'bad');
  } catch (e) { toast((e as Error).message, 'bad'); } void session;
}
let flushing: Promise<void> | undefined;
export function flush(): Promise<void> { return (flushing ??= doFlush().finally(() => { flushing = undefined; })); }
async function doFlush() {
  while (get().outbox.length) {
    const batch = get().outbox.slice(0, 40).map((a) => ({ ...a, sent: true })), ids = new Set(batch.map((a) => a.id)), brand = get().brand;
    set((s) => ({ outbox: s.outbox.map((a) => (ids.has(a.id) ? { ...a, sent: true } : a)) }));
    try {
      const r = await api('/api/act', { brand, actions: batch.map(({ sent: _, by: _b, ...a }) => a) });
      if (get().brand !== brand) return;
      const outbox = get().outbox.filter((a) => !ids.has(a.id)); set({ outbox, online: true }); save('outbox', outbox); setBase(r.v, r.state);
      for (const x of r.results) if (!x.ok) { toast(x.error, 'bad'); const failed = [...get().failed, { text: `${batch.find((a) => a.id === x.id)?.type} : ${x.error}`, at: new Date().toISOString() }].slice(-20); set({ failed }); save('failed', failed); }
    } catch (e) {
      set((s) => ({ outbox: s.outbox.map((a) => ({ ...a, sent: false })) }));
      if (e instanceof NetworkError) { set({ online: false }); return; }
      const outbox = get().outbox.filter((a) => !ids.has(a.id)); set({ outbox, view: rebuild(get().base!, outbox) }); save('outbox', outbox); toast((e as Error).message, 'bad'); return;
    }
  }
}
export async function pull(force = false) {
  const { brand, v, session } = get(); if (!session?.user) return;
  try {
    const r = await api(`/api/state?brand=${brand}${force || !v ? '' : `&v=${v}`}`);
    if (get().brand !== brand) return;
    set({ online: true, now: today() }); if (r) { set({ team: r.team }); if (!flushing || r.v > get().v) setBase(r.v, r.state); }
    if (get().outbox.length) void flush();
  } catch (e) { if (e instanceof NetworkError) set({ online: false }); }
}
/** Affiche la dernière copie connue, puis rafraîchit : l'écran s'ouvre même sans réseau. */
export function openBrand(brand: BrandId) {
  set({ brand, base: undefined, view: undefined, v: 0, outbox: [], failed: [], focus: undefined }); try { localStorage.setItem('3pits:brand', brand); } catch { /* */ }
  document.documentElement.dataset.brand = brand;
  const s = load<{ v: number; state: State; team: User[] }>('state'), outbox = (load<Sent[]>('outbox') ?? []).map((a) => ({ ...a, sent: false }));
  set({ outbox, failed: load('failed') ?? [] }); if (s) set({ v: s.v, base: s.state, view: rebuild(s.state, outbox), team: s.team });
  void pull(true);
}
export async function start() {
  try { const s = await api<Session>('/api/session'); set({ session: s, online: true }); try { localStorage.setItem('3pits:session', JSON.stringify(s)); } catch { /* */ } if (s.user) enter(s.user); }
  catch { let s: Session | undefined; try { s = JSON.parse(localStorage.getItem('3pits:session') ?? 'null') ?? undefined; } catch { /* */ } set({ session: s ?? { user: null, demo: false, jarvis: false, mail: false, seededOn: null, profiles: [] }, online: false }); if (s?.user) enter(s.user); }
}
export const refreshSession = async () => { const s = await api<Session>('/api/session'); set({ session: s }); };
function enter(u: User) { const b = localStorage.getItem('3pits:brand') as BrandId; openBrand(u.brands.includes(b) ? b : u.brands[0]); }
export async function signIn(id: string, pin?: string) { await api('/api/session', { id, pin }); history.replaceState({ in: true }, '', '/'); await start(); }
export async function signOut() {
  await flush().catch(() => {}); if (get().outbox.length) { toast('Des actions attendent le réseau. Reconnecte-toi avant de sortir.', 'bad'); return; }
  await api('/api/session', undefined, 'DELETE'); for (const k of Object.keys(localStorage)) if (k.startsWith('3pits:')) localStorage.removeItem(k);
  set({ session: { ...get().session!, user: null }, view: undefined, base: undefined, v: 0 }); history.replaceState({}, '', '/'); await start();
}

export const useS = () => useStore((s) => s.view!);
export const useNow = () => useStore((s) => s.now);
export const useMe = () => useStore((s) => s.session!.user!);
export const useNames = () => { const t = useStore((s) => s.team); return useMemo(() => Object.fromEntries(t.map((u) => [u.id, u.name])), [t]); };
export const useDrivers = () => { const t = useStore((s) => s.team); return useMemo(() => t.filter((u) => u.role === 'livreur' && !u.off), [t]); };
export const setFocus = (f?: { kind: string; id: string }) => set({ focus: f });

/** Photo prise au téléphone : réduite avant l'envoi. */
export async function shrink(file: File | Blob, max = 1400, q = 0.82): Promise<Blob> {
  if (file.type === 'application/pdf') return file;
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new DomainError('Image illisible'); });
  const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('image'))), 'image/jpeg', q));
}
export async function upload(b: Blob, name = ''): Promise<string> {
  let r: Response; try { r = await fetch(`/api/files?brand=${get().brand}&name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'Content-Type': b.type }, body: b }); } catch { throw new NetworkError('Pas de réseau pour envoyer la photo'); }
  const j = await r.json(); if (!r.ok) throw new DomainError(j.error); return j.id;
}
