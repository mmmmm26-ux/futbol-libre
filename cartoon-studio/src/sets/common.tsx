import React from 'react';
import type { SetState } from '../engine/anim';

export const INK = '#1a120e';
export const SW = 7;

export interface SetLayerProps {
  t: number;
  s: SetState;
  uid: string;
}

export interface SetLayer {
  z: number;
  render: React.FC<SetLayerProps>;
}

export interface SetModule {
  id: string;
  width: number;
  height: number;
  layers: SetLayer[];
  /** Escala de los actores según profundidad (y en el piso). */
  depthScale?: (y: number) => number;
  /** Descripción para la biblioteca y el panel. */
  description?: string;
  /** Claves de estado que entiende el set (el validador avisa de claves desconocidas). */
  stateKeys?: string[];
  /** Claves de estado que funcionan como evento (valor true en un instante). */
  eventKeys?: string[];
  /** Posiciones con nombre en el piso para colocar actores (coordenadas del mundo). */
  marks?: Record<string, { x: number; y: number }>;
  /** Encuadres con nombre (centro y zoom de cámara) para el compilador de guiones. */
  cameras?: Record<string, { x: number; y: number; zoom: number }>;
}

type P = [number, number];
/** Interpolación bilineal dentro de un cuadrilátero (para dibujar motivos en baldosas en perspectiva). */
export function quadPoint(q: [P, P, P, P], u: number, v: number): P {
  const [a, b, c, d] = q; // a: arriba-izq, b: arriba-der, c: abajo-der, d: abajo-izq
  const top: P = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  const bot: P = [d[0] + (c[0] - d[0]) * u, d[1] + (c[1] - d[1]) * u];
  return [top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v];
}
export const poly = (pts: P[]) => pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');

/** Teja de barro (techo salvadoreño) en fila. */
export const TileRoof: React.FC<{ x: number; y: number; w: number; h: number; rows?: number; color?: string; shade?: string }> = ({
  x,
  y,
  w,
  h,
  rows = 4,
  color = '#B9502F',
  shade = '#8A3520',
}) => {
  const tiles: React.ReactNode[] = [];
  const tw = 56;
  for (let r = 0; r < rows; r++) {
    const ry = y + (h / rows) * r;
    for (let cx = x; cx < x + w; cx += tw) {
      tiles.push(
        <path
          key={`${r}-${cx}`}
          d={`M ${cx},${ry + h / rows} L ${cx},${ry + 6} Q ${cx + tw / 2},${ry - 10} ${cx + tw},${ry + 6} L ${cx + tw},${ry + h / rows} Z`}
          fill={r % 2 ? color : shade}
          stroke={INK}
          strokeWidth={4}
        />,
      );
    }
  }
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={shade} stroke={INK} strokeWidth={SW} />
      {tiles}
    </g>
  );
};

export const Pine: React.FC<{ x: number; y: number; s: number; color: string }> = ({ x, y, s, color }) => (
  <path
    transform={`translate(${x},${y}) scale(${s})`}
    d="M 0,-120 L 34,-60 L 20,-60 L 50,-10 L 30,-10 L 62,40 L 6,40 L 6,60 L -6,60 L -6,40 L -62,40 L -30,-10 L -50,-10 L -20,-60 L -34,-60 Z"
    fill={color}
  />
);

export const Flame: React.FC<{ x: number; y: number; t: number; s?: number; seed?: number }> = ({ x, y, t, s = 1, seed = 0 }) => {
  const w = Math.sin(t * 13 + seed) * 3 + Math.sin(t * 7.3 + seed * 2) * 2;
  const h = 1 + Math.sin(t * 17 + seed) * 0.08;
  return (
    <g transform={`translate(${x},${y}) scale(${s},${s * h})`}>
      <ellipse cx={0} cy={-18} rx={34} ry={44} fill="#FFD36B" opacity={0.25} />
      <path d={`M 0,-44 Q ${12 + w},-18 10,-4 Q 0,6 -10,-4 Q ${-12 + w},-18 0,-44 Z`} fill="#FFB43A" stroke={INK} strokeWidth={3} />
      <path d={`M 0,-28 Q ${5 + w / 2},-12 4,-4 Q 0,0 -4,-4 Q ${-5 + w / 2},-12 0,-28 Z`} fill="#FFF3B0" />
    </g>
  );
};
