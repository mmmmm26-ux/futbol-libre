/** Capas gráficas sobre la imagen: títulos, onomatopeyas, líneas cinéticas, decisiones interactivas... */
import React from 'react';
import { clamp, ease, noise, prog, rand } from './anim';
import { BODY_FONT, OSWALD, TITLE_FONT, TYPEWRITER, ff } from './fonts';
import type { DecisionDef, ResolvedOverlay, SeriesStyle } from './types';
import { OBJECTS } from '../objects/registry';
import { NarrativeObject, lookFor, objectBox } from '../objects/NarrativeObject';

const INK = '#1a120e';
const W = 1080;
const H = 1920;

export interface OverlayProps {
  t: number;
  o: ResolvedOverlay;
  decision?: DecisionDef;
  series: { title: string; subtitle?: string; style?: SeriesStyle };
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

const Caption: React.FC<OverlayProps> = (props) => {
  if (props.series.style?.look === 'noir1920') return <NoirCaption {...props} />;
  const { t, o } = props;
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


/** Rótulo de máquina de escribir (novela gráfica de 1920). */
const NoirCaption: React.FC<OverlayProps> = ({ t, o, series }) => {
  const text = str(o, 'text');
  const lt = t - o.start;
  const n = Math.floor(clamp(lt / (text.length * 0.07)) * text.length);
  const op = 1 - prog(t, o.end - 0.4, o.end);
  const y = numP(o, 'y', 260);
  const font = ff(series.style?.captionFont ?? TYPEWRITER);
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: y, opacity: op, display: 'flex', justifyContent: 'center' }}>
      <div
        style={{
          fontFamily: font,
          fontSize: numP(o, 'size', 64),
          color: '#E9E1CF',
          letterSpacing: 6,
          textShadow: '0 0 18px rgba(0,0,0,0.9), 3px 3px 0 #000',
          padding: '10px 26px',
          borderTop: '3px solid rgba(233,225,207,0.55)',
          borderBottom: '3px solid rgba(233,225,207,0.55)',
          background: 'rgba(0,0,0,0.35)',
        }}
      >
        {text.slice(0, n)}
        <span style={{ opacity: n < text.length && Math.sin(t * 14) > 0 ? 1 : 0 }}>_</span>
      </div>
    </div>
  );
};

/** Ícono A: escalera que baja a la oscuridad con luz de farol al fondo. */
const IconStairs: React.FC<{ t: number }> = ({ t }) => {
  const fl = 0.75 + 0.25 * noise(t * 8, 3);
  return (
    <g>
      <rect x={-130} y={-130} width={260} height={230} fill="#050505" stroke={INK} strokeWidth={8} />
      <circle cx={0} cy={60} r={90} fill="#ffb760" opacity={0.35 * fl} />
      {[0, 1, 2, 3, 4].map((i) => {
        const w = 240 - i * 40;
        const y = -110 + i * 42;
        return <rect key={i} x={-w / 2} y={y} width={w} height={20} fill="#6b6f68" opacity={1 - i * 0.18} stroke={INK} strokeWidth={4} />;
      })}
      <g transform={`translate(0,${66 + Math.sin(t * 2) * 3})`}>
        <rect x={-12} y={-20} width={24} height={34} fill="#ffe2a0" stroke={INK} strokeWidth={4} opacity={fl} />
      </g>
    </g>
  );
};

/** Ícono B: la losa cerrándose sobre la tumba. */
const IconSlab: React.FC<{ t: number }> = ({ t }) => {
  const k = (Math.sin(t * 2.2) + 1) / 2;
  return (
    <g>
      <polygon points="-140,40 140,40 120,100 -120,100" fill="#2a2d2a" stroke={INK} strokeWidth={7} />
      <polygon points="-110,40 110,40 96,86 -96,86" fill="#020202" />
      <g transform={`translate(${k * 70},${-k * 30}) rotate(${-k * 14})`}>
        <polygon points="-130,-20 130,-20 146,40 -146,40" fill="#8b9087" stroke={INK} strokeWidth={8} />
        <path d="M -60,6 L 60,6 M -40,22 L 40,22" stroke={INK} strokeWidth={5} />
        <circle cx={0} cy={-60} r={0} />
      </g>
      <path d="M -60,-80 L -20,-40 M 0,-100 L 0,-50 M 60,-80 L 20,-40" stroke="#C93030" strokeWidth={10} strokeLinecap="round" opacity={k} />
    </g>
  );
};

