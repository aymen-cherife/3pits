import { z } from 'zod';
import { brandOf, route } from '@/server/http';
import { structured } from '@/server/ai';
import { publicUser, tech, users } from '@/server/org';
import { kvGet, kvSet } from '@/server/db';
import { read, write } from '@/server/store';
import { briefing } from '@/server/jarvis/data';
import { today } from '@/domain/util';

/** Une fois par jour : Jarvis relit la semaine et ajoute au plus deux questions que les règles ne voient pas. */
export const POST = route(async (req, u) => {
  const brand = brandOf(z.object({ brand: z.string() }).parse(await req.json()).brand, u), now = today(), k = `matin:${brand}`;
  if (!(await tech()).key || (await kvGet<string>(k)) === now) return { added: 0 };
  await kvSet(k, now);
  try {
    const { state } = await read(brand), team = (await users()).filter((x) => x.brands.includes(brand)).map(publicUser);
    const r = await structured<{ questions: { texte: string; reponses: { bouton: string; consigne: string }[] }[] }>(
      `Tu prépares la matinée du manager d'une petite entreprise tunisienne qui livre des magasins. Relis le contexte et trouve ce qui risque d'être oublié et que les QUESTIONS DU JOUR ne couvrent PAS : une promesse retenue mais sans suite, un fait de la semaine passée qui appelle une action, une incohérence entre ce qui était prévu et ce qui a été fait. Au plus deux questions. Zéro si rien ne mérite de déranger : c'est une bonne réponse. Chaque question s'appuie sur un fait précis du contexte, tient en une phrase, tutoie, et ne contient aucun identifiant. Deux ou trois réponses : "bouton" (3 mots au plus) et "consigne", la phrase que le manager te dirait pour que tu fasses le nécessaire.`,
      briefing(state, u, team, now, {}), { type: 'object', properties: { questions: { type: 'array', maxItems: 2, items: { type: 'object', properties: { texte: { type: 'string' }, reponses: { type: 'array', items: { type: 'object', properties: { bouton: { type: 'string' }, consigne: { type: 'string' } }, required: ['bouton', 'consigne'] } } }, required: ['texte', 'reponses'] } } }, required: ['questions'] });
    const qs = r.questions.slice(0, 2);
    if (qs.length) await write(brand, u, qs.map((q, i) => ({ id: `matin-${now}-${i}`, type: 'ask.add', payload: { id: `ai-${now}-${i}`, text: q.texte.slice(0, 390), ai: true, day: now, options: q.reponses.slice(0, 3).map((x) => ({ label: x.bouton.slice(0, 40), say: x.consigne.slice(0, 300) })) }, via: 'jarvis' as const })));
    return { added: qs.length };
  } catch (e) { console.error('matin', (e as any)?.message); return { added: 0 }; }
}, { roles: ['manager'] });
