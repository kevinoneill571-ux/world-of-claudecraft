import type { Point } from './maps.ts';
import type { Effect } from './match.ts';

interface ArtPoint extends Point {
  depth: number;
}

type Project = (point: Point, z?: number) => ArtPoint | null;
type Ghost = (point: Point) => void;

const GOLDEN_ANGLE = 2.399963;
const FX_LENGTH = 600;
const TAU = Math.PI * 2;

export function drawCombatArt(
  ctx: CanvasRenderingContext2D,
  effect: Effect,
  now: number,
  project: Project,
  ghost: Ghost,
) {
  const elapsed = now - (effect.start ?? now);
  const fraction = Math.min(1, Math.max(0, elapsed / (effect.end - (effect.start ?? now - 1))));
  ctx.save();
  switch (effect.type) {
    case 'cinder':
      flames(ctx, effect, fraction, project);
      break;
    case 'ashfall':
    case 'firebreak':
      burningGround(ctx, effect, elapsed, fraction, project);
      break;
    case 'shadow-bolt':
      shadowMissile(ctx, effect, fraction, project);
      break;
    case 'shadow-field':
      umbralField(ctx, effect, fraction, project);
      break;
    case 'rift':
      riftTrail(ctx, effect, fraction, project, ghost);
      break;
    case 'growth':
      wildGarden(ctx, effect, elapsed, fraction, project);
      break;
    case 'swing': {
      const at = project(effect, 22);
      if (at) {
        const radius = Math.max(8, Math.min(34, (15 * FX_LENGTH) / at.depth));
        ctx.globalAlpha = 1 - fraction;
        ctx.strokeStyle = '#fff1c8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(at.x, at.y, radius, radius * 0.38, -0.55, -1.05, -1.05 + 2.7 * fraction);
        ctx.stroke();
      }
      break;
    }
    default:
      ctx.restore();
      return false;
  }
  ctx.restore();
  return true;
}

function between(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function around(center: Point, radius: number, angle: number): Point {
  return { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius };
}

function spot(
  ctx: CanvasRenderingContext2D,
  point: ArtPoint,
  radius: number,
  core: string,
  edge: string,
) {
  const glow = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius);
  glow.addColorStop(0, core);
  glow.addColorStop(1, edge);
  ctx.fillStyle = glow;
  ctx.fillRect(point.x - radius, point.y - radius, radius * 2, radius * 2);
}

function segment(ctx: CanvasRenderingContext2D, first: ArtPoint | null, second: ArtPoint | null) {
  if (!first || !second || first.depth < 27 || second.depth < 27) return;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  ctx.lineTo(second.x, second.y);
  ctx.stroke();
}

function flames(ctx: CanvasRenderingContext2D, effect: Effect, t: number, project: Project) {
  const origin = effect.origin;
  if (!origin) return;
  ctx.globalCompositeOperation = 'screen';
  for (let spark = 0; spark < 7; spark++) {
    const travel = t * 1.6 - spark * 0.074;
    if (travel < 0 || travel > 1) continue;
    const place = between(origin, effect, travel);
    const drift = around(place, Math.sin(Math.PI * travel) * (spark % 3) * 5, spark * GOLDEN_ANGLE);
    const height = 29 + 47 * Math.sin(Math.PI * travel) + (spark % 3) * 4;
    const point = project(drift, height);
    if (!point || point.depth < 30) continue;
    const size = Math.min(24, Math.max(3, ((10 - spark * 0.75) * FX_LENGTH) / point.depth));
    ctx.globalAlpha = 0.95 - spark * 0.065;
    spot(ctx, point, size * 1.8, '#ff8c32a0', '#ff4b1300');
    const next = project(between(origin, effect, Math.max(0, travel - 0.068)), height - 2);
    ctx.lineWidth = size * 0.68;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#fa743f';
    segment(ctx, next, point);
    ctx.fillStyle = spark % 2 ? '#ffe9ac' : '#ffbb66';
    ctx.beginPath();
    ctx.arc(point.x, point.y, size * 0.46, 0, TAU);
    ctx.fill();
  }
  if (t > 0.6) {
    const impact = project(effect, 24);
    ctx.globalAlpha = Math.min(1, (t - 0.6) * 12) * (1 - t) * 3.2;
    if (impact) spot(ctx, impact, Math.min(65, 9200 / impact.depth), '#ffba6edd', '#ff3b0400');
  }
}

