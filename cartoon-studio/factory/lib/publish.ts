/**
 * Portada, paquetes de publicación por plataforma y distribución.
 *
 * - Los textos definitivos los escriben las skills de estrategia en productions/<id>/publish/copy.json.
 *   Si no existe, se genera un BORRADOR automático a partir del guion y se marca como tal.
 * - Los límites se validan con las cifras de docs/research/plataformas-y-apis.md (solo las verificadas).
 * - La distribución automática solo ocurre con aprobación registrada y un adaptador oficial
 *   configurado. Hoy ningún adaptador está habilitado: se prepara la exportación manual.
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadProject, ROOT } from '../../pipeline/lib/project';
import type { Timeline } from '../../src/engine/types';
import { loadChannel, type ChannelDef, type Platform } from './channels';
import { prodDir, type ProductionState } from './production';
import type { ScriptDef } from './script';
import type { Proposal } from './proposal';
import { buildCues, toSrt, toVtt } from './subtitles';
import { readJson } from './validate';

const absOf = (r: string) => path.resolve(ROOT, r);
const rel = (a: string) => path.relative(ROOT, a).split(path.sep).join('/');

// ---------------------------------------------------------------------------
// Portada
// ---------------------------------------------------------------------------

export async function renderCover(st: ProductionState, episodeFile: string): Promise<{ file: string; at: number }> {
  const p = loadProject(episodeFile);
  const tl = JSON.parse(fs.readFileSync(path.join(p.genAbs, 'timeline.json'), 'utf8')) as Timeline;
  const at = st.brief.coverAt ?? pickCoverTime(tl);
  const text = st.brief.coverText ?? shortTitle(p.episode.title);
  const dir = path.join(prodDir(st.id), 'publish');
  fs.mkdirSync(dir, { recursive: true });
  const png = path.join(prodDir(st.id), 'work', 'cover.png');
  fs.mkdirSync(path.dirname(png), { recursive: true });
  const { bundle } = await import('@remotion/bundler');
  const { renderStill, selectComposition } = await import('@remotion/renderer');
  const { browserExecutable } = await import('../../pipeline/lib/browser');
  await (await import('../../pipeline/lib/registries')).syncDataRegistries();
  const serveUrl = await bundle({ entryPoint: path.join(ROOT, 'src/index.ts') });
  const inputProps = { episodeId: p.episode.id, timeline: null, frame: Math.round(at * tl.fps), text, kicker: tl.series.title };
  const comp = await selectComposition({ serveUrl, id: 'Cover', inputProps, browserExecutable: browserExecutable() });
  await renderStill({ composition: comp, serveUrl, frame: Math.min(comp.durationInFrames - 1, inputProps.frame), output: png, inputProps: comp.props, browserExecutable: browserExecutable() });
  const { ffmpeg } = await import('../../pipeline/lib/ffmpeg');
  const cover = path.join(dir, 'cover.jpg');
  ffmpeg(['-i', png, '-q:v', '2', cover]);
  // Recorte 3:4 centrado para la grilla del perfil de Instagram (vista previa, no oficial).
  ffmpeg(['-i', png, '-vf', 'crop=1080:1440:0:(ih-1440)/2', '-q:v', '2', path.join(dir, 'cover-grid-3x4.jpg')]);
  return { file: cover, at };
}

function pickCoverTime(tl: Timeline): number {
  // Plano más cercano al 40 % de la duración, fuera de la pantalla de decisión.
  const shots = tl.shots.filter((s) => !s.overlays.some((o) => o.type === 'choice') && s.end - s.start > 0.6);
  const target = tl.duration * 0.4;
  const s = shots.reduce((a, b) => (Math.abs((b.start + b.end) / 2 - target) < Math.abs((a.start + a.end) / 2 - target) ? b : a), shots[0]);
  return Math.round(((s.start + s.end) / 2) * 100) / 100;
}

function shortTitle(title: string): string {
  const t = title.replace(/^.*?:\s*/, '');
  return t.split(/\s+/).slice(0, 4).join(' ');
}

// ---------------------------------------------------------------------------
// Paquetes
// ---------------------------------------------------------------------------

export interface Schedule {
  suggested: string;
  timezone: string;
  basis: 'hipotesis_sin_datos' | 'datos_propios';
  note: string;
}

