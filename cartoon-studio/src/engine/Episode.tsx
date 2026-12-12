/**
 * Composición principal: reproduce un Timeline resuelto.
 *   - cada plano se monta en su propia <Sequence> (cámara, set, actores, transiciones)
 *   - voces, efectos y música con fundidos y "ducking" automático bajo los diálogos
 *   - subtítulos, grano de película y viñeta globales
 */
import React, { useMemo } from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { evalActor } from './actor';
import { clamp, ease, noise, prog, sampleKeys, sampleState } from './anim';
import { loadFonts } from './fonts';
import { OVERLAYS } from './overlays';
import { CHARACTERS, SETS } from './registry';
import { Subtitles } from './Subtitles';
import type { ResolvedShot, ResolvedSound, Timeline } from './types';

const VW = 1080;
const VH = 1920;

// ---------------------------------------------------------------------------
function cameraAt(shot: ResolvedShot, t: number) {
  const c = sampleKeys(shot.camera, t, ['x', 'y', 'zoom', 'rot']);
  let sx = 0;
  let sy = 0;
  let sr = 0;
  for (const s of shot.shake) {
    const d = t - s.t;
    if (d < 0 || d > s.duration) continue;
    const env = (1 - d / s.duration) ** 2 * s.intensity;
    sx += noise(t * 38, 1) * 40 * env;
    sy += noise(t * 38, 2) * 40 * env;
    sr += noise(t * 30, 3) * 2 * env;
  }
  return { x: c.x, y: c.y, zoom: c.zoom, rot: c.rot + sr, sx, sy };
}

const World: React.FC<{ tl: Timeline; shot: ResolvedShot; t: number }> = ({ tl, shot, t }) => {
  const inst = tl.sets[shot.set];
  if (!inst) throw new Error(`Set "${shot.set}" no existe en el episodio`);
  const mod = SETS[inst.type];
  if (!mod) throw new Error(`Tipo de set "${inst.type}" no registrado`);
  const wt = shot.freezeAt !== null ? Math.min(t, shot.freezeAt) : t;
  const s = sampleState(inst.state, wt);
  const cam = cameraAt(shot, shot.freezeAt !== null && t > shot.freezeAt ? shot.freezeAt : t);

  const items: { z: number; key: string; node: React.ReactNode }[] = [];
  mod.layers.forEach((L, i) => {
    const R = L.render;
    items.push({ z: L.z, key: `L${i}`, node: <R t={wt} s={s} uid={`${shot.id}-${i}`} /> });
  });
  for (const actor of inst.actors) {
    const f = evalActor(actor, wt, tl.lines);
    const C = CHARACTERS[actor.character];
    if (!C) throw new Error(`Personaje "${actor.character}" no registrado`);
    const ds = mod.depthScale ? mod.depthScale(f.y) : 1;
    const sc = f.scale * ds;
    items.push({
      z: f.z + 0.5,
      key: `A-${actor.id}`,
      node: (
        <g transform={`translate(${f.x},${f.y}) scale(${sc * f.facing},${sc})`}>
          <C id={`${shot.id}-${actor.id}`} pose={f.pose} face={f.face} mouth={f.mouth} hold={f.hold} t={wt} />
        </g>
      ),
    });
  }
  items.sort((a, b) => a.z - b.z);

  return (
    <svg
      width={VW}
      height={VH}
      viewBox={`0 0 ${VW} ${VH}`}
      style={{ position: 'absolute', inset: 0, background: '#0b0816' }}
    >
      <g
        transform={`translate(${VW / 2 + cam.sx},${VH / 2 + cam.sy}) rotate(${cam.rot}) scale(${cam.zoom}) translate(${-cam.x},${-cam.y})`}
      >
        {items.map((it) => (
          <React.Fragment key={it.key}>{it.node}</React.Fragment>
        ))}
      </g>
    </svg>
  );
};

