import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Campaign, SIEGE_REWARD } from './campaign.ts';
import { ULTIMATE_SLOT } from './classes.ts';
import { trailBoots } from './items.ts';
import { CAPTURE_SECONDS, FRONTIER_LANDMARKS, TEAM_BASES } from './maps.ts';
import { Match, STEP } from './match.ts';

function advance(match, seconds) {
  for (let tick = 0; tick < Math.ceil(seconds / STEP); tick++) match.tick();
}

test('quests begin at Rowan, track frontier kills and two unique landmarks, and pay only once', () => {
  const game = new Campaign();
  const match = game.frontier;
  const [rowan, , pine, river] = FRONTIER_LANDMARKS;
  const hero = match.player;
  assert.equal(match.fighters.filter((unit) => unit.side === 'ash').length, 0);
  assert.match(game.interact(rowan), /Accepted Thin the Thornpack/);
  for (const wolf of match.fighters.filter((unit) => unit.questTarget).slice(0, 3)) {
    match.damage(hero, wolf, 999);
  }
  game.receive(match.signals.splice(0));
  assert.equal(game.quests[0].stage, 'ready');
  for (const stone of [pine, pine, river]) {
    Object.assign(hero, stone);
    game.interact(stone);
  }
  assert.equal(game.quests[1].count, 2);
  assert.match(game.interact(rowan), /out of reach/);
  Object.assign(hero, rowan);
  const gold = hero.gold;
  const points = hero.progress.points;
  const report = game.interact(rowan);
  assert.match(report, /\+125 XP/);
  assert.match(report, /\+110 XP/);
  assert.equal(hero.gold, gold + 148);
  assert.ok(hero.progress.points > points);
  assert.ok(game.quests.every((quest) => quest.stage === 'complete'));
  game.interact(rowan);
  assert.equal(hero.gold, gold + 148);
});

test('destroying scattered towers is insufficient; a full lane opens a contested capture', () => {
  const match = new Match();
  const hero = match.player;
  for (const unit of match.fighters) {
    if (unit !== hero && unit.kind !== 'tower') {
      unit.hp = 0;
      unit.respawnAt = Infinity;
    }
  }
  Object.assign(hero, TEAM_BASES.ash);
  hero.invulnerableUntil = 99;
  const towers = (team, lane) =>
    match.fighters.filter(
      (unit) => unit.kind === 'tower' && unit.side === team && unit.lane === lane,
    );
  for (let lane = 0; lane < 3; lane++) {
    assert.equal(towers('ember', lane).length, 3);
    assert.equal(towers('ash', lane).length, 3);
    match.damage(hero, towers('ash', lane)[0], 999);
  }
  advance(match, CAPTURE_SECONDS + 0.1);
  assert.equal(match.winner, null);
  assert.equal(match.capture.ash, 0);
  for (const tower of towers('ash', 1).slice(1)) match.damage(hero, tower, 999);
  assert.equal(match.baseExposed('ash'), true);

  const defender = match.fighters.find((unit) => unit.side === 'ash' && unit.kind === 'hero');
  Object.assign(defender, { ...TEAM_BASES.ash, hp: 100, stunUntil: 99 });
  advance(match, CAPTURE_SECONDS + 0.1);
  assert.equal(match.winner, null);
  assert.equal(match.capture.ash, 0);
  defender.hp = 0;
  advance(match, CAPTURE_SECONDS);
  assert.equal(match.winner, 'ember');
  assert.ok(towers('ash', 1).every((tower) => tower.hp === 0 && tower.respawnAt === Infinity));
  advance(match, 30);
  assert.equal(match.signals.filter((signal) => signal.type === 'victory').length, 1);
});

test('entering the gate assigns a team and carries earned progress and cooldowns back out', () => {
  const game = new Campaign();
  const portal = FRONTIER_LANDMARKS[1];
  assert.match(game.interact(portal), /out of reach/);
  const frontier = game.frontier;
  frontier.selectClass('tank');
  frontier.earn(frontier.player, 100);
  frontier.train(1);
  frontier.cast(ULTIMATE_SLOT);
  Object.assign(frontier.player, portal);
  assert.match(game.interact(portal), /Joined the Ember Guard/);
  const match = game.world;
  assert.notEqual(match, frontier);
  assert.ok(match.party.every((unit) => unit.side === 'ember'));
  assert.equal(match.player.classId, 'tank');
  assert.equal(match.player.progress.ranks[1], 1);
  assert.equal(match.cast(ULTIMATE_SLOT), false);
  match.player.gold += 11;
  const preWin = match.player.gold;
  match.winner = 'ember';
  game.receive([]);
  game.receive([]);
  assert.equal(match.player.gold, preWin + SIEGE_REWARD.gold);
  assert.equal(match.player.relics, SIEGE_REWARD.relics);
  assert.equal(match.player.items.has(trailBoots.id), true);
  assert.equal(game.leave(), true);
  assert.equal(game.world, frontier);
  assert.equal(frontier.player.gold, match.player.gold);
  assert.deepEqual(frontier.player.progress, match.player.progress);
  assert.equal(frontier.player.items.has(trailBoots.id), true);
  assert.equal(game.leave(), false);
});
