/**
 * Comprobaciones gratuitas de objetos narrativos (sin red ni créditos).
 *
 * - `captionSubstitutes`: un rótulo en pantalla que DESCRIBE un objeto («Se ve la señal con las
 *   iniciales E.F.», «La comanda: Elías F.») en lugar de mostrarlo. Es bloqueante: el objeto se
 *   muestra con un objeto del catálogo y un plano "object" o "insert", o la escena se reescribe.
 * - `outlineResourceFindings`: antes de escribir el guion audiovisual, la estructura declara los
 *   objetos físicos que la historia necesita (`props`) y se comprueba que existan en el catálogo.
 * - `scriptShowsProps`: el guion declara y muestra en pantalla los objetos de la estructura.
 */
import type { MemoryFinding } from './memory';
import type { ScriptDef } from './script';
import type { StoryOutline } from './outline';
import { OBJECTS, objectsForSeries } from '../../src/objects/registry';
import { parseHeldObject, type DataObject } from '../../src/objects/types';

/** Sustantivos de objetos físicos que, si la imagen no los muestra, el espectador no ve. */
export const OBJECT_NOUNS =
  /(?<![\p{L}\p{N}_])(se[ñn]al(?:es)?|letreros?|r[oó]tulos?|carteles?|pa[ñn]uelos?|comandas?|notas?|cartas?|sobres?|papel(?:es)?|documentos?|fotograf[ií]as?|fotos?|retratos?|firmas?|iniciales|recibos?|tickets?|boletos?|libretas?|cuadernos?|diarios?|mapas?|llaves?|anillos?|collares?|medallas?|relojes?|tel[eé]fonos?|auriculares?|placas?|l[aá]pidas?|cintas?|mu[ñn]ecas?|cuchillos?|machetes?|botellas?|frascos?|cajas?|maletas?|peri[oó]dicos?|recortes?|actas?|certificados?|postales?)(?![\p{L}\p{N}_])/iu;

/** Rótulos que narran lo que debería verse («Se ve…», «Primer plano de…»). */
const DESCRIPTIVE = /^\s*(se\s+ve|vemos|se\s+lee|leemos|se\s+muestra|primer\s+plano|plano\s+de|detalle\s+de|inserto|en\s+pantalla|aparece|muestra|imagen\s+de|close[-\s]?up)\b/i;

const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Objetos del catálogo (de la serie o comunes) que un texto nombra por sus palabras clave o su nombre. */
export function objectsNamedIn(text: string, series: string): DataObject[] {
  const t = ` ${norm(text)} `;
  // Ordenados por la primera mención: «Comanda: … E.F.» es la comanda aunque «E.F.» sea también clave de la señal.
  const first = (o: DataObject) =>
    Math.min(
      ...[...(o.keywords ?? []), o.name].map((k) => {
        const w = norm(k).trim();
        if (w.length < 3) return Infinity;
        const m = new RegExp(`(^|[^a-z0-9ñ])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9ñ]|$)`).exec(t);
        return m ? m.index : Infinity;
      }),
    );
  return objectsForSeries(series)
    .map((o) => ({ o, at: first(o) }))
    .filter((x) => x.at < Infinity)
    .sort((a, b) => a.at - b.at)
    .map((x) => x.o);
}

function captionTexts(s: ScriptDef): { scene: string; shot: number; text: string; framing: string }[] {
  const out: { scene: string; shot: number; text: string; framing: string }[] = [];
  for (const sc of s.scenes)
    sc.shots.forEach((h, i) => {
      for (const o of h.overlays ?? []) if (o.type === 'caption' && typeof o.props?.text === 'string') out.push({ scene: sc.id, shot: i + 1, text: o.props.text as string, framing: h.framing });
    });
  return out;
}

/** Rótulos que describen o sustituyen un objeto narrativo en lugar de mostrarlo. Bloqueante. */
export function captionSubstitutes(s: ScriptDef): MemoryFinding[] {
  const out: MemoryFinding[] = [];
  for (const c of captionTexts(s)) {
    const named = objectsNamedIn(c.text, s.series);
    const noun = c.text.match(OBJECT_NOUNS)?.[0];
    const descriptive = DESCRIPTIVE.test(c.text);
    // Un rótulo de apoyo sobre un plano que YA muestra el objeto está permitido (no lo sustituye).
    if (!descriptive && (c.framing === 'object' || c.framing === 'insert')) continue;
    if (!descriptive && !named.length && !noun) continue;
    const fix = named.length
      ? `Muéstralo: declara el objeto «${named[0].id}» en "objects" y usa un plano "insert" (o "object") con subject = esa instancia.`
      : noun
        ? `No existe un objeto «${noun}» en el catálogo de la serie: créalo (series/${s.series}/objects.json, «factory objects sync») o reescribe la escena para que no dependa de él.`
        : 'Muestra lo que el rótulo describe con un objeto del catálogo y un plano "insert", o quita el rótulo.';
    out.push({
      severity: 'blocking',
      code: 'rotulo_sustituye_objeto',
      text: `${c.scene}, plano ${c.shot}: el rótulo «${c.text}» ${descriptive ? 'describe lo que debería verse' : `nombra ${named.length ? `«${named[0].name}»` : `«${noun}»`} en lugar de mostrarlo`}. ${fix}`,
      scenes: [c.scene],
    });
  }
  return out;
}

