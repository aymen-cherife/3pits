import { networkInterfaces } from 'node:os';
import type { NextConfig } from 'next';

// En développement, laisse un téléphone du même Wi-Fi ouvrir l'app par l'adresse IP de ce PC.
const lan = Object.values(networkInterfaces()).flat().filter((x) => x && x.family === 'IPv4' && !x.internal).map((x) => x!.address);

const config: NextConfig = {
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'nodemailer', '@google/genai'],
  allowedDevOrigins: lan,
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  headers: async () => [{ source: '/(.*)', headers: [
    { key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'X-Frame-Options', value: 'DENY' }, { key: 'Referrer-Policy', value: 'same-origin' },
    { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self)' },
  ] }],
};
export default config;
