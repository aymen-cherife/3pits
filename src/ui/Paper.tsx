import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import type { Id, Line, State } from '@/domain/types';
import { totals } from '@/domain/select';
import { dayOf, dt3, hour, numDay, qty, units } from '@/domain/util';
import { amountInWords } from '@/domain/words';
import { Logo } from './Logo';

const usePrint = create<{ node: ReactNode }>(() => ({ node: null }));
/** Ouvre directement la fenêtre d'impression : aucun PDF à télécharger. */
export const print = (node: ReactNode) => usePrint.setState({ node });
export function PrintHost() {
  const node = usePrint((s) => s.node);
  useEffect(() => { if (!node) return; const end = () => usePrint.setState({ node: null }); addEventListener('afterprint', end, { once: true }); const t = setTimeout(() => window.print(), 60); return () => { clearTimeout(t); removeEventListener('afterprint', end); }; }, [node]);
  return createPortal(<div id="print">{node}</div>, document.body);
}

const Brand = ({ s }: { s: State }) => <div><div className="disp text-[26px] leading-none" style={{ color: 'var(--brand)' }}>{s.brand === 'thedate' ? 'TheDate' : 'TAMZ'}</div><div className="mt-2 text-[12px] leading-relaxed text-mute"><div>{s.settings.legal.name}</div><div>{s.settings.legal.address}</div><div>MF : {s.settings.legal.mf}</div><div>{[s.settings.legal.phone, s.settings.legal.email].filter(Boolean).join('  ')}</div></div></div>;

export function InvoicePaper({ s, id }: { s: State; id: Id }) {
  const i = s.invoices[id], c = s.clients[i.clientId], t = totals(i.lines, i.timbre), av = i.type === 'avoir';
  return <article className="sheetbreak bg-white text-[13px] text-ink last:break-after-auto">
    <header className="flex justify-between gap-6"><Brand s={s} /><div className="text-right"><div className="disp text-[20px] leading-none">{av ? 'AVOIR' : 'FACTURE'}</div><div className="num mt-1 text-[14px] font-bold">{i.number ?? 'Brouillon'}</div><div className="num mt-2 text-[12px] leading-relaxed text-mute"><div>Date : {numDay(i.date)}</div>{av ? <div>Sur facture {s.invoices[i.refId!]?.number}</div> : <div>Échéance : {numDay(i.due)}</div>}</div></div></header>
    <div className="mt-6"><div className="text-[12px] text-mute">Client</div><div className="text-[16px] font-bold">{c?.name}</div><div className="text-[12px] text-mute">{c?.address || c?.area}{c?.mf && <div>MF : {c.mf}</div>}</div></div>
    <table className="num mt-5 w-full border-collapse"><thead><tr className="border-b-2 text-left text-[12px]" style={{ borderColor: 'var(--brand)' }}><th className="py-2 pr-2">Désignation</th><th className="px-2 text-right">Qté</th><th className="px-2 text-right">PU HT</th><th className="px-2 text-right">TVA</th><th className="py-2 pl-2 text-right">Total HT</th></tr></thead>
      <tbody>{i.lines.map((l, k) => <tr key={k} className="border-b border-line" style={{ breakInside: 'avoid' }}><td className="py-2 pr-2">{l.label}</td><td className="px-2 text-right">{qty(l.q)}</td><td className="px-2 text-right">{dt3(l.price)}</td><td className="whitespace-nowrap px-2 text-right">{l.tva} %</td><td className="py-2 pl-2 text-right">{dt3(Math.round(l.q * l.price))}</td></tr>)}</tbody></table>
    <div className="mt-4 flex justify-end" style={{ breakInside: 'avoid' }}><table className="num w-[260px]"><tbody><tr><td className="py-1 text-mute">Total HT</td><td className="text-right">{dt3(t.net)}</td></tr>{t.vat.map((v) => <tr key={v.rate}><td className="py-1 text-mute">TVA {v.rate} %</td><td className="text-right">{dt3(v.amount)}</td></tr>)}{!!t.timbre && <tr><td className="py-1 text-mute">Timbre fiscal</td><td className="text-right">{dt3(t.timbre)}</td></tr>}<tr className="border-t-2 text-[16px] font-bold" style={{ borderColor: 'var(--brand)' }}><td className="py-2">Total TTC</td><td className="text-right">{dt3(t.total)} DT</td></tr></tbody></table></div>
    <p className="mt-4">{av ? 'Arrêté le présent avoir' : 'Arrêtée la présente facture'} à la somme de : {amountInWords(t.total)}.</p>{i.note && <p className="mt-2 text-mute">{i.note}</p>}{s.settings.legal.rib && <p className="mt-2 text-mute">RIB : {s.settings.legal.rib}</p>}
  </article>;
}
/** Document qui accompagne la marchandise sur la route. Créé tout seul au chargement. */
export function RoadPaper({ s, load, driver, plate }: { s: State; load: { at: string; lines: Line[]; paper: string }; driver: string; plate?: string }) {
  return <article className="bg-white text-[13px] text-ink"><header className="flex justify-between gap-6"><Brand s={s} /><div className="text-right"><div className="disp text-[20px] leading-none">BON DE SORTIE</div><div className="num mt-1 text-[14px] font-bold">{load.paper}</div><div className="num mt-2 text-[12px] text-mute"><div>{numDay(dayOf(load.at))} à {hour(load.at)}</div></div></div></header>
    <p className="mt-5">Marchandises transportées par <b>{driver}</b>, véhicule <b className="num">{plate || 'immatriculation à compléter'}</b>.</p>
    <table className="num mt-4 w-full border-collapse"><thead><tr className="border-b-2 text-left text-[12px]" style={{ borderColor: 'var(--brand)' }}><th className="py-2">Désignation</th><th className="text-right">Quantité</th></tr></thead><tbody>{load.lines.map((l) => <tr key={l.p} className="border-b border-line"><td className="py-2">{s.products[l.p]?.name}</td><td className="text-right">{qty(l.q)}</td></tr>)}<tr className="font-bold"><td className="py-2">Total</td><td className="text-right">{qty(units(load.lines))}</td></tr></tbody></table></article>;
}
export { Logo };
