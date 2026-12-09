import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classStats, classTalents, ROLE_TUNING, ULTIMATE_SLOT } from './classes.ts';
import { distance, SIEGE_LANES, TEAM_BASES } from './maps.ts';
import { AUTO_ATTACK_RANGE, dispositionOf, Match, STEP } from './match.ts';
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

test('the damage Warden starts at 325 health and survives 300 damage', () => {
  const match = new Match();
  const { player } = match;
  const beast = match.fighters.find(
    (fighter) => fighter.side === 'wild' && fighter.temperament === 'hostile',
  );
  assert.equal(player.hp, 325);
  match.damage(beast, player, 300);
  assert.equal(player.hp, 25);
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
  const beast = match.fighters.find((fighter) => fighter.temperament === 'hostile');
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

test('keyboard movement, targeting, and skill inputs reach max level in a repeatable frontier fight', () => {
  function simulate() {
    const match = new Match(2026, 'frontier');
    const hero = match.player;
    let ticks = 0;
    for (; ticks < 10000 && hero.progress.level < MAX_LEVEL; ticks++) {
      if (hero.hp <= 0) {
        match.tick();
        continue;
      }
      if (hero.progress.points) match.train(hero.progress.last === 7 ? 0 : 7);
      const target =
        match.fighters
          .filter((unit) => match.canAttack(hero, unit))
          .sort((a, b) => distance(hero, a) - distance(hero, b))[0] ?? null;
      match.selectTarget(target);
      if (target) {
        const yaw = Math.atan2(target.x - hero.x, hero.y - target.y);
        const turn = Math.atan2(Math.sin(yaw - hero.heading), Math.cos(yaw - hero.heading));
        match.moving.x = Math.abs(turn) > 0.13 ? Math.sign(turn) : 0;
        match.moving.y = Math.abs(turn) < 0.72 && distance(hero, target) > 76 ? 1 : 0;
        if (distance(hero, target) < 199) {
          match.cast(0);
          match.cast(1);
        }
      }
      if (hero.hp < hero.maxHp / 2) match.cast(3);
      match.tick();
    }
    return [hero.progress.level, ticks, hero.gold];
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
    assert.equal(player.hp, classId === 'tank' ? 580 : 400);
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
  Object.assign(marshal, { x: 544, y: 380, classId: 'warden' });
  marshal.cooldown[ULTIMATE_SLOT] = 40;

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

  tank.hp = tank.maxHp - 150;
  assert.equal(match.cast(2), true);
  assert.equal(tank.hp, tank.maxHp - 150 + ROLE_TUNING.braceHeal);
  const hpAfter = tank.hp;
  match.damage(marshal, tank, 100);
  assert.equal(tank.hp, hpAfter - 57);

  assert.equal(match.cast(3), true);
  assert.equal(tank.barrier.amount, 210);
  assert.equal(ally.barrier.amount, 210);
  match.damage(marshal, ally, 222);
  assert.equal(ally.hp, ally.maxHp - 12);
  assert.equal(ally.barrier, undefined);
  assert.equal(ally.support.get(tank.id), match.time);
});

test('Field Healer has a light attack and an instant heal that honors a selected ally', () => {
  const match = new Match();
  match.selectClass('healer');
  const [healer, ally, secondAlly, foe] = match.fighters;
  Object.assign(healer, { x: 450, y: 350, hp: 270 });
  Object.assign(ally, { x: 470, y: 350, hp: 45 });
  Object.assign(secondAlly, { x: 750, y: 350, hp: 190 });
  Object.assign(foe, { x: 567, y: 350 });
  assert.equal(match.cast(0, healer, foe), true);
  assert.equal(ally.hp, 45);
  assert.equal(foe.hp, foe.maxHp - 28);
  match.selectTarget(secondAlly);
  assert.equal(match.cast(1), false);
  assert.equal(healer.cooldown[1], 0);
  secondAlly.x = 480;
  assert.equal(match.cast(1), true);
  assert.equal(secondAlly.hp, 190 + ROLE_TUNING.bindingHeal);
  assert.equal(ally.hp, 45);
  assert.equal(healer.cooldown[1], 14);
  assert.equal(match.cast(1), false);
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
  foe.cooldown[ULTIMATE_SLOT] = 40;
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

test('target selection leaves position and facing untouched, and Tab cycles living friendly heroes', () => {
  const match = new Match();
  const [warden, healer, tank] = match.party;
  const foe = match.fighters[3];
  tank.hp = 0;
  tank.respawnAt = Infinity;
  const starting = { x: warden.x, y: warden.y, heading: warden.heading };
  match.selectTarget(foe);
  for (let i = 0; i < 20; i++) match.tick();
  assert.equal(match.target, foe);
  assert.deepEqual({ x: warden.x, y: warden.y, heading: warden.heading }, starting);
  assert.equal(match.cycleHero(), true);
  assert.equal(match.controlled, healer);
  assert.equal(match.target, null);
  assert.equal(match.cycleHero(true), true);
  assert.equal(match.controlled, warden);
  assert.equal(match.selectHero(foe), false);
  match.moving.x = 1;
  match.tick();
  assert.ok(warden.heading > starting.heading);
  match.moving.x = 0;
  match.moving.y = 1;
  match.tick();
  assert.ok(distance(warden, starting) > 0);
});

test('cycling the lead hero keeps separate talent points and ultimate cooldowns', () => {
  const match = new Match();
  const [warden, healer, tank, foe] = match.fighters;
  match.rng.next = () => 0.99;
  match.earn(warden, 75);
  match.train(0);
  assert.equal(warden.progress.ranks[0], 1);
  assert.equal(healer.progress.ranks[0], 0);
  Object.assign(foe, { x: warden.x, y: warden.y - 150 });
  match.selectTarget(foe);
  assert.equal(match.cast(ULTIMATE_SLOT), true);
  assert.equal(warden.cooldown[ULTIMATE_SLOT], 45);
  assert.equal(match.cycleHero(), true);
  assert.equal(match.controlled, healer);
  assert.equal(match.cast(ULTIMATE_SLOT), false);
  assert.equal(healer.cooldown[ULTIMATE_SLOT], 0);
  Object.assign(tank, { hp: 0, respawnAt: 8 });
  match.selectTarget(tank);
  assert.equal(match.cast(ULTIMATE_SLOT), true);
  assert.equal(healer.cooldown[ULTIMATE_SLOT], 100);
  assert.equal(match.cycleHero(), true);
  assert.equal(match.controlled, tank);
  assert.equal(match.cast(ULTIMATE_SLOT), true);
  assert.equal(tank.cooldown[ULTIMATE_SLOT], 45);
  assert.equal(match.cycleHero(), true);
  match.damage(foe, warden, 1000);
  match.time = 10;
  match.revive(warden);
  assert.equal(warden.cooldown[ULTIMATE_SLOT], 45);
  assert.equal(match.cast(ULTIMATE_SLOT), false);
  match.time = 45;
  match.selectTarget(foe);
  assert.equal(match.cast(ULTIMATE_SLOT), true);
});

test('creep kills pay gold and XP, and their lane spawns return', () => {
  const match = new Match();
  const creeps = match.fighters.filter((fighter) => fighter.kind === 'creep');
  assert.ok(SIEGE_LANES.every((_, i) => creeps.filter((creep) => creep.lane === i).length === 4));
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
  for (const lane of SIEGE_LANES) {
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
  assert.equal(foe.maxHp - foe.hp, 17);
  assert.ok(Math.abs(warden.nextAttack - 1 / 1.15) < 0.00001);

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

test('green wildlife is protected, yellow wildlife retaliates only against its attacker, and red wildlife attacks on proximity', () => {
  const match = new Match(91, 'frontier');
  const hero = match.player;
  const green = match.fighters.find((unit) => unit.temperament === 'friendly');
  const yellow = match.fighters.find((unit) => unit.temperament === 'neutral');
  const red = match.fighters.find((unit) => unit.temperament === 'hostile');
  const bystander = match.spawn('Visitor', 'ember', 'hero', hero.x, hero.y + 44);
  for (const [unit, disposition] of [
    [green, 'friendly'],
    [yellow, 'neutral'],
    [red, 'hostile'],
  ]) {
    assert.equal(dispositionOf(unit, hero), disposition);
    Object.assign(unit, { x: hero.x, y: hero.y - 34, home: { x: hero.x, y: hero.y - 34 } });
  }
  match.selectTarget(green);
  assert.equal(match.toggleAutoAttack(), false);
  assert.equal(match.cast(0), false);
  assert.equal(match.damage(hero, green, 50), false);
  assert.equal(match.damage(green, hero, 50), false);

  const hp = hero.hp;
  match.updateNpc(yellow);
  assert.equal(hero.hp, hp);
  assert.equal(match.damage(yellow, hero, 24), false);
  match.selectTarget(yellow);
  assert.equal(match.cast(0), true);
  assert.ok(yellow.provoked.has(hero.id));
  assert.equal(match.damage(yellow, bystander, 24), false);
  match.updateNpc(yellow);
  assert.ok(hero.hp < hp);

  const remaining = hero.hp;
  match.updateNpc(red);
  assert.ok(hero.hp < remaining);
  match.revive(yellow);
  assert.equal(yellow.provoked.size, 0);
  assert.equal(match.canAttack(yellow, hero), false);
});

test('right-click auto-attack waits for melee range, ticks on its own interval, and stops on retarget', () => {
  const match = new Match(91, 'frontier');
  const hero = match.player;
  const neutral = match.fighters.find((unit) => unit.temperament === 'neutral');
  match.rng.next = () => 0.94;
  Object.assign(neutral, { x: hero.x, y: hero.y - AUTO_ATTACK_RANGE - 10, stunUntil: 99 });
  const { hp } = neutral;
  match.selectTarget(neutral);
  match.tick();
  assert.equal(neutral.hp, hp);
  assert.equal(match.toggleAutoAttack(), true);
  match.tick();
  assert.equal(neutral.hp, hp);
  neutral.y = hero.y - AUTO_ATTACK_RANGE + 15;
  match.tick();
  assert.equal(neutral.hp, hp - 14);
  assert.ok(neutral.provoked.has(hero.id));
  for (let tick = 0; tick < 19; tick++) match.tick();
  assert.equal(neutral.hp, hp - 14);
  match.tick();
  assert.equal(neutral.hp, hp - 28);
  match.selectTarget(null);
  assert.equal(match.autoAttacking, false);
});

test('Warden abilities emit four distinct effects with the expected targets and lifetimes', () => {
  const match = new Match(91, 'frontier');
  const hero = match.player;
  const enemy = match.fighters.find((unit) => unit.temperament === 'hostile');
  Object.assign(enemy, { x: hero.x + 31, y: hero.y - 142, hp: 700, maxHp: 700 });
  match.selectTarget(enemy);
  for (let i = 0; i < 4; i++) assert.equal(match.cast(i), true);
  const effect = (type) => match.effects.find((entry) => entry.type === type);
  assert.equal(effect('cinder').x, enemy.x);
  assert.equal(effect('ashfall').radius, 82);
  assert.ok(effect('rift').origin.y > effect('rift').y);
  assert.equal(effect('firebreak').radius, 142);
  assert.ok(effect('firebreak').end > effect('ashfall').end);
});

test('a grounded healing grove pulses once per second for six seconds and only heals occupants', () => {
  const match = new Match(91, 'frontier');
  match.selectClass('healer');
  const caster = match.player;
  const near = match.spawn('Near ally', 'ember', 'hero', caster.x + 80, caster.y, 0, 0, 400);
  const far = match.spawn('Far ally', 'ember', 'hero', caster.x - 220, caster.y, 0, 0, 400);
  for (const ally of [near, far]) Object.assign(ally, { hp: 50, combatUntil: 99, stunUntil: 99 });
  assert.equal(match.cast(2), true);
  assert.equal(caster.cooldown[2], 10);
  for (let i = 0; i < 19; i++) match.tick();
  assert.equal(near.hp, 50);
  match.tick();
  assert.equal(near.hp, 50 + ROLE_TUNING.groveHeal);
  for (let i = 0; i < 100; i++) match.tick();
  assert.equal(near.hp, 50 + ROLE_TUNING.groveHeal * 6);
  assert.equal(far.hp, 50);
  for (let i = 0; i < 20; i++) match.tick();
  assert.equal(near.hp, 50 + ROLE_TUNING.groveHeal * 6);
});

test('Last Light raises one selected ally on the spot and does not spend cooldown on invalid targets', () => {
  const match = new Match();
  match.selectClass('healer');
  const [caster, first, second, foe] = match.fighters;
  Object.assign(caster, { x: 480, y: 350, hp: 180 });
  Object.assign(first, { x: 520, y: 345, hp: 0, respawnAt: 8 });
  Object.assign(second, { x: 740, y: 340, hp: 0, respawnAt: 8 });
  assert.equal(match.cast(ULTIMATE_SLOT, caster, second), false);
  assert.equal(caster.cooldown[ULTIMATE_SLOT], 0);
  second.x = 561;
  match.selectTarget(second);
  assert.equal(match.target, second);
  assert.equal(match.cast(ULTIMATE_SLOT), true);
  assert.deepEqual([second.x, second.y, second.hp], [561, 340, Math.ceil(second.maxHp * 0.55)]);
  assert.equal(first.hp, 0);
  assert.equal(caster.hp, 180);
  assert.equal(caster.cooldown[ULTIMATE_SLOT], 100);
  match.damage(foe, caster, 999);
  match.time = 10;
  match.revive(caster);
  assert.equal(caster.cooldown[ULTIMATE_SLOT], 100);
});

test('AI healer raises a fallen teammate in combat rather than waiting for the shrine', () => {
  const match = new Match();
  const [warden, healer, tank, enemy] = match.fighters;
  Object.assign(warden, { x: 500, y: 350 });
  Object.assign(healer, { x: 445, y: 350 });
  Object.assign(tank, { x: 550, y: 350, hp: 0, respawnAt: 8 });
  Object.assign(enemy, { x: 569, y: 350 });
  match.tick();
  assert.ok(tank.hp > 0);
  assert.notEqual(tank.x, tank.home.x);
  assert.ok(healer.cooldown[ULTIMATE_SLOT] > 99);
  assert.ok(match.signals.some((event) => event.type === 'resurrect' && event.target === tank));
});

test('damage stat choices trade spell power for better crits and scale through level-ups', () => {
  const intellect = classStats('warden', 1, 'Intellect');
  const agility = classStats('warden', 1, 'Agility');
  assert.ok(intellect.spell > agility.spell);
  assert.ok(agility.attack > intellect.attack);
  assert.ok(agility.spellCrit > intellect.spellCrit);
  assert.ok(classStats('warden', 12, 'Intellect').spellCrit > intellect.spellCrit);
  assert.ok(classStats('warden', 12, 'Agility').basicCrit > agility.basicCrit);
  assert.ok(classStats('tank', 12).mitigation > classStats('tank', 1).mitigation);
  const plain = new Match(91, 'frontier');
  const hero = plain.player;
  const enemy = plain.fighters.find((unit) => unit.temperament === 'hostile');
  Object.assign(enemy, { x: hero.x + 22, y: hero.y - 141, hp: 700, maxHp: 700 });
  hero.hp = 90;
  plain.selectTarget(enemy);
  assert.equal(plain.cast(ULTIMATE_SLOT), true);
  assert.equal(hero.hp, 90);
  assert.ok(enemy.hp < 700);
  assert.equal(
    plain.effects.some((effect) => effect.type === 'heal'),
    false,
  );
});
