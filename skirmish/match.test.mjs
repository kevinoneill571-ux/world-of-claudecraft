import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classTalents, ULTIMATE_SLOT } from './classes.ts';
import { LANES, Match, STEP } from './match.ts';
import {
  abilityPower,
  createProgression,
  critStacks,
  grantXp,
  MAX_LEVEL,
  modifiers,
  upgrade,
  xpNeeded,
} from './progression.ts';

test('level costs increase logarithmically, XP carries forward, and max level awards the last point', () => {
  const progress = createProgression();
  const costs = Array.from({ length: MAX_LEVEL - 1 }, (_, level) => xpNeeded(level + 1));
  assert.equal(costs[0], 75);
  assert.ok(costs.every((cost, index) => index === 0 || cost > costs[index - 1]));
  assert.ok(costs[1] - costs[0] > costs.at(-1) - costs.at(-2));
  assert.equal(grantXp(progress, costs[0] + costs[1] + 6), 2);
  assert.equal(progress.xp, 6);
  assert.equal(progress.points, 2);
  assert.equal(grantXp(progress, 10000), MAX_LEVEL - 3);
  assert.equal(grantXp(progress, 1000), 0);
  assert.equal(progress.points, MAX_LEVEL - 1);
  assert.equal(progress.xp, 0);
});

test('banked points obey the same alternation rule and each talent caps at five ranks', () => {
  const progress = createProgression();
  assert.equal(upgrade(progress, 0), false);
  grantXp(progress, 10000);
  for (let rank = 1; rank <= 5; rank++) {
    assert.equal(upgrade(progress, 0), true);
    assert.equal(upgrade(progress, 0), false);
    assert.equal(progress.ranks[0], rank);
    assert.equal(upgrade(progress, 7), true);
  }
  assert.equal(upgrade(progress, 0), false);
  assert.equal(upgrade(progress, -1), false);
  assert.equal(upgrade(progress, 0.5), false);
  assert.equal(upgrade(progress, 8), false);
  assert.equal(progress.points, 1);
  assert.ok(abilityPower(progress, 0) > abilityPower(progress, 1));
});

test('passives affect movement, attack interval and damage, with up to five additive crit stacks', () => {
  const progress = createProgression();
  grantXp(progress, 10000);
  for (const choice of [4, 5, 6, 7, 0, 7, 0, 7, 0, 7, 0])
    assert.equal(upgrade(progress, choice), true);
  const stats = modifiers(progress);
  assert.ok(stats.speed > 1);
  assert.ok(stats.interval < 1);
  assert.ok(stats.damage > 1);
  assert.equal(critStacks(3.12, 0.8), 3);
  assert.equal(critStacks(stats.crit, 0.8), 4);
  assert.equal(critStacks(stats.crit, 0.05), 5);
  assert.equal(critStacks(5, 0.99), 5);
});

test('the Warden starts at 400 health and survives 300 damage', () => {
  const match = new Match();
  const { player } = match;
  const beast = match.fighters.find((fighter) => fighter.side === 'wild');
  assert.equal(player.hp, 400);
  match.damage(beast, player, 300);
  assert.equal(player.hp, 100);
  assert.equal(player.respawnAt, 0);
});

test('an ally follow-up grants real XP and earlier revival while preserving all possessions', () => {
  const match = new Match();
  const [player, mira, , duelist, marshal] = match.fighters;
  Object.assign(player, { x: 500, y: 350, gold: 126, relics: 2 });
  Object.assign(mira, { x: 490, y: 350 });
  Object.assign(duelist, { x: 596, y: 344 });
  Object.assign(marshal, { x: 604, y: 362 });
  match.earn(player, 25);
  assert.equal(match.cast(0, player, duelist), true);
  assert.equal(match.cast(1, player, duelist), true);
  match.damage(duelist, player, 1000);
  assert.equal(player.fallen.teamfight, true);
  assert.equal(player.respawnAt, 5);
  assert.equal(player.progress.xp, 25);
  match.time = 1;
  match.damage(mira, duelist, 1000);
  assert.equal(mira.progress.level, 2);
  assert.equal(player.progress.level, 2);
  assert.equal(player.progress.points, 1);
  assert.equal(player.respawnAt, 2);
  assert.deepEqual([player.gold, player.relics], [126, 2]);
  match.time = 2 - STEP / 2;
  match.tick();
  assert.equal(player.hp, player.maxHp);
  assert.deepEqual([player.x, player.y], [player.home.x, player.home.y]);
  match.damage(mira, marshal, 1000);
  assert.equal(match.signals.filter((event) => event.type === 'credit').length, 2);
  assert.ok(player.progress.xp > 65);
  assert.deepEqual([player.gold, player.relics], [126, 2]);
});

