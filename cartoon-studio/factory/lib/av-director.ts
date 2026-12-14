/**
 * Director audiovisual: revisión del guion ANTES de gastar en audio y de renderizar.
 * Sin costo: lee el guion, el catálogo de recursos y los guiones anteriores de la serie.
 *
 * Comprueba correspondencia narración-imagen, continuidad espacial (marcas y desplazamientos),
 * expresiones y lenguaje corporal frente a la emoción de la escena, variedad de encuadres, ritmo,
 * movimientos sin justificación, silencios, música y efectos, legibilidad de subtítulos, consistencia
 * estética, patrones visuales repetidos entre episodios y recursos que no existen en el catálogo.
 * Solo usa recursos disponibles: lo que falta se señala, no se inventa.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { catalog } from './catalog';
import { loadScripts } from './continuity';
import { estimateTimes } from './genres';
import type { MemoryFinding } from './memory';
import type { ScriptDef, ScriptShot } from './script';
import { readJson } from './validate';
import { captionSubstitutes, missingObjectResources } from './object-checks';

export interface AvReport {
  script: string;
  at: string;
  findings: MemoryFinding[];
  stats: { shots: number; estDuration: number; avgShot: number; longestShot: number; framings: Record<string, number>; moves: Record<string, number>; silences: number; scenesWithoutSound: number };
  missing: string[];
}

// Palabras de la narración → recurso visual que debería verse en la escena.
const SET_WORDS: Record<string, RegExp> = {
  peephole_view: /\bmirilla\b/i,
  swamp_cemetery: /\b(cementerio|pantano)\b/i,
  tomb_stairs: /\b(cripta|escalera de piedra)\b/i,
  pupuseria_interior: /\b(pupuser[ií]a|plancha|mostrador)\b/i,
  village_night: /\b(pueblo|calle)\b/i,
};
const PROP_WORDS: Record<string, RegExp> = {
  rag: /\btrapo\b/i,
  lantern: /\b(linterna|farol|l[aá]mpara)\b/i,
  spool: /\bcarrete\b/i,
  coin: /\bmonedas?\b/i,
  spatula: /\besp[aá]tula\b/i,
};
const NEG = /miedo|terror|angustia|tensi[oó]n|pavor|inquiet|horror|suspenso|p[aá]nico|amenaza|desconcierto|escalofr/i;
const POS = /humor|alegr|ternura|calidez|alivio|cotidian|calma/i;
const CONTRAST = /contraste|iron[ií]a|humor negro|falsa calma|alivio/i;
const POS_EXPR = new Set(['smile', 'content']);
const NEG_EXPR = new Set(['scared', 'terrified', 'frozen', 'shouting', 'worried', 'grim']);
const CALM_SCENE = /contexto|calma|ternura|cotidian|humor/i;

/** Tamaño de plano; los encuadres con nombre del set («set») cuentan cada uno como distinto. */
const frameOf = (h: ScriptShot) => (h.framing === 'set' ? `set:${h.subject ?? ''}` : h.framing);
const shotKey = (h: ScriptShot) => `${frameOf(h)}:${h.subject ?? ''}:${h.move ?? 'static'}`;
const inc = (o: Record<string, number>, k: string) => (o[k] = (o[k] ?? 0) + 1);