export interface PlatformCopy {
  tiktok?: { description: string; onScreenHook: string; hashtags: string[]; cta: string; settings?: Record<string, unknown> };
  facebook?: { title?: string; description: string; hashtags: string[]; firstComment: string; engagementStrategy: string };
  instagram?: { caption: string; hashtags: string[]; keywords: string[]; shareSaveStrategy: string };
  youtube?: { title: string; description: string; hashtags: string[]; tags: string[]; pinnedComment: string; playlist: string };
  draft?: boolean;
  source?: string;
}

/** Límites verificados (docs/research/plataformas-y-apis.md). Lo no verificado no bloquea: avisa. */
export const LIMITS = {
  tiktok: { caption: 2200 },
  facebook: {},
  instagram: { caption: 2200, hashtagsRecommended: 5, hashtagsApi: 30 },
  youtube: { title: 100, description: 5000, tagsTotal: 500, hashtagsIgnoredAbove: 60 },
} as const;

function draftCopy(st: ProductionState, ch: ChannelDef, title: string): PlatformCopy {
  const script = st.files.script ? readJson<ScriptDef>(absOf(st.files.script)) : null;
  const proposal = st.files.proposal ? readJson<Proposal>(absOf(st.files.proposal)) : null;
  const hook = script?.hookVariants?.[0]?.text ?? script?.structure.hook ?? proposal?.hookIdeas?.[0] ?? title;
  const logline = script?.logline ?? proposal?.topic ?? ch.description;
  const question = script?.structure.cta ?? '¿Qué harías tú?';
  const tags = ch.topics.slice(0, 3).map((t) => '#' + t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]/g, ''));
  const seriesTag = '#' + ch.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]/g, '');
  const hashtags = [seriesTag, ...tags].slice(0, 4);
  const origin = script?.contentType === 'adaptacion_literaria' && script.sources?.[0] ? `\n\nAdaptación libre de «${script.sources[0].title}»${script.sources[0].author ? `, de ${script.sources[0].author}` : ''} (dominio público).` : '';
  return {
    draft: true,
    source: 'auto: borrador generado desde el guion; revísalo con las skills de estrategia',
    tiktok: { description: `${hook} ${question}${origin}`.trim(), onScreenHook: hook.slice(0, 60), hashtags, cta: question },
    facebook: { title, description: `${logline}${origin}`, hashtags: hashtags.slice(0, 3), firstComment: `${question} Cuéntanos en los comentarios.`, engagementStrategy: 'Responder a los primeros comentarios con preguntas abiertas sobre la decisión; no pedir likes ni compartir de forma insistente.' },
    instagram: { caption: `${hook}\n\n${logline}${origin}\n\n${question}`, hashtags: hashtags.slice(0, 5), keywords: ch.topics.slice(0, 5), shareSaveStrategy: 'Final abierto con decisión del público: invita a compartir con quien elegiría distinto (una sola invitación, sin presión).' },
    youtube: { title: `${title} | ${ch.name}`.slice(0, 100), description: `${logline}${origin}\n\n${question}\n\n${hashtags.join(' ')}`, hashtags: hashtags.slice(0, 3), tags: ch.topics.slice(0, 8), pinnedComment: `${question} Lo que elija la mayoría decide el próximo capítulo.`, playlist: ch.name },
  };
}

function schedule(ch: ChannelDef, platform: Platform): Schedule {
  // Sin datos propios todavía: hipótesis explícita, se reemplaza con "factory analyze".
  return {
    suggested: '19:00–21:00 (hora local del público)',
    timezone: ch.timezone,
    basis: 'hipotesis_sin_datos',
    note: `Hipótesis sin datos propios para ${platform}: franja nocturna, cuando el público objetivo suele tener tiempo libre. Sustitúyela por el horario que muestren las estadísticas del canal.`,
  };
}

