import { useMemo, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { AnimatePresence } from 'motion/react';
import { Factory, Hash, PackageMinus, RotateCcw, ShoppingBag, Trash2 } from 'lucide-react';
import type { Client, Day, Id, Line, PayMethod, SaleMode, State } from '@/domain/types';
import { accounts, childrenOf, emptyAccount, expectedOrders, invoiceTotal, lastVisits, priceFor, rootOf, unbilledStops, linesTTC, clientName } from '@/domain/select';
import { addDays, dt, dt0, ht, qty, sayDay, shortDay, slug, sum, ttc, uid, units, weekday, norm } from '@/domain/util';
import { act, api, NetworkError, pull, toast, useDrivers, useMe, useNow, useS, useStore } from './store';
import { go } from './router';
import { Area, Btn, Chip, ClientPicker, cx, Field, FileLink, Group, Input, Lines, List, Money, Num, PhotoField, Row, SearchBox, Select, Sheet, Tabs, Thumb, Toggle } from './kit';

type Forms = {
  order: { clientId?: Id; date?: Day; time?: string; stopId?: Id; lines?: Line[]; parent?: Id }; pay: { clientId?: Id; invoiceId?: Id; amount?: number };
  stock: { productId?: Id; mode?: string }; material: { id?: Id; values?: any }; matmove: { id: Id }; buy: { id?: Id; values?: any; kind?: 'matiere' | 'frais' };
  client: { id?: Id; values?: any; parent?: Id }; product: { id?: Id; values?: any }; task: { id?: Id; date?: Day; kind?: string; clientId?: Id; values?: any };
  invoice: { clientId?: Id }; mail: { ids: Id[]; to?: string; subject?: string; message?: string }; price: { clientId: Id }; more: Record<string, never>;
};
type Open = { [K in keyof Forms]: { name: K; props: Forms[K]; onSaved?: () => void } }[keyof Forms];
export const useForm = create<{ stack: Open[] }>(() => ({ stack: [] }));
export function openForm<K extends keyof Forms>(name: K, props: Forms[K] = {} as Forms[K], onSaved?: () => void) { useForm.setState((s) => ({ stack: [...s.stack, { name, props, onSaved } as Open] })); }
const pop = () => useForm.setState((s) => ({ stack: s.stack.slice(0, -1) }));

export function FormHost() {
  const stack = useForm((s) => s.stack);
  return <AnimatePresence>{stack.map((f, i) => { const C = FORMS[f.name] as any; return <C key={`${f.name}${i}`} {...f.props} done={() => { pop(); f.onSaved?.(); }} close={pop} />; })}</AnimatePresence>;
}
type End = { done: () => void; close: () => void };

export function DayPick({ value, onChange, past, label = 'Quand' }: { value?: Day; onChange: (d: Day) => void; past?: boolean; label?: ReactNode }) {
  const now = useNow(), days = past ? [0, -1, -2].map((n) => addDays(now, n)) : [0, 1, 2, 3, 4].map((n) => addDays(now, n)).filter((d) => weekday(d) !== 6 || d === now);
  const cap = (x: string) => x[0].toUpperCase() + x.slice(1), other = value && !days.includes(value);
  return <Group label={label}><div className="noscroll -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0.5 lg:pt-0.5">{days.map((d) => <Chip key={d} on={value === d} onClick={() => onChange(d)}>{cap(sayDay(d, now).replace(' dernier', ''))}</Chip>)}
    <label className={cx('press relative grid h-9 shrink-0 cursor-pointer place-items-center rounded-lg px-3 text-[0.875rem] font-medium lg:h-8 lg:text-[0.8125rem]', other ? 'bg-brand text-white' : 'bg-white ring-1 ring-inset ring-line')}>{other ? shortDay(value!) : 'Autre date'}<input type="date" aria-label="Autre date" value={value ?? ''} onChange={(e) => e.target.value && onChange(e.target.value)} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* */ } }} className="absolute inset-0 cursor-pointer opacity-0" /></label></div></Group>;
}
const usualFor = (s: State, c?: Id) => (c ? [...new Set(lastVisits(s, c, 4).flatMap((x) => x.result!.delivered.map((l) => l.p)))] : []);
export const boxStep = (s: State, c: Id | undefined) => () => (c && s.clients[c]?.kind === 'magasin' ? 6 : 1);

