import { z } from 'zod';
import { route } from '@/server/http';
import { saveTech, techPublic } from '@/server/org';
import { testKey } from '@/server/ai';
import { testMail } from '@/server/mail';

const body = z.object({ key: z.string().max(200).nullish(), model: z.string().max(80).optional(), voiceModel: z.string().max(80).optional(), voice: z.string().max(40).optional(), extra: z.string().max(4000).optional(), smtp: z.object({ host: z.string().min(3).max(120), port: z.number().int(), user: z.string().max(120), pass: z.string().max(200).optional(), from: z.string().max(200) }).nullish(), test: z.enum(['gemini', 'mail']).optional() });
export const GET = route(async () => techPublic(), { roles: ['manager'] });
export const POST = route(async (req) => { const { test, ...b } = body.parse(await req.json()); const t = await saveTech(b); return { ...t, ...(test === 'gemini' ? { test: await testKey() } : test === 'mail' ? { test: await testMail() } : {}) }; }, { roles: ['manager'] });
