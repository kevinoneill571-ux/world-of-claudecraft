import { Battlefield } from './battlefield.ts';
import {
  CORE_COUNT,
  classTalents,
  type HeroClassId,
  heroClasses,
  ULTIMATE_SLOT,
} from './classes.ts';
import { itemShop } from './items.ts';
import { type Fighter, HEIGHT, Match, type Point, type Signal, STEP, WIDTH } from './match.ts';
import { canUpgrade, MAX_LEVEL, MAX_RANK, modifiers, xpNeeded } from './progression.ts';

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => get<HTMLButtonElement>(id);
const match = new Match();
const field = new Battlefield(get<HTMLCanvasElement>('battlefield'));
let player = match.controlled;
let progress = player.progress;
let talents = classTalents(player.classId);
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
};
const numeric = new Intl.NumberFormat(document.documentElement.lang);
const directions = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const skillKeys = ['q', 'w', 'e', 'r'];
const keys = new Set<string>();
let mode: 'ready' | 'running' | 'paused' = 'ready';
let focusedTalent = -1;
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
    match.train(index);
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
  warden: 'Use Q to ignite a target before W for bonus damage.',
  tank: 'Cast E before W to blunt the attacks you draw. Use R to shield allies when they are in trouble.',
  healer:
    'Stay near your team. W targets the lowest health percentage and R heals the whole group in range.',
};