test('solo deaths preserve XP and loot and do not reward unrelated or expired follow-up kills', () => {
  const match = new Match();
  const [player, ally, , foe, otherFoe] = match.fighters;
  const beast = match.fighters[6];
  player.gold = 80;
  player.relics = 1;
  match.earn(player, 50);
  match.damage(player, foe, 10);
  match.damage(beast, player, 1000);
  assert.equal(player.fallen.teamfight, false);
  assert.equal(player.respawnAt, 8);
  match.damage(ally, foe, 1000);
  assert.equal(player.progress.xp, 50);
  assert.deepEqual([player.gold, player.relics], [80, 1]);

  const team = new Match();
  const [hero, friend, , , marked, unrelated] = team.fighters;
  team.damage(hero, marked, 20);
  team.damage(marked, hero, 1000);
  team.time = 1;
  team.damage(friend, unrelated, 1000);
  assert.equal(hero.progress.xp, 0);
  team.time = 12.2;
  team.damage(friend, marked, 1000);
  assert.equal(hero.progress.xp, 0);
  assert.equal(
    team.signals.some((event) => event.type === 'credit'),
    false,
  );
  assert.equal(otherFoe.hp, otherFoe.maxHp);
});

test('normal movement and skill inputs can reach max level in a repeatable match', () => {
  function simulate() {
    const match = new Match(2026);
    const hero = match.player;
    match.playerOrder({ x: 490, y: 344 }, null);
    let ticks = 0;
    for (; ticks < 6000 && hero.progress.level < MAX_LEVEL; ticks++) {
      if (hero.hp > 0 && hero.progress.points) {
        const preferred = hero.progress.last === 7 ? 0 : 7;
        match.train(preferred);
      }
      const target = match.nearest(hero, 260);
      if (hero.hp > 0 && ticks % 5 === 0) {
        if (target) {
          match.playerOrder(target, target);
          match.cast(0);
          match.cast(1);
        } else {
          match.playerOrder({ x: 560, y: 350 }, null);
        }
        if (hero.hp < hero.maxHp / 2) match.cast(3);
      }
      match.tick();
    }
    return [hero.progress.level, ticks, hero.gold, match.score.ember, match.score.ash];
  }
  const result = simulate();
  assert.equal(result[0], MAX_LEVEL);
  assert.deepEqual(result, simulate());
});

test('each pre-match class has its own four core upgrades and the same passive ranks', () => {
  const match = new Match();
  const { player } = match;
  const defaultTalents = classTalents('warden');
  const coreNames = new Set(defaultTalents.slice(0, 4).map((ability) => ability.name));
  for (const classId of ['tank', 'healer']) {
    assert.equal(match.selectClass(classId), true);
    assert.equal(player.classId, classId);
    assert.equal(player.hp, classId === 'tank' ? 560 : 400);
    const talents = classTalents(classId);
    assert.equal(talents.length, 8);
    assert.deepEqual(talents.slice(4), defaultTalents.slice(4));
    for (const ability of talents.slice(0, 4)) {
      assert.equal(coreNames.has(ability.name), false);
      coreNames.add(ability.name);
    }
  }
  match.tick();
  assert.equal(match.selectClass('tank'), false);
  assert.equal(player.classId, 'healer');
  match.earn(player, 240);
  match.train(0);
  match.train(0);
  assert.equal(player.progress.ranks[0], 1);
  match.train(4);
  assert.equal(modifiers(player.progress).speed, 1.08);
});