export async function buildPackages(st: ProductionState, episodeFile: string) {
  const p = loadProject(episodeFile);
  const ch = loadChannel(st.brief.channel);
  const dir = path.join(prodDir(st.id), 'publish');
  fs.mkdirSync(dir, { recursive: true });
  const copyFile = path.join(dir, 'copy.json');
  const errors: string[] = [];
  const warnings: string[] = [];
  let copy: PlatformCopy;
  if (fs.existsSync(copyFile)) copy = readJson<PlatformCopy>(copyFile);
  else {
    copy = draftCopy(st, ch, p.episode.title);
    fs.writeFileSync(copyFile, JSON.stringify(copy, null, 2));
  }
  if (copy.draft) warnings.push('Textos en BORRADOR automático (copy.json): revísalos con las skills tiktok/facebook/instagram/youtube-strategist antes de aprobar.');
  const master = st.files.master ? absOf(st.files.master) : null;
  if (!master || !fs.existsSync(master)) errors.push('No existe el video maestro.');
  const cover = path.join(dir, 'cover.jpg');
  const hasCover = fs.existsSync(cover);
  if (!hasCover) warnings.push('Sin portada.');
  const duration = Number(st.stages.animation.outputs?.duration ?? 0);
  const aiDisclosure = 'Animación 2D con voces sintéticas (ElevenLabs).';
  const out: Platform[] = [];
  const subs = exportSubtitles(episodeFile, dir);

  for (const platform of st.brief.platforms) {
    const pdir = path.join(dir, platform);
    fs.mkdirSync(pdir, { recursive: true });
    const c = copy[platform];
    if (!c) {
      errors.push(`copy.json no tiene textos para ${platform}.`);
      continue;
    }
    let caption = '';
    // Evita hashtags duplicados si el texto ya los trae al final.
    const withTags = (text: string, tags: string[]) => {
      const missing = tags.filter((h) => !text.toLowerCase().includes(h.toLowerCase()));
      return missing.length ? `${text}\n\n${missing.join(' ')}` : text;
    };
    const pkg: Record<string, unknown> = { platform, production: st.id, episode: p.episode.id, channel: ch.id, video: master ? rel(master) : null, durationSeconds: duration, cover: hasCover ? rel(cover) : null, schedule: schedule(ch, platform), draft: !!copy.draft, aiDisclosure };
    if (platform === 'tiktok') {
      const t = copy.tiktok!;
      caption = withTags(t.description, t.hashtags);
      if (caption.length > LIMITS.tiktok.caption) errors.push(`TikTok: caption de ${caption.length} > ${LIMITS.tiktok.caption}.`);
      if (t.hashtags.length > 5) warnings.push('TikTok: más de 5 hashtags (límite no verificado; se recomienda ≤5).');
      Object.assign(pkg, { description: t.description, onScreenHook: t.onScreenHook, hashtags: t.hashtags, cta: t.cta, settings: { privacy_level: 'elegir al publicar (la API solo permite PRIVADO sin auditoría)', disable_comment: false, disable_duet: true, disable_stitch: false, is_aigc: true, brand_content_toggle: false, ...(t.settings ?? {}) } });
      if (duration > 0 && duration <= 60) warnings.push('TikTok Creator Rewards exige videos de más de 1 minuto (docs/research). Este dura ≤ 60 s.');
    } else if (platform === 'facebook') {
      const f = copy.facebook!;
      caption = withTags(f.description, f.hashtags);
      Object.assign(pkg, { title: f.title ?? null, description: f.description, hashtags: f.hashtags, firstComment: f.firstComment, engagementStrategy: f.engagementStrategy });
      if (duration > 90) errors.push('Facebook Reels por API: máximo 90 s (docs/research).');
    } else if (platform === 'instagram') {
      const i = copy.instagram!;
      caption = withTags(i.caption, i.hashtags);
      if (caption.length > LIMITS.instagram.caption) errors.push(`Instagram: caption de ${caption.length} > 2200.`);
      if (i.hashtags.length > LIMITS.instagram.hashtagsRecommended) warnings.push('Instagram: más de 5 hashtags (anuncio oficial de reducción a 5; en conflicto con la API).');
      Object.assign(pkg, { caption: i.caption, hashtags: i.hashtags, keywords: i.keywords, shareSaveStrategy: i.shareSaveStrategy, gridCover: fs.existsSync(path.join(dir, 'cover-grid-3x4.jpg')) ? rel(path.join(dir, 'cover-grid-3x4.jpg')) : null });
    } else if (platform === 'youtube') {
      const y = copy.youtube!;
      if (y.title.length > LIMITS.youtube.title) errors.push(`YouTube: título de ${y.title.length} > 100.`);
      if (/[<>]/.test(y.title + y.description)) errors.push('YouTube: el título y la descripción no admiten < ni >.');
      if (y.description.length > LIMITS.youtube.description) errors.push('YouTube: descripción > 5000.');
      if (y.tags.join(',').length > LIMITS.youtube.tagsTotal) errors.push('YouTube: tags > 500 caracteres en total.');
      caption = `${y.title}\n\n${y.description}`;
      Object.assign(pkg, { captionsFile: subs ? rel(subs.srt) : null, title: y.title, description: y.description, hashtags: y.hashtags, tags: y.tags, pinnedComment: y.pinnedComment, playlist: y.playlist, coverFrameSeconds: st.stages.cover.outputs?.at ?? null, madeForKids: false, containsSyntheticMedia: false, note: 'containsSyntheticMedia=false: animación claramente irreal (docs/research §IA); revísalo si el episodio incluye algo realista.' });
    }
    fs.writeFileSync(path.join(pdir, 'package.json'), JSON.stringify(pkg, null, 2));
    fs.writeFileSync(path.join(pdir, 'caption.txt'), caption + '\n');
    out.push(platform);
  }
  fs.writeFileSync(path.join(dir, 'PUBLICAR.md'), manualGuide(st, out));
  return { platforms: out, errors, warnings };
}

