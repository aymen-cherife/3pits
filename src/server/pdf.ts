import 'server-only';
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import type { Id, State } from '@/domain/types';
import { totals } from '@/domain/select';
import { dt3, numDay, qty } from '@/domain/util';
import { amountInWords } from '@/domain/words';

const INK = rgb(0.06, 0.055, 0.06), GREY = rgb(0.4, 0.44, 0.43), RULE = rgb(0.85, 0.88, 0.87);
const TINT = { thedate: rgb(0.04, 0.18, 0.14), tamz: rgb(0.14, 0.13, 0.36) };
// Les polices standard du PDF ne connaissent que le jeu Windows-1252.
const safe = (s: string) => s.replace(/[\u202f\u00a0\u2009]/g, ' ').replace(/[œ]/g, 'oe').replace(/−/g, '-').replace(/[^\x20-\x7e\u00a1-\u00ff’‘“”–—…€]/g, '?');

export async function invoicePdf(s: State, id: Id): Promise<Uint8Array> {
  const i = s.invoices[id], c = s.clients[i.clientId], L = s.settings.legal, tint = TINT[s.brand];
  const doc = await PDFDocument.create(); doc.setTitle(`${i.type === 'avoir' ? 'Avoir' : 'Facture'} ${i.number ?? 'brouillon'}`);
  const R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
  let pg: PDFPage = doc.addPage([595, 842]), y = 0;
  const put = (t: string, x: number, yy: number, size = 9.5, f: PDFFont = R, color = INK, right = false) => { const v = safe(t); pg.drawText(v, { x: right ? x - f.widthOfTextAtSize(v, size) : x, y: yy, size, font: f, color }); };
  const wrap = (t: string, w: number, size = 9.5, f = R) => { const out: string[] = []; let cur = ''; for (const word of safe(t).split(' ')) { const n = cur ? `${cur} ${word}` : word; if (f.widthOfTextAtSize(n, size) > w && cur) { out.push(cur); cur = word; } else cur = n; } if (cur) out.push(cur); return out; };
  const rule = (yy: number, color = RULE, h = 0.7) => pg.drawRectangle({ x: 48, y: yy, width: 499, height: h, color });
  const head = () => {
    pg.drawRectangle({ x: 0, y: 836, width: 595, height: 6, color: tint });
    put(s.brand === 'thedate' ? 'TheDate' : 'TAMZ', 48, 782, 22, B, tint);
    [L.name, L.address, `MF : ${L.mf}`, [L.phone, L.email].filter(Boolean).join('  ')].forEach((t, k) => put(t, 48, 764 - k * 12.5, 8.5, R, GREY));
    put(i.type === 'avoir' ? 'AVOIR' : 'FACTURE', 547, 784, 16, B, INK, true); put(i.number ?? 'BROUILLON', 547, 766, 11, B, INK, true);
    put(`Date : ${numDay(i.date)}`, 547, 750, 9, R, GREY, true); if (i.type === 'facture') put(`Échéance : ${numDay(i.due)}`, 547, 737, 9, R, GREY, true); else put(`Sur facture ${s.invoices[i.refId!]?.number ?? ''}`, 547, 737, 9, R, GREY, true);
  };
  const cols = () => { pg.drawRectangle({ x: 48, y: y - 6, width: 499, height: 20, color: tint }); const w = rgb(1, 1, 1); put('Désignation', 56, y, 8.5, B, w); put('Qté', 345, y, 8.5, B, w, true); put('PU HT', 410, y, 8.5, B, w, true); put('TVA', 455, y, 8.5, B, w, true); put('Total HT', 539, y, 8.5, B, w, true); y -= 24; };
  head(); put('Client', 48, 694, 8.5, R, GREY); put(c.name, 48, 680, 12, B); let cy = 666; for (const t of [c.address || c.area, c.mf && `MF : ${c.mf}`].filter(Boolean) as string[]) { put(t, 48, cy, 9, R, GREY); cy -= 12.5; }
  y = 632; cols();
  for (const l of i.lines) {
    const ls = wrap(l.label, 240);
    if (y - ls.length * 12 < 60) { pg = doc.addPage([595, 842]); head(); y = 700; cols(); }
    ls.forEach((t, k) => put(t, 56, y - k * 12)); put(qty(l.q), 345, y, 9.5, R, INK, true); put(dt3(l.price), 410, y, 9.5, R, INK, true); put(`${l.tva} %`, 455, y, 9.5, R, INK, true); put(dt3(Math.round(l.q * l.price)), 539, y, 9.5, R, INK, true);
    y -= ls.length * 12 + 7; rule(y + 5);
  }
  if (y < 240) { pg = doc.addPage([595, 842]); head(); y = 690; }
  const t = totals(i.lines, i.timbre), rows: [string, number][] = [['Total HT', t.net], ...t.vat.map((v): [string, number] => [`TVA ${v.rate} % sur ${dt3(v.base)}`, v.amount]), ...(t.timbre ? [['Timbre fiscal', t.timbre] as [string, number]] : [])];
  y -= 14; for (const [k, v] of rows) { put(k, 350, y, 9.5, R, GREY); put(dt3(v), 539, y, 9.5, R, INK, true); y -= 16; }
  y -= 10; pg.drawRectangle({ x: 342, y: y - 10, width: 205, height: 26, color: tint }); put('Total TTC', 352, y - 1, 11, B, rgb(1, 1, 1)); put(`${dt3(t.total)} DT`, 539, y - 1, 11, B, rgb(1, 1, 1), true); y -= 38;
  for (const w of wrap(`Arrêté${i.type === 'avoir' ? ' le présent avoir' : 'e la présente facture'} à la somme de : ${amountInWords(t.total)}.`, 490)) { put(w, 48, y); y -= 13; }
  y -= 6; if (i.note) for (const w of wrap(i.note, 490, 9)) { put(w, 48, y, 9, R, GREY); y -= 12; }
  if (L.rib) put(`RIB : ${L.rib}`, 48, y - 6, 9, R, GREY);
  doc.getPages().forEach((p, k, a) => a.length > 1 && p.drawText(`${k + 1} / ${a.length}`, { x: 530, y: 28, size: 8, font: R, color: GREY }));
  return doc.save();
}
