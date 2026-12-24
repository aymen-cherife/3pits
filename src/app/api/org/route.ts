import { z } from 'zod';
import { route } from '@/server/http';
import { publicUser, saveUser, users } from '@/server/org';

const body = z.object({ id: z.string().optional(), name: z.string().trim().min(1).max(60).optional(), role: z.enum(['manager', 'livreur', 'comptable']).optional(), brands: z.array(z.enum(['thedate', 'tamz'])).optional(), plate: z.string().max(20).optional(), pin: z.string().optional(), off: z.boolean().optional() });
export const GET = route(async () => ({ users: (await users()).map(publicUser) }), { roles: ['manager'] });
export const POST = route(async (req, u) => ({ users: await saveUser(body.parse(await req.json()), u) }), { roles: ['manager'] });
