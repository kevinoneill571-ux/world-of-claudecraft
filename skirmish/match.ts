import { Rng } from '../src/sim/rng.ts';
import { resolveAbility } from './abilities.ts';
import { type CoreAbility, type HeroClassId, heroClasses, ULTIMATE_SLOT } from './classes.ts';
import { type ItemId, ironEdge, itemShop, swiftstrikeBand, trailBoots } from './items.ts';
import {
  canUpgrade,
  createProgression,
  critStacks,
  grantXp,
  modifiers,
  upgrade,
} from './progression.ts';

export const WIDTH = 1120;
export const HEIGHT = 660;
export const STEP = 1 / 20;
export const LANES = [
  { name: 'Thornwood Trail', y: 94, shop: { x: 216, y: 151 } },
  { name: 'Causeway', y: 350, shop: { x: 330, y: 267 } },
  { name: 'Mire Trail', y: 572, shop: { x: 305, y: 510 } },
] as const;
export const LANE_Y = LANES[1].y;
export const SHOP_RANGE = 82;
const ASSIST_WINDOW = 12;
const PLAYER_RESPAWN = { team: 5, isolated: 8, credited: 2 };
const NPC_RESPAWN = { team: 9, isolated: 15, credited: 4 };
const ATTACK_RANGE = 106;

export interface Point {
  x: number;
  y: number;
}
type Side = 'ember' | 'ash' | 'wild';
type Kind = 'hero' | 'beast' | 'elite' | 'creep';

export interface Fighter extends Point {
  id: number;
  name: string;
  side: Side;
  kind: Kind;
  classId: HeroClassId;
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
  guardUntil: number;
  stunUntil: number;
  taunt?: { source: Fighter; end: number };
  barrier?: { source: Fighter; amount: number; end: number };
  respawnAt: number;
  invulnerableUntil: number;
  face: number;
  hits: Map<number, number>;
  support: Map<number, number>;
  fallen?: { at: number; teamfight: boolean; targets: Set<number>; credit: number };
}

interface HeroOrder {
  destination: Point | null;
  target: Fighter | null;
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
    | 'healed';
  actor?: Fighter;
  target?: Fighter;
  amount?: number;
  gold?: number;
  relics?: number;
  teamfight?: boolean;
  choice?: number;
  hint?: 'target' | 'range';
};

export interface Effect extends Point {
  origin?: Point;
  type: 'hit' | 'crit' | 'bolt' | 'burst' | 'step' | 'ward' | 'fall' | 'heal' | 'absorb';
  end: number;
  amount?: number;
  radius?: number;
  stacks?: number;
}