/** Puerta cerrada con luz por debajo y la sombra de dos pies. */
const IconDoor: React.FC<{ t: number }> = ({ t }) => {
  const knock = Math.max(0, Math.sin(t * 7)) > 0.92 ? 4 : 0;
  return (
    <g transform={`translate(${knock},0)`}>
      <rect x={-80} y={-130} width={160} height={250} fill="#5a3b2c" stroke={INK} strokeWidth={8} />
      <rect x={-56} y={-100} width={112} height={80} fill="#4b3024" stroke={INK} strokeWidth={5} />
      <circle cx={0} cy={-50} r={9} fill="#f3e2a0" stroke={INK} strokeWidth={4} />
      <circle cx={52} cy={20} r={12} fill="#c9b37a" stroke={INK} strokeWidth={5} />
      <rect x={-80} y={120} width={160} height={14} fill="#f2cf7c" />
      <rect x={-46} y={120} width={30} height={14} fill="#120d0a" />
      <rect x={14} y={120} width={30} height={14} fill="#120d0a" />
    </g>
  );
};

/** Puerta entreabierta hacia la oscuridad, con dos ojos. */
const IconRoom: React.FC<{ t: number }> = ({ t }) => {
  const blink = Math.sin(t * 1.3) > 0.97 ? 0.15 : 1;
  return (
    <g>
      <rect x={-80} y={-130} width={160} height={260} fill="#050507" stroke={INK} strokeWidth={8} />
      <polygon points="-80,-130 -20,-112 -20,112 -80,130" fill="#4a4e5c" stroke={INK} strokeWidth={6} />
      <ellipse cx={14} cy={-30} rx={11} ry={8 * blink} fill="#e8ecef" />
      <ellipse cx={50} cy={-30} rx={11} ry={8 * blink} fill="#e8ecef" />
    </g>
  );
};

/** Icono animado de una opción de decisión. */
const ChoiceIcon: React.FC<{ icon?: string; t: number }> = ({ icon, t }) => {
  switch (icon) {
    case 'tile':
      return <IconTile t={t} />;
    case 'stairs':
      return <IconStairs t={t} />;
    case 'slab':
      return <IconSlab t={t} />;
    case 'door':
      return <IconDoor t={t} />;
    case 'room':
      return <IconRoom t={t} />;
    default:
      return <IconRun t={t} />;
  }
};

/** Pulgar arriba (like). */
const IconLike: React.FC = () => (
  <g>
    <path d="M -46,-6 L -46,62 L -16,62 L -16,-6 Z" fill="#E9E1CF" stroke={INK} strokeWidth={7} strokeLinejoin="round" />
    <path d="M -10,-6 L 18,-58 Q 30,-76 40,-60 Q 46,-48 36,-18 L 74,-18 Q 92,-16 88,4 L 76,52 Q 72,64 58,64 L -10,64 Z" fill="#E9E1CF" stroke={INK} strokeWidth={7} strokeLinejoin="round" />
  </g>
);

