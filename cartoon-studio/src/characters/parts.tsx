/** Piezas de dibujo reutilizables entre personajes (estilo: contorno negro grueso, color plano). */
import React from 'react';
import type { HandShape, MouthShape } from './rig';

export const INK = '#1a120e';
export const LW = 7;

type Pt = [number, number];
const ptsStr = (pts: Pt[]) => pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');

/** Extremidad tipo "cápsula" con contorno: se dibuja el trazo negro ancho y encima el color. */
export const Limb: React.FC<{ pts: Pt[]; w: number; color: string; outline?: number }> = ({
  pts,
  w,
  color,
  outline = LW,
}) => (
  <g>
    <polyline points={ptsStr(pts)} fill="none" stroke={INK} strokeWidth={w + outline * 2} strokeLinecap="round" strokeLinejoin="round" />
    <polyline points={ptsStr(pts)} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
  </g>
);

/** Solo el contorno / solo el relleno (para unir varias piezas en una silueta). */
export const LimbOutline: React.FC<{ pts: Pt[]; w: number; outline?: number }> = ({ pts, w, outline = LW }) => (
  <polyline points={ptsStr(pts)} fill="none" stroke={INK} strokeWidth={w + outline * 2} strokeLinecap="round" strokeLinejoin="round" />
);
export const LimbFill: React.FC<{ pts: Pt[]; w: number; color: string }> = ({ pts, w, color }) => (
  <polyline points={ptsStr(pts)} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
);

/** Cinemática directa de una cadena de 2 segmentos. sign = 1 (derecha) / -1 (izquierda, espejo). */
export function fk2(
  origin: Pt,
  a1: number,
  a2: number,
  l1: number,
  l2: number,
  sign: 1 | -1,
): { mid: Pt; end: Pt; endAngle: number } {
  const r1 = (a1 * Math.PI) / 180;
  const r2 = ((a1 + a2) * Math.PI) / 180;
  const mid: Pt = [origin[0] - sign * Math.sin(r1) * l1, origin[1] + Math.cos(r1) * l1];
  const end: Pt = [mid[0] - sign * Math.sin(r2) * l2, mid[1] + Math.cos(r2) * l2];
  return { mid, end, endAngle: a1 + a2 };
}

/** Mano dibujada apuntando hacia +y desde la muñeca (0,0). El pulgar va hacia -x. */
export const Hand: React.FC<{ shape: HandShape; skin: string; shade: string; children?: React.ReactNode; propBehind?: React.ReactNode }> = ({
  shape,
  skin,
  shade,
  children,
  propBehind,
}) => {
  const finger = (x1: number, y1: number, x2: number, y2: number, w = 15) => (
    <Limb pts={[[x1, y1], [x2, y2]]} w={w} color={skin} outline={5} />
  );
  return (
    <g>
      {propBehind}
      {shape === 'open' && (
        <>
          {finger(-14, 34, -26, 70)}
          {finger(-3, 38, -6, 78)}
          {finger(9, 38, 14, 76)}
          {finger(18, 32, 30, 64, 13)}
        </>
      )}
      {shape === 'point' && finger(-2, 36, -2, 86, 15)}
      {/* palma */}
      <ellipse cx={0} cy={shape === 'fist' || shape === 'grip' ? 26 : 28} rx={27} ry={shape === 'open' ? 26 : 29} fill={skin} stroke={INK} strokeWidth={6} />
      <path d="M 8,46 Q 20,38 22,22" fill="none" stroke={shade} strokeWidth={6} strokeLinecap="round" opacity={0.6} />
      {(shape === 'fist' || shape === 'grip' || shape === 'point') && (
        <>
          <path d="M -12,44 Q -6,50 2,46 M 4,46 Q 10,52 17,44" fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" />
        </>
      )}
      {shape === 'relaxed' && (
        <path d="M -10,48 Q -2,56 8,50 M 10,48 Q 16,52 20,44" fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" />
      )}
      {children}
      {/* pulgar */}
      {shape === 'grip' || shape === 'fist' || shape === 'point'
        ? finger(-22, 16, -12, 34, 16)
        : finger(-22, 12, -34, 38, 16)}
    </g>
  );
};

/**
 * Boca paramétrica: interpola entre visemas y expresiones.
 * corner: desplazamiento vertical de las comisuras (negativo = sonrisa).
 */
