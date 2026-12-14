/**
 * Adaptador gratuito de guiones a los objetos narrativos (sin API ni créditos).
 *
 * Toma un guion YA escrito (p. ej. uno que sustituyó objetos por rótulos sobre escenarios
 * equivocados) y lo pasa a los recursos nuevos sin volver a generarlo:
 *  - rótulos que nombran o describen un objeto → plano "insert" del objeto (rótulo eliminado);
 *  - «colgó el teléfono» → golpe hangUp (acción, estado del teléfono y sonido sincronizados);
 *  - «ató el pañuelo» → golpe place con tie (si la escena ocurre donde hay un poste);
 *  - «comanda»/«señal» nombradas sin imagen → plano del objeto;
 *  - con un plan (decisión humana): mover escenas de set, valores de los textos, golpes extra.
 *
 * Conserva SIEMPRE: el texto de todas las líneas (y por tanto el audio ya generado), la estructura
 * narrativa aprobada, los personajes, la decisión y sus consecuencias. La memoria no se toca.
 * Si alguno de esos invariantes cambia, el resultado se rechaza.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { SETS } from '../../src/engine/registry';
import { OBJECTS } from '../../src/objects/registry';
import { lookFor, objectVars } from '../../src/objects/NarrativeObject';
import type { DataObject } from '../../src/objects/types';
import type { SeriesDef } from '../../src/engine/types';
import { compileScript, type Beat, type ScriptDef, type ScriptObject, type ScriptScene, type ScriptShot } from './script';
import { captionSubstitutes, missingObjectResources, objectsNamedIn, OBJECT_NOUNS, scriptShowsProps } from './object-checks';
import { validateEpisode, readJson } from './validate';
import { loadObjectsFromDisk } from './objects';
import { loadCharactersFromDisk } from './characters';
import type { MemoryFinding } from './memory';
import { estimateTimes } from './genres';
import type { TimeExpr } from '../../src/engine/types';

export interface AdaptPlan {
  /** Valores de los textos por objeto del catálogo: {"comanda_amarillenta": {"nombre": "…", "fecha": "…"}}. */
  vars?: Record<string, Record<string, string>>;
  /** Escenas que pasan a otro set (decisión humana): {"s3": {"set": "camino_rural", "marks": {"elias": "desvio"}}}. */
  scenes?: Record<string, { set: string; marks?: Record<string, string> }>;
  /** Golpes extra (se añaden tal cual y se validan): [{"scene": "s4", "beat": {...}}]. */
  beats?: { scene: string; beat: Beat }[];
  /** Rótulos que se conservan (texto exacto), p. ej. lugar y hora. */
  keepCaptions?: string[];
  /** Sustantivo → objeto del catálogo, si la detección automática no basta: {"papelito": "comanda_amarillenta"}. */
  map?: Record<string, string>;
}

