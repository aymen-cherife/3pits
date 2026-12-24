const U = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
const T = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];
function below100(n: number): string {
  if (n < 20) return U[n];
  const t = Math.floor(n / 10), base = t === 7 || t === 9 ? 10 : 0, u = (n % 10) + base;
  if (n === 80) return 'quatre-vingts';
  if (!u) return T[t];
  return T[t] + ((u === 1 || u === 11) && t !== 8 && t !== 9 ? ' et ' : '-') + U[u];
}
function below1000(n: number, last: boolean): string {
  const h = Math.floor(n / 100), r = n % 100;
  if (!h) return below100(r);
  const c = h === 1 ? 'cent' : `${U[h]} cent${!r && last ? 's' : ''}`;
  return r ? `${c} ${below100(r)}` : c;
}
export function words(n: number): string {
  if (n < 1000) return below1000(n, true);
  const m = Math.floor(n / 1e6), k = Math.floor((n % 1e6) / 1000), r = n % 1000, out: string[] = [];
  if (m) out.push(`${words(m)} million${m > 1 ? 's' : ''}`);
  if (k) out.push(k === 1 ? 'mille' : `${below1000(k, false).replace(/quatre-vingts$/, 'quatre-vingt')} mille`);
  if (r) out.push(below1000(r, true));
  return out.join(' ');
}
export const amountInWords = (m: number) => { const d = Math.floor(m / 1000), c = m % 1000; const s = `${words(d)} dinar${d > 1 ? 's' : ''}${c ? ` et ${words(c)} millime${c > 1 ? 's' : ''}` : ''}`; return s[0].toUpperCase() + s.slice(1); };
