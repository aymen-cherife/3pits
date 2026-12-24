import { motion } from 'motion/react';

/** Le signe 3pits : trois noyaux de datte, posés comme trois personnes au travail. */
export const PIT = 'M16 2C23 2 27 14 27 27S23 52 16 52 5 40 5 27 9 2 16 2Z';
const POS = ['translate(9 24) rotate(-26 16 27)', 'translate(34 6)', 'translate(59 24) rotate(26 16 27)'];

export function Logo({ size = 40, color = 'currentColor', groove = 'var(--brand)' }: { size?: number; color?: string; groove?: string }) {
  return <svg width={size} height={size * 0.88} viewBox="0 0 100 88" aria-hidden>{POS.map((t, i) => <g key={i} transform={t}><path d={PIT} fill={color} /><path d="M16 11C17.5 20 14.5 33 16 43" stroke={groove} strokeWidth="3.4" strokeLinecap="round" fill="none" /></g>)}</svg>;
}
export function Wordmark({ size = 34, color = '#fff', groove }: { size?: number; color?: string; groove?: string }) {
  return <span className="inline-flex items-center" style={{ gap: size * 0.28, color }}><Logo size={size} color={color} groove={groove} /><span className="disp" style={{ fontSize: size * 0.82, lineHeight: 1 }}>3pits</span></span>;
}
/** Les trois noyaux se remplissent avec la journée : questions, livraisons, tâches. */
export function DayPits({ parts, size = 88, dark = true }: { parts: number[]; size?: number; dark?: boolean }) {
  return (
    <svg width={size} height={size * 0.88} viewBox="0 0 100 88" role="img" aria-label={`Journée : questions ${Math.round(parts[0] * 100)} %, livraisons ${Math.round(parts[1] * 100)} %, tâches ${Math.round(parts[2] * 100)} %`}>
      <defs>{parts.map((p, i) => <clipPath key={i} id={`pit${i}`}><motion.rect x="0" width="32" initial={false} animate={{ y: 54 - 54 * p, height: 54 * p + 1 }} transition={{ type: 'spring', stiffness: 90, damping: 16 }} /></clipPath>)}</defs>
      {parts.map((p, i) => <g key={i} transform={POS[i]}><path d={PIT} fill={dark ? '#ffffff24' : 'var(--color-soft)'} /><g clipPath={`url(#pit${i})`}><path d={PIT} fill={dark ? 'var(--mint)' : 'var(--brand2)'} /></g><path d="M16 11C17.5 20 14.5 33 16 43" stroke={dark ? 'var(--brand)' : '#fff'} strokeWidth="3" strokeLinecap="round" fill="none" opacity={p >= 1 ? 1 : 0.45} /></g>)}
    </svg>
  );
}
