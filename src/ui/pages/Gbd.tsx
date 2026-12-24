import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { BrandId } from '@/domain/types';
import { dt0, monthShort, sum } from '@/domain/util';
import { api, openBrand } from '../store';
import { go } from '../router';
import { Btn, cx, Empty, Head, Pill } from '../kit';

interface B { id: BrandId; name: string; sold: number; soldBefore: number; received: number; spent: number; marginRate: number | null; owed: number; late: number; months: { month: string; ht: number }[]; top: { name: string; ht: number }[] }
const TINT: Record<BrandId, string> = { thedate: '#0a2e24', tamz: '#24215c' };
const pct = (a: number, b: number) => (b ? Math.round((a / b - 1) * 100) : undefined);

/** GBD : comment va chaque marque. Aucune opération ici, on entre dans un espace pour agir. */
export default function Gbd() {
  const [bs, setBs] = useState<B[]>(), [err, setErr] = useState(''); useEffect(() => { void api('/api/gbd').then((r) => setBs(r.brands)).catch((e) => setErr(e.message)); }, []);
  if (err) return <><Head title="GBD" onBack="/" /><Empty text={err} /></>; if (!bs) return <><Head title="GBD" onBack="/" /><div className="card shimmer h-60" /></>;
  const total = sum(bs, (b) => b.sold), before = sum(bs, (b) => b.soldBefore), d = pct(total, before), first = Math.min(...bs.map((b) => b.months.findIndex((m) => m.ht > 0)).map((i) => (i < 0 ? 3 : i))), max = Math.max(1, ...bs.flatMap((b) => b.months.map((m) => m.ht)));
  return <div><Head title="GBD" sub="L’ensemble des marques, ce mois-ci" onBack="/" />
    <div className="card p-4 ring-1 ring-line/70"><div className="flex flex-wrap items-end justify-between gap-3"><div><div className="text-[0.875rem] text-mute">Vendu, hors taxe</div><div className="disp num text-[1.5rem] leading-tight">{dt0(total)}</div></div>{d !== undefined && <Pill tone={d >= 0 ? 'ok' : 'warn'}>{d === 0 ? 'Comme le mois dernier' : `${d > 0 ? '+' : ''}${d} % sur le mois dernier`}</Pill>}</div>
      <div className="mt-4 flex h-2 gap-[2px] overflow-hidden rounded-full">{bs.map((b) => <span key={b.id} style={{ width: `${(100 * b.sold) / Math.max(1, total)}%`, background: TINT[b.id] }} />)}</div><div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[0.8125rem]">{bs.map((b) => <span key={b.id} className="flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: TINT[b.id] }} />{b.name}<b className="num">{Math.round((100 * b.sold) / Math.max(1, total))} %</b></span>)}</div></div>
    <div className="mt-3 grid gap-3 lg:grid-cols-2">{bs.map((b) => { const g = pct(b.sold, b.soldBefore); return <section key={b.id} data-brand={b.id} className="card ring-1 ring-line/70"><div className="px-4 pt-4"><div className="flex items-start justify-between"><h2 className="text-[0.9375rem] font-semibold">{b.name}</h2>{g !== undefined && <span className="num text-[0.8125rem] text-mute">{g >= 0 ? '+' : ''}{g} %</span>}</div><div className="disp num mt-1 text-[1.375rem] leading-tight">{dt0(b.sold)}</div></div>
      <div className="p-4"><div className="flex h-32 items-end gap-3">{b.months.slice(first).map((m, i, l) => <div key={m.month} className="flex flex-1 flex-col items-center gap-1.5"><span className="num text-[0.8125rem] font-semibold">{dt0(m.ht)}</span><span className="w-full max-w-12 rounded-t-[4px]" style={{ height: Math.max(3, (m.ht / max) * 84), background: i === l.length - 1 ? 'var(--brand2)' : 'color-mix(in srgb, var(--brand2) 32%, white)' }} /><span className="text-[0.8125rem] text-mute">{monthShort(m.month)}</span></div>)}</div>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2.5 border-t border-line pt-3.5">{([['Reçu', dt0(b.received)], ['Dépensé', dt0(b.spent)], ['On nous doit', dt0(b.owed)], ['En retard', dt0(b.late), b.late > 0], ...(b.marginRate !== null ? [['Marge sur coût', `${Math.round(b.marginRate * 100)} %`]] : []), ...(b.top[0] ? [['Le plus vendu', b.top[0].name]] : [])] as [string, string, boolean?][]).map(([k, v, bad]) => <div key={k}><dt className="text-[0.8125rem] text-mute">{k}</dt><dd className={cx('num text-[0.875rem] font-medium', bad && 'text-bad')}>{v}</dd></div>)}</dl>
        <Btn tone="soft" full className="mt-4" onClick={() => { openBrand(b.id); go('/'); }}>Entrer dans {b.name}<ArrowRight className="size-5" /></Btn></div></section>; })}</div></div>;
}
