import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { DonaTere } from '../characters/DonaTere';
import { DEFAULT_FACE, DEFAULT_POSE, EXPRESSIONS, VISEMES, type Pose } from '../characters/rig';

const ph = { shoulderR: -100, elbowR: -115, wristR: 0, headTilt: 9 };
import { ACTIONS } from '../characters/actions';
const poses: { label: string; pose: Partial<Pose>; expr: string; vis: string; hold?: string }[] = ['frozen','handsOnCheeks','flinch','backstep'].map((a) => ({ label: a, pose: ACTIONS[a](0.2, {}).pose, expr: 'terrified', vis: 'X' }));
export const RigTest: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: '#e9d8b4' }}>
      <svg viewBox="0 0 2160 1300" width="100%" height="100%">
        {poses.map((p, i) => (
          <g key={i} transform={`translate(${280 + i * 530},1220) scale(1)`}>
            <DonaTere
              id={`t${i}`}
              t={frame / 30}
              pose={{ ...DEFAULT_POSE, ...p.pose }}
              face={{ ...DEFAULT_FACE, ...EXPRESSIONS[p.expr] }}
              mouth={VISEMES[p.vis]}
              hold={{ R: p.hold ?? null }}
            />
          </g>
        ))}
      </svg>
    </AbsoluteFill>
  );
};
