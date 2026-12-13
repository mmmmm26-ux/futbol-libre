/**
 * Panel de control de Cartoon Studio (independiente de la app de fútbol).
 *
 *   DASHBOARD_TOKEN=... npm run dashboard        → http://127.0.0.1:4310
 *
 * - Lee y escribe el estado REAL de la fábrica (productions/, config/, series/, data/factory.db).
 * - Las acciones (ejecutar etapas, aprobar) llaman a los mismos módulos que la CLI.
 * - Autenticación con token (Bearer para la API; cookie HttpOnly SameSite=Strict solo para medios).
 * - Escucha en 127.0.0.1 por defecto. Para exponerlo, ponlo detrás de un proxy con HTTPS.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT } from '../../pipeline/lib/project';
import { readLedger } from '../../pipeline/lib/ledger';
import { loadPricing } from '../../pipeline/lib/pricing';
import { checkChannel, loadChannel, loadChannels, PLATFORMS, type ChannelDef } from '../../factory/lib/channels';
import { approve, attach, checkBrief, createProduction, listProductions, loadState, readLog, STAGE_LABELS, STAGES, type Brief } from '../../factory/lib/production';
import { checkProposal } from '../../factory/lib/proposal';
import { all, audit, importLedger } from '../../factory/lib/db';
import { analyzeChannel, finance } from '../../factory/lib/analytics';
import { catalog } from '../../factory/lib/catalog';
import { readJson } from '../../factory/lib/validate';

const PORT = Number(process.env.DASHBOARD_PORT ?? 4310);
const HOST = process.env.DASHBOARD_HOST ?? '127.0.0.1';
let TOKEN = process.env.DASHBOARD_TOKEN ?? '';
if (!TOKEN) {
  TOKEN = crypto.randomBytes(18).toString('base64url');
  console.log(`DASHBOARD_TOKEN no definido: token temporal de esta sesión → ${TOKEN}`);
}
if (TOKEN.length < 16) throw new Error('DASHBOARD_TOKEN debe tener al menos 16 caracteres.');

const STATIC = path.join(ROOT, 'dashboard', 'public');
const MEDIA_ROOTS = ['public/generated', 'entregas', 'productions', 'out/previews', 'public/fonts'].map((r) => path.join(ROOT, r));
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

// ---------------------------------------------------------------------------
// Cola de trabajos: una producción a la vez (el render usa toda la CPU)
// ---------------------------------------------------------------------------
interface Job { id: string; production: string; args: string[]; status: 'queued' | 'running' | 'done' | 'failed'; queuedAt: string; startedAt?: string; finishedAt?: string; exitCode?: number | null; tail: string[] }
const jobs: Job[] = [];
function enqueue(production: string, args: string[]): Job {
  if (jobs.some((j) => j.production === production && (j.status === 'queued' || j.status === 'running'))) throw new HttpError(409, 'Esa producción ya está en la cola.');
  const job: Job = { id: crypto.randomUUID().slice(0, 8), production, args, status: 'queued', queuedAt: new Date().toISOString(), tail: [] };
  jobs.push(job);
  pump();
  return job;
}
function pump() {
  if (jobs.some((j) => j.status === 'running')) return;
  const job = jobs.find((j) => j.status === 'queued');
  if (!job) return;
  job.status = 'running';
  job.startedAt = new Date().toISOString();
  const child = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(ROOT, 'factory', 'cli.ts'), ...job.args], { cwd: ROOT, env: process.env });
  const onData = (b: Buffer) => {
    for (const l of b.toString().split('\n').filter((x) => x.trim() && !/^Memory reported|docker run|lower amount of memory/.test(x))) job.tail.push(l);
    if (job.tail.length > 200) job.tail.splice(0, job.tail.length - 200);
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('close', (code) => {
    job.status = code === 0 ? 'done' : 'failed';
    job.exitCode = code;
    job.finishedAt = new Date().toISOString();
    pump();
  });
}

// ---------------------------------------------------------------------------
// Utilidades HTTP
// ---------------------------------------------------------------------------
class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
const send = (res: http.ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};
async function body<T>(req: http.IncomingMessage): Promise<T> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 2_000_000) throw new HttpError(413, 'Cuerpo demasiado grande.');
    chunks.push(c as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString() || '{}') as T;
  } catch {
    throw new HttpError(400, 'JSON inválido.');
  }
}
const safeEq = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cookieToken = (req: http.IncomingMessage) => /(?:^|;\s*)cs_media=([^;]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '';
const MEDIA_SECRET = crypto.createHmac('sha256', TOKEN).update('media').digest('base64url');
const relp = (a: string) => path.relative(ROOT, a);
const exists = (r: string) => fs.existsSync(path.join(ROOT, r));
const idOk = (id: string) => /^[a-z0-9][a-z0-9-]*$/.test(id);

function serveFile(req: http.IncomingMessage, res: http.ServerResponse, file: string, cache = 'no-cache') {
  const stat = fs.statSync(file);
  const type = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? '');
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' };
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
    if (start > end) return void res.writeHead(416).end();
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': end - start + 1 });
    fs.createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { ...headers, 'Content-Length': stat.size });
    fs.createReadStream(file).pipe(res);
  }
}

// ---------------------------------------------------------------------------
// Datos agregados
// ---------------------------------------------------------------------------
function seriesList() {
  const dir = path.join(ROOT, 'series');
  return fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, 'series.json'))).map((d) => {
    const s = readJson<Record<string, unknown> & { cast: Record<string, { name: string; character?: string; voice: { voiceId: string; model?: string }; fx?: string }> }>(path.join(dir, d, 'series.json'));
    const eps = fs.existsSync(path.join(dir, d, 'episodes')) ? fs.readdirSync(path.join(dir, d, 'episodes')).filter((f) => f.endsWith('.json')) : [];
    const scripts = fs.existsSync(path.join(dir, d, 'scripts')) ? fs.readdirSync(path.join(dir, d, 'scripts')).filter((f) => f.endsWith('.json')) : [];
    return {
      id: d,
      title: s.title,
      subtitle: s.subtitle ?? null,
      style: s.style,
      cast: Object.entries(s.cast).map(([k, c]) => ({ id: k, name: c.name, character: c.character ?? null, voiceId: c.voice.voiceId, model: c.voice.model ?? null, fx: c.fx ?? null })),
      episodes: eps.map((f) => {
        const e = readJson<{ id: string; title: string; number: number; targetDuration?: { min: number; max: number } }>(path.join(dir, d, 'episodes', f));
        const tl = path.join(ROOT, 'public', 'generated', e.id, 'timeline.json');
        return { file: `series/${d}/episodes/${f}`, id: e.id, title: e.title, number: e.number, target: e.targetDuration ?? null, duration: fs.existsSync(tl) ? JSON.parse(fs.readFileSync(tl, 'utf8')).duration : null };
      }),
      scripts: scripts.map((f) => `series/${d}/scripts/${f}`),
      bible: exists(`series/${d}/biblia.md`) ? `series/${d}/biblia.md` : null,
    };
  });
}

function productionSummary(id: string) {
  const st = loadState(id);
  const dir = path.join(ROOT, 'productions', id);
  const qc = fs.existsSync(path.join(dir, 'qc.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'qc.json'), 'utf8')) : null;
  const pub = path.join(dir, 'publish');
  const packages = fs.existsSync(pub)
    ? PLATFORMS.filter((p) => fs.existsSync(path.join(pub, p, 'package.json'))).map((p) => ({ platform: p, package: JSON.parse(fs.readFileSync(path.join(pub, p, 'package.json'), 'utf8')), caption: fs.readFileSync(path.join(pub, p, 'caption.txt'), 'utf8') }))
    : [];
  return { state: st, labels: STAGE_LABELS, stages: STAGES, qc, packages, copyDraft: fs.existsSync(path.join(pub, 'copy.json')) ? JSON.parse(fs.readFileSync(path.join(pub, 'copy.json'), 'utf8')).draft === true : null, log: readLog(id, 300), jobs: jobs.filter((j) => j.production === id) };
}

function overview() {
  importLedger();
  const prods = listProductions();
  const pubs = all<{ platform: string; status: string; n: number }>('SELECT platform, status, COUNT(*) AS n FROM publications GROUP BY platform, status');
  const metrics = all<{ platform: string; views: number | null; follows: number | null; n: number }>(
    `SELECT m.platform, SUM(m.views) AS views, SUM(COALESCE(m.follows, m.subscribers)) AS follows, COUNT(*) AS n FROM metrics m
     JOIN (SELECT publication, MAX(CASE window WHEN '30d' THEN 4 WHEN '7d' THEN 3 WHEN '72h' THEN 2 ELSE 1 END) AS w FROM metrics GROUP BY publication) last
       ON last.publication = m.publication AND (CASE m.window WHEN '30d' THEN 4 WHEN '7d' THEN 3 WHEN '72h' THEN 2 ELSE 1 END) = last.w
     GROUP BY m.platform`,
  );
  const fin = finance();
  const pricing = loadPricing();
  const alerts: { level: 'error' | 'warn' | 'info'; text: string; link?: string }[] = [];
  for (const p of prods) {
    const cur = p.currentStage ? p.stages[p.currentStage] : null;
    if (p.status === 'failed') alerts.push({ level: 'error', text: `${p.id}: falló «${STAGE_LABELS[p.currentStage!]}» — ${cur?.note ?? ''}`, link: `#/produccion/${p.id}` });
    else if (cur?.status === 'waiting_approval') alerts.push({ level: 'warn', text: `${p.id}: espera tu aprobación (${STAGE_LABELS[p.currentStage!]})`, link: `#/produccion/${p.id}` });
    else if (cur?.status === 'waiting_input') alerts.push({ level: 'info', text: `${p.id}: falta material (${STAGE_LABELS[p.currentStage!]})`, link: `#/produccion/${p.id}` });
  }
  if (pricing.verified !== true) alerts.push({ level: 'info', text: 'Las tarifas de ElevenLabs tienen verificación parcial: confírmalas en Configuración.', link: '#/configuracion' });
  if (!process.env.ELEVENLABS_API_KEY) alerts.push({ level: 'info', text: 'ELEVENLABS_API_KEY no está definida en este proceso: la generación de audio no funcionará desde el panel.' });
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const monthCredits = readLedger().filter((e) => e.action === 'generate' && e.at >= monthStart).reduce((a, e) => a + (e.estimatedCredits ?? 0), 0);
  for (const ch of loadChannels().filter((c) => c.status === 'active'))
    if (ch.budget.monthlyCredits > 0 && monthCredits > ch.budget.monthlyCredits * 0.8) alerts.push({ level: 'warn', text: `Consumo del mes al ${Math.round((monthCredits / ch.budget.monthlyCredits) * 100)} % del presupuesto de ${ch.name}.` });
  return {
    productions: { total: prods.length, rendered: prods.filter((p) => p.stages.render.status === 'done').length, pending: prods.filter((p) => p.stages.render.status !== 'done').length, ready: prods.filter((p) => p.status === 'ready').length, byStatus: Object.fromEntries(['active', 'waiting', 'failed', 'ready', 'published'].map((s) => [s, prods.filter((p) => p.status === s).length])) },
    delivered: fs.readdirSync(path.join(ROOT, 'entregas')).filter((f) => f.endsWith('.mp4')).length,
    publications: pubs,
    metrics: { rows: metrics, hasData: metrics.length > 0 },
    finance: fin,
    monthCredits: Math.round(monthCredits),
    alerts,
    recent: prods.slice(0, 8).map((p) => ({ id: p.id, channel: p.brief.channel, status: p.status, currentStage: p.currentStage, stages: STAGES.map((s) => p.stages[s].status), updatedAt: p.updatedAt })),
  };
}

function library() {
  const gen = path.join(ROOT, 'public', 'generated');
  const audio: { kind: string; id: string; episode: string; file: string; duration: number; prompt?: string; text?: string }[] = [];
  for (const ep of fs.readdirSync(gen)) {
    const mf = path.join(gen, ep, 'manifest.json');
    if (!fs.existsSync(mf)) continue;
    const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
    const epFile = seriesList().flatMap((s) => s.episodes).find((e) => e.id === ep)?.file;
    const def = epFile ? readJson<{ sfx?: Record<string, { prompt: string }>; music?: { id: string; prompt: string }[]; lines: Record<string, { text: string; speaker: string }> }>(path.join(ROOT, epFile)) : null;
    for (const [id, a] of Object.entries(m.sfx ?? {}) as [string, { file: string; duration: number }][]) audio.push({ kind: 'sfx', id, episode: ep, file: a.file, duration: a.duration, prompt: def?.sfx?.[id]?.prompt });
    for (const [id, a] of Object.entries(m.music ?? {}) as [string, { file: string; duration: number }][]) audio.push({ kind: 'music', id, episode: ep, file: a.file, duration: a.duration, prompt: def?.music?.find((x) => x.id === id)?.prompt });
    for (const [id, a] of Object.entries(m.lines ?? {}) as [string, { file: string; duration: number }][]) audio.push({ kind: 'voice', id, episode: ep, file: a.file, duration: a.duration, text: def?.lines[id] ? `${def.lines[id].speaker}: ${def.lines[id].text}` : undefined });
  }
  const videos = [
    ...fs.readdirSync(path.join(ROOT, 'entregas')).filter((f) => f.endsWith('.mp4')).map((f) => ({ title: f, file: `entregas/${f}`, kind: 'entrega' })),
    ...listProductions().filter((p) => p.files.master && exists(p.files.master)).map((p) => ({ title: p.id, file: p.files.master!, kind: 'maestro' })),
  ];
  const covers = listProductions().filter((p) => p.files.cover && exists(p.files.cover)).map((p) => ({ production: p.id, file: p.files.cover! }));
  const storyboards = listProductions().map((p) => p.stages.storyboard.outputs?.sheet as string | undefined).filter((f): f is string => !!f && exists(f));
  return { catalog: catalog(), series: seriesList(), audio, videos, covers, storyboards };
}

function settings() {
  const envStatus = (name: string) => ({ name, set: !!process.env[name] });
  const channels = loadChannels();
  return {
    integrations: [
      { id: 'elevenlabs', name: 'ElevenLabs (voces, efectos, música)', env: [envStatus('ELEVENLABS_API_KEY')], status: process.env.ELEVENLABS_API_KEY ? 'configurada' : 'sin clave', note: 'Para leer el saldo real, la clave necesita el permiso user_read.' },
      ...PLATFORMS.map((p) => ({ id: p, name: { tiktok: 'TikTok Content Posting API', facebook: 'Meta Graph API (Páginas)', instagram: 'Instagram API (Content Publishing)', youtube: 'YouTube Data API v3 / Analytics' }[p], env: channels.filter((c) => c.status === 'active').map((c) => envStatus(c.accounts[p]?.tokenEnv ?? '')), status: 'publicación automática no habilitada', note: 'Exportación manual disponible. Procedimiento de alta y auditoría en docs/integraciones.md.' })),
      { id: 'github', name: 'GitHub', env: [], status: 'repositorio local', note: 'Las producciones se versionan con git; los medios pesados quedan fuera.' },
    ],
    pricing: loadPricing(),
    limits: { FACTORY_MAX_CREDITS: process.env.FACTORY_MAX_CREDITS ?? null, FACTORY_OFFLINE: process.env.FACTORY_OFFLINE ?? null },
    channels: channels.map((c) => ({ id: c.id, name: c.name, status: c.status, budget: c.budget, language: c.language, timezone: c.timezone })),
    security: { host: HOST, port: PORT, tokenFromEnv: !!process.env.DASHBOARD_TOKEN, roles: 'Un único rol de administrador (perfiles con permisos distintos: no disponible todavía).' },
  };
}

// ---------------------------------------------------------------------------
// Rutas
// ---------------------------------------------------------------------------
type Handler = (req: http.IncomingMessage, m: RegExpMatchArray, url: URL) => Promise<unknown> | unknown;
const routes: [string, RegExp, Handler][] = [];
const route = (method: string, pattern: string, h: Handler) => routes.push([method, new RegExp('^' + pattern.replace(/:(\w+)/g, '([a-z0-9-]+)') + '$'), h]);

route('GET', '/api/overview', () => overview());
route('GET', '/api/channels', () => loadChannels().map((c) => ({ ...c, problems: checkChannel(c) })));
route('PUT', '/api/channels/:id', async (req, m) => {
  const cur = loadChannel(m[1]);
  const patch = await body<Partial<ChannelDef>>(req);
  // Solo campos editables desde el panel; las cuentas guardan NOMBRES de variables, nunca tokens.
  const next: ChannelDef = {
    ...cur,
    name: String(patch.name ?? cur.name).slice(0, 120),
    description: String(patch.description ?? cur.description).slice(0, 1000),
    audience: String(patch.audience ?? cur.audience).slice(0, 500),
    topics: Array.isArray(patch.topics) ? patch.topics.map(String).slice(0, 20) : cur.topics,
    status: patch.status && ['active', 'template', 'paused'].includes(patch.status) ? patch.status : cur.status,
    budget: patch.budget ? { monthlyCredits: Math.max(0, Number(patch.budget.monthlyCredits) || 0), perEpisodeCredits: Math.max(0, Number(patch.budget.perEpisodeCredits) || 0), monthlyUsd: patch.budget.monthlyUsd == null ? null : Math.max(0, Number(patch.budget.monthlyUsd)) } : cur.budget,
    calendar: patch.calendar ? { episodesPerWeek: Math.max(0, Math.min(50, Number(patch.calendar.episodesPerWeek) || 0)), preferredDays: (patch.calendar.preferredDays ?? []).map(String).slice(0, 7) } : cur.calendar,
  };
  const problems = checkChannel(next);
  if (problems.length) throw new HttpError(400, problems.join('; '));
  fs.writeFileSync(path.join(ROOT, 'config', 'channels', `${cur.id}.json`), JSON.stringify(next, null, 2));
  audit('panel', 'channel_update', cur.id, patch);
  return next;
});
route('GET', '/api/series', () => seriesList());
route('GET', '/api/productions', () => listProductions().map((p) => ({ id: p.id, channel: p.brief.channel, series: p.brief.series, status: p.status, currentStage: p.currentStage, stages: STAGES.map((s) => p.stages[s].status), updatedAt: p.updatedAt, createdAt: p.createdAt, cover: p.files.cover ?? null })));
route('GET', '/api/productions/:id', (_r, m) => productionSummary(m[1]));
route('POST', '/api/productions', async (req) => {
  const b = await body<Brief>(req);
  const brief: Brief = { id: String(b.id ?? ''), channel: String(b.channel ?? ''), series: String(b.series ?? ''), idea: b.idea ? String(b.idea).slice(0, 2000) : undefined, topic: b.topic ? String(b.topic).slice(0, 200) : undefined, source: b.source ? String(b.source).slice(0, 500) : undefined, style: b.style ? String(b.style) : undefined, durationTarget: Number(b.durationTarget), platforms: (b.platforms ?? []).filter((p) => PLATFORMS.includes(p)), maxCredits: Math.max(0, Number(b.maxCredits) || 0), budgetApprovedBy: b.maxCredits ? 'panel' : undefined, script: b.script || undefined, episode: b.episode || undefined, createdBy: 'panel' };
  const errs = checkBrief(brief);
  if (errs.length) throw new HttpError(400, errs.join('; '));
  const st = createProduction(brief);
  audit('panel', 'production_create', st.id, brief);
  return st;
});
route('POST', '/api/productions/:id/run', async (req, m) => {
  const b = await body<{ from?: string; until?: string; force?: boolean }>(req);
  loadState(m[1]);
  const args = ['run', m[1]];
  if (b.from && (STAGES as readonly string[]).includes(b.from)) args.push('--from', b.from);
  if (b.until && (STAGES as readonly string[]).includes(b.until)) args.push('--until', b.until);
  if (b.force) args.push('--force');
  audit('panel', 'production_run', m[1], b);
  return enqueue(m[1], args);
});
route('POST', '/api/productions/:id/approve', async (req, m) => {
  const b = await body<{ what: 'presupuesto' | 'publicacion'; credits?: number; confirm?: string }>(req);
  if (b.what !== 'presupuesto' && b.what !== 'publicacion') throw new HttpError(400, 'what: presupuesto | publicacion');
  if (b.confirm !== m[1]) throw new HttpError(400, 'Para confirmar, escribe el identificador exacto de la producción.');
  const st = approve(m[1], b.what, 'panel', b.credits ? Number(b.credits) : undefined);
  audit('panel', `approve_${b.what}`, m[1], { credits: b.credits ?? null });
  return st;
});
route('POST', '/api/productions/:id/attach', async (req, m) => {
  const b = await body<{ kind: 'proposal' | 'script' | 'episode'; file: string }>(req);
  const abs = path.resolve(ROOT, String(b.file));
  if (!abs.startsWith(path.join(ROOT, 'series')) && !abs.startsWith(path.join(ROOT, 'productions'))) throw new HttpError(400, 'El archivo debe estar en series/ o productions/.');
  return attach(m[1], b.kind, relp(abs));
});
route('GET', '/api/productions/:id/proposal', (_r, m) => {
  const f = path.join(ROOT, 'productions', m[1], 'proposal.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
});
route('PUT', '/api/productions/:id/proposal', async (req, m) => {
  loadState(m[1]);
  const p = await body<Parameters<typeof checkProposal>[0]>(req);
  const chk = checkProposal(p);
  if (!chk.ok) throw new HttpError(400, chk.errors.join('; '));
  fs.writeFileSync(path.join(ROOT, 'productions', m[1], 'proposal.json'), JSON.stringify(p, null, 2));
  attach(m[1], 'proposal', `productions/${m[1]}/proposal.json`);
  audit('panel', 'proposal_save', m[1], { status: p.status });
  return chk;
});
route('GET', '/api/file', (_r, _m, url) => {
  const f = String(url.searchParams.get('path') ?? '');
  const abs = path.resolve(ROOT, f);
  if (!/^(series\/[a-z0-9-]+\/(scripts|episodes)\/[\w.-]+\.json|series\/[a-z0-9-]+\/biblia\.md)$/.test(relp(abs)) || !fs.existsSync(abs)) throw new HttpError(404, 'Archivo no permitido o inexistente.');
  return { path: relp(abs), content: fs.readFileSync(abs, 'utf8') };
});
route('PUT', '/api/script', async (req) => {
  const b = await body<{ path: string; content: string }>(req);
  const abs = path.resolve(ROOT, String(b.path));
  if (!/^series\/[a-z0-9-]+\/scripts\/[a-z0-9-]+\.script\.json$/.test(relp(abs))) throw new HttpError(400, 'Ruta de guion no válida (series/<serie>/scripts/<id>.script.json).');
  let parsed: unknown;
  try {
    parsed = JSON.parse(b.content);
  } catch (e) {
    throw new HttpError(400, `JSON inválido: ${(e as Error).message}`);
  }
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(parsed, null, 2) + '\n');
  const { compileScriptFile } = await import('../../factory/commands');
  const r = compileScriptFile(relp(abs));
  audit('panel', 'script_save', relp(abs), { ok: r.report.ok });
  return { saved: relp(abs), episode: relp(r.out), editorial: r.editorial, warnings: r.warnings, report: r.report };
});
route('GET', '/api/library', () => library());
route('GET', '/api/distribution', () => ({
  publications: all('SELECT * FROM publications ORDER BY created_at DESC'),
  ready: listProductions().filter((p) => p.stages.packages.status === 'done').map((p) => ({ id: p.id, channel: p.brief.channel, approved: !!p.approvals.publicacion, platforms: p.brief.platforms, status: p.status })),
}));
route('GET', '/api/analytics', (_r, _m, url) => ({ report: analyzeChannel(url.searchParams.get('channel') || undefined, (url.searchParams.get('window') as never) || '7d'), perProduction: all('SELECT p.production, m.platform, m.window, m.views, m.avg_watch_s, m.completion_rate, m.likes, m.comments, m.shares, m.saves FROM metrics m JOIN publications p ON p.id = m.publication ORDER BY p.production') }));
route('GET', '/api/finance', () => {
  importLedger();
  const ledger = readLedger();
  return { ...finance(), channels: loadChannels().map((c) => ({ id: c.id, name: c.name, status: c.status, budget: c.budget })), ledger: ledger.slice(-200).reverse(), reuseCount: ledger.filter((e) => e.action === 'reuse').length, pricing: loadPricing() };
});
route('GET', '/api/settings', () => settings());
route('GET', '/api/jobs', () => jobs.slice(-30).reverse());

// ---------------------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    if (req.method === 'POST' && url.pathname === '/api/login') {
      const b = await body<{ token: string }>(req);
      if (!safeEq(String(b.token ?? ''), TOKEN)) throw new HttpError(401, 'Token incorrecto.');
      res.setHeader('Set-Cookie', `cs_media=${MEDIA_SECRET}; HttpOnly; SameSite=Strict; Path=/media`);
      return send(res, 200, { ok: true });
    }
    if (url.pathname.startsWith('/api/')) {
      const auth = req.headers.authorization ?? '';
      if (!safeEq(auth.replace(/^Bearer /, ''), TOKEN)) throw new HttpError(401, 'Inicia sesión con el token del panel.');
      for (const [method, re, h] of routes) {
        const m = url.pathname.match(re);
        if (m && method === req.method) {
          if (m[1] && !idOk(m[1])) throw new HttpError(400, 'Identificador inválido.');
          return send(res, 200, await h(req, m, url));
        }
      }
      throw new HttpError(404, 'Ruta no encontrada.');
    }
    if (url.pathname.startsWith('/media/')) {
      if (!safeEq(cookieToken(req), MEDIA_SECRET)) throw new HttpError(401, 'Sesión no válida para medios.');
      const abs = path.resolve(ROOT, decodeURIComponent(url.pathname.slice(7)));
      if (!MEDIA_ROOTS.some((r) => abs.startsWith(r + path.sep)) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new HttpError(404, 'Archivo no encontrado.');
      if (/state\.json|log\.jsonl|\.lock$/.test(abs)) throw new HttpError(403, 'No disponible.');
      return serveFile(req, res, abs);
    }
    const file = path.resolve(STATIC, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(STATIC) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return serveFile(req, res, path.join(STATIC, 'index.html'));
    return serveFile(req, res, file);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(e);
    send(res, status, { error: (e as Error).message });
  }
});

server.listen(PORT, HOST, () => console.log(`Panel de Cartoon Studio en http://${HOST}:${PORT}`));
