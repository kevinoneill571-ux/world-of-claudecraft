export const ULTIMATE_SLOT = 3;
const ULTIMATE_COOLDOWN = 45;
export const DAMAGE_FOCUSES = ['Intellect', 'Agility'] as const;
export type DamageFocus = (typeof DAMAGE_FOCUSES)[number];

export const ROLE_TUNING = {
  braceHeal: 82,
  bindingHeal: 220,
  bindingRange: 190,
  groveHeal: 29,
  groveRadius: 155,
  grovePulses: 6,
  reviveRange: 205,
  reviveHealthPercent: 55,
  reviveHealthPercentPerRank: 7,
} as const;

const wardenCore = [
  {
    id: 'cinder',
    cooldown: 2.6,
    range: 228,
    name: 'Cinder Bolt',
    key: '1',
    icon: 'bolt',
    color: '#f3a45f',
    description: 'Hurl fire at a single enemy. Burns the target for your Ashfall combo.',
  },
  {
    id: 'ashfall',
    cooldown: 5.5,
    range: 203,
    name: 'Ashfall',
    key: '2',
    icon: 'burst',
    color: '#f5ce7b',
    description: 'Strike the area around your target. Deals 40% extra damage to burning enemies.',
  },
  {
    id: 'rift',
    cooldown: 7,
    name: 'Rift Step',
    key: '3',
    icon: 'step',
    color: '#9bc4ef',
    description: 'Dash in the direction you are facing and damage enemies near the landing.',
  },
  {
    id: 'firebreak',
    cooldown: ULTIMATE_COOLDOWN,
    range: 203,
    name: 'Firebreak',
    key: '4',
    icon: 'burst',
    color: '#ff9b65',
    description:
      'Ignite a wide area around your target and deal heavy fire damage to enemies caught inside.',
  },
] as const;

const tankCore = [
  {
    id: 'rim-strike',
    name: 'Rim Strike',
    key: '1',
    icon: 'shield',
    color: '#e5bd80',
    cooldown: 3,
    range: 121,
    description: 'Slam an enemy with your shield, dealing damage and briefly stunning them.',
  },
  {
    id: 'challenge',
    name: 'Hold the Line',
    key: '2',
    icon: 'burst',
    color: '#ef9b7d',
    cooldown: 7,
    description: 'Damage nearby enemies and force them to attack you for a short time.',
  },
  {
    id: 'brace',
    name: 'Brace',
    key: '3',
    icon: 'brace',
    color: '#a2b8e8',
    cooldown: 8,
    description:
      'Restore ' +
      ROLE_TUNING.braceHeal +
      ' base health to yourself and take 35% less damage for 3 seconds. Each rank adds 0.6 seconds.',
  },
  {
    id: 'stand-together',
    name: 'Stand Together',
    key: '4',
    icon: 'rampart',
    color: '#f0d18b',
    cooldown: ULTIMATE_COOLDOWN,
    description:
      'Give yourself and nearby allies shields that absorb 210 damage for up to 8 seconds.',
  },
] as const;

const healerCore = [
  {
    id: 'sunlit-needle',
    name: 'Sunlit Needle',
    key: '1',
    icon: 'bolt',
    color: '#f5ce7b',
    cooldown: 2.8,
    range: 228,
    description: 'Deal a small burst of light damage to one enemy.',
  },
  {
    id: 'bind-wounds',
    name: 'Bind Wounds',
    key: '2',
    icon: 'ward',
    color: '#9ce1b8',
    cooldown: 14,
    description:
      'Restore ' +
      ROLE_TUNING.bindingHeal +
      ' base health instantly to your selected ally in range. With no ally selected, heal the most injured nearby ally or yourself.',
  },
  {
    id: 'grove-circle',
    name: 'Grove Circle',
    key: '3',
    icon: 'grove',
    color: '#a8d975',
    cooldown: 10,
    description:
      'Grow a field that restores ' +
      ROLE_TUNING.groveHeal +
      ' base health each second for ' +
      ROLE_TUNING.grovePulses +
      ' seconds to allies inside.',
  },
  {
    id: 'last-light',
    name: 'Last Light',
    key: '4',
    icon: 'crit',
    color: '#c6ef99',
    cooldown: 100,
    description:
      'Raise one nearby fallen ally where they died with 55% health. Each rank adds 7 percentage points. Select a fallen ally or let the spell find the nearest one.',
  },
] as const;

