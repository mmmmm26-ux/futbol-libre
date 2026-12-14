import './helpers/archivo-aislado';
/**
 * Prueba de interfaz móvil del panel (tamaño iPhone 13), sin red ni gasto.
 * Usa el Playwright instalado en el sistema si existe; si no, la prueba se omite (no añadimos dependencias).
 * Solo lee: no crea producciones ni cambia configuración (comprueba que un cambio sin «AUTORIZO GASTO» se rechaza).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { createRequire } from 'node:module';
import { spawn, type ChildProcess } from 'node:child_process';
import { after, before, test } from 'node:test';
import { ROOT } from '../pipeline/lib/project';

/* eslint-disable @typescript-eslint/no-explicit-any */
// Tipado mínimo: Playwright no es dependencia del proyecto.
type PW = { chromium: { launch: () => Promise<any> }; devices: Record<string, any> };
let pw: PW | null = null;
try {
  pw = createRequire(import.meta.url)('playwright') as PW;
} catch {
  pw = null;
}

const TOKEN = 'prueba-panel-movil-' + process.pid;
let port = 0;
let server: ChildProcess | null = null;
const agentsBefore = fs.readFileSync(path.join(ROOT, 'config', 'agents.json'), 'utf8');

const freePort = () =>
  new Promise<number>((res) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const p = (s.address() as net.AddressInfo).port;
      s.close(() => res(p));
    });
  });