/** Decisión final en estética noir: tarjetas de papel envejecido, tipografía condensada. */
const NoirChoice: React.FC<OverlayProps> = ({ t, o, decision, series }) => {
  if (!decision) return null;
  // "sinceTime" permite repartir la decisión en varios planos sin reiniciar su animación
  const t0 = numP(o, 'sinceTime', o.start);
  const lt = t - t0;
  const dim = clamp(lt / 0.5) * 0.62;
  const head = ease('out', clamp((lt - 0.1) / 0.6));
  const cardIn = (i: number) => ease('back', clamp((lt - 0.5 - i * 0.35) / 0.6));
  const ctaAt = typeof o.props.ctaTime === 'number' ? (o.props.ctaTime as number) - t0 : numP(o, 'ctaAt', 2.2);
  const likeAt = typeof o.props.likeTime === 'number' ? (o.props.likeTime as number) - t0 : numP(o, 'likeAt', 4.5);
  const cta = ease('back', clamp((lt - ctaAt) / 0.45));
  const like = ease('back', clamp((lt - likeAt) / 0.5));
  const red = series.style?.emphasisColor ?? '#E03A3A';
  const font = ff(series.style?.subtitleFont ?? OSWALD);
  const tw = ff(series.style?.captionFont ?? TYPEWRITER);
  const [q1, q2] = decision.question.includes('\n') ? decision.question.split('\n') : [decision.question, ''];
  const pulse = (i: number) => 1 + Math.max(0, Math.sin((lt - 2.5) * Math.PI * 1.1 + i * Math.PI)) * 0.04 * clamp(lt - 2.5);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <radialGradient id="noirChoiceVig" cx="0.5" cy="0.5" r="0.75">
          <stop offset="0.45" stopColor="#000" stopOpacity={0} />
          <stop offset="1" stopColor="#3a0000" stopOpacity={0.8} />
        </radialGradient>
        <filter id="paperRough">
          <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves={3} seed={4} />
          <feDisplacementMap in="SourceGraphic" scale={14} />
        </filter>
      </defs>
      <rect x={0} y={0} width={W} height={H} fill="#000" opacity={dim} />
      <rect x={0} y={0} width={W} height={H} fill="url(#noirChoiceVig)" opacity={clamp(lt / 0.8)} />
      <g opacity={head} transform={`translate(540,${300 - (1 - head) * 40})`}>
        <text x={0} y={-10} textAnchor="middle" fontFamily={font} fontWeight={700} fontSize={104} fill="#F1EBDD" letterSpacing={4} style={{ textTransform: 'uppercase' }}>
          {q1}
        </text>
        {q2 && (
          <text x={0} y={80} textAnchor="middle" fontFamily={tw} fontSize={50} fill={red} letterSpacing={6}>
            {q2}
          </text>
        )}
        <rect x={-300} y={110} width={600 * head} height={6} fill={red} />
      </g>
      {decision.options.map((opt, i) => {
        const k = cardIn(i);
        const y = 760 + i * 440;
        const x = 540 + (1 - k) * (i ? 1000 : -1000);
        return (
          <g key={opt.key} transform={`translate(${x},${y}) scale(${pulse(i)}) rotate(${(i ? 1.2 : -1.2) + Math.sin(t * 1.6 + i) * 0.6})`}>
            <g filter="url(#paperRough)">
              <rect x={-450} y={-180} width={900} height={360} fill="#d8ceb6" stroke={INK} strokeWidth={10} />
              <rect x={-450} y={-180} width={900} height={360} fill="#5a3b1a" opacity={0.18} />
            </g>
            {Array.from({ length: 6 }).map((_, j) => (
              <circle key={j} cx={-420 + rand(j + i * 7, 3) * 840} cy={-160 + rand(j + i * 7, 4) * 320} r={8 + rand(j, 5) * 22} fill="#6b4a22" opacity={0.12} />
            ))}
            <rect x={-410} y={-140} width={180} height={180} fill="#111" />
            <text x={-320} y={10} textAnchor="middle" fontFamily={font} fontWeight={700} fontSize={170} fill={red}>
              {opt.key}
            </text>
            <g transform="translate(250,-10) scale(0.95)"><ChoiceIcon icon={opt.icon} t={t} /></g>
            <g fontFamily={font} fontWeight={700} style={{ textTransform: 'uppercase' }}>
              {opt.label.split('\n').map((ln, j, arr) => (
                <text key={j} x={-200} y={-30 + j * 78 - (arr.length - 1) * 20} fontSize={70} fill="#111" letterSpacing={1}>
                  {ln}
                </text>
              ))}
            </g>
            <line x1={-410} y1={130} x2={80} y2={130} stroke="#111" strokeWidth={4} strokeDasharray="14 10" />
          </g>
        );
      })}
      <g transform={`translate(540,1610) scale(${cta})`}>
        <rect x={-400} y={-72} width={800} height={144} fill={red} stroke="#000" strokeWidth={8} />
        <text x={0} y={30} textAnchor="middle" fontFamily={font} fontWeight={700} fontSize={84} fill="#FFFFFF" letterSpacing={6}>
          {decision.cta ?? 'ESCRIBE A o B'}
        </text>
      </g>
      {o.props.like !== '' && <g transform={`translate(540,1790) scale(${like * (1 + Math.max(0, Math.sin((lt - likeAt) * 6)) * 0.06 * clamp(lt - likeAt))})`}>
        <rect x={-330} y={-58} width={660} height={116} rx={58} fill="#0c0c0c" stroke="#E9E1CF" strokeWidth={5} />
        <g transform="translate(-240,0) scale(0.75)">
          <IconLike />
        </g>
        <text x={40} y={22} textAnchor="middle" fontFamily={tw} fontSize={56} fill="#E9E1CF" letterSpacing={4}>
          {str(o, 'like', 'DEJA TU LIKE')}
        </text>
      </g>}
    </svg>
  );
};

