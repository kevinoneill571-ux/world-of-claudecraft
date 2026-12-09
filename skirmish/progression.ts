import { CORE_COUNT, passiveTalents } from './classes.ts';

import type { SpecializationId } from './specializations.ts';

export const MAX_LEVEL = 12;
export const MAX_RANK = 5;

export interface Progression {
  level: number;
  xp: number;
  points: number;
  ranks: number[];
  last: number;
  specialization: { path: SpecializationId; tier: number } | null;
}

export function createProgression(): Progression {
  return {
    level: 1,
    xp: 0,
    points: 0,
    ranks: Array<number>(CORE_COUNT + passiveTalents.length).fill(0),
    last: -1,
    specialization: null,
  };
}

export function xpNeeded(level: number): number {
  return Math.round(75 + 58 * Math.log(level));
}

export function grantXp(progress: Progression, xp: number): number {
  const previous = progress.level;
  if (previous === MAX_LEVEL) return 0;
  progress.xp += xp;
  while (progress.level < MAX_LEVEL && progress.xp >= xpNeeded(progress.level)) {
    progress.xp -= xpNeeded(progress.level);
    progress.level += 1;
    progress.points += 1;
  }
  if (progress.level === MAX_LEVEL) progress.xp = 0;
  return progress.level - previous;
}

export function canUpgrade(progress: Progression, index: number): boolean {
  return (
    Number.isInteger(index) &&
    index >= 0 &&
    index < progress.ranks.length &&
    progress.points > 0 &&
    progress.last !== index &&
    progress.ranks[index] < MAX_RANK
  );
}

export function upgrade(progress: Progression, index: number): boolean {
  if (!canUpgrade(progress, index)) return false;
  progress.ranks[index] += 1;
  progress.points -= 1;
  progress.last = index;
  return true;
}

export function modifiers(progress: Progression) {
  return {
    speed: 1 + 0.08 * progress.ranks[4],
    interval: 1 / (1 + 0.12 * progress.ranks[5]),
    damage: 1 + 0.16 * progress.ranks[6],
    crit: Math.min(5, 0.12 + progress.ranks[7]),
    levelPower: 1 + 0.055 * (progress.level - 1),
  };
}

export function critStacks(chance: number, roll: number): number {
  const guaranteed = Math.floor(chance);
  return guaranteed + Number(roll < chance - guaranteed);
}

export function abilityPower(progress: Progression, index: number): number {
  return (1 + 0.24 * progress.ranks[index]) * modifiers(progress).levelPower;
}
