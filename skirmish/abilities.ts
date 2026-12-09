import { type CoreAbility, classStats, ROLE_TUNING } from './classes.ts';
import { distance, type Point } from './maps.ts';
import type { Effect, Fighter, Match } from './match.ts';
import { abilityPower } from './progression.ts';
import { challengeRadius, specializationRank } from './specializations.ts';
import { applyWeaponBurn } from './timed-effects.ts';

export function resolveAbility(
  world: Match,
  actor: Fighter,
  ability: CoreAbility,
  slot: number,
  target: Fighter | null,
  aim: Point | null,
) {
  const power =
    abilityPower(actor.progress, slot) *
    classStats(actor.classId, actor.progress.level, actor.damageFocus).spell;
  const rank = actor.progress.ranks[slot];
  const darkMagic = specializationRank(actor.progress, 'darkmagic');
  const riftblade = specializationRank(actor.progress, 'riftblade');
  const allies = (radius: number) => world.nearbyAllies(actor, radius);
  const foes = (center: Point, radius: number) =>
    world.fighters.filter((foe) => world.canAttack(actor, foe) && distance(center, foe) <= radius);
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
      world.effects.push({
        type: 'cinder',
        origin: { x: actor.x, y: actor.y },
        x: target.x,
        y: target.y,
        start: world.time,
        end: world.time + 0.88,
      });
      if (world.spellDamage(actor, target, 57 * power) && target.hp > 0)
        target.burnUntil = world.time + 5;
      return;
    case 'ashfall': {
      if (!target) return;
      const radius = 82;
      world.effects.push({
        type: 'ashfall',
        x: target.x,
        y: target.y,
        radius,
        start: world.time,
        end: world.time + 1.85,
      });
      for (const foe of foes(target, radius)) {
        world.spellDamage(actor, foe, 43 * power * (foe.burnUntil > world.time ? 1.4 : 1));
      }
      return;
    }
    case 'rift': {
      const radius = riftblade >= 2 ? 94 : 68;
      const direction =
        aim && distance(aim, actor) > 1
          ? { x: aim.x - actor.x, y: aim.y - actor.y }
          : { x: Math.sin(actor.heading), y: -Math.cos(actor.heading) };
      const gap = Math.hypot(direction.x, direction.y) || 1;
      const stride = 116 + 9 * rank;
      const origin = { x: actor.x, y: actor.y };
      world.displace(actor, (direction.x / gap) * stride, (direction.y / gap) * stride);
      world.effects.push({
        type: 'rift',
        start: world.time,
        origin,
        x: actor.x,
        y: actor.y,
        end: world.time + 1.05,
        radius,
      });
      for (const foe of foes(actor, radius)) world.spellDamage(actor, foe, 37 * power);
      if (riftblade >= 3) actor.hasteUntil = Math.max(actor.hasteUntil, world.time + 3);
      return;
    }
    case 'firebreak':
      if (!target) return;
      world.effects.push({
        type: 'firebreak',
        x: target.x,
        y: target.y,
        radius: 142,
        start: world.time,
        end: world.time + 2.25,
      });
      for (const foe of foes(target, 142)) world.spellDamage(actor, foe, 148 * power);
      return;
    case 'gloom-dart':
      if (!target) return;
      world.effects.push({
        type: 'shadow-bolt',
        origin: { x: actor.x, y: actor.y },
        x: target.x,
        y: target.y,
        start: world.time,
        end: world.time + 0.36,
      });
      if (world.spellDamage(actor, target, 56 * power) && target.hp > 0)
        target.hexUntil = world.time + 6;
      return;
    case 'umbra':
    case 'eclipse': {
      if (!target) return;
      const ultimate = ability.id === 'eclipse';
      const radius = ultimate ? 142 : darkMagic >= 2 ? 106 : 82;
      world.effects.push({
        type: 'shadow-field',
        x: target.x,
        y: target.y,
        radius,
        start: world.time,
        end: world.time + (ultimate ? 1.45 : 1),
      });
      for (const foe of foes(target, radius)) {
        const hexed = foe.hexUntil > world.time;
        const boost = hexed
          ? ultimate
            ? darkMagic >= 3
              ? 1.25
              : 1
            : darkMagic >= 2
              ? 1.5
              : 1.35
          : 1;
        if (
          world.spellDamage(actor, foe, (ultimate ? 146 : 42) * power * boost) &&
          hexed &&
          foe.hp > 0 &&
          ultimate &&
          darkMagic >= 3
        )
          foe.hexUntil = world.time + 6;
      }
      return;
    }
    case 'sear':
      if (!target) return;
      pulse('burst', target, 29);
      if (world.damage(actor, target, 39 * power)) applyWeaponBurn(world, actor, target, 8 * power);
      return;
    case 'cleave':
    case 'inferno': {
      const ultimate = ability.id === 'inferno';
      const radius = ultimate ? 113 : 91;
      world.effects.push({
        type: ultimate ? 'firebreak' : 'ashfall',
        x: actor.x,
        y: actor.y,
        radius,
        start: world.time,
        end: world.time + (ultimate ? 1.5 : 0.65),
      });
      for (const foe of foes(actor, radius)) {
        const stacks = foe.weaponBurns.get(actor)?.stacks ?? 0;
        const boost = ultimate ? 1 + (riftblade >= 3 ? 0.14 * stacks : 0) : stacks ? 1.3 : 1;
        world.damage(actor, foe, (ultimate ? 137 : 43) * power * boost);
      }
      return;
    }
    case 'rim-strike':
      if (!target) return;
      pulse('burst', target, 34);
      if (world.damage(actor, target, 54 * power) && target.hp > 0 && target.kind !== 'tower') {
        target.stunUntil = Math.max(target.stunUntil, world.time + 1 + 0.16 * rank);
      }
      return;
    case 'challenge': {
      const tier = specializationRank(actor.progress, 'vanguard');
      const radius = challengeRadius(actor.progress);
      let taunted = 0;
      pulse('burst', actor, radius);
      for (const foe of foes(actor, radius)) {
        if (world.damage(actor, foe, 36 * power) && foe.hp > 0 && foe.kind !== 'tower') {
          foe.taunt = {
            source: actor,
            end: world.time + 2.5 + 0.25 * rank + (tier >= 2 ? 1.5 : 0),
          };
          taunted += 1;
        }
      }
      if (tier >= 3 && taunted > 0) world.shield(actor, actor, Math.min(180, 45 * taunted), 5);
      return;
    }
    case 'brace': {
      pulse('ward', actor, 56);
      const heal = ROLE_TUNING.braceHeal * power;
      world.heal(actor, actor, heal);
      actor.guardUntil = Math.max(actor.guardUntil, world.time + 3 + 0.6 * rank);
      if (specializationRank(actor.progress, 'vanguard'))
        actor.perfectGuardUntil = world.time + 1.5;
      const bulwark = specializationRank(actor.progress, 'bulwark');
      if (bulwark)
        actor.regeneration = {
          amount: heal * (bulwark >= 2 ? 0.25 : 0.125),
          pulses: 4,
          nextPulse: world.time + 1,
        };
      return;
    }
    case 'stand-together':
      pulse('ward', actor, 180);
      for (const ally of allies(180))
        world.shield(
          actor,
          ally,
          210 * power * (specializationRank(actor.progress, 'bulwark') >= 3 ? 1.35 : 1),
          8,
        );
      return;
    case 'sunlit-needle':
      if (!target) return;
      bolt(target);
      world.damage(actor, target, 28 * power);
      return;
    case 'bind-wounds':
      if (!target) return;
      pulse('ward', target, 48);
      world.heal(actor, target, ROLE_TUNING.bindingHeal * power);
      return;
    case 'grove-circle':
      world.plantHealingField(
        actor,
        ROLE_TUNING.groveHeal * power * (specializationRank(actor.progress, 'penitent') ? 0.75 : 1),
      );
      return;
    case 'penumbra':
    case 'scarlet-mercy': {
      if (!target) return;
      const previous = actor.lastTwilight;
      const boost =
        specializationRank(actor.progress, 'penitent') >= 3 &&
        previous &&
        previous.spell !== ability.id &&
        previous.at + 5 >= world.time
          ? 1.25
          : 1;
      actor.lastTwilight = { spell: ability.id, at: world.time };
      if (ability.id === 'penumbra') {
        world.effects.push({
          type: 'shadow-bolt',
          origin: { x: actor.x, y: actor.y },
          x: target.x,
          y: target.y,
          start: world.time,
          end: world.time + 0.4,
        });
        world.damage(actor, target, 88 * power * boost);
      } else {
        pulse('radiance', target, 54);
        world.heal(actor, target, 270 * power * boost);
      }
      return;
    }
    case 'last-light': {
      if (!target) return;
      const bonus = specializationRank(actor.progress, 'lifebinder') >= 3 ? 15 : 0;
      const percent =
        ROLE_TUNING.reviveHealthPercent + rank * ROLE_TUNING.reviveHealthPercentPerRank + bonus;
      world.resurrect(actor, target, Math.min(100, percent) / 100);
    }
  }
}
