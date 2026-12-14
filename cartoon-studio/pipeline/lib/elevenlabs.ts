import { EnvHttpProxyAgent, setGlobalDispatcher } from 'undici';
import type { CharTiming, VoiceSettings } from '../../src/engine/types';

// Respeta HTTPS_PROXY/HTTP_PROXY si existen (no hace nada si no están definidos).
setGlobalDispatcher(new EnvHttpProxyAgent());

const API = 'https://api.elevenlabs.io/v1';

/**
 * Cabeceras de consumo que ElevenLabs devuelve en cada respuesta (p. ej. "character-cost").
 * Se guardan tal cual para el libro de costos: lo que diga la API es el costo real; si no
 * viene ninguna, el costo queda como estimado.
 */
export interface UsageMeta {
  endpoint: string;
  headers: Record<string, string>;
  requestId?: string;
}
let usageListener: ((u: UsageMeta) => void) | null = null;
export function onUsage(fn: ((u: UsageMeta) => void) | null) {
  usageListener = fn;
}
function reportUsage(path: string, res: Response) {
  if (!usageListener) return;
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => {
    if (/cost|character|credit|request-id/i.test(k)) headers[k] = v;
  });
  usageListener({ endpoint: path.split('?')[0], headers, requestId: headers['request-id'] ?? headers['x-request-id'] });
}

function apiKey(): string {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) {
    throw new Error(
      'Falta ELEVENLABS_API_KEY. Exporta tu clave de ElevenLabs: export ELEVENLABS_API_KEY=sk_...',
    );
  }
  return key;
}

async function post(path: string, body: unknown, attempt = 1): Promise<Response> {
  if (process.env.FACTORY_OFFLINE === '1') {
    throw new Error(`Modo sin gasto (FACTORY_OFFLINE=1): se bloqueó la llamada a ElevenLabs ${path.split('?')[0]}.`);
  }
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'xi-api-key': apiKey(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.ok) {
    reportUsage(path, res);
    return res;
  }
  const text = await res.text();
  if ((res.status === 429 || res.status >= 500) && attempt < 5) {
    const wait = 1500 * attempt;
    console.warn(`  ElevenLabs ${res.status}, reintentando en ${wait}ms...`);
    await new Promise((r) => setTimeout(r, wait));
    return post(path, body, attempt + 1);
  }
  throw new Error(`ElevenLabs ${path} -> ${res.status}: ${text.slice(0, 400)}`);
}

export interface TtsResult {
  audio: Buffer;
  chars: CharTiming[];
}

/** Texto a voz con marcas de tiempo por carácter (para subtítulos y lip-sync). */
export async function textToSpeech(opts: {
  voiceId: string;
  text: string;
  model?: string;
  settings?: VoiceSettings;
}): Promise<TtsResult> {
  const res = await post(
    `/text-to-speech/${opts.voiceId}/with-timestamps?output_format=mp3_44100_128`,
    {
      text: opts.text,
      model_id: opts.model ?? 'eleven_multilingual_v2',
      voice_settings: opts.settings,
    },
  );
  const json = (await res.json()) as {
    audio_base64: string;
    alignment?: {
      characters: string[];
      character_start_times_seconds: number[];
      character_end_times_seconds: number[];
    };
  };
  const a = json.alignment;
  const chars: CharTiming[] = a
    ? a.characters.map((c, i) => ({
        c,
        s: a.character_start_times_seconds[i],
        e: a.character_end_times_seconds[i],
      }))
    : [];
  return { audio: Buffer.from(json.audio_base64, 'base64'), chars };
}

/** Efecto de sonido generado (0.5 - 22 s). */
export async function soundEffect(opts: {
  prompt: string;
  duration?: number;
  promptInfluence?: number;
}): Promise<Buffer> {
  const res = await post('/sound-generation?output_format=mp3_44100_128', {
    text: opts.prompt,
    duration_seconds: opts.duration,
    prompt_influence: opts.promptInfluence ?? 0.45,
  });
  return Buffer.from(await res.arrayBuffer());
}

/** Música instrumental generada. */
export async function music(opts: { prompt: string; lengthMs: number }): Promise<Buffer> {
  const res = await post('/music?output_format=mp3_44100_128', {
    prompt: opts.prompt,
    music_length_ms: Math.round(opts.lengthMs),
    force_instrumental: true,
  });
  return Buffer.from(await res.arrayBuffer());
}