before(async () => {
  if (!pw) return;
  port = await freePort();
  server = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(ROOT, 'dashboard', 'server', 'server.ts')], {
    cwd: ROOT,
    env: { ...process.env, DASHBOARD_PORT: String(port), DASHBOARD_TOKEN: TOKEN, FACTORY_OFFLINE: '1', FACTORY_SCHEDULER: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise<void>((res, rej) => {
    const t = setTimeout(() => rej(new Error('El panel no arrancó en 30 s')), 30_000);
    server!.stdout!.on('data', (b: Buffer) => b.toString().includes('Panel de Cartoon Studio') && (clearTimeout(t), res()));
    server!.on('exit', (c) => rej(new Error(`El panel terminó (${c})`)));
  });
});

after(() => {
  server?.kill();
  assert.equal(fs.readFileSync(path.join(ROOT, 'config', 'agents.json'), 'utf8'), agentsBefore, 'la prueba no cambió config/agents.json');
});

test('panel móvil: guiones, evaluación, memoria y agentes sin errores ni desbordes', { skip: pw ? false : 'Playwright no está instalado en este equipo' }, async () => {
  const browser = await pw!.chromium.launch();
  const ctx = await browser.newContext({ ...pw!.devices['iPhone 13'] });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(e.message));
  page.on('console', (m: any) => m.type() === 'error' && !/status of 40[01]|favicon/.test(m.text()) && errors.push(m.text()));
  const base = `http://127.0.0.1:${port}/`;
  const noOverflow = async (where: string) => {
    const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(sw <= iw + 1, `${where}: desborde horizontal (${sw} > ${iw})`);
  };
  try {
    await page.goto(base);
    await page.fill('#tok', TOKEN);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#nav:not([hidden])');

    await page.goto(base + '#/series/tres-diecisiete');
    await page.waitForSelector('text=Guiones');
    await page.waitForSelector('text=La mirilla');
    // 3:17 es una serie interactiva: modalidad, estado y encuestas (el capítulo 1 aún no tiene URL registrada).
    await page.waitForSelector('#mode-card >> text=Serie interactiva');
    assert.match((await page.textContent('#istate')) ?? '', /Esperando publicación/);
    await page.waitForSelector('text=Encuestas del público');
    await page.waitForSelector('text=Primero publica el capítulo');
    assert.equal(await page.locator('.f-vote').count(), 0, 'sin formulario de decisión editorial en una serie interactiva');
    await noOverflow('serie');

    await page.goto(base + '#/guion/tres-diecisiete/ep01-la-mirilla');
    await page.waitForSelector('text=Comprobaciones automáticas');
    assert.ok(await page.isVisible('text=identidad_ambigua'), 'muestra la identidad ambigua del caso 3:17');
    await page.waitForSelector('text=Director audiovisual');
    await page.waitForSelector('text=Guion completo');
    await page.waitForSelector('text=1 · Estructura');
    assert.ok(await page.isVisible('text=guion anterior a la V1.0'), 'el piloto no tiene estructura y no se le exige');
    await noOverflow('guion');

    // Guion con estructura narrativa (serie temporal, se borra al terminar).
    const tmp = `zz-panel-${process.pid}`;
    const sdir = path.join(ROOT, 'series', tmp);
    fs.mkdirSync(path.join(sdir, 'scripts'), { recursive: true });
    try {
      fs.writeFileSync(path.join(sdir, 'series.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(ROOT, 'series/tres-diecisiete/series.json'), 'utf8')), id: tmp }));
      const sc = JSON.parse(fs.readFileSync(path.join(ROOT, 'series/tres-diecisiete/scripts/ep01-la-mirilla.script.json'), 'utf8'));
      sc.series = tmp;
      sc.outline = {
        premise: 'Lucía quiere dormir; algo con su cara quiere entrar.', conflict: 'Abrir o no.',
        characters: [{ id: 'lucia', motivation: 'proteger su casa' }], rules: [],
        beats: [{ id: 'b1', event: 'Tocan la puerta.' }, { id: 'b2', event: 'Ve su cara.', causes: ['b1'] }, { id: 'b3', event: 'Golpes en el dormitorio.', causes: ['b9'] }],
        clues: [], reveals: [], knowledge: [], resolution: { text: 'Debe elegir.', causes: ['b3'] },
      };
      fs.writeFileSync(path.join(sdir, 'scripts', 'ep01-con-estructura.script.json'), JSON.stringify(sc));
      await page.goto(base + `#/guion/${tmp}/ep01-con-estructura`);
      await page.waitForSelector('text=Comprobaciones de lógica (gratis)');
      assert.ok(await page.isVisible('text=causa_inexistente'), 'muestra la contradicción causal de la estructura');
      assert.ok(await page.isVisible('.step.failed'), 'la etapa de estructura aparece fallida');
      await noOverflow('estructura');
    } finally {
      fs.rmSync(sdir, { recursive: true, force: true });
    }

    await page.goto(base + '#/series/tres-diecisiete/temporada');
    await page.waitForSelector('text=Director creativo');
    await page.waitForSelector('text=Qué debe aportar el episodio');
    assert.ok(await page.isDisabled('#b-draft'), 'con el director desactivado no se puede pedir borrador pagado');
    await noOverflow('temporada');

    await page.goto(base + '#/series');
    await page.click('#new-series summary');
    await page.waitForSelector('#f-ns');
    await page.fill('#f-ns input[name=id]', 'tres-diecisiete');
    await page.fill('#f-ns input[name=title]', 'Duplicada');
    await page.fill('#f-ns input[name=by]', 'Prueba');
    await page.click('#f-ns button.btn');
    await page.waitForSelector('#toast.err:not([hidden])');
    assert.match((await page.textContent('#toast')) ?? '', /ya existe/i, 'no sobrescribe una serie existente');
    await noOverflow('series');

    await page.goto(base + '#/producir');
    await page.fill('#i-idea', 'Alguien toca la puerta de madrugada y por la mirilla ve a su doble');
    await page.selectOption('#i-series', 'tres-diecisiete');
    await page.click('#b-check');
    await page.waitForSelector('#i-check .chip');
    await noOverflow('producir');

    await page.goto(base + '#/series/tres-diecisiete/memoria');
    await page.waitForSelector('text=Memoria narrativa');
    await page.waitForSelector('text=sin votos registrados');
    await noOverflow('memoria');

    await page.goto(base + '#/agentes');
    await page.waitForSelector('text=Agentes de IA');
    await page.check('input[name=critic-on]');
    await page.click('#f-agents button.btn');
    // Espera a ESTE aviso (el de la serie duplicada puede seguir en pantalla unos segundos).
    await page.waitForFunction(() => /AUTORIZO GASTO/.test(document.querySelector('#toast:not([hidden])')?.textContent ?? ''), null, { timeout: 8000 });
    await noOverflow('agentes');

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

/**
 * Botón «Pedir borrador al director» (falló en Safari de iPhone): se prueba la lógica del cliente
 * interceptando la red. El servidor real no recibe el POST, así que nada se ejecuta ni cuesta.
 * WebKit no está instalado aquí: se emula el iPhone 13 con Chromium; el código ya no depende de
 * window.confirm, de SubmitEvent.submitter ni del envío nativo del formulario.
 */
test('panel móvil: botón del director con confirmación propia, estados visibles y sin duplicados', { skip: pw ? false : 'Playwright no está instalado en este equipo' }, async () => {
  const browser = await pw!.chromium.launch();
  const ctx = await browser.newContext({ ...pw!.devices['iPhone 13'] });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(e.message));
  page.on('console', (m: any) => m.type() === 'error' && !/status of 40[01]|status of 409|favicon/.test(m.text()) && errors.push(m.text()));
  // Si algo llamara a window.confirm, la prueba lo detecta.
  await page.addInitScript(() => { (window as any).confirm = () => { throw new Error('window.confirm usado'); }; });
  const base = `http://127.0.0.1:${port}/`;
  let posts = 0;
  let phase = 0; // 0 sin trabajo · 1 en cola con pausa · 2 ejecutándose · 3 falló
  const job = (status: string, tail: string[]) => ({ id: 'j1', production: 'plan-tres-diecisiete', args: ['plan'], status, queuedAt: '2026-01-01T00:00:00Z', tail });
  await page.route('**/api/series/tres-diecisiete/plans', async (r: any) => {
    const res = await r.fetch();
    const d = await res.json();
    d.director.enabled = true; // solo en el navegador: config/agents.json no se toca
    await r.fulfill({ response: res, json: d });
  });
  await page.route('**/api/series/tres-diecisiete/plans/draft', async (r: any) => {
    posts++;
    phase = 1;
    await new Promise((x) => setTimeout(x, 300));
    await r.fulfill({ json: job('queued', []) });
  });
  await page.route('**/api/control', async (r: any) => {
    const jobs = phase === 0 ? [] : [job(['', 'queued', 'running', 'failed'][phase], phase >= 2 ? ['Director creativo: pidiendo borrador…', ...(phase === 3 ? ['✖ Presupuesto compartido agotado'] : [])] : [])];
    await r.fulfill({ json: { paused: phase === 1, jobs } });
  });
  try {
    await page.goto(base);
    await page.fill('#tok', TOKEN);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#nav:not([hidden])');
    await page.goto(base + '#/series/tres-diecisiete/temporada');
    await page.waitForSelector('#b-draft:not([disabled])');

    // Sin nombre: error visible junto al botón, sin petición.
    await page.tap('#b-draft');
    await page.waitForSelector('#draft-status .status.err');
    assert.match((await page.textContent('#draft-status')) ?? '', /nombre/);
    assert.equal(posts, 0);

    // Cancelar en el diálogo propio: no se envía nada.
    await page.fill('#f-draft input[name=by]', 'Prueba');
    await page.tap('#b-draft');
    await page.waitForSelector('.ask');
    await page.tap('.ask [data-a="0"]');
    await page.waitForSelector('.ask', { state: 'detached' });
    assert.equal(posts, 0);
    assert.ok(await page.isEnabled('#b-draft'));

    // Aceptar: un solo POST aunque se toque dos veces; estado «en cola» con aviso de pausa.
    await page.tap('#b-draft');
    await page.waitForSelector('.ask');
    await page.tap('.ask [data-a="1"]');
    await page.tap('#b-draft', { force: true, noWaitAfter: true }).catch(() => {});
    await page.waitForSelector('#draft-status .status.wait');
    await page.waitForFunction(() => /en pausa/.test(document.querySelector('#draft-status')?.textContent ?? ''));
    assert.equal(posts, 1, 'un doble toque no duplica la petición');
    assert.ok(await page.isDisabled('#b-draft'), 'el botón queda bloqueado mientras el trabajo sigue');

    phase = 2;
    await page.waitForFunction(() => /Ejecutándose/.test(document.querySelector('#draft-status')?.textContent ?? ''), null, { timeout: 8000 });
    phase = 3;
    await page.waitForSelector('#draft-status .status.err', { timeout: 8000 });
    assert.match((await page.textContent('#draft-status')) ?? '', /Presupuesto compartido agotado/);
    assert.ok(await page.isEnabled('#b-draft'), 'tras el fallo se puede volver a intentar');

    // Al recargar con un trabajo en marcha, se muestra su estado sin volver a pedirlo.
    phase = 2;
    await page.reload();
    await page.waitForFunction(() => /Ejecutándose/.test(document.querySelector('#draft-status')?.textContent ?? ''), null, { timeout: 8000 });
    assert.equal(posts, 1);

    // Guion: seguimiento, versiones y botones de revisión con el diálogo propio (se cancela: nada se encola).
    phase = 0;
    await page.goto(base + '#/guion/tres-diecisiete/ep01-la-mirilla');
    await page.waitForSelector('#b-rev');
    await page.tap('#b-rev');
    await page.waitForSelector('.ask');
    await page.tap('.ask [data-a="0"]');
    await page.waitForSelector('.ask', { state: 'detached' });
    assert.ok(await page.isEnabled('#b-rev'));

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

/**
 * Serie interactiva desde el iPhone: registrar el recuento real por plataforma y cerrar la encuesta.
 * Serie y publicación TEMPORALES (se borran al terminar); sin red ni gasto.
 */
test('panel móvil: encuesta real de una serie interactiva (recuento, empate y estado)', { skip: pw ? false : 'Playwright no está instalado en este equipo' }, async () => {
  const { run } = await import('../factory/lib/db');
  const tmp = `zz-pi-${process.pid}`;
  const prod = `${tmp}-ep01`;
  const sdir = path.join(ROOT, 'series', tmp);
  const pdir = path.join(ROOT, 'productions', prod);
  const browser = await pw!.chromium.launch();
  const ctx = await browser.newContext({ ...pw!.devices['iPhone 13'] });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(e.message));
  page.on('console', (m: any) => m.type() === 'error' && !/status of 40[01]|favicon/.test(m.text()) && errors.push(m.text()));
  try {
    fs.mkdirSync(path.join(sdir, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(sdir, 'series.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(ROOT, 'series/tres-diecisiete/series.json'), 'utf8')), id: tmp, title: 'Interactiva de prueba', narrativeMode: 'interactiva' }));
    const sc = JSON.parse(fs.readFileSync(path.join(ROOT, 'series/tres-diecisiete/scripts/ep01-la-mirilla.script.json'), 'utf8'));
    Object.assign(sc, { series: tmp, id: prod, decisionConsequences: [{ key: 'A', consequence: 'la otra entra' }, { key: 'B', consequence: 'Lucía duerme en la escalera' }] });
    fs.writeFileSync(path.join(sdir, 'scripts', 'ep01.script.json'), JSON.stringify(sc));
    fs.mkdirSync(pdir, { recursive: true });
    const { STAGES } = await import('../factory/lib/production');
    const at = '2026-12-13T00:00:00Z';
    fs.writeFileSync(path.join(pdir, 'state.json'), JSON.stringify({
      id: prod, createdAt: at, updatedAt: at, status: 'published', currentStage: null,
      brief: { id: prod, channel: 'el-publico-decide', series: tmp, durationTarget: 64, platforms: ['instagram'], maxCredits: 0 },
      stages: Object.fromEntries(STAGES.map((k) => [k, { status: 'done', attempts: 1 }])),
      files: { script: `series/${tmp}/scripts/ep01.script.json` }, approvals: { publicacion: { by: 'Prueba', at } },
    }));
    run('INSERT INTO publications (id, production, platform, status, mode, url, published_at, created_at) VALUES (?,?,?,?,?,?,?,?)', `${prod}:instagram`, prod, 'instagram', 'published', 'manual', 'https://example.invalid/p/1', '2026-12-13T00:00:00Z', '2026-12-13T00:00:00Z');

    const base = `http://127.0.0.1:${port}/`;
    await page.goto(base);
    await page.fill('#tok', TOKEN);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#nav:not([hidden])');
    await page.goto(base + '#/series/' + tmp);
    await page.waitForSelector('#istate', { timeout: 8000 }).catch(async (e: Error) => {
      throw new Error(`${e.message}\nVista: ${(await page.textContent('#view').catch(() => ''))?.slice(0, 400)}\nErrores: ${errors.join(' | ')}`);
    });
    assert.match((await page.textContent('#istate')) ?? '', /Esperando votos/);

    const form = page.locator('.f-poll');
    await form.locator('select[name=platform]').selectOption('instagram');
    await form.locator('input[name=A]').fill('7');
    await form.locator('input[name=B]').fill('7');
    await form.locator('input[name=source]').fill('https://example.invalid/encuesta');
    await form.locator('input[name=by]').fill('Prueba');
    await form.locator('button').tap();
    await page.waitForSelector('.poll table >> text=Instagram');
    await page.locator('.f-close input[name=by]').fill('Prueba');
    await page.locator('.f-close button').tap();
    await page.waitForSelector('.ask');
    await page.tap('.ask [data-a="1"]');
    await page.waitForFunction(() => /Empate/.test(document.querySelector('#istate')?.textContent ?? ''), null, { timeout: 8000 });
    assert.ok(await page.isVisible('text=la serie sigue detenida'));
    const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(sw <= iw + 1, `desborde horizontal (${sw} > ${iw})`);
    assert.ok(!fs.existsSync(path.join(sdir, 'votos.json')) || JSON.parse(fs.readFileSync(path.join(sdir, 'votos.json'), 'utf8')).length === 0, 'un empate no registra ningún voto');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    run('DELETE FROM publications WHERE production = ?', prod);
    fs.rmSync(sdir, { recursive: true, force: true });
    fs.rmSync(pdir, { recursive: true, force: true });
  }
});

test('panel móvil: archivar todas las series deja el panel limpio y se restauran desde «Series archivadas»', { skip: pw ? false : 'Playwright no está instalado en este equipo' }, async () => {
  const { activeSeriesIds, restoreSeries } = await import('../factory/lib/series-admin');
  const { loadArchive } = await import('../pipeline/lib/series-archive');
  const active = activeSeriesIds();
  const browser = await pw!.chromium.launch();
  const ctx = await browser.newContext({ ...pw!.devices['iPhone 13'] });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(e.message));
  page.on('console', (m: any) => m.type() === 'error' && !/status of 40[01]|status of 409|favicon/.test(m.text()) && errors.push(m.text()));
  const base = `http://127.0.0.1:${port}/`;
  const api = (p: string, init: RequestInit = {}) => fetch(base.replace(/\/$/, '') + p, { ...init, headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' } });
  try {
    await page.goto(base);
    await page.fill('#tok', TOKEN);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#nav:not([hidden])');
    await page.goto(base + '#/series');
    await page.waitForSelector('#f-archive-all', { state: 'attached' });
    await page.tap('#archive-all summary');
    await page.locator('#f-archive-all input[name=confirm]').fill('ARCHIVAR TODAS');
    await page.locator('#f-archive-all input[name=by]').fill('Prueba');
    await page.locator('#f-archive-all button').tap();
    await page.waitForSelector('.ask');
    await page.tap('.ask [data-a="1"]');
    await page.waitForSelector('#no-series', { timeout: 8000 });
    assert.equal(await page.locator('#archived .card.archived').count(), active.length);
    assert.deepEqual(Object.keys(loadArchive().archived).sort(), active.slice().sort());

    // Fuera de producción, revisión y selección; sin gasto posible desde el panel.
    const list = (await (await api('/api/series')).json()) as unknown[];
    assert.equal(list.length, 0);
    const prods = (await (await api('/api/productions')).json()) as { series: string }[];
    assert.ok(!prods.some((p) => active.includes(p.series)));
    const sched = (await (await api('/api/schedule')).json()) as { series: string[]; plan: { series: string }[] };
    assert.deepEqual(sched.series, []);
    assert.ok(!sched.plan.some((p) => active.includes(p.series)));
    const w = await api('/api/write', { method: 'POST', body: JSON.stringify({ series: active[0], idea: 'Una idea cualquiera de prueba para la serie' }) });
    assert.equal(w.status, 409);
    assert.match(((await w.json()) as { error: string }).error, /SERIE_ARCHIVADA/);
    const m = await api(`/api/series/${active[0]}/mode`, { method: 'PUT', body: JSON.stringify({ mode: 'lineal', by: 'Prueba' }) });
    assert.equal(m.status, 409);

    // Restaurar una desde el panel
    const one = page.locator('.f-restore').first();
    const sid = await one.getAttribute('data-series');
    await one.locator('input[name=by]').fill('Prueba');
    await one.locator('button').tap();
    await page.waitForSelector('.ask');
    await page.tap('.ask [data-a="1"]');
    await page.waitForFunction((s: string | null) => !document.querySelector(`#archived [data-series="${s}"]`) && !document.querySelector('#no-series'), sid, { timeout: 8000 });
    assert.ok(await page.isVisible(`a[href="#/series/${sid}"]`));
    const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(sw <= iw + 1, `desborde horizontal (${sw} > ${iw})`);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    for (const s of Object.keys(loadArchive().archived)) restoreSeries(s, 'Prueba');
  }
});
