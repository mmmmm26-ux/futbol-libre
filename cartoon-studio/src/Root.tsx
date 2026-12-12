import React from 'react';
import { Composition, staticFile } from 'remotion';
import { Episode } from './engine/Episode';
import type { Timeline } from './engine/types';
import { RigTest } from './dev/RigTest';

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
    <Composition id="RigTest" component={RigTest} durationInFrames={60} fps={30} width={2160} height={1300} />
  </>
);
