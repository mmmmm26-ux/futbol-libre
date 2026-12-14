import './helpers/archivo-aislado';
/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Objetos narrativos por datos, sin red ni créditos:
 * - catálogo y textos variables ({nombre}, {fecha}…); objetos en la mano (obj:<id>@estado?vars);
 * - compilación: recoger, colocar, atar y colgar sincronizados (acción, estado del objeto, sonido);
 * - encuadres de objeto e inserto; validación de recursos antes del guion audiovisual;
 * - prohibición de rótulos que sustituyen objetos inexistentes;
 * - personajes nuevos disponibles en el mismo proceso (error del registro corregido);
 * - ventana de revelación en el acontecimiento real, no al inicio de la escena;
 * - adaptador gratuito de guiones existentes, que nunca cambia texto, estructura, personajes ni decisión.
 * El guion real de «El pueblo que no existe» está solo en el servidor: aquí se usa uno SINTÉTICO.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ROOT } from '../pipeline/lib/project';
import { readLedger } from '../pipeline/lib/ledger';
import { allDataObjects, checkObject } from '../factory/lib/objects';
import { OBJECTS } from '../src/objects/registry';
import { heldObjectString, parseHeldObject } from '../src/objects/types';
import { lookFor, objectVars } from '../src/objects/NarrativeObject';
import { compileScript, GRAB_AT, HANGUP_AT, RELEASE_AT, TIE_PULL, type ScriptDef } from '../factory/lib/script';
import { validateEpisode } from '../factory/lib/validate';
import { captionSubstitutes, outlineResourceFindings } from '../factory/lib/object-checks';
import { adaptScriptFile, adaptScriptObjects, invariantProblems } from '../factory/lib/adapt-objects';
import { estimateTimes, revealMoment } from '../factory/lib/genres';
import type { SeriesDef } from '../src/engine/types';

