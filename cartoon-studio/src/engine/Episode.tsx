/**
 * Composición principal: reproduce un Timeline resuelto.
 *   - cada plano se monta en su propia <Sequence> (cámara, set, actores, transiciones)
 *   - voces, efectos y música con fundidos y "ducking" automático bajo los diálogos
 *   - subtítulos, grano de película y viñeta globales
 */
import React, { useMemo } from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { evalActor } from './actor';
import { clamp, ease, noise, prog, rand, sampleKeys, sampleState } from './anim';
import { loadFonts } from './fonts';
import { OVERLAYS } from './overlays';
import { CHARACTERS, SETS } from './registry';
import { OBJECTS } from '../objects/registry';
import { NarrativeObject } from '../objects/NarrativeObject';
import { sampleObject } from '../objects/sample';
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
  for (const o of inst.objects ?? []) {
    const def = OBJECTS[o.object];
    if (!def) throw new Error(`Objeto "${o.object}" no registrado (factory objects sync)`);
    const f = sampleObject(o, wt);
    if (!f.visible) continue;
    items.push({
      z: f.z,
      key: `O-${o.id}`,
      node: (
        <g transform={`translate(${f.x},${f.y}) rotate(${f.rot}) scale(${f.scale})`}>
          <NarrativeObject def={def} state={f.state} t={wt} uid={`${shot.id}-${o.id}`} vars={o.vars} since={f.sinceState} />
        </g>
      ),
    });
  }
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

/** Etalonaje base de la serie. */
export const LOOKS: Record<string, string> = {
  cartoon: '',
  noir1920: 'saturate(0.38) contrast(1.28) brightness(0.9) sepia(0.22)',
  /** Cartoon cinematográfico nocturno: color plano algo desaturado y más contraste. */
  cinematic: 'saturate(0.78) contrast(1.12) brightness(0.97)',
};

function gradeFilter(shot: ResolvedShot, t: number, look = 'cartoon'): string | undefined {
  const base = LOOKS[look] ?? '';
  const g = shotGrade(shot, t);
  return [base, g].filter(Boolean).join(' ') || undefined;
}

function shotGrade(shot: ResolvedShot, t: number): string | undefined {
  if (shot.grade === 'freeze' && shot.freezeAt !== null && t >= shot.freezeAt) {
    const k = clamp((t - shot.freezeAt) / 0.25);
    return `saturate(${1 - 0.7 * k}) contrast(${1 + 0.25 * k}) sepia(${0.35 * k}) brightness(${1 - 0.1 * k})`;
  }
  if (shot.grade === 'cold') return 'saturate(0.85) hue-rotate(-8deg)';
  if (shot.grade === 'eerie') return 'saturate(0.8) hue-rotate(18deg) contrast(1.1)';
  if (shot.grade === 'blood') return 'sepia(0.6) saturate(2.4) hue-rotate(-25deg) contrast(1.2)';
  if (shot.grade === 'void') return 'brightness(0.75) contrast(1.4)';
  return undefined;
}

const ShotView: React.FC<{ tl: Timeline; shot: ResolvedShot; from: number }> = ({ tl, shot, from }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = (from + frame) / fps;
  const { style, cover } = transitionStyle(shot, t);
  const grade = gradeFilter(shot, t, tl.series.style.look);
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
      {/* en previsualización sin audio (animatic) las líneas no tienen archivo */}
      {tl.lines
        .filter((l) => l.src)
        .map((l) => (
          <Sequence key={l.id} from={Math.round(l.start * fps)} name={`voz ${l.id}`} layout="none">
            <Audio src={staticFile(l.src)} volume={l.volume} />
          </Sequence>
        ))}
      {tl.sounds.filter((s) => s.src).map((s) => {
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

const FilmGrain: React.FC<{ frame: number; look?: string }> = ({ frame, look }) => {
  const noir = look === 'noir1920';
  const seed = frame % 8;
  // película antigua: rayas verticales, motas de polvo y parpadeo de exposición
  const scratches = noir
    ? [0, 1, 2].map((i) => ({ x: rand(frame * 3 + i, 7) * VW, show: rand(frame + i * 11, 3) > 0.55, w: 1 + rand(frame + i, 5) * 2 }))
    : [];
  const dust = noir
    ? [0, 1, 2, 3].map((i) => ({ x: rand(frame * 7 + i, 1) * VW, y: rand(frame * 5 + i, 2) * VH, r: 2 + rand(frame + i, 4) * 5, show: rand(frame + i * 3, 9) > 0.6 }))
    : [];
  const flicker = noir ? 0.06 + 0.06 * rand(frame, 13) : 0;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <svg width={VW} height={VH} style={{ position: 'absolute', inset: 0, opacity: noir ? 0.2 : 0.09, mixBlendMode: 'overlay' }}>
        <filter id={`grain${seed}`}>
          <feTurbulence type="fractalNoise" baseFrequency={noir ? 0.95 : 0.85} numOctaves={1} seed={seed} />
        </filter>
        <rect width={VW} height={VH} filter={`url(#grain${seed})`} />
      </svg>
      {noir && (
        <svg width={VW} height={VH} style={{ position: 'absolute', inset: 0 }}>
          {scratches.filter((s) => s.show).map((s, i) => (
            <rect key={i} x={s.x} y={0} width={s.w} height={VH} fill="#fff" opacity={0.12} />
          ))}
          {dust.filter((d) => d.show).map((d, i) => (
            <circle key={i} cx={d.x} cy={d.y} r={d.r} fill="#000" opacity={0.5} />
          ))}
        </svg>
      )}
      {noir && <AbsoluteFill style={{ background: '#000', opacity: flicker }} />}
      <AbsoluteFill
        style={{
          background: noir
            ? 'radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,0.78) 100%)'
            : 'radial-gradient(ellipse at center, rgba(0,0,0,0) 62%, rgba(0,0,0,0.45) 100%)',
        }}
      />
    </AbsoluteFill>
  );
};

export const Episode: React.FC<{ episodeId: string; timeline: Timeline | null; clean?: boolean }> = ({ timeline, clean }) => {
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
      <FilmGrain frame={frame} look={tl.series.style.look} />
      {/* clean: sin subtítulos ni audio (portadas y fotogramas de referencia) */}
      {!clean && <Subtitles t={t} lines={tl.lines} position={shot.subtitles} style={tl.series.style} />}
      {!clean && <SoundTrack tl={tl} />}
    </AbsoluteFill>
  );
};
