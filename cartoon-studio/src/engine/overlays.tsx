/** Capas gráficas sobre la imagen: títulos, onomatopeyas, líneas cinéticas, decisiones interactivas... */
import React from 'react';
import { clamp, ease, noise, prog, rand } from './anim';
import { BODY_FONT, TITLE_FONT } from './fonts';
import type { DecisionDef, ResolvedOverlay } from './types';

const INK = '#1a120e';
const W = 1080;
const H = 1920;

export interface OverlayProps {
  t: number;
  o: ResolvedOverlay;
  decision?: DecisionDef;
  series: { title: string; subtitle?: string };
  episode: { number: number; title: string };
}

const str = (o: ResolvedOverlay, k: string, d = '') => (typeof o.props[k] === 'string' ? (o.props[k] as string) : d);
const numP = (o: ResolvedOverlay, k: string, d: number) => (typeof o.props[k] === 'number' ? (o.props[k] as number) : d);

/** Texto con contorno grueso estilo cartoon. */
export const InkText: React.FC<{
  x: number;
  y: number;
  size: number;
  fill: string;
  children: React.ReactNode;
  stroke?: number;
  font?: string;
  anchor?: 'start' | 'middle' | 'end';
  weight?: number;
  spacing?: number;
  shadow?: boolean;
}> = ({ x, y, size, fill, children, stroke = size * 0.16, font = TITLE_FONT, anchor = 'middle', weight = 400, spacing = 0, shadow = true }) => (
  <g fontFamily={font} fontSize={size} fontWeight={weight} textAnchor={anchor} letterSpacing={spacing}>
    {shadow && (
      <text x={x + size * 0.06} y={y + size * 0.09} fill={INK} stroke={INK} strokeWidth={stroke} strokeLinejoin="round" paintOrder="stroke">
        {children}
      </text>
    )}
    <text x={x} y={y} fill={fill} stroke={INK} strokeWidth={stroke} strokeLinejoin="round" paintOrder="stroke">
      {children}
    </text>
  </g>
);

const TitleCard: React.FC<OverlayProps> = ({ t, o, series, episode }) => {
  const lt = t - o.start;
  const out = 1 - prog(t, o.end - 0.5, o.end, 'in');
  const main = 'DOÑA TERE';
  const letters = main.split('');
  const sub = series.subtitle ?? '';
  const ribbonIn = ease('back', clamp((lt - 1.0) / 0.5));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0, opacity: out }}>
      <g transform="translate(540,520)">
        {letters.map((ch, i) => {
          const k = ease('back', clamp((lt - 0.12 * i) / 0.45));
          const wob = Math.sin(t * 3 + i) * 3;
          const x = (i - (letters.length - 1) / 2) * 98;
          return (
            <g key={i} transform={`translate(${x},${wob}) scale(${k}) rotate(${(1 - k) * -30 + Math.sin(t * 2 + i) * 2})`} opacity={k > 0 ? 1 : 0}>
              <InkText x={0} y={0} size={150} fill={i % 2 ? '#FFD84D' : '#FFC21A'} stroke={22}>
                {ch}
              </InkText>
            </g>
          );
        })}
        <g opacity={clamp((lt - 0.8) / 0.4)} transform={`translate(0,${(1 - clamp((lt - 0.8) / 0.4)) * 30})`}>
          <InkText x={0} y={100} size={60} fill="#FFFFFF" stroke={12} spacing={1}>
            {sub}
          </InkText>
        </g>
      </g>
      <g transform={`translate(${540 + (1 - ribbonIn) * -900},790)`}>
        <path d="M -390,-56 L 390,-56 L 360,0 L 390,56 L -390,56 L -360,0 Z" fill="#D7263D" stroke={INK} strokeWidth={9} strokeLinejoin="round" />
        <InkText x={0} y={22} size={58} fill="#FFFFFF" stroke={10} shadow={false}>
          {`CAPÍTULO ${episode.number}: ${episode.title.toUpperCase()}`}
        </InkText>
      </g>
    </svg>
  );
};

