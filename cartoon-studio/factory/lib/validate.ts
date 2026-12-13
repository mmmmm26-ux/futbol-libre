/**
 * Validador de episodios. Detecta, ANTES de gastar créditos o renderizar:
 *  - referencias rotas (líneas, efectos, música, sets, personajes, acciones, expresiones, objetos)
 *  - expresiones de tiempo mal formadas o con anclas inexistentes (incluidas palabras "n1[palabra]")
 *  - escenas o planos imposibles de renderizar y problemas de ritmo
 *  - con audio generado: duración real, planos demasiado largos o cortos, voces solapadas,
 *    gancho tardío, silencios, desfase con la duración objetivo.
 */
import fs from 'node:fs';
import { EXPR, buildTimeline, normWord } from '../../pipeline/lib/build-timeline';
import type { AudioManifest, EpisodeDef, SeriesDef, TimeExpr } from '../../src/engine/types';
import { catalog, EASES, type Catalog } from './catalog';
import { OBJECTS } from '../../src/objects/registry';
import { objectVars } from '../../src/objects/NarrativeObject';
import { parseHeldObject } from '../../src/objects/types';

export type Severity = 'error' | 'warning' | 'info';
export interface Issue {
  severity: Severity;
  where: string;
  message: string;
}
export interface ValidationReport {
  episode: string;
  ok: boolean;
  errors: number;
  warnings: number;
  issues: Issue[];
  stats: Record<string, number | string>;
}

const TAG = /\[[^\]]*\]/g;
const spokenText = (s: string) => s.replace(TAG, ' ').replace(/\s+/g, ' ').trim();
const wordsOf = (s: string) => spokenText(s).split(/\s+/).map(normWord).filter(Boolean);

/** Velocidad media de lectura en español (caracteres hablados por segundo), solo para estimar. */
export const SPANISH_CHARS_PER_SEC = 14.5;

export function estimateSpeechSeconds(text: string, tempo = 1): number {
  const t = spokenText(text);
  const pauses = (t.match(/\.\.\.|…/g) ?? []).length * 0.45 + (t.match(/[.!?]/g) ?? []).length * 0.18;
  return t.length / SPANISH_CHARS_PER_SEC / tempo + pauses;
}

