import { ULTIMATE_SLOT } from './classes.ts';
import { trailBoots } from './items.ts';
import {
  distance,
  FRONTIER_LANDMARKS,
  INTERACT_RANGE,
  type Landmark,
  TRAINING_YARD,
} from './maps.ts';
import { type Fighter, Match, type Signal } from './match.ts';
import { type SpecializationId, specializationTracks } from './specializations.ts';

type QuestStage = 'available' | 'active' | 'ready' | 'complete';

export const SIEGE_REWARD = {
  gold: 280,
  xp: 360,
  relics: 3,
  item: trailBoots.name,
};

const contracts = [
  {
    name: 'Thin the Thornpack',
    tip: 'Defeat three Thorn Wolves north of the outpost.',
    goal: 3,
    gold: 82,
    xp: 125,
  },
  {
    name: 'The Watchstones',
    tip: 'Inspect the Pine and River Watchstones, then report to Rowan.',
    goal: 2,
    gold: 66,
    xp: 110,
  },
] as const;

export class Campaign {
  readonly frontier = new Match(91, 'frontier');
  world = this.frontier;
  private huntCount = 0;
  private stones = new Set<Landmark['id']>();
  private taken = [false, false];
  private turnedIn = [false, false];
  private instance = 0;
  private spoilsCollected = false;

  get quests() {
    return contracts.map((quest, i) => {
      const count = Math.min(quest.goal, i === 0 ? this.huntCount : this.stones.size);
      const stage: QuestStage = this.turnedIn[i]
        ? 'complete'
        : !this.taken[i]
          ? 'available'
          : count === quest.goal
            ? 'ready'
            : 'active';
      return { ...quest, count, stage };
    });
  }

  get landmarks() {
    return this.world === this.frontier ? FRONTIER_LANDMARKS : [];
  }

  canPreview() {
    return (
      this.world.practice ||
      (this.world === this.frontier &&
        this.world.player.hp > 0 &&
        distance(this.world.player, TRAINING_YARD) <= INTERACT_RANGE)
    );
  }

  preview(path: SpecializationId) {
    const source = this.frontier.player;
    if (!this.canPreview() || specializationTracks[path]?.classId !== source.classId) return false;

    this.world.clearCommands();
    const yard = new Match(91, 'frontier', true);
    yard.selectClass(source.classId, source.damageFocus);
    const hero = yard.player;
    Object.assign(hero, { x: TRAINING_YARD.x, y: TRAINING_YARD.y });
    Object.assign(hero.home, { x: hero.x, y: hero.y });
    hero.progress.specialization = { path, tier: 1 };
    yard.updateMaxHealth(hero);
    const rival = yard.spawn(
      'Training Sentinel',
      'wild',
      'beast',
      hero.x - 45,
      hero.y - 125,
      hero.x - 45,
      hero.y - 125,
      620,
    );
    rival.trainingDummy = hero.classId !== 'tank';
    if (rival.trainingDummy) rival.combatUntil = Infinity;
    const second = yard.spawn(
      'Practice Target',
      'wild',
      'beast',
      hero.x + 45,
      hero.y - 146,
      hero.x + 45,
      hero.y - 146,
      480,
    );
    second.trainingDummy = true;
    second.combatUntil = Infinity;
    const trainee = yard.spawn(
      'Wounded Trainee',
      'ember',
      'hero',
      hero.x + 80,
      hero.y - 55,
      hero.x + 80,
      hero.y - 55,
      750,
    );
    trainee.hp = 220;
    trainee.trainingDummy = true;
    trainee.combatUntil = Infinity;
    yard.fighters =
      hero.classId === 'healer' ? [hero, rival, second, trainee] : [hero, rival, second];
    this.world = yard;
    return true;
  }

  nearbyLandmark() {
    const hero = this.world.controlled;
    return this.landmarks
      .filter((object) => object.kind !== 'training' && distance(hero, object) <= INTERACT_RANGE)
      .sort((one, two) => distance(hero, one) - distance(hero, two))[0];
  }

