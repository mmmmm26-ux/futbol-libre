/**
 * Revisión factual, separada de la revisión de ficción.
 *
 * La fábrica NO tiene una herramienta para leer fuentes externas y comprobar que dicen lo afirmado.
 * Por eso: (1) cada afirmación importante debe declararse en `claims` con su tipo y sus fuentes;
 * (2) un «hecho» sin fuente, o con fuente que ninguna persona revisó (`verifiedBy`), BLOQUEA la
 * producción hasta que una persona la verifique (`factory claims verify`) o la reformule como
 * hipótesis/leyenda; (3) frases que parecen afirmaciones fácticas y no están declaradas se señalan.
 * Nunca se inventan referencias: si faltan, se piden.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { readJson } from './validate';
import type { ScriptDef } from './script';
import type { MemoryFinding } from './memory';
import { genreOf } from './genres';

export const FACTUAL_TYPES: ScriptDef['contentType'][] = ['hecho_historico', 'divulgacion', 'leyenda'];

/** ¿Este guion necesita revisión factual? Por tipo de contenido o por el género de la serie. */
export const needsFactual = (s: ScriptDef) => FACTUAL_TYPES.includes(s.contentType) || genreOf(s.series).profile.factual;

// Señales de afirmación fáctica: años, cifras con unidad o porcentaje, atribuciones y fórmulas de certeza.
const FACTY = /\b(1[0-9]{3}|20[0-9]{2})\b|\b\d+(?:[.,]\d+)?\s*(?:%|por ciento|km|kil[oó]metros|metros|años|millones|mil|personas|muertos|grados)\b|\bseg[uú]n\b|\b(?:cient[ií]ficos|historiadores|estudios?|investigaciones?)\b|\b(?:est[aá] demostrado|se sabe que|en realidad|realmente ocurri[oó]|documentad[oa])\b/i;
const NARRATIVE_SPEAKERS = /^(narrador|narradora|narrator)$/i;

const words = (t: string) => new Set(t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[a-z0-9]{4,}/g) ?? []);
const covered = (line: string, claims: NonNullable<ScriptDef['claims']>) => {
  const w = words(line);
  return claims.some((c) => {
    const cw = words(c.text);
    let n = 0;
    for (const x of cw) if (w.has(x)) n++;
    return cw.size > 0 && n / Math.min(cw.size, w.size || 1) >= 0.5;
  });
};