function Order({ clientId, date, time: t0, stopId, parent, lines: l0, done, close }: Forms['order'] & End) {
  const s = useS(), now = useNow(), me = useMe(), drivers = useDrivers(), old = stopId ? s.stops[stopId] : undefined, exp = useMemo(() => expectedOrders(s, now).sort((a, b) => Number(!!a.next) - Number(!!b.next)), [s, now]);
  const usualLines = (id?: Id) => (id && s.clients[id]?.mode === 'commande' ? exp.find((e) => e.clientId === id)?.lines ?? lastVisits(s, id, 5).find((x) => x.planned.length)?.planned ?? [] : []);
  const [c, setC] = useState(old?.clientId ?? clientId), [ls, setL] = useState<Line[]>(old?.planned ?? l0 ?? usualLines(clientId)), [d, setD] = useState<Day>(old?.date ?? date ?? (weekday(addDays(now, 1)) === 6 ? addDays(now, 2) : addDays(now, 1)));
  const [drv, setDrv] = useState(old?.driverId ?? drivers[0]?.id), [time, setT] = useState(old?.time ?? t0 ?? ''), [promise, setP] = useState(old?.promise ?? ''), [note, setN] = useState(old?.note ?? ''), [same, setSame] = useState(!old && !l0);
  const ttcOf = (p: Id) => ttc(priceFor(s, c!, p), s.products[p]?.tva ?? 19), total = c ? sum(ls, (l) => l.q * ttcOf(l.p)) : 0, last = c ? lastVisits(s, c, 5).find((x) => x.planned.length) : undefined;
  const pick = (id?: Id) => { setC(id); setSame(!!id); setL(usualLines(id)); };
  const save = () => {
    const r = old ? act('stop.update', { id: old.id, date: d, driverId: drv, lines: ls, time: time || null, promise: promise || null, note: note || null })
      : act('stop.plan', { id: uid(), clientId: c, date: d, driverId: drv, lines: ls, time: time || undefined, promise: promise || undefined, note: note || undefined, special: units(ls) >= 150 || undefined }, { open: `/aujourdhui?vue=jour&jour=${d}` });
    if (r) done();
  };
  return <Sheet title={old ? 'Modifier la livraison' : 'Nouvelle livraison'} onClose={close} wide foot={c && <div className="flex items-center gap-3"><div className="min-w-0 flex-1"><span className="num text-[1rem] font-semibold">{dt(total)}</span><span className="ml-2 text-[0.8125rem] text-mute">{ls.length ? `${qty(units(ls))} articles, TTC` : 'Sans produit : simple passage'}</span></div>{old && me.role === 'manager' && <Btn tone="bad" onClick={() => { if (act('stop.cancel', { id: old.id })) done(); }}>Annuler la livraison</Btn>}<Btn size="lg" onClick={save}>{old ? 'Enregistrer' : 'Prévoir'}</Btn></div>}>
    <div className="space-y-4">
      <ClientPicker value={c} first={exp.map((e) => e.clientId)} note={(id) => { const e = exp.find((x) => x.clientId === id); return e?.next ? `prévu ${sayDay(e.next, now)}` : e?.due && e.due < now ? 'à revoir' : e?.last ? `vu ${sayDay(e.last, now)}` : ''; }} filter={(x) => (parent ? x.parent === parent : !(x.kind === 'enseigne' && childrenOf(s, x.id).length))} label={parent ? `Quel magasin ${clientName(s, parent)} ?` : undefined} onChange={pick} onCreate={(name) => { const id = `${slug(name)}-${uid().slice(0, 4)}`; if (act('client.save', { id, name, kind: 'epicerie', mode: 'commande' })) setC(id); }} />
      {c && <><DayPick value={d} onChange={setD} label="Livrer" />
        <Group label={<span className="flex items-baseline justify-between"><span>Produits</span>{same && last && ls.length > 0 && <span className="font-normal">repris du {shortDay(last.date)}, <button type="button" className="text-brand2" onClick={() => { setL([]); setSame(false); }}>vider</button></span>}</span>}><Lines value={ls} onChange={setL} usual={usualFor(s, c)} stock step={boxStep(s, c)} unit={ttcOf} price={(p) => dt(ttcOf(p))} /></Group>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-[132px_132px_1fr]"><Field label="Passer vers"><Input type="time" value={time} onChange={(e) => setT(e.target.value)} /></Field><Field label="Promis avant"><Input type="time" value={promise} onChange={(e) => setP(e.target.value)} /></Field><Field label="Note pour le livreur" className="max-lg:col-span-2"><Input value={note} onChange={(e) => setN(e.target.value)} /></Field></div>
        {drivers.length > 1 && <Group label="Livreur"><div className="flex gap-1.5">{drivers.map((u) => <Chip key={u.id} on={drv === u.id} onClick={() => setDrv(u.id)}>{u.name}</Chip>)}</div></Group>}</>}
    </div></Sheet>;
}

export const METHODS: Record<PayMethod, string> = { especes: 'Espèces', cheque: 'Chèque', virement: 'Virement', traite: 'Traite', retenue: 'Retenue à la source' };
function Pay({ clientId, invoiceId, amount, done, close }: Forms['pay'] & End) {
  const s = useS(), now = useNow(), inv = invoiceId ? s.invoices[invoiceId] : undefined, [c, setC] = useState(inv?.clientId ?? clientId);
  const acc = useMemo(() => accounts(s), [s]), a = c ? acc[rootOf(s, c)] ?? emptyAccount : emptyAccount, target = invoiceId ? a.items.find((i) => i.id === invoiceId)?.left : a.balance;
  const [m, setM] = useState<number | undefined>(amount), [how, setHow] = useState<PayMethod>(s.clients[c ?? '']?.kind === 'epicerie' ? 'especes' : 'virement'), [ref, setRef] = useState(''), [d, setD] = useState(now);
  return <Sheet title="Encaisser" onClose={close} foot={<Btn full size="lg" disabled={!c || !m} onClick={() => { if (act('payment.add', { id: uid(), clientId: c, amount: m, method: how, date: d, invoiceId, ref: ref || undefined })) done(); }}>{m ? `Encaisser ${dt(m)}` : 'Encaisser'}</Btn>}>
    <div className="space-y-4"><ClientPicker value={c} onChange={setC} />
      {c && <><div className="card flex items-center justify-between gap-3 p-4"><div><div className="text-[0.875rem] text-mute">{inv ? `Reste sur ${inv.number}` : a.balance < 0 ? 'Avance du client' : 'Doit en tout'}</div><div className="disp num text-[1.25rem]">{dt(Math.abs(target ?? 0))}</div></div>{(target ?? 0) > 0 && <Btn tone="mint" size="sm" onClick={() => setM(target)}>Tout payé</Btn>}</div>
        <Field label="Montant reçu"><Money value={m} onChange={setM} className="h-11 text-[1.1875rem] font-semibold" /></Field>
        <Group label="Comment"><div className="flex flex-wrap gap-2">{(Object.keys(METHODS) as PayMethod[]).map((k) => <Chip key={k} on={how === k} onClick={() => setHow(k)}>{METHODS[k]}</Chip>)}</div></Group>
        {how !== 'especes' && <Field label="Numéro (facultatif)"><Input value={ref} onChange={(e) => setRef(e.target.value)} /></Field>}
        <DayPick past value={d} onChange={setD} label="Reçu" /></>}</div></Sheet>;
}

