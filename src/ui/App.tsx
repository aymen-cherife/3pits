import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Boxes, CalendarDays, CloudOff, FileUp, History, LayoutGrid, Loader2, LogOut, Map as MapIcon, Receipt, RefreshCw, Search, Settings, ShoppingBag, Sparkles, Truck, Users, Wallet, X } from 'lucide-react';
import type { BrandId, Role } from '@/domain/types';
import { clientName } from '@/domain/select';
import { match, sayDay, shortDay } from '@/domain/util';
import { openBrand, pull, signIn, signOut, start, toast, useMe, useNow, useS, useStore, type Session } from './store';
import { go, useRoute } from './router';
import { FormHost, openForm } from './forms';
import { PrintHost } from './Paper';
import { Logo, Wordmark } from './Logo';
import { Btn, cx, Face, IconBtn, List, Row, Sheet, Thumb, Toasts, useDesktop } from './kit';
import { Aim, JarvisButton, JarvisPanel, Listening } from './jarvis/Jarvis';
import { askJarvis, openJarvis, useJarvis } from './jarvis/state';
import Topo from './pages/Topo';
import Jour from './pages/Jour';
import Passage from './pages/Passage';
import Clients, { ClientPage } from './pages/Clients';
import Stock, { ProductPage } from './pages/Stock';
import Argent, { InvoicePage } from './pages/Argent';
import Historique from './pages/Historique';
import Importer from './pages/Importer';
import Reglages, { BRAND, resetNow, ROLES } from './pages/Reglages';
import Gbd from './pages/Gbd';
import Mois, { Achats } from './pages/Compta';
import { DriverHome, DriverVan } from './driver/Driver';

export default function App() {
  const session = useStore((s) => s.session), view = useStore((s) => s.view), brand = useStore((s) => s.brand);
  useEffect(() => { void start(); if (process.env.NODE_ENV === 'production') void navigator.serviceWorker?.register('/sw.js').catch(() => {}); }, []);
  useEffect(() => {
    if (!session?.user) return; let n = 0; const seen = () => document.visibilityState === 'visible' && void pull(), t = setInterval(() => { n++; const { online } = useStore.getState(); if (document.visibilityState === 'visible' && (online || n % 3 === 0)) void pull(); }, 4000);
    document.addEventListener('visibilitychange', seen); addEventListener('online', seen); return () => { clearInterval(t); document.removeEventListener('visibilitychange', seen); removeEventListener('online', seen); };
  }, [session?.user]);
  useEffect(() => { document.querySelector('meta[name=theme-color]')?.setAttribute('content', brand === 'tamz' ? '#24215c' : '#0a2e24'); useJarvis.setState({ for: undefined, msgs: [], focus: [] }); if (useJarvis.getState().open) openJarvis(); }, [brand]);
  if (!session) return <Splash />;
  if (!session.user) return <><Login session={session} /><Toasts /></>;
  if (!view) return <Splash wait />;
  return <><div id="app"><Shell role={session.user.role} /><FormHost /><Toasts /></div><PrintHost /></>;
}
function Splash({ wait }: { wait?: boolean }) { const online = useStore((s) => s.online); return <div className="grid min-h-dvh place-items-center bg-brand"><div className="text-center text-white"><motion.div animate={{ scale: [1, 1.05, 1] }} transition={{ repeat: Infinity, duration: 1.4 }}><Logo size={72} color="var(--mint)" /></motion.div>{wait && !online && <div className="mt-6"><p>Pas de réseau.</p><Btn tone="mint" size="sm" className="mt-3" onClick={() => void pull(true)}>Réessayer</Btn></div>}</div></div>; }