/** Recursos de la estructura: cada objeto físico que la historia necesita existe en el catálogo. */
export function outlineResourceFindings(o: StoryOutline, series: string): MemoryFinding[] {
  const out: MemoryFinding[] = [];
  const available = objectsForSeries(series);
  const ids = new Set(available.map((x) => x.id));
  const list = available.length ? available.map((x) => x.id).join(', ') : 'ninguno';
  for (const p of o.props ?? []) {
    if (!p.object) out.push({ severity: 'blocking', code: 'recurso_inexistente', text: `La estructura necesita «${p.what}» (${p.id}) y no indica qué objeto del catálogo lo muestra (disponibles: ${list}). Créalo antes de escribir el guion audiovisual o cambia la pista.` });
    else if (!ids.has(p.object)) out.push({ severity: 'blocking', code: 'recurso_inexistente', text: `La estructura necesita el objeto «${p.object}» (${p.what}), que no existe en el catálogo de la serie (disponibles: ${list}). Créalo (series/${series}/objects.json) o cambia la pista.` });
  }
  // Pistas y revelaciones que dependen de un objeto físico sin recurso declarado.
  const covered = (text: string) => (o.props ?? []).some((p) => norm(text).includes(norm(p.what).split(/\s+/)[0] ?? '') || (p.object && objectsNamedIn(text, series).some((x) => x.id === p.object)));
  for (const c of [...(o.clues ?? []).map((x) => ({ id: x.id, text: x.text })), ...(o.reveals ?? []).map((x) => ({ id: x.id, text: x.text }))]) {
    const named = objectsNamedIn(c.text, series);
    if (named.length) {
      if (!(o.props ?? []).some((p) => named.some((n) => n.id === p.object)))
        out.push({ severity: 'major', code: 'objeto_sin_declarar', text: `${c.id} («${c.text}») depende de «${named[0].name}»: decláralo en "props" con object «${named[0].id}» para que el guion lo muestre.` });
      continue;
    }
    const noun = c.text.match(OBJECT_NOUNS)?.[0];
    if (noun && !covered(c.text))
      out.push({ severity: 'major', code: 'objeto_sin_recurso', text: `${c.id} («${c.text}») depende de «${noun}» y no hay ningún objeto del catálogo para mostrarlo (disponibles: ${list}). Si es un objeto físico que debe verse, créalo antes del guion audiovisual; si no, ignora este aviso.` });
  }
  return out;
}

/** El guion declara y muestra en pantalla los objetos que la estructura aprobada necesita. */
export function scriptShowsProps(s: ScriptDef): MemoryFinding[] {
  const out: MemoryFinding[] = [];
  const props = s.outline?.props ?? [];
  if (!props.length) return out;
  const inst = new Map((s.objects ?? []).map((o) => [o.id, o.object]));
  const shown = new Set<string>();
  for (const sc of s.scenes) {
    for (const h of sc.shots) if ((h.framing === 'insert' || h.framing === 'object') && h.subject && inst.has(h.subject)) shown.add(inst.get(h.subject)!);
    for (const b of sc.beats ?? []) for (const id of [b.pickUp, b.place?.object, b.observe, typeof b.hangUp === 'string' ? b.hangUp : undefined]) if (id && inst.has(id)) shown.add(inst.get(id)!);
  }
  const declared = new Set(inst.values());
  for (const p of props) {
    if (!p.object || !OBJECTS[p.object]) continue; // ya lo señala la estructura
    if (!declared.has(p.object)) out.push({ severity: 'blocking', code: 'objeto_no_mostrado', text: `La estructura necesita «${p.what}» (objeto ${p.object}) y el guion no lo coloca en ningún set ("objects").` });
    else if (!shown.has(p.object)) out.push({ severity: 'major', code: 'objeto_no_mostrado', text: `«${p.what}» (${p.object}) está en el set pero ningún plano lo encuadra ni ningún personaje lo usa: el espectador puede no verlo. Usa un plano "insert" u "object".` });
  }
  return out;
}

/** Recursos de objetos que el guion usa y no existen (para el director audiovisual). */
export function missingObjectResources(s: ScriptDef): string[] {
  const missing: string[] = [];
  const inst = new Set((s.objects ?? []).map((o) => o.id));
  for (const o of s.objects ?? []) if (!OBJECTS[o.object]) missing.push(`objeto «${o.object}»`);
  for (const sc of s.scenes) {
    for (const b of [...Object.values(sc.blocking ?? {}), ...(sc.beats ?? [])])
      if (typeof b.hold === 'string' && b.hold.startsWith('obj:') && !OBJECTS[parseHeldObject(b.hold)!.id]) missing.push(`objeto «${parseHeldObject(b.hold)!.id}»`);
    for (const b of sc.beats ?? [])
      for (const id of [b.pickUp, b.place?.object, b.observe, typeof b.hangUp === 'string' ? b.hangUp : undefined, ...(b.objects ?? []).map((x) => x.id)])
        if (id && !inst.has(id)) missing.push(`instancia de objeto «${id}» (no declarada en "objects")`);
    for (const h of sc.shots) if ((h.framing === 'insert' || h.framing === 'object') && !inst.has(h.subject ?? '')) missing.push(`instancia de objeto «${h.subject ?? ''}» (plano ${h.framing})`);
  }
  return [...new Set(missing)];
}
