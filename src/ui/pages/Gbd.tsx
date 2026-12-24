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
  if (err) return <><Head big title="GBD" onBack="/" /><Empty text={err} /></>; if (!bs) return <><Head big title="GBD" onBack="/" /><div className="card shimmer h-60" /></>;
  const total = sum(bs, (b) => b.sold), before = sum(bs, (b) => b.soldBefore), d = pct(total, before), max = Math.max(1, ...bs.flatMap((b) => b.months.map((m) => m.ht)));
  return <div className="mx-auto max-w-[1080px]"><Head big title="GBD" sub="L’ensemble des marques, ce mois-ci" onBack="/" />
    <div className="card p-6"><div className="flex flex-wrap items-end justify-between gap-3"><div><div className="text-[15.5px] text-mute">Vendu, hors taxe</div><div className="disp num mt-1 text-[46px] leading-none">{dt0(total)}</div></div>{d !== undefined && <Pill tone={d >= 0 ? 'ok' : 'warn'}>{d === 0 ? 'Comme le mois dernier' : `${d > 0 ? '+' : ''}${d} % sur le mois dernier`}</Pill>}</div>
      <div className="mt-6 flex h-4 gap-[2px] overflow-hidden rounded-full">{bs.map((b) => <span key={b.id} style={{ width: `${(100 * b.sold) / Math.max(1, total)}%`, background: TINT[b.id] }} />)}</div><div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[16px]">{bs.map((b) => <span key={b.id} className="flex items-center gap-2"><span className="size-3 rounded-full" style={{ background: TINT[b.id] }} />{b.name}<b className="num">{Math.round((100 * b.sold) / Math.max(1, total))} %</b></span>)}</div></div>
    <div className="mt-3 grid gap-3 lg:grid-cols-2">{bs.map((b) => { const g = pct(b.sold, b.soldBefore); return <section key={b.id} data-brand={b.id} className="overflow-hidden rounded-[26px] bg-white"><div className="bg-brand p-5 text-white"><div className="flex items-start justify-between"><h2 className="disp text-[26px] leading-none">{b.name}</h2>{g !== undefined && <span className="num rounded-lg bg-white/14 px-2.5 py-1 text-[14.5px] font-semibold">{g >= 0 ? '+' : ''}{g} %</span>}</div><div className="disp num mt-5 text-[36px] leading-none">{dt0(b.sold)}</div></div>
      <div className="p-5"><div className="flex h-36 items-end gap-3">{b.months.map((m, i) => <div key={m.month} className="flex flex-1 flex-col items-center gap-1.5"><span className="num text-[14px] font-semibold">{dt0(m.ht)}</span><span className="w-full max-w-12 rounded-t-[4px]" style={{ height: Math.max(3, (m.ht / max) * 84), background: i === 3 ? 'var(--brand2)' : 'color-mix(in srgb, var(--brand2) 32%, white)' }} /><span className="text-[14px] text-mute">{monthShort(m.month)}</span></div>)}</div>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5">{([['Reçu', dt0(b.received)], ['Dépensé', dt0(b.spent)], ['On nous doit', dt0(b.owed)], ['En retard', dt0(b.late), b.late > 0], ...(b.marginRate !== null ? [['Marge sur coût', `${Math.round(b.marginRate * 100)} %`]] : []), ...(b.top[0] ? [['Le plus vendu', b.top[0].name]] : [])] as [string, string, boolean?][]).map(([k, v, bad]) => <div key={k}><dt className="text-[15px] text-mute">{k}</dt><dd className={cx('num text-[18px] font-bold', bad && 'text-bad')}>{v}</dd></div>)}</dl>
        <Btn full className="mt-6" onClick={() => { openBrand(b.id); go('/'); }}>Entrer dans {b.name}<ArrowRight className="size-5" /></Btn></div></section>; })}</div></div>;
}