const WHAT: Record<Role, string> = { manager: 'Tout voir, tout décider', livreur: 'Ma route et mon van', comptable: 'Le mois, les factures, les pièces' };
function Login({ session }: { session: Session }) {
  const [who, setWho] = useState<Session['profiles'][number]>(), [pin, setPin] = useState(''), [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const enter = async (id: string, code?: string) => { setBusy(id); setErr(''); try { await signIn(id, code); } catch (e) { setErr((e as Error).message); setPin(''); } setBusy(''); };
  return <main className="grid min-h-dvh bg-brand lg:grid-cols-2" data-brand="thedate"><div className="flex flex-col justify-between px-6 pb-7 pt-12 text-white lg:p-14"><Wordmark size={40} groove="var(--brand)" /><h1 className="disp mt-10 max-w-[12ch] text-[42px] leading-[1.03] lg:text-[72px]">Le travail du jour, au même endroit.</h1><span className="hidden text-white/70 lg:block">TheDate et TAMZ</span></div>
    <div className="rounded-t-[32px] bg-bg px-5 pb-10 pt-7 lg:grid lg:place-items-center lg:rounded-none"><div className="mx-auto w-full max-w-[440px]">{!who ? <><h2 className="mb-4 text-[20px] font-bold">Qui es-tu ?</h2><div className="space-y-2.5">{session.profiles.map((p) => <button key={p.id} type="button" onClick={() => (p.hasPin || !session.demo ? setWho(p) : void enter(p.id))} className="press card flex min-h-20 w-full items-center gap-4 p-4 text-left hover:bg-tint/50"><Face name={p.name} size={52} /><span className="flex-1"><span className="block text-[19px] font-bold leading-tight">{p.name}</span><span className="text-[15.5px] text-mute">{ROLES[p.role]}{p.brands.length === 1 ? ` ${BRAND[p.brands[0]]}` : ''}. {WHAT[p.role]}</span></span>{busy === p.id && <Loader2 className="size-5 animate-spin" />}</button>)}</div>{session.demo && <p className="mt-5 text-[15px] text-mute">Version de démonstration : les clients, les quantités et les montants sont inventés.</p>}{!session.profiles.length && <p className="text-mute">Pas de réseau. <button type="button" className="font-bold text-brand2" onClick={() => void start()}>Réessayer</button></p>}</>
      : <form onSubmit={(e) => { e.preventDefault(); void enter(who.id, pin); }}><button type="button" onClick={() => { setWho(undefined); setErr(''); setPin(''); }} className="mb-4 flex h-11 items-center gap-2 font-semibold text-brand2"><ArrowLeft className="size-5" />Quelqu’un d’autre</button><h2 className="disp text-[28px]">Ton code, {who.name}</h2><input autoFocus aria-label="Code" type="password" inputMode="numeric" autoComplete="current-password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} className="num mt-4 h-20 w-full rounded-[22px] bg-white text-center text-[36px] tracking-[0.4em] ring-1 ring-inset ring-line focus:outline-none focus:ring-2 focus:ring-brand2" /><Btn type="submit" full size="lg" className="mt-4" busy={!!busy} disabled={pin.length < 4}>Entrer</Btn></form>}{err && <p role="alert" className="mt-4 rounded-2xl bg-badbg px-4 py-3 font-semibold text-bad">{err}</p>}</div></div></main>;
}

function Opener({ f }: { f: () => void }) { const done = useRef(false); useEffect(() => { if (!done.current) { done.current = true; f(); go('/', true); } }); return null; }
function Page({ role }: { role: Role }) {
  const { parts: [a, b], q } = useRoute(), money = role !== 'livreur';
  if (role === 'manager') switch (a) { case 'aujourdhui': return <Jour />; case 'clients': return b ? <ClientPage key={b} id={b} /> : <Clients />; case 'stock': return b ? <ProductPage key={b} id={b} /> : <Stock />; case 'historique': return <Historique />; case 'importer': return <Importer />; case 'reglages': return <Reglages />; }
  if (role !== 'comptable' && a === 'passage' && b) return <Passage key={b} id={b} />;
  if (money) switch (a) { case 'gbd': return <Gbd />; case 'argent': return b ? <InvoicePage key={b} id={b} /> : <Argent base={role === 'comptable' ? '/factures' : '/argent'} />; case 'factures': return <Argent base="/factures" />; case 'achats': return <Achats />; case 'achat': return <Opener f={() => openForm('buy', { id: b })} />; case 'encaisser': return <Opener f={() => openForm('pay', { clientId: q.get('client') ?? undefined })} />; }
  if (role === 'livreur') return a === 'van' ? <DriverVan /> : <DriverHome />;
  return role === 'comptable' ? <Mois /> : <Topo />;
}

const NAV: Record<Role, { to: string; t: string; I: typeof Boxes }[]> = {
  manager: [{ to: '/', t: 'Topo', I: LayoutGrid }, { to: '/aujourdhui', t: 'Aujourd’hui', I: CalendarDays }, { to: '/clients', t: 'Clients', I: Users }, { to: '/stock', t: 'Stock', I: Boxes }, { to: '/argent', t: 'Argent', I: Wallet }],
  livreur: [{ to: '/', t: 'Ma route', I: MapIcon }, { to: '/van', t: 'Mon van', I: Truck }],
  comptable: [{ to: '/', t: 'Le mois', I: CalendarDays }, { to: '/factures', t: 'Factures', I: Receipt }, { to: '/achats', t: 'Achats', I: ShoppingBag }],
};
const isOn = (to: string, path: string) => (to === '/' ? path === '/' : path.startsWith(to) || (to === '/aujourdhui' && path.startsWith('/passage')) || (to === '/factures' && path.startsWith('/argent')));

function Shell({ role }: { role: Role }) {
  const d = useDesktop(), { path, parts } = useRoute(), me = useMe(), now = useNow(), brand = useStore((s) => s.brand), session = useStore((s) => s.session)!, [menu, setMenu] = useState(false), [find, setFind] = useState(false), panel = useJarvis((x) => x.open), nav = NAV[role], drv = role === 'livreur', doing = drv && parts[0] === 'passage';
  useEffect(() => { const k = (e: KeyboardEvent) => { if (!(e.ctrlKey || e.metaKey)) return; if (e.key === 'k') { e.preventDefault(); if (!drv) setFind(true); } else if (e.key === 'j') { e.preventDefault(); openJarvis(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [drv]);
  const gbd = path === '/gbd', brands = me.brands.length > 1 && <Brands gbd={gbd} />, menuBtn = <button type="button" aria-label="Menu" onClick={() => setMenu(true)} className="press rounded-full ring-2 ring-white/25"><Face name={me.name} size={40} /></button>;
  const old = session.demo && role === 'manager' && session.seededOn && session.seededOn < now && <Refresh on={session.seededOn} brand={brand} />;
  return <>{d && !drv ? <header className="sticky top-0 z-30 bg-brand text-white"><div className="mx-auto flex h-17 max-w-[1320px] items-center gap-5 px-6"><button type="button" onClick={() => go('/')} aria-label="Accueil"><Wordmark size={27} groove="var(--brand)" /></button>{brands || <b className="rounded-xl bg-white/12 px-3 py-1.5">{BRAND[brand]}</b>}<nav className="ml-2 flex gap-1">{nav.map((n) => <button key={n.to} type="button" aria-current={isOn(n.to, path) ? 'page' : undefined} onClick={() => go(n.to)} className={cx('press h-11 rounded-xl px-4 text-[16px] font-semibold', isOn(n.to, path) ? 'bg-white text-ink' : 'text-white/85 hover:bg-white/12')}>{n.t}</button>)}</nav><span className="flex-1" /><Sync />{role === 'manager' && <button type="button" onClick={() => setFind(true)} className="press flex h-11 items-center gap-2 rounded-xl bg-white/12 px-4 text-[15.5px] text-white/85 hover:bg-white/18"><Search className="size-4.5" />Chercher<kbd className="ml-3 text-[13px] text-white/60">Ctrl K</kbd></button>}{menuBtn}</div></header>
      : !doing && <header className="sticky top-0 z-30 bg-brand text-white" style={{ paddingTop: 'env(safe-area-inset-top)' }}><div className={cx('mx-auto flex h-15 items-center gap-2 px-4', drv && 'max-w-[560px]')}>{brands || <Wordmark size={24} groove="var(--brand)" />}<span className="flex-1" /><Sync />{role === 'manager' && <IconBtn label="Chercher" className="hover:bg-white/12" onClick={() => setFind(true)}><Search className="size-5.5" /></IconBtn>}{menuBtn}</div></header>}
    <main className={cx('mx-auto px-4 pt-5 transition-[padding] lg:px-6 lg:pt-8', drv ? 'max-w-[560px]' : 'max-w-[1320px]', doing ? 'pb-6' : 'pb-[calc(120px+env(safe-area-inset-bottom))] lg:pb-24', d && !drv && panel && 'min-[1500px]:pr-[440px]')}>{old}<Failed /><Page role={role} /></main>
    {d && !drv ? !panel && <div className="fixed bottom-6 right-6 z-30"><JarvisButton size={68} className="shadow-[0_10px_30px_#0f0e0f40]" /></div>
      : !doing && <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}><div className="mx-auto flex h-19 max-w-[560px] items-center">{(() => { const ns = nav.slice(0, role === 'manager' ? 4 : 3), half = Math.ceil(ns.length / 2), tab = (n: (typeof nav)[number]) => { const on = isOn(n.to, path); return <button key={n.to} type="button" aria-current={on ? 'page' : undefined} onClick={() => go(n.to)} className={cx('press flex h-full flex-1 flex-col items-center justify-center gap-1', on ? 'text-brand' : 'text-mute')}><span className={cx('grid h-8 w-13 place-items-center rounded-full transition-colors', on && 'bg-tint')}><n.I className="size-6" strokeWidth={on ? 2.5 : 2} /></span><span className={cx('text-[13px] leading-none', on ? 'font-bold' : 'font-medium')}>{n.t}</span></button>; }; return <>{ns.slice(0, half).map(tab)}<div className="flex w-[78px] shrink-0 justify-center"><JarvisButton size={62} className="-mt-5 ring-[5px] ring-bg" /></div>{ns.slice(half).map(tab)}</>; })()}</div></nav>}
    <JarvisPanel /><Listening /><Aim /><AnimatePresence>{menu && <Menu key="m" close={() => setMenu(false)} role={role} />}{find && <Find key="f" close={() => setFind(false)} />}</AnimatePresence></>;
}
function Brands({ gbd }: { gbd: boolean }) {
  const me = useMe(), brand = useStore((s) => s.brand);
  return <div className="flex rounded-xl bg-white/12 p-1">{me.brands.map((b: BrandId) => { const on = brand === b && !gbd; return <button key={b} type="button" aria-pressed={on} onClick={() => { if (!on) { if (brand !== b) openBrand(b); go('/'); } }} className={cx('relative h-9 rounded-lg px-3 text-[15px] font-bold', on ? 'text-ink' : 'text-white/80')}>{on && <motion.span layoutId="brand" className="absolute inset-0 rounded-lg bg-white" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}<span className="relative">{BRAND[b]}</span></button>; })}<button type="button" aria-pressed={gbd} onClick={() => go('/gbd')} className={cx('relative h-9 rounded-lg px-3 text-[15px] font-bold', gbd ? 'text-ink' : 'text-white/80')}>{gbd && <motion.span layoutId="brand" className="absolute inset-0 rounded-lg bg-white" />}<span className="relative">GBD</span></button></div>;
}
function Sync() { const n = useStore((s) => s.outbox.length), on = useStore((s) => s.online); return on ? null : <button type="button" onClick={() => void pull()} className="flex h-9 items-center gap-1.5 rounded-xl bg-warnbg px-3 text-[14px] font-bold text-warn"><CloudOff className="size-4.5" />{n ? `${n} en attente` : 'Hors ligne'}</button>; }
/** Ce que le serveur a refusé ne disparaît jamais en silence. */
function Failed() { const f = useStore((s) => s.failed); if (!f.length) return null; const last = f.at(-1)!; return <div className="mb-4 flex items-center gap-3 rounded-2xl bg-badbg py-2 pl-4 pr-2 text-bad"><p className="flex-1 text-[15.5px] font-semibold">Pas enregistré. {last.text.replace(/^[\w.]+ : /, '')}{f.length > 1 && ` (et ${f.length - 1} autres)`}</p><IconBtn label="Compris" onClick={() => { useStore.setState({ failed: [] }); const s = useStore.getState(); localStorage.removeItem(`3pits:${s.session?.user?.id}:${s.brand}:failed`); }}><X className="size-5" /></IconBtn></div>; }
function Refresh({ on, brand }: { on: string; brand: BrandId }) { const [b, setB] = useState(false); return <div className="mb-5 flex items-center gap-3 rounded-2xl bg-todobg py-2 pl-4 pr-2"><p className="flex-1 text-[15.5px]">Les données d’exemple s’arrêtent au {shortDay(on)}.</p><Btn size="sm" tone="white" busy={b} icon={<RefreshCw className="size-4.5" />} onClick={async () => { setB(true); try { await resetNow(brand); } catch (e) { toast((e as Error).message, 'bad'); } setB(false); }}>Remettre à aujourd’hui</Btn></div>; }

function Menu({ close, role }: { close: () => void; role: Role }) {
  const me = useMe(), it = (I: typeof Boxes, t: string, to: string) => <Row left={<I className="size-6 text-brand2" />} title={t} onClick={() => { close(); go(to); }} />;
  return <Sheet title={<span className="flex items-center gap-3"><Face name={me.name} />{me.name}</span>} onClose={close}><div className="space-y-3 pb-4">{role === 'manager' && <List>{it(Wallet, 'Argent et factures', '/argent')}{it(ShoppingBag, 'Achats', '/achats')}{it(FileUp, 'Importer un fichier', '/importer')}{it(History, 'Historique', '/historique')}{it(Settings, 'Réglages', '/reglages')}</List>}<List><Row left={<LogOut className="size-6 text-mute" />} title="Changer de personne" onClick={() => { close(); void signOut(); }} /></List></div></Sheet>;
}
/** Une seule recherche pour tout. Si rien ne correspond, la phrase part à Jarvis. */
function Find({ close }: { close: () => void }) {
  const s = useS(), now = useNow(), [q, setQ] = useState(''), to = (p: string) => () => { close(); go(p); };
  const cs = Object.values(s.clients).filter((c) => !c.archived && match(q, c.name, c.area, c.phone, ...c.contacts.map((x) => x.name))).slice(0, 6), ps = Object.values(s.products).filter((p) => !p.archived && match(q, p.name, p.sku, p.barcode)).slice(0, 6), is = Object.values(s.invoices).filter((i) => i.number && match(q, i.number, clientName(s, i.clientId))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4), ts = Object.values(s.tasks).filter((t) => !t.done && match(q, t.title)).slice(0, 4);
  const G = ({ t, children }: { t: string; children: ReactNode }) => <section className="mt-5"><h3 className="mb-2 font-bold">{t}</h3><List>{children}</List></section>;
  return <Sheet title="Chercher" onClose={close}><div className="sticky top-0 z-10 bg-bg pb-1"><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { if (cs[0]) to(`/clients/${cs[0].id}`)(); else if (ps[0]) to(`/stock/${ps[0].id}`)(); else if (q) { close(); void askJarvis(q); } } }} placeholder="Client, produit, facture, tâche" aria-label="Chercher partout" className="h-14 w-full rounded-2xl bg-white px-4 text-[18px] ring-1 ring-inset ring-line focus:outline-none focus:ring-2 focus:ring-brand2" /></div>
    {q ? <><button type="button" onClick={() => { close(); void askJarvis(q); }} className="press mt-3 flex min-h-13 w-full items-center gap-3 rounded-2xl bg-tint px-4 py-2 text-left font-semibold"><Sparkles className="size-5 shrink-0 text-brand2" />Demander à Jarvis : « {q} »</button>{cs.length > 0 && <G t="Clients">{cs.map((c) => <Row key={c.id} left={<Face name={c.name} size={38} />} title={c.name} sub={c.area} onClick={to(`/clients/${c.id}`)} />)}</G>}{ps.length > 0 && <G t="Produits">{ps.map((p) => <Row key={p.id} left={<Thumb p={p} size={42} />} title={p.name} right={<span className="num font-semibold">{s.stock[p.id] ?? 0}</span>} onClick={to(`/stock/${p.id}`)} />)}</G>}{is.length > 0 && <G t="Factures">{is.map((i) => <Row key={i.id} title={i.number} sub={clientName(s, i.clientId)} right={shortDay(i.date)} onClick={to(`/argent/${i.id}`)} />)}</G>}{ts.length > 0 && <G t="Tâches">{ts.map((t) => <Row key={t.id} title={t.title} sub={t.date && sayDay(t.date, now)} onClick={() => { close(); openForm('task', { id: t.id }); }} />)}</G>}</> : <p className="mt-4 text-mute">Tape un nom, un quartier, un numéro de facture. Ou une phrase entière pour Jarvis.</p>}</Sheet>;
}