test('Shieldbearer stuns, redirects enemies, reduces damage, and absorbs hits for allies', () => {
  const match = new Match();
  match.selectClass('tank');
  const [tank, ally, , duelist, marshal] = match.fighters;
  Object.assign(tank, { x: 450, y: 350 });
  Object.assign(ally, { x: 524, y: 350 });
  Object.assign(duelist, { x: 537, y: 350 });
  Object.assign(marshal, { x: 544, y: 380 });

  assert.equal(match.cast(0, tank, duelist), true);
  assert.equal(duelist.hp, duelist.maxHp - 54);
  assert.ok(duelist.stunUntil > match.time);
  assert.equal(match.cast(0, duelist, ally), false);
  assert.equal(match.cast(1), true);
  assert.equal(duelist.taunt.source, tank);
  assert.equal(marshal.taunt.source, tank);
  assert.ok(marshal.taunt.end > match.time);
  const hpBefore = tank.hp;
  match.updateNpc(marshal);
  assert.ok(tank.hp < hpBefore);
  assert.equal(ally.hp, ally.maxHp);

  assert.equal(match.cast(2), true);
  const hpAfter = tank.hp;
  match.damage(marshal, tank, 100);
  assert.equal(tank.hp, hpAfter - 65);

  assert.equal(match.cast(3), true);
  assert.equal(tank.barrier.amount, 210);
  assert.equal(ally.barrier.amount, 210);
  match.damage(marshal, ally, 222);
  assert.equal(ally.hp, ally.maxHp - 12);
  assert.equal(ally.barrier, undefined);
  assert.equal(ally.support.get(tank.id), match.time);
});

test('Field Healer damage, healing, and shielding scale through the normal cast path', () => {
  const match = new Match();
  match.selectClass('healer');
  const [healer, ally, secondAlly, foe] = match.fighters;
  Object.assign(healer, { x: 450, y: 350, hp: 300 });
  Object.assign(ally, { x: 470, y: 350, hp: 45 });
  Object.assign(secondAlly, { x: 495, y: 350, hp: 200 });
  Object.assign(foe, { x: 567, y: 350 });

  assert.equal(match.cast(0, healer, foe), true);
  assert.equal(ally.hp, 79);
  assert.equal(foe.hp, foe.maxHp - 48);
  match.earn(healer, 75);
  match.train(1);
  assert.equal(match.cast(1), true);
  assert.equal(ally.hp, 226);
  assert.equal(match.cast(2), true);
  assert.ok(secondAlly.barrier.amount > 106);
  assert.equal(ally.barrier, undefined);
  assert.equal(match.cast(3), true);
  assert.equal(ally.hp, ally.maxHp);
  assert.equal(secondAlly.hp, 400);
  assert.ok(healer.hp > 400);
  assert.ok(foe.hp < foe.maxHp - 48);
});

test('support alone earns assist XP and can count toward sacrifice credit', () => {
  const match = new Match();
  match.selectClass('healer');
  const [healer, ally, , foe, followUp] = match.fighters;
  Object.assign(healer, { x: 480, y: 350 });
  Object.assign(ally, { x: 505, y: 350, hp: 50 });

  match.cast(1);
  match.damage(ally, foe, 1000);
  assert.equal(healer.progress.xp, 41);
  assert.ok(match.signals.some((signal) => signal.type === 'assist' && signal.actor === ally));

  match.damage(ally, followUp, 30);
  match.damage(followUp, healer, 1000);
  assert.equal(healer.respawnAt, 5);
  match.time = 1;
  match.damage(ally, followUp, 1000);
  assert.equal(healer.progress.level, 2);
  assert.equal(healer.respawnAt, 2);
  assert.ok(match.signals.some((signal) => signal.type === 'credit' && signal.actor === ally));
});

test('each class pick fills the other roles and non-controlled heroes use their jobs in combat', () => {
  const match = new Match();
  for (const classId of ['warden', 'tank', 'healer']) {
    match.selectClass(classId);
    assert.equal(match.party[0].classId, classId);
    assert.deepEqual(match.party.map((hero) => hero.classId).sort(), ['healer', 'tank', 'warden']);
  }
  match.selectClass('warden');
  const [warden, healer, tank] = match.party;
  const foe = match.fighters[3];
  Object.assign(warden, { x: 540, y: 350, hp: 85, combatUntil: 5 });
  Object.assign(healer, { x: 420, y: 340 });
  Object.assign(tank, { x: 480, y: 350 });
  Object.assign(foe, { x: 558, y: 350 });
  match.tick();
  assert.ok(warden.hp >= 197);
  assert.ok(healer.cooldown[1] > match.time);
  assert.equal(warden.support.get(healer.id), match.time);
  assert.equal(foe.taunt.source, tank);
  assert.ok(tank.guardUntil > match.time);

  match.time = 1.2;
  const tankHp = tank.hp;
  const wardenHp = warden.hp;
  match.updateNpc(foe);
  assert.ok(tank.hp < tankHp || tank.barrier?.amount < 210);
  assert.equal(warden.hp, wardenHp);
});

