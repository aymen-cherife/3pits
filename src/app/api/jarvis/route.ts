import { z } from 'zod';
import { brandOf, route } from '@/server/http';
import { history, run } from '@/server/jarvis/agent';
import { db } from '@/server/db';

export const maxDuration = 120;
const file = z.object({ data: z.string().max(6_000_000), mime: z.string().max(60), fileId: z.string().optional() });
const body = z.object({ brand: z.string(), text: z.string().max(6000), image: file.optional(), audio: file.optional(), tables: z.string().max(60_000).optional(), path: z.string().max(300).optional(), focus: z.array(z.object({ kind: z.string(), id: z.string() })).max(5).optional(), voice: z.boolean().optional() });

export const GET = route(async (req, u) => ({ messages: await history(brandOf(new URL(req.url).searchParams.get('brand'), u), u.id) }));
export const DELETE = route(async (req, u) => { await (await db()).query('delete from chat where brand = $1 and user_id = $2', [brandOf(new URL(req.url).searchParams.get('brand'), u), u.id]); return { ok: true }; });
export const POST = route(async (req, u) => {
  const { brand, ...ask } = body.parse(await req.json()), b = brandOf(brand, u), enc = new TextEncoder();
  return new Response(new ReadableStream({
    async start(c) { let open = true; await run(b, u, ask, (x) => { if (open) try { c.enqueue(enc.encode(JSON.stringify(x) + '\n')); } catch { open = false; } }); if (open) try { c.close(); } catch { /* le téléphone a fermé la page */ } },
  }), { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
});
