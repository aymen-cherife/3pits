import 'server-only';
import type { BrandId, User } from '@/domain/types';
import { DomainError } from '@/domain/types';
import { BRANDS } from '@/domain/seed';
import { tech } from './org';
import { invoicePdf } from './pdf';
import { read, write } from './store';

async function transport() {
  const { smtp } = await tech(); if (!smtp) throw new DomainError('L’envoi d’e-mails n’est pas encore réglé (Réglages, Développeur)');
  const nm = await import('nodemailer');
  return { from: smtp.from || smtp.user, t: nm.createTransport({ host: smtp.host, port: smtp.port, secure: smtp.port === 465, requireTLS: smtp.port !== 465 && !/^(localhost|127\.)/.test(smtp.host), auth: { user: smtp.user, pass: smtp.pass }, connectionTimeout: 10_000, greetingTimeout: 10_000 }) };
}
const explain = (e: any) => (e?.code === 'EAUTH' ? 'Identifiants refusés. Avec Gmail, il faut un mot de passe d’application.' : `Serveur d’e-mail injoignable (${e?.code ?? e?.message ?? 'erreur'})`);
export async function testMail() { try { await (await transport()).t.verify(); return { ok: true, text: 'Connexion au serveur d’e-mail réussie' }; } catch (e) { return { ok: false, text: e instanceof DomainError ? e.message : explain(e) }; } }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export async function sendInvoices(brand: BrandId, user: User, p: { ids: string[]; to: string; subject: string; message: string }) {
  const { state } = await read(brand);
  const invs = p.ids.map((i) => state.invoices[i]); if (invs.some((i) => !i || i.status !== 'emise')) throw new DomainError('Seule une facture émise peut être envoyée');
  const { t, from } = await transport(), color = brand === 'thedate' ? '#0a2e24' : '#24215c';
  const attachments = await Promise.all(invs.map(async (i) => ({ filename: `${i.number}.pdf`, content: Buffer.from(await invoicePdf(state, i.id)), contentType: 'application/pdf' })));
  try {
    await t.sendMail({ from: from.includes('<') ? from : { name: BRANDS[brand].name, address: from }, to: p.to, subject: p.subject, text: p.message, html: `<div style="font:15px/1.6 Arial,sans-serif;color:#0f0e0f;max-width:560px"><div style="height:4px;background:${color};margin-bottom:20px"></div>${esc(p.message).replace(/\n/g, '<br>')}</div>`, attachments });
  } catch (e) { console.error('mail', e); throw new DomainError(explain(e)); }
  // L'envoi est parti : sa trace ne doit pas faire croire à un échec.
  const r = await write(brand, user, invs.map((i) => ({ id: crypto.randomUUID(), type: 'invoice.sent', payload: { id: i.id, to: p.to } })));
  return { ok: true, v: r.v };
}
