export interface Point {
  x: number;
  y: number;
}
export type Region = 'frontier' | 'skirmish';
export type Team = 'ember' | 'ash';
export type Disposition = 'friendly' | 'neutral' | 'hostile';

export const WORLD_WIDTH = 1760;
export const WORLD_HEIGHT = 1180;
export const TEAM_BASES = {
  ember: { x: 155, y: 1005 },
  ash: { x: 1600, y: 160 },
};
export const TOWER_STEPS = { ember: [0.16, 0.28, 0.4], ash: [0.6, 0.72, 0.84] };
export const CAPTURE_RADIUS = 110;
export const CAPTURE_SECONDS = 5;
export const SHOP_RANGE = 82;
export const INTERACT_RANGE = 100;

const west = TEAM_BASES.ember;
const east = TEAM_BASES.ash;
export const SIEGE_LANES = [
  {
    name: 'Pine Rampart',
    path: [
      west,
      { x: 138, y: 605 },
      { x: 283, y: 302 },
      { x: 616, y: 168 },
      { x: 1115, y: 134 },
      east,
    ],
    shop: { x: 348, y: 409 },
  },
  {
    name: 'Old Causeway',
    path: [
      west,
      { x: 432, y: 841 },
      { x: 731, y: 668 },
      { x: 965, y: 516 },
      { x: 1281, y: 331 },
      east,
    ],
    shop: { x: 794, y: 770 },
  },
  {
    name: 'Reedbank Road',
    path: [
      west,
      { x: 624, y: 1032 },
      { x: 1023, y: 1020 },
      { x: 1374, y: 875 },
      { x: 1554, y: 567 },
      east,
    ],
    shop: { x: 1260, y: 790 },
  },
] as const;

export interface Landmark extends Point {
  id: 'marshal' | 'portal' | 'northstone' | 'riverstone' | 'training';
  name: string;
  kind: 'quest' | 'portal' | 'stone' | 'training';
}

export const FRONTIER_START = { x: 640, y: 920 };
export const TRAINING_YARD: Landmark = {
  id: 'training',
  name: 'Training Yard',
  kind: 'training',
  x: 730,
  y: 898,
};
export const FRONTIER_LANDMARKS: readonly Landmark[] = [
  { id: 'marshal', name: 'Marshal Rowan', kind: 'quest', x: 611, y: 826 },
  { id: 'portal', name: 'Causeway Gate', kind: 'portal', x: 882, y: 819 },
  { id: 'northstone', name: 'Pine Watchstone', kind: 'stone', x: 583, y: 361 },
  {
    id: 'riverstone',
    name: 'River Watchstone',
    kind: 'stone',
    x: 1035,
    y: 538,
  },
  TRAINING_YARD,
];
export const FRONTIER_TRAILS: readonly (readonly Point[])[] = [
  [
    FRONTIER_START,
    FRONTIER_LANDMARKS[0],
    { x: 669, y: 659 },
    { x: 599, y: 481 },
    FRONTIER_LANDMARKS[2],
    { x: 466, y: 244 },
  ],
  [
    FRONTIER_LANDMARKS[0],
    FRONTIER_LANDMARKS[1],
    { x: 942, y: 702 },
    FRONTIER_LANDMARKS[3],
    { x: 1245, y: 485 },
  ],
];
export const FRONTIER_MOBS = [
  { name: 'Riftwood Doe', x: 734, y: 824, objective: false, disposition: 'friendly' },
  { name: 'Riftwood Doe', x: 554, y: 713, objective: false, disposition: 'friendly' },
  { name: 'Briar Boar', x: 689, y: 730, objective: false, disposition: 'neutral' },
  { name: 'Thorn Wolf', x: 740, y: 615, objective: true, disposition: 'neutral' },
  { name: 'Thorn Wolf', x: 809, y: 509, objective: true, disposition: 'neutral' },
  { name: 'Thorn Wolf', x: 754, y: 402, objective: true, disposition: 'hostile' },
  { name: 'Thorn Wolf', x: 510, y: 512, objective: true, disposition: 'hostile' },
  { name: 'Reed Stalker', x: 1110, y: 652, objective: false, disposition: 'hostile' },
  { name: 'Reed Stalker', x: 1218, y: 591, objective: false, disposition: 'hostile' },
  { name: 'Briar Boar', x: 453, y: 336, objective: false, disposition: 'neutral' },
] as const;
export const JUNGLE_CAMPS = [
  { name: 'Thorn Wolf', x: 520, y: 449, elite: false, disposition: 'neutral' },
  { name: 'Ridge Boar', x: 600, y: 499, elite: true, disposition: 'neutral' },
  { name: 'Thorn Wolf', x: 985, y: 293, elite: false, disposition: 'hostile' },
  { name: 'Mire Hound', x: 555, y: 937, elite: false, disposition: 'neutral' },
  { name: 'Mire Hound', x: 990, y: 819, elite: false, disposition: 'hostile' },
  { name: 'Bog Sentinel', x: 1088, y: 870, elite: true, disposition: 'hostile' },
  { name: 'Reed Stalker', x: 1276, y: 612, elite: false, disposition: 'hostile' },
  { name: 'Marsh Doe', x: 1150, y: 716, elite: false, disposition: 'friendly' },
] as const;

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function pointOnRoute(path: readonly Point[], fraction: number): Point {
  const legs = path.slice(1).map((point, i) => distance(path[i], point));
  let remaining = fraction * legs.reduce((total, leg) => total + leg, 0);
  for (let i = 0; i < legs.length; i++) {
    if (remaining <= legs[i]) {
      const start = path[i],
        end = path[i + 1],
        t = remaining / legs[i];
      return {
        x: start.x + (end.x - start.x) * t,
        y: start.y + (end.y - start.y) * t,
      };
    }
    remaining -= legs[i];
  }
  return path[path.length - 1];
}

export function routeDistance(point: Point, path: readonly Point[]) {
  let nearest = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      dx = b.x - a.x,
      dy = b.y - a.y;
    const t = Math.max(
      0,
      Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy)),
    );
    nearest = Math.min(nearest, Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t));
  }
  return nearest;
}
