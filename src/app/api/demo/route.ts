import { route } from '@/server/http';
import { resetDemo } from '@/server/store';
export const POST = route(async () => { await resetDemo(); return { ok: true }; }, { roles: ['manager'] });