/** Escribe subtitulos.srt y subtitulos.vtt (sin créditos) a partir del timeline real. */
export function exportSubtitles(episodeFile: string, outDir: string): { srt: string; vtt: string; cues: number } | null {
  const p = loadProject(episodeFile);
  const tlFile = path.join(p.genAbs, 'timeline.json');
  if (!fs.existsSync(tlFile)) return null;
  const tl = JSON.parse(fs.readFileSync(tlFile, 'utf8')) as Timeline;
  const cues = buildCues(tl);
  const names = Object.fromEntries(Object.entries(p.series.cast ?? {}).map(([k, v]) => [k, (v as { name?: string }).name ?? k]));
  fs.mkdirSync(outDir, { recursive: true });
  const srt = path.join(outDir, 'subtitulos.srt');
  const vtt = path.join(outDir, 'subtitulos.vtt');
  fs.writeFileSync(srt, toSrt(cues));
  fs.writeFileSync(vtt, toVtt(cues, names));
  return { srt, vtt, cues: cues.length };
}

function manualGuide(st: ProductionState, platforms: Platform[]) {
  const steps: Record<Platform, string> = {
    tiktok: 'App de TikTok → subir `video` → pegar `tiktok/caption.txt` → elegir portada (segundo indicado) → activar «Contenido generado por IA» según `is_aigc` → privacidad y comentarios según `package.json`.',
    facebook: 'Meta Business Suite → Crear Reel en la Página → subir video → pegar `facebook/caption.txt` → portada `cover.jpg` → publicar o programar → pegar el primer comentario sugerido.',
    instagram: 'App de Instagram → Reel → subir video → pegar `instagram/caption.txt` → portada `cover.jpg` y revisar el recorte de grilla (`cover-grid-3x4.jpg`) → publicar o programar.',
    youtube: 'YouTube Studio → Subir → video → título y descripción de `youtube/package.json` → lista de reproducción de la serie → «No es para niños» → portada desde el fotograma indicado → (opcional) Subtítulos → subir `subtitulos.srt` → publicar o programar → fijar el comentario sugerido.',
  };
  return `# Publicación manual — ${st.id}\n\nSolo después de \`factory approve ${st.id} publicacion\`. Video: \`${st.files.master}\`.\n\n${platforms.map((p) => `## ${p}\n\n${steps[p]}\n\nCuando lo publiques, registra el enlace: \`factory published ${st.id} ${p} <url>\` (evita publicaciones duplicadas y conecta las estadísticas).`).join('\n\n')}\n`;
}

// ---------------------------------------------------------------------------
// Distribución
// ---------------------------------------------------------------------------

export interface Adapter {
  platform: Platform;
  /** Motivo por el que no se puede publicar automáticamente, o null si se puede. */
  unavailable(ch: ChannelDef): string | null;
}

