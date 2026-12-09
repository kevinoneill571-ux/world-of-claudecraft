export const ULTIMATE_SLOT = 3;
const ULTIMATE_COOLDOWN = 45;

const wardenCore = [
  {
    id: 'cinder',
    cooldown: 2.6,
    range: 228,
    name: 'Cinder Bolt',
    key: 'Q',
    icon: 'bolt',
    color: '#f3a45f',
    description: 'Hurl fire at a single enemy. Burns the target for your Ashfall combo.',
  },
  {
    id: 'ashfall',
    cooldown: 5.5,
    range: 203,
    name: 'Ashfall',
    key: 'W',
    icon: 'burst',
    color: '#f5ce7b',
    description: 'Strike the area around your target. Deals 40% extra damage to burning enemies.',
  },
  {
    id: 'rift',
    cooldown: 7,
    name: 'Rift Step',
    key: 'E',
    icon: 'step',
    color: '#9bc4ef',
    description:
      'Dash toward your cursor or movement direction and damage enemies near the landing.',
  },
  {
    id: 'last-light',
    cooldown: ULTIMATE_COOLDOWN,
    name: 'Last Light',
    key: 'R',
    icon: 'ward',
    color: '#8bdac1',
    description:
      'Restore 130 health to all nearby allies, including yourself, and reduce incoming damage by 35% for 5 seconds.',
  },
] as const;

const tankCore = [
  {
    id: 'rim-strike',
    name: 'Rim Strike',
    key: 'Q',
    icon: 'shield',
    color: '#e5bd80',
    cooldown: 3,
    range: 121,
    description: 'Slam an enemy with your shield, dealing damage and briefly stunning them.',
  },
  {
    id: 'challenge',
    name: 'Hold the Line',
    key: 'W',
    icon: 'burst',
    color: '#ef9b7d',
    cooldown: 7,
    description: 'Damage nearby enemies and force them to attack you for a short time.',
  },
  {
    id: 'brace',
    name: 'Brace',
    key: 'E',
    icon: 'brace',
    color: '#a2b8e8',
    cooldown: 8,
    description:
      'Take 35% less damage for 3 seconds. Each rank extends the duration by 0.6 seconds.',
  },
  {
    id: 'stand-together',
    name: 'Stand Together',
    key: 'R',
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
    key: 'Q',
    icon: 'bolt',
    color: '#f5ce7b',
    cooldown: 2.8,
    range: 228,
    description: 'Damage an enemy and heal the most injured ally near you, including yourself.',
  },
  {
    id: 'bind-wounds',
    name: 'Bind Wounds',
    key: 'W',
    icon: 'ward',
    color: '#9ce1b8',
    cooldown: 4.5,
    description:
      'Restore health to the nearby ally with the lowest health percentage, including yourself.',
  },
  {
    id: 'sanctuary-seal',
    name: 'Sanctuary Seal',
    key: 'E',
    icon: 'shield',
    color: '#9bc4ef',
    cooldown: 7,
    description:
      'Shield the nearby ally with the lowest health percentage, including yourself, for up to 5 seconds.',
  },
  {
    id: 'daybreak-wave',
    name: 'Daybreak Wave',
    key: 'R',
    icon: 'crit',
    color: '#e2d991',
    cooldown: ULTIMATE_COOLDOWN,
    description:
      'Restore 190 health to nearby allies, including yourself, and deal 95 damage to nearby enemies.',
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
    health: 400,
    attack: 27,
    summary: 'Ignite enemies, then hit them with Ashfall for extra damage.',
    abilities: wardenCore,
  },
  tank: {
    name: 'Shieldbearer',
    role: 'Tank',
    icon: 'shield',
    color: '#e5bd80',
    health: 560,
    attack: 24,
    summary: 'Draw enemies away from your allies and shield the team.',
    abilities: tankCore,
  },
  healer: {
    name: 'Field Healer',
    role: 'Healer',
    icon: 'ward',
    color: '#9ce1b8',
    health: 400,
    attack: 23,
    summary: 'Heal injured allies and earn XP when they finish a fight.',
    abilities: healerCore,
  },
} as const;

export type HeroClassId = keyof typeof heroClasses;
type ClassAbility = (typeof heroClasses)[HeroClassId]['abilities'][number];
export type CoreAbility = ClassAbility & { readonly range?: number };
export const CORE_COUNT = wardenCore.length;

export function classTalents(classId: HeroClassId) {
  return [...heroClasses[classId].abilities, ...passiveTalents];
}