const SRC = [['production', 'Fabriqué', Factory], ['achat', 'Acheté', ShoppingBag], ['retour', 'Retour client', RotateCcw], ['recomptage', 'Compter', Hash], ['casse', 'Perdu, cassé', PackageMinus]] as const;
function Stock({ productId, mode, done, close }: Forms['stock'] & End) {
  const s = useS(), now = useNow(), [p, setP] = useState(productId), [src, setSrc] = useState(mode ?? 'production'), [n, setN] = useState<number | undefined>(), [c, setC] = useState<Id>(), [q, setQ] = useState('');
  const pr = p ? s.products[p] : undefined, have = p ? s.stock[p] ?? 0 : 0, set = src === 'recomptage', next = n === undefined ? undefined : set ? n : src === 'casse' ? have - n : have + n;
  const list = Object.values(s.products).filter((x) => !x.archived && norm(x.name + x.cat).includes(norm(q))).sort((a, b) => b.low - a.low);
  const save = () => { const r = src === 'production' ? act('production.done', { id: uid(), productId: p, q: n, date: now }) : act('stock.move', { productId: p, mode: set ? 'set' : src === 'casse' ? 'remove' : 'add', q: n, reason: src, clientId: src === 'retour' ? c : undefined }); if (r) done(); };
  return <Sheet title={pr ? pr.name : 'Stock'} onClose={close} foot={pr && <div className="flex items-center gap-4"><div className="flex-1 text-[0.875rem] text-mute">Total après<div className="disp num text-[1.1875rem] leading-tight text-ink">{next === undefined ? qty(have) : qty(next)}</div></div><Btn size="lg" disabled={n === undefined || (!set && !n)} onClick={save}>Enregistrer</Btn></div>}>
    {!pr ? <><SearchBox value={q} onChange={setQ} placeholder="Quel produit ?" /><List className="mt-3">{list.slice(0, 40).map((x) => <Row key={x.id} left={<Thumb p={x} size={32} />} title={x.name} right={<span className="num font-semibold text-mute">{qty(s.stock[x.id] ?? 0)}</span>} onClick={() => setP(x.id)} />)}</List></>
      : <div className="space-y-4"><div className="grid grid-cols-3 gap-2">{SRC.map(([k, t, I]) => <button key={k} type="button" aria-pressed={src === k} onClick={() => setSrc(k)} className={cx('press flex h-9 items-center justify-center gap-1.5 rounded-lg px-1 text-center text-[0.8125rem] font-medium leading-tight', src === k ? 'bg-brand text-white' : 'bg-white ring-1 ring-inset ring-line')}><I className="size-3.5" />{t}</button>)}</div>
        <Field label={set ? 'Il y en a combien en vrai ?' : 'Combien ?'} hint={`${qty(have)} notés au dépôt`}><Num value={n} onChange={setN} dec={0} autoFocus className="h-10 !text-[1.0625rem] font-semibold" /></Field>
        {src === 'retour' && <ClientPicker label="Rapporté par" value={c} onChange={setC} />}
        {src === 'production' && s.settings.recipes && s.recipes[p!] && <p className="text-[0.875rem] text-mute">Les matières de la recette sortent toutes seules.</p>}</div>}</Sheet>;
}

