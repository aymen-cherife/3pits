import { DomainError } from '@/domain/types';
import { db } from '@/server/db';
import { brandOf, route } from '@/server/http';

const OK = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export const POST = route(async (req, u) => {
  const p = new URL(req.url).searchParams, brand = brandOf(p.get('brand'), u), mime = req.headers.get('content-type') ?? '';
  if (!OK.includes(mime)) throw new DomainError('Image ou PDF seulement');
  const b = Buffer.from(await req.arrayBuffer()); if (!b.length || b.length > 4e6) throw new DomainError('Fichier trop lourd (4 Mo maximum)');
  const id = crypto.randomUUID();
  await (await db()).query('insert into files (id, brand, mime, name, data) values ($1,$2,$3,$4,$5)', [id, brand, mime, p.get('name')?.slice(0, 120) ?? null, b]);
  return { id };
});
