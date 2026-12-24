import { z } from 'zod';
import { project } from '@/domain/project';
import { brandOf, route } from '@/server/http';
import { write } from '@/server/store';

const body = z.object({ brand: z.string(), actions: z.array(z.object({ id: z.string().min(8).max(80), type: z.string(), payload: z.any(), at: z.iso.datetime().optional(), via: z.literal('jarvis').optional() })).min(1).max(100) });
export const POST = route(async (req, u) => {
  const { brand, actions } = body.parse(await req.json());
  const r = await write(brandOf(brand, u), u, actions as any);
  return { v: r.v, results: r.results, state: project(r.state, u) };
});