const byPos = (o: Record<string, { name: string; archived?: boolean }>) => Object.entries(o).filter(([, x]) => !x.archived).sort((a, b) => a[1].name.localeCompare(b[1].name));
function Buy({ id, values, kind, done, close }: Forms['buy'] & End) {
  const s = useS(), now = useNow(), old = id ? s.purchases[id] : undefined, v = { ...old, ...values };
  const [k, setK] = useState<'matiere' | 'frais'>(v.kind ?? kind ?? 'matiere'), [sup, setSup] = useState(v.supplier ?? ''), [label, setLabel] = useState(v.label ?? ''), [ls, setLs] = useState<{ m: Id; q?: number }[]>(v.lines?.length ? v.lines : [{ m: '', q: undefined }]);
  const [total, setTotal] = useState<number | undefined>(v.total || undefined), [tva, setTva] = useState<number | undefined>(v.tva), [paid, setPaid] = useState(v.paid ?? true), [d, setD] = useState<Day>(v.date ?? now), [file, setFile] = useState<string | undefined>(v.file);
  const sups = [...new Set([...Object.values(s.purchases).map((p) => p.supplier), ...Object.values(s.materials).map((m) => m.supplier ?? '')].filter(Boolean))].slice(0, 6), good = ls.filter((l) => l.m && l.q);
  const save = () => { const r = old ? act('purchase.update', { id, supplier: sup, label: label || undefined, total, tva, paid, file }) : act('purchase.add', { id: uid(), supplier: sup, kind: k, label: label || undefined, lines: k === 'matiere' ? good : [], total: total ?? 0, tva, date: d, paid, file, taskId: v.taskId }); if (r) done(); };
  return <Sheet title={old ? 'Compléter l’achat' : 'Achat'} onClose={close} foot={<Btn full size="lg" disabled={!old && (k === 'matiere' ? !good.length && !label : !label)} onClick={save}>Enregistrer</Btn>}>
    <div className="space-y-4">{!old && <Tabs value={k} onChange={setK} items={[{ id: 'matiere', label: 'Matière' }, { id: 'frais', label: 'Frais' }]} />}
      <PhotoField pdf value={file} onChange={setFile} label="Photo de la facture" />
      {k === 'frais' || (old && !old.lines.length) ? <Field label="Quoi"><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Gasoil, loyer, réparation" /></Field>
        : old ? <List>{old.lines.map((l) => <Row key={l.m} title={s.materials[l.m]?.name} right={<span className="num font-semibold">{qty(l.q)} {s.materials[l.m]?.unit}</span>} />)}</List>
        : <Group label="Ce que tu as pris"><div className="space-y-2">{ls.map((l, i) => <div key={i} className="grid grid-cols-[1fr_130px] gap-2"><Select aria-label="Matière" value={l.m} onChange={(e) => { if (e.target.value === '+') openForm('material'); else setLs(ls.map((x, j) => (j === i ? { ...x, m: e.target.value } : x))); }}><option value="">Matière</option>{byPos(s.materials).map(([i2, m]) => <option key={i2} value={i2}>{m.name}</option>)}<option value="+">Nouvelle matière…</option></Select><Num aria-label="Quantité" value={l.q} suffix={s.materials[l.m]?.unit ?? 'kg'} onChange={(n) => setLs(ls.map((x, j) => (j === i ? { ...x, q: n } : x)))} /></div>)}</div><Btn tone="ghost" size="sm" className="mt-1" onClick={() => setLs([...ls, { m: '', q: undefined }])}>Ajouter une ligne</Btn></Group>}
      <div><Field label="Chez qui"><Input value={sup} onChange={(e) => setSup(e.target.value)} /></Field>{!sup && <div className="mt-2 flex flex-wrap gap-2">{sups.map((x) => <Chip key={x} onClick={() => setSup(x)}>{x}</Chip>)}</div>}</div>
      <div className="grid grid-cols-2 gap-3"><Field label="Total payé TTC" hint={!total ? 'Vide si pas encore connu' : undefined}><Money value={total} onChange={setTotal} /></Field><Field label="Dont TVA"><Money value={tva} onChange={setTva} /></Field></div>
      <Toggle on={paid} onChange={setPaid} label="Déjà payé" />{!old && <DayPick past value={d} onChange={setD} />}{file && <FileLink id={file} />}</div></Sheet>;
}

function MaterialF({ id, values, done, close }: Forms['material'] & End) {
  const s = useS(), old = id ? s.materials[id] : undefined, [f, set] = useState<any>({ unit: 'kg', ...old, ...values }), up = (x: any) => set({ ...f, ...x });
  return <Sheet title={old ? old.name : 'Nouvelle matière'} onClose={close} foot={<Btn full size="lg" disabled={!f.name} onClick={() => { const { stock, archived: _, id: _i, ...r } = f; if (act('material.save', { ...r, id: id ?? `${slug(f.name)}-${uid().slice(0, 4)}`, ...(old ? {} : { stock: stock ?? 0 }) })) done(); }}>Enregistrer</Btn>}>
    <div className="space-y-4"><Field label="Nom"><Input value={f.name ?? ''} onChange={(e) => up({ name: e.target.value })} /></Field><div className="grid grid-cols-2 gap-3"><Field label="Unité"><Select value={f.unit} onChange={(e) => up({ unit: e.target.value })}>{['kg', 'g', 'L', 'pièce', 'carton'].map((u) => <option key={u}>{u}</option>)}</Select></Field><Field label={`Prix par ${f.unit}`}><Money value={f.price} onChange={(m) => up({ price: m })} /></Field>{!old && <Field label="En stock"><Num value={f.stock} onChange={(n) => up({ stock: n })} suffix={f.unit} /></Field>}<Field label="Prévenir sous"><Num value={f.low} onChange={(n) => up({ low: n ?? 0 })} suffix={f.unit} /></Field></div><Field label="Fournisseur habituel"><Input value={f.supplier ?? ''} onChange={(e) => up({ supplier: e.target.value })} /></Field></div></Sheet>;
}
function MatMove({ id, done, close }: Forms['matmove'] & End) {
  const m = useS().materials[id], [n, setN] = useState<number>();
  return <Sheet title={m.name} onClose={close} foot={<Btn full size="lg" disabled={n === undefined} onClick={() => { if (act('material.move', { materialId: id, mode: 'set', q: n })) done(); }}>C’est le bon compte</Btn>}><div className="space-y-4"><Field label="Il en reste combien ?" hint={`${qty(m.stock)} ${m.unit} notés`}><Num autoFocus value={n} onChange={setN} suffix={m.unit} className="h-10 !text-[1.0625rem] font-semibold" /></Field><div className="flex flex-wrap gap-2"><Btn tone="line" size="sm" onClick={() => { close(); openForm('buy', { values: { lines: [{ m: id }], supplier: m.supplier } }); }}>Noter un achat</Btn><Btn tone="line" size="sm" onClick={() => { close(); openForm('material', { id }); }}>Modifier la fiche</Btn></div></div></Sheet>;
}

