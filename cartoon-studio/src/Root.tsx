import React from 'react';
import { Composition, staticFile } from 'remotion';
import { Episode } from './engine/Episode';
import type { Timeline } from './engine/types';
import { RigTest } from './dev/RigTest';
import { Cover, type CoverProps } from './engine/Cover';

type Props = { episodeId: string; timeline: Timeline | null };

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="Episode"
      component={Episode}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={300}
      defaultProps={{ episodeId: 'dona-tere-ep01', timeline: null } as Props}
      calculateMetadata={async ({ props }) => {
        const res = await fetch(staticFile(`generated/${props.episodeId}/timeline.json`));
        const timeline = (await res.json()) as Timeline;
        return {
          durationInFrames: timeline.durationInFrames,
          fps: timeline.fps,
          width: timeline.width,
          height: timeline.height,
          props: { ...props, timeline },
        };
      }}
    />
    <Composition
      id="Cover"
      component={Cover}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={1}
      defaultProps={{ episodeId: 'dona-tere-ep01', timeline: null, frame: 0, text: 'Portada' } as CoverProps}
      calculateMetadata={async ({ props }) => {
        const res = await fetch(staticFile(`generated/${props.episodeId}/timeline.json`));
        const timeline = (await res.json()) as Timeline;
        // Dura lo mismo que el episodio: renderStill pide el fotograma exacto de la portada
        // (con 1 solo fotograma, las secuencias posteriores al inicio no se montaban).
        return { props: { ...props, timeline }, durationInFrames: Math.max(1, Math.ceil(timeline.duration * timeline.fps)) };
      }}
    />
    <Composition id="RigTest" component={RigTest} durationInFrames={60} fps={30} width={2160} height={1300} />
  </>
);