const Caption: React.FC<OverlayProps> = ({ t, o }) => {
  const text = str(o, 'text');
  const lt = t - o.start;
  const n = Math.floor(clamp(lt / 1.2) * text.length);
  const op = 1 - prog(t, o.end - 0.4, o.end);
  const y = numP(o, 'y', 1700);
  return (
    <div style={{ position: 'absolute', left: 60, top: y, opacity: op }}>
      <div
        style={{
          fontFamily: BODY_FONT,
          fontWeight: 800,
          fontSize: 42,
          color: '#FFF3D6',
          background: 'rgba(20,14,10,0.78)',
          border: `5px solid ${INK}`,
          borderRadius: 14,
          padding: '8px 22px',
          boxShadow: '6px 6px 0 #000',
        }}
      >
        {text.slice(0, n)}
        <span style={{ opacity: Math.sin(t * 12) > 0 ? 1 : 0 }}>▌</span>
      </div>
    </div>
  );
};

const Onomatopoeia: React.FC<OverlayProps> = ({ t, o }) => {
  const lt = t - o.start;
  const k = ease('back', clamp(lt / 0.18));
  const out = 1 - prog(t, o.end - 0.2, o.end, 'in');
  const shake = numP(o, 'shake', 1);
  const x = numP(o, 'x', 540) + noise(t * 30, 1) * 10 * shake;
  const y = numP(o, 'y', 600) + noise(t * 30, 2) * 10 * shake;
  const rot = numP(o, 'rot', -8) + Math.sin(t * 20) * 2 * shake;
  const size = numP(o, 'size', 150);
  const color = str(o, 'color', '#FFD84D');
  const burst = o.props.burst !== false;
  const pts: string[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = (i % 2 ? 0.62 : 1) * size * 2.1 * (1 + rand(i, 3) * 0.15);
    pts.push(`${Math.cos(a) * r * 1.25},${Math.sin(a) * r * 0.75}`);
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0, opacity: out }}>
      <g transform={`translate(${x},${y}) rotate(${rot}) scale(${k})`}>
        {burst && <polygon points={pts.join(' ')} fill={str(o, 'burstColor', '#FFFFFF')} stroke={INK} strokeWidth={10} strokeLinejoin="round" />}
        <InkText x={0} y={size * 0.35} size={size} fill={color} stroke={size * 0.13}>
          {str(o, 'text', '¡TOC!')}
        </InkText>
      </g>
    </svg>
  );
};

const SpeedLines: React.FC<OverlayProps> = ({ t, o }) => {
  const cx = numP(o, 'x', 540);
  const cy = numP(o, 'y', 900);
  const op = numP(o, 'opacity', 0.85) * (1 - prog(t, o.end - 0.3, o.end)) * clamp((t - o.start) / 0.15);
  const step = Math.floor(t * 15);
  const lines: React.ReactNode[] = [];
  for (let i = 0; i < 70; i++) {
    const a = (i / 70) * Math.PI * 2 + rand(i, step) * 0.05;
    const r0 = 430 + rand(i, step + 1) * 260;
    const r1 = 1500;
    const w = 6 + rand(i, step + 2) * 16;
    const ax = Math.cos(a);
    const ay = Math.sin(a);
    const px = -ay * w;
    const py = ax * w;
    lines.push(
      <polygon
        key={i}
        points={`${cx + ax * r0},${cy + ay * r0} ${cx + ax * r1 + px},${cy + ay * r1 + py} ${cx + ax * r1 - px},${cy + ay * r1 - py}`}
        fill={str(o, 'color', '#000')}
      />,
    );
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0, opacity: op }}>
      {lines}
    </svg>
  );
};

