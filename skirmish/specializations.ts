import { type CoreAbility, type HeroClassId, heroClasses, ROLE_TUNING } from './classes.ts';
import type { Progression } from './progression.ts';

export const specializationLevels = [4, 7, 10] as const;

export const specializationTracks = {
  darkmagic: {
    classId: 'warden',
    name: 'Dark Magic',
    nodes: [
      [
        'Umbral Arts',
        'Replace your fire spells with Gloom Dart, Umbral Well, and Eclipse. Gloom Dart hexes enemies for 6 seconds.',
      ],
      [
        'Deepening Gloom',
        'Umbral Well covers a wider area and hits hexed enemies for 50% more damage.',
      ],
      ['Total Eclipse', 'Eclipse deals 25% more damage to hexed enemies and refreshes their hex.'],
    ],
  },
  riftblade: {
    classId: 'warden',
    name: 'Riftblade',
    nodes: [
      [
        'Embersteel',
        'Fight up close with Ember Cut, Cinder Sweep, and Emberstorm. Ember Cut and faster basic attacks stack a burn up to 3 times.',
      ],
      ['Rift Shock', 'Rift Step recharges in 5.25 seconds and hits a wider landing area.'],
      [
        'Afterwind',
        'Rift Step grants 35% movement speed for 3 seconds. Emberstorm deals bonus damage for each burn stack.',
      ],
    ],
  },
  bulwark: {
    classId: 'tank',
    name: 'Bulwark',
    nodes: [
      [
        'Second Breath',
        'Gain 12% maximum health. Brace restores half again as much health over the next 4 seconds.',
      ],
      [
        'Deep Reserves',
        'Raise the maximum health bonus to 20% and double the healing over time from Brace.',
      ],
      ['Reinforced Line', 'Stand Together shields absorb 35% more damage.'],
    ],
  },
  vanguard: {
    classId: 'tank',
    name: 'Vanguard',
    nodes: [
      [
        'Perfect Guard',
        'Brace reduces damage by 60% for its first 1.5 seconds. Hold the Line reaches a wider area.',
      ],
      ['Unbroken Challenge', 'Hold the Line taunts enemies for 1.5 seconds longer.'],
      [
        'Counterguard',
        'Hold the Line grants a 5-second shield worth 45 damage per enemy taunted, up to 180.',
      ],
    ],
  },
  lifebinder: {
    classId: 'healer',
    name: 'Lifebinder',
    nodes: [
      ['Long Reach', 'Bind Wounds reaches 29% farther.'],
      ['Steady Hands', 'Bind Wounds recharges in 11 seconds.'],
      [
        'Second Dawn',
        'Last Light revives with 15 percentage points more health, up to full health.',
      ],
    ],
  },
  grovekeeper: {
    classId: 'healer',
    name: 'Grovekeeper',
    nodes: [
      ['Deep Roots', 'Grove Circle covers a 23% larger radius.'],
      ['Evergreen', 'Grove Circle heals once a second for 8 seconds.'],
      ['Sheltering Grove', 'Grove Circle heals allies below 40% health for 50% more per tick.'],
    ],
  },
  penitent: {
    classId: 'healer',
    name: 'Twilight Penitent',
    nodes: [
      [
        'Light and Shadow',
        'Spend 8% of maximum health on a Gloam Lance or 12% on a powerful Mercy at Dusk heal for another ally. Your Grove Circle heals 25% less.',
      ],
      ['Measured Sacrifice', 'Gloam Lance costs 6% of maximum health and Mercy at Dusk costs 9%.'],
      [
        'Twilight Cadence',
        'Alternate Lance and Mercy within 5 seconds for 25% more damage or healing on the second spell.',
      ],
    ],
  },
} as const;

export type SpecializationId = keyof typeof specializationTracks;
export const specializationIds = Object.keys(specializationTracks) as SpecializationId[];

export function specializationRank(progress: Progression, path: SpecializationId) {
  return progress.specialization?.path === path ? progress.specialization.tier : 0;
}

export function canSpecialize(
  progress: Progression,
  classId: HeroClassId,
  path: SpecializationId,
  tier: number,
) {
  return (
    specializationTracks[path]?.classId === classId &&
    progress.points > 0 &&
    progress.level >= specializationLevels[tier - 1] &&
    (!progress.specialization || progress.specialization.path === path) &&
    tier === specializationRank(progress, path) + 1
  );
}

