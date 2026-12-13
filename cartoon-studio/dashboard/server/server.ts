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
import { spawn, type ChildProcess } from 'node:child_process';
import { ROOT } from '../../pipeline/lib/project';
import { readLedger } from '../../pipeline/lib/ledger';
import { loadPricing } from '../../pipeline/lib/pricing';
import { checkChannel, loadChannel, loadChannels, PLATFORMS, type ChannelDef } from '../../factory/lib/channels';
import { approve, attach, checkBrief, createProduction, listProductions, loadState, productionForScript, readLog, reject, STAGE_LABELS, STAGES, type Brief } from '../../factory/lib/production';
import { AGENT_LABELS, agentSpend, checkAgentsConfig, loadAgentsConfig, loadPrices, PAID_AGENTS, saveAgentsConfig, type AgentsConfig } from '../../factory/lib/agents';
import { buildMemory, FACT_KEYS, upsertManual, type FactKey } from '../../factory/lib/memory';
import { buildCriticContext, critiqueForContent, listCritiques, RUBRIC, scriptForReview } from '../../factory/lib/critic';
import { listVersions, loadReview, restoreScriptVersion, reviewFile } from '../../factory/lib/review';
import { checkOutline, listStructureCritiques, outlineForReview, scriptFollowsOutline, STRUCTURE_RUBRIC } from '../../factory/lib/outline';
import { approveStructure, loadStructure } from '../../factory/lib/writer';
import { approvePlan, audienceInsights, checkSeasonPlan, episodeDirectives, ideaSimilarity, listPlans, loadPlan, normalizePlan, savePlan } from '../../factory/lib/director';
import { avReviewFile } from '../../factory/lib/av-director';
import { genreOf, loadGenres } from '../../factory/lib/genres';
import { needsFactual, verifyClaim } from '../../factory/lib/factual';
import { archiveAllSeries, archiveSeries, archivedSeriesView, createSeries, editSeriesIdentity, restoreSeries, type NewSeries } from '../../factory/lib/series-admin';
import { isSeriesArchived, loadArchive } from '../../pipeline/lib/series-archive';
import { allowRepeat, restoreVersionInProduction } from '../../factory/lib/production';
import type { ScriptDef } from '../../factory/lib/script';
import type { SeriesDef } from '../../src/engine/types';
import { addIdea, checkSchedule, creditsMonth, creditsToday, dueNow, loadIdeas, loadSchedule, planBatch, setIdeaStatus, type ScheduleConfig } from '../../factory/lib/batch';
import { buildContinuity, recordVote } from '../../factory/lib/continuity';
import { allDataCharacters } from '../../factory/lib/characters';
import { loadWriterConfig, spentToday, spentMonth, type WriterConfig } from '../../factory/lib/writer';
import { markPublished } from '../../factory/lib/publish';
import { audienceBasisProblem, closePoll, interactiveStatus, loadPolls, POLL_PLATFORMS, pollTotals, recordPollCount, reopenPoll } from '../../factory/lib/interactive';
import { NARRATIVE_MODES, narrativeModeInfo, setNarrativeMode } from '../../factory/lib/narrative-mode';
import { checkProposal } from '../../factory/lib/proposal';
import { all, audit, importLedger } from '../../factory/lib/db';
import { analyzeChannel, finance } from '../../factory/lib/analytics';
import { catalog } from '../../factory/lib/catalog';
import { readJson } from '../../factory/lib/validate';
import { loadControl, isPaused, setPaused } from '../../factory/lib/control';
import { loadLocalSecrets, secretSources, setLocalSecret, SECRET_NAMES, type SecretName } from '../../pipeline/lib/secrets';

loadLocalSecrets();

const PORT = Number(process.env.DASHBOARD_PORT ?? 4310);
const HOST = process.env.DASHBOARD_HOST ?? '127.0.0.1';
let TOKEN = process.env.DASHBOARD_TOKEN ?? '';
if (!TOKEN) {
  TOKEN = crypto.randomBytes(18).toString('base64url');
  console.log(`DASHBOARD_TOKEN no definido: token temporal de esta sesión → ${TOKEN}`);
}
if (TOKEN.length < 16) throw new Error('DASHBOARD_TOKEN debe tener al menos 16 caracteres.');
if (!process.env.DASHBOARD_TOKEN && !['127.0.0.1', 'localhost', '::1'].includes(process.env.DASHBOARD_HOST ?? '127.0.0.1')) throw new Error('Para abrir el panel a la red (DASHBOARD_HOST) define DASHBOARD_TOKEN.');

const STATIC = path.join(ROOT, 'dashboard', 'public');
const MEDIA_ROOTS = ['public/generated', 'entregas', 'productions', 'out/previews', 'public/fonts'].map((r) => path.join(ROOT, r));
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

