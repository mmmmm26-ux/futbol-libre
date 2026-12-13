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
    await page.waitForSelector('text=Sin votos registrados');
    await noOverflow('serie');

    await page.goto(base + '#/guion/tres-diecisiete/ep01-la-mirilla');
    await page.waitForSelector('text=Comprobaciones automáticas');
    assert.ok(await page.isVisible('text=identidad_ambigua'), 'muestra la identidad ambigua del caso 3:17');
    await page.waitForSelector('text=Director audiovisual');
    await page.waitForSelector('text=Guion completo');
    await noOverflow('guion');

    await page.goto(base + '#/series/tres-diecisiete/temporada');
    await page.waitForSelector('text=Director creativo');
    await page.waitForSelector('text=Qué debe aportar el episodio');
    assert.ok(await page.isDisabled('#f-draft button.btn:not(.ghost)'), 'con el director desactivado no se puede pedir borrador pagado');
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
    await page.waitForSelector('#toast:not([hidden])');
    assert.match((await page.textContent('#toast')) ?? '', /AUTORIZO GASTO/);
    await noOverflow('agentes');

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