export const distance = (one: Point, two: Point) => Math.hypot(one.x - two.x, one.y - two.y);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export class Match {
  time = 0;
  score = { ember: 0, ash: 0 };
  readonly player: Fighter;
  readonly party: readonly [Fighter, Fighter, Fighter];
  controlled: Fighter;
  selection: Fighter[];
  private squadOrders = new Map<Fighter, HeroOrder>();
  fighters: Fighter[] = [];
  effects: Effect[] = [];
  signals: Signal[] = [];
  rng: Rng;
  destination: Point | null = null;
  target: Fighter | null = null;
  moving = { x: 0, y: 0 };
  aim: Point | null = null;

  constructor(seed = 91) {
    this.rng = new Rng(seed);
    this.player = this.spawn('You', 'ember', 'hero', 128, 350, 0, 0, heroClasses.warden.health);
    this.player.gold = 40;
    this.party = [
      this.player,
      this.spawn('Mira', 'ember', 'hero', 158, 312, 535, 307),
      this.spawn('Bram', 'ember', 'hero', 152, 391, 519, 380),
    ];
    this.controlled = this.player;
    this.selection = [this.player];
    this.selectClass('warden');
    this.spawn('Ash Duelist', 'ash', 'hero', 980, 307, 592, 307, 225);
    this.spawn('Ash Marshal', 'ash', 'hero', 999, 353, 590, 351, 255);
    this.spawn('Ash Hexer', 'ash', 'hero', 977, 400, 596, 394, 215);
    this.spawn('Thorn Wolf', 'wild', 'beast', 346, 151);
    this.spawn('Thorn Wolf', 'wild', 'beast', 421, 116);
    this.spawn('Ridge Boar', 'wild', 'elite', 509, 160);
    this.spawn('Mire Hound', 'wild', 'beast', 695, 502);
    this.spawn('Mire Hound', 'wild', 'beast', 757, 557);
    this.spawn('Bog Sentinel', 'wild', 'elite', 835, 517);
    for (const { y } of LANES) {
      const offsets = y === LANE_Y ? [-15, 20] : [0];
      for (const offset of offsets) {
        this.spawn('Ember Hound', 'ember', 'creep', 233, y + offset, 945, y + offset, 102);
        this.spawn('Ash Hound', 'ash', 'creep', 887, y + offset, 175, y + offset, 102);
      }
    }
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
      id: this.fighters.length,
      name,
      side,
      kind,
      classId: 'warden',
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
      guardUntil: 0,
      stunUntil: 0,
      respawnAt: 0,
      invulnerableUntil: 0,
      face: side === 'ash' ? -1 : 1,
      hits: new Map(),
      support: new Map(),
    };
    this.fighters.push(fighter);
    return fighter;
  }

  selectClass(classId: HeroClassId) {
    if (this.time !== 0) return false;
    const miraClass = classId === 'healer' ? 'warden' : 'healer';
    const bramClass = classId === 'tank' ? 'warden' : 'tank';
    const lineup = [classId, miraClass, bramClass] as const;
    this.party.forEach((hero, index) => {
      hero.classId = lineup[index];
      const health = heroClasses[hero.classId].health;
      hero.baseHp = hero.maxHp = hero.hp = health;
    });
    return true;
  }

  selectHero(hero: Fighter) {
    return this.selectGroup([hero]);
  }

  selectGroup(heroes: readonly Fighter[]) {
    const selection = this.party.filter((hero) => hero.hp > 0 && heroes.includes(hero));
    if (!selection.length) return false;
    if (
      selection.length === this.selection.length &&
      selection.every((hero, i) => hero === this.selection[i])
    ) {
      return false;
    }
    this.selection = selection;
    this.squadOrders.clear();
    if (!selection.includes(this.controlled)) this.focusHero(selection[0]);
    return true;
  }

  cycleHero(reverse = false) {
    const living = this.selection.filter((hero) => hero.hp > 0);
    if (living.length < 2 && living[0] === this.controlled) return false;
    if (!living.length) return false;
    const current = living.indexOf(this.controlled);
    const next =
      current < 0
        ? reverse
          ? living.length - 1
          : 0
        : (current + (reverse ? living.length - 1 : 1)) % living.length;
    if (this.controlled.hp > 0 && (this.destination || this.target)) {
      this.squadOrders.set(this.controlled, { destination: this.destination, target: this.target });
    }
    this.focusHero(living[next]);
    return true;
  }

  private focusHero(hero: Fighter) {
    this.controlled = hero;
    const order = this.squadOrders.get(hero);
    this.squadOrders.delete(hero);
    this.destination = order?.destination ?? null;
    this.target = order?.target ?? null;
    this.aim = null;
    this.moving.x = this.moving.y = 0;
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

  hostile(actor: Fighter, target: Fighter) {
    return actor.side !== target.side && target.hp > 0;
  }

  playerOrder(point: Point, target: Fighter | null) {
    if (this.controlled.hp <= 0) return;
    this.target = target;
    this.destination = target ? null : this.clampDestination(point);
    let offset = -37;
    for (const hero of this.selection) {
      if (hero === this.controlled || hero.hp <= 0) continue;
      const destination = target
        ? null
        : this.clampDestination({
            x: point.x - 30 * this.controlled.face,
            y: point.y + offset,
          });
      this.squadOrders.set(hero, { destination, target });
      offset += 74;
    }
  }

  private clampDestination(point: Point) {
    return { x: clamp(point.x, 28, WIDTH - 28), y: clamp(point.y, 48, HEIGHT - 34) };
  }

  nearest(actor: Fighter, range: number, includeWild = true): Fighter | null {
    let nearest = null;
    for (const candidate of this.fighters) {
      if (
        !this.hostile(actor, candidate) ||
        (!includeWild && candidate.side === 'wild') ||
        (actor.side === 'wild' && candidate.kind === 'creep')
      )
        continue;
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
    return LANES.find((lane) => distance(actor, lane.shop) <= SHOP_RANGE);
  }

  buyItem(slot: number) {
    const item = itemShop[slot];
    const actor = this.controlled;
    if (
      !item ||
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
    if (!item || !('ability' in item) || actor.hp <= 0 || actor.stunUntil > this.time) return false;
    const readyAt = actor.items.get(item.id);
    if (readyAt === undefined || readyAt > this.time) return false;
    actor.items.set(item.id, this.time + item.cooldown);
    const { x, y } = actor;
    if (item.id === 'travel-charm') {
      actor.hasteUntil = this.time + 4;
      this.effects.push({ type: 'step', x, y, end: this.time + 0.45, radius: 42 });
    } else {
      this.shield(actor, actor, 115, 5);
      this.effects.push({ type: 'ward', x, y, end: this.time + 0.55, radius: 48 });
    }
    return true;
  }

  move(actor: Fighter, point: Point, speed: number, within = 0) {
    const gap = distance(actor, point);
    if (gap <= within || gap === 0) return;
    const stride = Math.min(gap - within, speed * this.speedMultiplier(actor) * STEP);
    this.displace(
      actor,
      ((point.x - actor.x) / gap) * stride,
      ((point.y - actor.y) / gap) * stride,
    );
  }

  displace(actor: Fighter, dx: number, dy: number) {
    if (Math.abs(dx) > 0.05) actor.face = Math.sign(dx);
    actor.x = clamp(actor.x + dx, 28, WIDTH - 28);
    actor.y = clamp(actor.y + dy, 48, HEIGHT - 34);
  }

  train(index: number) {
    if (upgrade(this.controlled.progress, index)) {
      this.signals.push({ type: 'upgrade', actor: this.controlled, choice: index });
    }
  }

  earn(actor: Fighter, amount: number) {
    if (!grantXp(actor.progress, amount)) return;
    const addedHp = actor.baseHp * (1 + 0.045 * (actor.progress.level - 1)) - actor.maxHp;
    actor.maxHp += addedHp;
    if (actor.hp > 0) actor.hp = Math.min(actor.maxHp, actor.hp + addedHp + 22);
    if (this.party.includes(actor)) {
      if (actor === this.controlled)
        this.signals.push({ type: 'level', actor, amount: actor.progress.level });
      return;
    }
    const preferred = actor.id % 2 === 0 ? [6, 0, 7, 1, 5, 3, 2, 4] : [0, 3, 1, 5, 4, 7, 2, 6];
    while (actor.progress.points > 0) {
      const choice = preferred.find((index) => canUpgrade(actor.progress, index));
      if (choice === undefined) break;
      upgrade(actor.progress, choice);
    }
  }

  heal(actor: Fighter, ally: Fighter, raw: number) {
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

  damage(actor: Fighter, target: Fighter, raw: number, stacks = 0) {
    if (!this.hostile(actor, target) || this.time < target.invulnerableUntil) return false;
    let amount = Math.max(1, Math.round(raw * (target.guardUntil > this.time ? 0.65 : 1)));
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
    if (actor.nextAttack > this.time) return;
    const stats = modifiers(actor.progress);
    const stacks = critStacks(actor.kind === 'hero' ? stats.crit : 0.06, this.rng.next());
    const damage =
      actor.kind === 'elite'
        ? 36
        : actor.kind === 'beast'
          ? 24
          : actor.kind === 'creep'
            ? 8
            : this.party.includes(actor)
              ? heroClasses[actor.classId].attack
              : 21;
    const swingSpeed = actor.items.has(swiftstrikeBand.id) ? swiftstrikeBand.multiplier : 1;
    const itemDamage = actor.items.has(ironEdge.id) ? ironEdge.multiplier : 1;
    actor.nextAttack =
      this.time + ((this.party.includes(actor) ? 0.92 : 1.15) * stats.interval) / swingSpeed;
    this.damage(
      actor,
      target,
      damage * (1 + stacks) * stats.damage * stats.levelPower * itemDamage,
      stacks,
    );
  }

  defeat(killer: Fighter, victim: Fighter) {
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
      this.squadOrders.delete(victim);
      const respawn = this.party.includes(victim) ? PLAYER_RESPAWN : NPC_RESPAWN;
      victim.respawnAt = this.time + (teamfight ? respawn.team : respawn.isolated);
      if (victim === this.controlled) {
        this.destination = this.target = null;
        this.signals.push({ type: 'death', teamfight });
      }
    } else {
      victim.respawnAt =
        this.time + (victim.kind === 'elite' ? 23 : victim.kind === 'creep' ? 12 : 14);
    }
    this.effects.push({ type: 'fall', x: victim.x, y: victim.y, end: this.time + 0.65 });
    if (killer.kind !== 'hero' || killer.side === 'wild') return;

    const reward =
      victim.kind === 'elite'
        ? 118
        : victim.kind === 'beast'
          ? 62
          : victim.kind === 'creep'
            ? 24
            : 90 + victim.progress.level * 5;
    const gold =
      victim.kind === 'elite'
        ? 40
        : victim.kind === 'beast'
          ? 18
          : victim.kind === 'creep'
            ? 11
            : 26 + victim.progress.level * 2;
    const relics = Number(victim.kind === 'elite');
    if (victim.kind === 'hero') this.score[killer.side] += 1;
    killer.gold += gold;
    killer.relics += relics;
    this.earn(killer, reward);
    if (killer === this.controlled)
      this.signals.push({ type: 'kill', target: victim, amount: reward, gold, relics });

    for (const ally of this.fighters) {
      if (ally.side !== killer.side || ally === killer) continue;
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
          this.signals.push({ type: 'credit', actor: killer, target: victim, amount });
      } else if (ally.hp > 0 && this.contributed(ally, victim)) {
        const amount = Math.ceil(reward * 0.43);
        this.earn(ally, amount);
        if (ally === this.controlled)
          this.signals.push({ type: 'assist', actor: killer, target: victim, amount });
      }
    }
    victim.hits.clear();
  }

  revive(actor: Fighter) {
    Object.assign(actor, actor.home);
    actor.hp = actor.maxHp;
    actor.cooldown.fill(this.time, 0, ULTIMATE_SLOT);
    actor.nextAttack = actor.burnUntil = actor.guardUntil = actor.combatUntil = this.time;
    actor.invulnerableUntil = this.time + 1.1;
    actor.hits.clear();
    actor.support.clear();
    actor.barrier = actor.taunt = undefined;
    actor.stunUntil = actor.hasteUntil = this.time;
    if (actor === this.controlled) this.signals.push({ type: 'respawn' });
  }

  cast(index: number, actor = this.controlled, target = this.target, aim = this.aim): boolean {
    const spell: CoreAbility | undefined = heroClasses[actor.classId].abilities[index];
    if (
      !spell ||
      actor.kind !== 'hero' ||
      actor.hp <= 0 ||
      actor.stunUntil > this.time ||
      actor.cooldown[index] > this.time
    )
      return false;
    if (spell.range !== undefined) {
      target = target && this.hostile(actor, target) ? target : this.nearest(actor, spell.range);
      if (!target || distance(actor, target) > spell.range) {
        if (actor === this.controlled)
          this.signals.push({ type: 'hint', hint: target ? 'range' : 'target' });
        return false;
      }
    }
    actor.cooldown[index] = this.time + spell.cooldown;
    resolveAbility(this, actor, spell, index, target, aim);
    return true;
  }

  updatePlayer() {
    const actor = this.controlled;
    const norm = Math.hypot(this.moving.x, this.moving.y);
    if (norm > 0) {
      this.destination = null;
      const stride = 165 * this.speedMultiplier(actor) * STEP;
      this.displace(actor, (this.moving.x / norm) * stride, (this.moving.y / norm) * stride);
    } else if (this.destination) {
      this.move(actor, this.destination, 165);
      if (distance(actor, this.destination) < 2) this.destination = null;
    }
    if (this.target && !this.hostile(actor, this.target)) this.target = null;
    if (this.target && !this.destination) {
      if (norm === 0) this.move(actor, this.target, 165, ATTACK_RANGE - 10);
      if (distance(actor, this.target) <= ATTACK_RANGE) this.attack(actor, this.target);
    }
  }

  updatePartyNpc(actor: Fighter) {
    let order = this.squadOrders.get(actor);
    if (
      (order?.target && !this.hostile(actor, order.target)) ||
      (order?.destination && distance(actor, order.destination) <= 4)
    ) {
      this.squadOrders.delete(actor);
      order = undefined;
    }
    const lead = this.controlled.hp > 0 ? this.controlled : this.party.find((hero) => hero.hp > 0);
    const follows = lead && lead !== actor ? lead : undefined;
    const target = order?.target ?? this.nearest(actor, actor.classId === 'healer' ? 228 : 192);
    const regroup = follows && distance(actor, follows) > 205;
    if (order?.destination) {
      this.move(actor, order.destination, 165, 2);
    } else if (order?.target) {
      this.move(actor, order.target, 153, ATTACK_RANGE - 10);
    }
    if (actor.classId === 'healer') {
      this.updateHealer(actor, follows, target, Boolean(order));
      return;
    }

    if (!order && (!target || regroup)) {
      const forward = actor.classId === 'tank' ? 58 : -28;
      const formation = follows
        ? { x: follows.x + forward * follows.face, y: follows.y + (actor.id === 1 ? -46 : 46) }
        : actor.rally;
      this.move(actor, formation, 150, 15);
      return;
    }
    if (!target) return;
    const tank = actor.classId === 'tank';
    if (!order) this.move(actor, target, 135, tank ? 72 : 90);
    const gap = distance(actor, target);
    if (tank) {
      if (gap <= 148 && actor.cooldown[1] <= this.time) {
        this.cast(2, actor);
        this.cast(1, actor);
      }
      if (gap <= 121) this.cast(0, actor, target);
      const group = this.nearbyAllies(actor, 180);
      const critical = group.some((ally) => ally.hp < ally.maxHp * 0.43);
      const threatened = group.filter((ally) => ally.hp < ally.maxHp * 0.7).length >= 2;
      if (gap <= 150 && (critical || threatened)) this.cast(ULTIMATE_SLOT, actor);
    } else if (gap <= 155) {
      if (this.nearbyAllies(actor, 180).some((ally) => ally.hp < ally.maxHp * 0.53)) {
        this.cast(ULTIMATE_SLOT, actor);
      }
      if (target.burnUntil > this.time) this.cast(1, actor, target);
      this.cast(0, actor, target);
    }
    if (gap <= ATTACK_RANGE && this.hostile(actor, target)) this.attack(actor, target);
  }

  updateHealer(
    actor: Fighter,
    follows: Fighter | undefined,
    target: Fighter | null,
    ordered: boolean,
  ) {
    const nearby = this.nearbyAllies(actor, 190);
    const injured = nearby.filter((ally) => ally.hp < ally.maxHp * 0.79);
    const pressured = nearby.some((ally) => ally.combatUntil > this.time);
    const group = this.nearbyAllies(actor, 205);
    const twoInjured = group.filter((ally) => ally.hp < ally.maxHp * 0.73).length >= 2;
    const emergency =
      actor.cooldown[1] > this.time && group.some((ally) => ally.hp < ally.maxHp * 0.3);
    const groupHeal = (twoInjured || emergency) && this.cast(ULTIMATE_SLOT, actor);
    if (!groupHeal && injured.length) this.cast(1, actor);
    if (pressured && nearby.some((ally) => ally.hp < ally.maxHp * 0.82)) this.cast(2, actor);
    if (target) this.cast(0, actor, target);
    if (!ordered && target && distance(actor, target) < 78) {
      const retreat = { x: actor.x * 2 - target.x, y: actor.y * 2 - target.y };
      this.move(actor, retreat, 135);
    } else if (!ordered && follows) {
      const threat = target ?? this.nearest(follows, 245);
      const forward = threat ? Math.sign(threat.x - follows.x) || follows.face : follows.face;
      this.move(actor, { x: follows.x - forward * 75, y: follows.y - 34 }, 145, 22);
    } else if (!ordered && !target) {
      this.move(actor, actor.rally, 125, 8);
    }
    if (target && this.hostile(actor, target) && distance(actor, target) <= ATTACK_RANGE) {
      this.attack(actor, target);
    }
  }

  updateNpc(actor: Fighter) {
    if (this.party.includes(actor)) {
      this.updatePartyNpc(actor);
      return;
    }
    const isHero = actor.kind === 'hero';
    const creep = actor.kind === 'creep';
    const range = isHero ? 240 : creep ? 160 : 122;
    const guardRange = isHero ? ATTACK_RANGE - 17 : creep ? 29 : 43;
    const speed = creep ? 87 : isHero ? 104 : 122;
    const wild = actor.side === 'wild';
    const tooFar = wild && distance(actor, actor.home) > 190;
    const taunt = actor.taunt;
    const forced = taunt && taunt.end > this.time && this.hostile(actor, taunt.source);
    const target = forced ? taunt.source : tooFar ? null : this.nearest(actor, range, wild);
    if (!target) {
      this.move(actor, actor.rally, speed, 4);
      return;
    }

    this.move(actor, target, speed, guardRange);
    const gap = distance(actor, target);
    if (isHero && actor.invulnerableUntil <= this.time) {
      if (actor.hp < actor.maxHp * 0.48) this.cast(ULTIMATE_SLOT, actor);
      if (gap <= 185 && gap >= 135 && target.hp < target.maxHp * 0.45)
        this.cast(2, actor, target, target);
      if (gap < 128 && actor.nextAttack <= this.time) {
        if (target.burnUntil > this.time) this.cast(1, actor, target);
        this.cast(0, actor, target);
      }
    }
    if (actor.hp > 0 && this.hostile(actor, target) && distance(actor, target) <= guardRange + 10)
      this.attack(actor, target);
  }

  tick() {
    this.time += STEP;
    this.effects = this.effects.filter((effect) => effect.end > this.time);
    for (const actor of this.fighters) {
      if (actor.hp <= 0) {
        if (this.time >= actor.respawnAt) this.revive(actor);
        continue;
      }
      if (actor.fallen && this.time - actor.fallen.at > ASSIST_WINDOW) actor.fallen = undefined;
      if (actor.combatUntil <= this.time)
        actor.hp = Math.min(
          actor.maxHp,
          actor.hp + (distance(actor, actor.home) < 65 ? 27 : 8) * STEP,
        );
      if (actor.stunUntil > this.time) continue;
      if (actor === this.controlled) this.updatePlayer();
      else this.updateNpc(actor);
    }
  }
}
