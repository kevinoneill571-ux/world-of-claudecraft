import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Campaign } from './campaign.ts';
import { classStats } from './classes.ts';
import { Match, STEP } from './match.ts';
import { abilityPower, grantXp, upgrade, xpNeeded } from './progression.ts';

function battle(role) {
  const match = new Match(91, 'skirmish');
  match.selectClass(role);
  const actor = match.player;
  const foe = match.fighters.find((unit) => unit.side === 'ash' && unit.kind === 'hero');
  const ally = match.party[1];
  Object.assign(actor, { x: 1300, y: 1000, heading: 0 });
  Object.assign(foe, { x: actor.x + 80, y: actor.y, hp: 4000, maxHp: 4000 });
  Object.assign(ally, { x: actor.x + 60, y: actor.y, hp: 500, maxHp: 1000 });
  match.fighters = [actor, ally, foe];
  return { match, actor, ally, foe };
}

function learn(match, path) {
  grantXp(match.player.progress, 10000);
  for (let tier = 1; tier <= 3; tier++) assert.equal(match.specialize(path, tier), true);
}

test('specialization shares rank points and requires the right class, sequence, and levels', () => {
  const { match, actor } = battle('warden');
  const { progress } = actor;
  assert.equal(match.specialize('darkmagic', 1), false);
  grantXp(progress, xpNeeded(1) + xpNeeded(2) + xpNeeded(3));
  assert.equal(progress.level, 4);
  assert.equal(match.specialize('bulwark', 1), false);
  assert.equal(upgrade(progress, 0), true);
  assert.equal(upgrade(progress, 0), false);
  assert.equal(match.specialize('darkmagic', 2), false);
  assert.equal(match.specialize('darkmagic', 1), true);
  assert.equal(match.specialize('darkmagic', 1), false);
  assert.equal(match.specialize('riftblade', 1), false);
  assert.equal(upgrade(progress, 0), true);
  grantXp(progress, 10000);
  assert.equal(match.specialize('darkmagic', 3), false);
  assert.equal(match.specialize('darkmagic', 2), true);
  assert.equal(match.specialize('darkmagic', 3), true);
  assert.deepEqual(progress.specialization, { path: 'darkmagic', tier: 3 });
  assert.equal(progress.points, 6);
  assert.equal(match.specialize('darkmagic', 4), false);
});

test('Dark Magic hexes targets, widens Umbral Well, and rewards hexes with Eclipse', () => {
  const { match, actor, ally, foe } = battle('warden');
  learn(match, 'darkmagic');
  const second = { ...foe, id: foe.id + 50, x: foe.x + 95, hits: new Map() };
  match.fighters = [actor, ally, foe, second];
  match.rng.chance = () => false;
  assert.equal(match.cast(0, actor, foe), true);
  assert.equal(foe.hexUntil, 6);
  assert.equal(match.cast(1, actor, foe), true);
  assert.ok(second.hp < second.maxHp);
  const before = [foe.hp, second.hp];
  match.time = 2;
  assert.equal(match.cast(3, actor, foe), true);
  assert.ok(before[0] - foe.hp > before[1] - second.hp);
  assert.equal(foe.hexUntil, 8);
  assert.equal(second.hexUntil, 0);
});

test('Riftblade shortens Rift Step, extends landing damage, and boosts movement', () => {
  const { match, actor, foe } = battle('warden');
  learn(match, 'riftblade');
  foe.y = actor.y - 116;
  assert.equal(match.cast(2, actor), true);
  assert.equal(actor.cooldown[2], 5.25);
  assert.ok(foe.hp < foe.maxHp);
  assert.equal(actor.hasteUntil, 3);
  assert.equal(match.speedMultiplier(actor), 1.35);
});

