/**
 * Propuesta editorial: lo que la etapa de investigación entrega para decidir si una historia
 * se produce. El validador exige los campos que pidió el estudio y que cada afirmación
 * factual tenga fuente; no evalúa si la fuente es verdadera (eso lo revisa una persona o la
 * skill historical-research), solo que exista y declare sus derechos.
 */
export type ProposalContentType = 'ficcion_original' | 'adaptacion_literaria' | 'hecho_historico' | 'leyenda' | 'divulgacion';

export interface Score {
  score: number; // 1–5
  why: string;
}

export interface Proposal {
  id: string;
  title: string;
  topic: string;
  contentType: ProposalContentType;
  channel?: string;
  series?: string;
  audience: string;
  narrativePotential: Score;
  interactionPotential: Score;
  productionDifficulty: Score;
  estimatedCredits: number | null;
  sources: { title: string; url?: string; author?: string; rights: string; accessed?: string }[];
  copyrightRisks: string;
  seriesPotential: Score;
  /** Qué es hecho verificable, qué es adaptación y qué es invención. */
  factVsFiction: string;
  status: 'draft' | 'selected' | 'rejected' | 'produced';
  hookIdeas?: string[];
  notes?: string;
}

export interface ProposalCheck {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

const TYPES: ProposalContentType[] = ['ficcion_original', 'adaptacion_literaria', 'hecho_historico', 'leyenda', 'divulgacion'];
const NEEDS_SOURCES: ProposalContentType[] = ['adaptacion_literaria', 'hecho_historico', 'leyenda', 'divulgacion'];

export function checkProposal(p: Proposal): ProposalCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const need = (cond: unknown, msg: string) => !cond && errors.push(msg);
  need(p.id && /^[a-z0-9][a-z0-9-]*$/.test(p.id), 'id: minúsculas, números y guiones.');
  need(p.title?.trim(), 'Falta title.');
  need(p.topic?.trim(), 'Falta topic.');
  need(TYPES.includes(p.contentType), `contentType debe ser uno de: ${TYPES.join(', ')}.`);
  need(p.audience?.trim(), 'Falta audience (público objetivo).');
  for (const k of ['narrativePotential', 'interactionPotential', 'productionDifficulty', 'seriesPotential'] as const) {
    const s = p[k];
    if (!s || typeof s.score !== 'number' || s.score < 1 || s.score > 5) errors.push(`${k}.score debe ser un número de 1 a 5.`);
    if (!s?.why?.trim()) errors.push(`${k}.why: justifica la puntuación.`);
  }
  need(p.copyrightRisks?.trim(), 'Falta copyrightRisks (escribe "ninguno identificado" y por qué, si es el caso).');
  need(p.factVsFiction?.trim(), 'Falta factVsFiction: separa hechos, adaptación e invención.');
  if (p.estimatedCredits !== null && (typeof p.estimatedCredits !== 'number' || p.estimatedCredits < 0))
    errors.push('estimatedCredits debe ser un número ≥ 0 o null (sin estimar).');
  if (NEEDS_SOURCES.includes(p.contentType) && !(p.sources ?? []).length) errors.push(`Un contenido "${p.contentType}" necesita fuentes.`);
  for (const [i, s] of (p.sources ?? []).entries()) {
    if (!s.title?.trim()) errors.push(`sources[${i}]: falta title.`);
    if (!s.rights?.trim()) errors.push(`sources[${i}]: declara los derechos (dominio_publico, cc-by-4.0, hecho_historico, propio...).`);
    if (!s.url && s.rights !== 'propio') warnings.push(`sources[${i}] "${s.title}": sin URL; no se podrá verificar.`);
    if (s.url && !/^https?:\/\//.test(s.url)) errors.push(`sources[${i}]: URL no válida.`);
  }
  if (p.contentType === 'adaptacion_literaria' && !(p.sources ?? []).some((s) => /dominio|public|cc/i.test(s.rights)))
    warnings.push('Adaptación literaria sin fuente en dominio público o con licencia abierta: requiere copyright-review antes de escribir.');
  if (!['draft', 'selected', 'rejected', 'produced'].includes(p.status)) errors.push('status: draft | selected | rejected | produced.');
  return { ok: errors.length === 0, errors, warnings };
}
