import { project } from '@/domain/project';
import { brandOf, route } from '@/server/http';
import { users } from '@/server/org';
import { read, version } from '@/server/store';

export const GET = route(async (req, u) => {
  const p = new URL(req.url).searchParams, brand = brandOf(p.get('brand'), u);
  if (p.get('v') && Number(p.get('v')) === (await version(brand))) return new Response(null, { status: 204 });
  const { v, state } = await read(brand);
  return { v, state: project(state, u), team: (await users()).filter((x) => x.brands.includes(brand)).map(({ pin: _, ...x }) => x) };
});
