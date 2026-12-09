import { Battlefield } from './battlefield.ts';
import { Campaign, SIEGE_REWARD } from './campaign.ts';
import {
  CORE_COUNT,
  type CoreAbility,
  classStats,
  classTalents,
  type DamageFocus,
  type HeroClassId,
  heroClasses,
  passiveTalents,
  ULTIMATE_SLOT,
} from './classes.ts';
import { itemShop } from './items.ts';
import {
  CAPTURE_SECONDS,
  distance,
  INTERACT_RANGE,
  type Landmark,
  type Point,
  SIEGE_LANES,
} from './maps.ts';
import {
  AUTO_ATTACK_RANGE,
  defeatRewards,
  dispositionOf,
  type Fighter,
  type Signal,
  STEP,
} from './match.ts';
import { canUpgrade, MAX_LEVEL, MAX_RANK, modifiers, xpNeeded } from './progression.ts';
import {
  canSpecialize,
  effectiveAbility,
  type SpecializationId,
  specializationIds,
  specializationLevels,
  specializationRank,
  specializationTracks,
} from './specializations.ts';
import {
  dispositionColors,
  drawTargetPortrait,
  isCombatant,
  type SceneTarget,
} from './target-portrait.ts';

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => get<HTMLButtonElement>(id);
const campaign = new Campaign();
let match = campaign.world;
let selectedLandmark: Landmark | null = null;
let targetCycleOrigin: Point | null = null;
const field = new Battlefield(
  get<HTMLCanvasElement>('battlefield'),
  get<HTMLCanvasElement>('minimap'),
);
let player = match.controlled;
let progress = player.progress;
let talents: (CoreAbility | (typeof passiveTalents)[number])[] = classTalents(player.classId);
const ui = {
  status: get('session-status'),
  clock: get('match-clock'),
  pause: button('pause'),
  startScreen: get('start-screen'),
  pauseScreen: get('pause-screen'),
  deathScreen: get('death-screen'),
  deathKind: get('death-kind'),
  deathHeading: get('death-heading'),
  deathInfo: get('death-info'),
  respawnTimer: get('respawn-timer'),
  level: get('level-label'),
  hp: get('health-fill'),
  hpText: get('health-text'),
  xp: get('xp-fill'),
  xpText: get('xp-text'),
  gold: get('gold'),
  relics: get('relics'),
  points: get('points'),
  detail: get('talent-detail'),
  emberScore: get('ember-score'),
  ashScore: get('ash-score'),
  feedback: get('feedback'),
  log: get<HTMLOListElement>('combat-log'),
  hotbar: get('hotbar'),
};
const symbols: Record<string, string> = {
  bolt: 'ϟ',
  burst: '✹',
  step: '⇥',
  ward: '✚',
  wing: '➶',
  speed: '»',
  sword: '†',
  crit: '✦',
  shield: '⬟',
  brace: '⟐',
  rampart: '▦',
  grove: '❧',
};
const numeric = new Intl.NumberFormat(document.documentElement.lang);
const directions = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'w', 'a', 's', 'd']);
const skillKeys = ['1', '2', '3', '4'];
const keys = new Set<string>();
let mode: 'ready' | 'running' | 'paused' | 'results' = 'ready';
let focusedTalent = -1;
let damageFocus: DamageFocus = 'Intellect';
let feedbackUntil = 0;

