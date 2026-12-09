import { Rng } from '../src/sim/rng.ts';
import { resolveAbility } from './abilities.ts';
import {
  CORE_COUNT,
  classStats,
  type DamageFocus,
  type HeroClassId,
  heroClasses,
  ROLE_TUNING,
  ULTIMATE_SLOT,
} from './classes.ts';
import { CAST_BUFFER, CAST_RECOVERY } from './combat-input.ts';
import { type ItemId, ironEdge, itemShop, swiftstrikeBand, trailBoots } from './items.ts';
import {
  CAPTURE_RADIUS,
  CAPTURE_SECONDS,
  type Disposition,
  distance,
  FRONTIER_MOBS,
  FRONTIER_START,
  JUNGLE_CAMPS,
  type Point,
  pointOnRoute,
  type Region,
  SHOP_RANGE,
  SIEGE_LANES,
  TEAM_BASES,
  type Team,
  TOWER_STEPS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './maps.ts';
import {
  canUpgrade,
  createProgression,
  critStacks,
  grantXp,
  modifiers,
  upgrade,
} from './progression.ts';
import {
  bindingRange,
  challengeRadius,
  effectiveAbility,
  extraMaxHealth,
  groveRadius,
  type SpecializationId,
  specializationRank,
  unlockSpecialization,
} from './specializations.ts';
import { applyWeaponBurn, pulseTimedEffects, type WeaponBurn } from './timed-effects.ts';

export const STEP = 1 / 20;
const ASSIST_WINDOW = 12;
const PLAYER_RESPAWN = { team: 5, isolated: 8, credited: 2 };
const NPC_RESPAWN = { team: 9, isolated: 15, credited: 4 };
const ATTACK_RANGE = 106;
export const AUTO_ATTACK_RANGE = 77;

type Side = Team | 'wild';
type Kind = 'hero' | 'beast' | 'elite' | 'creep' | 'tower';

export interface Fighter extends Point {
  id: number;
  name: string;
  side: Side;
  kind: Kind;
  classId: HeroClassId;
  damageFocus: DamageFocus;
  home: Point;
  rally: Point;
  progress: ReturnType<typeof createProgression>;
  hp: number;
  maxHp: number;
  baseHp: number;
  gold: number;
  relics: number;
  items: Map<ItemId, number>;
  hasteUntil: number;
  nextAttack: number;
  cooldown: number[];
  combatUntil: number;
  burnUntil: number;
  hexUntil: number;
  weaponBurns: Map<Fighter, WeaponBurn>;
  regeneration?: { amount: number; pulses: number; nextPulse: number };
  perfectGuardUntil: number;
  lastTwilight?: { spell: 'penumbra' | 'scarlet-mercy'; at: number };
  trainingDummy?: boolean;
  guardUntil: number;
  stunUntil: number;
  taunt?: { source: Fighter; end: number };
  barrier?: { source: Fighter; amount: number; end: number };
  respawnAt: number;
  invulnerableUntil: number;
  face: number;
  heading: number;
  lane?: number;
  route?: readonly Point[];
  waypoint: number;
  questTarget?: boolean;
  temperament?: Disposition;
  provoked: Set<number>;
  hits: Map<number, number>;
  support: Map<number, number>;
  fallen?: {
    at: number;
    teamfight: boolean;
    targets: Set<number>;
    credit: number;
  };
}

export type Signal = {
  type:
    | 'kill'
    | 'assist'
    | 'death'
    | 'credit'
    | 'level'
    | 'upgrade'
    | 'respawn'
    | 'hint'
    | 'healed'
    | 'tower'
    | 'victory'
    | 'resurrect';
  actor?: Fighter;
  target?: Fighter;
  amount?: number;
  gold?: number;
  relics?: number;
  teamfight?: boolean;
  choice?: number;
  hint?: 'target' | 'range' | 'friendly' | 'heal-range' | 'fallen-ally' | 'health-cost';
  winner?: Team;
};

export interface Effect extends Point {
  origin?: Point;
  type:
    | 'hit'
    | 'crit'
    | 'bolt'
    | 'burst'
    | 'step'
    | 'ward'
    | 'fall'
    | 'heal'
    | 'absorb'
    | 'cinder'
    | 'ashfall'
    | 'firebreak'
    | 'rift'
    | 'growth'
    | 'swing'
    | 'shadow-bolt'
    | 'shadow-field'
    | 'radiance';
  start?: number;
  end: number;
  amount?: number;
  radius?: number;
  stacks?: number;
}

interface HealingField extends Point {
  source: Fighter;
  amount: number;
  nextPulse: number;
  radius: number;
  bonusForCriticalHealth: boolean;
  pulses: number;
}

interface CastOrder {
  slot: number;
  target: Fighter | null;
  aim: Point | null;
  at: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export class Match {
  time = 0;
  score = { ember: 0, ash: 0 };
  readonly player: Fighter;
  readonly party: readonly [Fighter, Fighter, Fighter];
  controlled: Fighter;
  winner: Team | null = null;
  capture = { ember: 0, ash: 0 };
  private nextId = 0;
  fighters: Fighter[] = [];
  effects: Effect[] = [];
  private healingFields: HealingField[] = [];
  signals: Signal[] = [];
  rng: Rng;
  target: Fighter | null = null;
  autoAttacking = false;
  moving = { x: 0, y: 0 };
  cameraHeading: number | null = null;
  destination: Point | null = null;
  private chasing = false;
  private readyToCast = 0;
  private bufferedCast: CastOrder | null = null;
  windup: CastOrder | null = null;

  readonly region: Region;
  readonly practice: boolean;

  constructor(seed = 91, region: Region = 'skirmish', practice = false) {
    this.practice = practice;
    this.region = region;
    this.rng = new Rng(seed);
    const home = region === 'frontier' ? FRONTIER_START : pointOnRoute(SIEGE_LANES[1].path, 0.057);
    this.player = this.spawn(
      'You',
      'ember',
      'hero',
      home.x,
      home.y,
      home.x,
      home.y,
      heroClasses.warden.health,
    );
    this.player.gold = 40;
    if (region === 'skirmish') this.player.heading = 1.03;
    this.party = [
      this.player,
      this.spawn('Mira', 'ember', 'hero', home.x - 41, home.y - 45),
      this.spawn('Bram', 'ember', 'hero', home.x + 46, home.y - 34),
    ];
    this.controlled = this.player;
    this.selectClass('warden');
    if (region === 'frontier') {
      this.fighters = [this.player];
      for (const mob of FRONTIER_MOBS) {
        const creature = this.spawn(mob.name, 'wild', 'beast', mob.x, mob.y);
        creature.questTarget = mob.objective;
        creature.temperament = mob.disposition;
      }
      return;
    }

    const rivalNames = ['Ash Duelist', 'Ash Marshal', 'Ash Hexer'];
    SIEGE_LANES.forEach((lane, i) => {
      const spawn = pointOnRoute(lane.path, 0.96);
      const rival = this.spawn(
        rivalNames[i],
        'ash',
        'hero',
        spawn.x,
        spawn.y,
        TEAM_BASES.ember.x,
        TEAM_BASES.ember.y,
        290,
      );
      rival.classId = (['warden', 'tank', 'healer'] as const)[i];
      rival.route = lane.path.slice().reverse();
      rival.lane = i;
    });
    for (const camp of JUNGLE_CAMPS) {
      this.spawn(camp.name, 'wild', camp.elite ? 'elite' : 'beast', camp.x, camp.y).temperament =
        camp.disposition;
    }
    SIEGE_LANES.forEach((lane, i) => {
      for (const team of ['ember', 'ash'] as const) {
        const route = team === 'ember' ? lane.path : lane.path.slice().reverse();
        for (let waveSlot = 0; waveSlot < 2; waveSlot++) {
          const spawn = pointOnRoute(route, 0.048 + waveSlot * 0.028);
          const creep = this.spawn(
            team === 'ember' ? 'Ember Hound' : 'Ash Hound',
            team,
            'creep',
            spawn.x,
            spawn.y,
            spawn.x,
            spawn.y,
            104,
          );
          creep.route = route;
          creep.lane = i;
        }
        for (const step of TOWER_STEPS[team]) {
          const point = pointOnRoute(lane.path, step);
          const tower = this.spawn(
            lane.name + ' Tower',
            team,
            'tower',
            point.x,
            point.y,
            point.x,
            point.y,
            360,
          );
          tower.lane = i;
        }
      }
    });
  }

  spawn(
    name: string,
    side: Side,
    kind: Kind,
    x: number,
    y: number,
    rallyX = x,
    rallyY = y,
    hp = kind === 'elite' ? 315 : 155,
  ): Fighter {
    const fighter: Fighter = {
      id: this.nextId++,
      name,
      side,
      kind,
      classId: 'warden',
      damageFocus: 'Intellect',
      x,
      y,
      home: { x, y },
      rally: { x: rallyX, y: rallyY },
      progress: createProgression(),
      hp,
      maxHp: hp,
      baseHp: hp,
      gold: 0,
      relics: 0,
      items: new Map(),
      hasteUntil: 0,
      nextAttack: 0,
      cooldown: [0, 0, 0, 0],
      combatUntil: 0,
      burnUntil: 0,
      hexUntil: 0,
      perfectGuardUntil: 0,
      weaponBurns: new Map(),
      guardUntil: 0,
      stunUntil: 0,
      respawnAt: 0,
      invulnerableUntil: 0,
      face: side === 'ash' ? -1 : 1,
      heading: side === 'ash' ? -2 : 0,
      waypoint: 1,
      hits: new Map(),
      provoked: new Set(),
      support: new Map(),
    };
    this.fighters.push(fighter);
    return fighter;
  }

  selectClass(classId: HeroClassId, focus: DamageFocus = 'Intellect') {
    if (this.time !== 0) return false;
    const miraClass = classId === 'healer' ? 'warden' : 'healer';
    const bramClass = classId === 'tank' ? 'warden' : 'tank';
    const lineup = [classId, miraClass, bramClass] as const;
    this.party.forEach((hero, index) => {
      hero.classId = lineup[index];
      hero.damageFocus = index === 0 ? focus : 'Intellect';
      const health = heroClasses[hero.classId].health;
      hero.baseHp = hero.maxHp = hero.hp = health;
    });
    return true;
  }

  selectHero(hero: Fighter) {
    if (
      this.region !== 'skirmish' ||
      hero.hp <= 0 ||
      !this.party.includes(hero) ||
      hero === this.controlled
    )
      return false;
    this.clearCommands();
    this.controlled = hero;
    this.cameraHeading = null;
    this.readyToCast = this.time;
    this.selectTarget(null);
    return true;
  }

  cycleHero(reverse = false) {
    const current = this.party.indexOf(this.controlled);
    const step = reverse ? -1 : 1;
    for (let i = 1; i < this.party.length; i++) {
      const next = (current + step * i + this.party.length) % this.party.length;
      if (this.selectHero(this.party[next])) return true;
    }
    return false;
  }

  nearbyAllies(actor: Fighter, radius: number) {
    return this.fighters.filter(
      (ally) =>
        ally.kind === actor.kind &&
        ally.side === actor.side &&
        ally.hp > 0 &&
        distance(actor, ally) <= radius,
    );
  }

  canAttack(actor: Fighter, target: Fighter) {
    return (
      actor.hp > 0 &&
      target.hp > 0 &&
      actor.side !== target.side &&
      actor.temperament !== 'friendly' &&
      target.temperament !== 'friendly' &&
      (actor.temperament !== 'neutral' || actor.provoked.has(target.id))
    );
  }

  selectTarget(target: Fighter | null) {
    const next =
      target &&
      target !== this.controlled &&
      (target.hp > 0 || this.isAllyHero(this.controlled, target))
        ? target
        : null;
    if (next !== this.target) this.chasing = this.autoAttacking = false;
    this.target = next;
  }

  toggleAutoAttack() {
    if (!this.target || this.winner || !this.canAttack(this.controlled, this.target)) return false;
    this.autoAttacking = !this.autoAttacking;
    this.chasing = false;
    return true;
  }

  clearCommands() {
    this.destination = this.windup = this.bufferedCast = null;
    this.chasing = this.autoAttacking = false;
    this.moving.x = this.moving.y = 0;
  }

  walkTo(point: Point) {
    if (this.winner || this.controlled.hp <= 0) return;
    this.cameraHeading ??= this.controlled.heading;
    this.chasing = this.autoAttacking = false;
    this.destination = {
      x: clamp(point.x, 28, WORLD_WIDTH - 28),
      y: clamp(point.y, 48, WORLD_HEIGHT - 34),
    };
  }

  engage(target: Fighter) {
    if (this.winner || !this.canAttack(this.controlled, target)) return;
    this.cameraHeading ??= this.controlled.heading;
    this.selectTarget(target);
    this.destination = null;
    this.chasing = this.autoAttacking = true;
  }

  openLane(defender: Team, lane: number) {
    return !this.fighters.some(
      (unit) =>
        unit.kind === 'tower' && unit.side === defender && unit.lane === lane && unit.hp > 0,
    );
  }

  baseExposed(defender: Team) {
    return this.region === 'skirmish' && SIEGE_LANES.some((_, i) => this.openLane(defender, i));
  }

  towersLeft(defender: Team, lane: number) {
    return this.fighters.filter(
      (unit) =>
        unit.kind === 'tower' && unit.side === defender && unit.lane === lane && unit.hp > 0,
    ).length;
  }

  nearest(actor: Fighter, range: number, includeWild = true): Fighter | null {
    let nearest = null;
    for (const candidate of this.fighters) {
      if (
        !this.canAttack(actor, candidate) ||
        (!includeWild && candidate.side === 'wild') ||
        (candidate.temperament === 'neutral' && !candidate.provoked.has(actor.id)) ||
        (actor.side === 'wild' && (candidate.kind === 'creep' || candidate.kind === 'tower'))
      )
        continue;
      if (actor.kind === 'tower' && candidate.kind === 'tower') continue;
      const gap = distance(actor, candidate);
      if (gap < range) {
        nearest = candidate;
        range = gap;
      }
    }
    return nearest;
  }

  speedMultiplier(actor: Fighter) {
    const boots = actor.items.has(trailBoots.id) ? trailBoots.multiplier : 1;
    return modifiers(actor.progress).speed * boots * (actor.hasteUntil > this.time ? 1.35 : 1);
  }

  nearbyShop(actor = this.controlled) {
    return this.region === 'skirmish'
      ? SIEGE_LANES.find((lane) => distance(actor, lane.shop) <= SHOP_RANGE)
      : undefined;
  }

  buyItem(slot: number) {
    const item = itemShop[slot];
    const actor = this.controlled;
    if (
      !item ||
      this.winner ||
      actor.hp <= 0 ||
      !this.nearbyShop(actor) ||
      actor.gold < item.cost ||
      actor.items.has(item.id)
    )
      return false;
    actor.gold -= item.cost;
    actor.items.set(item.id, this.time);
    return true;
  }

  castItem(slot: number) {
    const item = itemShop[slot];
    const actor = this.controlled;
    if (
      !item ||
      !('ability' in item) ||
      this.winner ||
      actor.hp <= 0 ||
      actor.stunUntil > this.time
    )
      return false;
    const readyAt = actor.items.get(item.id);
    if (readyAt === undefined || readyAt > this.time) return false;
    actor.items.set(item.id, this.time + item.cooldown);
    const { x, y } = actor;
    if (item.id === 'travel-charm') {
      actor.hasteUntil = this.time + 4;
      this.effects.push({
        type: 'step',
        x,
        y,
        end: this.time + 0.45,
        radius: 42,
      });
    } else {
      this.shield(actor, actor, 115, 5);
      this.effects.push({
        type: 'ward',
        x,
        y,
        end: this.time + 0.55,
        radius: 48,
      });
    }
    return true;
  }

  move(actor: Fighter, point: Point, speed: number, within = 0) {
    const gap = distance(actor, point);
    if (gap <= within || gap === 0) return;
    const stride = Math.min(gap - within, speed * this.speedMultiplier(actor) * STEP);
    actor.heading = Math.atan2(point.x - actor.x, actor.y - point.y);
    this.displace(
      actor,
      ((point.x - actor.x) / gap) * stride,
      ((point.y - actor.y) / gap) * stride,
    );
  }

  displace(actor: Fighter, dx: number, dy: number) {
    if (Math.abs(dx) > 0.05) actor.face = Math.sign(dx);
    actor.x = clamp(actor.x + dx, 28, WORLD_WIDTH - 28);
    actor.y = clamp(actor.y + dy, 48, WORLD_HEIGHT - 34);
  }

  train(index: number) {
    if (!this.practice && upgrade(this.controlled.progress, index)) {
      this.signals.push({
        type: 'upgrade',
        actor: this.controlled,
        choice: index,
      });
    }
  }

  specialize(path: SpecializationId, tier: number) {
    const hero = this.controlled;
    if (
      this.practice ||
      this.winner ||
      !unlockSpecialization(hero.progress, hero.classId, path, tier)
    )
      return false;
    this.updateMaxHealth(hero);
    return true;
  }

  earn(actor: Fighter, amount: number) {
    if (this.practice || !grantXp(actor.progress, amount)) return;
    this.updateMaxHealth(actor, 22);
    if (this.party.includes(actor)) {
      if (actor === this.controlled)
        this.signals.push({
          type: 'level',
          actor,
          amount: actor.progress.level,
        });
      return;
    }
    const preferred = actor.id % 2 === 0 ? [6, 0, 7, 1, 5, 3, 2, 4] : [0, 3, 1, 5, 4, 7, 2, 6];
    while (actor.progress.points > 0) {
      const choice = preferred.find((index) => canUpgrade(actor.progress, index));
      if (choice === undefined) break;
      upgrade(actor.progress, choice);
    }
  }

  updateMaxHealth(actor: Fighter, recovery = 0) {
    const old = actor.maxHp;
    actor.maxHp =
      actor.baseHp *
      (1 + 0.045 * (actor.progress.level - 1)) *
      (1 + extraMaxHealth(actor.progress));
    if (actor.hp > 0)
      actor.hp = Math.min(actor.maxHp, Math.max(1, actor.hp + actor.maxHp - old + recovery));
  }

  private isAllyHero(actor: Fighter, target: Fighter) {
    return target.kind === 'hero' && target.side === actor.side;
  }

  private bindingTarget(actor: Fighter, selected: Fighter | null, othersOnly = false) {
    if (selected && this.isAllyHero(actor, selected) && (!othersOnly || selected !== actor)) {
      return selected.hp > 0 && distance(actor, selected) <= bindingRange(actor.progress)
        ? selected
        : null;
    }
    const range = bindingRange(actor.progress);
    let lowest: Fighter | null = othersOnly ? null : actor;
    for (const ally of this.nearbyAllies(actor, range)) {
      if (othersOnly && ally === actor) continue;
      if (!lowest || ally.hp / ally.maxHp < lowest.hp / lowest.maxHp) lowest = ally;
    }
    return lowest;
  }

  private resurrectionTarget(actor: Fighter, selected: Fighter | null) {
    const eligible = (ally: Fighter) =>
      ally !== actor &&
      this.isAllyHero(actor, ally) &&
      ally.hp <= 0 &&
      ally.respawnAt > this.time &&
      distance(actor, ally) <= ROLE_TUNING.reviveRange;
    if (selected && this.isAllyHero(actor, selected)) return eligible(selected) ? selected : null;
    return (
      this.fighters.filter(eligible).sort((a, b) => distance(actor, a) - distance(actor, b))[0] ??
      null
    );
  }

  resurrect(actor: Fighter, ally: Fighter, healthFraction: number) {
    if (actor.hp <= 0 || this.resurrectionTarget(actor, ally) !== ally) return;
    this.revive(ally, healthFraction);
    this.effects.push({
      type: 'growth',
      x: ally.x,
      y: ally.y,
      radius: 68,
      start: this.time,
      end: this.time + 3.1,
    });
    if (actor === this.controlled || ally === this.controlled || this.party.includes(actor)) {
      this.signals.push({ type: 'resurrect', actor, target: ally });
    }
  }

  plantHealingField(source: Fighter, amount: number) {
    const { x, y } = source;
    const tier = specializationRank(source.progress, 'grovekeeper');
    const radius = groveRadius(source.progress);
    const pulses = tier >= 2 ? 8 : ROLE_TUNING.grovePulses;
    this.healingFields.push({
      x,
      y,
      source,
      amount,
      pulses,
      radius,
      bonusForCriticalHealth: tier >= 3,
      nextPulse: this.time + 1,
    });
    this.effects.push({
      type: 'growth',
      x,
      y,
      radius,
      start: this.time,
      end: this.time + pulses + 0.38,
    });
  }

  private pulseHealingFields() {
    for (const field of this.healingFields) {
      if (field.nextPulse > this.time + 1e-8) continue;
      for (const ally of this.fighters) {
        if (
          this.isAllyHero(field.source, ally) &&
          ally.hp > 0 &&
          distance(ally, field) <= field.radius
        ) {
          const boost = field.bonusForCriticalHealth && ally.hp < ally.maxHp * 0.4 ? 1.5 : 1;
          this.heal(field.source, ally, field.amount * boost);
        }
      }
      field.pulses -= 1;
      field.nextPulse += 1;
    }
    this.healingFields = this.healingFields.filter((field) => field.pulses > 0);
  }

  heal(actor: Fighter, ally: Fighter, raw: number) {
    if (ally.hp <= 0) return;
    const amount = Math.min(ally.maxHp - ally.hp, Math.round(raw));
    if (amount <= 0) return;
    ally.hp += amount;
    if (actor !== ally) {
      ally.support.set(actor.id, this.time);
      if (ally === this.controlled && this.party.includes(actor)) {
        this.signals.push({ type: 'healed', actor, amount: Math.ceil(amount) });
      }
    }
    this.effects.push({
      type: 'heal',
      x: ally.x,
      y: ally.y,
      end: this.time + 0.65,
      amount: Math.ceil(amount),
    });
  }

  shield(actor: Fighter, ally: Fighter, raw: number, duration: number) {
    const amount = Math.round(raw);
    if (ally.barrier && ally.barrier.end > this.time && ally.barrier.amount > amount) return;
    ally.barrier = { source: actor, amount, end: this.time + duration };
  }

  contributed(ally: Fighter, foe: Fighter) {
    const cutoff = this.time - ASSIST_WINDOW;
    if ((foe.hits.get(ally.id) ?? -Infinity) >= cutoff) return true;
    return this.fighters.some(
      (teammate) =>
        teammate !== ally &&
        teammate.side === ally.side &&
        (teammate.support.get(ally.id) ?? -Infinity) >= cutoff &&
        (foe.hits.get(teammate.id) ?? -Infinity) >= cutoff,
    );
  }

  spellDamage(actor: Fighter, target: Fighter, raw: number) {
    if (!this.canAttack(actor, target)) return false;
    const crit = this.rng.chance(
      classStats(actor.classId, actor.progress.level, actor.damageFocus).spellCrit,
    );
    return this.damage(actor, target, raw * (crit ? 1.65 : 1), Number(crit));
  }

  damage(actor: Fighter, target: Fighter, raw: number, stacks = 0) {
    if (!this.canAttack(actor, target) || this.time < target.invulnerableUntil) return false;
    if (target.temperament === 'neutral') target.provoked.add(actor.id);
    const armor =
      target.kind === 'hero'
        ? classStats(target.classId, target.progress.level, target.damageFocus).mitigation
        : 0;
    const guard =
      target.perfectGuardUntil > this.time ? 0.4 : target.guardUntil > this.time ? 0.65 : 1;
    let amount = Math.max(1, Math.round(raw * (1 - armor) * guard));
    const barrier = target.barrier;
    if (barrier && barrier.end > this.time) {
      const blocked = Math.min(barrier.amount, amount);
      amount -= blocked;
      barrier.amount -= blocked;
      if (barrier.source !== target) target.support.set(barrier.source.id, this.time);
      if (!barrier.amount) target.barrier = undefined;
      this.effects.push({
        type: 'absorb',
        x: target.x,
        y: target.y,
        end: this.time + 0.7,
        amount: blocked,
      });
    }
    target.hp = Math.max(0, target.hp - amount);
    target.combatUntil = actor.combatUntil = this.time + 4;
    target.hits.set(actor.id, this.time);
    if (amount > 0) {
      this.effects.push({
        type: stacks ? 'crit' : 'hit',
        x: target.x,
        y: target.y,
        end: this.time + 0.7,
        amount,
        stacks,
      });
    }
    if (target.hp === 0) this.defeat(actor, target);
    return true;
  }

  attack(actor: Fighter, target: Fighter) {
    if (this.winner || actor.nextAttack > this.time + 1e-8 || !this.canAttack(actor, target))
      return;
    const stats = modifiers(actor.progress);
    const role =
      actor.kind === 'hero'
        ? classStats(actor.classId, actor.progress.level, actor.damageFocus)
        : null;
    const stacks = critStacks(
      role ? Math.min(5, stats.crit + role.basicCrit) : 0.06,
      this.rng.next(),
    );
    const damage =
      actor === this.controlled
        ? 14
        : actor.kind === 'elite'
          ? 36
          : actor.kind === 'beast'
            ? 24
            : actor.kind === 'creep'
              ? 11
              : actor.kind === 'tower'
                ? 33
                : this.party.includes(actor)
                  ? heroClasses[actor.classId].attack
                  : 21;
    const swingSpeed = actor.items.has(swiftstrikeBand.id) ? swiftstrikeBand.multiplier : 1;
    const itemDamage = actor.items.has(ironEdge.id) ? ironEdge.multiplier : 1;
    const interval = actor === this.controlled ? 1 : this.party.includes(actor) ? 0.92 : 1.15;
    const riftblade = specializationRank(actor.progress, 'riftblade');
    actor.nextAttack =
      this.time + (interval * stats.interval * (riftblade ? 0.75 : 1)) / swingSpeed;
    if (actor === this.controlled)
      this.effects.push({
        type: 'swing',
        start: this.time,
        end: this.time + 0.28,
        x: target.x,
        y: target.y,
        origin: { x: actor.x, y: actor.y },
      });
    const hit = this.damage(
      actor,
      target,
      damage * (1 + stacks) * stats.damage * stats.levelPower * itemDamage * (role?.attack ?? 1),
      stacks,
    );
    if (hit && riftblade)
      applyWeaponBurn(this, actor, target, 5 * stats.levelPower * (role?.attack ?? 1));
  }

  defeat(killer: Fighter, victim: Fighter) {
    if (victim.kind === 'tower') {
      victim.respawnAt = Infinity;
      if (killer.side !== 'wild') {
        if (killer.kind === 'hero') {
          const reward = defeatRewards(victim);
          killer.gold += reward.gold;
          this.earn(killer, reward.xp);
        }
        this.signals.push({ type: 'tower', target: victim });
      }
      return;
    }
    if (victim.kind === 'hero') {
      const nearAlly = this.fighters.some(
        (ally) =>
          ally !== victim &&
          ally.kind === 'hero' &&
          ally.side === victim.side &&
          ally.hp > 0 &&
          distance(ally, victim) < 250,
      );
      const teamfight = killer.side !== 'wild' && nearAlly;
      const targets = new Set(
        this.fighters
          .filter(
            (foe) =>
              foe.side === killer.side &&
              foe.kind === 'hero' &&
              foe.hp > 0 &&
              this.contributed(victim, foe),
          )
          .map((foe) => foe.id),
      );
      victim.fallen = { at: this.time, teamfight, targets, credit: 0 };
      const respawn = this.party.includes(victim) ? PLAYER_RESPAWN : NPC_RESPAWN;
      victim.respawnAt = this.time + (teamfight ? respawn.team : respawn.isolated);
      if (victim === this.controlled) {
        this.clearCommands();
        this.cameraHeading = null;
        this.selectTarget(null);
        this.signals.push({ type: 'death', teamfight });
      }
    } else {
      victim.respawnAt =
        this.time + (victim.kind === 'elite' ? 23 : victim.kind === 'creep' ? 12 : 14);
    }
    if (victim === this.target) {
      this.autoAttacking = false;
      if (!this.isAllyHero(this.controlled, victim)) this.selectTarget(null);
    }
    this.effects.push({
      type: 'fall',
      x: victim.x,
      y: victim.y,
      end: this.time + 0.65,
    });
    if (this.practice || killer.kind !== 'hero' || killer.side === 'wild') return;

    const { xp: reward, gold, relics } = defeatRewards(victim);
    if (victim.kind === 'hero') this.score[killer.side] += 1;
    killer.gold += gold;
    killer.relics += relics;
    this.earn(killer, reward);
    if (killer === this.controlled)
      this.signals.push({
        type: 'kill',
        target: victim,
        amount: reward,
        gold,
        relics,
      });

    for (const ally of this.fighters) {
      if (ally.kind !== 'hero' || ally.side !== killer.side || ally === killer) continue;
      const fallen = ally.fallen;
      if (
        victim.kind === 'hero' &&
        fallen?.teamfight &&
        this.time - fallen.at <= ASSIST_WINDOW &&
        fallen.targets.delete(victim.id)
      ) {
        const amount = Math.ceil(reward * 0.68);
        fallen.credit += amount;
        if (ally.hp <= 0) {
          const respawn = this.party.includes(ally) ? PLAYER_RESPAWN : NPC_RESPAWN;
          ally.respawnAt = Math.min(
            ally.respawnAt,
            Math.max(this.time, fallen.at + respawn.credited),
          );
        }
        this.earn(ally, amount);
        if (ally === this.controlled)
          this.signals.push({
            type: 'credit',
            actor: killer,
            target: victim,
            amount,
          });
      } else if (ally.hp > 0 && this.contributed(ally, victim)) {
        const amount = Math.ceil(reward * 0.43);
        this.earn(ally, amount);
        if (ally === this.controlled)
          this.signals.push({
            type: 'assist',
            actor: killer,
            target: victim,
            amount,
          });
      }
    }
    victim.hits.clear();
  }

  revive(actor: Fighter, onField?: number) {
    if (onField === undefined) {
      Object.assign(actor, actor.home);
      actor.heading = actor.side === 'ash' ? -2 : this.region === 'skirmish' ? 1.03 : 0;
    }
    actor.hp =
      onField === undefined ? actor.maxHp : Math.min(actor.maxHp, Math.ceil(actor.maxHp * onField));
    actor.waypoint = 1;
    actor.cooldown.fill(this.time, 0, ULTIMATE_SLOT);
    actor.nextAttack = actor.burnUntil = actor.guardUntil = actor.combatUntil = this.time;
    actor.invulnerableUntil = this.time + 1.1;
    actor.hits.clear();
    actor.provoked.clear();
    actor.support.clear();
    actor.barrier = actor.taunt = undefined;
    actor.stunUntil = actor.hasteUntil = actor.hexUntil = actor.perfectGuardUntil = this.time;
    actor.weaponBurns.clear();
    actor.regeneration = actor.lastTwilight = undefined;
    if (onField === undefined && actor === this.controlled) this.signals.push({ type: 'respawn' });
  }

  cast(
    index: number,
    actor = this.controlled,
    target = this.target,
    aim: Point | null = null,
  ): boolean {
    if (!Number.isInteger(index) || index < 0 || index >= CORE_COUNT) return false;
    const spell = effectiveAbility(actor.progress, actor.classId, index);
    if (
      !spell ||
      this.winner ||
      actor.kind !== 'hero' ||
      actor.hp <= 0 ||
      actor.stunUntil > this.time ||
      actor.cooldown[index] > this.time + 1e-8
    )
      return false;
    if (spell.id === 'last-light' || spell.id === 'bind-wounds' || spell.id === 'scarlet-mercy') {
      target =
        spell.id === 'last-light'
          ? this.resurrectionTarget(actor, target)
          : this.bindingTarget(actor, target, spell.id === 'scarlet-mercy');
      if (!target) {
        if (actor === this.controlled)
          this.signals.push({
            type: 'hint',
            hint: spell.id === 'last-light' ? 'fallen-ally' : 'heal-range',
          });
        return false;
      }
    } else if (spell.range !== undefined) {
      const friendly =
        actor === this.controlled && target && dispositionOf(target, actor) === 'friendly';
      target =
        target && this.canAttack(actor, target)
          ? target
          : actor === this.controlled
            ? null
            : this.nearest(actor, spell.range);
      if (!target || distance(actor, target) > spell.range) {
        if (actor === this.controlled)
          this.signals.push({
            type: 'hint',
            hint: friendly ? 'friendly' : target ? 'range' : 'target',
          });
        return false;
      }
    }
    if (spell.id === 'scarlet-mercy' && target && target.hp >= target.maxHp) {
      if (actor === this.controlled) this.signals.push({ type: 'hint', hint: 'heal-range' });
      return false;
    }
    const healthCost = spell.healthCost ? Math.ceil(actor.maxHp * spell.healthCost) : 0;
    if (actor.hp <= healthCost) {
      if (actor === this.controlled) this.signals.push({ type: 'hint', hint: 'health-cost' });
      return false;
    }
    actor.hp -= healthCost;
    if (healthCost) actor.combatUntil = Math.max(actor.combatUntil, this.time + 4);
    actor.cooldown[index] = this.time + spell.cooldown;
    resolveAbility(this, actor, spell, index, target, aim);
    return true;
  }

  commandCast(slot: number, aim: Point | null = null) {
    const actor = this.controlled;
    if (this.winner || actor.hp <= 0 || actor.stunUntil > this.time) return;
    const direction = slot === 2 && actor.classId === 'warden' ? (aim ?? this.destination) : aim;
    const order = { slot, aim: direction, target: this.target, at: this.time + CAST_BUFFER };
    const ready = Math.max(this.readyToCast, actor.cooldown[slot] ?? Infinity);
    if (this.windup) {
      if (slot !== this.windup.slot && ready <= this.windup.at + CAST_RECOVERY)
        this.bufferedCast = { ...order, at: this.windup.at + CAST_RECOVERY + CAST_BUFFER };
    } else if (ready <= this.time + 1e-8) {
      this.bufferedCast = null;
      this.startCast(order);
    } else if (ready <= order.at) {
      this.bufferedCast = order;
    }
  }

  private startCast(order: CastOrder) {
    const actor = this.controlled;
    const spell = effectiveAbility(actor.progress, actor.classId, order.slot);
    if (!spell) return;
    if (spell.windup) {
      const { target } = order;
      if (
        spell.range !== undefined &&
        (!target || !this.canAttack(actor, target) || distance(actor, target) > spell.range)
      ) {
        this.releaseCast(order);
        return;
      }
      this.windup = {
        ...order,
        target: spell.range === undefined ? null : target,
        at: this.time + spell.windup,
      };
    } else {
      this.releaseCast(order);
    }
  }

  private releaseCast(order: CastOrder) {
    const actor = this.controlled;
    if (!this.cast(order.slot, actor, order.target, order.aim)) return;
    this.readyToCast = this.time + CAST_RECOVERY;
    if (order.slot === 2 && actor.classId === 'warden') {
      this.destination = null;
      this.chasing = this.autoAttacking = false;
    }
  }

  private updateCasts() {
    if (this.windup && this.windup.at <= this.time + 1e-8) {
      const completed = this.windup;
      this.windup = null;
      this.releaseCast(completed);
    }
    const pending = this.bufferedCast;
    if (!pending) return;
    if (pending.at < this.time - 1e-8) {
      this.bufferedCast = null;
    } else if (
      !this.windup &&
      Math.max(this.readyToCast, this.controlled.cooldown[pending.slot]) <= this.time + 1e-8
    ) {
      this.bufferedCast = null;
      this.startCast(pending);
    }
  }

  updatePlayer() {
    const actor = this.controlled;
    if (this.moving.x || this.moving.y) {
      if (this.cameraHeading !== null) actor.heading = this.cameraHeading;
      this.cameraHeading = null;
      this.destination = null;
      if (this.chasing) this.chasing = this.autoAttacking = false;
    }
    actor.heading += this.moving.x * STEP * 2.35;
    if (this.moving.y) {
      const stride = 171 * this.speedMultiplier(actor) * STEP * (this.moving.y < 0 ? -0.68 : 1);
      this.displace(actor, Math.sin(actor.heading) * stride, -Math.cos(actor.heading) * stride);
    }
    if (this.destination) {
      this.move(actor, this.destination, 171);
      if (distance(actor, this.destination) < 0.1) this.destination = null;
    }
    if (this.chasing && this.target && this.canAttack(actor, this.target)) {
      this.move(actor, this.target, 171, AUTO_ATTACK_RANGE - 4);
      actor.heading = Math.atan2(this.target.x - actor.x, actor.y - this.target.y);
    }
    this.updateCasts();
    if (this.target?.hp === 0 && !this.isAllyHero(actor, this.target)) this.selectTarget(null);
    if (
      this.autoAttacking &&
      this.target &&
      this.canAttack(actor, this.target) &&
      distance(actor, this.target) <= AUTO_ATTACK_RANGE
    ) {
      this.attack(actor, this.target);
    }
  }

  updatePartyNpc(actor: Fighter) {
    const lead = this.controlled.hp > 0 ? this.controlled : this.party.find((hero) => hero.hp > 0);
    const follows = lead && lead !== actor ? lead : undefined;
    const target = this.nearest(actor, actor.classId === 'healer' ? 228 : 192);
    const regroup = follows && distance(actor, follows) > 210;
    if (actor.classId === 'healer') {
      this.updateHealer(actor, follows, target, false);
      return;
    }
    if (!target || regroup) {
      const distanceFromLead = actor.classId === 'tank' ? 62 : 34;
      const direction = actor.classId === 'tank' ? 1 : -1;
      const yaw = (follows?.heading ?? 0) + (actor.id === 1 ? -0.46 : 0.46);
      const formation = follows
        ? {
            x: follows.x + direction * distanceFromLead * Math.sin(yaw),
            y: follows.y - direction * distanceFromLead * Math.cos(yaw),
          }
        : TEAM_BASES.ember;
      this.move(actor, formation, 180, 22);
      return;
    }
    const tank = actor.classId === 'tank';
    const duelist = specializationRank(actor.progress, 'riftblade');
    const mage = specializationRank(actor.progress, 'darkmagic');
    this.move(actor, target, 135, tank || duelist ? 72 : mage ? 150 : 90);
    const gap = distance(actor, target);
    if (tank) {
      if (
        actor.hp < actor.maxHp * 0.75 ||
        (gap <= challengeRadius(actor.progress) && actor.cooldown[1] <= this.time)
      )
        this.cast(2, actor);
      if (gap <= challengeRadius(actor.progress)) this.cast(1, actor);
      if (gap <= 121) this.cast(0, actor, target);
      const group = this.nearbyAllies(actor, 180);
      const critical = group.some((ally) => ally.hp < ally.maxHp * 0.43);
      const threatened = group.filter((ally) => ally.hp < ally.maxHp * 0.7).length >= 2;
      if (gap <= 150 && (critical || threatened)) this.cast(ULTIMATE_SLOT, actor);
    } else if (gap <= (mage ? 195 : 155)) {
      const clustered =
        this.fighters.filter(
          (foe) =>
            this.canAttack(actor, foe) &&
            distance(foe, target) <= 142 &&
            foe.temperament !== 'neutral',
        ).length >= 2;
      if (clustered) this.cast(ULTIMATE_SLOT, actor, target);
      if (
        target.burnUntil > this.time ||
        target.hexUntil > this.time ||
        target.weaponBurns.has(actor)
      )
        this.cast(1, actor, target);
      this.cast(0, actor, target);
    }
    if (!mage && gap <= ATTACK_RANGE && this.canAttack(actor, target)) this.attack(actor, target);
  }

  updateHealer(
    actor: Fighter,
    follows: Fighter | undefined,
    target: Fighter | null,
    ordered: boolean,
  ) {
    const radius = groveRadius(actor.progress);
    const nearby = this.nearbyAllies(actor, Math.max(bindingRange(actor.progress), radius));
    const pressured = Boolean(target) || nearby.some((ally) => ally.combatUntil > this.time);
    const fallen = this.resurrectionTarget(actor, null);
    if (pressured && fallen && fallen.respawnAt - this.time >= 2)
      this.cast(ULTIMATE_SLOT, actor, fallen);
    const penitent = specializationRank(actor.progress, 'penitent');
    const wounded = this.bindingTarget(actor, null, Boolean(penitent));
    if (wounded && wounded.hp < wounded.maxHp * 0.64) this.cast(1, actor, wounded);
    if (
      pressured &&
      nearby.some((ally) => distance(actor, ally) <= radius && ally.hp < ally.maxHp * 0.79)
    )
      this.cast(2, actor, null);
    if (target && (!penitent || actor.hp > actor.maxHp * 0.44)) this.cast(0, actor, target);
    if (!ordered && target && distance(actor, target) < 78) {
      const retreat = { x: actor.x * 2 - target.x, y: actor.y * 2 - target.y };
      this.move(actor, retreat, 135);
    } else if (!ordered && follows) {
      const threat = target ?? this.nearest(follows, 245);
      const yaw = threat ? Math.atan2(threat.x - follows.x, follows.y - threat.y) : follows.heading;
      this.move(
        actor,
        {
          x: follows.x - 76 * Math.sin(yaw),
          y: follows.y + 76 * Math.cos(yaw),
        },
        180,
        24,
      );
    } else if (!ordered && !target) {
      this.move(actor, actor.rally, 125, 8);
    }
    if (target && this.canAttack(actor, target) && distance(actor, target) <= ATTACK_RANGE) {
      this.attack(actor, target);
    }
  }

  updateNpc(actor: Fighter) {
    if (this.party.includes(actor)) {
      this.updatePartyNpc(actor);
      return;
    }
    const tower = actor.kind === 'tower';
    const isHero = actor.kind === 'hero';
    const creep = actor.kind === 'creep';
    const range = tower
      ? 186
      : isHero
        ? 220
        : creep
          ? 126
          : actor.temperament === 'neutral'
            ? 247
            : 115;
    const guardRange = isHero ? 84 : creep ? 30 : 42;
    const speed = creep ? 89 : isHero ? 108 : 116;
    const wild = actor.side === 'wild';
    const tooFar = wild && distance(actor, actor.home) > 172;
    if (tooFar) actor.provoked.clear();
    const taunt = actor.taunt;
    const forced = !tower && taunt && taunt.end > this.time && this.canAttack(actor, taunt.source);
    const target = tooFar ? null : forced ? taunt.source : this.nearest(actor, range, wild);
    if (tower) {
      if (target) this.attack(actor, target);
      return;
    }
    if (!target) {
      const waypoint = actor.route?.[actor.waypoint];
      if (waypoint && actor.route) {
        if (distance(actor, waypoint) < 12 && actor.waypoint < actor.route.length - 1)
          actor.waypoint++;
        this.move(actor, actor.route[actor.waypoint], speed, 6);
      } else {
        this.move(actor, actor.home, speed, 5);
      }
      if (wild && distance(actor, actor.home) <= 6) actor.provoked.clear();
      if (isHero && actor.classId === 'healer') this.updateHealer(actor, undefined, null, true);
      return;
    }
    this.move(actor, target, speed, guardRange);
    const gap = distance(actor, target);
    if (isHero && actor.invulnerableUntil <= this.time) {
      if (actor.classId === 'healer') {
        this.updateHealer(actor, undefined, target, true);
      } else if (actor.classId === 'tank') {
        if (
          actor.hp < actor.maxHp * 0.75 ||
          (gap <= challengeRadius(actor.progress) && actor.cooldown[1] <= this.time)
        )
          this.cast(2, actor);
        if (gap <= challengeRadius(actor.progress)) this.cast(1, actor);
        if (gap <= 121) this.cast(0, actor, target);
        if (actor.hp < actor.maxHp * 0.38) this.cast(ULTIMATE_SLOT, actor);
      } else {
        if (gap <= 148 && target.kind === 'hero') this.cast(ULTIMATE_SLOT, actor, target);
        if (gap < 150) {
          if (target.burnUntil > this.time) this.cast(1, actor, target);
          this.cast(0, actor, target);
        }
      }
    }
    if (actor.hp > 0 && this.canAttack(actor, target) && distance(actor, target) <= guardRange + 10)
      this.attack(actor, target);
  }

  private updateCapture() {
    if (this.region !== 'skirmish') return;
    for (const defender of ['ember', 'ash'] as const) {
      const attackers = defender === 'ember' ? 'ash' : 'ember';
      const occupants = this.fighters.filter(
        (unit) =>
          unit.kind === 'hero' &&
          unit.hp > 0 &&
          distance(unit, TEAM_BASES[defender]) <= CAPTURE_RADIUS,
      );
      if (
        !this.baseExposed(defender) ||
        !occupants.some((unit) => unit.side === attackers) ||
        occupants.some((unit) => unit.side === defender)
      ) {
        this.capture[defender] = 0;
        continue;
      }
      this.capture[defender] += STEP;
      if (this.capture[defender] + 1e-8 >= CAPTURE_SECONDS) {
        this.capture[defender] = CAPTURE_SECONDS;
        this.winner = attackers;
        this.signals.push({ type: 'victory', winner: attackers });
        return;
      }
    }
  }

  tick() {
    if (this.winner) return;
    this.time += STEP;
    this.effects = this.effects.filter((effect) => effect.end > this.time);
    this.pulseHealingFields();
    for (const actor of this.fighters) {
      if (actor.hp <= 0) {
        if (this.time >= actor.respawnAt) this.revive(actor);
        continue;
      }
      pulseTimedEffects(this, actor);
      if (actor.hp <= 0 || actor.trainingDummy) continue;
      if (actor.fallen && this.time - actor.fallen.at > ASSIST_WINDOW) actor.fallen = undefined;
      if (actor.kind !== 'tower' && actor.combatUntil <= this.time)
        actor.hp = Math.min(
          actor.maxHp,
          actor.hp + (distance(actor, actor.home) < 65 ? 27 : 8) * STEP,
        );
      if (actor.stunUntil > this.time) {
        if (actor === this.controlled) this.windup = this.bufferedCast = null;
        continue;
      }
      if (actor === this.controlled) this.updatePlayer();
      else this.updateNpc(actor);
    }
    this.updateCapture();
  }
}

export function dispositionOf(unit: Fighter, observer: Fighter): Disposition {
  return unit.temperament ?? (unit.side === observer.side ? 'friendly' : 'hostile');
}

export function defeatRewards(unit: Fighter) {
  if (unit.temperament === 'friendly') return { xp: 0, gold: 0, relics: 0 };
  switch (unit.kind) {
    case 'tower':
      return { xp: 38, gold: 36, relics: 0 };
    case 'elite':
      return { xp: 118, gold: 40, relics: 1 };
    case 'beast':
      return { xp: 62, gold: 18, relics: 0 };
    case 'creep':
      return { xp: 24, gold: 11, relics: 0 };
    case 'hero':
      return { xp: 90 + unit.progress.level * 5, gold: 26 + unit.progress.level * 2, relics: 0 };
  }
}
