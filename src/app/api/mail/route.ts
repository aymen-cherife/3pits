import { z } from 'zod';
import { brandOf, route } from '@/server/http';
import { sendInvoices } from '@/server/mail';
export const POST = route(async (req, u) => {
  const b = z.object({ brand: z.string(), ids: z.array(z.string()).min(1).max(20), to: z.email(), subject: z.string().min(1).max(200), message: z.string().min(1).max(5000) }).parse(await req.json());
  return sendInvoices(brandOf(b.brand, u), u, b);
}, { roles: ['manager', 'comptable'] });
