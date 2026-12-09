export const ironEdge = {
  id: 'iron-edge',
  name: 'Iron Edge',
  cost: 80,
  multiplier: 1.18,
  description: 'Basic attacks deal 18% more damage.',
} as const;

export const trailBoots = {
  id: 'trail-boots',
  name: 'Trail Boots',
  cost: 75,
  multiplier: 1.12,
  description: 'Move 12% faster.',
} as const;

export const swiftstrikeBand = {
  id: 'swiftstrike-band',
  name: 'Swiftstrike Band',
  cost: 105,
  multiplier: 1.15,
  description: 'Attack 15% faster.',
} as const;

export const itemShop = [
  {
    id: 'travel-charm',
    name: "Traveler's Charm",
    ability: 'Fleet Step',
    key: '1',
    cost: 65,
    cooldown: 20,
    description: 'Move 35% faster for 4 seconds.',
  },
  {
    id: 'guard-locket',
    name: 'Guard Locket',
    ability: 'Emergency Ward',
    key: '2',
    cost: 95,
    cooldown: 28,
    description: 'Absorb up to 115 incoming damage for 5 seconds.',
  },
  ironEdge,
  trailBoots,
  swiftstrikeBand,
] as const;

export type ItemId = (typeof itemShop)[number]['id'];