export function avReview(s: ScriptDef, opts: { previous?: ScriptDef[]; file?: string } = {}): AvReport {
  const cat = catalog();
  const out: MemoryFinding[] = [];
  const missing = new Set<string>();
  const setType = new Map(s.sets.map((x) => [x.id, x.type]));
  const setIds = new Set(cat.sets.map((x) => x.id));
  const setMarks = new Map(cat.sets.map((x) => [x.id, new Set(Object.keys((x as { marks?: Record<string, unknown> }).marks ?? {}))]));
  const actions = new Set(cat.actions);
  const exprs = new Set(cat.expressions);
  const props = new Set<string>(cat.props);
  const grades = new Set<string>(cat.grades);
  const transitions = new Set<string>(cat.transitions);
  const chars = new Set(cat.characters.map((c) => c.id));

  // --- Recursos que faltan
  for (const x of s.sets) if (!setIds.has(x.type)) missing.add(`escenario «${x.type}»`);
  for (const a of s.actors) if (!chars.has(a.character)) missing.add(`personaje «${a.character}»`);
  for (const sc of s.scenes) {
    for (const b of [...Object.values(sc.blocking ?? {}), ...(sc.beats ?? [])]) {
      if (b.action && !actions.has(b.action)) missing.add(`acción «${b.action}»`);
      if (b.expression && !exprs.has(b.expression)) missing.add(`expresión «${b.expression}»`);
      if (b.hold && !b.hold.startsWith('obj:') && !props.has(b.hold.split('@')[0])) missing.add(`objeto «${b.hold}»`);
    }
    for (const h of sc.shots) {
      if (h.grade && !grades.has(h.grade)) missing.add(`etalonaje «${h.grade}»`);
      for (const t of [h.transitionIn, h.transitionOut]) if (t && !transitions.has(t)) missing.add(`transición «${t}»`);
    }
  }
  for (const m of missingObjectResources(s)) missing.add(m);
  // Rótulos que describen un objeto en vez de mostrarlo (bloqueante: el guionista no puede sustituir objetos por texto).
  out.push(...captionSubstitutes(s));
  if (missing.size) out.push({ severity: 'blocking', code: 'recurso_inexistente', text: `Recursos que no existen en el catálogo (hay que crearlos por código o cambiar el guion): ${[...missing].join(', ')}.` });

  // --- Ritmo y variedad de encuadres
  const est = estimateTimes(s);
  const framings: Record<string, number> = {};
  const moves: Record<string, number> = {};
  const all: { scene: string; shot: ScriptShot; dur: number }[] = [];
  s.scenes.forEach((sc, i) => {
    const dur = est.scenes[i].end - est.scenes[i].start;
    const n = Math.max(1, sc.shots.length);
    for (const h of sc.shots) {
      inc(framings, frameOf(h));
      inc(moves, h.move ?? 'static');
      all.push({ scene: sc.id, shot: h, dur: dur / n });
    }
    if (!sc.shots.length) out.push({ severity: 'blocking', code: 'escena_sin_planos', text: `La escena ${sc.id} no tiene planos.`, scenes: [sc.id] });
    if (dur / n > 4.5) out.push({ severity: 'major', code: 'plano_largo', text: `La escena ${sc.id} dura ~${dur.toFixed(1)} s con ${sc.shots.length} plano(s): ~${(dur / n).toFixed(1)} s por plano. Cambia la composición cada 2–3 s.`, scenes: [sc.id] });
  });
  const avgShot = all.length ? est.duration / all.length : 0;
  const longestShot = Math.max(0, ...all.map((x) => x.dur));
  if (avgShot > 3.5) out.push({ severity: 'major', code: 'ritmo_lento', text: `Plano medio de ~${avgShot.toFixed(1)} s (estimado): para vertical corto se busca un cambio visual cada 2–3 s.` });
  let run = 1;
  for (let i = 1; i < all.length; i++) {
    const same = shotKey(all[i].shot) === shotKey(all[i - 1].shot) && (all[i].shot.set ?? '') === (all[i - 1].shot.set ?? '');
    if (same) out.push({ severity: 'minor', code: 'plano_repetido', text: `Dos planos seguidos idénticos (${shotKey(all[i].shot)}) en ${all[i - 1].scene}→${all[i].scene}: el corte no aporta.`, scenes: [all[i].scene] });
    run = frameOf(all[i].shot) === frameOf(all[i - 1].shot) ? run + 1 : 1;
    if (run === 4) out.push({ severity: 'major', code: 'encuadre_monotono', text: `Cuatro planos seguidos en «${frameOf(all[i].shot)}» hasta ${all[i].scene}: alterna tamaños de plano.`, scenes: [all[i].scene] });
  }
  if (Object.keys(framings).length < 3 && all.length >= 6) out.push({ severity: 'major', code: 'poca_variedad', text: `Solo ${Object.keys(framings).length} tamaños de plano en ${all.length} planos.` });

  // --- Movimiento con justificación
  const moving = all.filter((x) => (x.shot.move ?? 'static') !== 'static').length;
  if (all.length >= 8 && moving / all.length > 0.9) out.push({ severity: 'minor', code: 'movimiento_constante', text: `${moving} de ${all.length} planos tienen movimiento de cámara: sin planos quietos, el movimiento deja de significar.` });
  s.scenes.forEach((sc) => {
    const calm = CALM_SCENE.test(`${sc.function} ${sc.emotion}`) && !NEG.test(sc.emotion);
    const violent = sc.shots.filter((h) => h.move === 'pushInFast' || (h.shake ?? 0) > 0 || (h.dutch ?? 0) !== 0);
    if (calm && violent.length) out.push({ severity: 'minor', code: 'movimiento_sin_justificar', text: `Escena ${sc.id} («${sc.emotion}») con cámara agresiva (pushInFast, temblor o plano holandés) sin motivo narrativo.`, scenes: [sc.id] });
  });

  // --- Expresiones y lenguaje corporal frente a la emoción
  for (const sc of s.scenes) {
    const ctx = `${sc.function} ${sc.emotion}`;
    const used = [...Object.values(sc.blocking ?? {}), ...(sc.beats ?? [])].map((b) => b.expression).filter((e): e is string => !!e);
    if (NEG.test(sc.emotion) && !CONTRAST.test(ctx) && used.some((e) => POS_EXPR.has(e)))
      out.push({ severity: 'minor', code: 'expresion_incoherente', text: `Escena ${sc.id} busca «${sc.emotion}» y un personaje sonríe (${used.filter((e) => POS_EXPR.has(e)).join(', ')}). Si es un contraste deliberado, dilo en la función de la escena.`, scenes: [sc.id] });
    if (POS.test(sc.emotion) && !NEG.test(sc.emotion) && !CONTRAST.test(ctx) && used.some((e) => NEG_EXPR.has(e)))
      out.push({ severity: 'minor', code: 'expresion_incoherente', text: `Escena ${sc.id} busca «${sc.emotion}» con expresiones de miedo (${used.filter((e) => NEG_EXPR.has(e)).join(', ')}).`, scenes: [sc.id] });
    const actorsInScene = s.actors.filter((a) => a.set === sc.set).map((a) => a.id);
    const acting = new Set([...Object.keys(sc.blocking ?? {}), ...(sc.beats ?? []).map((b) => b.actor).filter(Boolean)]);
    if (actorsInScene.length && sc.lines.some((l) => actorsInScene.includes(l.speaker)) && !actorsInScene.some((a) => acting.has(a)))
      out.push({ severity: 'minor', code: 'personaje_inmovil', text: `En ${sc.id} un personaje habla sin acción, expresión ni bloqueo: se verá rígido.`, scenes: [sc.id] });
  }

  // --- Continuidad espacial: marcas existentes en el set de la escena
  // Cada actor vive en su set: la marca se busca en el set del actor (no en el de la escena).
  const actorSet = new Map(s.actors.map((a) => [a.id, setType.get(a.set) ?? '']));
  for (const sc of s.scenes) {
    const used: [string | undefined, string][] = [
      ...Object.entries(sc.blocking ?? {}).filter(([, b]) => b.mark).map(([a, b]) => [a, b.mark!] as [string, string]),
      ...(sc.beats ?? []).filter((b) => typeof b.moveTo === 'string').map((b) => [b.actor, b.moveTo as string] as [string | undefined, string]),
    ];
    for (const [actor, m] of used) {
      const type = (actor && actorSet.get(actor)) || setType.get(sc.set) || '';
      const marks = setMarks.get(type);
      if (marks?.size && !marks.has(m)) out.push({ severity: 'blocking', code: 'marca_inexistente', text: `La marca «${m}» no existe en el escenario ${type} (${sc.id}${actor ? ', ' + actor : ''}).`, scenes: [sc.id] });
    }
  }

  // --- Narración ↔ imagen
  s.scenes.forEach((sc, i) => {
    const visible = new Set<string>([setType.get(sc.set) ?? '', ...sc.shots.map((h) => setType.get(h.set ?? '') ?? '')]);
    const next = s.scenes[i + 1];
    if (next) visible.add(setType.get(next.set) ?? '');
    const held = new Set([...Object.values(sc.blocking ?? {}), ...(sc.beats ?? [])].map((b) => b.hold).filter((h): h is string => !!h));
    for (const l of sc.lines.filter((x) => /narrador|narradora/i.test(x.speaker))) {
      for (const [type, re] of Object.entries(SET_WORDS))
        if (re.test(l.text) && !visible.has(type) && s.sets.some((x) => x.type === type))
          out.push({ severity: 'minor', code: 'narracion_sin_imagen', text: `${sc.id}: la narración nombra «${l.text.match(re)![0]}» y la imagen no lo muestra en esa escena ni en la siguiente.`, scenes: [sc.id] });
      for (const [prop, re] of Object.entries(PROP_WORDS))
        if (re.test(l.text) && !held.has(prop))
          out.push({ severity: 'minor', code: 'narracion_sin_imagen', text: `${sc.id}: la narración nombra «${l.text.match(re)![0]}» y ningún personaje lo sostiene en la escena.`, scenes: [sc.id] });
    }
  });

  // --- Silencios, música y efectos
  const silences = est.scenes.filter((x) => x.endPad >= 0.6 || x.maxGap >= 1).length;
  if (silences === 0 && est.duration > 30) out.push({ severity: 'minor', code: 'sin_silencios', text: 'Ningún silencio dramático (pausa ≥ 1 s o endPad ≥ 0,6 s): el episodio no respira.' });
  if (!s.music?.length) out.push({ severity: 'major', code: 'sin_musica', text: 'No hay música definida.' });
  let quiet = 0;
  let scenesWithoutSound = 0;
  for (const sc of s.scenes) {
    const hasSound = (sc.sfx ?? []).length > 0;
    if (!hasSound) scenesWithoutSound++;
    quiet = hasSound ? 0 : quiet + 1;
    if (quiet === 3) out.push({ severity: 'minor', code: 'sin_ambiente', text: `Tres escenas seguidas sin efectos de sonido hasta ${sc.id}.`, scenes: [sc.id] });
  }
  if (s.sfx) for (const sc of s.scenes) for (const f of sc.sfx ?? []) if (!s.sfx[f.sound]) out.push({ severity: 'blocking', code: 'sonido_inexistente', text: `${sc.id} usa el sonido «${f.sound}», que no está definido en "sfx".`, scenes: [sc.id] });

  // --- Subtítulos
  for (const sc of s.scenes) {
    if (sc.subtitles === 'none' && sc.lines.length) out.push({ severity: 'major', code: 'sin_subtitulos', text: `${sc.id} tiene diálogo sin subtítulos.`, scenes: [sc.id] });
    for (const l of sc.lines) {
      const cps = 14.5 * (l.tempo ?? 1);
      if (l.text.length > 110 && !/[.,;:!?…]/.test(l.text.slice(20, -5))) out.push({ severity: 'minor', code: 'subtitulo_largo', text: `${sc.id}: frase de ${l.text.length} caracteres sin pausas: el subtítulo será difícil de leer.`, scenes: [sc.id] });
      if (cps > 17.5) out.push({ severity: 'minor', code: 'subtitulo_rapido', text: `${sc.id}: tempo ${l.tempo} (~${cps.toFixed(0)} caracteres/s) dificulta leer el subtítulo.`, scenes: [sc.id] });
    }
  }

  // --- Consistencia estética
  const usedGrades = new Set(all.map((x) => x.shot.grade).filter((g): g is string => !!g && g !== 'none' && g !== 'freeze'));
  if (usedGrades.size > 3) out.push({ severity: 'minor', code: 'estetica_inconsistente', text: `${usedGrades.size} etalonajes distintos (${[...usedGrades].join(', ')}): el look de la serie se diluye.` });

  // --- Patrones visuales repetidos entre episodios
  const seq = (x: ScriptDef) => x.scenes.flatMap((sc) => sc.shots.map((h) => `${frameOf(h)}/${h.move ?? 'static'}`));
  const mine = seq(s);
  for (const p of opts.previous ?? []) {
    const theirs = seq(p);
    const n = Math.min(8, mine.length, theirs.length);
    if (n >= 6 && mine.slice(0, n).join('|') === theirs.slice(0, n).join('|'))
      out.push({ severity: 'minor', code: 'patron_visual_repetido', text: `Los primeros ${n} planos repiten la misma secuencia de encuadres y movimientos que ${p.id}.` });
    const endA = s.scenes.at(-1)?.shots.at(-1);
    const endB = p.scenes.at(-1)?.shots.at(-1);
    if (endA && endB && endA.grade === 'freeze' && endB.grade === 'freeze' && s.decision && p.decision && s.decision.options.map((o) => o.icon).join() === p.decision.options.map((o) => o.icon).join())
      out.push({ severity: 'minor', code: 'cierre_repetido', text: `El cierre (imagen congelada + decisión con los mismos íconos) es idéntico al de ${p.id}.` });
  }

  return {
    script: opts.file ?? `${s.series}/${s.id}`,
    at: new Date().toISOString(),
    findings: out,
    stats: { shots: all.length, estDuration: Math.round(est.duration * 10) / 10, avgShot: Math.round(avgShot * 100) / 100, longestShot: Math.round(longestShot * 10) / 10, framings, moves, silences, scenesWithoutSound },
    missing: [...missing],
  };
}

/** Revisión de un archivo de guion, comparando con los episodios anteriores de su serie. */
export function avReviewFile(scriptFile: string): AvReport {
  const s = readJson<ScriptDef>(path.resolve(ROOT, scriptFile));
  const previous = loadScripts(s.series).filter((p) => p.id !== s.id && (p.number ?? 0) < (s.number ?? 1e9));
  return avReview(s, { previous, file: scriptFile });
}

export function saveAvReport(r: AvReport, production: string): string {
  const f = path.join(ROOT, 'productions', production, 'direccion-audiovisual.json');
  fs.writeFileSync(f, JSON.stringify(r, null, 2) + '\n');
  return path.relative(ROOT, f).split(path.sep).join('/');
}