export interface AdaptReport {
  changes: string[];
  inferred: string[];
  pending: string[];
  before: MemoryFinding[];
  after: MemoryFinding[];
  errors: string[];
  ok: boolean;
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const lineId = (sc: ScriptScene, i: number) => sc.lines[i].id ?? `${sc.id}_l${i + 1}`;

const HANG_RE = /(?<![\p{L}\p{N}_])(colg[oó]|colgar|colgaba|cuelga|cuelgo|colgu[eé]|colgando)(?![\p{L}\p{N}_])/iu;
const TIE_RE = /(?<![\p{L}\p{N}_])(at[oó]|ata|atar|ataba|amarr[oó]|amarra|amarrar|anud[oó]|anuda|anudar)(?![\p{L}\p{N}_])/iu;
const PICK_RE = /(?<![\p{L}\p{N}_])(recog[ei]\p{L}*|levant[oóa]\p{L}*|tom[oóa]|encontr[oó]|hall[oó]|agarr[oóa]\p{L}*)(?![\p{L}\p{N}_])/iu;
const READ_RE = /(?<![\p{L}\p{N}_])(le[eí]\p{L}*|ley[oó]|mir[oóa]\p{L}*|observ\p{L}*)(?![\p{L}\p{N}_])/iu;
const DATE_RE = /(?<![\p{L}\p{N}_])(\d{1,2}\s*[/.-]\s*\d{1,2}\s*[/.-]\s*\d{2,4}|\d{1,2}\s+de\s+[a-záéíóú]+\s+(?:de\s+)?\d{4})(?![\p{L}\p{N}_])/iu;
const INITIALS_RE = /(?<![\p{L}\p{N}_])([A-ZÁÉÍÓÚÑ]\.\s?[A-ZÁÉÍÓÚÑ]\.)/u;
const QUOTED_RE = /[«"“]([^»"”]{2,40})[»"”]/;

/** Actores que aparecen en una escena (bloqueo, golpes y sujetos de planos). */
function sceneActors(s: ScriptDef, sc: ScriptScene): string[] {
  const ids = new Set(s.actors.map((a) => a.id));
  const out = new Set<string>([...Object.keys(sc.blocking ?? {}), ...(sc.beats ?? []).map((b) => b.actor ?? '')].filter((x) => ids.has(x)));
  for (const h of sc.shots) if (h.subject && ids.has(h.subject.split('@')[0])) out.add(h.subject.split('@')[0]);
  return [...out];
}

/** Infiere valores de texto a partir de un rótulo («Comanda: Elías F. — 14/03/1987»). Siempre marcados para verificar. */
function inferVars(def: DataObject, text: string): Record<string, string> {
  const want = objectVars(def).filter((v) => !(v in (def.vars ?? {})) || v === 'iniciales');
  const out: Record<string, string> = {};
  const t = text.replace(/\s+/g, ' ').trim();
  for (const v of want) {
    if (v === 'fecha' && DATE_RE.test(t)) out.fecha = t.match(DATE_RE)![1];
    else if (v === 'iniciales' && INITIALS_RE.test(t)) out.iniciales = t.match(INITIALS_RE)![1].replace(/\s/g, '');
    else if (v === 'nombre') {
      const m = /nombre\s*:?\s*([A-ZÁÉÍÓÚÑ][\wáéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][\wáéíóúñ.]*){0,2})/i.exec(t) ?? /\b([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ.]+)\b/.exec(t.replace(/^[^:]*:\s*/, ''));
      if (m) out.nombre = m[1].trim();
    } else if ((v === 'destino' || v === 'texto') && QUOTED_RE.test(t)) out[v] = t.match(QUOTED_RE)![1].trim();
  }
  return out;
}

/** Objeto del catálogo al que se refiere un texto (palabras clave, nombre o el mapa del plan). */
function objectFor(text: string, series: string, plan: AdaptPlan): DataObject | null {
  const named = objectsNamedIn(text, series);
  if (named.length) return named[0];
  const n = norm(text);
  for (const [noun, id] of Object.entries(plan.map ?? {})) if (n.includes(norm(noun)) && OBJECTS[id]) return OBJECTS[id];
  return null;
}

