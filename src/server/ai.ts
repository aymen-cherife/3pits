import 'server-only';
import { GoogleGenAI } from '@google/genai';
import { DomainError } from '@/domain/types';
import { tech } from './org';

export async function client() {
  const t = await tech(); if (!t.key) throw new DomainError('Jarvis attend sa clé Gemini (Réglages, Développeur)');
  return { ai: new GoogleGenAI({ apiKey: t.key, httpOptions: { timeout: 60_000, ...(process.env.GEMINI_BASE_URL ? { baseUrl: process.env.GEMINI_BASE_URL } : {}) } }), ...t };
}
export function explainAi(e: any): string {
  if (e instanceof DomainError) return e.message;
  const c = e?.status ?? e?.statusCode ?? e?.code, m = String(e?.message ?? '');
  if (c === 401 || c === 403 || /api key/i.test(m)) return 'La clé Gemini est refusée. Vérifie-la dans Réglages, Développeur.';
  if (c === 429) return 'Quota Gemini atteint. Réessaie dans une minute ou vérifie la facturation de la clé.';
  if (c === 404) return 'Ce modèle Gemini n’existe pas pour cette clé. Change-le dans Réglages, Développeur.';
  return 'Gemini ne répond pas. Rien n’a été perdu, réessaie.';
}
export async function testKey() {
  try {
    const { ai, model } = await client(), t0 = Date.now();
    const r = await ai.interactions.create({ model, input: 'Réponds seulement : prêt', store: false, generation_config: { thinking_level: 'low' } });
    let models: string[] = [];
    try { for await (const m of await ai.models.list()) if (m.name && /gemini/.test(m.name) && !/image|embedding|robotics|live|omni/.test(m.name)) models.push(m.name.replace('models/', '')); } catch { models = []; }
    return { ok: !!r.output_text, text: `${model} répond en ${((Date.now() - t0) / 1000).toFixed(1)} s`, models };
  } catch (e) { console.error('gemini test', (e as any)?.message); return { ok: false, text: explainAi(e), models: [] }; }
}
/** Réponse JSON contrainte par un schéma. */
export async function structured<T>(system: string, input: any, schema: object): Promise<T> {
  const { ai, model } = await client();
  const r = await ai.interactions.create({ model, system_instruction: system, input, store: false, generation_config: { thinking_level: 'low' }, response_format: { type: 'text', mime_type: 'application/json', schema } } as any);
  return JSON.parse((r as any).output_text);
}
export async function speak(text: string): Promise<{ data: Buffer; mime: string } | undefined> {
  const { ai, voiceModel, voice } = await client(); if (!voiceModel) return;
  const r: any = await ai.interactions.create({ model: voiceModel, input: text, store: false, response_format: { type: 'audio', mime_type: 'audio/wav' }, generation_config: { speech_config: [{ voice, language: 'fr-FR' }] } } as any);
  const a = r.output_audio; if (!a?.data) return;
  const raw = Buffer.from(a.data, 'base64'), mime = String(a.mime_type ?? 'audio/wav');
  if (!/l16|pcm/i.test(mime)) return { data: raw, mime };
  const rate = a.sample_rate ?? Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + raw.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(raw.length, 40);
  return { data: Buffer.concat([h, raw]), mime: 'audio/wav' };
}
