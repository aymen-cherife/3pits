import { db } from '@/server/db';
import { json } from '@/server/http';
import { me } from '@/server/org';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await me(); if (!u) return json({ error: 'Connecte-toi' }, 401);
  const { id } = await params;
  if (id === 'exemple') return new Response(null, { status: 307, headers: { Location: '/facture-exemple.png' } });
  const f = (await (await db()).query('select brand, mime, data from files where id = $1', [id])).rows[0];
  if (!f || !u.brands.includes(f.brand) || (u.role === 'livreur' && f.mime === 'application/pdf')) return json({ error: 'Introuvable' }, 404);
  return new Response(new Uint8Array(f.data), { headers: { 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Security-Policy': "sandbox; default-src 'none'" } });
}
