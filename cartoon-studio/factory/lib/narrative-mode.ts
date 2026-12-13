/**
 * Modalidad narrativa de una serie: decide qué continuidad recibe el guionista y qué controles se aplican.
 *
 * - interactiva: la continuidad la deciden votos REALES del público; un capítulo a la vez.
 * - lineal: continuidad tradicional (planes de temporada, memoria completa).
 * - antologia: historias independientes con la misma identidad audiovisual; sin hechos ni reglas compartidas.
 * - independiente: videos autónomos; ni continuidad ni planes de temporada.
 *
 * Se guarda en series/<serie>/series.json → narrativeMode (lo cambia una persona). Si falta:
 * las series del canal «el-publico-decide» son interactivas; el resto, lineales (comportamiento anterior).
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../pipeline/lib/project';
import { channelForSeries } from './channels';

export type NarrativeMode = 'interactiva' | 'lineal' | 'antologia' | 'independiente';
export const NARRATIVE_MODES: Record<NarrativeMode, { label: string; description: string }> = {
  interactiva: { label: 'Serie interactiva', description: 'El público decide: se publica un capítulo, se espera el resultado real de la encuesta y solo entonces se escribe el siguiente.' },
  lineal: { label: 'Serie lineal', description: 'Continuidad tradicional: memoria completa y planes de temporada aprobados por una persona.' },
  antologia: { label: 'Antología', description: 'Historias independientes con la misma identidad audiovisual; no comparten acontecimientos ni reglas narrativas.' },
  independiente: { label: 'Video independiente', description: 'Contenido autónomo, sin continuidad ni temporadas.' },
};
export const isNarrativeMode = (v: unknown): v is NarrativeMode => typeof v === 'string' && v in NARRATIVE_MODES;

const seriesFile = (series: string) => path.join(ROOT, 'series', series, 'series.json');

export interface ModeInfo { mode: NarrativeMode; origin: 'serie' | 'canal' | 'defecto'; setBy?: string; setAt?: string }

export function narrativeModeInfo(series: string): ModeInfo {
  try {
    const s = JSON.parse(fs.readFileSync(seriesFile(series), 'utf8')) as { narrativeMode?: unknown; narrativeModeSetBy?: string; narrativeModeSetAt?: string };
    if (isNarrativeMode(s.narrativeMode)) return { mode: s.narrativeMode, origin: 'serie', setBy: s.narrativeModeSetBy, setAt: s.narrativeModeSetAt };
  } catch {
    /* serie sin series.json: se usa el canal o el valor por defecto */
  }
  return channelForSeries(series)?.id === 'el-publico-decide' ? { mode: 'interactiva', origin: 'canal' } : { mode: 'lineal', origin: 'defecto' };
}
export const narrativeModeOf = (series: string): NarrativeMode => narrativeModeInfo(series).mode;
/** Antología y video independiente: sin hechos compartidos entre episodios. */
export const isStandalone = (series: string): boolean => ['antologia', 'independiente'].includes(narrativeModeOf(series));

/** Cambio por una persona: solo toca los campos de la modalidad en series.json (el resto se conserva tal cual). */
export function setNarrativeMode(series: string, mode: string, by: string): ModeInfo {
  if (!isNarrativeMode(mode)) throw new Error(`Modalidad desconocida: ${mode}. Usa ${Object.keys(NARRATIVE_MODES).join(', ')}.`);
  if (!by || by.trim().length < 2) throw new Error('Indica quién cambia la modalidad.');
  const f = seriesFile(series);
  if (!fs.existsSync(f)) throw new Error(`No existe la serie ${series}.`);
  const s = JSON.parse(fs.readFileSync(f, 'utf8')) as Record<string, unknown>;
  s.narrativeMode = mode;
  s.narrativeModeSetBy = by.trim().slice(0, 60);
  s.narrativeModeSetAt = new Date().toISOString();
  fs.writeFileSync(f, JSON.stringify(s, null, 2) + '\n');
  return narrativeModeInfo(series);
}

/** Texto para guionista, crítico y director. */
export function modeForPrompt(series: string): string {
  const m = narrativeModeOf(series);
  if (m === 'lineal') return '';
  const rules: Record<Exclude<NarrativeMode, 'lineal'>, string> = {
    interactiva: 'Serie INTERACTIVA: cada capítulo continúa SOLO desde la opción que ganó en la votación real del capítulo anterior. Nada de la rama perdedora ocurrió. No se planifican acontecimientos que dependan de votaciones futuras.',
    antologia: 'ANTOLOGÍA: esta historia es independiente. Comparte identidad audiovisual (tono, look, voces) con la serie, pero NO acontecimientos, personajes con historia previa ni reglas narrativas de otros episodios. No exijas ni uses continuidad con otros episodios; los anteriores solo sirven para no repetirlos.',
    independiente: 'VIDEO INDEPENDIENTE: contenido autónomo, completo en sí mismo. Sin continuidad con otros videos ni promesas de un próximo capítulo; los anteriores solo sirven para no repetirlos.',
  };
  return `## MODALIDAD NARRATIVA: ${NARRATIVE_MODES[m].label}\n${rules[m]}`;
}
