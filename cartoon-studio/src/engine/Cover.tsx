/**
 * Portada: un fotograma real del episodio (sin subtítulos) con un texto corto de la serie.
 * El texto va en el tercio superior-medio, fuera de las zonas que tapan las interfaces.
 */
import React from 'react';
import { AbsoluteFill } from 'remotion';
import type { Timeline } from './types';
import { Episode } from './Episode';
import { ff, loadFonts, OSWALD, TITLE_FONT, TYPEWRITER } from './fonts';

export type CoverProps = { episodeId: string; timeline: Timeline | null; frame: number; text: string; kicker?: string };

export const Cover: React.FC<CoverProps> = ({ episodeId, timeline, text, kicker }) => {
  loadFonts();
  // Looks oscuros (noir1920, cinematic): Oswald sobrio; cartoon: rótulo grueso y amarillo.
  const noir = (timeline?.series.style.look ?? 'cartoon') !== 'cartoon';
  const accent = timeline?.series.style.emphasisColor ?? '#F2B33D';
  const words = text.trim().split(/\s+/);
  const size = words.join(' ').length > 14 ? 128 : 160;
  return (
    <AbsoluteFill>
      {/* el fotograma lo elige renderStill (props.frame); aquí el episodio corre normal */}
      <Episode episodeId={episodeId} timeline={timeline} clean />
      <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0) 45%, rgba(0,0,0,0) 70%, rgba(0,0,0,0.35) 100%)' }} />
      <AbsoluteFill style={{ alignItems: 'center', paddingTop: 300, paddingLeft: 70, paddingRight: 130 }}>
        {kicker ? (
          <div style={{ fontFamily: ff(noir ? TYPEWRITER : OSWALD), color: '#F1EBDD', fontSize: 52, letterSpacing: 6, textTransform: 'uppercase', marginBottom: 24, textShadow: '0 4px 12px #000' }}>
            {kicker}
          </div>
        ) : null}
        <div
          style={{
            fontFamily: ff(noir ? OSWALD : TITLE_FONT),
            fontWeight: 700,
            fontSize: size,
            lineHeight: 1.02,
            textAlign: 'center',
            textTransform: 'uppercase',
            color: noir ? '#F1EBDD' : '#FFD23F',
            WebkitTextStroke: noir ? '0px' : '10px #111',
            paintOrder: 'stroke fill',
            textShadow: noir ? '0 6px 24px #000, 0 0 2px #000' : '0 10px 0 #111',
          }}
        >
          {words.map((w, i) => (
            <span key={i} style={{ color: i === words.length - 1 ? accent : undefined }}>
              {w}{' '}
            </span>
          ))}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