test('selection filters out enemies and downed heroes and can cycle without dropping shared orders', () => {
  const match = new Match();
  const [warden, healer, tank] = match.party;
  const foe = match.fighters[3];
  tank.hp = 0;
  assert.ok(match.selectGroup([healer, foe, tank, warden]));
  assert.deepEqual(match.selection, [warden, healer]);
  assert.equal(match.controlled, warden);

  match.playerOrder(foe, foe);
  assert.equal(match.cycleHero(), true);
  assert.equal(match.controlled, healer);
  assert.equal(match.target, foe);
  assert.equal(match.cycleHero(true), true);
  assert.equal(match.controlled, warden);
  assert.equal(match.target, foe);

  match.playerOrder({ x: 350, y: 380 }, null);
  const positions = match.selection.map((hero) => hero.x);
  for (let i = 0; i < 8; i++) match.tick();
  assert.ok(warden.x > positions[0]);
  assert.ok(healer.x > positions[1]);
  assert.equal(match.selectHero(healer), true);
  assert.deepEqual(match.selection, [healer]);
  assert.equal(match.cycleHero(), false);
  assert.equal(match.selectHero(foe), false);
});

test('cycling the lead hero keeps separate talent points and ultimate cooldowns', () => {
  const match = new Match();
  const [warden, healer, tank] = match.party;
  assert.ok(match.selectGroup(match.party));
  match.earn(warden, 75);
  match.train(0);
  assert.equal(warden.progress.ranks[0], 1);
  assert.equal(healer.progress.ranks[0], 0);
  for (const hero of [warden, healer, tank]) {
    assert.equal(match.controlled, hero);
    assert.equal(match.cast(ULTIMATE_SLOT), true);
    assert.equal(hero.cooldown[ULTIMATE_SLOT], 45);
    assert.equal(match.cast(ULTIMATE_SLOT), false);
    match.cycleHero();
  }
  match.damage(match.fighters[3], warden, 1000);
  match.time = 10;
  match.revive(warden);
  assert.equal(warden.cooldown[ULTIMATE_SLOT], 45);
  assert.equal(match.cast(ULTIMATE_SLOT), false);
  match.time = 45;
  assert.equal(match.cast(ULTIMATE_SLOT), true);
});

test('creep kills pay gold and XP, and their lane spawns return', () => {
  const match = new Match();
  const creeps = match.fighters.filter((fighter) => fighter.kind === 'creep');
  assert.ok(LANES.every((lane) => creeps.some((creep) => Math.abs(creep.home.y - lane.y) <= 20)));
  const enemy = creeps.find((fighter) => fighter.side === 'ash');
  match.damage(match.player, enemy, 1000);
  assert.equal(match.player.gold, 51);
  assert.equal(match.player.progress.xp, 24);
  assert.equal(match.score.ember, 0);
  assert.equal(enemy.respawnAt, 12);
  match.time = 12;
  match.tick();
  assert.equal(enemy.hp, enemy.maxHp);
});

test('all lane shops gate purchases by proximity and inventory follows each hero', () => {
  const match = new Match();
  const [warden, healer] = match.party;
  warden.gold = 400;
  assert.equal(match.buyItem(2), false);
  for (const lane of LANES) {
    Object.assign(warden, lane.shop);
    assert.equal(match.nearbyShop(), lane);
  }
  assert.equal(match.buyItem(2), true);
  assert.equal(match.buyItem(2), false);
  assert.equal(match.buyItem(3), true);
  assert.equal(match.buyItem(4), true);
  assert.equal(warden.gold, 140);
  assert.equal(match.speedMultiplier(warden), 1.12);
  match.rng.next = () => 0.9;
  const foe = match.fighters[3];
  match.attack(warden, foe);
  assert.equal(foe.maxHp - foe.hp, 32);
  assert.ok(Math.abs(warden.nextAttack - 0.8) < 0.00001);

  assert.equal(match.buyItem(0), true);
  assert.equal(match.castItem(0), true);
  assert.equal(match.speedMultiplier(warden), 1.12 * 1.35);
  assert.equal(match.castItem(0), false);
  match.selectHero(healer);
  assert.equal(healer.gold, 0);
  assert.equal(match.castItem(0), false);
  match.selectHero(warden);
  match.revive(warden);
  assert.equal(warden.items.has('iron-edge'), true);
  assert.equal(match.castItem(0), false);
});