export function unlockSpecialization(
  progress: Progression,
  classId: HeroClassId,
  path: SpecializationId,
  tier: number,
) {
  if (!canSpecialize(progress, classId, path, tier)) return false;
  progress.specialization = { path, tier };
  progress.points -= 1;
  progress.last = -1;
  return true;
}

const darkSpells = {
  0: {
    id: 'gloom-dart',
    name: 'Gloom Dart',
    color: '#cc9dff',
    description: 'Fire a bolt of shadow that hexes an enemy for 6 seconds.',
  },
  1: {
    id: 'umbra',
    name: 'Umbral Well',
    color: '#a2a1ff',
    description: 'Open a shadow well centered on your target. Hexed enemies take extra damage.',
  },
  3: {
    id: 'eclipse',
    name: 'Eclipse',
    color: '#dbadff',
    description:
      'After a brief windup, collapse an eclipse around your target for heavy area damage.',
  },
} as const;

const riftbladeSpells = {
  0: {
    id: 'sear',
    name: 'Ember Cut',
    range: 84,
    cooldown: 2.3,
    color: '#ffb07d',
    description:
      'Cut a nearby enemy. Ember Cut and basic attacks burn enemies once per second for 4 seconds, stacking up to 3 times.',
  },
  1: {
    id: 'cleave',
    name: 'Cinder Sweep',
    range: undefined,
    color: '#ffd18b',
    description: 'Sweep your blades around you. Enemies with your burn take 30% more damage.',
  },
  3: {
    id: 'inferno',
    name: 'Emberstorm',
    range: undefined,
    color: '#ffa077',
    description: 'After a brief windup, unleash a burst of fire around you.',
  },
} as const;

export function effectiveAbility(
  progress: Progression,
  classId: HeroClassId,
  slot: number,
): CoreAbility {
  const base: CoreAbility = heroClasses[classId].abilities[slot];
  if (!base) return base;
  if (classId === 'warden') {
    const windup = slot === 3 ? 0.4 : undefined;
    if (specializationRank(progress, 'darkmagic'))
      return { ...base, ...darkSpells[slot as keyof typeof darkSpells], windup };
    const tier = specializationRank(progress, 'riftblade');
    if (tier)
      return {
        ...base,
        cooldown: slot === 2 && tier >= 2 ? 5.25 : base.cooldown,
        ...riftbladeSpells[slot as keyof typeof riftbladeSpells],
        windup,
      };
    return windup ? { ...base, windup } : base;
  }

  const penitent = specializationRank(progress, 'penitent');
  if (classId === 'healer' && penitent) {
    if (slot === 0)
      return {
        ...base,
        id: 'penumbra',
        name: 'Gloam Lance',
        color: '#c5a4ff',
        range: 235,
        cooldown: 4.5,
        healthCost: penitent >= 2 ? 0.06 : 0.08,
        description: 'Drive a lance of shadow into an enemy.',
      };
    if (slot === 1)
      return {
        ...base,
        id: 'scarlet-mercy',
        name: 'Mercy at Dusk',
        color: '#f9c2cb',
        cooldown: 15,
        healthCost: penitent >= 2 ? 0.09 : 0.12,
        description:
          'Channel light into another ally for a large instant heal. With no ally selected, heal the most injured nearby teammate.',
      };
  }
  if (classId === 'healer' && slot === 1 && specializationRank(progress, 'lifebinder') >= 2)
    return { ...base, cooldown: 11 };
  return base;
}

export function extraMaxHealth(progress: Progression) {
  const bulwark = specializationRank(progress, 'bulwark');
  return bulwark >= 2 ? 0.2 : bulwark ? 0.12 : 0;
}

export function bindingRange(progress: Progression) {
  return specializationRank(progress, 'lifebinder') >= 1 ? 245 : ROLE_TUNING.bindingRange;
}

export function groveRadius(progress: Progression) {
  return specializationRank(progress, 'grovekeeper') >= 1 ? 190 : ROLE_TUNING.groveRadius;
}

export function challengeRadius(progress: Progression) {
  return specializationRank(progress, 'vanguard') >= 1 ? 185 : 148;
}
