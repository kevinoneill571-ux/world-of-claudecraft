import type { Fighter, Match } from './match.ts';

export interface WeaponBurn {
  amount: number;
  stacks: number;
  nextPulse: number;
  end: number;
}

export function applyWeaponBurn(world: Match, source: Fighter, target: Fighter, amount: number) {
  if (target.hp <= 0 || target.kind === 'tower') return;
  const current = target.weaponBurns.get(source);
  target.weaponBurns.set(source, {
    amount: Math.max(amount, current?.amount ?? 0),
    stacks: Math.min(3, (current?.stacks ?? 0) + 1),
    nextPulse: current?.nextPulse ?? world.time + 1,
    end: world.time + 4,
  });
}

export function pulseTimedEffects(world: Match, target: Fighter) {
  if (target.regeneration && target.regeneration.nextPulse <= world.time + 1e-8) {
    const renewal = target.regeneration;
    world.heal(target, target, renewal.amount);
    renewal.pulses -= 1;
    renewal.nextPulse += 1;
    if (!renewal.pulses) target.regeneration = undefined;
  }
  for (const [source, burn] of target.weaponBurns) {
    // Resolve the last tick when its timestamp falls exactly on the expiration.
    if (burn.nextPulse <= world.time + 1e-8 && burn.nextPulse <= burn.end + 1e-8) {
      world.damage(source, target, burn.amount * burn.stacks);
      burn.nextPulse += 1;
    }
    if (burn.end <= world.time + 1e-8) target.weaponBurns.delete(source);
  }
}