/** Efectos de entrada/salida de plano aplicados al contenedor. */
function transitionStyle(shot: ResolvedShot, t: number): { style: React.CSSProperties; cover: React.ReactNode } {
  const style: React.CSSProperties = {};
  const filters: string[] = [];
  let cover: React.ReactNode = null;
  const tin = shot.transitionIn;
  const tout = shot.transitionOut;
  const pin = tin.type === 'cut' ? 1 : clamp((t - shot.start) / tin.duration);
  const pout = tout.type === 'cut' ? 0 : clamp((t - (shot.end - tout.duration)) / tout.duration);
  const transforms: string[] = [];

  const apply = (type: string, p: number, dir: 1 | -1) => {
    // p: 0 = totalmente oculto, 1 = visible
    if (p >= 1) return;
    switch (type) {
      case 'fade':
        cover = <AbsoluteFill style={{ background: '#000', opacity: 1 - ease('inOut', p) }} />;
        break;
      case 'flash':
        cover = <AbsoluteFill style={{ background: '#fff', opacity: 1 - ease('out', p) }} />;
        break;
      case 'iris': {
        const r = ease(dir === 1 ? 'out' : 'in', p) * 120;
        style.clipPath = `circle(${r}% at 50% 45%)`;
        break;
      }
      case 'whip': {
        const e = ease(dir === 1 ? 'out' : 'in', p);
        transforms.push(`translateX(${(1 - e) * 1080 * dir}px)`);
        filters.push(`blur(${(1 - e) * 40}px)`);
        break;
      }
      case 'zoomBlur': {
        const e = ease('out', p);
        transforms.push(`scale(${1 + (1 - e) * 0.5})`);
        filters.push(`blur(${(1 - e) * 24}px)`);
        cover = <AbsoluteFill style={{ background: '#fff', opacity: (1 - e) * 0.6 }} />;
        break;
      }
    }
  };
  apply(tin.type, pin, 1);
  if (pout > 0) apply(tout.type, 1 - pout, -1);
  if (transforms.length) style.transform = transforms.join(' ');
  if (filters.length) style.filter = filters.join(' ');
  return { style, cover };
}

function gradeFilter(shot: ResolvedShot, t: number): string | undefined {
  if (shot.grade === 'freeze' && shot.freezeAt !== null && t >= shot.freezeAt) {
    const k = clamp((t - shot.freezeAt) / 0.25);
    return `saturate(${1 - 0.7 * k}) contrast(${1 + 0.25 * k}) sepia(${0.35 * k}) brightness(${1 - 0.1 * k})`;
  }
  if (shot.grade === 'cold') return 'saturate(0.85) hue-rotate(-8deg)';
  if (shot.grade === 'eerie') return 'saturate(0.8) hue-rotate(18deg) contrast(1.1)';
  return undefined;
}

const ShotView: React.FC<{ tl: Timeline; shot: ResolvedShot; from: number }> = ({ tl, shot, from }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = (from + frame) / fps;
  const { style, cover } = transitionStyle(shot, t);
  const grade = gradeFilter(shot, t);
  const frozen = shot.freezeAt !== null && t >= shot.freezeAt;
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ ...style, overflow: 'hidden' }}>
        <AbsoluteFill style={{ filter: grade }}>
          <World tl={tl} shot={shot} t={t} />
        </AbsoluteFill>
        {frozen && <FreezeFx t={t - (shot.freezeAt ?? 0)} />}
        {shot.overlays
          .filter((o) => t >= o.start && t < o.end)
          .map((o, i) => {
            const O = OVERLAYS[o.type];
            if (!O) throw new Error(`Overlay "${o.type}" no existe`);
            return <O key={i} t={t} o={o} decision={tl.decision} series={tl.series} episode={tl.episode} />;
          })}
      </AbsoluteFill>
      {cover}
    </AbsoluteFill>
  );
};