const Heartbeat: React.FC<OverlayProps> = ({ t, o }) => {
  const bpm = numP(o, 'bpm', 90);
  const ph = ((t - o.start) * bpm) / 60;
  const f = ph - Math.floor(ph);
  const beat = Math.exp(-f * 14) + 0.7 * Math.exp(-Math.max(0, f - 0.22) * 14) * (f > 0.22 ? 1 : 0);
  const op = clamp((t - o.start) / 0.3) * (1 - prog(t, o.end - 0.3, o.end));
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        opacity: op * (0.35 + beat * 0.65),
        background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(150,0,20,0.75) 100%)',
      }}
    />
  );
};

const Vignette: React.FC<OverlayProps> = ({ o }) => (
  <div
    style={{
      position: 'absolute',
      inset: 0,
      background: `radial-gradient(ellipse at center, rgba(0,0,0,0) ${numP(o, 'inner', 50)}%, rgba(0,0,0,${numP(o, 'strength', 0.7)}) 100%)`,
    }}
  />
);

/** Ícono A: levantar la baldosa (luz verde saliendo de abajo). */
const IconTile: React.FC<{ t: number }> = ({ t }) => (
  <g>
    {[0, 1, 2, 3, 4].map((i) => (
      <polygon key={i} points={`0,40 ${-90 + i * 45},${-120 - Math.sin(t * 4 + i) * 10} ${-70 + i * 45},${-120 - Math.sin(t * 4 + i) * 10}`} fill="#8CFFB9" opacity={0.55} />
    ))}
    <polygon points="-110,40 110,40 80,80 -80,80" fill="#140d0a" stroke={INK} strokeWidth={6} />
    <g transform={`rotate(${-24 + Math.sin(t * 3) * 4} -110 40)`}>
      <polygon points="-110,40 110,40 90,-10 -90,-10" fill="#E2C796" stroke={INK} strokeWidth={7} />
      <polygon points="0,-4 40,15 0,34 -40,15" fill="#B4442E" stroke={INK} strokeWidth={4} />
      <ellipse cx={100} cy={20} rx={26} ry={30} fill="#C88257" stroke={INK} strokeWidth={6} />
    </g>
  </g>
);

/** Ícono B: salir corriendo por la puerta. */
const IconRun: React.FC<{ t: number }> = ({ t }) => {
  const s = Math.sin(t * 16);
  return (
    <g>
      <rect x={30} y={-130} width={110} height={210} fill="#1b1730" stroke={INK} strokeWidth={7} />
      <polygon points="30,-130 80,-110 80,100 30,80" fill="#7A3E1F" stroke={INK} strokeWidth={6} />
      {[0, 1, 2].map((i) => (
        <line key={i} x1={-150} y1={-40 + i * 40} x2={-90} y2={-40 + i * 40} stroke={INK} strokeWidth={8} strokeLinecap="round" />
      ))}
      <g transform={`translate(-30,0) rotate(${8 + s * 3})`}>
        <circle cx={0} cy={-80} r={30} fill="#C88257" stroke={INK} strokeWidth={6} />
        <circle cx={-6} cy={-114} r={16} fill="#2a1a15" stroke={INK} strokeWidth={5} />
        <path d="M -40,40 Q -40,-46 0,-46 Q 40,-46 40,40 Z" fill="#E8665A" stroke={INK} strokeWidth={6} />
        <path d={`M -10,40 L ${-30 + s * 20},90 M 10,40 L ${30 - s * 20},90`} stroke={INK} strokeWidth={16} strokeLinecap="round" />
        <path d={`M -30,-20 L ${-70 - s * 10},${10 + s * 20} M 30,-20 L ${60 + s * 10},${-20 - s * 20}`} stroke="#C88257" strokeWidth={14} strokeLinecap="round" />
      </g>
    </g>
  );
};

