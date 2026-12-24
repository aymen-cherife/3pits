import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Banknote, Boxes, CalendarPlus, Check, ChevronsUpDown, CalendarDays, CloudOff, FileUp, History, LayoutGrid, Loader2, LogOut, Map as MapIcon, Receipt, RefreshCw, Search, Settings, ShoppingBag, Sparkles, Truck, Users, Wallet, X } from 'lucide-react';
import type { BrandId, Role } from '@/domain/types';
import { clientName } from '@/domain/select';
import { match, sayDay, shortDay } from '@/domain/util';
import { openBrand, pull, signIn, signOut, start, toast, useMe, useNow, useS, useStore, type Session } from './store';
import { go, useRoute } from './router';
import { Popover, Split } from './pieces';
import { FormHost, openForm } from './forms';
import { PrintHost } from './Paper';
import { Logo } from './Logo';
import { Btn, cx, Face, IconBtn, List, Row, Section, Sheet, Thumb, Toasts, useDesktop } from './kit';
import { Aim, JarvisButton, JarvisPanel, Listening } from './jarvis/Jarvis';
import { askJarvis, openJarvis, useJarvis } from './jarvis/state';
import Topo from './pages/Topo';
import Calendrier from './pages/Calendrier';
import Passage from './pages/Passage';
import Clients, { ClientPage } from './pages/Clients';
import Stock, { ProductPage } from './pages/Stock';
import Argent, { InvoicePage } from './pages/Argent';
import Historique from './pages/Historique';
import Importer from './pages/Importer';
import Reglages, { BRAND, resetNow, ROLES } from './pages/Reglages';
import Gbd from './pages/Gbd';
import Mois from './pages/Compta';
import Achats from './pages/Achats';
import { DriverHome, DriverVan } from './driver/Driver';