export const passiveTalents = [
  {
    name: 'Trailblazer',
    key: '',
    icon: 'wing',
    color: '#8bdac1',
    description: 'Move 8% faster per rank.',
  },
  {
    name: 'Quicksteel',
    key: '',
    icon: 'speed',
    color: '#9bc4ef',
    description: 'Gain 12% attack speed per rank, shortening the interval between basic attacks.',
  },
  {
    name: 'Heavy Hand',
    key: '',
    icon: 'sword',
    color: '#f3a45f',
    description: 'Deal 16% more damage per rank with basic attacks.',
  },
  {
    name: 'Fortune Edge',
    key: '',
    icon: 'crit',
    color: '#f5ce7b',
    description:
      'Gain 100 percentage points of crit chance per rank, up to 500%. Each stack adds 100% basic attack damage.',
  },
] as const;

export const heroClasses = {
  warden: {
    name: 'Causeway Warden',
    role: 'Damage',
    icon: 'bolt',
    color: '#f3a45f',
    health: 325,
    attack: 27,
    summary:
      'Choose Intellect for stronger spells or Agility for stronger attacks and a higher critical chance.',
    abilities: wardenCore,
  },
  tank: {
    name: 'Shieldbearer',
    role: 'Tank',
    icon: 'shield',
    color: '#e5bd80',
    health: 580,
    attack: 24,
    summary: 'Use Strength to withstand enemy attacks, recover health, and protect allies.',
    abilities: tankCore,
  },
  healer: {
    name: 'Field Healer',
    role: 'Healer',
    icon: 'ward',
    color: '#9ce1b8',
    health: 400,
    attack: 23,
    summary: 'Stabilize allies with a big heal, a healing field, or an in-combat resurrection.',
    abilities: healerCore,
  },
} as const;

export type HeroClassId = keyof typeof heroClasses;
type ClassAbility = (typeof heroClasses)[HeroClassId]['abilities'][number];
export type CoreAbility = Omit<
  ClassAbility,
  'id' | 'name' | 'description' | 'cooldown' | 'color' | 'range'
> & {
  readonly id:
    | ClassAbility['id']
    | 'gloom-dart'
    | 'umbra'
    | 'eclipse'
    | 'sear'
    | 'cleave'
    | 'inferno'
    | 'penumbra'
    | 'scarlet-mercy';
  readonly name: string;
  readonly description: string;
  readonly cooldown: number;
  readonly color: string;
  readonly range?: number;
  readonly healthCost?: number;
  readonly windup?: number;
};
export const CORE_COUNT = wardenCore.length;

export function classTalents(classId: HeroClassId) {
  return [...heroClasses[classId].abilities, ...passiveTalents];
}

export interface RoleStats {
  primary: DamageFocus | 'Strength';
  value: number;
  mitigation: number;
  spell: number;
  attack: number;
  basicCrit: number;
  spellCrit: number;
}

export function classStats(
  classId: HeroClassId,
  level: number,
  focus: DamageFocus = 'Intellect',
): RoleStats {
  const growth = Math.max(0, level - 1);
  if (classId === 'tank') {
    const strength = 24 + growth * 3;
    return {
      primary: 'Strength',
      value: strength,
      mitigation: strength * 0.005,
      spell: 1 + growth * 0.014,
      attack: 1 + growth * 0.022,
      basicCrit: 0,
      spellCrit: 0,
    };
  }
  const value = 24 + growth * 4;
  if (classId === 'healer')
    return {
      primary: 'Intellect',
      value,
      mitigation: 0,
      spell: 1 + growth * 0.025,
      attack: 1,
      basicCrit: 0,
      spellCrit: 0,
    };
  const agility = focus === 'Agility';
  return {
    primary: focus,
    value,
    mitigation: 0,
    spell: agility ? 1 + growth * 0.009 : 1.12 + growth * 0.024,
    attack: agility ? 1.22 + growth * 0.036 : 1,
    basicCrit: agility ? (value - 8) * 0.005 : (value - 8) * 0.0025,
    spellCrit: agility ? 0.08 + value * 0.0045 : 0.07 + value * 0.003,
  };
}