  interact(object = this.nearbyLandmark()): string {
    if (!object) return 'Get closer to a landmark to interact.';
    if (
      !this.landmarks.includes(object) ||
      this.world.player.hp <= 0 ||
      distance(this.world.player, object) > INTERACT_RANGE
    )
      return 'That landmark is out of reach.';
    if (object.kind === 'training') return 'Choose Try under a path in the Talent Tree.';
    if (object.kind === 'portal') {
      this.frontier.clearCommands();
      const arena = new Match(230 + this.instance++, 'skirmish');
      arena.selectClass(this.frontier.player.classId, this.frontier.player.damageFocus);
      copyParty(this.frontier, arena);
      this.world = arena;
      this.spoilsCollected = false;
      return 'Joined the Ember Guard. Break three towers in one enemy lane, then capture the enemy base.';
    }
    if (object.kind === 'stone') {
      if (!this.taken[1]) return 'Speak with Marshal Rowan to take the Watchstones quest.';
      if (this.stones.has(object.id)) return 'You have already surveyed this watchstone.';
      this.stones.add(object.id);
      return this.stones.size === 2
        ? 'Both watchstones surveyed. Return to Rowan.'
        : object.name + ' surveyed.';
    }
    const report: string[] = [];
    for (const [i, quest] of this.quests.entries()) {
      if (quest.stage === 'available') {
        this.taken[i] = true;
        report.push('Accepted ' + quest.name + '.');
      }
      if (quest.stage === 'ready') {
        this.turnedIn[i] = true;
        this.world.player.gold += quest.gold;
        this.world.earn(this.world.player, quest.xp);
        report.push(quest.name + ' complete. +' + quest.xp + ' XP, +' + quest.gold + ' gold.');
      }
    }
    return report.join(' ') || 'Rowan is waiting for your report.';
  }

  receive(signals: readonly Signal[]) {
    if (this.world === this.frontier && this.quests[0].stage === 'active') {
      this.huntCount = Math.min(
        contracts[0].goal,
        this.huntCount +
          signals.filter((event) => event.type === 'kill' && event.target?.questTarget).length,
      );
    }
    if (this.world.winner === 'ember' && !this.spoilsCollected && this.world !== this.frontier) {
      this.spoilsCollected = true;
      const { player } = this.world;
      player.gold += SIEGE_REWARD.gold;
      player.relics += SIEGE_REWARD.relics;
      if (!player.items.has(trailBoots.id)) player.items.set(trailBoots.id, this.world.time);
      this.world.earn(player, SIEGE_REWARD.xp);
    }
  }

  leave() {
    if (this.world === this.frontier) return false;
    if (this.world.practice) {
      this.world = this.frontier;
      return true;
    }
    this.receive([]);
    copyParty(this.world, this.frontier);
    this.frontier.player.hp = this.frontier.player.maxHp;
    this.frontier.selectTarget(null);
    this.world = this.frontier;
    return true;
  }
}

function copyParty(from: Match, to: Match) {
  for (const [index, hero] of to.party.entries()) {
    copyHero(from.party[index], hero, from.time, to.time);
  }
}

function copyHero(source: Fighter, hero: Fighter, sourceTime: number, destinationTime: number) {
  Object.assign(hero.progress, source.progress, {
    ranks: source.progress.ranks.slice(),
    specialization: source.progress.specialization ? { ...source.progress.specialization } : null,
  });
  hero.gold = source.gold;
  hero.relics = source.relics;
  hero.maxHp = source.maxHp;
  hero.hp = hero.maxHp;
  hero.cooldown[ULTIMATE_SLOT] =
    destinationTime + Math.max(0, source.cooldown[ULTIMATE_SLOT] - sourceTime);
  hero.items = new Map(
    Array.from(source.items, ([id, readyAt]) => [
      id,
      destinationTime + Math.max(0, readyAt - sourceTime),
    ]),
  );
}