function burningGround(
  ctx: CanvasRenderingContext2D,
  effect: Effect,
  elapsed: number,
  t: number,
  project: Project,
) {
  const radius = effect.radius ?? 82;
  const power = Math.min(1, t * 13) * (1 - t ** 2);
  ctx.globalCompositeOperation = 'screen';
  const center = project(effect, 3);
  if (center && center.depth >= 26) {
    const size = Math.min(360, (radius * FX_LENGTH) / center.depth);
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.scale(1, 0.33);
    ctx.globalAlpha = power * 0.82;
    spot(ctx, { x: 0, y: 0, depth: center.depth }, size, '#ff5d1055', '#a23a0000');
    ctx.restore();
  }
  for (let fissure = 0; fissure < 22; fissure++) {
    const angle = (fissure * TAU) / 22;
    const endRadius = radius * (0.68 + 0.25 * Math.abs(Math.cos(fissure * GOLDEN_ANGLE)));
    const innerRadius = endRadius * (0.22 + 0.52 * ((fissure % 3) / 2));
    ctx.globalAlpha = power * (0.64 + 0.3 * Math.sin(elapsed * 11 + fissure));
    const start = project(around(effect, innerRadius, angle), 1.8);
    const bend = project(around(effect, (endRadius + innerRadius) / 2, angle + 0.13), 2.0);
    const edge = project(around(effect, endRadius, angle - 0.025), 1.8);
    ctx.strokeStyle = '#f05424';
    ctx.lineWidth = 5;
    segment(ctx, start, bend);
    segment(ctx, bend, edge);
    ctx.strokeStyle = '#ffc075';
    ctx.lineWidth = 1.35;
    segment(ctx, start, bend);
    segment(ctx, bend, edge);
    const rise = (elapsed * (0.6 + (fissure % 4) * 0.12) + fissure * 0.37) % 1;
    const ember = project(
      around(effect, (innerRadius + endRadius) * 0.5, angle + rise * 0.22),
      4 + 27 * rise,
    );
    if (ember && ember.depth >= 27) {
      ctx.globalAlpha = power * (1 - rise);
      spot(ctx, ember, Math.min(12, Math.max(3, 880 / ember.depth)), '#ffb678d9', '#f7541000');
    }
  }
}

function riftTrail(
  ctx: CanvasRenderingContext2D,
  effect: Effect,
  t: number,
  project: Project,
  ghost: Ghost,
) {
  const origin = effect.origin;
  if (!origin) return;
  const dx = effect.x - origin.x,
    dy = effect.y - origin.y;
  const span = Math.hypot(dx, dy) || 1;
  const locations = [0.33, 0.51, 0.67, 0.84, 0.95].map((fraction) =>
    between(origin, effect, fraction),
  );
  ctx.globalCompositeOperation = 'screen';
  for (const [index, point] of locations.entries()) {
    const spill = (index % 2 ? 1 : -1) * (6 + 2.5 * index);
    const afterimage = { x: point.x + (dy * spill) / span, y: point.y - (dx * spill) / span };
    const echo = project(afterimage, 20);
    if (!echo || echo.depth < 43) continue;
    ctx.globalAlpha = (1 - t) ** 1.3 * (0.28 + index * 0.051);
    ghost(afterimage);
    spot(ctx, echo, Math.min(68, 4800 / echo.depth), '#50a7ffc0', '#2f5bd300');
  }
  ctx.globalAlpha = (1 - t) * 0.73;
  ctx.strokeStyle = '#79caff';
  ctx.lineWidth = 3;
  for (let index = 1; index < locations.length; index++) {
    segment(ctx, project(locations[index - 1], 7), project(locations[index], 7));
  }
}

