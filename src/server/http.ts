import 'server-only';
import { ZodError } from 'zod';
import { type BrandId, DomainError, type User } from '@/domain/types';
import { me } from './org';

export const json = (x: unknown, status = 200) => Response.json(x, { status, headers: { 'Cache-Control': 'no-store' } });
type Handler = (req: Request, u: User) => Promise<Response | unknown>;
/** Enveloppe commune : origine, session, rôle, erreurs lisibles. */
export const route = (fn: Handler, opt: { roles?: User['role'][]; open?: boolean } = {}) => async (req: Request) => {
  try {
    if (req.method !== 'GET') { const o = req.headers.get('origin'), h = req.headers.get('x-forwarded-host') ?? req.headers.get('host'); if (o && new URL(o).host !== h) return json({ error: 'Origine refusée' }, 403); }
    const u = await me();
    if (!opt.open && !u) return json({ error: 'Connecte-toi' }, 401);
    if (opt.roles && !opt.roles.includes(u!.role)) return json({ error: 'Ton rôle ne permet pas cette action' }, 403);
    const r = await fn(req, u as User); return r instanceof Response ? r : json(r);
  } catch (e) {
    if (e instanceof DomainError) return json({ error: e.message }, 400);
    if (e instanceof ZodError) return json({ error: `Données invalides : ${e.issues[0].path.join('.')}` }, 400);
    console.error(e); return json({ error: 'Erreur du serveur' }, 500);
  }
};
export function brandOf(x: unknown, u: User): BrandId { if ((x !== 'thedate' && x !== 'tamz') || !u.brands.includes(x)) throw new DomainError('Tu n’as pas accès à cet espace'); return x; }
