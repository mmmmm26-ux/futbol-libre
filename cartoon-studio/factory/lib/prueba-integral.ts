/**
 * Prueba integral posterior al despliegue (V1.0). No gasta: fuerza FACTORY_OFFLINE=1 en todo lo que
 * ejecuta y comprueba al final que data/ledger.jsonl no cambió. No modifica guiones, producciones,
 * configuración ni presupuestos: solo lee y escribe su informe en data/logs/.
 *
 *   factory prueba-integral [--panel http://127.0.0.1:4310] [--tests]
 *   (en el servidor: sudo cs prueba)
 *
 * Qué hace:
 *  1. doctor (y el panel, si se indica --panel).
 *  2. Valida todos los episodios y compila todos los guiones (sin escribir nada).
 *  3. Estimación de Doña Tere ep01 sin red: debe dar 0 créditos (caché de audio intacta).
 *  4. Comprobaciones gratuitas de cada guion (memoria, decisiones, consecuencias, repetición,
 *     director audiovisual, validador) y estado de su revisión: hallazgos con seguimiento,
 *     última evaluación (de la caché, sin pagar) y mejor versión archivada.
 *  4d. Objetos narrativos: catálogo válido, registro generado al día y guiones que aún usan rótulos
 *     en lugar de objetos (se adaptan gratis con «factory adapt-objects»).
 *  5. Con --panel y DASHBOARD_TOKEN: las rutas del panel que usan esos botones responden.
 *  6. Con --tests: npm test (pruebas sin red; crean series temporales y las borran).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from '../../pipeline/lib/project';
import { readJson } from './validate';
import type { ScriptDef } from './script';

type St = 'ok' | 'aviso' | 'fallo';
interface Row { area: string; item: string; status: St; detail: string }

const rel = (abs: string) => path.relative(ROOT, abs).split(path.sep).join('/');
const ICON: Record<St, string> = { ok: '✔', aviso: '⚠', fallo: '✖' };

function cli(args: string[]): { code: number; out: string } {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(ROOT, 'factory', 'cli.ts'), ...args], {
    cwd: ROOT,
    env: { ...process.env, FACTORY_OFFLINE: '1' },
    encoding: 'utf8',
    timeout: 300_000,
    windowsHide: true,
  });
  return { code: r.status ?? 1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

const files = (dir: string, suffix: string) =>
  fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(suffix)).map((f) => path.join(dir, f)) : [];

export async function pruebaIntegral(opts: { panel?: string; tests?: boolean; log?: (m: string) => void } = {}): Promise<{ rows: Row[]; report: string; file: string; ok: boolean }> {
  const say = opts.log ?? (() => {});
  process.env.FACTORY_OFFLINE = '1';
  const rows: Row[] = [];
  const add = (area: string, item: string, status: St, detail = '') => {
    rows.push({ area, item, status, detail });
    say(`${ICON[status]} ${area} · ${item}${detail ? ` — ${detail}` : ''}`);
  };
  const ledger = path.join(ROOT, 'data', 'ledger.jsonl');
  const ledgerBefore = fs.existsSync(ledger) ? fs.readFileSync(ledger, 'utf8') : '';

  // 1. Diagnóstico
  const doc = cli(['doctor', ...(opts.panel ? ['--panel', opts.panel] : [])]);
  add('Instalación', 'doctor', doc.code === 0 ? 'ok' : 'fallo', doc.out.trim().split('\n').slice(-1)[0] ?? '');

  // 2. Episodios y guiones
  const seriesDirs = fs.readdirSync(path.join(ROOT, 'series')).filter((s) => fs.existsSync(path.join(ROOT, 'series', s, 'series.json')));
  for (const s of seriesDirs) {
    for (const f of files(path.join(ROOT, 'series', s, 'episodes'), '.json')) {
      // Mismo comando que la verificación de cada commit (usa el audio en caché si existe).
      const v = cli(['validate', rel(f)]);
      add('Episodios', rel(f), v.code === 0 ? 'ok' : 'fallo', v.code === 0 ? '' : v.out.trim().split('\n').filter((l) => /✖|error/i.test(l)).slice(0, 3).join(' · '));
    }
  }

  // 3. Estimación sin red de un episodio con audio en caché
  const est = cli(['estimate', 'series/dona-tere/episodes/ep01-dos-de-queso.json']);
  const credits = est.out.match(/Créditos a gastar: ~(\d+)/)?.[1];
  add('Costos', 'Doña Tere ep01 sin red', est.code === 0 && credits === '0' ? 'ok' : 'fallo', credits !== undefined ? `${credits} créditos` : est.out.trim().split('\n').slice(-1)[0]);

  // 4. Guiones: comprobaciones gratuitas y estado de la revisión
  const { freeChecks } = await import('./critic');
  const { critiqueForContent } = await import('./critic');
  const { checkOutline, normalizeOutline } = await import('./outline');
  const { loadReview, listVersions } = await import('./review');
  const { listProductions } = await import('./production');
  const prods = listProductions();
  for (const s of seriesDirs) {
    for (const f of files(path.join(ROOT, 'series', s, 'scripts'), '.script.json')) {
      const file = rel(f);
      try {
        const sc = readJson<ScriptDef>(f);
        const fc = freeChecks(sc);
        const blocking = fc.findings.filter((x) => x.severity === 'blocking');
        const major = fc.findings.filter((x) => x.severity === 'major').length;
        const rep = fc.repetition.find((r) => r.level === 'alta') ?? fc.repetition.find((r) => r.level === 'media');
        const prod = prods.find((p) => p.files.script === file && !p.rejected);
        const rv = prod && fs.existsSync(path.join(ROOT, 'productions', prod.id, 'revision-narrativa.json')) ? loadReview(file, prod.id) : loadReview(file);
        const pend = (rv.issues ?? []).filter((i) => i.status === 'pendiente').length;
        // La evaluación de ESTA versión del guion (tras recuperar una versión anterior, la de esa versión).
        const last = critiqueForContent(sc, listVersions(file));
        const best = listVersions(file).filter((v) => v.critique && !v.critique.blocking).sort((a, b) => b.critique!.total - a.critique!.total)[0];
        const detail = [
          `gratis: ${blocking.length} bloqueante(s), ${major} importante(s)`,
          rep ? `repetición ${rep.level} vs ${rep.against} (${Math.round(rep.score * 100)} %)` : 'sin repetición alta',
          sc.outline ? `estructura: ${checkOutline(sc.outline, { series: sc.series }).filter((x) => x.severity === 'blocking').length} contradicción(es)` : 'sin estructura (guion anterior a la V1.0)',
          last ? `crítico ${Math.round(last.total)}/100 (${last.verdict})` : 'versión actual sin evaluación del crítico',
          rv.issues?.length ? `${pend} hallazgo(s) pendiente(s) de ${rv.issues.length}` : 'sin seguimiento',
          best ? `mejor versión archivada v${best.n} (${Math.round(best.critique!.total)}/100)` : '',
          ...blocking.slice(0, 3).map((b) => `· ${b.code}: ${b.text}`),
        ].filter(Boolean).join(' · ');
        // Un guion con bloqueantes no es un fallo de la instalación: la fábrica lo detendrá antes del audio.
        add('Guiones', file, blocking.length ? 'aviso' : 'ok', detail);
      } catch (e) {
        add('Guiones', file, 'fallo', `no se pudo comprobar: ${(e as Error).message}`);
      }
    }
  }

  // 4b. Estructuras narrativas guardadas (etapa previa al guion audiovisual)
  const probe = normalizeOutline({
    premise: 'p', conflict: 'c', characters: [{ id: 'a', motivation: 'm' }],
    beats: [{ id: 'b1', event: 'uno', causes: ['b2'] }, { id: 'b2', event: 'dos' }, { id: 'b3', event: 'tres', causes: ['b2'] }],
    resolution: { text: 'r', causes: ['b3'] },
  });
  const found = checkOutline(probe).some((x) => x.code === 'causa_posterior');
  add('Estructura', 'detecta un efecto anterior a su causa (sintético)', found ? 'ok' : 'fallo');
  const structFiles: string[] = [];
  for (const s of seriesDirs) {
    for (const f of files(path.join(ROOT, 'data', 'estructuras', s), '.json')) {
      structFiles.push(rel(f));
      try {
        const st = readJson<{ outline: Parameters<typeof checkOutline>[0]; approvedBy?: string; critique?: { total: number; verdict: string } }>(f);
        const b = checkOutline(st.outline, { series: s }).filter((x) => x.severity === 'blocking');
        add('Estructura', rel(f), b.length ? 'aviso' : 'ok', [b.length ? `${b.length} contradicción(es): ${b.slice(0, 2).map((x) => x.code).join(', ')}` : 'sin contradicciones', st.critique ? `crítico ${Math.round(st.critique.total)}/100` : '', st.approvedBy ? `aprobada por ${st.approvedBy}` : ''].filter(Boolean).join(' · '));
      } catch (e) {
        add('Estructura', rel(f), 'fallo', `no se pudo leer: ${(e as Error).message}`);
      }
    }
  }

  // 4d. Objetos narrativos por datos (señales, comandas, pañuelos…) y guiones que aún usan rótulos en su lugar
  {
    const { allDataObjects, checkObject } = await import('./objects');
    const { DATA_OBJECTS } = await import('../../src/objects/objects.generated');
    const { captionSubstitutes, missingObjectResources } = await import('./object-checks');
    const all = allDataObjects();
    const seen = new Set<string>();
    const bad = all.flatMap((o) => {
      const e = checkObject(o, seen);
      seen.add(o.id);
      return e;
    });
    add('Objetos', `${all.length} objeto(s) por datos`, bad.length ? 'fallo' : 'ok', bad.slice(0, 3).join(' · '));
    const stale = all.filter((o) => JSON.stringify(DATA_OBJECTS[o.id] ?? null) !== JSON.stringify(o)).map((o) => o.id);
    // El render y la vista previa lo regeneran solos; aquí solo se avisa.
    add('Objetos', 'registro generado al día', stale.length ? 'aviso' : 'ok', stale.length ? `desactualizado: ${stale.join(', ')} (se regenera antes de cada render; o «factory objects sync»)` : '');
    for (const s of seriesDirs) {
      for (const f of files(path.join(ROOT, 'series', s, 'scripts'), '.script.json')) {
        try {
          const sc = readJson<ScriptDef>(f);
          const subs = captionSubstitutes(sc);
          const miss = missingObjectResources(sc);
          if (subs.length || miss.length)
            add('Objetos', rel(f), 'aviso', `${subs.length} rótulo(s) en lugar de objetos, ${miss.length} recurso(s) inexistente(s) · gratis: factory adapt-objects ${rel(f)}`);
        } catch {
          /* ya informado en «Guiones» */
        }
      }
    }
  }

  // 4c. Modalidad narrativa y compuerta del público (series interactivas)
  const { narrativeModeInfo, NARRATIVE_MODES } = await import('./narrative-mode');
  const { audienceGate, interactiveStatus, nextInteractiveNumber, audienceBasisProblem } = await import('./interactive');
  const { isSeriesArchived, requireActiveSeries, loadArchive } = await import('../../pipeline/lib/series-archive');
  for (const s of seriesDirs) {
    const m = narrativeModeInfo(s);
    if (isSeriesArchived(s)) {
      add('Modalidad', s, 'ok', `${NARRATIVE_MODES[m.mode].label} · serie archivada (sin producción ni gasto)`);
      continue;
    }
    if (m.mode !== 'interactiva') {
      add('Modalidad', s, 'ok', `${NARRATIVE_MODES[m.mode].label} (${m.origin})`);
      continue;
    }
    const st = interactiveStatus(s)!;
    const next = nextInteractiveNumber(s);
    // Un capítulo a la vez: el siguiente al próximo nunca puede estar abierto.
    const ahead = audienceGate(s, next + 1).ready;
    add('Modalidad', `${s}: un capítulo a la vez`, ahead ? 'fallo' : 'ok', ahead ? `el capítulo ${next + 1} figura como disponible` : `capítulo ${next + 1} bloqueado hasta publicar el ${next} y cerrar su encuesta`);
    add('Modalidad', `${s}: estado`, st.state === 'borrador_invalidado' ? 'aviso' : 'ok', `${st.label}. ${st.detail}`);
    for (const f of files(path.join(ROOT, 'series', s, 'scripts'), '.script.json')) {
      const sc = readJson<ScriptDef>(f);
      const prob = audienceBasisProblem(s, sc.number ?? 1, sc.audienceBasis);
      if (prob && (sc.number ?? 1) >= next) add('Modalidad', rel(f), 'aviso', `no se puede producir: ${prob.slice(0, 200)}`);
    }
  }

  // 4d. Series archivadas: no aparecen como activas y no pueden gastar
  const archivedIds = Object.keys(loadArchive().archived);
  add('Archivo', 'series', 'ok', `${seriesDirs.length - archivedIds.filter((a) => seriesDirs.includes(a)).length} activa(s), ${archivedIds.length} archivada(s)${archivedIds.length ? ': ' + archivedIds.join(', ') : ''}`);
  if (archivedIds.length) {
    const { planBatch } = await import('./batch');
    for (const a of archivedIds) {
      let blocked = false;
      try {
        requireActiveSeries(a, 'probar');
      } catch {
        blocked = true;
      }
      add('Archivo', `${a}: sin gasto`, blocked ? 'ok' : 'fallo', blocked ? 'guionista, crítico, director, audio y producciones bloqueados' : 'la serie archivada no está bloqueada');
    }
    const leaked = planBatch(10).filter((p) => archivedIds.includes(p.idea.series));
    add('Archivo', 'lotes sin series archivadas', leaked.length ? 'fallo' : 'ok', leaked.length ? `el lote incluiría ideas de ${[...new Set(leaked.map((p) => p.idea.series))].join(', ')}` : 'las ideas de series archivadas no entran en los lotes');
  }

  // 5. Panel
  if (opts.panel) {
    const tok = process.env.DASHBOARD_TOKEN ?? '';
    if (tok.length < 16) add('Panel', 'API', 'aviso', 'DASHBOARD_TOKEN no está en el entorno: solo se comprobó que el panel responde (doctor).');
    else {
      const base = opts.panel.replace(/\/$/, '');
      const get = async (p: string) => {
        try {
          const r = await fetch(base + p, { headers: { Authorization: 'Bearer ' + tok } });
          return r.status;
        } catch (e) {
          return (e as Error).message;
        }
      };
      const paths = ['/api/overview', '/api/control', '/api/agents', '/api/series-archive'];
      for (const s of seriesDirs) {
        paths.push(`/api/series/${s}/plans`);
        for (const f of files(path.join(ROOT, 'series', s, 'scripts'), '.script.json')) paths.push('/api/script-detail?path=' + encodeURIComponent(rel(f)));
      }
      for (const f of structFiles) paths.push('/api/structure?path=' + encodeURIComponent(f));
      for (const p of paths) {
        const st = await get(p);
        add('Panel', p.length > 90 ? p.slice(0, 90) + '…' : p, st === 200 ? 'ok' : 'fallo', st === 200 ? '' : `respuesta ${st}`);
      }
      try {
        const act = (await fetch(base + '/api/series', { headers: { Authorization: 'Bearer ' + tok } }).then((r) => r.json())) as { id: string }[];
        const shown = act.filter((x) => archivedIds.includes(x.id)).map((x) => x.id);
        add('Panel', 'series archivadas fuera de la lista activa', shown.length ? 'fallo' : 'ok', shown.length ? `aparecen: ${shown.join(', ')}` : `${act.length} serie(s) activa(s) en el panel`);
      } catch (e) {
        add('Panel', 'series archivadas fuera de la lista activa', 'fallo', (e as Error).message);
      }
      const app = await fetch(base + '/app.js').then((r) => r.text()).catch(() => '');
      add('Panel', 'app.js sin window.confirm (Safari)', app && !/[^.\w]confirm\(/.test(app) && app.includes('function ask(') ? 'ok' : 'fallo', app ? '' : 'no se pudo descargar app.js');
    }
  }

  // 6. Pruebas automáticas
  if (opts.tests) {
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const t = spawnSync(npm, ['test'], { cwd: ROOT, env: { ...process.env, FACTORY_OFFLINE: '1' }, encoding: 'utf8', timeout: 900_000, shell: process.platform === 'win32', windowsHide: true });
    const out = `${t.stdout ?? ''}${t.stderr ?? ''}`;
    const pass = out.match(/# pass (\d+)/)?.[1];
    const fail = out.match(/# fail (\d+)/)?.[1];
    add('Pruebas', 'npm test', t.status === 0 ? 'ok' : 'fallo', `${pass ?? '?'} correctas, ${fail ?? '?'} fallidas`);
  }

  // Sin gasto
  const ledgerAfter = fs.existsSync(ledger) ? fs.readFileSync(ledger, 'utf8') : '';
  add('Costos', 'sin llamadas de pago durante la prueba', ledgerAfter === ledgerBefore ? 'ok' : 'fallo', ledgerAfter === ledgerBefore ? 'data/ledger.jsonl sin cambios' : 'el registro de gastos cambió');

  const ok = !rows.some((r) => r.status === 'fallo');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outFile = path.join(ROOT, 'data', 'logs', `prueba-integral-${stamp}.md`);
  const report = [
    `# Prueba integral — ${new Date().toISOString()}`,
    '',
    `Resultado: **${ok ? 'TODO CORRECTO' : 'HAY FALLOS'}** · ${rows.filter((r) => r.status === 'ok').length} ok · ${rows.filter((r) => r.status === 'aviso').length} aviso(s) · ${rows.filter((r) => r.status === 'fallo').length} fallo(s)`,
    '',
    'Sin red de pago (FACTORY_OFFLINE=1). «Aviso» en un guion = tiene problemas narrativos que la fábrica detendrá antes del audio; no es un fallo de la instalación.',
    '',
    '| | Área | Elemento | Detalle |',
    '|---|---|---|---|',
    ...rows.map((r) => `| ${ICON[r.status]} | ${r.area} | ${r.item.replace(/\|/g, '/')} | ${r.detail.replace(/\|/g, '/').replace(/\n/g, ' ')} |`),
    '',
  ].join('\n');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, report);
  return { rows, report, file: rel(outFile), ok };
}