test('Bulwark strengthens Brace and Stand Together', () => {
  const { match, actor, ally, foe } = battle('tank');
  learn(match, 'bulwark');
  actor.hp = 100;
  const stats = classStats('tank', actor.progress.level);
  const power = (slot) => abilityPower(actor.progress, slot) * stats.spell;
  assert.equal(match.cast(2, actor), true);
  assert.equal(actor.hp, 100 + Math.round(82 * power(2)));
  assert.equal(actor.maxHp, actor.baseHp * (1 + 0.045 * 11) * 1.2);
  assert.equal(actor.regeneration.pulses, 4);
  assert.equal(actor.regeneration.amount, 82 * power(2) * 0.25);
  const guarded = actor.hp;
  match.damage(foe, actor, 100);
  assert.equal(guarded - actor.hp, Math.round(100 * (1 - stats.mitigation) * 0.65));
  assert.equal(match.cast(3, actor), true);
  assert.equal(ally.barrier.amount, Math.round(210 * power(3) * 1.35));
});

test('Vanguard taunts from further away for longer and gains a barrier for the taunt', () => {
  const { match, actor, foe } = battle('tank');
  learn(match, 'vanguard');
  foe.x = actor.x + 170;
  assert.equal(match.cast(1, actor), true);
  assert.equal(foe.taunt.source, actor);
  assert.equal(foe.taunt.end, 4);
  assert.equal(actor.barrier.amount, 45);
  assert.equal(actor.barrier.end, 5);
  actor.barrier = undefined;
  assert.equal(match.cast(2, actor), true);
  const armor = classStats('tank', actor.progress.level).mitigation;
  const hp = actor.hp;
  match.damage(foe, actor, 100);
  assert.equal(hp - actor.hp, Math.round(100 * (1 - armor) * 0.4));
  match.time = 2;
  const later = actor.hp;
  match.damage(foe, actor, 100);
  assert.equal(later - actor.hp, Math.round(100 * (1 - armor) * 0.65));
});

test('Lifebinder heals at extended range, shortens Bind Wounds, and strengthens resurrection', () => {
  const { match, actor, ally } = battle('healer');
  learn(match, 'lifebinder');
  ally.x = actor.x + 230;
  assert.equal(match.cast(1, actor, ally), true);
  assert.ok(ally.hp > 500);
  assert.equal(actor.cooldown[1], 11);
  ally.x = actor.x + 60;
  ally.hp = 0;
  ally.respawnAt = 10;
  assert.equal(match.cast(3, actor, ally), true);
  assert.equal(ally.hp, 700);
  assert.equal(actor.cooldown[3], 100);
});

test('Grovekeeper heals critical allies at expanded radius and ticks for eight seconds', () => {
  const match = new Match(91, 'frontier');
  match.selectClass('healer');
  const actor = match.player;
  learn(match, 'grovekeeper');
  const ally = match.spawn('Near ally', 'ember', 'hero', actor.x + 175, actor.y, 0, 0, 10000);
  Object.assign(ally, { hp: 100, stunUntil: 99, combatUntil: 99 });
  assert.equal(match.cast(2, actor), true);
  const boost = 29 * abilityPower(actor.progress, 2) * classStats('healer', 12).spell * 1.5;
  for (let index = 0; index < 9 / STEP; index++) match.tick();
  assert.equal(ally.hp, 100 + 8 * Math.round(boost));
});

test('specializations carry across skirmishes for the party without sharing progression objects', () => {
  const campaign = new Campaign();
  const frontier = campaign.world;
  learn(frontier, 'riftblade');
  const gate = campaign.landmarks.find((landmark) => landmark.kind === 'portal');
  Object.assign(frontier.player, { x: gate.x, y: gate.y });
  campaign.interact(gate);
  const arena = campaign.world;
  assert.notEqual(arena, frontier);
  assert.deepEqual(arena.player.progress.specialization, { path: 'riftblade', tier: 3 });
  assert.notEqual(arena.player.progress.specialization, frontier.player.progress.specialization);
  const healer = arena.party[1];
  arena.selectHero(healer);
  grantXp(healer.progress, 10000);
  assert.equal(arena.specialize('lifebinder', 1), true);
  assert.equal(campaign.leave(), true);
  campaign.interact(gate);
  assert.deepEqual(campaign.world.party[1].progress.specialization, {
    path: 'lifebinder',
    tier: 1,
  });
  assert.equal(campaign.world.party[1].progress.points, 10);
});

