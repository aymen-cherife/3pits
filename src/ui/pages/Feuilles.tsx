import type { Day, State, Stop } from '@/domain/types';
import { clientName, plannedUnits, type supply } from '@/domain/select';
import { longDay, plural, qty, sayDay, sum } from '@/domain/util';

const H = ({ t, sub }: { t: string; sub: string }) => <header className="mb-5"><h1 className="disp text-[22px]">{t}</h1><p className="text-[13px] text-mute first-letter:uppercase">{sub}</p></header>;
const td = 'border-b border-line py-2 align-top';

/** Feuille de tournée : ce qu'on charge, puis les arrêts dans l'ordre. Pour le dépôt et pour le van. */
export function RoadSheet({ s, d, stops, load, who }: { s: State; d: Day; stops: Stop[]; load: ReturnType<typeof supply>; who: string }) {
  return <div className="text-[13px]"><H t={`Tournée${who ? ` de ${who}` : ''}`} sub={`${longDay(d)}, ${plural(stops.length, 'arrêt')}`} />
    {load.length > 0 && <><h2 className="mb-1 font-semibold">À charger, {plural(sum(load, (r) => r.total), 'article')}</h2><table className="num mb-6 w-full"><tbody>{load.map((r) => <tr key={r.p}><td className={`${td} w-6`}><span className="block size-3.5 rounded-[3px] border border-mute" /></td><td className={td}>{s.products[r.p]?.name}</td><td className={`${td} text-right font-semibold`}>{qty(r.total)}</td></tr>)}</tbody></table></>}
    <h2 className="mb-1 font-semibold">Arrêts</h2><table className="w-full"><tbody>{stops.map((x, i) => { const c = s.clients[x.clientId]; return <tr key={x.id} style={{ breakInside: 'avoid' }}><td className={`${td} num w-7 font-semibold`}>{i + 1}</td><td className={td}><b className="font-semibold">{clientName(s, x.clientId)}</b><div className="text-mute">{[c?.area, c?.address, c?.phone].filter(Boolean).join(', ')}</div>{(x.note || c?.driverNote) && <div>{x.note || c?.driverNote}</div>}</td><td className={`${td} num pl-3`}>{x.planned.map((l) => `${qty(l.q)} ${s.products[l.p]?.name}`).join(', ') || 'Passage, regarder le rayon'}</td><td className={`${td} num whitespace-nowrap pl-3 text-right`}>{x.promise ? `avant ${x.promise}` : plannedUnits(x) || ''}</td></tr>; })}</tbody></table></div>;
}
/** Feuille d'atelier : quoi fabriquer, combien, pour quand. */
export function MakeSheet({ s, rows, now }: { s: State; rows: ReturnType<typeof supply>; now: Day }) {
  return <div className="text-[13px]"><H t="À fabriquer" sub={longDay(now)} /><table className="num w-full"><thead><tr className="text-left text-mute"><th className={td} /><th className={`${td} font-medium`}>Produit</th><th className={`${td} text-right font-medium`}>Combien</th><th className={`${td} text-right font-medium`}>Première livraison</th></tr></thead><tbody>{rows.map((r) => <tr key={r.p}><td className={`${td} w-6`}><span className="block size-3.5 rounded-[3px] border border-mute" /></td><td className={td}>{s.products[r.p]?.name}</td><td className={`${td} text-right text-[16px] font-semibold`}>{qty(r.missing)}</td><td className={`${td} text-right`}>{sayDay(r.rows.map((x) => x.stop.date).sort()[0], now)}</td></tr>)}</tbody></table></div>;
}
