/**
 * Control de calidad de un episodio renderizado. Cada criterio es medible y se clasifica en
 * BLOQUEANTE (impide pasar a publicación) o AVISO (lo revisa una persona). Las mediciones
 * técnicas salen de ffprobe/ffmpeg sobre el MP4 real; nada se da por bueno sin medirlo.
 * Lo que no se puede medir automáticamente (calidad narrativa, ortografía fina, políticas)
 * queda como "revisión humana" con su casilla, nunca como aprobado.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Timeline } from '../../src/engine/types';
import { loadManifest, PUBLIC, type Project } from '../../pipeline/lib/project';
import { validateEpisode } from './validate';

export type QcStatus = 'pass' | 'fail' | 'warn' | 'manual';
export interface QcItem {
  id: string;
  label: string;
  status: QcStatus;
  blocking: boolean;
  value?: string | number | null;
  expected?: string;
  detail?: string;
}
export interface QcReport {
  episode: string;
  file: string;
  at: string;
  ok: boolean;
  blockingFailures: number;
  warnings: number;
  manual: number;
  items: QcItem[];
}

function probe(file: string) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).toString();
  return JSON.parse(out) as {
    streams: { codec_type: string; codec_name: string; width?: number; height?: number; r_frame_rate?: string; sample_rate?: string; pix_fmt?: string }[];
    format: { duration: string; size: string; bit_rate: string };
  };
}

function ffmpegStderr(args: string[]): string {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return r.stderr ?? '';
}

export function measureLoudness(file: string): { I: number; TP: number; LRA: number } {
  const err = ffmpegStderr(['-i', file, '-vn', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-']);
  const j = JSON.parse(err.slice(err.lastIndexOf('{'), err.lastIndexOf('}') + 1));
  return { I: Number(j.input_i), TP: Number(j.input_tp), LRA: Number(j.input_lra) };
}

export function detectBlack(file: string, minDur = 0.5): { start: number; end: number }[] {
  const err = ffmpegStderr(['-i', file, '-an', '-vf', `scale=270:-2,blackdetect=d=${minDur}:pix_th=0.06:pic_th=0.98`, '-f', 'null', '-']);
  return [...err.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => ({ start: Number(m[1]), end: Number(m[2]) }));
}

export function detectFreeze(file: string, minDur = 4): { start: number; end: number }[] {
  const err = ffmpegStderr(['-i', file, '-an', '-vf', `scale=270:-2,freezedetect=n=0.002:d=${minDur}`, '-f', 'null', '-']);
  const starts = [...err.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...err.matchAll(/freeze_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  return starts.map((s, i) => ({ start: s, end: ends[i] ?? NaN }));
}

/** Comprobaciones básicas de texto de subtítulos (no sustituyen una revisión ortográfica humana). */
export function textIssues(text: string): string[] {
  const out: string[] = [];
  if (/\s{2,}/.test(text)) out.push('espacios dobles');
  // \p{L} en vez de \w: con \w, "subía a" se leía como "a a" (la í no es letra para \w)
  const rep = text.match(/(?<![\p{L}\p{N}])([\p{L}\p{N}]+)\s+\1(?![\p{L}\p{N}])/iu);
  if (rep) out.push(`palabra repetida "${rep[1]}"`);
  const q = (text.match(/¿/g) ?? []).length - (text.match(/\?/g) ?? []).length;
  if (q !== 0) out.push('signos ¿? desbalanceados');
  const e = (text.match(/¡/g) ?? []).length - (text.match(/!/g) ?? []).length;
  if (e !== 0) out.push('signos ¡! desbalanceados');
  if (/\s[,.;:!?]/.test(text)) out.push('espacio antes de puntuación');
  if (/\[[^\]]*\]/.test(text)) out.push('etiqueta de TTS visible en el subtítulo');
  return out;
}

export interface QcContext {
  project: Project;
  videoFile: string;
  timeline?: Timeline;
  /** Créditos aprobados y gastados (si se conocen) para el criterio de costos. */
  budget?: { approved: number | null; spent: number | null };
  rights?: { declared: boolean; detail: string };
  previousEpisodes?: string[];
  thumbnail?: string | null;
}

