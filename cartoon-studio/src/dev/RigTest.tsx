import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { ACTIONS } from '../characters/actions';
import { Carter, Warren } from '../characters/Gentleman';
import { Lucia, LuciaOtra } from '../characters/Modern';
import { DEFAULT_FACE, DEFAULT_POSE, EXPRESSIONS, VISEMES, type Pose } from '../characters/rig';

type Row = { who: 'C' | 'W' | 'L' | 'O'; act: string; expr: string; hold?: string; holdL?: string; t?: number };
const NOIR_ROWS: Row[] = [
  { who: 'W', act: 'holdLantern', expr: 'grim', hold: 'lantern' },
  { who: 'W', act: 'warn', expr: 'grim', hold: 'lantern' },
  { who: 'W', act: 'pushSlab', expr: 'grim', t: 0.3 },
  { who: 'W', act: 'descend', expr: 'grim', hold: 'lantern', t: 0.2 },
  { who: 'C', act: 'walkLantern', expr: 'worried', hold: 'lantern', t: 0.3 },
  { who: 'C', act: 'handset', expr: 'worried', hold: 'handset', holdL: 'spool' },
  { who: 'C', act: 'shout', expr: 'shouting', hold: 'handset' },
  { who: 'C', act: 'handsetFrozen', expr: 'terrified', hold: 'handset' },
];
const MODERN_ROWS: Row[] = [
  { who: 'L', act: 'idle', expr: 'tired' },
  { who: 'L', act: 'walk', expr: 'worried', t: 0.3 },
  { who: 'L', act: 'peephole', expr: 'suspicious', t: 0.8 },
  { who: 'L', act: 'handOverMouth', expr: 'terrified', t: 0.5 },
  { who: 'L', act: 'backAgainstDoor', expr: 'frozen', t: 0.5 },
  { who: 'L', act: 'leanIn', expr: 'worried', t: 1 },
  { who: 'L', act: 'hugSelf', expr: 'scared' },
  { who: 'O', act: 'idle', expr: 'neutral' },
];
const WHO = { C: Carter, W: Warren, L: Lucia, O: LuciaOtra };
export const RigTest: React.FC<{ set?: 'noir' | 'modern' }> = ({ set = 'modern' }) => {
  const rows = set === 'noir' ? NOIR_ROWS : MODERN_ROWS;
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: '#6d6a62' }}>
      <svg viewBox="0 0 2160 1300" width="100%" height="100%">
        {rows.map((p, i) => {
          const C = WHO[p.who];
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
