import { useEffect, useRef, useState } from 'react';
import type { Map as LMap, LayerGroup } from 'leaflet';
import type { Stop } from '@/domain/types';
import { clientName } from '@/domain/select';
import { hour } from '@/domain/util';
import { useS } from '../store';
import { go } from '../router';
import 'leaflet/dist/leaflet.css';

/** La tournée sur une carte. Sami n'est jamais suivi : on montre le dernier arrêt qu'il a validé. */
export default function Carte({ stops, className }: { stops: Stop[]; className?: string }) {
  const s = useS(), box = useRef<HTMLDivElement>(null), map = useRef<LMap>(undefined), layer = useRef<LayerGroup>(undefined), [L, setL] = useState<typeof import('leaflet')>();
  const road = [...stops.filter((x) => x.result).sort((a, b) => a.result!.at.localeCompare(b.result!.at)), ...stops.filter((x) => x.status === 'prevu')], pts = road.map((x) => ({ x, c: s.clients[x.clientId] })).filter(({ c }) => c?.lat && c.lng), last = pts.filter(({ x }) => x.result).at(-1), key = pts.map(({ x }) => x.id + x.status).join();
  useEffect(() => { let off = false; void import('leaflet').then((m) => { if (!off) setL((m as any).default ?? m); }); return () => { off = true; map.current?.remove(); map.current = undefined; }; }, []);
  useEffect(() => {
    if (!L || !box.current) return;
    if (!map.current) { map.current = L.map(box.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false }).setView([36.84, 10.23], 11); map.current.attributionControl.setPrefix(false); L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(map.current); layer.current = L.layerGroup().addTo(map.current); }
    const g = layer.current!, css = getComputedStyle(document.documentElement), brand = css.getPropertyValue('--brand2').trim(); g.clearLayers();
    const ll = pts.map(({ c }) => [c.lat!, c.lng!] as [number, number]), k = last ? pts.indexOf(last) : -1;
    if (ll.length > 1) { L.polyline(ll, { color: brand, weight: 2, dashArray: '4 6', opacity: 0.7 }).addTo(g); if (k > 0) L.polyline(ll.slice(0, k + 1), { color: brand, weight: 3 }).addTo(g); }
    pts.forEach(({ x }, i) => { const done = !!x.result, el = document.createElement('span'); el.textContent = done ? '✓' : String(road.indexOf(x) + 1); el.className = `pin${done ? ' pin-ok' : ''}${i === k ? ' pin-here' : ''}`; const m = L.marker(ll[i], { icon: L.divIcon({ html: el, className: '', iconSize: [22, 22] }), keyboard: true, title: clientName(s, x.clientId) }); m.on('click', () => go(`/passage/${x.id}`)); m.addTo(g); });
    if (ll.length) map.current.fitBounds(ll, { padding: [26, 26], maxZoom: 14 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L, key]);
  if (!pts.length) return null;
  return <figure className={className}><div ref={box} className="isolate h-full min-h-44 w-full bg-soft" /><figcaption className="px-3 py-1.5 text-[0.75rem] text-mute">{last ? `Vu chez ${clientName(s, last.x.clientId)} à ${hour(last.x.result!.at)}` : 'Pas encore parti'}</figcaption></figure>;
}