function wildGarden(
  ctx: CanvasRenderingContext2D,
  effect: Effect,
  elapsed: number,
  t: number,
  project: Project,
) {
  const radius = effect.radius ?? 180;
  const fade = Math.min(1, (1 - t) * 4);
  ctx.globalCompositeOperation = 'screen';
  for (let plume = 0; plume < 10; plume++) {
    const place = around(effect, radius * (0.18 + (plume % 4) * 0.18), plume * GOLDEN_ANGLE);
    const mist = project(place, 15 + 14 * Math.sin(elapsed * 1.3 + plume));
    if (!mist || mist.depth < 28) continue;
    const breadth = Math.min(168, Math.max(12, 9450 / mist.depth));
    ctx.globalAlpha = fade * Math.min(0.54, t * 2.0);
    spot(ctx, mist, breadth, '#72e4a195', '#49bb7100');
  }
  ctx.globalCompositeOperation = 'source-over';
  for (let index = 0; index < 22; index++) {
    const angle = index * GOLDEN_ANGLE;
    const place = around(effect, radius * (0.19 + 0.71 * Math.sqrt((index + 0.8) / 22)), angle);
    const growth = Math.min(1, Math.max(0, elapsed * 2.7 - (index % 7) * 0.19));
    if (!growth) continue;
    const foot = project(place, 1.8);
    const stem = project(around(place, 2.7 * growth, angle), (15 + (index % 3) * 3) * growth);
    if (!foot || !stem || stem.depth < 29) continue;
    const scale = Math.min(4, FX_LENGTH / stem.depth);
    ctx.globalAlpha = fade * Math.min(1, growth * 2);
    ctx.lineWidth = Math.max(1.3, 1.4 * scale);
    ctx.strokeStyle = index % 3 === 0 ? '#d9e6ac' : '#86d692';
    segment(ctx, foot, stem);
    if (index % 3 === 0) {
      ctx.fillStyle = index % 2 ? '#b7e5a3' : '#e6d694';
      ctx.beginPath();
      ctx.ellipse(stem.x, stem.y, 5.5 * scale * growth, 2.8 * scale * growth, -0.1, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff4cb';
      ctx.fillRect(stem.x - scale, stem.y - scale, scale * 1.6, scale);
    } else {
      for (const sign of [-1, 1]) {
        ctx.fillStyle = sign < 0 ? '#8ae2a5' : '#b8ed83';
        ctx.beginPath();
        ctx.ellipse(
          stem.x + 2.6 * scale * sign,
          stem.y + (sign === 1 ? 2 : 4) * scale,
          4.3 * scale * growth,
          1.55 * scale * growth,
          -0.57 * sign,
          0,
          TAU,
        );
        ctx.fill();
      }
    }
  }
}

function shadowMissile(ctx: CanvasRenderingContext2D, effect: Effect, t: number, project: Project) {
  if (!effect.origin) return;
  for (let bead = 6; bead >= 0; bead--) {
    const travel = Math.max(0, t - bead * 0.058);
    const point = project(
      between(effect.origin, effect, travel),
      32 + 16 * Math.sin(travel * Math.PI),
    );
    if (!point || point.depth < 25) continue;
    const radius = Math.min(24, (4700 - bead * 470) / point.depth);
    ctx.globalAlpha = 1 - bead * 0.12;
    spot(ctx, point, radius, '#c4a0ffe8', '#7037a400');
    ctx.fillStyle = bead === 0 ? '#241534' : '#7246a5';
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius * 0.44, 0, TAU);
    ctx.fill();
  }
}

function umbralField(ctx: CanvasRenderingContext2D, effect: Effect, t: number, project: Project) {
  const radius = effect.radius ?? 82;
  const center = project(effect, 2);
  if (!center || center.depth < 25) return;
  const width = Math.min(330, (radius * FX_LENGTH) / center.depth);
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.scale(1, 0.33);
  ctx.globalAlpha = 0.92 * (1 - t);
  spot(ctx, { x: 0, y: 0, depth: center.depth }, width, '#191124', '#50257800');
  ctx.restore();
  ctx.globalAlpha = 1 - t;
  for (let arm = 0; arm < 4; arm++) {
    ctx.strokeStyle = arm % 2 ? '#b180f5' : '#766bee';
    ctx.lineWidth = 1.7;
    for (let step = 1; step <= 16; step++) {
      const at = (n: number) =>
        project(around(effect, (n / 16) * radius, (arm * TAU) / 4 + n * 0.16 - t * 5), 3 + n * t);
      segment(ctx, at(step - 1), at(step));
    }
  }
}
