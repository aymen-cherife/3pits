import { DomainError } from '@/domain/types';
import { ht, norm } from '@/domain/util';

export type Entity = 'products' | 'clients' | 'materials';
export interface Table { file: string; sheet: string; headers: string[]; rows: unknown[][] }
type F = { label: string; hint: string; kind: 'text' | 'num' | 'money' | 'int'; words: string[] };
const t = (label: string, words: string[], hint = label, kind: F['kind'] = 'text'): F => ({ label, hint, kind, words });

export const FIELDS: Record<Entity, Record<string, F>> = {
  products: {
    name: t('Nom', ['nom', 'produit', 'designation', 'article', 'libelle']), cat: t('Famille', ['famille', 'categorie', 'type', 'gamme']), price: t('Prix', ['prix', 'pv', 'tarif', 'prix vente', 'pu'], 'prix de vente', 'money'), stock: t('Stock', ['stock', 'quantite', 'qte', 'reste', 'dispo'], 'quantité en stock', 'num'), low: t('Alerte sous', ['seuil', 'alerte', 'minimum', 'min'], 'seuil d’alerte', 'num'),
    sku: t('Référence', ['reference', 'ref', 'sku', 'code']), barcode: t('Code-barres', ['code barre', 'code barres', 'ean', 'gencod']), weight: t('Poids', ['poids', 'grammage', 'format']), cost: t('Coût', ['cout', 'prix revient', 'revient', 'prix achat'], 'coût de revient', 'money'), shelfDays: t('Se garde (jours)', ['dlc', 'conservation', 'duree'], 'durée de conservation en jours', 'int'), tva: t('TVA', ['tva'], 'taux de TVA en %', 'num'), ingredients: t('Ingrédients', ['ingredients', 'composition']), desc: t('Description', ['description', 'detail']),
  },
  clients: {
    name: t('Nom', ['nom', 'client', 'magasin', 'raison sociale', 'societe', 'point de vente']), parentName: t('Enseigne', ['enseigne', 'chaine', 'groupe'], 'enseigne ou chaîne dont dépend le magasin'), area: t('Quartier', ['quartier', 'zone', 'ville', 'region', 'secteur']), address: t('Adresse', ['adresse']), phone: t('Téléphone', ['telephone', 'tel', 'gsm', 'mobile', 'portable']), email: t('E-mail', ['email', 'mail', 'e mail']), contact: t('Contact', ['contact', 'responsable', 'interlocuteur', 'gerant']), mf: t('Matricule fiscal', ['matricule', 'mf', 'matricule fiscal']), terms: t('Paie sous (jours)', ['delai', 'echeance', 'delai paiement'], 'délai de paiement en jours', 'int'), note: t('Note', ['note', 'remarque', 'commentaire', 'observation']),
  },
  materials: { name: t('Nom', ['nom', 'matiere', 'article', 'designation', 'ingredient', 'produit']), unit: t('Unité', ['unite', 'u', 'um']), stock: t('Stock', ['stock', 'quantite', 'qte', 'reste'], 'quantité en stock', 'num'), price: t('Prix', ['prix', 'cout', 'pu'], 'prix pour une unité', 'money'), low: t('Alerte sous', ['seuil', 'alerte', 'minimum', 'min'], 'seuil d’alerte', 'num'), supplier: t('Fournisseur', ['fournisseur', 'chez']) },
};
export const NAMES: Record<Entity, string> = { products: 'Produits', clients: 'Clients', materials: 'Matières' };

const cell = (v: any): unknown => { if (v === null || v === undefined) return ''; if (v instanceof Date) return v.toISOString().slice(0, 10); if (typeof v === 'object') return 'result' in v ? cell(v.result) : 'richText' in v ? v.richText.map((x: any) => x.text).join('') : 'text' in v ? cell(v.text) : ''; return typeof v === 'string' ? v.trim() : v; };