const Choice: React.FC<OverlayProps> = (props) => {
  if (props.series.style?.look === 'noir1920' || props.series.style?.look === 'cinematic') return <NoirChoice {...props} />;
  const { t, o, decision } = props;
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
            <g transform="translate(220,-20) scale(1.05)"><ChoiceIcon icon={opt.icon} t={t} /></g>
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

/**
 * Inserto de un objeto narrativo a pantalla completa (primer plano de documento, fecha, firma,
 * fotografía, carta, señal…): el objeto dibujado grande sobre una superficie, con un empuje lento.
 * props: object (id), state?, surface? ('wood'|'dark'|'ground'|'paper'), focus? (true = encuadra
 * def.focus), hands? (pulgares que lo sostienen), skin? (#rrggbb), push? (zoom final, 1.08).
 */
const ObjectInsert: React.FC<OverlayProps> = ({ t, o }) => {
  const def = OBJECTS[str(o, 'object')];
  if (!def) return null;
  const state = str(o, 'state') || null;
  const vars = (o.props.vars && typeof o.props.vars === 'object' ? o.props.vars : undefined) as Record<string, string> | undefined;
  const L = lookFor(def, state, vars);
  const box = objectBox(def, L);
  const useFocus = o.props.focus === true && def.focus;
  // caja a encuadrar, en coordenadas del objeto (origen en su anclaje)
  const x0 = useFocus ? box.x0 + (def.kind === 'sign' ? 10 : 0) + def.focus!.x : box.x0;
  const y0 = useFocus ? (def.kind === 'sign' ? -((L.postHeight ?? 0) + def.size.h) : box.y0) + def.focus!.y : box.y0;
  const bw = useFocus ? def.focus!.w : box.x1 - box.x0;
  const bh = useFocus ? def.focus!.h : box.y1 - box.y0;
  const fit = Math.min((W * 0.84) / bw, (H * 0.62) / bh);
  const lt = clamp((t - o.start) / Math.max(0.1, o.end - o.start));
  const k = fit * (1 + (numP(o, 'push', 1.08) - 1) * ease('inOut', lt));
  const appear = ease('out', clamp((t - o.start) / 0.25));
  const surface = str(o, 'surface', def.kind === 'sign' ? 'dark' : 'wood');
  const bg = { wood: '#6B4528', dark: '#14121A', ground: '#4A3B2A', paper: '#D8CDB6' }[surface] ?? '#14121A';
  const skin = str(o, 'skin', '#C98E63');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0, opacity: appear }}>
      <rect x={0} y={0} width={W} height={H} fill={bg} />
      {surface === 'wood' && [0, 1, 2, 3, 4, 5, 6].map((i) => <line key={i} x1={0} x2={W} y1={180 + i * 260} y2={200 + i * 260} stroke={INK} strokeWidth={5} opacity={0.25} />)}
      {surface === 'ground' && [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => <ellipse key={i} cx={(rand(i, 3) * W) | 0} cy={(rand(i, 5) * H) | 0} rx={30 + rand(i, 7) * 50} ry={10 + rand(i, 9) * 14} fill="#2E2418" opacity={0.5} />)}
      <g transform={`translate(${W / 2},${H * 0.47}) scale(${k}) translate(${-(x0 + bw / 2)},${-(y0 + bh / 2)})`}>
        <NarrativeObject def={def} state={state} t={t} uid={`ins-${def.id}`} vars={vars} />
      </g>
      {o.props.hands === true && (
        <g>
          {[-1, 1].map((sd) => (
            <path key={sd} transform={`translate(${W / 2 + sd * W * 0.36},${H * 0.47 + (bh * k) / 2 - 40}) scale(${sd},1)`} d="M -60,140 Q -70,40 -20,0 Q 20,-20 40,10 Q 50,40 20,60 L 10,140 Z" fill={skin} stroke={INK} strokeWidth={7} strokeLinejoin="round" />
          ))}
        </g>
      )}
      <rect x={0} y={0} width={W} height={H} fill="url(#insVig)" />
      <defs>
        <radialGradient id="insVig" cx="0.5" cy="0.47" r="0.75">
          <stop offset="0.55" stopColor="#000" stopOpacity={0} />
          <stop offset="1" stopColor="#000" stopOpacity={0.7} />
        </radialGradient>
      </defs>
    </svg>
  );
};

export const OVERLAYS: Record<string, React.FC<OverlayProps>> = {
  objectInsert: ObjectInsert,
  title: TitleCard,
  caption: Caption,
  onomatopoeia: Onomatopoeia,
  speedlines: SpeedLines,
  heartbeat: Heartbeat,
  vignette: Vignette,
  choice: Choice,
  flash: Flash,
};