function clock(time: number) {
  const seconds = Math.floor(time);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function symbol(icon: string) {
  const span = document.createElement('span');
  span.className = 'symbol';
  span.textContent = symbols[icon];
  span.setAttribute('aria-hidden', 'true');
  return span;
}

const rows = talents.map((talent, index) => {
  const row = document.createElement('div');
  row.className = 'talent';
  row.style.setProperty('--tone', talent.color);
  const name = document.createElement('button');
  name.type = 'button';
  name.className = 'talent-name';
  name.textContent = talent.name;
  const dots = document.createElement('span');
  dots.className = 'pips';
  const ranks = Array.from({ length: MAX_RANK }, () =>
    dots.appendChild(document.createElement('i')),
  );
  const train = document.createElement('button');
  train.className = 'train';
  train.type = 'button';
  train.textContent = '+';
  train.addEventListener('click', () => {
    focusedTalent = index;
    if (mode === 'running') match.train(index);
    refresh();
  });
  const inspect = () => {
    focusedTalent = index;
    refreshTalents();
  };
  row.addEventListener('pointerenter', inspect);
  name.addEventListener('click', inspect);
  name.addEventListener('focus', inspect);
  const icon = symbol(talent.icon);
  row.append(icon, name, dots, train);
  get(index < CORE_COUNT ? 'core-talents' : 'passive-talents').append(row);
  return { row, name, icon, ranks, train };
});

const skills = talents.slice(0, CORE_COUNT).map((talent, index) => {
  const skill = document.createElement('button');
  skill.type = 'button';
  skill.className = 'skill-button';
  skill.style.setProperty('--tone', talent.color);
  skill.setAttribute('aria-label', `${talent.name} (${talent.key})`);
  skill.title = `${talent.name} (${talent.key})\n${talent.description}`;
  const key = document.createElement('kbd');
  key.textContent = talent.key;
  const cooldown = document.createElement('span');
  cooldown.className = 'cooldown';
  const icon = symbol(talent.icon);
  skill.append(key, icon, cooldown);
  if (index === ULTIMATE_SLOT) {
    skill.classList.add('ultimate');
    const marker = document.createElement('span');
    marker.className = 'ultimate-mark';
    marker.textContent = 'ULT';
    skill.append(marker);
  }
  skill.addEventListener('click', () => cast(index));
  ui.hotbar.append(skill);
  return { skill, icon, cooldown };
});

const classTips: Record<HeroClassId, string> = {
  warden:
    'Ignite a target with 1, then use 2 for bonus damage. Turn toward safety and press 3 to escape.',
  tank: 'Use 3 to heal and brace before drawing several enemies in with 2. Use 4 to shield the group.',
  healer:
    'Use 2 for emergencies, 3 to heal allies standing in the grove, and 4 on a fallen teammate.',
};

function showClass(classId: HeroClassId) {
  if (mode !== 'ready' || !match.selectClass(classId, damageFocus)) return;
  const hero = heroClasses[classId];
  get('class-summary').textContent = hero.summary;
  get('damage-focus').hidden = classId !== 'warden';
  button('focus-intellect').setAttribute('aria-pressed', String(damageFocus === 'Intellect'));
  button('focus-agility').setAttribute('aria-pressed', String(damageFocus === 'Agility'));
  const preview = get('class-abilities');
  preview.replaceChildren(
    ...hero.abilities.map((spell) => {
      const item = document.createElement('li');
      const key = document.createElement('kbd');
      key.textContent = spell.key;
      item.title = `${spell.description}
${spell.cooldown}s cooldown`;
      item.append(key, document.createTextNode(spell.name));
      return item;
    }),
  );
  showControlledHero();
}

button('focus-intellect').addEventListener('click', () => {
  damageFocus = 'Intellect';
  showClass('warden');
});
button('focus-agility').addEventListener('click', () => {
  damageFocus = 'Agility';
  showClass('warden');
});

function showControlledHero() {
  if (player !== match.controlled) {
    selectedLandmark = null;
    targetCycleOrigin = null;
  }
  player = match.controlled;
  progress = player.progress;
  const hero = heroClasses[player.classId];
  focusedTalent = -1;
  get('class-name').textContent = hero.name;
  showAbilityKit();
  feedbackUntil = 0;
  ui.detail.textContent = 'Select a talent to see how it works.';
  field.draw(match, selectedLandmark);
  refresh();
}

function showAbilityKit() {
  const kit = heroClasses[player.classId].abilities.map((_, slot) =>
    effectiveAbility(progress, player.classId, slot),
  );
  talents = [...kit, ...passiveTalents];
  const specialization = progress.specialization?.path;
  get('class-tip').textContent = specialization
    ? kit.map((spell) => spell.key + ' ' + spell.name).join(' · ')
    : classTips[player.classId];
  rows.forEach(({ row, name, icon }, index) => {
    const talent = talents[index];
    row.style.setProperty('--tone', talent.color);
    name.textContent = talent.name;
    icon.textContent = symbols[talent.icon];
  });
  skills.forEach(({ skill, icon }, index) => {
    const spell = kit[index];
    skill.style.setProperty('--tone', spell.color);
    skill.setAttribute('aria-label', `${spell.name} (${spell.key})`);
    icon.textContent = symbols[spell.icon];
  });
}

function abilityHint(spell: CoreAbility) {
  const health = spell.healthCost
    ? ` Costs ${Math.round(spell.healthCost * 100)}% of maximum health.`
    : '';
  return spell.description + health;
}

function selectHero(hero: Fighter) {
  if (mode !== 'running' || !match.selectHero(hero)) return;
  keys.clear();
  showControlledHero();
}

const partyCards = match.party.map((hero, index) => {
  const card = document.createElement('button');
  card.className = 'party-card';
  card.type = 'button';
  const icon = symbol(heroClasses[hero.classId].icon);
  const name = document.createElement('strong');
  name.textContent = hero.name;
  const role = document.createElement('span');
  role.className = 'party-role';
  const fill = document.createElement('i');
  fill.className = 'party-health';
  fill.setAttribute('aria-hidden', 'true');
  card.append(icon, name, role, fill);
  card.addEventListener('click', () => {
    const hero = match.party[index];
    if (hero.hp <= 0) setSceneTarget(hero);
    else selectHero(hero);
  });
  get('party').append(card);
  return { index, card, icon, role, fill };
});

function refreshParty() {
  for (const { index, card, icon, role, fill } of partyCards) {
    const hero = match.party[index];
    const info = heroClasses[hero.classId];
    card.style.setProperty('--tone', info.color);
    card.disabled = mode !== 'running' || (hero.hp <= 0 && hero === player);
    card.setAttribute('aria-pressed', String(hero === player));
    card.dataset.active = String(hero === player);
    card.setAttribute(
      'aria-label',
      hero.hp <= 0
        ? 'Target fallen ' + hero.name
        : `${hero.name}, ${info.role}, ${Math.ceil(hero.hp)} health`,
    );
    icon.textContent = symbols[info.icon];
    role.textContent = hero.hp > 0 ? info.role : 'Down';
    fill.style.width = `${(100 * hero.hp) / hero.maxHp}%`;
  }
}

for (const classId of Object.keys(heroClasses) as HeroClassId[]) {
  const hero = heroClasses[classId];
  const card = document.createElement('label');
  card.className = 'class-choice';
  card.style.setProperty('--tone', hero.color);
  const option = document.createElement('input');
  option.type = 'radio';
  option.name = 'hero-class';
  option.value = classId;
  option.checked = player.classId === classId;
  option.addEventListener('change', () => showClass(classId));
  const content = document.createElement('span');
  content.className = 'class-choice-content';
  const role = document.createElement('span');
  role.className = 'class-role';
  role.append(symbol(hero.icon), hero.role);
  const name = document.createElement('strong');
  name.textContent = hero.name;
  const health = document.createElement('small');
  health.textContent = `${hero.health} HP`;
  content.append(role, name, health);
  card.append(option, content);
  get('class-choices').append(card);
}

const shopStatus = get('shop-status');
const itemTray = get('item-tray');
const shopRows = itemShop.map((item, index) => {
  const row = document.createElement('div');
  row.className = 'shop-row';
  const details = document.createElement('div');
  const name = document.createElement('strong');
  name.textContent = item.name;
  const effect = document.createElement('small');
  effect.textContent =
    'ability' in item ? `${item.ability}. ${item.description}` : item.description;
  details.append(name, effect);
  const buy = document.createElement('button');
  buy.type = 'button';
  buy.addEventListener('click', () => {
    if (mode === 'running' && match.buyItem(index)) {
      announce(`Bought ${item.name} for ${item.cost} gold.`, 'special');
      refresh();
    }
  });
  row.append(details, buy);
  get('shop-list').append(row);
  let use: HTMLButtonElement | undefined;
  let timer: HTMLSpanElement | undefined;
  if ('ability' in item) {
    use = document.createElement('button');
    use.type = 'button';
    use.className = 'item-ability';
    use.title = `${item.description} ${item.cooldown}s cooldown.`;
    use.setAttribute('aria-label', `${item.ability} (${item.key})`);
    const key = document.createElement('kbd');
    key.textContent = item.key;
    timer = document.createElement('span');
    timer.className = 'item-cooldown';
    use.append(key, item.ability, timer);
    use.addEventListener('click', () => activateItem(index));
    itemTray.append(use);
  }
  return { item, buy, use, timer };
});

function activateItem(index: number) {
  if (mode === 'running' && match.castItem(index)) refresh();
}

function refreshShop() {
  const shop = match.nearbyShop();
  const open = mode === 'running' && player.hp > 0 && shop !== undefined;
  shopStatus.textContent = open
    ? `Shopping near ${shop.name}.`
    : 'Move to a gold shop marker to buy gear.';
  let showTray = false;
  for (const { item, buy, use, timer } of shopRows) {
    const readyAt = player.items.get(item.id);
    const owned = readyAt !== undefined;
    buy.disabled = owned || !open || player.gold < item.cost;
    buy.textContent = owned ? 'Owned' : `${item.cost}g`;
    buy.setAttribute(
      'aria-label',
      owned ? `${item.name} owned` : `Buy ${item.name} for ${item.cost} gold`,
    );
    if (use && timer) {
      const seconds = Math.max(0, Math.ceil((readyAt ?? 0) - match.time));
      use.hidden = !owned;
      use.disabled = !owned || player.hp <= 0 || seconds > 0 || mode !== 'running';
      timer.textContent = seconds ? `${seconds}s` : '';
      showTray ||= owned;
    }
  }
  itemTray.hidden = !showTray;
}

function announce(message: string, tone = '') {
  const entry = document.createElement('li');
  const time = document.createElement('time');
  time.textContent = clock(match.time);
  const line = document.createElement('span');
  line.className = tone;
  line.textContent = message;
  entry.append(time, line);
  ui.log.prepend(entry);
  if (ui.log.children.length > 5) ui.log.lastElementChild?.remove();
}

const specializationGrid = get('specialization-tracks');
let displayedTree: HeroClassId | undefined;
let specializationNodes: {
  path: SpecializationId;
  tier: number;
  nodeButton: HTMLButtonElement;
  status: HTMLElement;
}[] = [];
let previewButtons: HTMLButtonElement[] = [];

for (const view of ['specializations', 'ranks'] as const) {
  button(`view-${view}`).addEventListener('click', () => {
    const showTree = view === 'specializations';
    get('specialization-view').hidden = !showTree;
    get('rank-view').hidden = showTree;
    button('view-specializations').setAttribute('aria-pressed', String(showTree));
    button('view-ranks').setAttribute('aria-pressed', String(!showTree));
  });
}

function refreshSpecializations() {
  if (displayedTree !== player.classId) {
    displayedTree = player.classId;
    specializationNodes = [];
    previewButtons = [];
    specializationGrid.classList.toggle('three-tracks', player.classId === 'healer');
    specializationGrid.replaceChildren();
    for (const path of specializationIds) {
      const track = specializationTracks[path];
      if (track.classId !== player.classId) continue;
      const branch = document.createElement('section');
      branch.className = 'specialization-track';
      const title = document.createElement('h3');
      title.textContent = track.name;
      branch.append(title);
      const preview = document.createElement('button');
      preview.type = 'button';
      preview.className = 'try-path';
      preview.textContent = 'Try';
      preview.setAttribute('aria-label', `Try ${track.name}`);
      preview.addEventListener('click', () => {
        if (mode !== 'running' || !campaign.preview(path)) return;
        switchRegion();
        announce(`Practicing ${track.name}.`, 'special');
      });
      branch.append(preview);
      previewButtons.push(preview);
      track.nodes.forEach(([name, description], index) => {
        const tier = index + 1;
        const nodeButton = document.createElement('button');
        nodeButton.className = 'specialization-node';
        nodeButton.type = 'button';
        const label = document.createElement('strong');
        label.textContent = name;
        const effect = document.createElement('span');
        effect.textContent = description;
        const status = document.createElement('small');
        nodeButton.append(label, effect, status);
        nodeButton.addEventListener('click', () => {
          if (mode === 'running' && match.specialize(path, tier)) {
            showAbilityKit();
            announce(`${player.name} learned ${name}.`, 'special');
          }
          refresh();
        });
        branch.append(nodeButton);
        specializationNodes.push({ path, tier, nodeButton, status });
      });
      specializationGrid.append(branch);
    }
  }
  const canPreview = campaign.canPreview() && mode === 'running';
  const trainingNote = get('training-note');
  trainingNote.hidden = match.region !== 'frontier';
  trainingNote.textContent = match.practice
    ? 'Practice only. Try another path or leave to return to your hero.'
    : canPreview
      ? 'You’re near the Training Yard. Try any path before spending points.'
      : 'Try paths at the Training Yard near Rowan.';
  for (const preview of previewButtons) preview.hidden = !canPreview;
  for (const { path, tier, nodeButton, status } of specializationNodes) {
    const rank = specializationRank(progress, path);
    const learned = rank >= tier;
    const locked = progress.specialization && progress.specialization.path !== path;
    const level = specializationLevels[tier - 1];
    const available =
      mode === 'running' && !match.practice && canSpecialize(progress, player.classId, path, tier);
    nodeButton.disabled = !available;
    nodeButton.classList.toggle('learned', learned);
    status.textContent = learned
      ? match.practice
        ? 'In practice'
        : 'Learned'
      : match.practice
        ? 'Preview only'
        : locked
          ? 'Other path chosen'
          : progress.level < level
            ? `Level ${level}`
            : rank < tier - 1
              ? 'Requires previous talent'
              : progress.points === 0
                ? 'Need 1 point'
                : 'Learn · 1 point';
  }
}

function refreshTalents() {
  refreshSpecializations();
  ui.points.textContent = numeric.format(progress.points);
  ui.points.parentElement?.classList.toggle('available', progress.points > 0);
  rows.forEach(({ row, name, ranks, train }, index) => {
    const last = progress.last === index;
    const available = canUpgrade(progress, index) && mode === 'running' && !match.practice;
    const rank = progress.ranks[index];
    row.classList.toggle('selected', last);
    row.classList.toggle('ready', available);
    row.classList.toggle('focused', focusedTalent === index);
    name.setAttribute(
      'aria-label',
      `${talents[index].name}, rank ${rank} of ${MAX_RANK}${last ? ', last upgrade' : ''}`,
    );
    ranks.forEach((pip, level) => {
      pip.classList.toggle('filled', rank > level);
    });
    train.disabled = !available;
    train.setAttribute('aria-label', `Upgrade ${talents[index].name}`);
    train.title = last
      ? 'Choose a different talent first.'
      : rank === MAX_RANK
        ? 'Maximum rank'
        : `Upgrade ${talents[index].name}`;
    if (train.disabled && document.activeElement === train) name.focus();
  });
  if (focusedTalent < 0) return;
  const talent = talents[focusedTalent];
  const rank = progress.ranks[focusedTalent];
  const stats = modifiers(progress);
  const current =
    focusedTalent < CORE_COUNT
      ? player.classId === 'healer' && focusedTalent === ULTIMATE_SLOT
        ? ''
        : 'Each rank adds 24% of base power.'
      : [
          `Current speed bonus: ${numeric.format((stats.speed - 1) * 100)}%.`,
          `Current attack speed bonus: ${numeric.format((1 / stats.interval - 1) * 100)}%.`,
          `Current basic attack bonus: ${numeric.format((stats.damage - 1) * 100)}%.`,
          `Current crit chance: ${numeric.format(stats.crit * 100)}%.`,
        ][focusedTalent - CORE_COUNT];
  const spell =
    focusedTalent < CORE_COUNT ? effectiveAbility(progress, player.classId, focusedTalent) : null;
  const cooldown = spell?.cooldown;
  ui.detail.textContent =
    (spell ? abilityHint(spell) : talent.description) +
    (cooldown
      ? ` ${focusedTalent === ULTIMATE_SLOT ? 'Ultimate. ' : ''}${cooldown}s cooldown. `
      : ' ') +
    current +
    (progress.last === focusedTalent
      ? ' Pick another talent before upgrading this again.'
      : rank === MAX_RANK
        ? ' Maximum rank.'
        : '');
}

function paintBar(fill: HTMLElement, value: number, max: number, label: HTMLElement, text: string) {
  fill.style.width = `${(100 * value) / max}%`;
  label.textContent = text;
  const meter = fill.parentElement?.querySelector('meter');
  if (meter) {
    meter.max = max;
    meter.value = value;
    meter.setAttribute('aria-valuetext', text);
  }
}

const questRows = campaign.quests.map((quest) => {
  const row = document.createElement('div');
  row.className = 'quest-row';
  const title = document.createElement('strong');
  title.textContent = quest.name;
  const result = document.createElement('span');
  const detail = document.createElement('small');
  detail.textContent = quest.tip;
  row.append(title, result, detail);
  get('quest-list').append(row);
  return result;
});

const laneRows = SIEGE_LANES.map((lane) => {
  const row = document.createElement('div');
  row.className = 'lane-state';
  const title = document.createElement('strong');
  title.textContent = lane.name;
  const our = document.createElement('span');
  our.className = 'ember-color';
  const their = document.createElement('span');
  their.className = 'ash-color';
  row.append(title, our, their);
  get('lane-list').append(row);
  return { our, their };
});

const targetPortrait = get<HTMLCanvasElement>('target-portrait');
const targetMeters = get('target-meters');
const targetLabel = get('target-label');
const targetDisposition = get('target-disposition');
const attackButton = button('auto-attack');
let portraitFor: SceneTarget | null = null;

function selectedTarget(): SceneTarget | null {
  return selectedLandmark ?? match.target;
}

function redrawTarget() {
  const subject = selectedTarget();
  const fighter = subject && isCombatant(subject) ? subject : null;
  const disposition = fighter ? dispositionOf(fighter, player) : 'friendly';
  targetLabel.textContent = subject?.name ?? 'No target selected';
  targetLabel.style.setProperty('--target-tone', subject ? dispositionColors[disposition] : '');
  targetDisposition.textContent =
    fighter && fighter.hp <= 0
      ? 'Fallen ally'
      : !subject
        ? ''
        : disposition === 'neutral' && fighter?.provoked.has(player.id)
          ? 'Neutral · Provoked'
          : disposition === 'friendly'
            ? 'Friendly'
            : disposition === 'neutral'
              ? 'Neutral'
              : 'Hostile';
  const burns = fighter?.weaponBurns.get(player)?.stacks;
  if (burns) targetDisposition.textContent += ' · Burn ×' + burns;
  if (fighter && fighter.hexUntil > match.time) targetDisposition.textContent += ' · Hexed';
  targetPortrait.hidden = targetMeters.hidden = !subject;
  if (subject && portraitFor !== subject) {
    portraitFor = subject;
    targetPortrait.style.setProperty('--target-tone', dispositionColors[disposition]);
    drawTargetPortrait(targetPortrait, subject, disposition);
  }
  const hp = Math.ceil(fighter?.hp ?? 0);
  const maxHp = Math.ceil(fighter?.maxHp ?? 1);
  paintBar(
    get('target-hp-fill'),
    hp,
    maxHp,
    get('target-health'),
    fighter ? hp + ' / ' + maxHp + ' HP' : 'Noncombatant',
  );
  const level = fighter?.kind === 'hero' ? fighter.progress : null;
  const xp = level ? level.xp : fighter && !match.practice ? defeatRewards(fighter).xp : 0;
  const maxXp = level && level.level < MAX_LEVEL ? xpNeeded(level.level) : Math.max(1, xp);
  paintBar(
    get('target-xp-fill'),
    xp,
    maxXp,
    get('target-experience'),
    level
      ? level.level === MAX_LEVEL
        ? 'Max level'
        : 'Level ' + level.level + ' · ' + xp + ' / ' + maxXp + ' XP'
      : xp
        ? xp + ' XP reward'
        : 'No XP',
  );
  const attackable = fighter !== null && match.canAttack(player, fighter);
  attackButton.hidden = !attackable;
  attackButton.disabled = mode !== 'running' || !attackable;
  attackButton.setAttribute('aria-pressed', String(match.autoAttacking));
  attackButton.textContent = !match.autoAttacking
    ? 'Auto-attack'
    : fighter && distance(player, fighter) > AUTO_ATTACK_RANGE
      ? 'Stop attacking · Out of range'
      : 'Stop attacking';
}

function setSceneTarget(subject: SceneTarget | null, resetCycle = true) {
  if (resetCycle) targetCycleOrigin = null;
  if (subject !== selectedTarget()) feedbackUntil = 0;
  const fighter = subject && isCombatant(subject) ? subject : null;
  selectedLandmark = subject && !isCombatant(subject) ? subject : null;
  match.selectTarget(fighter);
  field.draw(match, selectedLandmark);
  refresh();
}

function cycleTarget(reverse: boolean) {
  const current = selectedTarget();
  const radius = 240;
  if (!targetCycleOrigin || !current || distance(targetCycleOrigin, current) > radius) {
    const point = current ?? player;
    targetCycleOrigin = { x: point.x, y: point.y };
  }
  const origin = targetCycleOrigin;
  const candidates = [
    ...match.fighters.filter(
      (fighter) =>
        fighter !== player &&
        (fighter.hp > 0 ||
          (fighter.kind === 'hero' &&
            fighter.side === player.side &&
            fighter.respawnAt > match.time)),
    ),
    ...campaign.landmarks,
  ]
    .filter((candidate) => distance(candidate, origin) <= radius)
    .sort((one, two) => distance(one, origin) - distance(two, origin));
  if (!candidates.length || (candidates.length === 1 && candidates[0] === current)) return false;
  const currentIndex = current ? candidates.indexOf(current) : -1;
  const index =
    currentIndex === -1
      ? reverse
        ? candidates.length - 1
        : 0
      : (currentIndex + (reverse ? -1 : 1) + candidates.length) % candidates.length;
  setSceneTarget(candidates[index], false);
  return true;
}

function toggleAutoAttack() {
  if (mode !== 'running') return;
  if (!match.toggleAutoAttack()) {
    ui.feedback.textContent = selectedTarget()
      ? 'That target cannot be attacked.'
      : 'Left-click a target first.';
    feedbackUntil = match.time + 2.5;
  } else {
    feedbackUntil = 0;
  }
  refresh();
}

function refreshRegion() {
  const siege = match.region === 'skirmish';
  get('area-mode').textContent = siege
    ? 'SKIRMISH INSTANCE'
    : match.practice
      ? 'PRACTICE'
      : 'OPEN WORLD';
  get('area-name').textContent = siege
    ? 'Siege of the Old Causeway'
    : match.practice
      ? 'Training Yard'
      : 'Riftwood Frontier';
  get('area-description').textContent = siege
    ? 'Break all three enemy towers in one lane, then hold the enemy base to win.'
    : match.practice
      ? 'Use your new abilities on practice targets. Leaving restores your original hero.'
      : 'Explore the frontier, train near Rowan, or enter a skirmish at the Causeway Gate.';
  get('world-head').hidden = siege;
  get('siege-head').hidden = !siege;
  get('quest-panel').hidden = siege || match.practice;
  get('siege-panel').hidden = !siege;
  get('party').hidden = !siege;
  get('shop-panel').hidden = !siege;
  get('leave-training').hidden = !match.practice;
  get('leave-siege').hidden = !siege || mode === 'results';
  redrawTarget();
  const nearby = selectedLandmark ?? campaign.nearbyLandmark();
  const interactButton = button('interact');
  interactButton.hidden = siege || !nearby;
  interactButton.disabled =
    !nearby || distance(player, nearby) > INTERACT_RANGE || player.hp <= 0 || mode !== 'running';
  interactButton.textContent = !nearby
    ? 'Interact'
    : nearby.kind === 'portal'
      ? 'Enter Skirmish · F'
      : nearby.kind === 'quest'
        ? 'Talk to Rowan · F'
        : nearby.kind === 'training'
          ? 'Training Yard · F'
          : 'Inspect · F';
  if (siege) {
    laneRows.forEach(({ our, their }, index) => {
      our.textContent = match.towersLeft('ember', index) + '/3';
      their.textContent = match.towersLeft('ash', index) + '/3';
    });
    const status = get('capture-message');
    status.textContent =
      match.capture.ash > 0
        ? 'Capturing the Ash base · ' +
          Math.min(100, Math.floor((100 * match.capture.ash) / CAPTURE_SECONDS)) +
          '%'
        : match.capture.ember > 0
          ? 'Enemy capturing your base · ' +
            Math.min(100, Math.floor((100 * match.capture.ember) / CAPTURE_SECONDS)) +
            '%'
          : match.baseExposed('ash')
            ? 'Enemy base exposed. Clear its defenders and hold the circle for 5 seconds.'
            : match.baseExposed('ember')
              ? 'Your base is exposed. Keep an ally inside the circle to contest it.'
              : 'Destroy all 3 towers in the same enemy lane to expose the Ash base.';
  } else {
    campaign.quests.forEach((quest, index) => {
      questRows[index].textContent =
        quest.stage === 'available'
          ? 'Available from Rowan'
          : quest.stage === 'ready'
            ? 'Return to Rowan'
            : quest.stage === 'complete'
              ? 'Complete'
              : quest.count + ' / ' + quest.goal;
    });
  }
}

function refresh() {
  refreshRegion();
  refreshParty();
  refreshShop();
  ui.clock.textContent = clock(match.time);
  ui.emberScore.textContent = numeric.format(match.score.ember);
  ui.ashScore.textContent = numeric.format(match.score.ash);
  ui.gold.textContent = numeric.format(player.gold);
  ui.relics.textContent = numeric.format(player.relics);
  const isMax = progress.level === MAX_LEVEL;
  ui.level.textContent = isMax ? `MAX LEVEL · ${MAX_LEVEL}` : `LEVEL ${progress.level}`;
  const role = classStats(player.classId, progress.level, player.damageFocus);
  const roleNote =
    player.classId === 'tank'
      ? ' · ' + Math.round(role.mitigation * 100) + '% mitigation'
      : player.classId === 'warden'
        ? ' · ' + Math.round(role.spellCrit * 100) + '% spell crit'
        : '';
  get('class-stat').textContent = role.value + ' ' + role.primary + roleNote;
  const hp = Math.ceil(player.hp);
  const maxHp = Math.ceil(player.maxHp);
  paintBar(ui.hp, hp, maxHp, ui.hpText, `${numeric.format(hp)} / ${numeric.format(maxHp)}`);
  const needed = isMax ? 1 : xpNeeded(progress.level);
  paintBar(
    ui.xp,
    isMax ? 1 : progress.xp,
    needed,
    ui.xpText,
    isMax ? 'MAX LEVEL' : `${progress.xp} / ${needed} XP`,
  );
  skills.forEach(({ skill, cooldown }, index) => {
    const ability = effectiveAbility(progress, player.classId, index);
    skill.title = `${ability.name} (${ability.key})
${abilityHint(ability)}
${ability.cooldown}s cooldown`;
    const seconds = Math.max(0, player.cooldown[index] - match.time);
    const casting = match.windup?.slot === index;
    cooldown.textContent = casting ? 'Casting' : seconds > 0 ? Math.ceil(seconds).toString() : '';
    skill.classList.toggle('casting', casting);
    skill.disabled = mode !== 'running' || player.hp <= 0 || seconds > 0.25;
  });
  ui.feedback.hidden = match.time >= feedbackUntil || player.hp <= 0 || mode !== 'running';
  const fallen = player.fallen;
  const dead = player.hp <= 0 && fallen;
  ui.deathScreen.hidden = !dead || mode !== 'running';
  if (dead) {
    ui.deathKind.textContent = fallen.teamfight ? 'TEAMFIGHT DEATH' : 'ISOLATED DEATH';
    ui.deathHeading.textContent = fallen.credit ? 'Your sacrifice counted' : 'You fell';
    ui.deathInfo.textContent = fallen.credit
      ? `+${fallen.credit} shared XP. Your gold and relics are safe.`
      : fallen.teamfight
        ? 'Allies can still finish enemies you damaged for shared XP. Your valuables are safe.'
        : 'Your valuables and XP are safe. Regroup with your allies when you return.';
    ui.respawnTimer.textContent = `Respawn in ${Math.max(1, Math.ceil(player.respawnAt - match.time))}s`;
  }
  refreshTalents();
}

function useSignals(signals: Signal[]) {
  campaign.receive(signals);
  for (const event of signals) {
    switch (event.type) {
      case 'kill':
        announce(
          event.target?.name +
            ' defeated. +' +
            event.amount +
            ' XP, +' +
            event.gold +
            ' gold' +
            (event.relics ? ', +1 relic.' : '.'),
          'good',
        );
        break;
      case 'assist':
        announce(
          'Assisted ' +
            event.actor?.name +
            ' against ' +
            event.target?.name +
            '. +' +
            event.amount +
            ' XP.',
          'good',
        );
        break;
      case 'death':
        announce(
          event.teamfight
            ? 'Fell in a teamfight. Allies can finish your targets.'
            : 'Fell while isolated or fighting wild creatures. Longer respawn.',
          'bad',
        );
        break;
      case 'credit':
        announce(
          event.actor?.name +
            ' finished ' +
            event.target?.name +
            '. Sacrifice credit: +' +
            event.amount +
            ' XP.',
          'special',
        );
        break;
      case 'level':
        announce(
          event.amount === MAX_LEVEL
            ? 'Max level reached. Your build is at full level power.'
            : `Reached level ${event.amount}. Spend a talent point.`,
          'special',
        );
        break;
      case 'upgrade':
        announce(
          `${talents[event.choice!].name} upgraded to rank ${progress.ranks[event.choice!]}.`,
          'special',
        );
        break;
      case 'tower':
        announce(
          (event.target?.side === 'ash' ? 'Enemy ' : 'Allied ') + event.target?.name + ' fell.',
          'special',
        );
        break;
      case 'victory': {
        const win = event.winner === 'ember';
        get('result-title').textContent = win ? 'Causeway captured' : 'The Guard fell';
        get('result-reward').textContent = win
          ? '+' +
            SIEGE_REWARD.gold +
            ' gold, +' +
            SIEGE_REWARD.xp +
            ' XP, +' +
            SIEGE_REWARD.relics +
            ' relics, and ' +
            SIEGE_REWARD.item +
            '.'
          : 'Ash Covenant captured your base. Return to the frontier with your earned loot and experience.';
        setMode('results');
        break;
      }
      case 'resurrect':
        announce(
          (event.actor === player ? 'You' : event.actor?.name) +
            ' raised ' +
            (event.target === player ? 'you' : event.target?.name) +
            ' with Last Light.',
          'special',
        );
        break;
      case 'healed':
        announce(`${event.actor?.name} restored ${event.amount} of your health.`, 'good');
        break;
      case 'respawn':
        announce(
          match.region === 'frontier'
            ? 'Returned to the frontier outpost.'
            : 'Returned at the Ember Guard base.',
        );
        break;
      case 'hint':
        ui.feedback.textContent =
          event.hint === 'range'
            ? 'Target is out of range.'
            : event.hint === 'heal-range'
              ? 'Select a living ally in healing range.'
              : event.hint === 'fallen-ally'
                ? 'Last Light requires a fallen ally in range.'
                : event.hint === 'health-cost'
                  ? 'You need more health to cast that.'
                  : event.hint === 'friendly'
                    ? 'Friendly targets cannot be attacked.'
                    : 'Click an enemy or a neutral creature to select it.';
        feedbackUntil = match.time + 2.2;
        break;
    }
  }
}

function setMode(next: typeof mode) {
  mode = next;
  keys.clear();
  match.clearCommands();
  ui.startScreen.hidden = mode !== 'ready';
  ui.pauseScreen.hidden = mode !== 'paused';
  get('result-screen').hidden = mode !== 'results';
  ui.pause.disabled = mode === 'ready' || mode === 'results';
  ui.pause.textContent = mode === 'paused' ? 'Resume' : 'Pause';
  ui.status.textContent =
    mode === 'ready'
      ? 'Choose your class'
      : mode === 'paused'
        ? 'Paused'
        : mode === 'results'
          ? 'Skirmish complete'
          : match.region === 'frontier'
            ? match.practice
              ? 'Practicing'
              : 'Exploring'
            : 'Skirmish live';
  refresh();
}

function cast(index: number) {
  if (mode !== 'running') return;
  match.commandCast(index);
  useSignals(match.signals.splice(0));
  refresh();
}

function moveKeys() {
  match.moving.x =
    Number(keys.has('ArrowRight') || keys.has('d')) -
    Number(keys.has('ArrowLeft') || keys.has('a'));
  match.moving.y =
    Number(keys.has('ArrowUp') || keys.has('w')) - Number(keys.has('ArrowDown') || keys.has('s'));
}

function switchRegion() {
  match = campaign.world;
  selectedLandmark = null;
  targetCycleOrigin = null;
  stepBudget = 0;
  lastUi = lastPaint = -1;
  setMode('running');
  showControlledHero();
  field.canvas.focus({ preventScroll: true });
}

function interact() {
  if (mode !== 'running' || match.region !== 'frontier') return;
  const message = campaign.interact(selectedLandmark ?? undefined);
  if (campaign.world !== match) switchRegion();
  announce(message, 'special');
  ui.feedback.textContent = message;
  feedbackUntil = match.time + 3.4;
  useSignals(match.signals.splice(0));
  refresh();
}

function leave() {
  if (!campaign.leave()) return;
  switchRegion();
  announce('Returned to Riftwood Frontier.', 'special');
}

button('start').addEventListener('click', () => {
  setMode('running');
  field.canvas.focus({ preventScroll: true });
  announce('Welcome to Riftwood. Talk to Marshal Rowan for your first quests.');
});
ui.pause.addEventListener('click', () => setMode(mode === 'running' ? 'paused' : 'running'));
button('resume').addEventListener('click', () => {
  setMode('running');
  field.canvas.focus({ preventScroll: true });
});
button('interact').addEventListener('click', interact);
attackButton.addEventListener('click', toggleAutoAttack);
button('leave-siege').addEventListener('click', leave);
button('leave-training').addEventListener('click', leave);
button('return-frontier').addEventListener('click', leave);
field.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
field.canvas.addEventListener('pointerdown', (event) => {
  if (mode !== 'running') return;
  if (event.button === 2) {
    event.preventDefault();
    field.canvas.focus({ preventScroll: true });
    const hit = field.pick(event);
    const point = field.groundAt(event);
    keys.clear();
    moveKeys();
    if (hit && isCombatant(hit) && match.canAttack(player, hit)) {
      setSceneTarget(hit);
      match.engage(hit);
    } else if (point) {
      match.walkTo(point);
    }
    refresh();
    return;
  }
  if (event.button !== 0) return;
  field.canvas.focus({ preventScroll: true });
  setSceneTarget(field.pick(event));
});
document.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (key === 'Escape' && (mode === 'running' || mode === 'paused') && !event.repeat) {
    setMode(mode === 'running' ? 'paused' : 'running');
    return;
  }
  if (mode !== 'running') return;
  if (key === 'Tab' && document.activeElement === field.canvas) {
    if (!event.repeat && cycleTarget(event.shiftKey)) event.preventDefault();
    return;
  }
  if ((key === '[' || key === ']') && match.region === 'skirmish' && !event.repeat) {
    if (match.cycleHero(key === '[')) {
      keys.clear();
      showControlledHero();
    }
    return;
  }
  if (directions.has(key)) {
    event.preventDefault();
    keys.add(key);
    moveKeys();
  }
  if (key === 'f' && !event.repeat) interact();
  const index = skillKeys.indexOf(key);
  if (index >= 0 && !event.repeat) cast(index);
  const itemSlot = itemShop.findIndex((item) => 'key' in item && item.key === key);
  if (itemSlot >= 0 && !event.repeat) activateItem(itemSlot);
});
document.addEventListener('keyup', (event) => {
  keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
  moveKeys();
});
window.addEventListener('blur', () => {
  keys.clear();
  moveKeys();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'running') setMode('paused');
});

let lastFrame = 0;
let stepBudget = 0;
let lastUi = -1;
let lastPaint = -1;
function frame(now: number) {
  if (mode === 'running' && lastFrame) {
    stepBudget += Math.min(0.18, (now - lastFrame) / 1000);
    while (stepBudget >= STEP) {
      match.tick();
      stepBudget -= STEP;
    }
    useSignals(match.signals.splice(0));
  }
  if (match.time - lastUi > 0.095) {
    refresh();
    lastUi = match.time;
  }
  if (lastPaint !== match.time) {
    field.draw(match, selectedLandmark);
    lastPaint = match.time;
  }
  lastFrame = now;
  requestAnimationFrame(frame);
}
announce('Speak with Rowan at the Riftwood outpost.');
showClass(player.classId);
requestAnimationFrame(frame);