export const Mouth: React.FC<{ m: MouthShape; mood: number; id: string; lip?: string }> = ({ m, mood, id, lip = '#9c3d35' }) => {
  const corner = -mood * 12;
  const w = m.w;
  const open = m.top + m.bot;
  if (open < 3) {
    const mid = mood * 15;
    return (
      <g>
        <path d={`M ${-w},${corner} Q 0,${mid} ${w},${corner}`} fill="none" stroke={INK} strokeWidth={7} strokeLinecap="round" />
        <path d={`M ${-w - 6},${corner - 4 - mood * 3} Q ${-w},${corner} ${-w - 3},${corner + 6}`} fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" />
        <path d={`M ${w + 6},${corner - 4 - mood * 3} Q ${w},${corner} ${w + 3},${corner + 6}`} fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" />
      </g>
    );
  }
  const r = m.round;
  const topY = -m.top * 1.25 + mood * 4;
  const botY = m.bot * 1.3 + mood * 6;
  const kx = 0.55 + r * 0.35; // redondez
  const d = [
    `M ${-w},${corner}`,
    `C ${-w * kx},${topY} ${w * kx},${topY} ${w},${corner}`,
    `C ${w * kx},${botY} ${-w * kx},${botY} ${-w},${corner}`,
    'Z',
  ].join(' ');
  return (
    <g>
      <defs>
        <clipPath id={`mc-${id}`}>
          <path d={d} />
        </clipPath>
      </defs>
      <path d={d} fill="#3d0f12" />
      <g clipPath={`url(#mc-${id})`}>
        <ellipse cx={0} cy={botY - 2} rx={w * 0.6} ry={Math.max(6, m.bot * 0.55)} fill="#d4505a" />
        {m.teeth > 0.15 && <rect x={-w} y={topY - 10} width={w * 2} height={10 + Math.min(14, m.top * 0.6 + 8) * m.teeth} fill="#fffaf0" />}
        {m.teeth > 0.7 && open < 30 && <rect x={-w} y={botY - 9 * m.teeth} width={w * 2} height={20} fill="#fffaf0" />}
      </g>
      <path d={d} fill="none" stroke={INK} strokeWidth={6.5} strokeLinejoin="round" />
      <path d={`M ${-w * 0.5},${botY + 9} Q 0,${botY + 15} ${w * 0.5},${botY + 9}`} fill="none" stroke={lip} strokeWidth={5} strokeLinecap="round" opacity={0.7} />
    </g>
  );
};

/** Ojo con párpado superior/inferior, pupila recortada y brillo. */
export const Eye: React.FC<{
  id: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  lid: number;
  lower: number;
  px: number;
  py: number;
  pupilScale: number;
  skin: string;
  iris: string;
  side: 1 | -1;
  /** false = sin brillo en la pupila (mirada muerta, variante inquietante). */
  glint?: boolean;
}> = ({ id, cx, cy, rx, ry, lid, lower, px, py, pupilScale, skin, iris, side, glint = true }) => {
  const big = Math.max(0, lid - 1);
  const ryE = ry * (1 + big * 0.55);
  const rxE = rx * (1 + big * 0.25);
  const open = Math.min(1, lid);
  // línea del párpado superior (de arriba hacia abajo)
  const lidY = cy - ryE + (1 - open) * ryE * 2.05 + ryE * 0.12 * (1 - big * 2);
  const lowY = cy + ryE - lower * ryE * 0.9;
  const ps = pupilScale;
  const pX = cx + px * rxE * 0.42;
  const pY = cy + py * ryE * 0.38 + 4;
  return (
    <g>
      <defs>
        <clipPath id={`eye-${id}`}>
          <ellipse cx={cx} cy={cy} rx={rxE} ry={ryE} />
        </clipPath>
      </defs>
      <ellipse cx={cx} cy={cy} rx={rxE} ry={ryE} fill="#fffdf6" />
      <g clipPath={`url(#eye-${id})`}>
        <circle cx={pX} cy={pY} r={20 * ps + 3} fill={iris} stroke={INK} strokeWidth={3} />
        <circle cx={pX} cy={pY} r={10 * ps + 1} fill={INK} />
        {glint && <circle cx={pX - 6 * ps - 2} cy={pY - 7 * ps - 2} r={5 * Math.max(0.6, ps)} fill="#fff" />}
        {/* párpado superior */}
        <rect x={cx - rxE - 4} y={cy - ryE - 30} width={rxE * 2 + 8} height={Math.max(0, lidY - (cy - ryE - 30))} fill={skin} />
        <path d={`M ${cx - rxE - 4},${lidY + 2} Q ${cx},${lidY - 8} ${cx + rxE + 4},${lidY + 2}`} fill="none" stroke={INK} strokeWidth={7} />
        {/* párpado inferior */}
        {lower > 0.02 && (
          <>
            <rect x={cx - rxE - 4} y={lowY} width={rxE * 2 + 8} height={ryE * 2} fill={skin} />
            <path d={`M ${cx - rxE - 4},${lowY} Q ${cx},${lowY + 5} ${cx + rxE + 4},${lowY}`} fill="none" stroke={INK} strokeWidth={4} />
          </>
        )}
      </g>
      <ellipse cx={cx} cy={cy} rx={rxE} ry={ryE} fill="none" stroke={INK} strokeWidth={6} />
      {/* pestañas en la esquina exterior */}
      {open > 0.25 && (
        <path
          d={`M ${cx + side * rxE * 0.8},${Math.min(lidY, cy) - ryE * 0.05} l ${side * 14},${-10} M ${cx + side * rxE * 0.55},${Math.min(lidY, cy) - ryE * 0.35} l ${side * 10},${-14}`}
          stroke={INK}
          strokeWidth={5}
          strokeLinecap="round"
        />
      )}
    </g>
  );
};