export function factualCheck(s: ScriptDef): MemoryFinding[] {
  const out: MemoryFinding[] = [];
  const claims = s.claims ?? [];
  const sources = s.sources ?? [];
  const factual = needsFactual(s);

  if (!factual) {
    // Ficción: solo se vigila que no se presente como hecho (lo hace retentionCheck) y que las claims, si hay, sean coherentes.
    for (const c of claims.filter((x) => x.kind === 'hecho' && !(x.sources ?? []).length))
      out.push({ severity: 'major', code: 'hecho_sin_fuente', text: `Afirmación marcada como hecho sin fuente en una ficción: «${c.text.slice(0, 80)}». Márcala como ficción o aporta la fuente.` });
    return out;
  }

  if (s.contentType === 'ficcion_original')
    out.push({ severity: 'major', code: 'tipo_contenido', text: `La serie es de género con hechos (${genreOf(s.series).profile.label}) pero el guion se declara ficción original. Declara el tipo correcto o justifica la dramatización.` });
  if (!sources.length && s.contentType !== 'leyenda')
    out.push({ severity: 'blocking', code: 'sin_fuentes', text: 'Contenido con hechos sin ninguna fuente en "sources". La fábrica no puede verificar información externa: una persona debe aportar las fuentes.' });
  if (!claims.length)
    out.push({ severity: 'blocking', code: 'sin_afirmaciones', text: 'Faltan las afirmaciones ("claims") con su tipo (hecho, hipótesis, leyenda, ficción, opinión). Sin ellas no se puede distinguir lo comprobado de lo dramatizado.' });

  sources.forEach((src, i) => {
    if (!src.url && !src.title) out.push({ severity: 'major', code: 'fuente_incompleta', text: `La fuente ${i} no tiene título ni URL.` });
    else if (!src.url) out.push({ severity: 'minor', code: 'fuente_sin_url', text: `La fuente ${i} («${src.title}») no tiene URL: indica dónde consultarla (libro con edición y página, archivo…).` });
  });

  for (const c of claims) {
    const refs = (c.sources ?? []).filter((i) => Number.isInteger(i) && i >= 0 && i < sources.length);
    if ((c.sources ?? []).length !== refs.length) out.push({ severity: 'major', code: 'fuente_inexistente', text: `«${c.text.slice(0, 60)}» cita una fuente que no está en "sources".` });
    if (c.kind === 'hecho') {
      if (!refs.length) out.push({ severity: 'blocking', code: 'afirmacion_sin_fuente', text: `Hecho sin fuente: «${c.text.slice(0, 100)}». Aporta la fuente o márcalo como hipótesis/leyenda.` });
      else if (!c.verifiedBy) out.push({ severity: 'blocking', code: 'afirmacion_no_verificada', text: `Hecho con fuente que ninguna persona revisó: «${c.text.slice(0, 100)}». La fábrica no lee las fuentes: verifica con \`factory claims verify ${s.series}/${s.id} ${c.id} --by <nombre>\`.` });
    }
    if (s.contentType === 'leyenda' && c.kind === 'hecho' && !refs.length)
      out.push({ severity: 'major', code: 'leyenda_como_hecho', text: `En una leyenda, «${c.text.slice(0, 60)}» se presenta como hecho sin fuente: usa kind "leyenda".` });
  }

  for (const sc of s.scenes)
    for (const l of sc.lines)
      if (NARRATIVE_SPEAKERS.test(l.speaker) && FACTY.test(l.text) && !covered(l.text, claims))
        out.push({ severity: 'major', code: 'afirmacion_no_registrada', text: `Parece una afirmación fáctica y no está en "claims": «${l.text.slice(0, 100)}».`, scenes: [sc.id] });
  return out;
}

/** Marca una afirmación como verificada por una persona (la única forma de que un «hecho» deje de bloquear). */
export function verifyClaim(scriptFile: string, claimId: string, by: string, note?: string): ScriptDef {
  if (!by || by.trim().length < 2) throw new Error('Indica quién verificó la fuente (--by nombre).');
  const abs = path.resolve(ROOT, scriptFile);
  const s = readJson<ScriptDef>(abs);
  const c = (s.claims ?? []).find((x) => x.id === claimId);
  if (!c) throw new Error(`No existe la afirmación ${claimId} en ${scriptFile}.`);
  if (!(c.sources ?? []).length) throw new Error('Esa afirmación no tiene fuente: añade la fuente antes de verificarla.');
  c.verifiedBy = by.trim();
  c.verifiedAt = new Date().toISOString();
  if (note) c.note = note;
  fs.writeFileSync(abs, JSON.stringify(s, null, 2) + '\n');
  return s;
}

export const FACTUAL_RULES = `## VERACIDAD (contenido histórico, científico, filosófico, cultural o leyendas)
- Declara en "claims" cada afirmación importante: {"id","text","kind":"hecho|hipotesis|leyenda|ficcion|opinion","sources":[índices de "sources"]}.
- "hecho" solo si una fuente de "sources" lo respalda. NUNCA inventes fuentes, autores, fechas, cifras ni citas: si no tienes fuente, usa "hipotesis" o "leyenda", o no lo afirmes.
- Las leyendas se cuentan como leyendas («se cuenta que…»). Las dramatizaciones se nombran como tales.
- No pongas "verifiedBy": solo una persona lo marca tras comprobar la fuente.`;