const Choice: React.FC<OverlayProps> = ({ t, o, decision }) => {
  if (!decision) return null;
  const lt = t - o.start;
  const dim = clamp(lt / 0.4) * 0.55;
  const head = ease('back', clamp((lt - 0.15) / 0.5));
  const cardIn = (i: number) => ease('back', clamp((lt - 0.55 - i * 0.25) / 0.55));
  const cta = ease('back', clamp((lt - 1.8) / 0.5));
  const end = prog(t, o.end - 1.6, o.end - 1.1, 'back');
  const pulse = (i: number) => 1 + Math.max(0, Math.sin((t - o.start) * Math.PI * 1.2 + i * Math.PI)) * 0.05;
  const colors = ['#D7263D', '#1F5FBF'];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0 }}>
      <rect x={0} y={0} width={W} height={H} fill="#000" opacity={dim} />
      <g transform={`translate(540,330) scale(${head}) rotate(${Math.sin(t * 2.5) * 2})`}>
        <path d="M -480,-110 L 480,-110 L 450,110 L -450,110 Z" fill="#FFD84D" stroke={INK} strokeWidth={10} strokeLinejoin="round" />
        <InkText x={0} y={-12} size={68} fill="#FFFFFF" stroke={12}>
          ¿QUÉ DEBE HACER
        </InkText>
        <InkText x={0} y={72} size={76} fill="#D7263D" stroke={13}>
          DOÑA TERE?
        </InkText>
      </g>
      {decision.options.map((opt, i) => {
        const k = cardIn(i);
        const y = 760 + i * 470;
        const x = 540 + (1 - k) * (i ? 1100 : -1100);
        return (
          <g key={opt.key} transform={`translate(${x},${y}) scale(${pulse(i)}) rotate(${(i ? 1.5 : -1.5) + Math.sin(t * 3 + i) * 1})`}>
            <rect x={-440} y={-190} width={880} height={380} rx={40} fill="#FFF7E6" stroke={INK} strokeWidth={12} />
            <rect x={-440} y={-190} width={880} height={380} rx={40} fill={colors[i]} opacity={0.12} />
            <circle cx={-330} cy={-90} r={78} fill={colors[i]} stroke={INK} strokeWidth={10} />
            <InkText x={-330} y={-58} size={110} fill="#FFFFFF" stroke={14} shadow={false}>
              {opt.key}
            </InkText>
            <g transform="translate(220,-20) scale(1.05)">{opt.icon === 'tile' ? <IconTile t={t} /> : <IconRun t={t} />}</g>
            <g fontFamily={BODY_FONT} fontWeight={800}>
              {opt.label.split('\n').map((ln, j) => (
                <text key={j} x={-400} y={70 + j * 70} fontSize={64} fill={INK}>
                  {ln}
                </text>
              ))}
            </g>
          </g>
        );
      })}
      <g transform={`translate(540,1720) scale(${cta})`}>
        <rect x={-430} y={-70} width={860} height={140} rx={70} fill={INK} />
        <InkText x={0} y={24} size={62} fill="#FFD84D" stroke={8} shadow={false}>
          {decision.cta ?? 'COMENTÁ A o B'}
        </InkText>
      </g>
      {end > 0 && (
        <g transform={`translate(540,1000) rotate(-10) scale(${end * 1.1})`} opacity={clamp(end)}>
          <rect x={-470} y={-110} width={940} height={220} rx={20} fill="none" stroke="#D7263D" strokeWidth={18} />
          <InkText x={0} y={45} size={130} fill="#D7263D" stroke={0} shadow={false}>
            CONTINUARÁ...
          </InkText>
        </g>
      )}
    </svg>
  );
};

const Flash: React.FC<OverlayProps> = ({ t, o }) => (
  <div style={{ position: 'absolute', inset: 0, background: str(o, 'color', '#fff'), opacity: 1 - prog(t, o.start, o.end, 'out') }} />
);

export const OVERLAYS: Record<string, React.FC<OverlayProps>> = {
  title: TitleCard,
  caption: Caption,
  onomatopoeia: Onomatopoeia,
  speedlines: SpeedLines,
  heartbeat: Heartbeat,
  vignette: Vignette,
  choice: Choice,
  flash: Flash,
};