process.env.FACTORY_OFFLINE = '1';
const json = <T>(f: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')) as T;
const SERIES: SeriesDef = { ...json<SeriesDef>('series/tres-diecisiete/series.json'), id: 'el-pueblooculto' };
const ledger0 = readLedger().length;

/** Guion sintético con los mismos problemas que el del servidor (rótulos que describen objetos, sets equivocados). */
function synthetic(): ScriptDef {
  return {
    id: 'el-pueblooculto-sintetico', series: 'el-pueblooculto', number: 98, workingTitle: 'Sintético', contentType: 'ficcion_original', targetDuration: 40,
    logline: 'Prueba sintética.',
    structure: { hook: 'h', premise: 'p', context: 'c', conflict: 'c', development: 'd', escalation: 'e', climax: 'c', reveal: 'Encuentra una comanda con su propio nombre', resolution: 'r' },
    sets: [{ id: 'casa', type: 'apartment_night', state: { lights: 0.8 } }, { id: 'tienda', type: 'pupuseria_interior', state: { lights: 1 } }],
    actors: [{ id: 'elias', character: 'lucia', set: 'casa', mark: 'centro' }, { id: 'elias_t', character: 'lucia', set: 'tienda', mark: 'telefono' }],
    decision: { question: '¿Qué hace Elías?', options: [{ key: 'A', label: 'Seguir la señal' }, { key: 'B', label: 'Volver al pañuelo' }] },
    scenes: [
      { id: 's1', function: 'gancho', emotion: 'inquietud', set: 'casa', lines: [{ id: 'n1', speaker: 'narrador', text: 'En el desvío, la señal estaba recién pintada encima de otra.' }],
        shots: [{ framing: 'set', subject: 'general', move: 'pushIn', overlays: [{ type: 'caption', props: { text: 'Morazán, 11:58 p. m.' } }] },
          { at: 'n1[señal]', framing: 'medium', subject: 'elias', overlays: [{ type: 'caption', props: { text: 'SEÑAL: «SAN ISIDRO», pintada sobre otra. Iniciales E.F.' } }] }] },
      { id: 's2', function: 'escalada', emotion: 'tensión', set: 'tienda', lines: [{ id: 'n2', speaker: 'narrador', text: 'La voz dijo su nombre. Elías colgó el teléfono sin responder.' }], shots: [{ framing: 'medium', subject: 'elias_t' }] },
      { id: 's3', function: 'desarrollo', emotion: 'miedo', set: 'casa', lines: [{ id: 'n3', speaker: 'narrador', text: 'Antes de seguir, ató su pañuelo al poste del camino.' }], shots: [{ framing: 'medium', subject: 'elias' }] },
      { id: 's4', function: 'revelación', emotion: 'terror', set: 'tienda', lines: [{ id: 'n4', speaker: 'narrador', text: 'Entonces encontró una comanda amarillenta con su propio nombre.' }],
        shots: [{ framing: 'medium', subject: 'elias_t' }, { at: 'n4[comanda]', framing: 'closeup', subject: 'elias_t', overlays: [{ type: 'caption', props: { text: 'Comanda: Elías Funes · E.F. · 14/03/1987' } }] }] },
    ],
  } as unknown as ScriptDef;
}
const PLAN = { scenes: { s3: { set: 'camino_rural' } }, vars: { senal_desvio: { destino_antiguo: 'LA CRUZ' } } };

// ---------------------------------------------------------------------------
test('catálogo: los objetos por datos son válidos y el módulo generado está al día', () => {
  const all = allDataObjects();
  for (const id of ['telefono_pared', 'senal_desvio', 'panuelo_elias', 'comanda_amarillenta']) assert.ok(all.some((o) => o.id === id), id);
  for (const o of all) assert.deepEqual(checkObject(o), [], o.id);
  for (const o of all) assert.deepEqual(OBJECTS[o.id] && { ...OBJECTS[o.id] }, { ...o }, `${o.id}: ejecuta «factory objects sync»`);
});

test('catálogo: textos variables, sin inventar valores', () => {
  const c = OBJECTS.comanda_amarillenta;
  assert.deepEqual(objectVars(c).sort(), ['fecha', 'iniciales', 'nombre']);
  const look = lookFor(c, null, { nombre: 'Ana Ruiz', iniciales: 'A.R.', fecha: '01/02/1990' });
  const texts = (look.texts ?? []).map((t) => t.text).join(' | ');
  assert.match(texts, /Ana Ruiz/);
  assert.match(texts, /01\/02\/1990/);
  assert.doesNotMatch(texts, /\{nombre\}/);
  // la señal trae sus iniciales por defecto y pide el destino
  assert.ok(objectVars(OBJECTS.senal_desvio).includes('destino'));
  assert.equal(OBJECTS.senal_desvio.vars?.iniciales, 'E.F.');
});

test('objetos en la mano: obj:<id>@estado?vars ida y vuelta', () => {
  const s = heldObjectString('comanda_amarillenta', 'arrugada', { nombre: 'Elías Funes', fecha: '14/03/1987' });
  assert.deepEqual(parseHeldObject(s), { id: 'comanda_amarillenta', state: 'arrugada', vars: { nombre: 'Elías Funes', fecha: '14/03/1987' } });
  assert.deepEqual(parseHeldObject('obj:panuelo_elias'), { id: 'panuelo_elias', state: null, vars: {} });
  assert.equal(parseHeldObject('phone'), null);
});

test('compilación: colgar, atar y recoger quedan sincronizados con el estado y el sonido', () => {
  const { script } = adaptScriptObjects(synthetic(), PLAN);
  const { episode } = compileScript(script, SERIES);
  const rep = validateEpisode(SERIES, episode, null);
  assert.equal(rep.errors, 0, JSON.stringify(rep.issues.filter((i) => i.severity === 'error')));
  // colgar: acción → (HANGUP_AT) estado del teléfono, mano vacía y sonido en el MISMO instante
  const tienda = episode.sets.find((s) => s.id === 'tienda')!;
  const elias = tienda.actors!.find((a) => a.id === 'elias_t')!;
  const hang = elias.track!.find((k: any) => k.action === 'hangUp') as any;
  assert.ok(hang, 'acción de colgar');
  const click = `${hang.at}+${HANGUP_AT}`;
  assert.ok((tienda.state as any[]).some((k) => k.at === click && k.receiverOn === 1), 'el auricular vuelve a su sitio');
  assert.ok(elias.track!.some((k: any) => k.at === click && k.hold === null), 'la mano queda vacía');
  const s2 = episode.scenes.find((s) => s.id === 's2')!;
  assert.ok((s2.sfx ?? []).some((x: any) => x.at === click && x.sound === 'colgar'), 'clic del teléfono');
  assert.ok(episode.sfx?.colgar, 'el sonido reutiliza el de la biblioteca');
  // recoger la comanda: la mano la toma en GRAB_AT y el objeto del suelo desaparece en ese instante
  const pick = elias.track!.find((k: any) => k.action === 'pickUp') as any;
  const grab = `${pick.at}+${GRAB_AT}`;
  assert.ok(elias.track!.some((k: any) => k.at === grab && typeof k.hold === 'string' && k.hold.startsWith('obj:comanda_amarillenta')), 'comanda en la mano');
  const comanda = tienda.objects!.find((o) => o.object === 'comanda_amarillenta')!;
  assert.ok(comanda.track!.some((k: any) => k.at === grab && k.visible === false));
  assert.equal(comanda.vars?.fecha, '14/03/1987');
  // atar el pañuelo: el objeto aparece atado en el tirón, la mano se vacía al soltar
  const camino = episode.sets.find((s) => s.type === 'camino_rural')!;
  const pan = camino.objects!.find((o) => o.object === 'panuelo_elias')!;
  const tied = pan.track!.find((k: any) => k.state === 'atado') as any;
  assert.ok(tied && String(tied.at).endsWith(`+${TIE_PULL}`), `atado en el tirón (${tied?.at})`);
  assert.ok(RELEASE_AT > 0);
  // encuadres: inserto legible de la comanda y plano del pañuelo atado
  const s4 = episode.scenes.find((s) => s.id === 's4')!;
  assert.ok(s4.shots.some((h: any) => (h.overlays ?? []).some((o: any) => o.type === 'objectInsert' && o.props?.object === 'comanda_amarillenta')));
  assert.ok(!JSON.stringify(episode.scenes).includes('Comanda: Elías Funes'), 'sin rótulo descriptivo');
});

test('validador: objeto inexistente, de otra serie o sin sus textos', () => {
  const { script } = adaptScriptObjects(synthetic(), PLAN);
  const { episode } = compileScript(script, SERIES);
  const bad = structuredClone(episode);
  const tienda = bad.sets.find((s) => s.id === 'tienda')!;
  tienda.objects![0].vars = {};
  tienda.objects!.push({ id: 'x', object: 'no_existe', x: 0, y: 0 } as any);
  const rep = validateEpisode(SERIES, bad, null);
  const msgs = rep.issues.filter((i) => i.severity === 'error').map((i) => i.message).join('\n');
  assert.match(msgs, /no_existe/);
  assert.match(msgs, /fecha|nombre/);
  const other = structuredClone(episode);
  const r2 = validateEpisode({ ...SERIES, id: 'otra-serie' }, { ...other, series: 'otra-serie' }, null);
  assert.ok(r2.issues.some((i) => i.severity === 'error' && /otra serie|serie/.test(i.message)), 'objeto de otra serie');
});

test('rótulos: se prohíbe describir un objeto con texto; lugar y hora sí se permiten', () => {
  const f = captionSubstitutes(synthetic());
  assert.ok(f.some((x) => x.severity === 'blocking' && x.text.includes('Comanda: Elías Funes')));
  assert.ok(f.some((x) => x.text.includes('SEÑAL')));
  assert.ok(!f.some((x) => x.text.includes('Morazán')), 'un rótulo de lugar no es un sustituto');
});

test('estructura: un objeto necesario que no existe bloquea antes del guion audiovisual (gratis)', () => {
  const o: any = { premise: 'p', conflict: 'c', characters: [], rules: [], beats: [{ id: 'b1', event: 'Encuentra una carta.' }], clues: [{ id: 'c1', text: 'La carta firmada por su madre', plantedIn: 'b1' }], reveals: [], knowledge: [], resolution: { text: 'r', causes: ['b1'] },
    props: [{ id: 'p1', what: 'carta de la madre', object: 'carta_madre' }] };
  const f = outlineResourceFindings(o, 'el-pueblooculto');
  assert.ok(f.some((x) => x.severity === 'blocking' && x.code === 'recurso_inexistente' && x.text.includes('carta_madre')));
  const ok = outlineResourceFindings({ ...o, clues: [{ id: 'c1', text: 'La comanda con su nombre', plantedIn: 'b1' }], props: [{ id: 'p1', what: 'comanda', object: 'comanda_amarillenta' }] }, 'el-pueblooculto');
  assert.deepEqual(ok.filter((x) => x.severity === 'blocking'), []);
});

test('personajes nuevos: disponibles para la compilación definitiva en el mismo proceso', async () => {
  const { addCharacters, syncCharacters } = await import('../factory/lib/characters');
  const { CHARACTERS } = await import('../src/engine/registry');
  const tmp = `zz-obj-${process.pid}`;
  const dir = path.join(ROOT, 'series', tmp);
  const id = `forastero_${process.pid}`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'series.json'), JSON.stringify({ ...SERIES, id: tmp }));
  try {
    assert.equal(CHARACTERS[id], undefined);
    const look = { skin: '#b5835f', skinShade: '#86593d', hair: '#3a2a20', hairShade: '#22180f', hairStyle: 'short', top: '#55624a', topShade: '#3c4634', topStyle: 'shirt', pants: '#3d4250', pantsShade: '#2a2e38', shoes: 'sneakers', shoeColor: '#2b2b2b', iris: '#3b2a1e', lip: '#8a4a40', lashes: false, age: 0.5 };
    assert.deepEqual(addCharacters(tmp, [{ id, name: 'Forastero', description: 'Viajero', look } as any]), []);
    assert.ok(CHARACTERS[id], 'registrado sin reiniciar el proceso');
    const s = synthetic();
    s.series = tmp;
    s.actors[0].character = id;
    const { script } = adaptScriptObjects(s, {});
    const { episode } = compileScript(script, { ...SERIES, id: tmp });
    const rep = validateEpisode({ ...SERIES, id: tmp }, episode, null);
    assert.ok(!rep.issues.some((i) => i.severity === 'error' && i.message.includes(id)), rep.issues.map((i) => i.message).join('\n'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    syncCharacters();
  }
});

test('revelación: la ventana se mide en el acontecimiento, no al inicio de la escena', () => {
  const s = synthetic();
  const sc = s.scenes[3];
  sc.lines = [
    { id: 'n4a', speaker: 'narrador', text: 'La tienda estaba vacía y la lluvia golpeaba el techo de lámina toda la noche.' },
    { id: 'n4b', speaker: 'narrador', text: 'Detrás del mostrador había papeles viejos, cuentas y facturas sin pagar.' },
    { id: 'n4', speaker: 'narrador', text: 'Entonces encontró una comanda con su propio nombre.' },
  ] as any;
  const est = estimateTimes(s).scenes;
  const m = revealMoment(s, est)!;
  assert.equal(m.scene, 3);
  assert.ok(m.at > est[3].start + 1, `debe caer en la línea de la comanda (${m.at} vs inicio ${est[3].start})`);
  assert.match(m.basis, /n4/);
  // marcado explícito: gana sobre lo deducido
  (sc as any).revealAt = 'n4b[papeles]';
  const e = revealMoment(s, est)!;
  assert.match(e.basis, /revealAt/);
  assert.ok(e.at > est[3].lines[1].start && e.at < est[3].lines[1].end);
});

test('adaptador: sustituye rótulos por objetos y conserva texto, estructura, personajes y decisión', () => {
  const before = synthetic();
  const { script, report } = adaptScriptObjects(before, {});
  assert.deepEqual(invariantProblems(before, script), []);
  assert.deepEqual(captionSubstitutes(script), [], 'sin rótulos sustitutos');
  // textos deducidos del guion, marcados para verificar
  assert.ok(report.inferred.some((x) => x.includes('comanda_amarillenta.{fecha} = «14/03/1987»') && x.includes('VERIFICA')));
  // colgar y recoger
  assert.ok(script.scenes[1].beats!.some((b) => b.hangUp));
  assert.ok(script.scenes[3].beats!.some((b) => b.pickUp));
  // atar en un set sin poste: queda pendiente (no se inventa el lugar)
  assert.ok(report.pending.some((x) => x.startsWith('s3') && x.includes('camino_rural')));
  assert.ok(!script.scenes[2].beats?.some((b) => b.place?.tie));
  // con la decisión humana del plan, el pañuelo se ata al poste del camino rural
  const withPlan = adaptScriptObjects(before, PLAN).script;
  assert.equal(withPlan.scenes[2].set && withPlan.sets.find((x) => x.id === withPlan.scenes[2].set)?.type, 'camino_rural');
  assert.ok(withPlan.scenes[2].beats!.some((b) => b.place?.tie));
  assert.deepEqual(invariantProblems(before, withPlan), []);
  // los invariantes detectan cualquier cambio de texto o de decisión
  const tampered = structuredClone(withPlan);
  tampered.scenes[0].lines[0].text += ' (cambiado)';
  tampered.decision!.options[1].label = 'Otra cosa';
  const p = invariantProblems(before, tampered);
  assert.ok(p.some((x) => /texto/.test(x)) && p.some((x) => /decisi/.test(x)), p.join('; '));
});

test('adaptador (archivo): por defecto deja un borrador y no toca el guion; sustituir exige nombre', async () => {
  const dir = path.join(ROOT, 'out', `adapt-${process.pid}`);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'ep.script.json');
  const original = JSON.stringify(synthetic(), null, 2);
  fs.writeFileSync(file, original);
  try {
    const r = await adaptScriptFile(path.relative(ROOT, file), { plan: PLAN });
    assert.equal(fs.readFileSync(file, 'utf8'), original, 'el original no cambia');
    assert.ok(r.out?.endsWith('ep.adaptado.json') && fs.existsSync(path.join(ROOT, r.out)));
    assert.ok(r.before.length > 0);
    assert.deepEqual(r.after.filter((f) => f.severity === 'blocking'), []);
    await assert.rejects(adaptScriptFile(path.relative(ROOT, file), { plan: PLAN, write: true }), /--by/);
    assert.equal(fs.readFileSync(file, 'utf8'), original);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(readLedger().length, ledger0, 'sin gasto');
});

test('adaptador (archivo): con --write archiva la versión anterior, sustituye y recompila; con pendientes se niega', async () => {
  const { unregisterObjects } = await import('../src/objects/registry');
  const tmp = `zz-adapt-${process.pid}`;
  const dir = path.join(ROOT, 'series', tmp);
  const suf = `_t${process.pid}`;
  const objs = json<any[]>('series/el-pueblooculto/objects.json').map((o) => ({ ...o, id: o.id + suf }));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'series.json'), JSON.stringify({ ...SERIES, id: tmp }));
  fs.writeFileSync(path.join(dir, 'objects.json'), JSON.stringify(objs));
  const s = synthetic();
  s.series = tmp;
  s.id = `${tmp}-ep01`;
  const file = path.join(dir, 'scripts', 'ep01.script.json');
  const original = JSON.stringify(s, null, 2);
  fs.writeFileSync(file, original);
  const rel = path.relative(ROOT, file);
  try {
    // sin plan: el pañuelo queda pendiente (set sin poste) → no se sustituye
    const r1 = await adaptScriptFile(rel, { write: true, by: 'Prueba' });
    assert.ok(r1.errors.some((e) => /pendientes/.test(e)), r1.errors.join('; ') + JSON.stringify(r1.after) + r1.pending.join(' / '));
    assert.equal(fs.readFileSync(file, 'utf8'), original);
    // con el plan y aceptando el aviso de la señal (se ve en inserto): archiva, sustituye y recompila
    const r2 = await adaptScriptFile(rel, { write: true, by: 'Prueba', plan: { ...PLAN, vars: { [`senal_desvio${suf}`]: { destino_antiguo: 'LA CRUZ' } } }, acceptPending: true });
    assert.deepEqual(r2.errors, []);
    assert.ok(r2.archived && fs.existsSync(path.join(ROOT, r2.archived)), 'versión anterior archivada');
    assert.equal(fs.readFileSync(path.join(ROOT, r2.archived!), 'utf8'), original);
    assert.ok(r2.episode && fs.existsSync(path.join(ROOT, r2.episode)));
    const after = JSON.parse(fs.readFileSync(file, 'utf8')) as ScriptDef;
    assert.deepEqual(invariantProblems(s, after), []);
    assert.ok(after.objects?.some((o) => o.object === `comanda_amarillenta${suf}`));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    for (const d of ['memoria', 'estructuras']) fs.rmSync(path.join(ROOT, 'data', d, tmp), { recursive: true, force: true });
    unregisterObjects(objs.map((o) => o.id));
  }
  assert.equal(readLedger().length, ledger0, 'sin gasto');
});
