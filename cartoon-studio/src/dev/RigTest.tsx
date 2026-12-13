import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { ACTIONS } from '../characters/actions';
import { Carter, Warren } from '../characters/Gentleman';
import { DEFAULT_FACE, DEFAULT_POSE, EXPRESSIONS, VISEMES, type Pose } from '../characters/rig';

type Row = { who: 'C' | 'W'; act: string; expr: string; hold?: string; holdL?: string; t?: number };
const rows: Row[] = [
  { who: 'W', act: 'holdLantern', expr: 'grim', hold: 'lantern' },
  { who: 'W', act: 'warn', expr: 'grim', hold: 'lantern' },
  { who: 'W', act: 'pushSlab', expr: 'grim', t: 0.3 },
  { who: 'W', act: 'descend', expr: 'grim', hold: 'lantern', t: 0.2 },
  { who: 'C', act: 'walkLantern', expr: 'worried', hold: 'lantern', t: 0.3 },
  { who: 'C', act: 'handset', expr: 'worried', hold: 'handset', holdL: 'spool' },
  { who: 'C', act: 'shout', expr: 'shouting', hold: 'handset' },
  { who: 'C', act: 'handsetFrozen', expr: 'terrified', hold: 'handset' },
];
export const RigTest: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: '#6d6a62' }}>
      <svg viewBox="0 0 2160 1300" width="100%" height="100%">
        {rows.map((p, i) => {
          const C = p.who === 'C' ? Carter : Warren;
          const out = ACTIONS[p.act](p.t ?? 0.4, {});
          return (
            <g key={i} transform={`translate(${170 + i * 260},1240) scale(0.62)`}>
              <C
                id={`t${i}`}
                t={frame / 30}
                pose={{ ...DEFAULT_POSE, ...(out.pose as Partial<Pose>) }}
                face={{ ...DEFAULT_FACE, ...EXPRESSIONS[p.expr], ...(out.face ?? {}) }}
                mouth={VISEMES.X}
                hold={{ R: p.hold ?? null, L: p.holdL ?? null }}
              />
            </g>
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};