export function runQc(ctx: QcContext): QcReport {
  const { project: p, videoFile } = ctx;
  const items: QcItem[] = [];
  const add = (i: QcItem) => items.push(i);

  if (!fs.existsSync(videoFile)) {
    add({ id: 'render', label: 'Existe el MP4 renderizado', status: 'fail', blocking: true, value: videoFile });
    return finish(p.episode.id, videoFile, items);
  }
  const info = probe(videoFile);
  const v = info.streams.find((s) => s.codec_type === 'video');
  const a = info.streams.find((s) => s.codec_type === 'audio');
  const dur = Number(info.format.duration);
  const [fn, fd] = (v?.r_frame_rate ?? '0/1').split('/').map(Number);
  const fps = fn / (fd || 1);

  add({ id: 'resolution', label: 'Resolución 1080×1920 (9:16)', blocking: true, status: v?.width === 1080 && v?.height === 1920 ? 'pass' : 'fail', value: `${v?.width}×${v?.height}`, expected: '1080×1920' });
  add({ id: 'fps', label: '30 fps', blocking: true, status: Math.abs(fps - 30) < 0.01 ? 'pass' : 'fail', value: Math.round(fps * 100) / 100, expected: '30' });
  add({ id: 'codec', label: 'Vídeo H.264 y audio AAC', blocking: true, status: v?.codec_name === 'h264' && a?.codec_name === 'aac' ? 'pass' : 'fail', value: `${v?.codec_name}/${a?.codec_name ?? 'sin audio'}` });
  add({ id: 'pixfmt', label: 'Formato de píxel yuv420p (rango limitado estándar)', blocking: false, status: v?.pix_fmt === 'yuv420p' ? 'pass' : 'warn', value: v?.pix_fmt ?? null, detail: v?.pix_fmt === 'yuvj420p' ? 'Rango completo (JPEG). Las plataformas lo aceptan y recodifican, pero algunos reproductores alteran el contraste.' : undefined });
  const t = p.episode.targetDuration;
  add({ id: 'duration', label: 'Duración dentro del objetivo', blocking: true, status: !t || (dur >= t.min - 0.5 && dur <= t.max + 0.5) ? 'pass' : 'fail', value: Math.round(dur * 100) / 100, expected: t ? `${t.min}–${t.max} s` : 'sin objetivo' });

  if (a) {
    const L = measureLoudness(videoFile);
    add({ id: 'loudness', label: 'Sonoridad integrada −14 LUFS ±1', blocking: true, status: Math.abs(L.I + 14) <= 1 ? 'pass' : 'fail', value: L.I, expected: '−15 a −13 LUFS' });
    add({ id: 'truepeak', label: 'Pico real ≤ −1 dBTP', blocking: false, status: L.TP <= -1 ? 'pass' : 'warn', value: L.TP, expected: '≤ −1.0 dBTP' });
  } else add({ id: 'audio', label: 'Pista de audio presente', blocking: true, status: 'fail', value: 'sin audio' });

  const black = detectBlack(videoFile).filter((b) => b.start > 0.2 && b.end < dur - 0.6);
  add({ id: 'black', label: 'Sin pantallas negras involuntarias (≥0.5 s, excepto inicio/fin)', blocking: true, status: black.length ? 'fail' : 'pass', value: black.length ? black.map((b) => `${b.start.toFixed(1)}–${b.end.toFixed(1)}s`).join(', ') : 'ninguna' });

  const choiceStart = ctx.timeline?.shots.find((s) => s.overlays.some((o) => o.type === 'choice'))?.start ?? Infinity;
  const freezes = detectFreeze(videoFile).filter((f) => f.start < choiceStart - 0.5);
  add({ id: 'freeze', label: 'Sin imagen congelada > 4 s (salvo la pantalla de decisión)', blocking: false, status: freezes.length ? 'warn' : 'pass', value: freezes.length ? freezes.map((f) => `${f.start.toFixed(1)}s`).join(', ') : 'ninguna' });

  // Validación técnica del episodio con el audio real (sincronía, solapes, ritmo).
  const rep = validateEpisode(p.series, p.episode, loadManifest(p));
  add({ id: 'sync', label: 'Validación técnica (referencias, sincronía, solapes, ritmo)', blocking: true, status: rep.errors ? 'fail' : rep.warnings ? 'warn' : 'pass', value: `${rep.errors} errores, ${rep.warnings} avisos`, detail: rep.issues.map((i) => `[${i.severity}] ${i.where}: ${i.message}`).join('\n') || undefined });

  if (ctx.timeline) {
    const tl = ctx.timeline;
    const firstLine = Math.min(...tl.lines.map((l) => l.start));
    add({ id: 'hook', label: 'El gancho empieza en < 1 s', blocking: false, status: firstLine < 1 ? 'pass' : 'warn', value: Math.round(firstLine * 100) / 100 });
    const shots = tl.shots.filter((s) => !s.overlays.some((o) => o.type === 'choice'));
    const avg = shots.reduce((x, s) => x + (s.end - s.start), 0) / Math.max(1, shots.length);
    add({ id: 'pacing', label: 'Cambio de composición cada 2–3 s de media', blocking: false, status: avg <= 3.5 ? 'pass' : 'warn', value: Math.round(avg * 100) / 100, expected: '≤ 3.5 s' });
    const textProblems = tl.lines.flatMap((l) => textIssues(l.text).map((x) => `${l.id}: ${x}`));
    add({ id: 'subtitles', label: 'Subtítulos sin errores mecánicos', blocking: false, status: textProblems.length ? 'warn' : 'pass', value: textProblems.length, detail: textProblems.join('\n') || undefined });
    // Zona segura práctica: la interfaz de las apps cubre ~el 20 % inferior y ~12 % derecho.
    const bottomSubs = tl.shots.filter((s) => s.subtitles === 'bottom');
    add({ id: 'safezone', label: 'Textos fuera de la zona de interfaz (guía práctica, no oficial)', blocking: false, status: 'manual', value: `${bottomSubs.length} planos con subtítulos abajo (y≈1430–1620 px)`, detail: 'Revisar en storyboard: el subtítulo inferior queda sobre el 75–85 % de la altura; con descripciones largas la interfaz puede taparlo.' });
  }

  if (ctx.budget) {
    const { approved, spent } = ctx.budget;
    add({ id: 'cost', label: 'Gasto dentro del presupuesto aprobado', blocking: true, status: spent === null ? 'manual' : approved !== null && spent > approved * 1.05 ? 'fail' : 'pass', value: spent, expected: approved === null ? 'sin presupuesto registrado' : `≤ ${approved}` });
  }
  add({ id: 'rights', label: 'Derechos de guion, voces, música y efectos declarados', blocking: true, status: ctx.rights ? (ctx.rights.declared ? 'pass' : 'fail') : 'manual', detail: ctx.rights?.detail });
  if (ctx.thumbnail !== undefined) add({ id: 'cover', label: 'Portada generada', blocking: false, status: ctx.thumbnail && fs.existsSync(ctx.thumbnail) ? 'pass' : 'warn', value: ctx.thumbnail ?? null });

  for (const [id, label] of [
    ['narrative', 'Calidad narrativa: gancho con recompensa real, escalada y cierre'],
    ['coherence', 'Coherencia histórica o literaria con las fuentes'],
    ['characters', 'Consistencia de personajes con la biblia de la serie'],
    ['animation', 'Calidad de animación (sin poses rotas ni personajes fuera de cuadro)'],
    ['policy', 'Políticas de plataforma y etiquetado de contenido generado con IA'],
    ['originality', 'Originalidad: no es casi idéntico a un episodio anterior'],
  ] as const)
    add({ id, label, status: 'manual', blocking: true, detail: 'Requiere revisión humana antes de aprobar la publicación.' });

  return finish(p.episode.id, videoFile, items);
}

