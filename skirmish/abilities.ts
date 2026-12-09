import type { CoreAbility } from './classes.ts';
import type { Effect, Fighter, Match, Point } from './match.ts';
import { abilityPower } from './progression.ts';

export function resolveAbility(
  world: Match,
  actor: Fighter,
  ability: CoreAbility,
  slot: number,
  target: Fighter | null,
  aim: Point | null,
) {
  const power = abilityPower(actor.progress, slot);
  const rank = actor.progress.ranks[slot];
  const allies = (radius: number) => world.nearbyAllies(actor, radius);
  const wounded = () =>
    allies(190).reduce(
      (lowest, ally) => (ally.hp / ally.maxHp < lowest.hp / lowest.maxHp ? ally : lowest),
      actor,
    );
  const foes = (center: Point, radius: number) =>
    world.fighters.filter((foe) => world.hostile(actor, foe) && gapBetween(center, foe) <= radius);
  const pulse = (type: Effect['type'], { x, y }: Point, radius: number) =>
    world.effects.push({ type, x, y, end: world.time + 0.55, radius });
  const bolt = ({ x, y }: Point) =>
    world.effects.push({
      type: 'bolt',
      origin: { x: actor.x, y: actor.y },
      x,
      y,
      end: world.time + 0.27,
    });
  switch (ability.id) {
    case 'cinder':
      if (!target) return;
      bolt(target);
      if (world.damage(actor, target, 57 * power) && target.hp > 0)
        target.burnUntil = world.time + 5;
      return;
    case 'ashfall':
      if (!target) return;
      pulse('burst', target, 82);
      for (const foe of foes(target, 82)) {
        world.damage(actor, foe, 43 * power * (foe.burnUntil > world.time ? 1.4 : 1));
      }
      return;
    case 'rift': {
      const moving = actor === world.controlled && (world.moving.x || world.moving.y);
      const direction = moving
        ? world.moving
        : aim
          ? { x: aim.x - actor.x, y: aim.y - actor.y }
          : { x: actor.face, y: 0 };
      const gap = Math.hypot(direction.x, direction.y) || 1;
      const stride = 116 + 9 * rank;
      const origin = { x: actor.x, y: actor.y };
      world.displace(actor, (direction.x / gap) * stride, (direction.y / gap) * stride);
      world.effects.push({
        type: 'step',
        origin,
        x: actor.x,
        y: actor.y,
        end: world.time + 0.45,
        radius: 68,
      });
      if (actor === world.controlled) world.destination = null;
      for (const foe of foes(actor, 68)) world.damage(actor, foe, 37 * power);
      return;
    }
    case 'last-light':
      pulse('ward', actor, 180);
      for (const ally of allies(180)) {
        world.heal(actor, ally, 130 * power);
        ally.guardUntil = Math.max(ally.guardUntil, world.time + 5);
      }
      return;
    case 'rim-strike':
      if (!target) return;
      pulse('burst', target, 34);
      if (world.damage(actor, target, 54 * power) && target.hp > 0) {
        target.stunUntil = Math.max(target.stunUntil, world.time + 1 + 0.16 * rank);
      }
      return;
    case 'challenge':
      pulse('burst', actor, 148);
      for (const foe of foes(actor, 148)) {
        if (world.damage(actor, foe, 36 * power) && foe.hp > 0) {
          foe.taunt = { source: actor, end: world.time + 2.5 + 0.25 * rank };
        }
      }
      return;
    case 'brace':
      pulse('ward', actor, 56);
      actor.guardUntil = Math.max(actor.guardUntil, world.time + 3 + 0.6 * rank);
      return;
    case 'stand-together':
      pulse('ward', actor, 180);
      for (const ally of allies(180)) world.shield(actor, ally, 210 * power, 8);
      return;
    case 'sunlit-needle':
      if (!target) return;
      bolt(target);
      world.heal(actor, wounded(), 34 * power);
      world.damage(actor, target, 48 * power);
      return;
    case 'bind-wounds': {
      const ally = wounded();
      pulse('ward', ally, 48);
      world.heal(actor, ally, 112 * power);
      return;
    }
    case 'sanctuary-seal': {
      const ally = wounded();
      pulse('ward', ally, 48);
      world.shield(actor, ally, 106 * power, 5);
      return;
    }
    case 'daybreak-wave':
      pulse('ward', actor, 205);
      for (const ally of allies(205)) world.heal(actor, ally, 190 * power);
      for (const foe of foes(actor, 205)) world.damage(actor, foe, 95 * power);
  }
}

function gapBetween(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
