import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pointOnGround } from './combat-input.ts';
import { distance } from './maps.ts';
import { AUTO_ATTACK_RANGE, Match } from './match.ts';

function practice() {
  const match = new Match(91, 'frontier', true);
  const hero = match.player;
  const foe = match.spawn(
    'Target',
    'wild',
    'beast',
    hero.x + 145,
    hero.y - 85,
    hero.x,
    hero.y,
    2500,
  );
  foe.trainingDummy = true;
  foe.combatUntil = 99;
  match.fighters = [hero, foe];
  return { match, hero, foe };
}

test('ground picking inverts the perspective projection with the camera turned', () => {
  const pitch = 0.31;
  const yaw = 1.18;
  const sine = Math.sin(yaw);
  const cosine = Math.cos(yaw);
  const eye = { x: 390, y: 530, z: 82 };
  const ground = { x: 670, y: 490 };
  const front = (ground.x - eye.x) * sine - (ground.y - eye.y) * cosine;
  const side = (ground.x - eye.x) * cosine + (ground.y - eye.y) * sine;
  const depth = front * Math.cos(pitch) + eye.z * Math.sin(pitch);
  const rise = front * Math.sin(pitch) - eye.z * Math.cos(pitch);
  assert.ok(
    distance(ground, pointOnGround(side / depth, rise / depth, eye, sine, cosine, pitch)) < 1e-8,
  );
  assert.equal(pointOnGround(0, 1, eye, sine, cosine, pitch), null);
});

test('right-click chase closes to melee, retains camera heading and stops on a ground command', () => {
  const { match, hero, foe } = practice();
  const yaw = hero.heading;
  match.engage(foe);
  for (let i = 0; i < 16; i++) match.tick();
  assert.ok(distance(hero, foe) < AUTO_ATTACK_RANGE);
  assert.ok(hero.heading !== yaw);
  assert.equal(match.cameraHeading, yaw);
  assert.ok(foe.hp < foe.maxHp);
  const enemyHp = foe.hp;
  const point = { x: hero.x - 85, y: hero.y + 25 };
  match.walkTo(point);
  for (let i = 0; i < 30; i++) match.tick();
  assert.equal(foe.hp, enemyHp);
  assert.equal(match.target, foe);
  assert.ok(distance(hero, point) < 0.1);
  assert.equal(match.destination, null);
  match.moving.x = 1;
  match.tick();
  assert.equal(match.cameraHeading, null);
  assert.ok(hero.heading > yaw);
});

test('casts keep moving, buffer one follow-up, and revalidate during a windup', () => {
  const { match, hero, foe } = practice();
  match.selectTarget(foe);
  match.walkTo({ x: hero.x + 45, y: hero.y - 90 });
  const start = hero.y;
  match.commandCast(0);
  assert.ok(hero.cooldown[0] > 0);
  match.commandCast(1);
  assert.equal(hero.cooldown[1], 0);
  for (let i = 0; i < 3; i++) match.tick();
  assert.ok(hero.cooldown[1] > 0);
  assert.ok(hero.y < start);

  match.time = 1;
  const before = foe.hp;
  match.commandCast(3);
  assert.ok(match.windup);
  assert.equal(hero.cooldown[3], 0);
  assert.equal(foe.hp, before);
  hero.stunUntil = 2;
  match.tick();
  assert.equal(match.windup, null);
  assert.equal(foe.hp, before);
  match.time = 2;
  match.commandCast(3);
  foe.x += 400;
  for (let i = 0; i < 9; i++) match.tick();
  assert.equal(match.windup, null);
  assert.equal(hero.cooldown[3], 0);
  assert.equal(foe.hp, before);
});
