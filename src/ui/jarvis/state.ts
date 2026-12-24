import { create } from 'zustand';
import type { Card, Chunk } from '@/server/jarvis/agent';
import { DomainError, type State } from '@/domain/types';
import { clientName } from '@/domain/select';
import { shortDay, uid } from '@/domain/util';
import { api, flush, NetworkError, pull, shrink, toast, upload, useStore } from '../store';
import { describe, readTables, type Table } from '../table';
import { record, say, stopSpeaking, unlockSound, type Recording } from './voice';

export interface Msg { id: string; who: 'moi' | 'jarvis'; text: string; cards?: Card[]; img?: string; has?: string; bad?: boolean }
export interface Focus { kind: string; id: string }
export interface Attached { name: string; url?: string; image?: { data: string; mime: string; fileId?: string }; tables?: Table[] }
interface J { open: boolean; aim: boolean; msgs: Msg[]; status?: string; focus: Focus[]; attached?: Attached; loading: boolean; rec?: Recording; recAt?: number; tables?: Table[]; speaking: boolean; for?: string; busyFile: boolean }
export const useJarvis = create<J>(() => ({ open: false, aim: false, msgs: [], focus: [], loading: false, speaking: false, busyFile: false }));
const set = useJarvis.setState, get = useJarvis.getState;

const who = () => { const s = useStore.getState(); return `${s.session?.user?.id}:${s.brand}`; };
export async function loadChat() {
  const k = who(); if (get().for === k) return; set({ for: k, msgs: [], focus: [], attached: undefined, tables: undefined });
  try { const r = await api(`/api/jarvis?brand=${useStore.getState().brand}`); if (who() !== k) return; const old: Msg[] = r.messages.map((m: any) => ({ id: String(m.id), who: m.role === 'user' ? 'moi' : 'jarvis', text: m.body.text ?? '', cards: m.body.cards, img: m.body.img && `/api/files/${m.body.img}`, has: m.body.has })); set((s) => ({ msgs: [...old, ...s.msgs] })); } catch { set({ for: undefined }); }
}
export async function clearChat() { try { await api(`/api/jarvis?brand=${useStore.getState().brand}`, undefined, 'DELETE'); set({ msgs: [] }); } catch (e) { toast((e as Error).message, 'bad'); } }
export const openJarvis = (more: Partial<J> = {}) => { set({ open: true, ...more }); void loadChat(); };
export const closeJarvis = () => { stopSpeaking(); set({ open: false, speaking: false }); };

export function focusName(s: State, f: Focus): string | undefined {
  switch (f.kind) { case 'client': return s.clients[f.id]?.name; case 'product': return s.products[f.id]?.name; case 'material': return s.materials[f.id]?.name; case 'task': return s.tasks[f.id]?.title; case 'invoice': return s.invoices[f.id] && (s.invoices[f.id].number ?? `Brouillon ${clientName(s, s.invoices[f.id].clientId)}`); case 'purchase': return s.purchases[f.id]?.supplier; case 'stop': return s.stops[f.id] && `${clientName(s, s.stops[f.id].clientId)}, ${shortDay(s.stops[f.id].date)}`; }
}
const b64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(new DomainError('Fichier illisible')); r.readAsDataURL(b); });
export async function attach(f?: File) {
  if (!f) return; openJarvis({ busyFile: true });
  try {
    if (/\.(xlsx|csv|tsv|txt)$/i.test(f.name)) { const tables = await readTables(f); set({ attached: { name: f.name, tables }, tables }); }
    else if (f.type.startsWith('image/') || f.type === 'application/pdf') { const b = await shrink(f); if (b.size > 3.2e6) throw new DomainError('Fichier trop lourd (3 Mo maximum)'); const [data, fileId] = await Promise.all([b64(b), upload(b, f.name)]); set({ attached: { name: f.name, url: b.type === 'application/pdf' ? undefined : URL.createObjectURL(b), image: { data, mime: b.type, fileId } } }); }
    else throw new DomainError('Une photo, un PDF, un Excel ou un CSV');
  } catch (e) { toast((e as Error).message, 'bad'); } set({ busyFile: false });
}

