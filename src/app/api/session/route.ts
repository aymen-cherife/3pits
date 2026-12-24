import { isDemo, login, logout, me, publicUser, tech, users } from '@/server/org';
import { json, route } from '@/server/http';
import { seededOn } from '@/server/store';

export const GET = route(async () => {
  const u = await me(), all = (await users()).filter((x) => !x.off);
  return { user: u ?? null, demo: isDemo(), profiles: all.map((x) => { const p = publicUser(x); return { id: p.id, name: p.name, role: p.role, hasPin: p.hasPin, brands: u || isDemo() ? p.brands : [] }; }), jarvis: u ? !!(await tech()).key : false, mail: u ? !!(await tech()).smtp : false, seededOn: isDemo() ? await seededOn('thedate') : null };
}, { open: true });
export const POST = route(async (req) => { const { id, pin } = await req.json(); return { user: await login(String(id), pin ? String(pin) : undefined) }; }, { open: true });
export const DELETE = route(async () => { await logout(); return json({ ok: true }); }, { open: true });
