/**
 * Objetos narrativos definidos por datos (series/<serie>/objects.json y config/objects.json).
 *
 * Un objeto es una pieza SVG paramétrica (señal, papel, tela, fotografía, teléfono o formas
 * genéricas) con estados con nombre, texto legible y asociación a escenarios. Se colocan en
 * un set del episodio (`SetInstanceDef.objects`), se sostienen con `hold: "obj:<id>"` y se
 * encuadran con planos de objeto o insertos. `factory objects sync` genera
 * src/objects/objects.generated.ts, que el registro importa (Remotion no lee el disco).
 */

export type ObjectKind = 'sign' | 'paper' | 'cloth' | 'photo' | 'phone' | 'generic';
export const OBJECT_KINDS: ObjectKind[] = ['sign', 'paper', 'cloth', 'photo', 'phone', 'generic'];

/** Texto sobre la superficie del objeto. x, y en unidades del objeto desde su esquina superior izquierda. */
export interface ObjectText {
  text: string;
  x: number;
  y: number;
  size?: number;
  color?: string;
  /** typewriter (máquina), hand (a mano), block (rótulo pintado), title (letra gruesa). */
  font?: 'typewriter' | 'hand' | 'block' | 'title';
  rot?: number;
  opacity?: number;
  align?: 'start' | 'middle' | 'end';
}

export interface ObjectShape {
  type: 'rect' | 'circle' | 'ellipse' | 'path';
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  r?: number;
  rx?: number;
  ry?: number;
  d?: string;
  fill: string;
  stroke?: string;
  sw?: number;
}

/** Aspecto del objeto. Los estados sobrescriben estas claves. */
export interface ObjectLook {
  color?: string;
  shade?: string;
  accent?: string;
  ink?: string;
  texts?: ObjectText[];
  /** 0..1: amarillento, manchas y bordes gastados. */
  aged?: number;
  /** false oculta el objeto en ese estado (sin quitarlo del set). */
  visible?: boolean;
  // ---- señal
  shape?: 'arrow-left' | 'arrow-right' | 'rect';
  postHeight?: number;
  postColor?: string;
  /** Pintura antigua debajo de la nueva (se ve donde la nueva está descascarada). */
  under?: { color: string; texts: ObjectText[] };
  /** 0..1: cuánto de la pintura nueva se ha caído o es transparente. */
  peel?: number;
  /** 0..1: cuánto se transparentan las letras antiguas a través de la pintura nueva. */
  bleed?: number;
  // ---- papel
  ruled?: boolean;
  torn?: boolean;
  /** Firma manuscrita (texto que se dibuja como rúbrica). */
  signature?: { text: string; x: number; y: number; size?: number };
  stamp?: { text: string; x: number; y: number; color?: string };
  fold?: boolean;
  // ---- tela
  pattern?: 'plain' | 'stripes' | 'dots' | 'checks';
  pose?: 'folded' | 'hanging' | 'tied' | 'flat';
  // ---- fotografía
  picture?: 'portrait' | 'couple' | 'house' | 'group';
  sepia?: number;
  // ---- teléfono
  receiver?: 'on' | 'off';
  ringing?: boolean;
  /** "receiver": dibuja solo el auricular (para sostenerlo en la mano, hold "obj:<id>@<estado>"). */
  part?: 'receiver';
  /** Dónde lo agarra la mano: por el borde superior (por defecto) o por el centro. */
  grip?: 'top' | 'center';
  /** Giro extra (grados) en la mano. */
  holdRot?: number;
  // ---- genérico
  shapes?: ObjectShape[];
}

export interface ObjectDef {
  id: string;
  name: string;
  description: string;
  kind: ObjectKind;
  /** Ancho y alto de la superficie principal (tablero de la señal, hoja, tela, foto, cuerpo del teléfono). */
  size: { w: number; h: number };
  /** bottom: el origen es el pie (se apoya en el piso); center: el origen es el centro. */
  anchor?: 'bottom' | 'center';
  look: ObjectLook;
  /** Estados con nombre: cada uno cambia parte del aspecto (p. ej. { "atado": { "pose": "tied" } }). */
  states?: Record<string, Partial<ObjectLook>>;
  defaultState?: string;
  /** Sets donde puede colocarse ([] o ausente = cualquiera). */
  sets?: string[];
  /** Set y marca donde vive normalmente (lo usa el adaptador de guiones). */
  home?: { set: string; mark?: string; x?: number; y?: number };
  /** Se puede sostener en la mano (hold: "obj:<id>"). */
  holdable?: boolean;
  /** Escala del objeto en la mano (por defecto se ajusta a ~150 unidades). */
  holdScale?: number;
  /** Palabras con las que el guion lo nombra (adaptador y detector de rótulos que lo sustituyen). */
  keywords?: string[];
  /**
   * Variables de texto: los textos pueden llevar {clave} (p. ej. {nombre}, {fecha}). Aquí van los
   * valores por defecto; cada guion puede darlos al declarar el objeto. Una variable sin valor
   * es un error del validador (no se renderiza un texto a medias).
   */
  vars?: Record<string, string>;
  /** Punto de interés para el primer plano (unidades del objeto desde su esquina superior izquierda). */
  focus?: { x: number; y: number; w: number; h: number };
}

/**
 * Objeto en la mano: "obj:<id>[@estado][?clave=valor&…]" (valores con encodeURIComponent).
 * Las variables viajan con el objeto para que la comanda en la mano muestre el mismo nombre y fecha.
 */
export function parseHeldObject(hold: string): { id: string; state: string | null; vars: Record<string, string> } | null {
  if (!hold.startsWith('obj:')) return null;
  const [head, query] = hold.slice(4).split('?');
  const [id, state] = head.split('@');
  const vars: Record<string, string> = {};
  for (const kv of (query ?? '').split('&').filter(Boolean)) {
    const [k, v = ''] = kv.split('=');
    try {
      vars[decodeURIComponent(k)] = decodeURIComponent(v);
    } catch {
      vars[k] = v;
    }
  }
  return { id, state: state || null, vars };
}

export const heldObjectString = (id: string, state?: string | null, vars?: Record<string, string>) =>
  `obj:${id}${state ? '@' + state : ''}${vars && Object.keys(vars).length ? '?' + Object.entries(vars).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&') : ''}`;

export interface DataObject extends ObjectDef {
  /** Serie que lo define, o "_comun" (config/objects.json). */
  series: string;
}
