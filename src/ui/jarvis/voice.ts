import { DomainError } from '@/domain/types';

export interface Recording { stop: (cancel?: boolean) => Promise<{ data: string; mime: string } | undefined>; level: () => number }
const RATE = 16_000, MAX = 90_000;

/** Enregistre puis convertit en WAV mono 16 kHz : léger, et lu partout. */
export async function record(onMax: () => void): Promise<Recording> {
  if (!isSecureContext) throw new DomainError('Le micro demande une adresse en https. En attendant, écris-moi.');
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new DomainError('Ce navigateur ne permet pas d’enregistrer');
  let stream: MediaStream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); } catch { throw new DomainError('Autorise le micro pour me parler'); }
  const ctx = new AudioContext(), an = ctx.createAnalyser(); an.fftSize = 256; ctx.createMediaStreamSource(stream).connect(an); void ctx.resume();
  const rec = new MediaRecorder(stream), parts: Blob[] = [], buf = new Uint8Array(an.fftSize), done = new Promise<void>((ok) => { rec.onstop = () => ok(); }); rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); }; rec.start(); const t = setTimeout(onMax, MAX);
  return {
    level: () => { an.getByteTimeDomainData(buf); let m = 0; for (const x of buf) m = Math.max(m, Math.abs(x - 128)); return Math.min(1, m / 70); },
    stop: async (cancel) => {
      clearTimeout(t); if (rec.state !== 'inactive') rec.stop(); await done; stream.getTracks().forEach((x) => x.stop());
      try {
        if (cancel || !parts.length) return; const audio = await ctx.decodeAudioData(await new Blob(parts, { type: rec.mimeType }).arrayBuffer()).catch(() => { throw new DomainError('Je n’ai rien entendu, recommence'); });
        const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(audio.duration * RATE)), RATE), src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start(); return { data: base64(wav((await off.startRendering()).getChannelData(0))), mime: 'audio/wav' };
      } finally { void ctx.close(); }
    },
  };
}
export function wav(f: Float32Array, rate = RATE): Uint8Array {
  const b = new ArrayBuffer(44 + f.length * 2), v = new DataView(b), s = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + f.length * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, f.length * 2, true);
  for (let i = 0; i < f.length; i++) { const x = Math.max(-1, Math.min(1, f[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); } return new Uint8Array(b);
}
function base64(u: Uint8Array) { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); }

let player: HTMLAudioElement | undefined, turn = 0;
/** iPhone n'autorise le son qu'après un geste : on réveille le lecteur pendant l'appui. */
export function unlockSound() { player ??= new Audio(); if (player.src) return; player.src = `data:audio/wav;base64,${base64(wav(new Float32Array(80)))}`; void player.play().catch(() => {}); }
export function stopSpeaking() { turn++; player?.pause(); window.speechSynthesis?.cancel(); }
export async function say(text: string) {
  const me = ++turn, clean = text.replace(/[*_#]/g, '').replace(/^- /gm, '').slice(0, 880); if (!clean.trim()) return;
  try { const r = await fetch('/api/jarvis/voix', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: clean }) }); if (me !== turn) return; if (r.status === 200) { const u = URL.createObjectURL(await r.blob()); player ??= new Audio(); player.src = u; await player.play(); await new Promise<void>((ok) => { player!.onended = player!.onpause = () => ok(); }); URL.revokeObjectURL(u); return; } } catch { /* on tente la voix du téléphone */ }
  if (me !== turn || !window.speechSynthesis) return; await new Promise<void>((ok) => { const u = new SpeechSynthesisUtterance(clean); u.lang = 'fr-FR'; u.rate = 1.05; const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith('fr')); if (v) u.voice = v; u.onend = u.onerror = () => ok(); speechSynthesis.speak(u); });
}
