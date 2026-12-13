/**
 * Diagnóstico de la instalación (factory doctor). No gasta créditos.
 *
 * Comprueba herramientas, dependencias, medios del piloto, claves (solo si existen, nunca su valor),
 * configuración de gasto, base de datos, espacio en disco y, con --online, que las claves funcionen
 * contra endpoints gratuitos de las APIs (listar modelos).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { EnvHttpProxyAgent, fetch as ufetch } from 'undici';
import { ROOT } from '../../pipeline/lib/project';
import { loadWriterConfig } from './writer';
import { checkSchedule, loadSchedule } from './batch';
import { loadControl } from './control';

export type Level = 'ok' | 'warn' | 'fail';
export interface Check {
  area: string;
  label: string;
  level: Level;
  detail: string;
}

const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim();

function tool(area: string, label: string, cmd: string, args: string[], pick: (out: string) => string, required: boolean): Check {
  try {
    return { area, label, level: 'ok', detail: pick(run(cmd, args)) };
  } catch {
    return { area, label, level: required ? 'fail' : 'warn', detail: `No se encontró «${cmd}» en el PATH.` };
  }
}

async function probe(url: string, headers: Record<string, string>): Promise<{ status: number; ok: boolean } | { error: string }> {
  try {
    // Respeta HTTPS_PROXY/NO_PROXY si existen (redes corporativas, contenedores).
    const r = await ufetch(url, { headers, signal: AbortSignal.timeout(15_000), dispatcher: new EnvHttpProxyAgent() });
    return { status: r.status, ok: r.ok };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function doctor(opts: { online?: boolean; panelUrl?: string } = {}): Promise<Check[]> {
  const c: Check[] = [];
  const add = (area: string, label: string, level: Level, detail: string) => c.push({ area, label, level, detail });

  // --- herramientas
  const [maj, min] = process.versions.node.split('.').map(Number);
  add('Sistema', 'Node.js', maj > 22 || (maj === 22 && min >= 13) ? 'ok' : 'fail', `v${process.versions.node} (mínimo 22.13 por node:sqlite)`);
  add('Sistema', 'Sistema operativo', 'ok', `${os.type()} ${os.release()} · ${os.cpus().length} CPU · ${Math.round(os.totalmem() / 2 ** 30)} GB RAM`);
  c.push(tool('Sistema', 'FFmpeg', 'ffmpeg', ['-hide_banner', '-version'], (o) => o.split('\n')[0], true));
  c.push(tool('Sistema', 'FFprobe', 'ffprobe', ['-hide_banner', '-version'], (o) => o.split('\n')[0], true));
  c.push(tool('Sistema', 'Git', 'git', ['--version'], (o) => o, false));
  c.push(tool('Sistema', 'Git LFS', 'git', ['lfs', 'version'], (o) => o.split(' (')[0], false));

  // --- dependencias y medios
  const nm = (p: string) => fs.existsSync(path.join(ROOT, 'node_modules', p));
  add('Proyecto', 'Dependencias npm', nm('remotion') && nm('@remotion/renderer') && nm('@anthropic-ai/sdk') && nm('tsx') ? 'ok' : 'fail', nm('remotion') ? 'instaladas' : 'faltan: ejecuta npm ci');
  const remotionDir = path.join(ROOT, 'node_modules', '.remotion');
  const hasBrowser = (fs.existsSync(remotionDir) && fs.readdirSync(remotionDir).some((d) => /chrome|headless/i.test(d))) || !!process.env.REMOTION_BROWSER || fs.existsSync('/opt/pw-browsers');
  add('Proyecto', 'Navegador de render (Remotion)', hasBrowser ? 'ok' : 'warn', hasBrowser ? 'presente' : 'se descargará en el primer render (o ejecuta: npx remotion browser ensure)');
  const pilot = path.join(ROOT, 'entregas', 'tres-diecisiete-ep01-la-mirilla.mp4');
  const pilotSize = fs.existsSync(pilot) ? fs.statSync(pilot).size : 0;
  add('Proyecto', 'Video del piloto (Git LFS)', pilotSize > 1_000_000 ? 'ok' : 'warn', pilotSize > 1_000_000 ? `${(pilotSize / 1e6).toFixed(1)} MB` : 'es un puntero de LFS o falta: ejecuta git lfs pull');
  const eps = ['dona-tere-ep01', 'voz-tumba-ep01', 'tres-diecisiete-ep01'].filter((e) => fs.existsSync(path.join(ROOT, 'public', 'generated', e, 'manifest.json')));
  add('Proyecto', 'Audio en caché de los episodios', eps.length === 3 ? 'ok' : 'warn', `${eps.length}/3 episodios (${eps.join(', ') || 'ninguno'}); sin caché, re-renderizar costaría créditos`);

  // --- claves (solo presencia)
  const key = (name: string, required: boolean, why: string) => {
    const v = process.env[name];
    add('Claves', name, v ? 'ok' : required ? 'fail' : 'warn', v ? `definida (${v.length} caracteres)` : `no definida: ${why}`);
  };
  key('ELEVENLABS_API_KEY', false, 'no se podrá generar audio nuevo (el audio en caché sí funciona)');
  key('ANTHROPIC_API_KEY', false, 'el guionista automático no podrá escribir (también sirve un perfil de `ant auth login`)');
  const tok = process.env.DASHBOARD_TOKEN ?? '';
  add('Claves', 'DASHBOARD_TOKEN', tok.length >= 16 ? 'ok' : 'warn', tok.length >= 16 ? `definida (${tok.length} caracteres)` : 'no definida o corta: el panel creará un token temporal en cada arranque');

  // --- gasto
  const w = loadWriterConfig();
  add('Gasto', 'Guionista', 'ok', `modelo ${w.model}; límites ${w.maxUsdPerDay} USD/día, ${w.maxUsdPerMonth} USD/mes, ${w.maxUsdPerScript} USD/guion${w.maxUsdPerDay <= 0 || w.maxUsdPerMonth <= 0 ? ' (apagado: no gasta)' : ''}`);
  const s = loadSchedule();
  const sp = checkSchedule(s);
  add('Gasto', 'Lotes y audio automático', sp.length ? 'fail' : 'ok', sp.length ? sp.join('; ') : `calendario ${s.enabled ? `activado (${s.perDay}/día a las ${s.runAt})` : 'desactivado'}; audio automático ${s.budget.maxCreditsPerEpisode}/ep, ${s.budget.maxCreditsPerDay}/día, ${s.budget.maxCreditsPerMonth}/mes${s.budget.maxCreditsPerEpisode === 0 ? ' (cada episodio pide aprobación)' : ''}`);
  add('Gasto', 'Modo sin gasto', process.env.FACTORY_OFFLINE ? 'warn' : 'ok', process.env.FACTORY_OFFLINE ? 'FACTORY_OFFLINE activo: ninguna llamada de pago' : 'desactivado');
  const ctl = loadControl();
  add('Gasto', 'Estado de la fábrica', ctl.paused ? 'warn' : 'ok', ctl.paused ? `en pausa (${ctl.by ?? '?'}, ${ctl.at ?? ''})` : 'en marcha');

  // --- datos
  try {
    const { getDb } = await import('./db');
    const n = (getDb().prepare('SELECT COUNT(*) AS n FROM productions').get() as { n: number }).n;
    add('Datos', 'Base de datos', 'ok', `data/factory.db · ${n} producción(es)`);
  } catch (e) {
    add('Datos', 'Base de datos', 'fail', (e as Error).message);
  }
  try {
    const probeFile = path.join(ROOT, 'data', `.escritura-${process.pid}`);
    fs.writeFileSync(probeFile, 'ok');
    fs.unlinkSync(probeFile);
    const st = fs.statfsSync(ROOT);
    const freeGb = (st.bavail * st.bsize) / 2 ** 30;
    add('Datos', 'Espacio en disco', freeGb > 10 ? 'ok' : freeGb > 3 ? 'warn' : 'fail', `${freeGb.toFixed(1)} GB libres (cada minuto de video final ocupa ~25 MB; el trabajo intermedio, varios cientos)`);
  } catch (e) {
    add('Datos', 'Carpeta data/ escribible', 'fail', (e as Error).message);
  }

  // --- panel
  if (opts.panelUrl) {
    const r = await probe(opts.panelUrl, {});
    add('Panel', `Panel en ${opts.panelUrl}`, 'status' in r && r.ok ? 'ok' : 'fail', 'status' in r ? `HTTP ${r.status}` : r.error);
    const api = await probe(opts.panelUrl.replace(/\/$/, '') + '/api/overview', {});
    add('Panel', 'La API exige autenticación', 'status' in api && api.status === 401 ? 'ok' : 'fail', 'status' in api ? `sin token → HTTP ${api.status}` : api.error);
  }

  // --- APIs (endpoints gratuitos)
  if (opts.online) {
    if (process.env.ANTHROPIC_API_KEY) {
      const r = await probe('https://api.anthropic.com/v1/models?limit=1', { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' });
      add('APIs', 'Anthropic (listar modelos, gratis)', 'status' in r && r.ok ? 'ok' : 'fail', 'status' in r ? `HTTP ${r.status}${r.status === 401 ? ': clave inválida' : ''}` : r.error);
    } else add('APIs', 'Anthropic', 'warn', 'sin clave: no se prueba');
    if (process.env.ELEVENLABS_API_KEY) {
      const r = await probe('https://api.elevenlabs.io/v1/models', { 'xi-api-key': process.env.ELEVENLABS_API_KEY });
      add('APIs', 'ElevenLabs (listar modelos, gratis)', 'status' in r && r.ok ? 'ok' : 'status' in r && r.status === 401 ? 'warn' : 'fail', 'status' in r ? `HTTP ${r.status}${r.status === 401 ? ': clave inválida o sin el permiso «models_read» (la generación puede funcionar igual)' : ''}` : r.error);
    } else add('APIs', 'ElevenLabs', 'warn', 'sin clave: no se prueba');
  }
  return c;
}

export function formatDoctor(c: Check[]): string {
  const icon = { ok: '✓', warn: '!', fail: '✖' };
  const lines: string[] = [];
  let area = '';
  for (const x of c) {
    if (x.area !== area) lines.push(`\n${(area = x.area).toUpperCase()}`);
    lines.push(`  ${icon[x.level]} ${x.label}: ${x.detail}`);
  }
  const fails = c.filter((x) => x.level === 'fail').length;
  const warns = c.filter((x) => x.level === 'warn').length;
  lines.push(`\n${fails ? `✖ ${fails} problema(s) que impiden trabajar` : '✓ Sin problemas bloqueantes'} · ${warns} aviso(s).`);
  return lines.join('\n');
}