export const MODES: Record<SaleMode, [string, string]> = { commande: ['Il commande', 'On livre, il paie plus tard'], depot: ['En dépôt', 'On laisse, il paie ce qui est vendu'], direct: ['Il achète sur place', 'Sami vend depuis le van'] };
export const KINDS = { epicerie: 'Petit commerce', magasin: 'Magasin d’une enseigne', enseigne: 'Enseigne', pro: 'Entreprise, hôtel' } as const;
function ClientF({ id, values, parent, done, close }: Forms['client'] & End) {
  const s = useS(), old = id ? s.clients[id] : undefined, [f, set] = useState<Partial<Client>>({ kind: parent ? 'magasin' : 'epicerie', mode: parent ? 'commande' : 'depot', parent, terms: parent ? s.clients[parent]?.terms : 0, contacts: [], ...old, ...values }), up = (x: Partial<Client>) => set({ ...f, ...x });
  const ct = f.contacts?.[0] ?? { name: '' }, setCt = (x: any) => up({ contacts: [{ ...ct, ...x }, ...(f.contacts?.slice(1) ?? [])] });
  const save = () => { const nid = id ?? `${slug(f.name!)}-${uid().slice(0, 4)}`; const { prices: _, createdAt: _c, archived: _a, id: _i, ...r } = f as any; if (act('client.save', { ...r, id: nid, parent: f.kind === 'magasin' ? f.parent ?? null : null, every: f.every ?? null, contacts: (f.contacts ?? []).filter((x) => x.name) }, { open: old ? undefined : `/clients/${nid}` })) done(); };
  return <Sheet title={old ? old.name : 'Nouveau client'} onClose={close} foot={<Btn full size="lg" disabled={!f.name || (f.kind === 'magasin' && !f.parent)} onClick={save}>Enregistrer</Btn>}><div className="space-y-4">
    <Field label="Nom"><Input autoFocus={!old} value={f.name ?? ''} onChange={(e) => up({ name: e.target.value })} /></Field>
    <Group label="C’est"><div className="flex flex-wrap gap-2">{(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((k) => <Chip key={k} on={f.kind === k} onClick={() => up({ kind: k, mode: k === 'epicerie' ? f.mode : 'commande' })}>{KINDS[k]}</Chip>)}</div></Group>
    {f.kind === 'magasin' && <Field label="Enseigne" hint="Le prix négocié de l’enseigne s’applique tout seul"><Select value={f.parent ?? ''} onChange={(e) => up({ parent: e.target.value || undefined, terms: s.clients[e.target.value]?.terms ?? f.terms })}><option value="">Choisir</option>{Object.values(s.clients).filter((c) => c.kind === 'enseigne' && !c.archived && c.id !== id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>}
    {f.kind !== 'enseigne' && <Group label="Comment il prend la marchandise"><div className="grid gap-2">{(Object.keys(MODES) as SaleMode[]).map((k) => <button key={k} type="button" aria-pressed={f.mode === k} onClick={() => up({ mode: k })} className={cx('press rounded-lg px-3 py-2 text-left text-[0.875rem]', f.mode === k ? 'bg-brand text-white' : 'bg-white ring-1 ring-inset ring-line')}><span className="block font-semibold">{MODES[k][0]}</span><span className={cx('text-[0.8125rem]', f.mode === k ? 'text-white/80' : 'text-mute')}>{MODES[k][1]}</span></button>)}</div></Group>}
    <div className="grid grid-cols-2 gap-3"><Field label="Quartier"><Input value={f.area ?? ''} onChange={(e) => up({ area: e.target.value })} /></Field><Field label="Téléphone"><Input type="tel" value={f.phone ?? ''} onChange={(e) => up({ phone: e.target.value })} /></Field></div>
    <Field label="Consigne pour le livreur" hint="S’affiche quand il arrive devant"><Input value={f.driverNote ?? ''} onChange={(e) => up({ driverNote: e.target.value })} /></Field>
    <details className="card px-4 py-3"><summary className="cursor-pointer py-1 font-semibold">Contact, facturation, rythme</summary><div className="space-y-4 pb-2 pt-3"><div className="grid grid-cols-2 gap-3"><Field label="Contact"><Input value={ct.name} onChange={(e) => setCt({ name: e.target.value })} /></Field><Field label="Son téléphone"><Input type="tel" value={ct.phone ?? ''} onChange={(e) => setCt({ phone: e.target.value })} /></Field></div><Field label="E-mail pour les factures"><Input type="email" value={f.email ?? ''} onChange={(e) => up({ email: e.target.value })} /></Field><Field label="Adresse"><Input value={f.address ?? ''} onChange={(e) => up({ address: e.target.value })} /></Field><Field label="Matricule fiscal"><Input value={f.mf ?? ''} onChange={(e) => up({ mf: e.target.value })} /></Field><div className="grid grid-cols-2 gap-3"><Field label="Paie sous"><Num dec={0} value={f.terms} onChange={(n) => up({ terms: n ?? 0 })} suffix="jours" className="pr-16" /></Field><Field label="On passe tous les"><Num dec={0} value={f.every} onChange={(n) => up({ every: n || undefined })} suffix="jours" className="pr-16" /></Field></div></div></details>
    <Field label="Note"><Area value={f.note ?? ''} onChange={(e) => up({ note: e.target.value })} /></Field></div></Sheet>;
}

function ProductF({ id, values, done, close }: Forms['product'] & End) {
  const s = useS(), old = id ? s.products[id] : undefined, [f, set] = useState<any>({ tva: s.settings.tva, ...old, ...values }), up = (x: any) => set({ ...f, ...x }), cats = [...new Set(Object.values(s.products).map((p) => p.cat))];
  const img = typeof f.img === 'string' && f.img.startsWith('/api/files/') ? f.img.slice(11) : undefined;
  return <Sheet title={old ? old.name : 'Nouveau produit'} onClose={close} foot={<Btn full size="lg" disabled={!f.name || f.price === undefined} onClick={() => { const nid = id ?? `${slug(f.name)}-${uid().slice(0, 4)}`; const { archived: _, id: _i, ...r } = f; if (act('product.save', { ...r, id: nid }, { open: old ? undefined : `/stock/${nid}` })) done(); }}>Enregistrer</Btn>}><div className="space-y-4">
    <div className="flex items-center gap-3">{f.img && <Thumb p={f} size={32} />}<div className="flex-1"><PhotoField value={img} onChange={(x) => up({ img: `/api/files/${x}` })} label="Photo" /></div></div>
    <Field label="Nom"><Input value={f.name ?? ''} onChange={(e) => up({ name: e.target.value })} /></Field>
    <Group label="Famille"><div className="flex flex-wrap gap-2">{cats.map((c) => <Chip key={c} on={f.cat === c} onClick={() => up({ cat: c })}>{c}</Chip>)}</div><Input className="mt-2" aria-label="Autre famille" placeholder="Autre famille" value={cats.includes(f.cat) ? '' : f.cat ?? ''} onChange={(e) => up({ cat: e.target.value || undefined })} /></Group>
    <div className="grid grid-cols-2 gap-3"><Field label="Prix TTC"><Money value={f.price === undefined ? undefined : ttc(f.price, f.tva)} onChange={(m) => up({ price: m === undefined ? undefined : ht(m, f.tva) })} /></Field><Field label="Prix HT"><Money value={f.price} onChange={(m) => up({ price: m })} /></Field><Field label="Prévenir sous"><Num dec={0} value={f.low} onChange={(n) => up({ low: n ?? 0 })} /></Field>{!s.settings.recipes && <Field label="Coût pour un"><Money value={f.cost} onChange={(m) => up({ cost: m })} /></Field>}</div>
    <details className="card px-4 py-3" open={!!values}><summary className="cursor-pointer py-1 font-semibold">Étiquette et détails</summary><div className="space-y-4 pb-2 pt-3"><div className="grid grid-cols-2 gap-3"><Field label="Poids"><Input value={f.weight ?? ''} onChange={(e) => up({ weight: e.target.value })} /></Field><Field label="Se garde"><Num dec={0} value={f.shelfDays} onChange={(n) => up({ shelfDays: n })} suffix="jours" className="pr-16" /></Field><Field label="Référence"><Input value={f.sku ?? ''} onChange={(e) => up({ sku: e.target.value })} /></Field><Field label="Code-barres"><Input inputMode="numeric" value={f.barcode ?? ''} onChange={(e) => up({ barcode: e.target.value })} /></Field><Field label="TVA"><Num value={f.tva} onChange={(n) => up({ tva: n ?? 0 })} suffix="%" /></Field></div><Field label="Ingrédients"><Area value={f.ingredients ?? ''} onChange={(e) => up({ ingredients: e.target.value })} /></Field><Field label="Description"><Area value={f.desc ?? ''} onChange={(e) => up({ desc: e.target.value })} /></Field></div></details></div></Sheet>;
}

const TK = { tache: 'À faire', appel: 'Appeler', recup: 'Aller chercher', production: 'Fabriquer' } as const;
function TaskF({ id, date, kind, clientId, values, done, close }: Forms['task'] & End) {
  const s = useS(), now = useNow(), me = useMe(), team = useStore((x) => x.team), old = id ? s.tasks[id] : undefined;
  const [f, set] = useState<any>({ kind: kind ?? 'tache', date: date ?? now, who: me.id, clientId, ...old, ...values }), up = (x: any) => set({ ...f, ...x }), l = f.lines?.[0] ?? {};
  const ok = f.kind === 'production' ? f.productId && f.q : f.kind === 'recup' ? l.m && l.q : f.title;
  const save = () => { const { done: _, id: _i, ...r } = f; if (old && f.kind !== old.kind) delete r.title; if (act('task.save', { ...r, id: id ?? uid(), lines: f.kind === 'recup' ? f.lines : undefined, time: f.time || null, date: f.date ?? null })) done(); };
  return <Sheet title={old ? 'Tâche' : 'Nouvelle tâche'} onClose={close} foot={<div className="flex gap-2">{old && <Btn tone="bad" aria-label="Supprimer" onClick={() => { if (act('task.delete', { id })) done(); }}><Trash2 className="size-5" /></Btn>}<Btn full disabled={!ok} onClick={save}>Enregistrer</Btn></div>}><div className="space-y-4">
    {me.role === 'manager' && <div className="flex flex-wrap gap-2">{(Object.keys(TK) as (keyof typeof TK)[]).map((k) => <Chip key={k} on={f.kind === k} onClick={() => up({ kind: k })}>{TK[k]}</Chip>)}</div>}
    {f.kind === 'production' ? <div className="grid grid-cols-[1fr_120px] gap-2"><Field label="Produit"><Select value={f.productId ?? ''} onChange={(e) => up({ productId: e.target.value })}><option value="">Choisir</option>{byPos(s.products).map(([i, p]) => <option key={i} value={i}>{p.name}</option>)}</Select></Field><Field label="Combien"><Num dec={0} value={f.q} onChange={(q) => up({ q })} /></Field></div>
      : f.kind === 'recup' ? <><div className="grid grid-cols-[1fr_130px] gap-2"><Field label="Matière"><Select value={l.m ?? ''} onChange={(e) => up({ lines: [{ ...l, m: e.target.value }], supplier: f.supplier || s.materials[e.target.value]?.supplier })}><option value="">Choisir</option>{byPos(s.materials).map(([i, m]) => <option key={i} value={i}>{m.name}</option>)}</Select></Field><Field label="Combien"><Num value={l.q} onChange={(q) => up({ lines: [{ ...l, q }] })} suffix={s.materials[l.m]?.unit ?? 'kg'} /></Field></div><Field label="Chez qui"><Input value={f.supplier ?? ''} onChange={(e) => up({ supplier: e.target.value })} /></Field></>
      : <Field label={f.kind === 'appel' ? 'Appeler pour' : 'Quoi'}><Input autoFocus={!old} value={f.title ?? ''} onChange={(e) => up({ title: e.target.value })} /></Field>}
    <DayPick value={f.date} onChange={(d) => up({ date: d })} />
    <div className="grid grid-cols-2 gap-3"><Field label="Heure"><Input type="time" value={f.time ?? ''} onChange={(e) => up({ time: e.target.value })} /></Field>{me.role === 'manager' && <Field label="Pour"><Select value={f.who ?? ''} onChange={(e) => up({ who: e.target.value })}>{team.filter((u) => !u.off).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>}</div></div></Sheet>;
}

/** Facture : depuis les livraisons, ou libre. */
function InvoiceF({ clientId, done, close }: Forms['invoice'] & End) {
  const s = useS(), [c, setC] = useState(clientId), root = c ? rootOf(s, c) : undefined, open = root ? unbilledStops(s).filter((x) => rootOf(s, x.clientId) === root).sort((a, b) => a.date.localeCompare(b.date)) : [];
  const [mode, setMode] = useState<'livraisons' | 'libre'>('livraisons'), [off, setOff] = useState<Set<Id>>(new Set()), [ls, setLs] = useState<Line[]>([]), [out, setOut] = useState(true);
  const m = open.length ? mode : 'libre', picked = open.filter((x) => !off.has(x.id)), total = m === 'livraisons' ? sum(picked, (x) => linesTTC(x.result!.sold)) : root ? sum(ls, (l) => l.q * ttc(priceFor(s, c!, l.p), s.products[l.p].tva)) : 0;
  const make = () => { const id = uid(); if (act('invoice.create', { id, clientId: c, ...(m === 'livraisons' ? { stopIds: picked.map((x) => x.id) } : { lines: ls, takeStock: out }) })) { done(); go(`/argent/${id}`); } };
  return <Sheet title="Nouvelle facture" onClose={close} wide foot={<div className="flex items-center gap-3"><div className="flex-1"><div className="disp num text-[1.125rem] leading-none">{dt(total)}</div><div className="mt-1 text-[0.8125rem] text-mute">TTC, hors timbre</div></div><Btn disabled={!c || !total} onClick={make}>Préparer</Btn></div>}><div className="space-y-4"><ClientPicker value={c} onChange={setC} />
    {c && <>{open.length > 0 && <Tabs value={m} onChange={setMode} items={[{ id: 'livraisons', label: 'Livraisons à facturer', n: open.length }, { id: 'libre', label: 'Facture libre' }]} />}
      {m === 'livraisons' ? <List>{open.map((x) => <Row key={x.id} left={<span className={cx('grid size-6 place-items-center rounded-md', off.has(x.id) ? 'ring-2 ring-inset ring-line' : 'bg-brand2 text-white')}>{!off.has(x.id) && '✓'}</span>} title={clientName(s, x.clientId)} sub={`${shortDay(x.date)}, ${qty(units(x.result!.sold))} articles`} right={<span className="num font-semibold">{dt(linesTTC(x.result!.sold))}</span>} onClick={() => { const n = new Set(off); n.has(x.id) ? n.delete(x.id) : n.add(x.id); setOff(n); }} />)}</List>
        : <><Lines value={ls} onChange={setLs} usual={usualFor(s, c)} price={(p) => dt(ttc(priceFor(s, c, p), s.products[p].tva))} /><Toggle on={out} onChange={setOut} label="Sortir ces produits du stock" sub="À l’émission de la facture" /></>}</>}</div></Sheet>;
}

function Mail({ ids, to, subject, message, done, close }: Forms['mail'] & End) {
  const s = useS(), ready = useStore((x) => x.session?.mail), me = useMe(), invs = ids.map((i) => s.invoices[i]).filter(Boolean), c = s.clients[invs[0]?.clientId], brand = s.settings.legal.name.replace(' (démo)', '');
  const nums = invs.map((i) => i.number).join(', '), total = sum(invs, invoiceTotal);
  const [f, set] = useState({ to: to || c?.email || '', subject: subject || `${brand} : facture${ids.length > 1 ? 's' : ''} ${nums}`, message: message || `Bonjour,\n\nVeuillez trouver ci-joint ${ids.length > 1 ? 'nos factures' : 'notre facture'} ${nums}, d’un montant ${ids.length > 1 ? 'total ' : ''}de ${dt(total)} TTC.\n\nNous restons à votre disposition.\n\nCordialement,\n${me.name}\n${brand}` }), [busy, setBusy] = useState(false);
  const send = async () => { setBusy(true); try { await api('/api/mail', { brand: s.brand, ids, ...f }); if (c && c.email !== f.to) act('client.save', { id: c.id, email: f.to }, { quiet: true }); await pull(true); toast(`Envoyé à ${f.to}`, 'ok'); done(); } catch (e) { toast(e instanceof NetworkError ? 'Pas de réseau, rien n’est parti' : (e as Error).message, 'bad'); } setBusy(false); };
  return <Sheet title="Envoyer par e-mail" onClose={close} foot={ready ? <Btn full size="lg" busy={busy} disabled={!/^\S+@\S+\.\S+$/.test(f.to)} onClick={send}>Envoyer</Btn> : <Btn full tone="soft" onClick={() => { close(); go('/reglages?onglet=dev'); }}>Régler l’adresse d’envoi</Btn>}><div className="space-y-4">
    {!ready && <p className="rounded-2xl bg-warnbg p-4 text-[0.875rem] text-warn">Il manque l’adresse d’envoi. Elle se règle une seule fois, dans Réglages, Développeur.</p>}
    <Field label="À"><Input type="email" value={f.to} onChange={(e) => set({ ...f, to: e.target.value })} placeholder="compta@client.tn" /></Field><Field label="Objet"><Input value={f.subject} onChange={(e) => set({ ...f, subject: e.target.value })} /></Field><Field label="Message"><Area rows={10} value={f.message} onChange={(e) => set({ ...f, message: e.target.value })} /></Field><p className="text-[0.875rem] text-mute">En pièce jointe : {invs.map((i) => `${i.number}.pdf`).join(', ')}</p></div></Sheet>;
}

function PriceF({ clientId, close }: Forms['price'] & End) {
  const s = useS(), c = s.clients[clientId], [q, setQ] = useState(''), [draft, setD] = useState<Record<Id, number | null>>({}), [t, setT] = useState<'ht' | 'ttc'>(c.kind === 'epicerie' ? 'ttc' : 'ht');
  const conv = (m: number, tva: number) => (t === 'ttc' ? ttc(m, tva) : m), n = Object.keys(draft).length;
  const save = () => { if (act('batch', { label: `${c.name} : ${n} prix mis à jour`, actions: Object.entries(draft).map(([p, price]) => ({ type: 'client.price', payload: { clientId, productId: p, price } })) })) close(); };
  return <Sheet title={`Prix ${c.name}`} onClose={close} wide foot={<Btn full size="lg" disabled={!n} onClick={save}>{n ? `Enregistrer ${n} prix` : 'Enregistrer'}</Btn>}><div className="space-y-4"><p className="text-[0.875rem] text-mute">{c.kind === 'enseigne' ? `Valable pour ses ${childrenOf(s, clientId).length} magasins.` : 'Vide : il suit le prix normal.'} Les anciennes factures ne bougent pas.</p><Tabs value={t} onChange={setT} items={[{ id: 'ht', label: 'Hors taxe' }, { id: 'ttc', label: 'TTC' }]} /><SearchBox value={q} onChange={setQ} placeholder="Chercher un produit" />
    <div className="card divide-y divide-line">{Object.values(s.products).filter((p) => !p.archived && norm(p.name).includes(norm(q))).sort((a, b) => Number(c.prices[b.id] !== undefined) - Number(c.prices[a.id] !== undefined) || b.low - a.low).map((p) => { const own = p.id in draft ? draft[p.id] : c.prices[p.id] ?? null, normal = c.parent ? s.clients[c.parent]?.prices[p.id] ?? p.price : p.price; return <div key={p.id} className="flex items-center gap-3 p-2.5 pl-3"><Thumb p={p} size={32} /><div className="min-w-0 flex-1"><div className="font-semibold leading-tight">{p.name}</div><div className="num text-[0.8125rem] text-mute">normal {dt(conv(normal, p.tva))}</div></div><div className="w-34"><Money key={t} aria-label={`Prix ${p.name}`} value={own === null ? undefined : conv(own, p.tva)} placeholder="normal" onChange={(m) => setD({ ...draft, [p.id]: m === undefined ? null : t === 'ttc' ? ht(m, p.tva) : m })} /></div></div>; })}</div></div></Sheet>;
}

const FORMS = { order: Order, pay: Pay, stock: Stock, material: MaterialF, matmove: MatMove, buy: Buy, client: ClientF, product: ProductF, task: TaskF, invoice: InvoiceF, mail: Mail, price: PriceF, more: () => null };
export { dt0 };