/** Ningún adaptador publica todavía: falta la autorización de cada plataforma (docs/integraciones.md). */
const ADAPTERS: Record<Platform, Adapter> = {
  tiktok: { platform: 'tiktok', unavailable: (ch) => (process.env[ch.accounts.tiktok?.tokenEnv ?? ''] ? 'App de TikTok sin auditoría: la API solo publicaría en privado. Exportación manual.' : 'Sin credenciales de TikTok.') },
  facebook: { platform: 'facebook', unavailable: (ch) => (process.env[ch.accounts.facebook?.tokenEnv ?? ''] ? 'Adaptador de Graph API no habilitado en esta versión.' : 'Sin credenciales de Meta.') },
  instagram: { platform: 'instagram', unavailable: (ch) => (process.env[ch.accounts.instagram?.tokenEnv ?? ''] ? 'Adaptador de Instagram Content Publishing no habilitado en esta versión.' : 'Sin credenciales de Meta.') },
  youtube: { platform: 'youtube', unavailable: (ch) => (process.env[ch.accounts.youtube?.tokenEnv ?? ''] ? 'Adaptador de YouTube Data API no habilitado en esta versión.' : 'Sin credenciales de Google.') },
};

export function contentHash(file: string): string {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(1 << 20);
  let n: number;
  while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  fs.closeSync(fd);
  return h.digest('hex').slice(0, 24);
}

export async function distribute(st: ProductionState) {
  if (!st.approvals.publicacion) throw new Error('Sin aprobación de publicación registrada.');
  const ch = loadChannel(st.brief.channel);
  const { run, get, audit } = await import('./db');
  const master = absOf(st.files.master!);
  const hash = contentHash(master);
  const logLines: string[] = [];
  const outputs: Record<string, unknown> = {};
  for (const platform of st.brief.platforms) {
    const dup = get<{ id: string; status: string; production: string }>('SELECT id, status, production FROM publications WHERE platform = ? AND content_hash = ?', platform, hash);
    if (dup && dup.production !== st.id) {
      logLines.push(`${platform}: este mismo video ya está registrado en ${dup.production} (${dup.status}); no se duplica.`);
      outputs[platform] = { status: 'duplicate', of: dup.id };
      continue;
    }
    const reason = ADAPTERS[platform].unavailable(ch);
    const id = `${st.id}:${platform}`;
    run(
      `INSERT INTO publications (id, production, platform, status, mode, content_hash, approved_by, approved_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET status = CASE WHEN publications.status = 'published' THEN publications.status ELSE excluded.status END, mode = excluded.mode`,
      id, st.id, platform, reason ? 'ready_manual' : 'queued', reason ? 'manual' : 'api', hash, st.approvals.publicacion.by, st.approvals.publicacion.at, new Date().toISOString(),
    );
    audit('factory', 'distribution', id, { mode: reason ? 'manual' : 'api', reason });
    logLines.push(`${platform}: ${reason ? `exportación manual lista (${reason})` : 'en cola para publicación por API'}.`);
    outputs[platform] = { status: reason ? 'ready_manual' : 'queued', reason };
  }
  const kit = writeManualKit(st);
  logLines.push(`Hoja de publicación: ${rel(kit)}`);
  return { summary: 'Paquetes listos para publicación manual; registra cada enlace con "factory published".', log: logLines, outputs: { ...outputs, kit: rel(kit) } };
}

/** URL pública del video si está en Git LFS de un repositorio de GitHub (para abrirlo desde el teléfono). */
function mediaUrl(fileAbs: string): string | null {
  try {
    const git = (...a: string[]) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim();
    if (!git('check-attr', 'filter', '--', fileAbs).endsWith('lfs')) return null;
    const m = git('remote', 'get-url', 'origin').match(/github\.com[/:]([^/]+)\/([^/.]+)/);
    if (!m) return null;
    const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
    const relRepo = path.relative(git('rev-parse', '--show-toplevel'), fileAbs).split(path.sep).join('/');
    return `https://media.githubusercontent.com/media/${m[1]}/${m[2]}/${branch}/${relRepo}`;
  } catch {
    return null;
  }
}