export function adaptScriptObjects(input: ScriptDef, plan: AdaptPlan = {}): { script: ScriptDef; report: Omit<AdaptReport, 'before' | 'after' | 'errors' | 'ok'> } {
  const s = clone(input);
  const changes: string[] = [];
  const inferred: string[] = [];
  const pending: string[] = [];
  s.objects ??= [];
  const setTypeOf = (id: string) => s.sets.find((x) => x.id === id)?.type ?? '';
  const allowed = (def: DataObject, type: string) => !def.sets?.length || def.sets.includes(type);

  const ensureSet = (type: string): string => {
    const found = s.sets.find((x) => x.type === type);
    if (found) return found.id;
    let id = type;
    while (s.sets.some((x) => x.id === id)) id += '_2';
    s.sets.push({ id, type });
    changes.push(`Se añade el escenario «${type}» (${id}) al guion.`);
    return id;
  };

  const ensureInstance = (def: DataObject, opts: { set?: string; near?: { x: number; y: number; facing: number }; onFloor?: boolean } = {}): ScriptObject => {
    const existing = s.objects!.find((o) => o.object === def.id);
    if (existing) return existing;
    let setId: string;
    let pos: { x: number; y: number } | undefined;
    const prefer = opts.set && allowed(def, setTypeOf(opts.set)) ? opts.set : undefined;
    if (def.home && !prefer) {
      setId = ensureSet(def.home.set);
      const mk = def.home.mark ? SETS[def.home.set]?.marks?.[def.home.mark] : undefined;
      pos = { x: def.home.x ?? mk?.x ?? 0, y: def.home.y ?? mk?.y ?? 0 };
    } else if (prefer) {
      setId = prefer;
      if (def.home && def.home.set === setTypeOf(prefer)) {
        const mk = def.home.mark ? SETS[def.home.set]?.marks?.[def.home.mark] : undefined;
        pos = { x: def.home.x ?? mk?.x ?? 0, y: def.home.y ?? mk?.y ?? 0 };
      }
    } else {
      setId = s.sets.find((x) => allowed(def, x.type))?.id ?? ensureSet(def.sets![0]);
    }
    if (!pos && opts.near) pos = opts.onFloor ? { x: opts.near.x + 170 * opts.near.facing, y: opts.near.y + 12 } : { x: opts.near.x + 230 * opts.near.facing, y: opts.near.y - 480 };
    if (!pos) {
      const mod = SETS[setTypeOf(setId)];
      const mk = mod?.marks ? Object.values(mod.marks)[0] : undefined;
      pos = { x: mk?.x ?? (mod?.width ?? 1080) / 2, y: mk?.y ?? (mod?.height ?? 1920) / 2 };
    }
    let id = def.id;
    while (s.objects!.some((o) => o.id === id)) id += '_2';
    const inst: ScriptObject = { id, object: def.id, set: setId, x: Math.round(pos.x), y: Math.round(pos.y) };
    if (opts.onFloor && def.kind === 'paper') Object.assign(inst, { rot: 78, scale: 0.42 });
    s.objects!.push(inst);
    changes.push(`Se coloca el objeto «${def.name}» (${id}) en ${setTypeOf(setId)} (${inst.x}, ${inst.y}).`);
    return inst;
  };
  /** Dónde colocar un objeto: junto al personaje (en el suelo) si en esa escena alguien lo recoge. */
  const placeFor = (def: DataObject, sc: ScriptScene): Parameters<typeof ensureInstance>[1] => {
    const who = sceneActors(s, sc)[0];
    const picks = def.holdable && who && sc.lines.some((l) => PICK_RE.test(l.text) && objectsNamedIn(l.text, s.series).some((d) => d.id === def.id));
    if (!picks) return { set: sc.set };
    return { set: s.actors.find((a) => a.id === who)!.set, near: actorPosOf(who, sc), onFloor: true };
  };
  const setVars = (inst: ScriptObject, vars: Record<string, string>, from: string) => {
    for (const [k, v] of Object.entries(vars)) {
      if (inst.vars?.[k]) continue;
      inst.vars = { ...(inst.vars ?? {}), [k]: v };
      inferred.push(`${inst.id}.{${k}} = «${v}» (deducido de ${from}; VERIFICA que es lo que dice el guion aprobado)`);
    }
  };
  /** Instante estimado (s desde el inicio de la escena) de una expresión de plano. */
  const estAt = (sc: ScriptScene, at: TimeExpr | undefined): number => {
    if (at === undefined) return 0;
    if (typeof at === 'number') return at;
    const est = estimateTimes(s);
    const si = s.scenes.indexOf(sc);
    const E = est.scenes[si];
    const m = /^([^[.]+)(?:\[([^\]]+)\])?(?:\.(start|end|mid))?([+-]\d+(?:\.\d+)?)?$/.exec(at.trim());
    if (!m || !E) return 0;
    const li = sc.lines.findIndex((_, i) => lineId(sc, i) === m[1]);
    if (li < 0) return 0;
    const L = E.lines[li];
    let t = m[3] === 'end' ? L.end : L.start;
    if (m[2]) {
      const k = L.text.toLowerCase().indexOf(m[2].toLowerCase());
      if (k >= 0) t = L.start + ((L.end - L.start) * k) / Math.max(1, L.text.length);
    }
    return t - E.start + (m[4] ? parseFloat(m[4]) : 0);
  };
  /** Añade un plano en su sitio cronológico; si ya hay uno casi en el mismo instante, lo sustituye (conserva transiciones). */
  const addShot = (sc: ScriptScene, shot: ScriptShot) => {
    const t = estAt(sc, shot.at);
    const near = sc.shots.findIndex((h, i) => i > 0 && Math.abs(estAt(sc, h.at) - t) < 0.4);
    if (near > 0) {
      const old = sc.shots[near];
      sc.shots[near] = { ...shot, at: old.at, ...(old.transitionIn ? { transitionIn: old.transitionIn } : {}), ...(old.transitionOut ? { transitionOut: old.transitionOut } : {}), ...(old.overlays?.length ? { overlays: old.overlays.filter((o) => o.type !== 'caption') } : {}) };
      return;
    }
    let idx = sc.shots.length;
    for (let i = 1; i < sc.shots.length; i++) if (estAt(sc, sc.shots[i].at) > t) {
      idx = i;
      break;
    }
    if (t <= 0.05) idx = Math.max(1, idx);
    sc.shots.splice(idx, 0, shot);
  };
  const actorPosOf = (actorId: string, sc: ScriptScene) => {
    const a = s.actors.find((x) => x.id === actorId)!;
    const b = sc.blocking?.[actorId];
    const mod = SETS[setTypeOf(a.set)];
    const mk = (b?.mark && mod?.marks?.[b.mark]) || (a.mark && mod?.marks?.[a.mark]) || undefined;
    return { x: b?.x ?? mk?.x ?? a.x ?? 0, y: b?.y ?? mk?.y ?? a.y ?? 0, facing: b?.facing ?? a.facing ?? 1 };
  };

  // 1. Escenas que una persona decidió mover de set (plan.scenes).
  for (const [sceneId, mv] of Object.entries(plan.scenes ?? {})) {
    const sc = s.scenes.find((x) => x.id === sceneId);
    const mod = SETS[mv.set];
    if (!sc) {
      pending.push(`plan.scenes: la escena ${sceneId} no existe.`);
      continue;
    }
    if (!mod) {
      pending.push(`plan.scenes.${sceneId}: el set «${mv.set}» no existe.`);
      continue;
    }
    const setId = ensureSet(mv.set);
    const oldSet = sc.set;
    const marks = Object.keys(mod.marks ?? {});
    const fixMark = (m: string | undefined, actor?: string) => (m && mod.marks?.[m] ? m : (actor && mv.marks?.[actor]) || marks[0]);
    const rename = new Map<string, string>();
    for (const actorId of sceneActors(s, sc)) {
      const a = s.actors.find((x) => x.id === actorId)!;
      if (a.set === setId) continue;
      let cid = `${actorId}_${mv.set.split('_')[0]}`;
      if (!s.actors.some((x) => x.id === cid)) {
        s.actors.push({ id: cid, character: a.character, set: setId, mark: mv.marks?.[actorId] ?? marks[0], ...(a.scale ? { scale: a.scale } : {}), facing: a.facing ?? 1 });
        changes.push(`El personaje de ${actorId} (${a.character}) aparece en ${mv.set} como ${cid}.`);
      } else cid = s.actors.find((x) => x.id === cid)!.id;
      rename.set(actorId, cid);
    }
    sc.set = setId;
    const blocking: ScriptScene['blocking'] = {};
    for (const [k, b] of Object.entries(sc.blocking ?? {})) blocking[rename.get(k) ?? k] = { ...b, ...(b.mark !== undefined || mv.marks?.[k] ? { mark: fixMark(mv.marks?.[k] ?? b.mark, k) } : {}) };
    for (const [k, cid] of rename) if (!blocking[cid]) blocking[cid] = { mark: fixMark(mv.marks?.[k], k) };
    sc.blocking = blocking;
    const keys = new Set(mod.stateKeys ?? []);
    const dropKeys = (st?: Record<string, unknown>) => {
      if (!st) return st;
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(st)) if (['blend', 'ease'].includes(k) || keys.has(k)) out[k] = v;
      return out as Record<string, number | string | boolean>;
    };
    if (sc.state) sc.state = dropKeys(sc.state);
    for (const b of sc.beats ?? []) {
      if (b.actor && rename.has(b.actor)) b.actor = rename.get(b.actor)!;
      if (typeof b.moveTo === 'string' && !mod.marks?.[b.moveTo]) b.moveTo = fixMark(b.moveTo);
      if (b.state && (!b.set || b.set === oldSet)) {
        b.state = dropKeys(b.state);
        delete b.set;
      }
    }
    for (const h of sc.shots) {
      if (h.set === oldSet) delete h.set;
      if (h.framing === 'set' && !mod.cameras?.[h.subject ?? '']) {
        h.subject = mod.cameras?.general ? 'general' : Object.keys(mod.cameras ?? {})[0];
      } else if (h.subject) {
        const [actorId, mark] = h.subject.split('@');
        if (rename.has(actorId)) h.subject = rename.get(actorId)! + (mark && mod.marks?.[mark] ? '@' + mark : '');
        else if (!s.actors.some((x) => x.id === actorId) && !mod.marks?.[h.subject]) h.subject = undefined;
      }
    }
    changes.push(`La escena ${sceneId} pasa de ${setTypeOf(oldSet) || oldSet} a ${mv.set} (decisión del plan).`);
  }

  // 2. Rótulos que sustituyen objetos → inserto del objeto.
  for (const sc of s.scenes) {
    sc.shots.forEach((h: ScriptShot, i) => {
      const caps = (h.overlays ?? []).filter((o) => o.type === 'caption' && typeof o.props?.text === 'string');
      for (const cap of caps) {
        const text = cap.props!.text as string;
        if ((plan.keepCaptions ?? []).includes(text)) continue;
        const flagged = captionSubstitutes({ ...s, scenes: [{ ...sc, shots: [{ ...h, framing: 'medium', overlays: [cap] }] }] }).length > 0;
        if (!flagged) continue;
        const def = objectFor(text, s.series, plan);
        if (!def) {
          pending.push(`${sc.id}, plano ${i + 1}: el rótulo «${text}» describe algo${text.match(OBJECT_NOUNS) ? ` («${text.match(OBJECT_NOUNS)![0]}»)` : ''} sin objeto en el catálogo. Crea el objeto o añádelo a plan.map, o consérvalo con plan.keepCaptions si es solo lugar/hora.`);
          continue;
        }
        const inst = ensureInstance(def, placeFor(def, sc));
        setVars(inst, inferVars(def, text), `el rótulo «${text}»`);
        if (def.kind === 'sign' && !allowed(def, setTypeOf(sc.set)))
          pending.push(`${sc.id}: «${def.name}» pertenece a ${def.home?.set ?? def.sets?.[0]} pero la escena ocurre en ${setTypeOf(sc.set)}; se muestra en un inserto. Para verla en su lugar, mueve la escena con plan.scenes {"${sc.id}": {"set": "${def.home?.set ?? def.sets?.[0]}"}}.`);
        h.overlays = (h.overlays ?? []).filter((o) => o !== cap);
        if (!h.overlays.length) delete h.overlays;
        h.framing = 'insert';
        h.subject = inst.id;
        if (def.focus) h.focus = true;
        delete h.dutch;
        changes.push(`${sc.id}, plano ${i + 1}: el rótulo «${text}» se sustituye por un inserto de «${def.name}».`);
      }
    });
  }

  // 3. Acciones que la narración cuenta y la imagen no mostraba.
  for (const sc of s.scenes) {
    const actors = sceneActors(s, sc);
    const type = setTypeOf(sc.set);
    sc.beats ??= [];
    sc.lines.forEach((l, li) => {
      const lid = lineId(sc, li);
      // Colgar el teléfono
      const hang = l.text.match(HANG_RE);
      if (hang && /tel[eé]fono|auricular|llamada|colg/i.test(l.text) && !sc.beats!.some((b) => b.hangUp)) {
        const holdsPhone = (id: string) => {
          const all = [sc.blocking?.[id], ...sc.beats!.filter((b) => b.actor === id)];
          return all.some((b) => b && ((b.action && /phone|handset/i.test(b.action)) || (typeof b.hold === 'string' && /receiver|handset|telefono/.test(b.hold))));
        };
        const who = actors.find(holdsPhone) ?? (actors.length === 1 ? actors[0] : undefined);
        if (!who) pending.push(`${sc.id}: «${l.text.slice(0, 60)}…» cuenta que alguien cuelga, pero no hay un personaje claro con el teléfono. Añádelo con plan.beats (hangUp).`);
        else {
          const mod = SETS[type];
          let target: true | string = true;
          if (!mod?.stateKeys?.includes('receiverOn')) {
            const tel = OBJECTS.telefono_pared;
            if (!tel) {
              pending.push(`${sc.id}: falta el objeto común telefono_pared para mostrar el teléfono.`);
              return;
            }
            const inst = ensureInstance(tel, { set: sc.set, near: actorPosOf(who, sc) });
            if (inst.set === sc.set && !inst.state) inst.state = 'descolgado';
            target = inst.id;
            // el auricular en la mano, del mismo teléfono (no el auricular rojo de otra serie)
            for (const b of [sc.blocking?.[who], ...sc.beats!.filter((x) => x.actor === who)])
              if (b && typeof b.hold === 'string' && /^(receiver|handset)/.test(b.hold)) {
                b.hold = 'obj:telefono_pared@auricular';
                changes.push(`${sc.id}: ${who} sostiene el auricular del teléfono de la escena.`);
              }
          }
          // quitar un receiverOn manual en la misma escena: ahora lo sincroniza el golpe
          for (const b of sc.beats!) if (b.state && 'receiverOn' in b.state) delete b.state.receiverOn;
          sc.beats!.push({ at: `${lid}[${hang[1]}]`, actor: who, hangUp: target, expression: sc.blocking?.[who]?.expression });
          if (!sc.beats![sc.beats!.length - 1].expression) delete sc.beats![sc.beats!.length - 1].expression;
          changes.push(`${sc.id}: ${who} cuelga el teléfono en «${hang[1]}» (acción, estado y sonido sincronizados).`);
          if (typeof target === 'string' && !sc.shots.some((h) => h.subject === target)) {
            addShot(sc, { at: `${lid}[${hang[1]}]`, framing: 'object', subject: target, move: 'static' });
            changes.push(`${sc.id}: plano del teléfono en el instante en que se cuelga.`);
          }
        }
      }
      // Atar el pañuelo (u otra tela) a un poste
      const tie = l.text.match(TIE_RE);
      const cloth = tie ? objectFor(l.text, s.series, plan) : null;
      if (tie && cloth && cloth.kind === 'cloth' && !sc.beats!.some((b) => b.place?.tie)) {
        const who = actors[0];
        const post = SETS[type]?.marks?.poste;
        if (!who) pending.push(`${sc.id}: «${l.text.slice(0, 60)}…» cuenta que se ata ${cloth.name}, pero no hay personaje en la escena.`);
        else if (!post) pending.push(`${sc.id}: «${l.text.slice(0, 60)}…»: se ata ${cloth.name} pero la escena ocurre en ${type}, sin poste. Para verlo, muévela al camino rural con plan.scenes {"${sc.id}": {"set": "camino_rural"}}.`);
        else {
          const inst = ensureInstance(cloth, { set: sc.set });
          inst.visible = false;
          const tiedState = Object.keys(cloth.states ?? {}).find((k) => lookFor(cloth, k).pose === 'tied');
          const folded = Object.keys(cloth.states ?? {}).find((k) => lookFor(cloth, k).pose === 'folded');
          sc.blocking ??= {};
          const b = (sc.blocking[who] ??= {});
          if (b.mark !== 'poste') {
            b.mark = 'poste';
            b.facing = 1;
            changes.push(`${sc.id}: ${who} se coloca junto al poste para atar ${cloth.name}.`);
          }
          b.hold = `obj:${cloth.id}${folded ? '@' + folded : ''}`;
          sc.beats!.push({ at: `${lid}[${tie[1]}]`, actor: who, place: { object: inst.id, x: inst.x, y: inst.y, ...(tiedState ? { state: tiedState } : {}), tie: true } });
          changes.push(`${sc.id}: ${who} ata ${cloth.name} al poste en «${tie[1]}».`);
          const w = l.text.match(/(?<![\p{L}\p{N}_])poste(?![\p{L}\p{N}_])/iu)?.[0];
          if (!sc.shots.some((h) => h.subject === inst.id)) {
            addShot(sc, { at: w ? `${lid}[${w}]` : `${lid}.end`, framing: 'object', subject: inst.id, move: 'static' });
            changes.push(`${sc.id}: plano del ${cloth.name.toLowerCase()} atado.`);
          }
        }
      }
      // Objetos nombrados sin imagen (comanda, señal…): plano del objeto en esa palabra.
      for (const def of objectsNamedIn(l.text, s.series)) {
        if (def.kind === 'cloth' || def.kind === 'phone') continue;
        const inst0 = s.objects!.find((o) => o.object === def.id);
        const shown = !!inst0 && sc.shots.some((h) => h.subject === inst0.id);
        if (def.kind === 'sign' && !allowed(def, type) && !shown) {
          pending.push(`${sc.id}: la narración nombra «${def.name}» pero la escena ocurre en ${type}. Para verla en su lugar, muévela con plan.scenes {"${sc.id}": {"set": "${def.home?.set ?? def.sets?.[0]}"}}; mientras tanto se muestra en un inserto.`);
        }
        const who = actors[0];
        const pick = def.holdable && who && PICK_RE.test(l.text) && !sc.beats!.some((b) => b.pickUp);
        const inst = ensureInstance(def, placeFor(def, sc));
        const word = (def.keywords ?? []).map((k) => l.text.match(new RegExp(`(?<![\\p{L}\\p{N}_])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'iu'))?.[0]).find(Boolean) ?? def.name.split(' ')[0];
        if (pick && inst.set === s.actors.find((a) => a.id === who)!.set) {
          sc.beats!.push({ at: `${lid}[${l.text.match(PICK_RE)![1]}]`, actor: who, pickUp: inst.id });
          changes.push(`${sc.id}: ${who} recoge «${def.name}».`);
          if (READ_RE.test(l.text)) sc.beats!.push({ at: `${lid}.end`, actor: who, observe: inst.id });
        }
        if (shown) continue;
        const framing = def.kind === 'paper' || def.kind === 'photo' || (def.kind === 'sign' && !allowed(def, type)) ? 'insert' : 'object';
        addShot(sc, { at: `${lid}[${word}]`, framing, subject: inst.id, ...(def.focus ? { focus: true } : {}), ...(framing === 'insert' ? {} : { move: 'pushIn' as const }) });
        changes.push(`${sc.id}: plano ${framing === 'insert' ? 'inserto' : 'de objeto'} de «${def.name}» en «${word}».`);
      }
    });
    if (!sc.beats.length) delete sc.beats;
  }

  // 4. Golpes extra y valores del plan.
  for (const { scene, beat } of plan.beats ?? []) {
    const sc = s.scenes.find((x) => x.id === scene);
    if (!sc) pending.push(`plan.beats: la escena ${scene} no existe.`);
    else {
      (sc.beats ??= []).push(beat);
      changes.push(`${scene}: golpe añadido por el plan (${Object.keys(beat).filter((k) => k !== 'at').join(', ')}).`);
    }
  }
  for (const [objId, vars] of Object.entries(plan.vars ?? {}))
    for (const inst of s.objects!.filter((o) => o.object === objId)) {
      inst.vars = { ...(inst.vars ?? {}), ...vars };
      changes.push(`${inst.id}: textos del plan (${Object.keys(vars).join(', ')}).`);
    }
  for (const inst of s.objects!) {
    const def = OBJECTS[inst.object];
    const miss = def ? objectVars(def).filter((v) => !(v in { ...(def.vars ?? {}), ...(inst.vars ?? {}) })) : [];
    if (miss.length) pending.push(`${inst.id}: faltan los textos ${miss.map((v) => `{${v}}`).join(', ')} (escríbelos en plan.vars.${inst.object}; no se inventan).`);
  }
  if (!s.objects.length) delete s.objects;
  return { script: s, report: { changes, inferred, pending } };
}

/** Lo que el adaptador nunca puede cambiar: texto, estructura aprobada, personajes y decisión. */
export function invariantProblems(before: ScriptDef, after: ScriptDef): string[] {
  const out: string[] = [];
  const lines = (s: ScriptDef) => JSON.stringify(s.scenes.map((sc) => [sc.id, sc.lines.map((l) => [l.id ?? '', l.speaker, l.text, l.tts ?? ''])]));
  if (lines(before) !== lines(after)) out.push('Cambió el texto o el orden de las líneas (el audio aprobado dejaría de servir).');
  if (JSON.stringify(before.outline ?? null) !== JSON.stringify(after.outline ?? null)) out.push('Cambió la estructura narrativa aprobada.');
  if (JSON.stringify(before.decision ?? null) !== JSON.stringify(after.decision ?? null)) out.push('Cambiaron las opciones de la decisión.');
  if (JSON.stringify(before.decisionConsequences ?? null) !== JSON.stringify(after.decisionConsequences ?? null)) out.push('Cambiaron las consecuencias de la decisión.');
  const chars = (s: ScriptDef) => JSON.stringify([...new Set(s.actors.map((a) => a.character))].sort());
  if (chars(before) !== chars(after)) out.push('Cambió el reparto de personajes.');
  for (const k of ['id', 'series', 'number', 'workingTitle', 'logline', 'structure', 'audienceBasis'] as const) if (JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null)) out.push(`Cambió «${k}».`);
  return out;
}

function objectFindings(s: ScriptDef, series: SeriesDef | null): MemoryFinding[] {
  const out: MemoryFinding[] = [...captionSubstitutes(s), ...scriptShowsProps(s)];
  for (const m of missingObjectResources(s)) out.push({ severity: 'blocking', code: 'recurso_inexistente', text: m });
  if (series) {
    try {
      const { episode, warnings } = compileScript(s, series);
      for (const w of warnings) out.push({ severity: 'major', code: 'compilador', text: w });
      for (const i of validateEpisode(series, episode, null).issues.filter((x) => x.severity === 'error')) out.push({ severity: 'blocking', code: 'validacion', text: `${i.where ? i.where + ': ' : ''}${i.message}` });
    } catch (e) {
      out.push({ severity: 'blocking', code: 'compilacion', text: (e as Error).message });
    }
  }
  return out;
}

/** Adapta un archivo de guion. Por defecto escribe <guion>.adaptado.json; con write, archiva la versión actual y la sustituye. */
export async function adaptScriptFile(file: string, opts: { plan?: AdaptPlan; write?: boolean; by?: string; acceptPending?: boolean } = {}): Promise<AdaptReport & { out?: string; archived?: string; episode?: string }> {
  loadCharactersFromDisk();
  loadObjectsFromDisk();
  const abs = path.resolve(ROOT, file);
  const before = readJson<ScriptDef>(abs);
  const seriesFile = path.join(ROOT, 'series', before.series, 'series.json');
  const series = fs.existsSync(seriesFile) ? readJson<SeriesDef>(seriesFile) : null;
  const { script, report } = adaptScriptObjects(before, opts.plan ?? {});
  const errors = invariantProblems(before, script);
  const beforeF = objectFindings(before, series);
  const afterF = objectFindings(script, series);
  const blocking = afterF.filter((f) => f.severity === 'blocking');
  const ok = !errors.length && !blocking.length;
  const res: AdaptReport & { out?: string; archived?: string; episode?: string } = { ...report, before: beforeF, after: afterF, errors, ok };
  if (errors.length) return res; // nunca se escribe un guion que rompe los invariantes
  if (opts.write) {
    if (!opts.by?.trim()) throw new Error('Indica quién aplica la adaptación (--by nombre).');
    if (!ok) {
      res.errors.push('No se sustituye el guion: quedan problemas bloqueantes (revisa «después» y «pendiente»). El borrador está en el .adaptado.json.');
    } else if (res.pending.length && !opts.acceptPending) {
      res.errors.push('No se sustituye el guion: hay decisiones pendientes (arriba). Resuélvelas en el plan o, si las aceptas tal cual, repite con --aceptar-pendientes.');
    } else {
      const { archiveScriptVersion } = await import('./review');
      res.archived = archiveScriptVersion(path.relative(ROOT, abs), `antes de adaptar a objetos narrativos (${opts.by})`);
      fs.writeFileSync(abs, JSON.stringify(script, null, 2) + '\n');
      const { compileScriptFile } = await import('../commands');
      res.episode = path.relative(ROOT, compileScriptFile(path.relative(ROOT, abs)).out).split(path.sep).join('/');
      res.out = path.relative(ROOT, abs).split(path.sep).join('/');
      return res;
    }
  }
  const out = abs.replace(/\.script\.json$/, '') + '.adaptado.json';
  fs.writeFileSync(out, JSON.stringify(script, null, 2) + '\n');
  res.out = path.relative(ROOT, out).split(path.sep).join('/');
  return res;
}
