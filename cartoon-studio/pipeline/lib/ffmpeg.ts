import { execFileSync } from 'node:child_process';

export function ffprobeDuration(file: string): number {
  const out = execFileSync('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file,
  ]).toString().trim();
  return parseFloat(out);
}

export function ffmpeg(args: string[]): void {
  execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], {
    stdio: ['ignore', 'inherit', 'inherit'],
  });
}

/**
 * Cadenas de efectos de voz reutilizables. Ninguna cambia el tempo, así que las
 * marcas de tiempo de ElevenLabs siguen siendo válidas después del procesado.
 */
export const VOICE_FX: Record<string, string> = {
  clean:
    'highpass=f=80,acompressor=threshold=-20dB:ratio=2.5:attack=5:release=80',
  narrator:
    'highpass=f=60,equalizer=f=160:t=q:w=1.2:g=2.5,equalizer=f=3500:t=q:w=1.5:g=1.5,' +
    'acompressor=threshold=-20dB:ratio=3:attack=4:release=90,aecho=0.85:0.45:35|70:0.10|0.06',
  room:
    'highpass=f=90,acompressor=threshold=-20dB:ratio=2.5:attack=5:release=80,aecho=0.85:0.4:28|55:0.12|0.07',
  phone_ghost:
    // Voz de ultratumba por teléfono: más grave (sin cambiar tempo), banda telefónica,
    // ecos largos y un leve trémolo.
    'asetrate=44100*0.9,aresample=44100,atempo=1.1111111,' +
    'highpass=f=320,lowpass=f=3300,equalizer=f=1200:t=q:w=1:g=4,' +
    'acrusher=bits=12:mode=log:aa=1:mix=0.25,' +
    'aecho=0.8:0.55:110|230|420:0.35|0.22|0.12,tremolo=f=5.5:d=0.18',
};

/** Normaliza sonoridad (EBU R128 una pasada) y aplica cadena de efectos. */
export function processAudio(opts: {
  input: string;
  output: string;
  chain?: string;
  lufs: number;
  padEnd?: number;
  mono?: boolean;
}): void {
  const filters: string[] = [];
  if (opts.chain) filters.push(opts.chain);
  if (opts.padEnd) filters.push(`apad=pad_dur=${opts.padEnd}`);
  filters.push(`loudnorm=I=${opts.lufs}:TP=-2:LRA=11`);
  filters.push('aresample=48000');
  ffmpeg([
    '-i', opts.input,
    '-af', filters.join(','),
    '-ac', opts.mono ? '1' : '2',
    '-c:a', 'pcm_s16le',
    opts.output,
  ]);
}