export default function App() {
  const session = useStore((s) => s.session), view = useStore((s) => s.view), brand = useStore((s) => s.brand);
  useEffect(() => { void start(); if (process.env.NODE_ENV === 'production') void navigator.serviceWorker?.register('/sw.js').catch(() => {}); }, []);
  useEffect(() => {
    if (!session?.user) return; let n = 0; const seen = () => document.visibilityState === 'visible' && void pull(), t = setInterval(() => { n++; const { online } = useStore.getState(); if (document.visibilityState === 'visible' && (online || n % 3 === 0)) void pull(); }, 4000);
    document.addEventListener('visibilitychange', seen); addEventListener('online', seen); return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); removeEventListener('online', seen); };
  }, [session?.user]);
  const jarvis = useJarvis((x) => x.open || !!x.rec);
  useEffect(() => { document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#ffffff'); useJarvis.setState({ for: undefined, msgs: [], focus: [] }); if (useJarvis.getState().open) openJarvis(); }, [brand]);
  if (!session) return <Splash />;
  if (!session.user) return <><Login session={session} /><Toasts /></>;
  if (!view) return <Splash wait />;
  return <><div id="app"><Shell role={session.user.role} /><FormHost /><Toasts top={jarvis} /></div><PrintHost /></>;
}
function Splash({ wait }: { wait?: boolean }) { const online = useStore((s) => s.online); return <div className="grid min-h-dvh place-items-center bg-bg"><div className="text-center"><motion.div className="flex justify-center" animate={{ opacity: [1, 0.45, 1] }} transition={{ repeat: Infinity, duration: 1.4 }}><Logo size={48} color="var(--brand)" groove="var(--color-bg)" /></motion.div>{wait && !online && <div className="mt-6"><p className="text-mute">Pas de réseau.</p><Btn tone="line" size="sm" className="mt-3" onClick={() => void pull(true)}>Réessayer</Btn></div>}</div></div>; }

const WHAT: Record<Role, string> = { manager: 'Tout voir, tout décider', livreur: 'Ma route et mon van', comptable: 'Le mois, les factures, les pièces' };
function Login({ session }: { session: Session }) {
  const [who, setWho] = useState<Session['profiles'][number]>(), [pin, setPin] = useState(''), [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const enter = async (id: string, code?: string) => { setBusy(id); setErr(''); try { await signIn(id, code); } catch (e) { setErr((e as Error).message); setPin(''); } setBusy(''); };
  return <main className="grid min-h-dvh place-items-center bg-bg px-5 py-10" data-brand="thedate"><div className="w-full max-w-[360px]"><Logo size={44} color="var(--brand)" groove="var(--color-bg)" />{!who ? <><h1 className="disp mb-5 mt-5 text-[1.5rem]">Qui es-tu ?</h1><div className="card divide-y divide-line overflow-hidden ring-1 ring-line/70">{session.profiles.map((p) => <button key={p.id} type="button" onClick={() => (p.hasPin || !session.demo ? setWho(p) : void enter(p.id))} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-bg"><Face name={p.name} size={34} /><span className="min-w-0 flex-1"><span className="block text-[0.9375rem] font-semibold leading-tight">{p.name}</span><span className="text-[0.8125rem] text-mute">{WHAT[p.role]}</span></span>{busy === p.id ? <Loader2 className="size-4 animate-spin" /> : <span className="text-[0.75rem] text-mute">{ROLES[p.role]}{p.brands.length === 1 ? ` ${BRAND[p.brands[0]]}` : ''}</span>}</button>)}</div>{session.demo && <p className="mt-4 text-[0.8125rem] text-mute">Démonstration : les clients, les quantités et les montants sont inventés.</p>}{!session.profiles.length && <p className="mt-4 text-mute">Pas de réseau. <button type="button" className="font-semibold text-brand2" onClick={() => void start()}>Réessayer</button></p>}</>
      : <form onSubmit={(e) => { e.preventDefault(); void enter(who.id, pin); }}><h1 className="disp mt-5 text-[1.5rem]">Ton code, {who.name}</h1><input autoFocus aria-label="Code" type="password" inputMode="numeric" autoComplete="current-password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} className="num mt-5 h-12 w-full rounded-xl bg-white text-center !text-[1.25rem] tracking-[0.4em] ring-1 ring-inset ring-line focus:outline-none focus:ring-2 focus:ring-brand2" /><Btn type="submit" full size="lg" className="mt-3" busy={!!busy} disabled={pin.length < 4}>Entrer</Btn><Btn tone="ghost" full className="mt-1" icon={<ArrowLeft />} onClick={() => { setWho(undefined); setErr(''); setPin(''); }}>Quelqu’un d’autre</Btn></form>}{err && <p role="alert" className="mt-4 rounded-lg bg-badbg px-3.5 py-2.5 text-[0.875rem] font-medium text-bad">{err}</p>}</div></main>;
}

function Opener({ f }: { f: () => void }) { const done = useRef(false); useEffect(() => { if (!done.current) { done.current = true; f(); go('/', true); } }); return null; }
/** Ordinateur : la liste reste à gauche, la fiche s'ouvre à côté. Téléphone : une page à la fois. */
function Page({ role, desk, side }: { role: Role; desk: boolean; side: boolean }) {
  const { parts: [a, b], q } = useRoute(), money = role !== 'livreur', wrap = (n: ReactNode) => (desk && role !== 'livreur' ? <div className="h-full overflow-y-auto"><div className="mx-auto max-w-[820px] px-6 pb-24 pt-6">{n}</div></div> : n);
  const two = (base: string, list: ReactNode, detail?: ReactNode) => (desk ? <Split base={base} list={list} detail={detail} /> : detail ?? list);
  if (role === 'manager') switch (a) {
    case 'aujourdhui': return desk ? two('/aujourdhui', <Calendrier narrow={side} />) : <Calendrier />;
    case 'passage': if (b) return two('/aujourdhui', <Calendrier narrow />, <Passage key={b} id={b} />); break;
    case 'clients': return two('/clients', <Clients on={b} narrow={side || !!b} />, b && <ClientPage key={b} id={b} />);
    case 'stock': return two('/stock', <Stock on={b} narrow={side || !!b} />, b && <ProductPage key={b} id={b} />);
    case 'historique': return wrap(<Historique />); case 'importer': return wrap(<Importer />); case 'reglages': return wrap(<Reglages />);
  }
  if (role === 'livreur' && a === 'passage' && b) return <Passage key={b} id={b} />;
  if (money) switch (a) {
    case 'gbd': return wrap(<Gbd />); case 'argent': case 'factures': case 'paiements': { const base = role === 'comptable' ? '/factures' : '/argent', id = a === 'argent' ? b : undefined; return two(base, <Argent base={base} on={id} narrow={side || !!id} />, id && <InvoicePage key={id} id={id} />); }
    case 'achats': return <Achats />; case 'achat': return <Opener f={() => openForm('buy', { id: b })} />; case 'encaisser': return <Opener f={() => openForm('pay', { clientId: q.get('client') ?? undefined })} />;
  }
  if (role === 'livreur') return a === 'van' ? <DriverVan /> : <DriverHome />;
  return role === 'comptable' ? wrap(<Mois />) : <Topo />;
}

const NAV: Record<Role, { to: string; t: string; I: typeof Boxes }[]> = {
  manager: [{ to: '/', t: 'Topo', I: LayoutGrid }, { to: '/aujourdhui', t: 'Calendrier', I: CalendarDays }, { to: '/clients', t: 'Clients', I: Users }, { to: '/stock', t: 'Stock', I: Boxes }, { to: '/achats', t: 'Achats', I: ShoppingBag }, { to: '/argent', t: 'Argent', I: Wallet }],
  livreur: [{ to: '/', t: 'Ma route', I: MapIcon }, { to: '/van', t: 'Mon van', I: Truck }],
  comptable: [{ to: '/', t: 'Le mois', I: CalendarDays }, { to: '/factures', t: 'Factures', I: Receipt }, { to: '/paiements', t: 'Paiements', I: Wallet }, { to: '/achats', t: 'Achats', I: ShoppingBag }],
};
const isOn = (to: string, path: string) => (to === '/' ? path === '/' : path.startsWith(to) || (to === '/aujourdhui' && path.startsWith('/passage')) || (to === '/factures' && path.startsWith('/argent')));
const GLASS = 'sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur-xl';

function Shell({ role }: { role: Role }) {
  const d = useDesktop(), { path, parts } = useRoute(), me = useMe(), now = useNow(), brand = useStore((s) => s.brand), session = useStore((s) => s.session)!, [menu, setMenu] = useState(false), [find, setFind] = useState(false), panel = useJarvis((x) => x.open), nav = NAV[role], drv = role === 'livreur', desk = d && !drv, doing = drv && parts[0] === 'passage';
  useEffect(() => { const k = (e: KeyboardEvent) => { if (!(e.ctrlKey || e.metaKey)) return; if (e.key === 'k') { e.preventDefault(); if (!drv) setFind(true); } else if (e.key === 'j') { e.preventDefault(); openJarvis(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [drv]);
  const gbd = path === '/gbd', brands = <Brands gbd={gbd} one={me.brands.length < 2} />, menuBtn = <button type="button" aria-label="Menu" onClick={() => setMenu(true)} className="press rounded-full p-1"><Face name={me.name} size={28} /></button>;
  const old = session.demo && role === 'manager' && session.seededOn && session.seededOn < now && <Refresh on={session.seededOn} brand={brand} />, jr = <JarvisPanel /> ;
  if (desk) return <div className="flex h-dvh flex-col overflow-hidden"><header className={cx(GLASS, 'flex h-13 shrink-0 items-center gap-1 px-4')}><button type="button" onClick={() => go('/')} aria-label="Accueil" className="press mr-1 rounded-lg p-1.5"><Logo size={26} color="var(--brand)" groove="#fff" /></button>{brands}<nav className="ml-4 flex gap-0.5">{nav.map((n) => { const on = isOn(n.to, path); return <button key={n.to} type="button" aria-current={on ? 'page' : undefined} onClick={() => go(n.to)} className={cx('press h-8 rounded-lg px-3 text-[0.875rem] font-medium', on ? 'bg-soft text-ink' : 'text-mute hover:text-ink')}>{n.t}</button>; })}</nav><span className="flex-1" /><Sync /><button type="button" onClick={() => setFind(true)} className="press mr-1 flex h-8 w-52 items-center gap-2 rounded-lg bg-soft px-2.5 text-[0.8125rem] text-mute hover:bg-line"><Search className="size-3.5" /><span className="flex-1 text-left">Chercher ou agir</span><kbd className="font-sans text-[0.6875rem]">Ctrl K</kbd></button><JarvisButton size={32} className="mr-1" />{menuBtn}</header>
    <main className={cx('min-h-0 flex-1', panel && 'min-[1280px]:pr-[390px]')}><div className="flex h-full flex-col">{(old || undefined) && <div className="px-5 pt-3">{old}</div>}<Failed /><div className="min-h-0 flex-1"><Page role={role} desk side={panel} /></div></div></main>
    {jr}<Listening /><Aim /><Over menu={menu} find={find} role={role} setMenu={setMenu} setFind={setFind} /></div>;
  // Pouce : Jarvis au centre exact, les mots courts à droite. « Argent » porte aussi ce qui sort.
  const ns = role === 'manager' ? nav.filter((n) => n.to !== '/achats') : nav, half = role === 'manager' ? 2 : Math.ceil(ns.length / 2), tab = (n: (typeof nav)[number]) => { const on = isOn(n.to, path) || (role === 'manager' && n.to === '/argent' && path.startsWith('/achats')); return <button key={n.to} type="button" aria-current={on ? 'page' : undefined} onClick={() => go(n.to)} className={cx('press flex h-full flex-1 flex-col items-center justify-center gap-1', on ? 'text-brand' : 'text-mute')}><n.I className="size-[1.375rem]" strokeWidth={on ? 2.4 : 1.8} /><span className={cx('text-[0.6875rem] leading-none', on ? 'font-semibold' : 'font-medium')}>{n.t}</span></button>; };
  return <>{!doing && <header className={GLASS} style={{ paddingTop: 'env(safe-area-inset-top)' }}><div className={cx('mx-auto flex h-12 items-center gap-1 px-3', drv && 'max-w-[560px]')}><span className="px-1"><Logo size={24} color="var(--brand)" groove="#fff" /></span>{brands}<span className="flex-1" /><Sync />{!drv && <IconBtn label="Chercher" onClick={() => setFind(true)}><Search /></IconBtn>}{menuBtn}</div></header>}
    <main className={cx('mx-auto px-4 pt-4', drv ? 'max-w-[560px]' : 'max-w-[760px]', doing ? 'pb-6' : 'pb-[calc(88px+env(safe-area-inset-bottom))]')}>{old}<Failed /><Page role={role} desk={false} side={false} /></main>
    {!doing && <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/92 backdrop-blur-xl" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}><div className="mx-auto flex h-15 max-w-[560px] items-center"><div className="flex h-full flex-1">{ns.slice(0, half).map(tab)}</div><div className="flex w-16 shrink-0 justify-center"><JarvisButton size={42} /></div><div className="flex h-full flex-1">{ns.slice(half).map(tab)}</div></div></nav>}
    {jr}<Listening /><Aim /><Over menu={menu} find={find} role={role} setMenu={setMenu} setFind={setFind} /></>;
}
const Over = ({ menu, find, role, setMenu, setFind }: { menu: boolean; find: boolean; role: Role; setMenu: (b: boolean) => void; setFind: (b: boolean) => void }) => <AnimatePresence>{menu && <Menu key="m" close={() => setMenu(false)} role={role} />}{find && <Find key="f" close={() => setFind(false)} role={role} />}</AnimatePresence>;
/** L'espace où l'on travaille, à la Coda : un nom, une flèche, et la marque change partout. */
function Brands({ gbd, one }: { gbd: boolean; one: boolean }) {
  const me = useMe(), brand = useStore((s) => s.brand), [at, setAt] = useState<DOMRect>(), name = gbd ? 'GBD' : BRAND[brand];
  if (one) return <span className="px-1.5 text-[0.9375rem] font-semibold">{name}</span>;
  const it = (on: boolean, t: string, sub: string, f: () => void) => <button key={t} type="button" role="menuitemradio" aria-checked={on} onClick={() => { setAt(undefined); f(); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-soft"><span className="flex-1"><span className="block text-[0.875rem] font-medium">{t}</span><span className="block text-[0.75rem] text-mute">{sub}</span></span>{on && <Check className="size-4 text-brand2" />}</button>;
  return <><button type="button" aria-haspopup="menu" aria-expanded={!!at} aria-label={`Espace ${name}, changer`} onClick={(e) => setAt(at ? undefined : e.currentTarget.getBoundingClientRect())} className="press flex h-9 items-center gap-1 rounded-lg px-1.5 text-[0.9375rem] font-semibold hover:bg-soft lg:h-8">{name}<ChevronsUpDown className="size-3.5 text-mute" /></button>{at && <Popover at={new DOMRect(at.left, at.bottom + 4, -8, 0)} label="Changer d’espace" w={230} onClose={() => setAt(undefined)}><div className="p-1.5">{me.brands.map((b: BrandId) => it(brand === b && !gbd, BRAND[b], b === 'tamz' ? 'Son propre stock, ses clients' : 'Dattes et pâtes à tartiner', () => { if (brand !== b) openBrand(b); go('/'); }))}<div className="my-1 border-t border-line" />{it(gbd, 'GBD', 'Résultats des deux marques', () => go('/gbd'))}</div></Popover>}</>;
}
function Sync() { const n = useStore((s) => s.outbox.length), on = useStore((s) => s.online); return on ? null : <button type="button" onClick={() => void pull()} className="flex h-8 items-center gap-1.5 rounded-lg bg-warnbg px-2.5 text-[0.8125rem] font-semibold text-warn"><CloudOff className="size-4.5" />{n ? `${n} en attente` : 'Hors ligne'}</button>; }
/** Ce que le serveur a refusé ne disparaît jamais en silence. */
function Failed() { const f = useStore((s) => s.failed); if (!f.length) return null; const last = f.at(-1)!; return <div className="mb-3 flex items-center gap-3 rounded-xl bg-badbg py-1 pl-3.5 pr-1 text-bad lg:mx-5 lg:mt-3"><p className="flex-1 text-[0.875rem] font-semibold">Pas enregistré. {last.text.replace(/^[\w.]+ : /, '')}{f.length > 1 && ` (et ${f.length - 1} autres)`}</p><IconBtn label="Compris" onClick={() => { useStore.setState({ failed: [] }); const s = useStore.getState(); localStorage.removeItem(`3pits:${s.session?.user?.id}:${s.brand}:failed`); }}><X className="size-5" /></IconBtn></div>; }
function Refresh({ on, brand }: { on: string; brand: BrandId }) { const [b, setB] = useState(false); return <div className="mb-3 flex items-center gap-3 rounded-xl bg-todobg py-1 pl-3.5 pr-1.5 lg:mb-0"><p className="flex-1 text-[0.875rem]">Les données d’exemple s’arrêtent au {shortDay(on)}.</p><Btn size="sm" tone="white" busy={b} icon={<RefreshCw className="size-4.5" />} onClick={async () => { setB(true); try { await resetNow(brand); } catch (e) { toast((e as Error).message, 'bad'); } setB(false); }}>Remettre à aujourd’hui</Btn></div>; }

function Menu({ close, role }: { close: () => void; role: Role }) {
  const me = useMe(), it = (I: typeof Boxes, t: string, to: string) => <Row left={<I className="size-4.5 text-brand2" />} title={t} onClick={() => { close(); go(to); }} />;
  return <Sheet title={<span className="flex items-center gap-3"><Face name={me.name} />{me.name}</span>} onClose={close}><div className="space-y-3 pb-4">{role === 'manager' && <List>{it(FileUp, 'Importer un fichier', '/importer')}{it(History, 'Historique', '/historique')}{it(Settings, 'Réglages', '/reglages')}</List>}<List><Row left={<LogOut className="size-4.5 text-mute" />} title="Changer de personne" onClick={() => { close(); void signOut(); }} /></List></div></Sheet>;
}
/** Une seule recherche pour tout. Si rien ne correspond, la phrase part à Jarvis. */
function Find({ close, role }: { close: () => void; role: Role }) {
  const s = useS(), now = useNow(), [q, setQ] = useState(''), to = (p: string) => () => { close(); go(p); };
  const cs = Object.values(s.clients).filter((c) => !c.archived && match(q, c.name, c.area, c.phone, ...c.contacts.map((x) => x.name))).slice(0, 6), ps = Object.values(s.products).filter((p) => !p.archived && match(q, p.name, p.sku, p.barcode)).slice(0, 6), is = Object.values(s.invoices).filter((i) => i.number && match(q, i.number, clientName(s, i.clientId))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4), ts = Object.values(s.tasks).filter((t) => !t.done && match(q, t.title)).slice(0, 4);
  const G = ({ t, children }: { t: string; children: ReactNode }) => <Section title={t}><List>{children}</List></Section>, form = (f: () => void) => () => { close(); f(); };
  const acts = ([['Nouvelle commande', CalendarPlus, () => openForm('order')], ['Un client a payé', Banknote, () => openForm('pay')], ['Nouvelle facture', Receipt, () => openForm('invoice')], ['Ajouter au stock', Boxes, () => openForm('stock')], ['Achat ou dépense', ShoppingBag, () => openForm('buy')], ['Nouvelle tâche', Check, () => openForm('task')], ['Nouveau client', Users, () => openForm('client')], ['Importer un fichier Excel', FileUp, () => go('/importer')]] as [string, typeof Boxes, () => void][]).filter(([t], i) => match(q, t) && (role === 'manager' || [1, 2, 4].includes(i)));
  return <Sheet title="Chercher" onClose={close}><div className="sticky top-0 z-10 bg-bg pb-1"><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { if (cs[0]) to(`/clients/${cs[0].id}`)(); else if (ps[0]) to(`/stock/${ps[0].id}`)(); else if (q && acts[0]) form(acts[0][2])(); else if (q) { close(); void askJarvis(q); } } }} placeholder="Client, produit, facture, ou une action" aria-label="Chercher partout" className="h-11 w-full rounded-lg bg-white px-3.5 text-[1rem] ring-1 ring-inset ring-line focus:outline-none focus:ring-2 focus:ring-brand2" /></div>
    {q ? <><button type="button" onClick={() => { close(); void askJarvis(q); }} className="press mb-4 mt-2 flex min-h-10 w-full items-center gap-2.5 rounded-lg bg-tint px-3.5 py-2 text-left text-[0.875rem] font-medium"><Sparkles className="size-4 shrink-0 text-brand2" />Demander à Jarvis : « {q} »</button>{cs.length > 0 && <G t="Clients">{cs.map((c) => <Row key={c.id} left={<Face name={c.name} size={30} />} title={c.name} sub={c.area} onClick={to(`/clients/${c.id}`)} />)}</G>}{ps.length > 0 && <G t="Produits">{ps.map((p) => <Row key={p.id} left={<Thumb p={p} size={32} />} title={p.name} right={<span className="num font-semibold">{s.stock[p.id] ?? 0}</span>} onClick={to(`/stock/${p.id}`)} />)}</G>}{is.length > 0 && <G t="Factures">{is.map((i) => <Row key={i.id} title={i.number} sub={clientName(s, i.clientId)} right={shortDay(i.date)} onClick={to(`/argent/${i.id}`)} />)}</G>}{ts.length > 0 && <G t="Tâches">{ts.map((t) => <Row key={t.id} title={t.title} sub={t.date && sayDay(t.date, now)} onClick={() => { close(); openForm('task', { id: t.id }); }} />)}</G>}</> : null}{acts.length > 0 && <G t="Actions">{acts.map(([t, I, f]) => <Row key={t} left={<I className="size-4 text-brand2" />} title={t} onClick={form(f)} />)}</G>}</Sheet>;
}