let running = false;
export async function askJarvis(text: string, opt: { audio?: { data: string; mime: string } } = {}) {
  const st = useStore.getState(), a = get().attached; if (!text.trim() && !opt.audio && !a) return;
  openJarvis(); if (running) return toast('Je finis la demande d’avant'); running = true; await loadChat();
  const mine: Msg = { id: uid(), who: 'moi', text: text.trim(), img: a?.url, has: a && !a.url ? a.name : undefined }, his: Msg = { id: uid(), who: 'jarvis', text: '', cards: [] }, focus = [...get().focus, ...(st.focus && !get().focus.some((f) => f.id === st.focus!.id) ? [st.focus] : [])].slice(0, 5);
  set((s) => ({ msgs: [...s.msgs, mine], status: opt.audio ? 'J’écoute' : 'Je réfléchis', attached: undefined, focus: [] }));
  const patch = (id: string, x: Partial<Msg>) => set((s) => ({ msgs: s.msgs.map((m) => (m.id === id ? { ...m, ...x } : m)) })), show = () => { if (!get().msgs.some((m) => m.id === his.id)) set((s) => ({ msgs: [...s.msgs, his] })); };
  try {
    await flush();
    const r = await fetch('/api/jarvis', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brand: st.brand, text: text.trim(), image: a?.image, audio: opt.audio, tables: a?.tables && describe(a.tables), path: location.pathname + location.search, focus, voice: !!opt.audio && !!st.view?.settings.voice }) }).catch(() => { throw new NetworkError('Pas de réseau. Ta demande n’est pas partie.'); });
    if (!r.ok || !r.body) throw new DomainError((await r.json().catch(() => ({}))).error ?? 'Jarvis est indisponible');
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', ended = false;
    const on = (c: Chunk) => {
      if (c.t === 'status') set({ status: c.text }); else if (c.t === 'heard') patch(mine.id, { text: c.text });
      else if (c.t === 'card') { show(); his.cards = [...his.cards!.filter((x) => x.id !== c.card.id), c.card]; patch(his.id, { cards: his.cards }); if (c.card.kind === 'done') void pull(); }
      else if (c.t === 'text') { show(); patch(his.id, { text: c.text }); if (opt.audio && st.view?.settings.voice && get().open) { set({ speaking: true }); void say(c.text).finally(() => set({ speaking: false })); } }
      else if (c.t === 'error') { show(); patch(his.id, { text: c.text, bad: true }); } else ended = true;
    };
    for (;;) { const { done, value } = await rd.read(); buf += dec.decode(value, { stream: !done }); const ls = buf.split('\n'); buf = ls.pop()!; for (const l of ls) if (l) on(JSON.parse(l)); if (done) break; }
    if (!ended) throw new NetworkError('La réponse s’est coupée. Regarde l’historique avant de recommencer.');
  } catch (e) { show(); patch(his.id, { text: (e as Error).message, bad: true }); if (e instanceof NetworkError && text && !opt.audio) patch(mine.id, { text }); }
  if (opt.audio && !get().msgs.find((m) => m.id === mine.id)?.text) patch(mine.id, { text: 'Message vocal' });
  running = false; set({ status: undefined }); void pull(true);
}

let starting: Promise<Recording> | undefined;
export async function talkStart() {
  if (get().rec || starting || running) return; if (!useStore.getState().session?.jarvis) return openJarvis(); stopSpeaking(); unlockSound();
  try { starting = record(() => void talkStop()); const rec = await starting; set({ rec, recAt: Date.now() }); } catch (e) { toast((e as Error).message, 'bad'); } finally { starting = undefined; }
}
export async function talkStop(cancel = false) {
  if (starting) await starting.catch(() => {}); await Promise.resolve(); const { rec, recAt } = get(); if (!rec) return; set({ rec: undefined, recAt: undefined });
  try { const a = await rec.stop(cancel); if (cancel || !a) return; if (Date.now() - (recAt ?? 0) < 500) return toast('Garde le doigt appuyé pendant que tu parles'); await askJarvis('', { audio: a }); } catch (e) { toast((e as Error).message, 'bad'); }
}