function showClass(classId: HeroClassId) {
  if (mode !== 'ready' || !match.selectClass(classId)) return;
  const hero = heroClasses[classId];
  get('class-summary').textContent = hero.summary;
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

function showControlledHero() {
  player = match.controlled;
  progress = player.progress;
  const hero = heroClasses[player.classId];
  talents = classTalents(player.classId);
  focusedTalent = -1;
  get('class-name').textContent = hero.name;
  get('class-tip').textContent = classTips[player.classId];
  rows.forEach(({ row, name, icon }, index) => {
    const talent = talents[index];
    row.style.setProperty('--tone', talent.color);
    name.textContent = talent.name;
    icon.textContent = symbols[talent.icon];
  });
  skills.forEach(({ skill, icon }, index) => {
    const ability = hero.abilities[index];
    skill.style.setProperty('--tone', ability.color);
    skill.setAttribute('aria-label', `${ability.name} (${ability.key})`);
    skill.title = `${ability.name} (${ability.key})
${ability.description}
${ability.cooldown}s cooldown`;
    icon.textContent = symbols[ability.icon];
  });
  feedbackUntil = 0;
  ui.detail.textContent = 'Select a talent to see how it works.';
  field.draw(match);
  refresh();
}

function selectHero(hero: Fighter) {
  if (mode !== 'running' || !match.selectHero(hero)) return;
  keys.clear();
  showControlledHero();
}

const partyCards = match.party.map((hero) => {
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
  card.addEventListener('click', () => selectHero(hero));
  get('party').append(card);
  return { hero, card, icon, role, fill };
});

function refreshParty() {
  for (const { hero, card, icon, role, fill } of partyCards) {
    const info = heroClasses[hero.classId];
    card.style.setProperty('--tone', info.color);
    card.disabled = mode !== 'running' || hero.hp <= 0;
    card.setAttribute('aria-pressed', String(match.selection.includes(hero)));
    card.dataset.active = String(hero === player);
    card.setAttribute('aria-label', `${hero.name}, ${info.role}, ${Math.ceil(hero.hp)} health`);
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

function refreshTalents() {
  ui.points.textContent = numeric.format(progress.points);
  ui.points.parentElement?.classList.toggle('available', progress.points > 0);
  rows.forEach(({ row, name, ranks, train }, index) => {
    const last = progress.last === index;
    const available = canUpgrade(progress, index) && mode === 'running';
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
      ? player.classId === 'tank' && focusedTalent === 2
        ? ''
        : 'Each rank adds 24% of base power.'
      : [
          `Current speed bonus: ${numeric.format((stats.speed - 1) * 100)}%.`,
          `Current attack speed bonus: ${numeric.format((1 / stats.interval - 1) * 100)}%.`,
          `Current basic attack bonus: ${numeric.format((stats.damage - 1) * 100)}%.`,
          `Current crit chance: ${numeric.format(stats.crit * 100)}%.`,
        ][focusedTalent - CORE_COUNT];
  const cooldown =
    focusedTalent < CORE_COUNT ? heroClasses[player.classId].abilities[focusedTalent].cooldown : 0;
  ui.detail.textContent =
    talent.description +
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
  }
}

function refresh() {
  refreshParty();
  refreshShop();
  ui.clock.textContent = clock(match.time);
  ui.emberScore.textContent = numeric.format(match.score.ember);
  ui.ashScore.textContent = numeric.format(match.score.ash);
  ui.gold.textContent = numeric.format(player.gold);
  ui.relics.textContent = numeric.format(player.relics);
  const isMax = progress.level === MAX_LEVEL;
  ui.level.textContent = isMax ? `MAX LEVEL · ${MAX_LEVEL}` : `LEVEL ${progress.level}`;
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
    const seconds = Math.max(0, player.cooldown[index] - match.time);
    cooldown.textContent = seconds > 0 ? Math.ceil(seconds).toString() : '';
    skill.disabled = mode !== 'running' || player.hp <= 0 || seconds > 0;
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
      case 'healed':
        announce(`${event.actor?.name} restored ${event.amount} of your health.`, 'good');
        break;
      case 'respawn':
        announce('Returned at the Ember Guard shrine.');
        break;
      case 'hint':
        ui.feedback.textContent =
          event.hint === 'range'
            ? 'Target is out of range.'
            : 'Move into range of an enemy or select one on the map.';
        feedbackUntil = match.time + 2.2;
        break;
    }
  }
}

function setMode(next: typeof mode) {
  mode = next;
  keys.clear();
  match.moving.x = match.moving.y = 0;
  ui.startScreen.hidden = mode !== 'ready';
  ui.pauseScreen.hidden = mode !== 'paused';
  if (mode !== 'running') cancelDrag();
  ui.pause.disabled = mode === 'ready';
  ui.pause.textContent = mode === 'paused' ? 'Resume' : 'Pause';
  ui.status.textContent =
    mode === 'ready' ? 'Skirmish ready' : mode === 'paused' ? 'Paused' : 'Skirmish live';
  refresh();
}

function cast(index: number) {
  if (mode === 'running') match.cast(index);
  useSignals(match.signals.splice(0));
  refresh();
}

function moveKeys() {
  match.moving.x = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
  match.moving.y = Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp'));
}

button('start').addEventListener('click', () => {
  setMode('running');
  field.canvas.focus({ preventScroll: true });
  announce(`You entered the skirmish as the ${heroClasses[player.classId].name}.`);
});
ui.pause.addEventListener('click', () => setMode(mode === 'running' ? 'paused' : 'running'));
button('resume').addEventListener('click', () => setMode('running'));
const selectionBox = get('selection-box');
let drag: { id: number; start: Point; clientX: number; clientY: number; boxed: boolean } | null =
  null;

function cancelDrag() {
  drag = null;
  selectionBox.hidden = true;
}

function bounds(a: Point, b: Point) {
  return {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    right: Math.max(a.x, b.x),
    bottom: Math.max(a.y, b.y),
  };
}

function showDrag(point: Point) {
  if (!drag) return;
  const box = bounds(drag.start, point);
  selectionBox.style.left = `${(100 * box.left) / WIDTH}%`;
  selectionBox.style.top = `${(100 * box.top) / HEIGHT}%`;
  selectionBox.style.width = `${(100 * (box.right - box.left)) / WIDTH}%`;
  selectionBox.style.height = `${(100 * (box.bottom - box.top)) / HEIGHT}%`;
  selectionBox.hidden = false;
}

field.canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || mode !== 'running' || drag) return;
  const start = field.point(event);
  drag = {
    id: event.pointerId,
    start,
    clientX: event.clientX,
    clientY: event.clientY,
    boxed: false,
  };
  field.canvas.focus({ preventScroll: true });
  field.canvas.setPointerCapture(event.pointerId);
});
field.canvas.addEventListener('pointermove', (event) => {
  const point = field.point(event);
  if (drag?.id === event.pointerId) {
    drag.boxed ||= Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) >= 6;
    if (drag.boxed) showDrag(point);
    return;
  }
  match.aim = point;
});
field.canvas.addEventListener('pointerup', (event) => {
  if (!drag || drag.id !== event.pointerId || mode !== 'running') return;
  const point = field.point(event);
  const { start, boxed } = drag;
  cancelDrag();
  if (boxed) {
    const { left, top, right, bottom } = bounds(start, point);
    const heroes = match.party.filter(
      (hero) => hero.x >= left && hero.x <= right && hero.y - 12 >= top && hero.y - 12 <= bottom,
    );
    if (match.selectGroup(heroes)) {
      keys.clear();
      moveKeys();
      showControlledHero();
    }
    return;
  }
  const fighter = field.fighterAt(match, point);
  if (fighter && match.party.includes(fighter)) {
    selectHero(fighter);
    return;
  }
  match.aim = point;
  match.playerOrder(point, fighter && match.hostile(player, fighter) ? fighter : null);
});
field.canvas.addEventListener('pointercancel', cancelDrag);
field.canvas.addEventListener('lostpointercapture', cancelDrag);
document.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (key === 'Escape' && mode !== 'ready' && !event.repeat) {
    setMode(mode === 'running' ? 'paused' : 'running');
    return;
  }
  if (mode !== 'running') return;
  if (
    key === 'Tab' &&
    document.activeElement === field.canvas &&
    (match.selection.filter((hero) => hero.hp > 0).length > 1 ||
      (player.hp <= 0 && match.selection.some((hero) => hero.hp > 0)))
  ) {
    event.preventDefault();
    if (!event.repeat && match.cycleHero(event.shiftKey)) {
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
    field.draw(match);
    lastPaint = match.time;
  }
  lastFrame = now;
  requestAnimationFrame(frame);
}
get('goal-level').textContent = numeric.format(MAX_LEVEL);
announce('Your allies are ready. The Causeway is contested.');
showClass(player.classId);
requestAnimationFrame(frame);
