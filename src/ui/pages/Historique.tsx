import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { addDays, dayOf, hour, match, sayDay } from '@/domain/util';
import { undo, useNames, useNow, useS } from '../store';
import { Btn, Empty, Face, Head, List, Row, SearchBox, Section } from '../kit';

export default function Historique() {
  const s = useS(), names = useNames(), now = useNow(), [q, setQ] = useState(''), ls = s.log.filter((l) => match(q, l.text, names[l.by], l.via)).slice().reverse(), days = [...new Set(ls.map((l) => dayOf(l.at)))];
  return <div className="mx-auto max-w-[860px]"><Head big title="Historique" sub="Qui a fait quoi. Tout s’annule, sauf les factures émises." onBack="/" /><SearchBox value={q} onChange={setQ} placeholder="Client, produit, personne" />
    <div className="mt-6">{days.map((d) => <Section key={d} title={<span className="first-letter:uppercase inline-block">{sayDay(d, now)}</span>}><List>{ls.filter((l) => dayOf(l.at) === d).map((l) => <Row key={l.id} left={<Face name={names[l.by] ?? '?'} size={36} />} title={<span className="text-[16px] font-medium">{l.text}</span>} sub={<span className="inline-flex items-center gap-1">{names[l.by]} à {hour(l.at)}{l.via && <><Sparkles className="ml-1 size-3.5" />avec Jarvis</>}</span>} right={!l.locked && d >= addDays(now, -7) ? <Btn size="sm" tone="ghost" onClick={() => void undo(l.id)}>Annuler</Btn> : undefined} />)}</List></Section>)}{!ls.length && <Empty text="Rien ne correspond." />}</div></div>;
}
