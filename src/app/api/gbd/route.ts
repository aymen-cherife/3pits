import type { BrandId } from '@/domain/types';
import { BRANDS } from '@/domain/seed';
import { accounts, monthStats, sales, withLate } from '@/domain/select';
import { addMonths, monthOf, sum, today } from '@/domain/util';
import { route } from '@/server/http';
import { read } from '@/server/store';

/** GBD : la performance des marques, jamais leurs opérations. */
export const GET = route(async (_req, u) => {
  const now = today();
  return { brands: await Promise.all((Object.keys(BRANDS) as BrandId[]).filter((b) => u.brands.includes(b)).map(async (id) => {
    const { state: s } = await read(id), m = monthStats(s, now), acc = Object.values(withLate(accounts(s), now)), all = sales(s);
    return {
      id, name: BRANDS[id].name, sold: m.sold, soldBefore: m.soldBefore, received: m.received, spent: m.spent, marginRate: m.marginRate ?? null, owed: sum(acc, (a) => Math.max(0, a.balance)), late: sum(acc, (a) => a.late),
      months: [3, 2, 1, 0].map((k) => { const d = addMonths(now, -k); return { month: d, ht: sum(all.filter((x) => monthOf(x.date) === monthOf(d)), (x) => x.ht) }; }),
      top: m.top.slice(0, 3).map((t) => ({ name: s.products[t.p]?.name, ht: t.ht })),
    };
  })) };
}, { roles: ['manager', 'comptable'] });