/** Efecto de "imagen congelada": destello, marco de película y bordes de cómic. */
const FreezeFx: React.FC<{ t: number }> = ({ t }) => (
  <AbsoluteFill>
    <AbsoluteFill style={{ background: '#fff', opacity: 1 - prog(t, 0, 0.35, 'out') }} />
    <AbsoluteFill
      style={{
        boxShadow: 'inset 0 0 0 22px #1a120e, inset 0 0 220px rgba(0,0,0,0.85)',
      }}
    />
    <AbsoluteFill
      style={{
        backgroundImage: 'radial-gradient(rgba(0,0,0,0.25) 2px, transparent 2.5px)',
        backgroundSize: '14px 14px',
        mixBlendMode: 'multiply',
        opacity: clamp(t / 0.3) * 0.6,
      }}
    />
  </AbsoluteFill>
);

// ---------------------------------------------------------------------------
const SoundTrack: React.FC<{ tl: Timeline }> = ({ tl }) => {
  const { fps } = useVideoConfig();
  const speech = tl.lines.map((l) => [l.start, l.end] as const);
  const duckAt = (t: number) => {
    let d = 0;
    for (const [a, b] of speech) {
      const v = t < a ? clamp(1 - (a - t) / 0.3) : t > b ? clamp(1 - (t - b) / 0.5) : 1;
      d = Math.max(d, v);
    }
    return d;
  };
  const envelope = (s: ResolvedSound, t: number) => {
    let v = s.volume;
    if (s.fadeIn > 0) v *= clamp((t - s.start) / s.fadeIn);
    if (s.fadeOut > 0) v *= clamp((s.end - t) / s.fadeOut);
    if (s.kind === 'music') v *= 1 - 0.5 * duckAt(t);
    return v;
  };
  return (
    <>
      {tl.lines.map((l) => (
        <Sequence key={l.id} from={Math.round(l.start * fps)} name={`voz ${l.id}`} layout="none">
          <Audio src={staticFile(l.src)} volume={l.volume} />
        </Sequence>
      ))}
      {tl.sounds.map((s) => {
        const from = Math.round(s.start * fps);
        const dur = Math.max(1, Math.round((s.end - s.start) * fps));
        return (
          <Sequence key={s.id} from={from} durationInFrames={dur} name={s.id} layout="none">
            <Audio
              src={staticFile(s.src)}
              loop={s.loop}
              playbackRate={s.playbackRate}
              volume={(f) => envelope(s, s.start + f / fps)}
            />
          </Sequence>
        );
      })}
    </>
  );
};

const FilmGrain: React.FC<{ frame: number }> = ({ frame }) => (
  <AbsoluteFill style={{ pointerEvents: 'none' }}>
    <svg width={VW} height={VH} style={{ position: 'absolute', inset: 0, opacity: 0.09, mixBlendMode: 'overlay' }}>
      <filter id={`grain${frame % 6}`}>
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={1} seed={frame % 6} />
      </filter>
      <rect width={VW} height={VH} filter={`url(#grain${frame % 6})`} />
    </svg>
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 62%, rgba(0,0,0,0.45) 100%)' }} />
  </AbsoluteFill>
);

export const Episode: React.FC<{ episodeId: string; timeline: Timeline | null }> = ({ timeline }) => {
  loadFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tl = timeline;
  const shotsMemo = useMemo(() => tl?.shots ?? [], [tl]);
  if (!tl) return <AbsoluteFill style={{ background: '#000' }} />;
  const t = frame / fps;
  const shot = shotsMemo.find((s) => t >= s.start && t < s.end) ?? shotsMemo[shotsMemo.length - 1];
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {shotsMemo.map((s) => {
        const from = Math.round(s.start * fps);
        const to = Math.round(s.end * fps);
        return (
          <Sequence key={s.id} from={from} durationInFrames={Math.max(1, to - from)} name={s.id}>
            <ShotView tl={tl} shot={s} from={from} />
          </Sequence>
        );
      })}
      <FilmGrain frame={frame} />
      <Subtitles t={t} lines={tl.lines} position={shot.subtitles} />
      <SoundTrack tl={tl} />
    </AbsoluteFill>
  );
};