// ---------------------------------------------------------------------------
// Cola de trabajos: una producción a la vez (el render usa toda la CPU)
// ---------------------------------------------------------------------------
interface Job { id: string; production: string; args: string[]; status: 'queued' | 'running' | 'done' | 'failed' | 'stopped' | 'cancelled'; queuedAt: string; startedAt?: string; finishedAt?: string; exitCode?: number | null; tail: string[]; stoppedBy?: string }
const children = new Map<string, ChildProcess>();
/** Termina el proceso del trabajo y todos sus hijos (Chrome de Remotion, FFmpeg). */
function killTree(child: ChildProcess) {
  if (!child.pid) return;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      child.kill('SIGTERM');
    }
  }
}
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
  if (isPaused()) return; // en pausa: la cola espera
  const job = jobs.find((j) => j.status === 'queued');
  if (!job) return;
  job.status = 'running';
  job.startedAt = new Date().toISOString();
  const child = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(ROOT, 'factory', 'cli.ts'), ...job.args], { cwd: ROOT, env: process.env, detached: process.platform !== 'win32', windowsHide: true });
  children.set(job.id, child);
  const onData = (b: Buffer) => {
    for (const l of b.toString().split('\n').filter((x) => x.trim() && !/^Memory reported|Detected differing memory amounts|docker run|lower amount of memory/.test(x))) job.tail.push(l);
    if (job.tail.length > 200) job.tail.splice(0, job.tail.length - 200);
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('close', (code) => {
    children.delete(job.id);
    job.status = job.stoppedBy ? 'stopped' : code === 0 ? 'done' : 'failed';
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
// Protección contra adivinar el token: 10 fallos en 15 min bloquean esa dirección 15 min.
const failures = new Map<string, number[]>();
const WINDOW = 15 * 60_000;
const noteFailure = (ip: string) => failures.set(ip, [...(failures.get(ip) ?? []).filter((t) => Date.now() - t < WINDOW), Date.now()]);
/**
 * Detrás de un proxy HTTPS propio (Caddy, `tailscale serve`) todas las conexiones llegan desde el proxy.
 * Con DASHBOARD_TRUST_PROXY=1 se usa la última IP de X-Forwarded-For (la que añadió ese proxy),
 * para que los intentos fallidos de un tercero no bloqueen a todos. Sin proxy delante, no lo actives.
 */
const TRUST_PROXY = process.env.DASHBOARD_TRUST_PROXY === '1';
function clientIp(req: http.IncomingMessage): string {
  const direct = req.socket.remoteAddress ?? '?';
  if (!TRUST_PROXY) return direct;
  const xff = String(req.headers['x-forwarded-for'] ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  return xff.at(-1) ?? direct;
}
const tooManyFailures = (ip: string) => (failures.get(ip) ?? []).filter((t) => Date.now() - t < WINDOW).length >= 10;
const safeEq = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const cookieToken = (req: http.IncomingMessage) => /(?:^|;\s*)cs_media=([^;]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '';
const MEDIA_SECRET = crypto.createHmac('sha256', TOKEN).update('media').digest('base64url');
const relp = (a: string) => path.relative(ROOT, a).split(path.sep).join('/');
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
/** Series del panel. Por defecto solo las activas: las archivadas no aparecen en producción, revisión ni selección. */
function seriesList(includeArchived = false) {
  const dir = path.join(ROOT, 'series');
  const archived = loadArchive().archived;
  return fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, 'series.json')) && (includeArchived || !archived[d])).map((d) => {
    const s = readJson<Record<string, unknown> & { cast: Record<string, { name: string; character?: string; voice: { voiceId: string; model?: string }; fx?: string }> }>(path.join(dir, d, 'series.json'));
    const eps = fs.existsSync(path.join(dir, d, 'episodes')) ? fs.readdirSync(path.join(dir, d, 'episodes')).filter((f) => f.endsWith('.json')) : [];
    const scripts = fs.existsSync(path.join(dir, d, 'scripts')) ? fs.readdirSync(path.join(dir, d, 'scripts')).filter((f) => f.endsWith('.json')) : [];
    return {
      id: d,
      archived: !!archived[d],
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
      narrative: (() => {
        const i = narrativeModeInfo(d);
        return { ...i, ...NARRATIVE_MODES[i.mode], status: interactiveStatus(d) };
      })(),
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

/** Producciones de series activas (las de series archivadas se conservan, pero no se listan). */
const activeProductions = () => listProductions().filter((p) => !isSeriesArchived(p.brief.series));
const activeIdeas = () => loadIdeas().filter((i) => !isSeriesArchived(i.series));

function overview() {
  importLedger();
  const prods = activeProductions();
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
  // Igual que finance(): el costo informado por la API cuando existe; si no, la estimación.
  const monthCredits = Number(all<{ c: number | null }>(`SELECT SUM(COALESCE(reported_credits, estimated_credits)) AS c FROM costs WHERE provider = 'elevenlabs' AND action = 'generate' AND at >= ?`, monthStart)[0]?.c ?? 0);
  for (const ch of loadChannels().filter((c) => c.status === 'active'))
    if (ch.budget.monthlyCredits > 0 && monthCredits > ch.budget.monthlyCredits * 0.8) alerts.push({ level: 'warn', text: `Consumo del mes al ${Math.round((monthCredits / ch.budget.monthlyCredits) * 100)} % del presupuesto de ${ch.name}.` });
  return {
    productions: { total: prods.length, rendered: prods.filter((p) => p.stages.render.status === 'done').length, pending: prods.filter((p) => p.stages.render.status !== 'done').length, ready: prods.filter((p) => p.status === 'ready').length, byStatus: Object.fromEntries(['active', 'waiting', 'failed', 'ready', 'published'].map((s) => [s, prods.filter((p) => p.status === s).length])) },
    delivered: fs.readdirSync(path.join(ROOT, 'entregas')).filter((f) => f.endsWith('.mp4')).length,
    publications: pubs,
    metrics: { rows: metrics, hasData: metrics.length > 0 },
    finance: fin,
    monthCredits: Math.round(monthCredits),
    writer: { model: loadWriterConfig().model, spentToday: Math.round(spentToday() * 10000) / 10000, maxUsdPerDay: loadWriterConfig().maxUsdPerDay, spentMonth: Math.round(spentMonth() * 10000) / 10000, maxUsdPerMonth: loadWriterConfig().maxUsdPerMonth },
    control: { ...loadControl(), running: jobs.filter((j) => j.status === 'running').length, queued: jobs.filter((j) => j.status === 'queued').length },
    schedule: { enabled: loadSchedule().enabled, perDay: loadSchedule().perDay, runAt: loadSchedule().runAt, scheduler: process.env.FACTORY_SCHEDULER === '1' },
    ideasPending: activeIdeas().filter((i) => i.status === 'pending').length,
    archivedSeries: Object.keys(loadArchive().archived).length,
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
    const epFile = seriesList(true).flatMap((s) => s.episodes).find((e) => e.id === ep)?.file;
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
  return { catalog: catalog(), series: seriesList(true), audio, videos, covers, storyboards };
}

function settings() {
  const envStatus = (name: string) => ({ name, set: !!process.env[name] });
  const channels = loadChannels();
  return {
    secrets: secretSources(),
    integrations: [
      { id: 'elevenlabs', name: 'ElevenLabs (voces, efectos, música)', env: [envStatus('ELEVENLABS_API_KEY')], status: process.env.ELEVENLABS_API_KEY ? 'configurada' : 'sin clave', note: 'Para leer el saldo real, la clave necesita el permiso user_read.' },
      { id: 'anthropic', name: 'Claude API (guionista automático)', env: [envStatus('ANTHROPIC_API_KEY')], status: process.env.ANTHROPIC_API_KEY ? 'configurada' : 'sin clave', note: `Modelo ${loadWriterConfig().model}; límite ${loadWriterConfig().maxUsdPerDay} USD/día (0 = no escribe). También sirve un perfil de \`ant auth login\`.` },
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
route('GET', '/api/productions', () => activeProductions().map((p) => ({ id: p.id, channel: p.brief.channel, series: p.brief.series, status: p.status, currentStage: p.currentStage, stages: STAGES.map((s) => p.stages[s].status), updatedAt: p.updatedAt, createdAt: p.createdAt, cover: p.files.cover ?? null })));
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
  const b = await body<{ what: 'presupuesto' | 'publicacion' | 'editorial'; credits?: number; confirm?: string; note?: string; by?: string }>(req);
  if (!['presupuesto', 'publicacion', 'editorial'].includes(b.what)) throw new HttpError(400, 'what: presupuesto | publicacion | editorial');
  if (b.confirm !== m[1]) throw new HttpError(400, 'Para confirmar, escribe el identificador exacto de la producción.');
  const by = String(b.by ?? '').trim().slice(0, 60) || 'panel';
  let st;
  try {
    st = approve(m[1], b.what, by, b.credits ? Number(b.credits) : undefined, b.note ? String(b.note).slice(0, 1000) : undefined);
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
  audit(by, `approve_${b.what}`, m[1], { credits: b.credits ?? null, note: b.note ?? null });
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
  refuseArchived(relp(abs).split('/')[1]);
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
  ready: activeProductions().filter((p) => p.stages.packages.status === 'done').map((p) => ({ id: p.id, channel: p.brief.channel, approved: !!p.approvals.publicacion, platforms: p.brief.platforms, status: p.status })),
}));
route('GET', '/api/analytics', (_r, _m, url) => ({ report: analyzeChannel(url.searchParams.get('channel') || undefined, (url.searchParams.get('window') as never) || '7d'), perProduction: all('SELECT p.production, m.platform, m.window, m.views, m.avg_watch_s, m.completion_rate, m.likes, m.comments, m.shares, m.saves FROM metrics m JOIN publications p ON p.id = m.publication ORDER BY p.production') }));
route('GET', '/api/finance', () => {
  importLedger();
  const ledger = readLedger();
  return { ...finance(), channels: loadChannels().map((c) => ({ id: c.id, name: c.name, status: c.status, budget: c.budget })), ledger: ledger.slice(-200).reverse(), reuseCount: ledger.filter((e) => e.action === 'reuse').length, pricing: loadPricing() };
});
route('GET', '/api/settings', () => settings());
route('GET', '/api/jobs', () => jobs.slice(-30).reverse());

// ---- Fábrica autónoma: ideas, lotes, calendario, guionista, revisión, continuidad
const requireConfirm = (got: unknown, want: string) => {
  if (got !== want) throw new HttpError(400, `Para confirmar, escribe exactamente: ${want}`);
};
const seriesOk = (s: string) => /^[a-z0-9-]+$/.test(s) && exists(`series/${s}/series.json`);
const writerView = (w: WriterConfig) => ({ model: w.model, structureModel: w.structureModel ?? null, effort: w.effort, maxUsdPerScript: w.maxUsdPerScript, maxUsdPerDay: w.maxUsdPerDay, maxUsdPerMonth: w.maxUsdPerMonth, spentToday: Math.round(spentToday() * 10000) / 10000, spentMonth: Math.round(spentMonth() * 10000) / 10000, models: Object.keys(w.pricesUsdPerMTok).filter((k) => !k.startsWith('_')), apiKeyInEnv: !!process.env.ANTHROPIC_API_KEY, prices: w.pricesUsdPerMTok[w.model] ?? null });

route('GET', '/api/ideas', () => activeIdeas().slice().reverse());
route('POST', '/api/ideas', async (req) => {
  const b = await body<{ series: string; idea: string; notes?: string; priority?: number; durationTarget?: number }>(req);
  const it = addIdea(String(b.series ?? ''), String(b.idea ?? ''), 'panel', { notes: b.notes ? String(b.notes).slice(0, 1000) : undefined, priority: b.priority ? Number(b.priority) : undefined, durationTarget: b.durationTarget ? Math.max(15, Math.min(180, Number(b.durationTarget))) : undefined });
  audit('panel', 'idea_add', it.id, { series: it.series });
  return it;
});
route('POST', '/api/ideas/:id/discard', (_r, m) => setIdeaStatus(m[1], 'discarded'));

route('GET', '/api/schedule', () => {
  const s = loadSchedule();
  return { schedule: s, problems: checkSchedule(s), plan: planBatch(s.perDay, s).map((p) => ({ series: p.idea.series, idea: p.idea.idea, id: p.idea.id })), creditsToday: Math.round(creditsToday()), creditsMonth: Math.round(creditsMonth()), writer: writerView(loadWriterConfig()), schedulerRunning: SCHEDULER, series: seriesList().map((x) => x.id), archivedInRotation: s.rotation.map((x) => x.series).filter((x) => isSeriesArchived(x)), channels: loadChannels().filter((c) => c.status === 'active').map((c) => ({ id: c.id, name: c.name, series: c.series })) };
});
route('PUT', '/api/schedule', async (req) => {
  const b = await body<{ schedule: ScheduleConfig; confirm?: string; by?: string }>(req);
  const cur = loadSchedule();
  const n = b.schedule;
  const next: ScheduleConfig = {
    ...cur,
    enabled: !!n.enabled,
    perDay: ([3, 5, 10] as const).includes(Number(n.perDay) as 3) ? (Number(n.perDay) as 3 | 5 | 10) : cur.perDay,
    runAt: String(n.runAt ?? cur.runAt),
    rotation: Array.isArray(n.rotation) ? n.rotation.map((r) => ({ series: String(r.series), channel: String(r.channel), weight: Math.max(0, Number(r.weight) || 0) })).filter((r) => r.weight > 0) : cur.rotation,
    platforms: Array.isArray(n.platforms) ? n.platforms.filter((p) => PLATFORMS.includes(p)) : cur.platforms,
    durationTarget: Math.max(15, Math.min(180, Number(n.durationTarget) || cur.durationTarget)),
    stopAfter: n.stopAfter === 'storyboard' ? 'storyboard' : 'packages',
    budget: { maxCreditsPerEpisode: Math.max(0, Number(n.budget?.maxCreditsPerEpisode) || 0), maxCreditsPerDay: Math.max(0, Number(n.budget?.maxCreditsPerDay) || 0), maxCreditsPerMonth: Math.max(0, Number(n.budget?.maxCreditsPerMonth) || 0), setBy: cur.budget.setBy },
  };
  const budgetChanged = next.budget.maxCreditsPerEpisode !== cur.budget.maxCreditsPerEpisode || next.budget.maxCreditsPerDay !== cur.budget.maxCreditsPerDay || next.budget.maxCreditsPerMonth !== cur.budget.maxCreditsPerMonth;
  if (budgetChanged) {
    requireConfirm(b.confirm, 'AUTORIZO GASTO');
    const by = String(b.by ?? '').trim();
    if (by.length < 2) throw new HttpError(400, 'Escribe tu nombre: queda registrado como quien autoriza el gasto automático.');
    next.budget.setBy = next.budget.maxCreditsPerEpisode > 0 || next.budget.maxCreditsPerDay > 0 || next.budget.maxCreditsPerMonth > 0 ? `${by} (panel, ${new Date().toISOString().slice(0, 10)})` : null;
  }
  const problems = checkSchedule(next);
  if (problems.length) throw new HttpError(400, problems.join('; '));
  fs.writeFileSync(path.join(ROOT, 'config', 'schedule.json'), JSON.stringify({ _doc: (cur as unknown as { _doc?: string })._doc, ...next }, null, 2) + '\n');
  audit('panel', 'schedule_update', 'schedule', { enabled: next.enabled, perDay: next.perDay, budget: next.budget });
  return next;
});
route('PUT', '/api/writer', async (req) => {
  const b = await body<{ maxUsdPerDay: number; maxUsdPerMonth: number; maxUsdPerScript: number; model?: string; structureModel?: string; confirm?: string; by?: string }>(req);
  const cur = loadWriterConfig();
  const validModel = (m?: string) => !!m && !m.startsWith('_') && !!cur.pricesUsdPerMTok[m];
  const next = { ...cur, maxUsdPerDay: Math.max(0, Math.min(100, Number(b.maxUsdPerDay) || 0)), maxUsdPerMonth: Math.max(0, Math.min(1000, Number(b.maxUsdPerMonth) || 0)), maxUsdPerScript: Math.max(0.05, Math.min(5, Number(b.maxUsdPerScript) || cur.maxUsdPerScript)), model: b.model && !b.model.startsWith('_') && cur.pricesUsdPerMTok[b.model] ? b.model : cur.model };
  // Modelo de la estructura: vacío = el mismo del guionista. Solo identificadores con tarifa.
  if (b.structureModel !== undefined) {
    if (b.structureModel === '' || b.structureModel === next.model) delete (next as { structureModel?: string }).structureModel;
    else if (validModel(b.structureModel)) next.structureModel = b.structureModel;
    else throw new HttpError(400, `Modelo sin tarifa en config/writer.json: ${b.structureModel}`);
  }
  if (next.maxUsdPerDay !== cur.maxUsdPerDay || next.maxUsdPerMonth !== cur.maxUsdPerMonth || next.model !== cur.model || next.maxUsdPerScript !== cur.maxUsdPerScript || next.structureModel !== cur.structureModel) {
    requireConfirm(b.confirm, 'AUTORIZO GASTO');
    if (String(b.by ?? '').trim().length < 2) throw new HttpError(400, 'Escribe tu nombre para registrar la autorización.');
  }
  fs.writeFileSync(path.join(ROOT, 'config', 'writer.json'), JSON.stringify(next, null, 2) + '\n');
  audit(String(b.by ?? 'panel'), 'writer_limits', 'writer', { maxUsdPerDay: next.maxUsdPerDay, maxUsdPerMonth: next.maxUsdPerMonth, maxUsdPerScript: next.maxUsdPerScript, model: next.model, structureModel: next.structureModel ?? null });
  return writerView(next);
});
route('PUT', '/api/secrets', async (req) => {
  const b = await body<{ name: string; value?: string; confirm?: string }>(req);
  if (!(SECRET_NAMES as readonly string[]).includes(String(b.name))) throw new HttpError(400, 'Clave no admitida.');
  requireConfirm(b.confirm, 'GUARDAR CLAVE');
  const value = String(b.value ?? '').trim();
  try { setLocalSecret(b.name as SecretName, value); } catch (e) { throw new HttpError(400, (e as Error).message); }
  audit('panel', value ? 'secret_set' : 'secret_delete', b.name, {}); // nunca el valor
  return { secrets: secretSources() };
});
route('POST', '/api/batch', async (req) => {
  const b = await body<{ count: number; dryRun?: boolean }>(req);
  const count = [3, 5, 10].includes(Number(b.count)) ? Number(b.count) : loadSchedule().perDay;
  if (b.dryRun) return { plan: planBatch(count).map((p) => ({ series: p.idea.series, idea: p.idea.idea })) };
  audit('panel', 'batch_run', 'lote', { count });
  return enqueue('lote', ['daily', '--count', String(count), '--by', 'panel']);
});
route('POST', '/api/write', async (req) => {
  const b = await body<{ series: string; idea: string; notes?: string; durationTarget?: number }>(req);
  if (!seriesOk(String(b.series))) throw new HttpError(400, 'Serie inexistente.');
  refuseArchived(String(b.series));
  if (String(b.idea ?? '').trim().length < 10) throw new HttpError(400, 'Describe la idea (mín. 10 caracteres).');
  const args = ['write', b.series, '--idea', String(b.idea).slice(0, 2000)];
  if (b.notes) args.push('--notes', String(b.notes).slice(0, 1000));
  if (b.durationTarget) args.push('--duration', String(Math.max(15, Math.min(180, Number(b.durationTarget)))));
  audit('panel', 'write', b.series, { idea: String(b.idea).slice(0, 200) });
  return enqueue(`guion-${b.series}`, args);
});
route('POST', '/api/productions/:id/reject', async (req, m) => {
  const b = await body<{ reason: string; confirm?: string }>(req);
  requireConfirm(b.confirm, m[1]);
  const st = reject(m[1], 'panel', String(b.reason ?? ''));
  if (st.brief.ideaId) setIdeaStatus(st.brief.ideaId, 'discarded');
  audit('panel', 'reject', m[1], { reason: b.reason });
  return st;
});
route('POST', '/api/productions/:id/revise', async (req, m) => {
  const b = await body<{ notes: string }>(req);
  loadState(m[1]);
  if (String(b.notes ?? '').trim().length < 5) throw new HttpError(400, 'Escribe las notas de corrección.');
  audit('panel', 'revise', m[1], { notes: String(b.notes).slice(0, 500) });
  return enqueue(m[1], ['revise', m[1], '--notes', String(b.notes).slice(0, 2000), '--by', 'panel']);
});
route('POST', '/api/productions/:id/published', async (req, m) => {
  const b = await body<{ platform: string; url: string }>(req);
  if (!PLATFORMS.includes(b.platform as never)) throw new HttpError(400, 'Plataforma inválida.');
  await markPublished(m[1], b.platform as never, String(b.url ?? ''), 'panel');
  return { ok: true };
});
route('GET', '/api/continuity/:id', (_r, m) => {
  if (!seriesOk(m[1])) throw new HttpError(404, 'Serie inexistente.');
  return { memory: buildContinuity(m[1], { write: false }), characters: allDataCharacters().filter((c) => c.series === m[1]) };
});
route('POST', '/api/continuity/:id/vote', async (req, m) => {
  const b = await body<{ episode: string; winner: string; tally?: string; note?: string; source?: string; by?: string }>(req);
  const source = b.source === 'editorial' ? 'editorial' : 'publico';
  try {
    const r = recordVote(m[1], { episode: String(b.episode), winner: String(b.winner), source, tally: b.tally ? String(b.tally).slice(0, 300) : undefined, note: b.note ? String(b.note).slice(0, 500) : undefined, by: String(b.by ?? '').trim().slice(0, 60) || 'panel' });
    audit('panel', source === 'editorial' ? 'decision_editorial' : 'vote', m[1], { episode: b.episode, winner: b.winner });
    return r;
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});

// ---- Estudio narrativo: guiones, crítico, correcciones, memoria y agentes
const SCRIPT_RE = /^series\/[a-z0-9-]+\/scripts\/[a-z0-9-]+\.script\.json$/;
/** Ruta de un guion. Con `write`, rechaza los de una serie archivada (solo se consultan). */
function scriptPath(p: unknown, write = false): string {
  const r = relp(path.resolve(ROOT, String(p ?? '')));
  if (!SCRIPT_RE.test(r) || !fs.existsSync(path.join(ROOT, r))) throw new HttpError(400, 'Guion no válido (series/<serie>/scripts/<id>.script.json).');
  if (write) refuseArchived(r.split('/')[1]);
  return r;
}
function refuseArchived(series: string) {
  if (isSeriesArchived(series)) throw new HttpError(409, `SERIE_ARCHIVADA: la serie ${series} está archivada. Restáurala en Series → Series archivadas antes de modificarla o producir.`);
}
const seriesDef = (id: string) => (exists(`series/${id}/series.json`) ? readJson<SeriesDef>(path.join(ROOT, 'series', id, 'series.json')) : null);
function productionOfScript(file: string) {
  return listProductions().find((p) => p.files.script === file && !p.rejected) ?? null;
}
function reviewOf(file: string, production?: string | null) {
  // La revisión dentro de una producción se guarda con ella; la suelta, junto a las críticas.
  if (production && fs.existsSync(reviewFile(file, production))) return loadReview(file, production);
  return loadReview(file);
}
function scriptsOf(series: string) {
  const dir = path.join(ROOT, 'series', series, 'scripts');
  if (!fs.existsSync(dir)) return [];
  const prods = listProductions();
  return fs.readdirSync(dir).filter((f) => f.endsWith('.script.json')).map((f) => {
    const file = `series/${series}/scripts/${f}`;
    const sc = readJson<ScriptDef>(path.join(dir, f));
    const prod = prods.find((p) => p.files.script === file && !p.rejected) ?? null;
    const last = critiqueForContent(sc, listVersions(file));
    const rv = reviewOf(file, prod?.id);
    return {
      file, id: sc.id, number: sc.number, title: sc.workingTitle, logline: sc.logline,
      production: prod ? { id: prod.id, status: prod.status, currentStage: prod.currentStage, review: prod.stages.review?.status ?? null, editorial: !!prod.approvals.editorial } : null,
      critique: last ? { total: last.total, verdict: last.verdict, at: last.at } : null,
      review: rv.runs.at(-1) ? { outcome: rv.runs.at(-1)!.outcome, at: rv.runs.at(-1)!.at } : null,
      versions: listVersions(file).length,
    };
  }).sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
}
const agentsView = (c: AgentsConfig = loadAgentsConfig()) => {
  const sp = agentSpend();
  return { config: c, labels: AGENT_LABELS, paid: PAID_AGENTS, models: Object.keys(loadPrices()).filter((k) => !k.startsWith('_')), spend: { today: sp.today, month: sp.month, totalToday: sp.totalToday, totalMonth: sp.totalMonth, rows: sp.rows.slice(0, 60) }, apiKeyInEnv: !!process.env.ANTHROPIC_API_KEY };
};

route('GET', '/api/series/:id/scripts', (_r, m) => {
  if (!seriesOk(m[1])) throw new HttpError(404, 'Serie inexistente.');
  return scriptsOf(m[1]);
});
route('GET', '/api/series/:id/memory', (_r, m) => {
  if (!seriesOk(m[1])) throw new HttpError(404, 'Serie inexistente.');
  return { memory: buildMemory(m[1]), keys: FACT_KEYS };
});
route('POST', '/api/series/:id/memory', async (req, m) => {
  if (!seriesOk(m[1])) throw new HttpError(404, 'Serie inexistente.');
  const b = await body<{ key: string; fact: Record<string, unknown>; by?: string }>(req);
  if (!(FACT_KEYS as readonly string[]).includes(String(b.key))) throw new HttpError(400, 'Tipo de hecho desconocido.');
  const by = String(b.by ?? '').trim();
  if (by.length < 2) throw new HttpError(400, 'Escribe tu nombre: los hechos manuales quedan firmados.');
  const fact = Object.fromEntries(Object.entries(b.fact ?? {}).filter(([, v]) => ['string', 'boolean', 'number'].includes(typeof v)).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 1000) : v]));
  if (!Object.values(fact).some((v) => typeof v === 'string' && v.trim().length >= 3)) throw new HttpError(400, 'Escribe el hecho (mín. 3 caracteres).');
  upsertManual(m[1], b.key as FactKey, { ...fact, by }, 'manual');
  audit(by, 'memory_add', m[1], { key: b.key, status: fact.status ?? 'canon' });
  return { memory: buildMemory(m[1]) };
});
route('GET', '/api/script-detail', (_r, _m, url) => {
  const file = scriptPath(url.searchParams.get('path'));
  const sc = readJson<ScriptDef>(path.join(ROOT, file));
  const ctx = buildCriticContext(sc);
  const prod = productionOfScript(file);
  return {
    file, script: sc, text: scriptForReview(sc, seriesDef(sc.series)),
    narrative: { mode: narrativeModeInfo(sc.series).mode, audience: audienceBasisProblem(sc.series, sc.number ?? 1, sc.audienceBasis) },
    rubric: RUBRIC, critiques: listCritiques(sc.series, sc.id), current: critiqueForContent(sc, listVersions(file)), review: reviewOf(file, prod?.id),
    outline: sc.outline ? { text: outlineForReview(sc.outline), data: sc.outline, checks: [...checkOutline(sc.outline, { series: sc.series }), ...scriptFollowsOutline(sc)], critiques: listStructureCritiques(sc.series, sc.id), rubric: STRUCTURE_RUBRIC } : null,
    deterministic: ctx.deterministic, repetition: ctx.repetition, previousIncluded: ctx.previousIncluded,
    versions: listVersions(file),
    production: prod ? { id: prod.id, status: prod.status, currentStage: prod.currentStage, stages: Object.fromEntries(STAGES.map((x) => [x, prod.stages[x].status])), approvals: prod.approvals, storyboard: prod.stages.storyboard.outputs ?? null } : null,
    agents: { critic: loadAgentsConfig().agents.critic.enabled, corrector: loadAgentsConfig().agents.corrector.enabled },
    genre: genreOf(sc.series).id, factual: needsFactual(sc), av: avReviewFile(file),
  };
});
/** Recupera una versión archivada del guion (p. ej. la mejor evaluada). Gratis: no llama a ninguna API. */
route('POST', '/api/script/restore', async (req) => {
  const b = await body<{ path: string; version: string; by: string }>(req);
  const file = scriptPath(b.path, true);
  const by = String(b.by ?? '').trim();
  if (by.length < 2) throw new HttpError(400, 'Escribe tu nombre.');
  const v = listVersions(file).find((x) => x.file === String(b.version ?? ''));
  if (!v) throw new HttpError(400, 'Esa versión no pertenece a este guion.');
  const base = path.basename(file, '.script.json');
  const prod = productionOfScript(file);
  const busy = jobs.some((j) => (j.status === 'queued' || j.status === 'running') && (j.production === `critica-${base}` || j.production === `revision-${base}` || (prod && j.production === prod.id)));
  if (busy) throw new HttpError(409, 'Hay un trabajo en marcha con este guion: espera a que termine.');
  try {
    const r = prod ? await restoreVersionInProduction(prod.id, v.file, by) : await restoreScriptVersion(file, v.file, by);
    audit(by, 'script_restore', file, { version: v.file, production: prod?.id ?? null });
    return { restored: r.restored, archivedCurrent: r.archivedCurrent, production: prod?.id ?? null };
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
/** Estructura narrativa guardada (antes de que exista el guion): ver y aprobar. Gratis. */
const structurePath = (raw: string | null | undefined, write = false) => {
  const p = String(raw ?? '').replace(/\\/g, '/');
  if (!/^data\/estructuras\/[a-z0-9-]+\/[a-z0-9-]+\.json$/.test(p) || !fs.existsSync(path.join(ROOT, p))) throw new HttpError(400, 'Estructura inexistente.');
  if (write) refuseArchived(p.split('/')[2]);
  return p;
};
route('GET', '/api/structure', (_r, _m, url) => {
  const file = structurePath(url.searchParams.get('path'));
  const st = loadStructure(path.join(ROOT, file))!;
  return { file, ...st, text: outlineForReview(st.outline), checks: checkOutline(st.outline, { series: st.series }), rubric: STRUCTURE_RUBRIC };
});
route('POST', '/api/structure/approve', async (req) => {
  const b = await body<{ path: string; by: string }>(req);
  const file = structurePath(b.path, true);
  try {
    const st = approveStructure(file, String(b.by ?? ''));
    audit(String(b.by), 'structure_approve', file, { total: st.critique?.total ?? null });
    return { ok: true };
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
route('POST', '/api/script/claim-verify', async (req) => {
  const b = await body<{ path: string; id: string; by: string; note?: string }>(req);
  const file = scriptPath(b.path, true);
  try {
    verifyClaim(file, String(b.id), String(b.by ?? ''), b.note ? String(b.note).slice(0, 300) : undefined);
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
  audit(String(b.by), 'claim_verify', file, { id: b.id });
  return { ok: true };
});
route('POST', '/api/ideas/check', async (req) => {
  const b = await body<{ series: string; idea: string }>(req);
  if (!seriesOk(String(b.series))) throw new HttpError(400, 'Serie inexistente.');
  return ideaSimilarity(String(b.series), String(b.idea ?? '').slice(0, 2000));
});
route('POST', '/api/productions/:id/allow-repeat', async (req, m) => {
  const b = await body<{ by: string }>(req);
  try {
    const st = allowRepeat(m[1], String(b.by ?? ''));
    audit(String(b.by), 'allow_repeat', m[1], {});
    return st;
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});

// ---- Director creativo: series y temporadas
route('GET', '/api/genres', () => ({ genres: Object.fromEntries(Object.entries(loadGenres().genres).map(([k, g]) => [k, g.label])), looks: catalog().looks, voices: Object.entries((JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'voices.json'), 'utf8')) as { voices: Record<string, { label: string }> }).voices).map(([id, v]) => ({ id, label: v.label })), channels: loadChannels().map((c) => ({ id: c.id, name: c.name, status: c.status })) }));
// ---- Archivo de series: ocultar del panel activo sin borrar nada, y restaurar
route('GET', '/api/series-archive', () => archivedSeriesView());
route('POST', '/api/series-archive/all', async (req) => {
  const b = await body<{ by: string; reason?: string; confirm?: string }>(req);
  requireConfirm(b.confirm, 'ARCHIVAR TODAS');
  try {
    const r = archiveAllSeries(String(b.by ?? ''), b.reason ? String(b.reason) : undefined);
    for (const e of r) audit(e.by, 'series_archive', e.series, { reason: e.reason ?? null, all: true });
    return { archived: r.map((e) => e.series) };
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
route('POST', '/api/series-archive/:id', async (req, m) => {
  const b = await body<{ by: string; reason?: string }>(req);
  try {
    const e = archiveSeries(m[1], String(b.by ?? ''), b.reason ? String(b.reason) : undefined);
    audit(e.by, 'series_archive', e.series, { reason: e.reason ?? null });
    return e;
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
route('POST', '/api/series-archive/:id/restore', async (req, m) => {
  const b = await body<{ by: string }>(req);
  try {
    const r = restoreSeries(m[1], String(b.by ?? ''));
    audit(String(b.by), 'series_restore', m[1], {});
    return r;
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
route('POST', '/api/series', async (req) => {
  const b = await body<NewSeries & { narrativeMode?: string }>(req);
  try {
    if (b.narrativeMode && !(String(b.narrativeMode) in NARRATIVE_MODES)) throw new Error('Modalidad narrativa desconocida.');
    const r = createSeries({ id: String(b.id ?? ''), title: String(b.title ?? ''), subtitle: b.subtitle ? String(b.subtitle) : undefined, look: String(b.look ?? ''), genre: String(b.genre ?? ''), channel: String(b.channel ?? ''), narratorVoice: String(b.narratorVoice ?? ''), by: String(b.by ?? '') });
    if (b.narrativeMode) setNarrativeMode(r.series, String(b.narrativeMode), String(b.by ?? ''));
    audit(String(b.by), 'series_create', r.series, { channel: b.channel, genre: b.genre, narrativeMode: b.narrativeMode ?? null });
    return r;
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
route('PUT', '/api/series/:id', async (req, m) => {
  const b = await body<{ title?: string; subtitle?: string; genre?: string; look?: string; by: string }>(req);
  try {
    const r = editSeriesIdentity(m[1], { title: b.title, subtitle: b.subtitle, genre: b.genre, look: b.look }, String(b.by ?? ''));
    audit(String(b.by), 'series_edit', m[1], { title: b.title, genre: b.genre, look: b.look });
    return r;
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
// ---- Modalidad narrativa y encuestas reales del público (series interactivas)
route('PUT', '/api/series/:id/mode', async (req, m) => {
  if (!seriesOk(m[1])) throw new HttpError(404, 'Serie inexistente.');
  const b = await body<{ mode: string; by: string }>(req);
  try {
    const before = narrativeModeInfo(m[1]).mode;
    const r = setNarrativeMode(m[1], String(b.mode ?? ''), String(b.by ?? ''));
    audit(String(b.by), 'narrative_mode', m[1], { from: before, to: r.mode });
    return { ...r, ...NARRATIVE_MODES[r.mode], status: interactiveStatus(m[1]) };
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
route('GET', '/api/series/:id/polls', (_r, m) => {
  if (!seriesOk(m[1])) throw new HttpError(404, 'Serie inexistente.');
  const mem = buildMemory(m[1]);
  const cont = buildContinuity(m[1], { write: false });
  const episodes = cont.episodes
    .filter((e) => e.decision)
    .map((e) => ({ id: e.id, number: e.number, title: e.title, decision: e.decision, vote: e.vote ?? null, status: mem.episodes.find((x) => x.id === e.id)?.status ?? 'draft' }));
  return { mode: narrativeModeInfo(m[1]), status: interactiveStatus(m[1]), polls: loadPolls(m[1]).map((p) => ({ ...p, totals: pollTotals(p.counts) })), episodes, platforms: POLL_PLATFORMS };
});
route('POST', '/api/series/:id/polls', async (req, m) => {
  if (!seriesOk(m[1])) throw new HttpError(404, 'Serie inexistente.');
  const b = await body<{ episode: string; platform: string; A: unknown; B: unknown; source: string; by: string }>(req);
  try {
    const p = recordPollCount(m[1], String(b.episode ?? ''), { platform: String(b.platform ?? ''), A: b.A, B: b.B, source: String(b.source ?? ''), by: String(b.by ?? '') });
    audit(String(b.by), 'poll_count', m[1], { episode: b.episode, platform: b.platform, A: b.A, B: b.B });
    return { poll: p, totals: pollTotals(p.counts), status: interactiveStatus(m[1]) };
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
route('POST', '/api/series/:id/polls/close', async (req, m) => {
  if (!seriesOk(m[1])) throw new HttpError(404, 'Serie inexistente.');
  const b = await body<{ episode: string; by: string }>(req);
  try {
    const r = closePoll(m[1], String(b.episode ?? ''), String(b.by ?? ''));
    audit(String(b.by), 'poll_close', m[1], { episode: b.episode, result: r.result, winner: r.vote?.winner ?? null });
    return { ...r, totals: pollTotals(r.poll.counts), status: interactiveStatus(m[1]) };
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
route('POST', '/api/series/:id/polls/reopen', async (req, m) => {
  if (!seriesOk(m[1])) throw new HttpError(404, 'Serie inexistente.');
  const b = await body<{ episode: string; by: string; reason: string }>(req);
  try {
    const p = reopenPoll(m[1], String(b.episode ?? ''), String(b.by ?? ''), String(b.reason ?? ''));
    audit(String(b.by), 'poll_reopen', m[1], { episode: b.episode, reason: b.reason });
    return { poll: p, status: interactiveStatus(m[1]) };
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
route('GET', '/api/series/:id/plans', (_r, m) => {
  if (!seriesOk(m[1])) throw new HttpError(404, 'Serie inexistente.');
  const mem = buildMemory(m[1]);
  const next = Math.max(0, ...mem.episodes.map((e) => e.number)) + 1;
  return {
    plans: listPlans(m[1]).map((p) => ({ plan: p, findings: checkSeasonPlan(p) })),
    next, directives: episodeDirectives(m[1], next).text, audience: audienceInsights(m[1]), genre: genreOf(m[1]),
    mysteries: mem.mysteries.filter((x) => x.status !== 'discarded'), decisions: mem.decisions,
    director: { enabled: loadAgentsConfig().agents.director.enabled },
  };
});
route('POST', '/api/series/:id/plans/draft', async (req, m) => {
  if (!seriesOk(m[1])) throw new HttpError(404, 'Serie inexistente.');
  const b = await body<{ season: number; episodes: number; idea?: string; by: string }>(req);
  const by = String(b.by ?? '').trim();
  if (by.length < 2) throw new HttpError(400, 'Escribe tu nombre.');
  const season = Math.max(1, Math.min(20, Math.round(Number(b.season) || 1)));
  const episodes = Math.max(2, Math.min(20, Math.round(Number(b.episodes) || 6)));
  audit(by, 'plan_draft', m[1], { season, episodes });
  return enqueue(`plan-${m[1]}`, ['plan', 'draft', m[1], '--season', String(season), '--episodes', String(episodes), '--by', by, ...(b.idea ? ['--idea', String(b.idea).slice(0, 1000)] : [])]);
});
route('PUT', '/api/series/:id/plans/:season', async (req) => {
  const mm = new URL(req.url ?? '', 'http://x').pathname.match(/^\/api\/series\/([a-z0-9-]+)\/plans\/(\d+)$/)!;
  const [series, season] = [mm[1], Number(mm[2])];
  if (!seriesOk(series)) throw new HttpError(404, 'Serie inexistente.');
  const b = await body<{ plan: Record<string, unknown>; by: string }>(req);
  const by = String(b.by ?? '').trim();
  if (by.length < 2) throw new HttpError(400, 'Escribe tu nombre.');
  const p = normalizePlan(b.plan ?? {}, series, season, 'manual');
  p.createdBy = by;
  savePlan(p);
  audit(by, 'plan_save', series, { season });
  return { plan: p, findings: checkSeasonPlan(p) };
});
route('POST', '/api/series/:id/plans/:season/approve', async (req) => {
  const mm = new URL(req.url ?? '', 'http://x').pathname.match(/^\/api\/series\/([a-z0-9-]+)\/plans\/(\d+)\/approve$/)!;
  const b = await body<{ by: string; note?: string; confirm?: string }>(req);
  try {
    const p = approvePlan(mm[1], Number(mm[2]), String(b.by ?? ''), b.note ? String(b.note) : undefined);
    audit(String(b.by), 'plan_approve', mm[1], { season: mm[2] });
    return p;
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
});
route('POST', '/api/script/critique', async (req) => {
  const b = await body<{ path: string; force?: boolean }>(req);
  const file = scriptPath(b.path, true);
  const id = path.basename(file, '.script.json');
  audit('panel', 'critique', file, { force: !!b.force });
  return enqueue(`critica-${id}`, ['critique', file, ...(b.force ? ['--force'] : [])]);
});
route('POST', '/api/script/review', async (req) => {
  const b = await body<{ path: string }>(req);
  const file = scriptPath(b.path, true);
  const prod = productionOfScript(file);
  audit('panel', 'review', file, { production: prod?.id ?? null });
  // Con el audio ya hecho (o el episodio aprobado), el guion NO se reescribe: solo se evalúa.
  if (prod && (prod.stages.audio.status === 'done' || prod.approvals.publicacion)) return enqueue(`revision-${path.basename(file, '.script.json')}`, ['review', file, '--no-correct']);
  // Dentro de una producción, la revisión es su etapa «review» (reinicia lo posterior si el guion cambia).
  if (prod) return enqueue(prod.id, ['run', prod.id, '--from', 'review', '--until', 'review', '--force']);
  return enqueue(`revision-${path.basename(file, '.script.json')}`, ['review', file]);
});
/** «Producir video»: reutiliza el guion existente (sin volver a escribirlo ni cobrar por ello). */
route('POST', '/api/script/produce', async (req) => {
  const b = await body<{ path: string; by?: string }>(req);
  const file = scriptPath(b.path, true);
  let r;
  try {
    r = productionForScript(file, String(b.by ?? '').trim().slice(0, 60) || 'panel');
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
  audit('panel', 'produce_script', r.st.id, { script: file, created: r.created });
  const busy = jobs.some((j) => j.production === r.st.id && (j.status === 'queued' || j.status === 'running'));
  // Una producción ya existente solo se continúa si está detenida en una etapa pendiente (no se relanza lo terminado).
  const cur = r.st.currentStage ? r.st.stages[r.st.currentStage].status : null;
  const job = busy || (!r.created && cur !== 'pending') ? null : enqueue(r.st.id, ['run', r.st.id]);
  return { id: r.st.id, created: r.created, job };
});
route('GET', '/api/agents', () => agentsView());
route('PUT', '/api/agents', async (req) => {
  const b = await body<{ config: AgentsConfig; by?: string; confirm?: string }>(req);
  const cur = loadAgentsConfig();
  const n = b.config ?? ({} as AgentsConfig);
  const next: AgentsConfig = structuredClone(cur);
  for (const a of PAID_AGENTS) {
    const x = n.agents?.[a];
    if (!x) continue;
    next.agents[a] = { ...cur.agents[a], enabled: !!x.enabled, model: String(x.model ?? cur.agents[a].model), effort: (['low', 'medium', 'high', 'xhigh', 'max'] as const).includes(x.effort) ? x.effort : cur.agents[a].effort, maxUsdPerCall: Number(x.maxUsdPerCall) || cur.agents[a].maxUsdPerCall, maxTokens: Number(x.maxTokens) || cur.agents[a].maxTokens };
    if (a === 'corrector' && x.modelComplex !== undefined) {
      if (x.modelComplex && x.modelComplex !== next.agents[a].model) next.agents[a].modelComplex = String(x.modelComplex);
      else delete next.agents[a].modelComplex;
    }
  }
  if (n.shared) next.shared = { ...cur.shared, maxUsdPerDay: Math.max(0, Number(n.shared.maxUsdPerDay) || 0), maxUsdPerMonth: Math.max(0, Number(n.shared.maxUsdPerMonth) || 0) };
  if (n.review) {
    next.review = { ...cur.review, minScore: Math.round(Number(n.review.minScore) || cur.review.minScore), maxCorrectionCycles: Math.round(Number(n.review.maxCorrectionCycles ?? cur.review.maxCorrectionCycles)) };
    // Solo se escriben si cambian respecto del valor efectivo (así guardar sin tocar nada no altera el archivo).
    const sm = Math.round(Number(n.review.structureMinScore));
    if (n.review.structureMinScore !== undefined && sm !== (cur.review.structureMinScore ?? 80)) next.review.structureMinScore = sm;
    const sc = Math.round(Number(n.review.maxStructureCycles));
    if (n.review.maxStructureCycles !== undefined && sc !== (cur.review.maxStructureCycles ?? 1)) next.review.maxStructureCycles = sc;
  }
  const errs = checkAgentsConfig(next, loadPrices());
  if (errs.length) throw new HttpError(400, errs.join('; '));
  if (JSON.stringify(next) !== JSON.stringify(cur)) {
    // Cualquier cambio puede gastar (activar, subir topes, más ciclos, otro modelo): firma y confirmación.
    requireConfirm(b.confirm, 'AUTORIZO GASTO');
    const by = String(b.by ?? '').trim();
    if (by.length < 2) throw new HttpError(400, 'Escribe tu nombre para registrar la autorización.');
    next.shared.setBy = next.shared.maxUsdPerDay > 0 || next.shared.maxUsdPerMonth > 0 ? `${by} (panel, ${new Date().toISOString().slice(0, 10)})` : null;
    saveAgentsConfig(next);
    audit(by, 'agents_update', 'agents', { agents: Object.fromEntries(PAID_AGENTS.map((a) => [a, { enabled: next.agents[a].enabled, model: next.agents[a].model, modelComplex: next.agents[a].modelComplex ?? null, maxUsdPerCall: next.agents[a].maxUsdPerCall }])), shared: next.shared, review: next.review });
  }
  return agentsView(next);
});

// ---- Control: iniciar / pausar / detener
route('GET', '/api/control', () => ({ ...loadControl(), jobs: jobs.slice(-30).reverse() }));
route('POST', '/api/control/pause', async (req) => {
  const b = await body<{ reason?: string }>(req);
  audit('panel', 'factory_pause', 'control', { reason: b.reason ?? null });
  return setPaused(true, 'panel', b.reason ? String(b.reason).slice(0, 200) : undefined);
});
route('POST', '/api/control/resume', async () => {
  audit('panel', 'factory_resume', 'control', {});
  const st = setPaused(false, 'panel');
  pump();
  return st;
});
/** Encola la continuación de todas las producciones detenidas que no esperan a una persona. */
route('POST', '/api/control/start', async () => {
  if (isPaused()) throw new HttpError(409, 'La fábrica está en pausa: reanúdala primero.');
  const busy = new Set(jobs.filter((j) => j.status === 'queued' || j.status === 'running').map((j) => j.production));
  const started: string[] = [];
  for (const p of listProductions()) {
    if (p.rejected || busy.has(p.id) || !p.currentStage) continue;
    const s = p.stages[p.currentStage].status;
    if (s === 'pending' || s === 'running') {
      enqueue(p.id, ['run', p.id]);
      started.push(p.id);
    }
  }
  audit('panel', 'factory_start', 'control', { started });
  return { started };
});
route('POST', '/api/jobs/:id/stop', async (req, m) => {
  const b = await body<{ confirm?: string }>(req);
  const job = jobs.find((j) => j.id === m[1]);
  if (!job) throw new HttpError(404, 'Trabajo inexistente.');
  if (job.status === 'queued') {
    job.status = 'cancelled';
    job.finishedAt = new Date().toISOString();
    audit('panel', 'job_cancel', job.production, { job: job.id });
    return job;
  }
  if (job.status !== 'running') throw new HttpError(409, 'Ese trabajo ya terminó.');
  requireConfirm(b.confirm, 'DETENER');
  job.stoppedBy = 'panel';
  job.tail.push('■ Detenido desde el panel. La etapa interrumpida se repetirá al continuar (el audio ya generado queda en caché).');
  const child = children.get(job.id);
  if (child) killTree(child);
  audit('panel', 'job_stop', job.production, { job: job.id });
  return job;
});

// Programador interno opcional: FACTORY_SCHEDULER=1 lanza el lote diario a la hora de config/schedule.json.
const SCHEDULER = process.env.FACTORY_SCHEDULER === '1';
if (SCHEDULER)
  setInterval(() => {
    try {
      if (!isPaused() && dueNow()) enqueue('lote', ['daily', '--by', 'programador']);
    } catch (e) {
      console.error('Programador:', (e as Error).message);
    }
  }, 60_000).unref();

// ---------------------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const ip = clientIp(req);
    if (req.method === 'POST' && url.pathname === '/api/login') {
      if (tooManyFailures(ip)) throw new HttpError(429, 'Demasiados intentos fallidos. Espera 15 minutos.');
      const b = await body<{ token: string }>(req);
      if (!safeEq(String(b.token ?? ''), TOKEN)) {
        noteFailure(ip);
        throw new HttpError(401, 'Token incorrecto.');
      }
      failures.delete(ip);
      const secure = TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      res.setHeader('Set-Cookie', `cs_media=${MEDIA_SECRET}; HttpOnly; SameSite=Strict; Path=/media${secure}`);
      return send(res, 200, { ok: true });
    }
    if (url.pathname.startsWith('/api/')) {
      const auth = req.headers.authorization ?? '';
      if (tooManyFailures(ip)) throw new HttpError(429, 'Demasiados intentos fallidos. Espera 15 minutos.');
      if (!safeEq(auth.replace(/^Bearer /, ''), TOKEN)) {
        noteFailure(ip);
        throw new HttpError(401, 'Inicia sesión con el token del panel.');
      }
      for (const [method, re, h] of routes) {
        const m = url.pathname.match(re);
        if (m && method === req.method) {
          if (m[1] && !idOk(m[1])) throw new HttpError(400, 'Identificador inválido.');
          // Una serie archivada solo se consulta o se restaura: ningún cambio ni gasto desde el panel.
          if (req.method !== 'GET') {
            const sid = /^\/api\/(?:series|continuity)\/([a-z0-9-]+)/.exec(url.pathname)?.[1];
            if (sid) refuseArchived(sid);
            const pid = /^\/api\/productions\/([a-z0-9-]+)\//.exec(url.pathname)?.[1];
            if (pid && exists(`productions/${pid}/state.json`)) refuseArchived(loadState(pid).brief.series);
          }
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
    const status = e instanceof HttpError ? e.status : /^SERIE_ARCHIVADA/.test((e as Error).message ?? '') ? 409 : 500;
    if (status === 500) console.error(e);
    send(res, status, { error: (e as Error).message });
  }
});

server.listen(PORT, HOST, () => console.log(`Panel de Cartoon Studio en http://${HOST}:${PORT}`));
