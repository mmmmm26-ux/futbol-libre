import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './project';

export interface Pricing {
  verified: boolean | string;
  verifiedAt: string | null;
  elevenlabs: {
    ttsCreditsPerCharacter: Record<string, number>;
    sfxCreditsPerSecond: number;
    musicCreditsPerSecond: number;
    usdPerCredit: number | null;
  };
}

export function loadPricing(): Pricing {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'pricing.json'), 'utf8')) as Pricing;
}

/** Créditos estimados de un elemento del plan de audio. */
export function estimateCredits(
  pr: Pricing,
  item: { kind: string; units: number; model?: string; status?: string },
): number {
  const e = pr.elevenlabs;
  if (item.kind === 'lines') return item.units * (e.ttsCreditsPerCharacter[item.model ?? 'default'] ?? e.ttsCreditsPerCharacter.default);
  if (item.kind === 'sfx') return item.units * e.sfxCreditsPerSecond;
  if (item.kind === 'music') return item.units * e.musicCreditsPerSecond;
  return 0;
}

export function creditsToUsd(pr: Pricing, credits: number): number | null {
  return pr.elevenlabs.usdPerCredit === null ? null : credits * pr.elevenlabs.usdPerCredit;
}