function finish(episode: string, file: string, items: QcItem[]): QcReport {
  const blockingFailures = items.filter((i) => i.blocking && i.status === 'fail').length;
  return {
    episode,
    file: path.relative(path.dirname(PUBLIC), file).split(path.sep).join('/'),
    at: new Date().toISOString(),
    ok: blockingFailures === 0,
    blockingFailures,
    warnings: items.filter((i) => i.status === 'warn').length,
    manual: items.filter((i) => i.status === 'manual').length,
    items,
  };
}

export function qcMarkdown(r: QcReport): string {
  const icon: Record<QcStatus, string> = { pass: '✅', fail: '❌', warn: '⚠️', manual: '👁️' };
  const rows = r.items.map((i) => `| ${icon[i.status]} | ${i.label}${i.blocking ? ' **(bloqueante)**' : ''} | ${i.value ?? ''} | ${i.expected ?? ''} |`).join('\n');
  const details = r.items.filter((i) => i.detail).map((i) => `### ${i.label}\n\n\`\`\`\n${i.detail}\n\`\`\``).join('\n\n');
  return `# Control de calidad — ${r.episode}\n\nArchivo: \`${r.file}\` · ${r.at}\n\n**Resultado automático: ${r.ok ? 'sin fallos bloqueantes medibles' : `${r.blockingFailures} fallo(s) bloqueante(s)`}** · ${r.warnings} aviso(s) · ${r.manual} punto(s) de revisión humana pendientes.\n\nLos puntos 👁️ no se dan por aprobados: una persona los confirma con \`factory approve <producción> publicacion\`.\n\n| | Criterio | Medido | Esperado |\n|---|---|---|---|\n${rows}\n\n${details}\n`;
}
