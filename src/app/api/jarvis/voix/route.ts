import { z } from 'zod';
import { route } from '@/server/http';
import { speak } from '@/server/ai';
/** Voix de Jarvis. 204 : le navigateur lit lui-même. */
export const POST = route(async (req) => {
  const { text } = z.object({ text: z.string().min(1).max(900) }).parse(await req.json());
  try { const a = await speak(text); if (a) return new Response(new Uint8Array(a.data), { headers: { 'Content-Type': a.mime } }); } catch (e) { console.error('voix', (e as any)?.message); }
  return new Response(null, { status: 204 });
});