function parseCsv(txt: string): unknown[][] {
  const first = txt.split('\n', 1)[0], sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0], out: string[][] = [[]]; let cur = '', q = false;
  for (let i = 0; i < txt.length; i++) { const c = txt[i]; if (q) { if (c === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"' && !cur) q = true; else if (c === sep) { out.at(-1)!.push(cur.trim()); cur = ''; } else if (c === '\n') { out.at(-1)!.push(cur.trim()); cur = ''; out.push([]); } else if (c !== '\r') cur += c; }
  if (cur || out.at(-1)!.length) out.at(-1)!.push(cur.trim()); return out;
}
/** La ligne d'en-tête n'est pas toujours la première : un titre ou un logo la précède souvent. */
export function shape(file: string, sheet: string, grid: unknown[][]): Table | undefined {
  const rows = grid.map((r) => Array.from(r, (x) => (x === undefined ? '' : x))).filter((r) => r.some((x) => x !== '')); if (rows.length < 2) return;
  const known = new Set(Object.values(FIELDS).flatMap((f) => Object.values(f).flatMap((x) => x.words)));
  const score = (r: unknown[]) => r.filter((x) => typeof x === 'string' && x).length + 3 * r.filter((x) => typeof x === 'string' && [...known].some((w) => norm(x) === w || norm(x).startsWith(w + ' '))).length;
  let h = 0; rows.slice(0, 12).forEach((r, i) => { if (score(r) > score(rows[h])) h = i; });
  const w = Math.max(...rows.map((r) => r.length)), seen = new Map<string, number>(), headers = Array.from({ length: w }, (_, i) => { const b = String(rows[h][i] ?? '').replace(/\s+/g, ' ').trim() || `Colonne ${i + 1}`, n = (seen.get(b) ?? 0) + 1; seen.set(b, n); return n > 1 ? `${b} (${n})` : b; });
  const used = headers.map((_, i) => rows.slice(h + 1).some((r) => (r[i] ?? '') !== ''));
  return { file, sheet, headers: headers.filter((_, i) => used[i]), rows: rows.slice(h + 1).map((r) => headers.map((_, i) => r[i] ?? '').filter((_, i) => used[i])) };
}
export async function readTables(f: File): Promise<Table[]> {
  if (f.size > 8e6) throw new DomainError('Fichier trop lourd (8 Mo maximum)');
  let out: (Table | undefined)[];
  if (/\.(csv|txt|tsv)$/i.test(f.name)) { const b = await f.arrayBuffer(); let s = new TextDecoder('utf-8').decode(b); if (s.includes('\ufffd')) s = new TextDecoder('windows-1252').decode(b); out = [shape(f.name, 'Feuille 1', parseCsv(s.replace(/^\ufeff/, '')))]; }
  else if (/\.xlsx$/i.test(f.name)) {
    const X = (await import('exceljs')).default, wb = new X.Workbook(); try { await wb.xlsx.load(await f.arrayBuffer()); } catch { throw new DomainError('Ce fichier Excel est illisible'); }
    out = wb.worksheets.filter((w) => w.state === 'visible').map((w) => { const g: unknown[][] = []; w.eachRow((r) => { const l: unknown[] = []; r.eachCell({ includeEmpty: true }, (c, i) => { l[i - 1] = c.isMerged && c.master !== c ? '' : cell(c.value); }); g.push(l); }); return shape(f.name, w.name, g.slice(0, 5001)); });
  } else throw new DomainError('Il faut un fichier .xlsx ou .csv');
  const ok = out.filter((x): x is Table => !!x); if (!ok.length) throw new DomainError('Je ne trouve pas de tableau dans ce fichier'); return ok;
}
/** Ce que Jarvis voit : les en-têtes et quelques lignes, jamais tout le fichier. */
export const describe = (ts: Table[]) => JSON.stringify(ts.slice(0, 5).map((x) => ({ fichier: x.file, feuille: x.sheet, lignes: x.rows.length, en_tetes: x.headers, exemples: x.rows.slice(0, 8) }))).slice(0, 58_000);

const like = (h: string, w: string) => (h === w ? 3 : h.startsWith(w + ' ') || h.endsWith(' ' + w) ? 2 : w.length > 3 && h.includes(w) ? 1 : 0);
export function guess(e: Entity, tb: Table): { mapping: Record<string, string>; priceTtc: boolean } {
  const pairs = Object.entries(FIELDS[e]).flatMap(([k, f]) => tb.headers.map((h) => ({ k, h, s: Math.max(...f.words.map((w) => like(norm(h), w))) }))).filter((x) => x.s).sort((a, b) => b.s - a.s), mapping: Record<string, string> = {}, used = new Set<string>();
  for (const x of pairs) if (!mapping[x.k] && !used.has(x.h)) { mapping[x.k] = x.h; used.add(x.h); }
  return { mapping, priceTtc: /ttc/.test(norm(mapping.price ?? '')) };
}
export function guessEntity(tb: Table): Entity {
  const h = tb.headers.map(norm).join(' '), n = norm(tb.sheet + ' ' + tb.file), hit = (r: RegExp) => Number(r.test(h)) + 2 * Number(r.test(n));
  const s = { clients: hit(/client|magasin|enseigne|telephone|gsm|adresse|matricule/), materials: hit(/matiere|fournisseur|unite/), products: hit(/produit|article|prix|ean|reference/) };
  return (Object.entries(s) as [Entity, number][]).sort((a, b) => b[1] - a[1])[0][0];
}
/** « 1 250,500 », « 5,5 DT », « 1.250,5 » : lu comme un Tunisien l'écrit. */
export function num(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  let x = String(v ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(/[^\d.,-]/g, '').replace(/^[.,]+|[.,]+$/g, ''); if (!/\d/.test(x)) return;
  if (x.includes(',') && x.includes('.')) x = x.lastIndexOf(',') > x.lastIndexOf('.') ? x.replace(/\./g, '').replace(',', '.') : x.replace(/,/g, ''); else x = x.replace(',', '.');
  const n = Number(x); return Number.isNaN(n) ? undefined : n;
}
export function build(e: Entity, tb: Table, mapping: Record<string, string>, priceTtc: boolean, tva: number) {
  const idx = Object.fromEntries(Object.entries(mapping).map(([k, h]) => [k, tb.headers.indexOf(h)]).filter(([, i]) => (i as number) >= 0)) as Record<string, number>;
  const rows: Record<string, unknown>[] = [], skipped: { line: number; why: string }[] = [];
  tb.rows.forEach((r, i) => {
    const o: Record<string, unknown> = {}; let bad = '';
    for (const [k, c] of Object.entries(idx)) { const f = FIELDS[e][k], v = r[c]; if (v === '' || v === undefined || v === null) continue; if (f.kind === 'text') { o[k] = String(v).slice(0, k === 'name' ? 120 : 200); continue; } const n = num(v); if (n === undefined) { bad ||= `${f.label} illisible : « ${String(v).slice(0, 30)} »`; continue; } o[k] = f.kind === 'money' ? Math.round(n * 1000) : f.kind === 'int' ? Math.round(n) : n; }
    if (k0(o.name)) return void skipped.push({ line: i + 1, why: 'pas de nom' }); if (/^(sous )?total( |$)/.test(norm(String(o.name)))) return void skipped.push({ line: i + 1, why: 'ligne de total' });
    if (typeof o.tva === 'number' && o.tva > 0 && o.tva < 1) o.tva = Math.round(o.tva * 100); if (e === 'products' && priceTtc && typeof o.price === 'number') o.price = ht(o.price, (o.tva as number) ?? tva);
    if (bad) { skipped.push({ line: i + 1, why: bad }); return; } if ((o.price as number) < 0 || (o.stock as number) < 0 || (o.low as number) < 0) { skipped.push({ line: i + 1, why: 'nombre négatif' }); return; }
    rows.push(o);
  });
  return { rows, skipped };
}
const k0 = (x: unknown) => !String(x ?? '').trim();

/** Fichier Excel propre pour le comptable. */
export async function writeBook(name: string, sheets: { name: string; cols: { h: string; w?: number; money?: boolean }[]; rows: (string | number | null | undefined)[][]; total?: boolean }[]) {
  const X = (await import('exceljs')).default, wb = new X.Workbook();
  for (const x of sheets) {
    const w = wb.addWorksheet(x.name, { views: [{ state: 'frozen', ySplit: 1 }] }); w.columns = x.cols.map((c) => ({ header: c.h, width: c.w ?? 16, style: c.money ? { numFmt: '#,##0.000' } : {} }));
    x.rows.forEach((r) => w.addRow(r)); w.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; w.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A2E24' } };
    if (x.total && x.rows.length) { const n = x.rows.length + 1, r = w.addRow(x.cols.map((c, i) => (i === 0 ? 'Total' : c.money ? { formula: `SUM(${w.getColumn(i + 1).letter}2:${w.getColumn(i + 1).letter}${n})`, result: x.rows.reduce((a, y) => a + Number(y[i] ?? 0), 0) } : null))); r.font = { bold: true }; }
    if (x.rows.length) w.autoFilter = { from: { row: 1, column: 1 }, to: { row: x.rows.length + 1, column: x.cols.length } };
  }
  const u = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), a = document.createElement('a'); a.href = u; a.download = `${name}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 10_000);
}