export function validateEpisode(
  series: SeriesDef,
  ep: EpisodeDef,
  manifest?: AudioManifest | null,
  cat: Catalog = catalog(),
): ValidationReport {
  const issues: Issue[] = [];
  const err = (where: string, message: string) => issues.push({ severity: 'error', where, message });
  const warn = (where: string, message: string) => issues.push({ severity: 'warning', where, message });
  const info = (where: string, message: string) => issues.push({ severity: 'info', where, message });

  const actionSet = new Set(cat.actions);
  const exprSet = new Set(cat.expressions);
  const propSet = new Set(cat.props);
  const objById = new Map(cat.objects.map((o) => [o.id, o]));
  const charSet = new Set(cat.characters.map((c) => c.id));
  const setTypes = new Map(cat.sets.map((s) => [s.id, s]));
  const overlaySet = new Set(cat.overlays);
  const fxSet = new Set(cat.voiceFx);

  // ---------------- serie
  if (ep.series !== series.id) err('episode.series', `El episodio dice "${ep.series}" pero la serie es "${series.id}".`);
  if (series.style?.look && !cat.looks.includes(series.style.look)) err('series.style.look', `Estética "${series.style.look}" no existe (${cat.looks.join(', ')}).`);
  for (const [id, c] of Object.entries(series.cast ?? {})) {
    if (!c.voice?.voiceId) err(`cast.${id}`, 'Falta voice.voiceId.');
    if (c.character && !charSet.has(c.character)) err(`cast.${id}`, `Personaje "${c.character}" no registrado.`);
    if (c.fx && !fxSet.has(c.fx)) err(`cast.${id}`, `Efecto de voz "${c.fx}" no existe (${cat.voiceFx.join(', ')}).`);
  }

  // ---------------- anclas conocidas
  const lineIds = new Set(Object.keys(ep.lines ?? {}));
  const sceneIds = new Set<string>();
  const sfxIds = new Set(Object.keys(ep.sfx ?? {}));
  const musicIds = new Set((ep.music ?? []).map((m) => m.id));
  for (const sc of ep.scenes ?? []) {
    if (sceneIds.has(sc.id)) err(`scene.${sc.id}`, 'Id de escena duplicado.');
    sceneIds.add(sc.id);
  }

  const checkTime = (where: string, expr: TimeExpr | undefined, local: string[] = []) => {
    if (expr === undefined) return;
    if (typeof expr === 'number') {
      if (!Number.isFinite(expr)) err(where, `Tiempo no numérico: ${expr}`);
      return;
    }
    const m = EXPR.exec(expr);
    if (!m) {
      err(where, `Expresión de tiempo inválida "${expr}". Usa número o "ancla.start|end|mid±n".`);
      return;
    }
    const anchor = m[1];
    const w = /^([A-Za-z_][\w-]*)\[([^\]]+)\]$/.exec(anchor);
    if (w) {
      const [, line, word] = w;
      const def = ep.lines?.[line];
      if (!def) return err(where, `"${expr}": la línea "${line}" no existe.`);
      const words = wordsOf(def.ttsText ?? def.text);
      if (/^\d+$/.test(word)) {
        if (Number(word) >= words.length) err(where, `"${expr}": la línea ${line} solo tiene ${words.length} palabras.`);
      } else if (!words.includes(normWord(word))) {
        err(where, `"${expr}": la palabra "${word}" no está en la línea ${line} ("${spokenText(def.text)}").`);
      }
      return;
    }
    const known =
      local.includes(anchor) ||
      lineIds.has(anchor) ||
      sceneIds.has(anchor) ||
      sfxIds.has(anchor) ||
      musicIds.has(anchor) ||
      [...sceneIds].some((s) => [...sfxIds].some((x) => anchor === `${x}_${s}`));
    if (!known) err(where, `"${expr}": ancla "${anchor}" desconocida.`);
  };

  // ---------------- líneas
  const usedLines = new Map<string, number>();
  for (const [id, l] of Object.entries(ep.lines ?? {})) {
    const where = `lines.${id}`;
    if (!series.cast?.[l.speaker]) err(where, `Hablante "${l.speaker}" no está en el reparto de la serie.`);
    if (!l.text?.trim()) err(where, 'Texto vacío.');
    const tts = l.ttsText ?? l.text;
    if ((tts.match(/\[/g) ?? []).length !== (tts.match(/\]/g) ?? []).length) err(where, 'Corchetes de etiquetas desbalanceados en ttsText.');
    if (l.fx && !fxSet.has(l.fx)) err(where, `Efecto de voz "${l.fx}" no existe (${cat.voiceFx.join(', ')}).`);
    if (l.tempo !== undefined && (l.tempo < 0.7 || l.tempo > 1.5)) warn(where, `tempo ${l.tempo} fuera del rango recomendado 0.7–1.5 (suena artificial).`);
    if (l.ttsText && spokenText(l.ttsText).replace(/[.,…]/g, '') !== spokenText(l.text).replace(/[.,…]/g, '') && /\d/.test(l.text) !== /\d/.test(l.ttsText))
      info(where, 'ttsText difiere del texto: los subtítulos mostrarán el texto hablado (ttsText sin etiquetas).');
    const ws = wordsOf(tts);
    for (const e of l.emphasis ?? []) if (!ws.includes(normWord(e))) warn(where, `Palabra destacada "${e}" no aparece en el texto hablado.`);
    const sp = spokenText(tts);
    if (sp.length > 260) warn(where, `Línea larga (${sp.length} caracteres): divídela para controlar ritmo y planos.`);
  }

  // ---------------- efectos y música
  for (const [id, s] of Object.entries(ep.sfx ?? {})) {
    if (!s.prompt?.trim()) err(`sfx.${id}`, 'Falta prompt.');
    if (s.duration !== undefined && (s.duration < 0.5 || s.duration > 30)) err(`sfx.${id}`, `Duración ${s.duration}s fuera de 0.5–30 s.`);
  }
  for (const m of ep.music ?? []) {
    checkTime(`music.${m.id}.from`, m.from);
    checkTime(`music.${m.id}.to`, m.to);
    if ((m.volume ?? 1) > 0.75) warn(`music.${m.id}`, `Volumen ${m.volume} alto: puede tapar las voces (recomendado ≤ 0.6).`);
  }

  // ---------------- sets y actores
  const instIds = new Set<string>();
  for (const inst of ep.sets ?? []) {
    const where = `sets.${inst.id}`;
    instIds.add(inst.id);
    const mod = setTypes.get(inst.type);
    if (!mod) {
      err(where, `Tipo de set "${inst.type}" no registrado (${[...setTypes.keys()].join(', ')}).`);
      continue;
    }
    const keys = new Set([...mod.stateKeys, ...mod.eventKeys]);
    (inst.state ?? []).forEach((k, i) => {
      checkTime(`${where}.state[${i}].at`, k.at);
      if (k.ease && !(EASES as readonly string[]).includes(k.ease)) err(`${where}.state[${i}]`, `ease "${k.ease}" inválido.`);
      for (const name of Object.keys(k)) {
        if (['at', 'blend', 'ease'].includes(name)) continue;
        if (keys.size && !keys.has(name)) warn(`${where}.state[${i}]`, `Clave "${name}" no la usa el set ${inst.type} (${[...keys].join(', ')}).`);
      }
    });
    const objIds = new Set<string>();
    for (const ob of inst.objects ?? []) {
      const ow = `${where}.objects.${ob.id}`;
      if (objIds.has(ob.id)) err(ow, `Instancia de objeto "${ob.id}" repetida en el set.`);
      objIds.add(ob.id);
      const o = objById.get(ob.object);
      if (!o) {
        err(ow, `Objeto narrativo "${ob.object}" no existe (${[...objById.keys()].join(', ') || 'ninguno'}).`);
        continue;
      }
      if (o.sets.length && !o.sets.includes(inst.type)) err(ow, `El objeto "${o.id}" no pertenece al set ${inst.type} (sets: ${o.sets.join(', ')}).`);
      if (o.series !== '_comun' && o.series !== ep.series) err(ow, `El objeto "${o.id}" es de la serie ${o.series}; cópialo a series/${ep.series}/objects.json o usa uno común.`);
      const def = OBJECTS[o.id];
      const vars = { ...(def?.vars ?? {}), ...(ob.vars ?? {}) };
      const missingVars = def ? objectVars(def).filter((v) => !(v in vars)) : [];
      if (missingVars.length) err(ow, `Faltan valores para las variables de texto ${missingVars.map((v) => `{${v}}`).join(', ')} del objeto "${o.id}" (dalos en "vars").`);
      if (ob.x < -200 || ob.x > mod.width + 200 || ob.y < -200 || ob.y > mod.height + 200) warn(ow, `Posición (${ob.x}, ${ob.y}) fuera del set ${mod.id}.`);
      for (const st of [ob.state, ...(ob.track ?? []).map((k) => k.state)]) if (st && !o.states.includes(st)) err(ow, `Estado "${st}" no existe en ${o.id} (${o.states.join(', ') || 'sin estados'}).`);
      (ob.track ?? []).forEach((k, i) => {
        checkTime(`${ow}.track[${i}].at`, k.at);
        if (k.ease && !(EASES as readonly string[]).includes(k.ease)) err(`${ow}.track[${i}]`, `ease "${k.ease}" inválido.`);
      });
    }
    for (const a of inst.actors ?? []) {
      const aw = `${where}.actors.${a.id}`;
      if (!charSet.has(a.character)) err(aw, `Personaje "${a.character}" no registrado (${[...charSet].join(', ')}).`);
      if (a.x < -1500 || a.x > mod.width + 1500 || a.y < 0 || a.y > mod.height + 1500) warn(aw, `Posición inicial (${a.x}, ${a.y}) muy fuera del set.`);
      (a.track ?? []).forEach((it, i) => {
        const iw = `${aw}.track[${i}]`;
        checkTime(`${iw}.at`, it.at);
        checkTime(`${iw}.until`, it.until);
        if (it.action && !actionSet.has(it.action)) err(iw, `Acción "${it.action}" no existe (${[...actionSet].join(', ')}).`);
        if (it.expression && !exprSet.has(it.expression)) err(iw, `Expresión "${it.expression}" no existe (${[...exprSet].join(', ')}).`);
        if (it.hold) {
          const held = parseHeldObject(it.hold);
          const [name, st] = held ? [`obj:${held.id}`, held.state ?? undefined] : it.hold.split('@');
          if (held) {
            const o = objById.get(held.id);
            if (!o) err(iw, `Objeto narrativo "${held.id}" no existe (objects.json; ${[...objById.keys()].join(', ') || 'ninguno'}).`);
            else {
              if (!o.holdable) err(iw, `El objeto "${o.id}" no se puede sostener (holdable).`);
              if (st && !o.states.includes(st)) err(iw, `Estado "${st}" no existe en ${o.id} (${o.states.join(', ') || 'sin estados'}).`);
            }
          } else if (!propSet.has(name as (typeof cat.props)[number])) err(iw, `Objeto "${name}" no existe (${cat.props.join(', ')}; objetos narrativos: obj:<id>).`);
        }
        if (it.moveTo && (it.duration ?? 0) < 0) err(iw, 'Duración de moveTo negativa.');
        if (it.ease && !(EASES as readonly string[]).includes(it.ease)) err(iw, `ease "${it.ease}" inválido.`);
      });
    }
  }

  // ---------------- escenas y planos
  if (!ep.scenes?.length) err('scenes', 'El episodio no tiene escenas.');
  let usesChoice = false;
  for (const sc of ep.scenes ?? []) {
    const sw = `scene.${sc.id}`;
    for (const ref of sc.lines ?? []) {
      if (!lineIds.has(ref.line)) err(sw, `Línea "${ref.line}" no definida.`);
      usedLines.set(ref.line, (usedLines.get(ref.line) ?? 0) + 1);
      checkTime(`${sw}.lines.${ref.line}.at`, ref.at, ['scene']);
    }
    for (const ref of sc.sfx ?? []) {
      if (!sfxIds.has(ref.sound)) err(sw, `Efecto "${ref.sound}" no definido en "sfx".`);
      checkTime(`${sw}.sfx.${ref.sound}.at`, ref.at, ['scene']);
      checkTime(`${sw}.sfx.${ref.sound}.until`, ref.until, ['scene']);
      if ((ref.volume ?? 1) > 1.2) warn(sw, `Volumen de ${ref.sound} > 1.2 puede saturar.`);
    }
    checkTime(`${sw}.end`, sc.end, ['scene']);
    if (!sc.shots?.length) err(sw, 'La escena no tiene planos.');
    for (const [i, sh] of (sc.shots ?? []).entries()) {
      const hw = `${sw}.shot.${sh.id ?? i}`;
      checkTime(`${hw}.at`, sh.at, ['scene']);
      if (!instIds.has(sh.set)) err(hw, `Set "${sh.set}" no está declarado en "sets".`);
      if (!sh.camera?.length) err(hw, 'Falta la cámara (al menos una clave).');
      const mod = setTypes.get((ep.sets ?? []).find((s) => s.id === sh.set)?.type ?? '');
      for (const [ci, c] of (sh.camera ?? []).entries()) {
        checkTime(`${hw}.camera[${ci}].at`, c.at, ['scene', 'shot']);
        if (!(c.zoom > 0)) err(`${hw}.camera[${ci}]`, `zoom debe ser > 0 (es ${c.zoom}).`);
        if (mod) {
          const halfW = 540 / c.zoom;
          const halfH = 960 / c.zoom;
          if (c.x - halfW < -200 || c.x + halfW > mod.width + 200 || c.y - halfH < -200 || c.y + halfH > mod.height + 200)
            warn(`${hw}.camera[${ci}]`, `El encuadre (${c.x}, ${c.y}, zoom ${c.zoom}) sale del set ${mod.id} (${mod.width}×${mod.height}): se verá fondo vacío.`);
        }
      }
      for (const tr of [sh.transitionIn, sh.transitionOut]) if (tr && !cat.transitions.includes(tr.type as never)) err(hw, `Transición "${tr.type}" no existe (${cat.transitions.join(', ')}).`);
      if (sh.grade && !cat.grades.includes(sh.grade as never)) err(hw, `Etalonaje "${sh.grade}" no existe (${cat.grades.join(', ')}).`);
      for (const o of sh.overlays ?? []) {
        if (!overlaySet.has(o.type)) err(hw, `Overlay "${o.type}" no existe (${[...overlaySet].join(', ')}).`);
        if (o.type === 'choice') usesChoice = true;
        if (o.type === 'objectInsert') {
          const ob = objById.get(String(o.props?.object ?? ''));
          if (!ob) err(hw, `Inserto: el objeto "${o.props?.object}" no existe (${[...objById.keys()].join(', ') || 'ninguno'}).`);
          else if (o.props?.state && !ob.states.includes(String(o.props.state))) err(hw, `Inserto: estado "${o.props.state}" no existe en ${ob.id}.`);
        }
        checkTime(`${hw}.overlay.${o.type}.at`, o.at, ['scene', 'shot']);
        checkTime(`${hw}.overlay.${o.type}.until`, o.until, ['scene', 'shot']);
        for (const [k, v] of Object.entries(o.props ?? {})) if (k.endsWith('Time')) checkTime(`${hw}.overlay.${o.type}.${k}`, v as TimeExpr, ['scene', 'shot']);
      }
      for (const s of sh.shake ?? []) checkTime(`${hw}.shake.at`, s.at, ['scene', 'shot']);
    }
  }
  for (const id of lineIds) {
    const n = usedLines.get(id) ?? 0;
    if (n === 0) warn(`lines.${id}`, 'Línea definida pero no usada en ninguna escena (gastaría créditos).');
    if (n > 1) warn(`lines.${id}`, `Línea usada ${n} veces.`);
  }
  if (usesChoice) {
    if (!ep.decision) err('decision', 'Hay un overlay "choice" pero falta "decision".');
    else {
      if ((ep.decision.options ?? []).length < 2) err('decision', 'La decisión necesita al menos 2 opciones.');
      for (const o of ep.decision.options ?? []) if (o.icon && !cat.choiceIcons.includes(o.icon as never)) warn('decision', `Ícono "${o.icon}" no existe (${cat.choiceIcons.join(', ')}).`);
    }
  }

  // ---------------- estimación de duración sin audio
  const estSpeech = Object.entries(ep.lines ?? {}).reduce((acc, [, l]) => {
    const tempo = l.tempo ?? series.cast?.[l.speaker]?.tempo ?? 1;
    return acc + estimateSpeechSeconds(l.ttsText ?? l.text, tempo);
  }, 0);
  const stats: Record<string, number | string> = {
    lines: lineIds.size,
    scenes: sceneIds.size,
    shots: (ep.scenes ?? []).reduce((a, s) => a + (s.shots?.length ?? 0), 0),
    sfx: sfxIds.size,
    music: musicIds.size,
    estimatedSpeechSeconds: Math.round(estSpeech * 10) / 10,
  };
  const target = ep.targetDuration;
  if (target && estSpeech > target.max * 1.05) warn('targetDuration', `La voz estimada (~${stats.estimatedSpeechSeconds}s) ya supera el máximo ${target.max}s: recorta el guion antes de generar audio.`);

  // ---------------- con audio: timeline real
  const hasAudio = manifest && Object.keys(ep.lines ?? {}).every((id) => manifest.lines[id]);
  const hasErrors = issues.some((i) => i.severity === 'error');
  if (hasAudio && !hasErrors) {
    try {
      const tl = buildTimeline(series, ep, manifest!, { allowMissingMusic: true });
      stats.duration = Math.round(tl.duration * 100) / 100;
      if (target && (tl.duration < target.min - 0.5 || tl.duration > target.max + 0.5))
        warn('timeline', `Duración real ${stats.duration}s fuera del objetivo ${target.min}–${target.max}s.`);
      const firstSpeech = Math.min(...tl.lines.map((l) => l.start));
      if (firstSpeech > 1.2) warn('timeline', `La primera voz empieza en ${firstSpeech.toFixed(2)}s: el gancho debe arrancar antes de 1 s.`);
      for (const sh of tl.shots) {
        const d = sh.end - sh.start;
        if (d < 0.35) warn(`shot.${sh.id}`, `Plano de ${d.toFixed(2)}s: demasiado corto para leerse.`);
        if (d > 6 && !sh.overlays.some((o) => o.type === 'choice')) warn(`shot.${sh.id}`, `Plano de ${d.toFixed(1)}s sin cambio de composición (objetivo: 2–3 s, máx. ~6 s).`);
      }
      const sorted = [...tl.lines].sort((a, b) => a.start - b.start);
      for (let i = 1; i < sorted.length; i++)
        if (sorted[i].start < sorted[i - 1].end - 0.05) warn(`line.${sorted[i].id}`, `Se solapa con ${sorted[i - 1].id} (${(sorted[i - 1].end - sorted[i].start).toFixed(2)}s).`);
      const avgShot = tl.duration / tl.shots.length;
      stats.avgShotSeconds = Math.round(avgShot * 100) / 100;
      if (avgShot > 3.5) warn('timeline', `Plano medio de ${avgShot.toFixed(1)}s: el formato pide cambios cada 2–3 s.`);
      if (!manifest || (ep.music ?? []).some((m) => !manifest.music?.[m.id])) info('music', 'Música aún no generada: la validación de mezcla se hará tras "audio".');
    } catch (e) {
      err('timeline', `No se pudo construir el timeline: ${(e as Error).message}`);
    }
  } else if (!hasAudio) {
    info('audio', 'Sin audio generado: validación estática (sin duraciones reales).');
  }

  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;
  return { episode: ep.id, ok: errors === 0, errors, warnings, issues, stats };
}

export function formatReport(r: ValidationReport): string {
  const icon = { error: '✖', warning: '⚠', info: 'ℹ' } as const;
  const lines = [`Validación de ${r.episode}: ${r.ok ? 'OK' : 'CON ERRORES'} (${r.errors} errores, ${r.warnings} avisos)`];
  for (const i of r.issues) lines.push(`  ${icon[i.severity]} [${i.where}] ${i.message}`);
  lines.push(`  Estadísticas: ${Object.entries(r.stats).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  return lines.join('\n');
}

export function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}