test('Riftblade closes to melee, stacks a real burn, and deals area damage without a target', () => {
  const { match, actor, foe } = battle('warden');
  learn(match, 'riftblade');
  foe.stunUntil = 10;
  foe.x = actor.x + 160;
  assert.equal(match.cast(0, actor, foe), false);
  foe.x = actor.x + 70;
  assert.equal(match.cast(0, actor, foe), true);
  assert.equal(foe.weaponBurns.get(actor).stacks, 1);
  match.attack(actor, foe);
  assert.equal(actor.nextAttack, 0.75);
  match.time = 0.75;
  match.attack(actor, foe);
  assert.equal(foe.weaponBurns.get(actor).stacks, 3);
  const before = foe.hp;
  for (let i = 0; i < 6; i++) match.tick();
  assert.ok(foe.hp < before);
  assert.equal(match.cast(1, actor, null), true);
});

test('Twilight Penitent pays health for damage and ally healing and rewards alternating spells', () => {
  const { match, actor, ally, foe } = battle('healer');
  learn(match, 'penitent');
  const full = actor.hp;
  const lanceCost = Math.ceil(actor.maxHp * 0.06);
  const mercyCost = Math.ceil(actor.maxHp * 0.09);
  assert.equal(match.cast(0, actor, ally), false);
  assert.equal(actor.hp, full);
  const enemyStart = foe.hp;
  assert.equal(match.cast(0, actor, foe), true);
  assert.equal(actor.hp, full - lanceCost);
  const power = abilityPower(actor.progress, 0) * classStats('healer', 12).spell;
  assert.equal(enemyStart - foe.hp, Math.round(88 * power));

  ally.hp = 100;
  ally.maxHp = 2000;
  assert.equal(match.cast(1, actor, ally), true);
  assert.equal(ally.hp, 100 + Math.round(270 * power * 1.25));
  assert.equal(actor.hp, full - lanceCost - mercyCost);

  match.time = 20;
  actor.hp = 20;
  assert.equal(match.cast(0, actor, foe), false);
  assert.equal(actor.hp, 20);
  assert.equal(match.signals.at(-1).hint, 'health-cost');
  assert.equal(actor.cooldown[0], 4.5);

  actor.hp = full - lanceCost - mercyCost;
  ally.hp = ally.maxHp;
  assert.equal(match.cast(1, actor, ally), false);
  assert.equal(actor.hp, full - lanceCost - mercyCost);
  assert.equal(actor.cooldown[1], 15);
  match.fighters = [actor, foe];
  assert.equal(match.cast(1, actor, null), false);
});

test('the yard tries an alternate path without spending points or advancing the campaign', () => {
  const game = new Campaign();
  const frontier = game.frontier;
  learn(frontier, 'riftblade');
  const real = frontier.player;
  const points = real.progress.points;
  const gold = real.gold;
  assert.equal(game.preview('penitent'), false);
  assert.equal(game.preview('darkmagic'), true);
  const yard = game.world;
  assert.equal(yard.practice, true);
  assert.deepEqual(yard.player.progress.specialization, { path: 'darkmagic', tier: 1 });
  assert.equal(yard.cast(0, yard.player, yard.fighters[1]), true);
  assert.equal(yard.effects.at(-1).type, 'hit');
  const practiceGold = yard.player.gold;
  yard.damage(yard.player, yard.fighters[1], 9999);
  assert.equal(yard.player.gold, practiceGold);
  game.receive(yard.signals);
  assert.equal(game.leave(), true);
  assert.equal(game.world, frontier);
  assert.equal(real.gold, gold);
  assert.equal(real.progress.points, points);
  assert.equal(real.progress.specialization.path, 'riftblade');
  assert.equal(real.cooldown[0], 0);
});