/** Hoja única, cómoda en el móvil: cada texto en un bloque para copiar, ajustes y casillas por plataforma. */
export function writeManualKit(st: ProductionState): string {
  const dir = path.join(prodDir(st.id), 'publish');
  const read = (pl: Platform) => {
    const f = path.join(dir, pl, 'package.json');
    return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, 'utf8')) as Record<string, any>) : null;
  };
  const block = (t: string) => '```text\n' + t.trim() + '\n```';
  const entregas = fs.existsSync(path.join(ROOT, 'entregas')) ? fs.readdirSync(path.join(ROOT, 'entregas')).filter((f) => f.startsWith(st.id) && f.endsWith('.mp4')) : [];
  const videoAbs = entregas.length ? path.join(ROOT, 'entregas', entregas[0]) : absOf(st.files.master!);
  const url = mediaUrl(videoAbs);
  const a = st.approvals.publicacion;
  const parts: string[] = [
    `# Listo para publicar — ${st.id}`,
    '',
    `Aprobado por **${a?.by ?? '—'}** (${a?.at ?? '—'}). Publicación **manual**: ninguna API publica sola.`,
    '',
    `- Video: \`${rel(videoAbs)}\`${url ? ` · [abrir/descargar](${url})` : ''}`,
    `- Portada: \`publish/cover.jpg\` · grilla Instagram: \`publish/cover-grid-3x4.jpg\``,
    `- Subtítulos: \`publish/subtitulos.srt\` (YouTube/Facebook; el video ya los lleva quemados)`,
    '',
    'Al terminar cada red: `npm run -s factory -- published ' + st.id + ' <plataforma> <url>` (o desde el panel).',
  ];
  const t = read('tiktok');
  if (t) parts.push('', '## TikTok', '', block(fs.readFileSync(path.join(dir, 'tiktok', 'caption.txt'), 'utf8')), '', `- [ ] Texto en pantalla (primeros segundos): «${t.onScreenHook}»`, `- [ ] Activar «Contenido generado por IA»: ${t.settings?.is_aigc ? 'sí' : 'no'}`, `- [ ] Comentarios ${t.settings?.disable_comment ? 'desactivados' : 'activados'} · Dúo ${t.settings?.disable_duet ? 'no' : 'sí'} · Stitch ${t.settings?.disable_stitch ? 'no' : 'sí'}`, `- [ ] Portada desde \`cover.jpg\``, `- Horario sugerido: ${t.schedule?.suggested} (${t.schedule?.basis === 'datos_propios' ? 'según datos del canal' : 'hipótesis sin datos'})`);
  const f = read('facebook');
  if (f) parts.push('', '## Facebook Reels', '', f.title ? `Título: **${f.title}**` : '', '', block(fs.readFileSync(path.join(dir, 'facebook', 'caption.txt'), 'utf8')), '', 'Primer comentario:', '', block(f.firstComment ?? ''), '', `- [ ] Portada \`cover.jpg\` · Etiqueta de IA de Meta si la pide`, `- Horario sugerido: ${f.schedule?.suggested}`);
  const i = read('instagram');
  if (i) parts.push('', '## Instagram Reels', '', block(fs.readFileSync(path.join(dir, 'instagram', 'caption.txt'), 'utf8')), '', `- [ ] Portada \`cover.jpg\`; revisar recorte de grilla con \`cover-grid-3x4.jpg\``, `- [ ] Etiqueta «Información de IA» si aplica`, `- Palabras clave: ${(i.keywords ?? []).join(', ')}`, `- Horario sugerido: ${i.schedule?.suggested}`);
  const y = read('youtube');
  if (y) parts.push('', '## YouTube Shorts', '', 'Título:', '', block(y.title), '', 'Descripción:', '', block(y.description), '', 'Comentario fijado:', '', block(y.pinnedComment ?? ''), '', `- [ ] Lista de reproducción: «${y.playlist}»`, '- [ ] Audiencia: «No es contenido para niños»', `- [ ] Etiquetas: ${(y.tags ?? []).join(', ')}`, `- [ ] Subtítulos: subir \`subtitulos.srt\` (opcional)`, `- Horario sugerido: ${y.schedule?.suggested}`);
  const out = path.join(dir, 'LISTO-PARA-PUBLICAR.md');
  fs.writeFileSync(out, parts.join('\n') + '\n');
  return out;
}

export async function markPublished(productionId: string, platform: Platform, url: string, by: string) {
  if (!/^https:\/\//.test(url)) throw new Error('La URL debe empezar por https://');
  const { run, get, audit } = await import('./db');
  const id = `${productionId}:${platform}`;
  const row = get<{ status: string }>('SELECT status FROM publications WHERE id = ?', id);
  if (!row) throw new Error(`No hay publicación preparada para ${id}; ejecuta antes la etapa de distribución.`);
  if (row.status === 'published') throw new Error(`${id} ya figura como publicado.`);
  run(`UPDATE publications SET status='published', published_at=?, url=? WHERE id=?`, new Date().toISOString(), url, id);
  audit(by, 'published', id, { url });
}
