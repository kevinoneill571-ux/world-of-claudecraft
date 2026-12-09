import { fbm2, Rng } from '../src/sim/rng.ts';
import { drawCombatArt } from './combat-art.ts';
import { pointOnGround } from './combat-input.ts';
import {
  CAPTURE_RADIUS,
  distance,
  FRONTIER_LANDMARKS,
  FRONTIER_START,
  FRONTIER_TRAILS,
  JUNGLE_CAMPS,
  type Landmark,
  type Point,
  type Region,
  routeDistance,
  SIEGE_LANES,
  TEAM_BASES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './maps.ts';
import { dispositionOf, type Effect, type Fighter, type Match } from './match.ts';
import { dispositionColors } from './target-portrait.ts';

const VIEW_WIDTH = 1120;
const VIEW_HEIGHT = 630;
const FOCAL = 600;
const NEAR = 20;
const TILE = 60;
const PITCH = 0.31;
const colors = { ember: '#89dbb0', ash: '#f48d79', wild: '#e2bf84' };
const effects = {
  hit: '#f7e5c6',
  crit: '#ffbd66',
  bolt: '#f9ba6b',
  burst: '#ffb45c',
  step: '#9acfea',
  ward: '#9be2b8',
  fall: '#f08675',
  heal: '#a1fac8',
  absorb: '#f5d783',
  cinder: '#ff9b55',
  ashfall: '#ff883a',
  firebreak: '#ff9347',
  rift: '#81baff',
  growth: '#a5ed9b',
  swing: '#fff0c4',
  'shadow-bolt': '#caa9ff',
  'shadow-field': '#b084f0',
  radiance: '#ffd1ac',
};

interface Vec3 extends Point {
  z: number;
}
interface ScreenVertex extends Point {
  depth: number;
}
interface ViewPoint {
  cameraX: number;
  cameraY: number;
  depth: number;
}
interface Pick {
  x: number;
  top: number;
  bottom: number;
  width: number;
  target: Fighter | Landmark;
}
interface Prop extends Point {
  kind: 'pine' | 'rock' | 'house';
  size: number;
  tint: number;
}
type Color = readonly [number, number, number];

export class Battlefield {
  private ctx: CanvasRenderingContext2D;
  private map: CanvasRenderingContext2D;
  private eye = { x: 0, y: 0, z: 82 };
  private sine = 0;
  private cosine = 1;
  private picks: Pick[] = [];
  private region: Region | undefined;
  private props: Prop[] = [];
  private tiles: { x: number; y: number; color: Color }[] = [];

  readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, minimap: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.map = minimap.getContext('2d')!;
    canvas.width = VIEW_WIDTH * 2;
    canvas.height = VIEW_HEIGHT * 2;
  }

  draw(world: Match, selected: Landmark | null) {
    if (world.region !== this.region) this.prepare(world.region);
    const hero = world.controlled;
    const heading = world.cameraHeading ?? hero.heading;
    this.sine = Math.sin(heading);
    this.cosine = Math.cos(heading);
    this.eye.x = hero.x - this.sine * 118;
    this.eye.y = hero.y + this.cosine * 118;
    this.picks = [];

    const ctx = this.ctx;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    this.sky(heading);
    this.ground(world.region);

    const visible: { depth: number; paint: () => void }[] = [];
    const place = (point: Point, paint: () => void) => {
      const foot = this.transform({ ...point, z: 0 });
      if (foot.depth > 35 && foot.depth < 1530 && Math.abs(foot.cameraX) < foot.depth * 1.32 + 90) {
        visible.push({ depth: foot.depth, paint });
      }
    };
    for (const prop of this.props) {
      if (world.practice && distance(prop, hero.home) < 220) continue;
      const dx = prop.x - this.eye.x,
        dy = prop.y - this.eye.y;
      const ahead = dx * this.sine - dy * this.cosine;
      const beside = Math.abs(dx * this.cosine + dy * this.sine);
      if (ahead < 148 && beside < prop.size + 32) continue;
      place(prop, () => this.prop(prop));
    }
    if (world.region === 'frontier' && !world.practice) {
      for (const landmark of FRONTIER_LANDMARKS)
        place(landmark, () => this.landmark(landmark, selected === landmark, world.time));
    } else if (world.region === 'skirmish') {
      for (const { shop } of SIEGE_LANES) place(shop, () => this.shop(shop));
      for (const team of ['ember', 'ash'] as const) {
        const base = TEAM_BASES[team];
        place(base, () =>
          this.base(base, colors[team], world.baseExposed(team), world.capture[team]),
        );
      }
    }
    for (const fighter of world.fighters) {
      if (fighter.hp > 0 || fighter.kind === 'tower') {
        place(fighter, () => this.fighter(fighter, world));
      } else if (
        fighter.kind === 'hero' &&
        fighter.side === world.controlled.side &&
        fighter !== world.controlled &&
        fighter.respawnAt > world.time
      ) {
        place(fighter, () => this.fallenMarker(fighter, world));
      }
    }
    if (world.destination) this.targetRing(world.destination, 16, '#f3df95');
    if (world.windup) this.targetRing(world.windup.target ?? hero, 65, '#f5bb82');
    visible.sort((a, b) => b.depth - a.depth);
    for (const entry of visible) entry.paint();
    for (const effect of world.effects) this.effect(effect, world.time);
    this.minimap(world);
  }

  private prepare(region: Region) {
    this.region = region;
    this.tiles = [];
    const rng = new Rng(region === 'frontier' ? 6017 : 6903);
    for (let y = -360; y < WORLD_HEIGHT + 360; y += TILE) {
      for (let x = -360; x < WORLD_WIDTH + 360; x += TILE) {
        const hill = fbm2(x / 300, y / 300, 29, 3);
        const grain = rng.range(-3, 3);
        const color: Color =
          region === 'frontier'
            ? [65 + hill * 29 + grain, 80 + hill * 32 + grain, 52 + hill * 18]
            : [58 + hill * 27 + grain, 76 + hill * 27 + grain, 53 + hill * 22];
        this.tiles.push({ x, y, color });
      }
    }
    const roads = region === 'frontier' ? FRONTIER_TRAILS : SIEGE_LANES.map((lane) => lane.path);
    const clearings: readonly Point[] =
      region === 'frontier'
        ? [FRONTIER_START, ...FRONTIER_LANDMARKS.filter((landmark) => landmark.kind !== 'training')]
        : [...Object.values(TEAM_BASES), ...SIEGE_LANES.map((lane) => lane.shop), ...JUNGLE_CAMPS];
    this.props = [];
    for (let i = 0; i < 237; i++) {
      const point = {
        x: rng.range(28, WORLD_WIDTH - 28),
        y: rng.range(30, WORLD_HEIGHT - 28),
      };
      if (
        roads.some((road) => routeDistance(point, road) < 48) ||
        clearings.some((clear) => distance(clear, point) < 86)
      )
        continue;
      this.props.push({
        ...point,
        kind: rng.chance(0.8) ? 'pine' : 'rock',
        size: rng.range(19, 43),
        tint: rng.next(),
      });
    }
    if (region === 'frontier')
      this.props.push(
        { x: 546, y: 821, kind: 'house', size: 38, tint: 0.4 },
        { x: 680, y: 833, kind: 'house', size: 37, tint: 0.4 },
        { x: 517, y: 895, kind: 'house', size: 28, tint: 0.4 },
      );
  }

  private sky(heading: number) {
    const ctx = this.ctx;
    const horizon = VIEW_HEIGHT / 2 - FOCAL * Math.tan(PITCH);
    const gradient = ctx.createLinearGradient(0, 0, 0, horizon + 135);
    gradient.addColorStop(0, '#466675');
    gradient.addColorStop(0.54, '#91a9a0');
    gradient.addColorStop(0.95, '#d7c69b');
    gradient.addColorStop(1, '#b7b09c');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    const sunX = 825 + 205 * Math.sin(heading + 0.8);
    const glow = ctx.createRadialGradient(sunX, 80, 3, sunX, 80, 113);
    glow.addColorStop(0, '#ffe2a4b0');
    glow.addColorStop(1, '#f4cb8700');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 113, 0, 226, 213);
    for (let ridge = 0; ridge < 3; ridge++) {
      ctx.beginPath();
      ctx.moveTo(0, horizon + 18);
      for (let x = 0; x <= VIEW_WIDTH + 25; x += 25) {
        const phase = x / (135 - ridge * 17) + heading * (ridge + 1.2);
        const altitude =
          25 + Math.abs(Math.sin(phase) * Math.cos(phase * 0.61 + ridge)) * (51 - ridge * 10);
        ctx.lineTo(x, horizon + ridge * 10 - altitude);
      }
      ctx.lineTo(VIEW_WIDTH, horizon + 26);
      ctx.closePath();
      ctx.fillStyle = ['#7c8f88', '#6c8277', '#576d60'][ridge];
      ctx.fill();
    }
    ctx.fillStyle = '#777f61';
    ctx.fillRect(0, horizon + 22, VIEW_WIDTH, VIEW_HEIGHT);
  }

  private transform(v: Vec3): ViewPoint {
    const dx = v.x - this.eye.x,
      dy = v.y - this.eye.y,
      dz = v.z - this.eye.z;
    const front = dx * this.sine - dy * this.cosine;
    return {
      cameraX: dx * this.cosine + dy * this.sine,
      cameraY: dz * Math.cos(PITCH) + front * Math.sin(PITCH),
      depth: front * Math.cos(PITCH) - dz * Math.sin(PITCH),
    };
  }

  private flatten(p: ViewPoint): ScreenVertex {
    return {
      x: VIEW_WIDTH / 2 + (p.cameraX * FOCAL) / p.depth,
      y: VIEW_HEIGHT / 2 - (p.cameraY * FOCAL) / p.depth,
      depth: p.depth,
    };
  }

  private project(point: Point, z = 0): ScreenVertex | null {
    const p = this.transform({ ...point, z });
    return p.depth < NEAR ? null : this.flatten(p);
  }

  private polygon(vertices: readonly Vec3[], color: string) {
    const view = vertices.map((vertex) => this.transform(vertex));
    if (view.every((v) => v.depth < NEAR)) return;
    const clipped: ViewPoint[] = [];
    for (let i = 0; i < view.length; i++) {
      const a = view[i],
        b = view[(i + 1) % view.length];
      if (a.depth >= NEAR) clipped.push(a);
      if (a.depth >= NEAR !== b.depth >= NEAR) {
        const t = (NEAR - a.depth) / (b.depth - a.depth);
        clipped.push({
          depth: NEAR,
          cameraX: a.cameraX + (b.cameraX - a.cameraX) * t,
          cameraY: a.cameraY + (b.cameraY - a.cameraY) * t,
        });
      }
    }
    const points = clipped.map((vertex) => this.flatten(vertex));
    if (
      points.every((p) => p.x < 0) ||
      points.every((p) => p.x > VIEW_WIDTH) ||
      points.every((p) => p.y < 0) ||
      points.every((p) => p.y > VIEW_HEIGHT)
    )
      return;
    const ctx = this.ctx;
    ctx.beginPath();
    for (let i = 0; i < points.length; i++) {
      const { x, y } = points[i];
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  private fog(color: Color, depth: number) {
    const t = Math.max(0, Math.min(0.78, (depth - 260) / 1390));
    return `rgb(${color.map((v, i) => Math.round(v + ([159, 164, 145][i] - v) * t)).join(',')})`;
  }

  private ground(region: Region) {
    const ctx = this.ctx;
    const visible = this.tiles
      .map((tile) => ({
        tile,
        depth: this.transform({
          x: tile.x + TILE / 2,
          y: tile.y + TILE / 2,
          z: 0,
        }).depth,
      }))
      .filter(({ depth }) => depth > -45)
      .sort((a, b) => b.depth - a.depth);
    for (const { tile, depth } of visible) {
      const { x, y } = tile,
        edge = TILE + 0.4;
      this.polygon(
        [
          { x, y, z: 0 },
          { x: x + edge, y, z: 0 },
          { x: x + edge, y: y + edge, z: 0 },
          { x, y: y + edge, z: 0 },
        ],
        this.fog(tile.color, depth),
      );
    }
    if (region === 'frontier') {
      this.road(
        [
          { x: 1310, y: 0 },
          { x: 1280, y: 340 },
          { x: 1390, y: 725 },
          { x: 1330, y: 1180 },
        ],
        52,
        [58, 112, 110],
      );
    }
    for (const path of region === 'frontier'
      ? FRONTIER_TRAILS
      : SIEGE_LANES.map((lane) => lane.path)) {
      this.road(path, region === 'frontier' ? 25 : 34, [104, 99, 76]);
      this.road(path, region === 'frontier' ? 19 : 27, [133, 118, 86]);
    }
    const shade = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
    shade.addColorStop(0, '#2d343808');
    shade.addColorStop(0.72, '#18231d00');
    shade.addColorStop(1, '#14221a3b');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  }

  private road(path: readonly Point[], radius: number, color: Color) {
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i],
        leg = distance(a, b),
        tiltX = ((b.y - a.y) / leg) * radius,
        tiltY = ((a.x - b.x) / leg) * radius;
      const cuts = Math.ceil(leg / 58);
      for (let part = 0; part < cuts; part++) {
        const left = part / cuts,
          right = (part + 1.008) / cuts;
        const p = { x: a.x + (b.x - a.x) * left, y: a.y + (b.y - a.y) * left };
        const q = {
          x: a.x + (b.x - a.x) * right,
          y: a.y + (b.y - a.y) * right,
        };
        this.polygon(
          [
            { x: p.x + tiltX, y: p.y + tiltY, z: 0.4 },
            { x: q.x + tiltX, y: q.y + tiltY, z: 0.4 },
            { x: q.x - tiltX, y: q.y - tiltY, z: 0.4 },
            { x: p.x - tiltX, y: p.y - tiltY, z: 0.4 },
          ],
          this.fog(color, this.transform({ ...p, z: 0 }).depth),
        );
      }
      this.disc(a, radius, color, 0.45);
    }
  }

  private disc(point: Point, radius: number, color: Color, z = 0.2) {
    const ring = Array.from({ length: 12 }, (_, i) => {
      const angle = (i * Math.PI) / 6;
      return {
        x: point.x + Math.cos(angle) * radius,
        y: point.y + Math.sin(angle) * radius,
        z,
      };
    });
    this.polygon(ring, this.fog(color, this.transform({ ...point, z }).depth));
  }

  private tier(
    point: Point,
    radius: number,
    lowZ: number,
    topRadius: number,
    highZ: number,
    color: Color,
    sides = 5,
  ) {
    const facets = Array.from({ length: sides }, (_, i) => {
      const a = (Math.PI * 2 * i) / sides + 0.4,
        b = (Math.PI * 2 * (i + 1)) / sides + 0.4;
      const edge = (angle: number, r: number, z: number) => ({
        x: point.x + Math.cos(angle) * r,
        y: point.y + Math.sin(angle) * r,
        z,
      });
      const vertices = [
        edge(a, radius, lowZ),
        edge(b, radius, lowZ),
        edge(b, topRadius, highZ),
        edge(a, topRadius, highZ),
      ];
      const depth = vertices.reduce((sum, v) => sum + this.transform(v).depth, 0) / 4;
      const intensity = 0.7 + 0.29 * (0.5 + 0.5 * Math.cos((a + b) / 2 - 0.7));
      return {
        vertices,
        depth,
        shade: color.map((value) => value * intensity) as unknown as Color,
      };
    }).sort((a, b) => b.depth - a.depth);
    for (const face of facets) this.polygon(face.vertices, this.fog(face.shade, face.depth));
    if (topRadius > 0) {
      const roof = Array.from({ length: sides }, (_, i) => {
        const angle = (Math.PI * 2 * i) / sides + 0.4;
        return {
          x: point.x + Math.cos(angle) * topRadius,
          y: point.y + Math.sin(angle) * topRadius,
          z: highZ,
        };
      });
      this.polygon(roof, this.fog(color, this.transform({ ...point, z: highZ }).depth));
    }
  }

  private prop(prop: Prop) {
    const { kind, size, tint } = prop;
    if (kind === 'pine') {
      this.disc(prop, size * 0.77, [50, 64, 46]);
      this.tier(prop, size * 0.1, 0, size * 0.08, size * 1.42, [97, 77, 52], 4);
      const green: Color = [48 + tint * 26, 79 + tint * 23, 58 + tint * 16];
      for (let i = 0; i < 3; i++)
        this.tier(
          prop,
          size * (0.85 - i * 0.17),
          size * (0.6 + i * 0.36),
          0,
          size * (1.6 + i * 0.38),
          green,
          6,
        );
    } else if (kind === 'rock') {
      this.tier(prop, size * 0.52, 0, size * 0.31, size * 0.44, [116, 120, 104], 6);
    } else {
      this.disc(prop, size * 1.4, [92, 90, 65]);
      this.tier(prop, size, 0, size, 44, [154, 140, 105], 4);
      this.tier(prop, size * 1.17, 43, 2, 75, [114, 72, 53], 4);
      this.tier({ x: prop.x - 15, y: prop.y - 7 }, 7, 48, 7, 83, [127, 126, 111], 4);
    }
  }

  private label(point: ScreenVertex, name: string, color = '#fff2cf', font = 12) {
    if (point.x < -100 || point.x > VIEW_WIDTH + 100 || point.y < 0 || point.y > VIEW_HEIGHT + 40)
      return;
    const ctx = this.ctx;
    ctx.font = `650 ${font}px system-ui`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#18231de0';
    ctx.strokeText(name, point.x, point.y);
    ctx.fillStyle = color;
    ctx.fillText(name, point.x, point.y);
  }

  private targetRing(point: Point, radius: number, tone = '#ffe0a0') {
    const ctx = this.ctx;
    const arc = Array.from({ length: 27 }, (_, i) =>
      this.project(
        {
          x: point.x + Math.cos((i * Math.PI) / 13) * radius,
          y: point.y + Math.sin((i * Math.PI) / 13) * radius,
        },
        2,
      ),
    );
    ctx.save();
    for (const [color, width] of [
      ['#2c2317', 5],
      [tone, 2],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      let penDown = false;
      for (const joint of arc) {
        if (!joint || joint.depth < 28) {
          penDown = false;
          continue;
        }
        if (penDown) ctx.lineTo(joint.x, joint.y);
        else ctx.moveTo(joint.x, joint.y);
        penDown = true;
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private landmark(scene: Landmark, selected: boolean, time: number) {
    if (selected) this.targetRing(scene, scene.kind === 'portal' ? 45 : 19);
    if (scene.kind === 'quest') {
      this.avatar(scene, 32, '#ccb47a', '#384c3f', false, false);
    } else if (scene.kind === 'stone' || scene.kind === 'training') {
      this.tier(scene, 13, 0, 10, 31, [146, 144, 116], 5);
      this.tier(scene, 10, 31, 4, 42, [179, 172, 130], 5);
    } else {
      this.disc(scene, 45, [93, 102, 107]);
      for (const offset of [-1, 1])
        this.tier({ x: scene.x + 22 * offset, y: scene.y }, 11, 0, 11, 59, [117, 129, 129], 5);
      const core = this.project(scene, 37);
      if (core) {
        const ctx = this.ctx;
        const radius = (25 * FOCAL) / core.depth;
        const halo = ctx.createRadialGradient(core.x, core.y, 1, core.x, core.y, radius * 1.2);
        halo.addColorStop(0, '#b0eaf3de');
        halo.addColorStop(0.7, '#519bb4b5');
        halo.addColorStop(1, '#497ba500');
        ctx.fillStyle = halo;
        ctx.fillRect(core.x - radius * 1.2, core.y - radius * 1.2, radius * 2.4, radius * 2.4);
        ctx.strokeStyle = '#b3e1e2bb';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(core.x, core.y, radius * 0.68, radius * 1.17, time * 0.13, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    const high = scene.kind === 'portal' ? 68 : 48;
    const top = this.project(scene, high),
      foot = this.project(scene);
    if (top && foot) {
      this.label(
        top,
        (scene.kind === 'quest' ? '!  ' : '') + scene.name,
        selected ? '#fff2bf' : scene.kind === 'quest' ? dispositionColors.friendly : '#f4d48d',
        14,
      );
      this.picks.push({
        x: top.x,
        top: top.y - 15,
        bottom: foot.y + 6,
        width: Math.max(23, (28 * FOCAL) / top.depth),
        target: scene,
      });
    }
  }

  private shop(point: Point) {
    this.tier(point, 28, 0, 28, 27, [155, 128, 85], 4);
    this.tier(point, 38, 27, 1, 48, [117, 71, 52], 4);
    const projected = this.project(point, 58);
    if (projected) this.label(projected, 'Secret Shop', '#f4d48d');
  }

  private base(point: Point, color: string, open: boolean, capture: number) {
    this.disc(point, CAPTURE_RADIUS, open ? [115, 107, 77] : [77, 93, 81]);
    this.tier(point, 58, 0, 51, 11, [128, 131, 113], 8);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.72;
      this.tier(
        { x: point.x + Math.cos(a) * 40, y: point.y + Math.sin(a) * 40 },
        10,
        8,
        8,
        43,
        [144, 146, 129],
        5,
      );
    }
    this.tier(point, 17, 14, 17, 52, open ? [214, 164, 95] : [120, 171, 166], 6);
    this.tier(point, 17, 52, 0, 75, open ? [247, 199, 125] : [162, 225, 213], 6);
    const label = this.project(point, 82);
    if (label)
      this.label(
        label,
        capture > 0 ? 'Capturing…' : open ? 'Base exposed' : 'Base protected',
        color,
        13,
      );
  }

  private fallenMarker(unit: Fighter, world: Match) {
    const at = this.project(unit, 24);
    const foot = this.project(unit);
    if (!at || !foot) return;
    this.disc(unit, 16, [75, 81, 67]);
    if (world.target === unit) this.targetRing(unit, 21);
    const ctx = this.ctx;
    const size = Math.max(4, Math.min(13, (7 * FOCAL) / at.depth));
    ctx.fillStyle = '#c9e9ad';
    ctx.fillRect(at.x - size / 3, at.y - size, size * 0.67, size * 2);
    ctx.fillRect(at.x - size, at.y - size / 3, size * 2, size * 0.67);
    this.label({ ...at, y: at.y - size - 5 }, unit.name + ' · Fallen', '#c6e3ac');
    this.picks.push({
      x: at.x,
      top: at.y - size - 18,
      bottom: foot.y + 8,
      width: Math.max(14, size * 2),
      target: unit,
    });
  }

  private fighter(unit: Fighter, world: Match) {
    const selected = world.target === unit,
      controlled = unit === world.controlled;
    const tone = dispositionColors[dispositionOf(unit, world.controlled)];
    if (selected) this.targetRing(unit, unit.kind === 'tower' ? 31 : 20);
    if (unit.kind === 'tower') {
      this.tier(unit, 22, 0, 20, unit.hp > 0 ? 14 : 6, [131, 129, 114], 6);
      if (unit.hp > 0) {
        this.tier(unit, 17, 12, 13, 64, [140, 144, 124], 6);
        this.tier(unit, 22, 63, 22, 77, [168, 165, 142], 6);
        this.tier(unit, 20, 77, 0, 96, unit.side === 'ash' ? [168, 77, 62] : [77, 143, 120], 6);
      }
      if (unit.hp > 0) this.unitLabel(unit, 100, selected, tone);
      return;
    }
    const small = unit.kind === 'creep';
    const hero = unit.kind === 'hero';
    if (hero) {
      const cloak =
        unit.side === 'ash'
          ? '#783e41'
          : unit.classId === 'tank'
            ? '#705b36'
            : unit.classId === 'healer'
              ? '#496f66'
              : '#31594e';
      this.avatar(unit, 39, colors[unit.side], cloak, controlled, false);
    } else {
      this.animal(unit, unit.kind === 'elite' ? 27 : small ? 16 : 22, tone);
    }
    if (!controlled)
      this.unitLabel(unit, hero ? 47 : small ? 25 : 35, selected, tone, !small || selected);
  }

  private avatar(
    point: Point,
    height: number,
    tint: string,
    cloak: string,
    controlled: boolean,
    selected: boolean,
  ) {
    const foot = this.project(point),
      head = this.project(point, height);
    if (!foot || !head) return;
    const ctx = this.ctx,
      width = (foot.y - head.y) * 0.48,
      h = foot.y - head.y;
    if (width < 2) return;
    ctx.save();
    ctx.translate(foot.x, foot.y);
    ctx.fillStyle = '#17261b85';
    ctx.beginPath();
    ctx.ellipse(0, 2, width * 0.68, width * 0.21, 0, 0, Math.PI * 2);
    ctx.fill();
    if (controlled || selected) {
      ctx.strokeStyle = selected ? '#ffd082' : '#eed29fbd';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 1, width * 0.79, width * 0.25, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#293530';
    ctx.fillRect(-width * 0.34, -h * 0.36, width * 0.24, h * 0.36);
    ctx.fillRect(width * 0.1, -h * 0.36, width * 0.24, h * 0.36);
    ctx.beginPath();
    ctx.moveTo(-width * 0.5, -h * 0.76);
    ctx.lineTo(width * 0.49, -h * 0.76);
    ctx.lineTo(width * 0.43, -h * 0.13);
    ctx.lineTo(-width * 0.39, -h * 0.11);
    ctx.closePath();
    const fabric = ctx.createLinearGradient(-width, 0, width, 0);
    fabric.addColorStop(0, '#252d28');
    fabric.addColorStop(0.61, cloak);
    fabric.addColorStop(1, tint);
    ctx.fillStyle = fabric;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#1a2520';
    ctx.stroke();
    ctx.fillStyle = tint;
    ctx.fillRect(-width * 0.6, -h * 0.72, width * 0.25, h * 0.13);
    ctx.fillRect(width * 0.34, -h * 0.72, width * 0.25, h * 0.13);
    ctx.fillStyle = '#8f9184';
    ctx.fillRect(-width * 0.23, -h * 0.99, width * 0.46, h * 0.23);
    ctx.fillStyle = '#c8be9d';
    ctx.fillRect(-width * 0.2, -h * 0.97, width * 0.33, h * 0.055);
    ctx.strokeStyle = '#e9d39a';
    ctx.lineWidth = Math.max(1, width * 0.065);
    ctx.beginPath();
    ctx.moveTo(width * 0.36, -h * 0.4);
    ctx.lineTo(width * 0.81, -h * 0.72);
    ctx.stroke();
    if (controlled) {
      ctx.fillStyle = '#dcac6a';
      ctx.beginPath();
      ctx.moveTo(0, -h * 0.66);
      ctx.lineTo(width * 0.1, -h * 0.55);
      ctx.lineTo(0, -h * 0.44);
      ctx.lineTo(-width * 0.1, -h * 0.55);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private animal(unit: Fighter, height: number, tone: string) {
    const foot = this.project(unit),
      head = this.project(unit, height);
    if (!foot || !head) return;
    const ctx = this.ctx,
      h = foot.y - head.y;
    if (h < 2) return;
    ctx.save();
    ctx.translate(foot.x, foot.y);
    ctx.scale(unit.face, 1);
    ctx.fillStyle = '#3a392d';
    ctx.fillRect(-h * 0.53, -h * 0.49, h * 0.15, h * 0.49);
    ctx.fillRect(h * 0.29, -h * 0.47, h * 0.15, h * 0.47);
    ctx.fillStyle = unit.side === 'ember' ? '#609482' : unit.side === 'ash' ? '#aa6054' : '#897350';
    ctx.beginPath();
    ctx.moveTo(-h * 0.73, -h * 0.69);
    ctx.lineTo(-h * 0.23, -h * 0.84);
    ctx.lineTo(h * 0.34, -h * 0.73);
    ctx.lineTo(h * 0.53, -h * 1.01);
    ctx.lineTo(h * 0.81, -h * 0.69);
    ctx.lineTo(h * 0.67, -h * 0.43);
    ctx.lineTo(-h * 0.52, -h * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = tone;
    ctx.fillRect(h * 0.58, -h * 0.72, h * 0.11, h * 0.08);
    ctx.restore();
  }

  private unitLabel(unit: Fighter, height: number, selected: boolean, tone: string, named = true) {
    const top = this.project(unit, height),
      foot = this.project(unit);
    if (!top || !foot) return;
    const ctx = this.ctx,
      w = Math.max(21, Math.min(83, (35 * FOCAL) / top.depth));
    ctx.fillStyle = '#16211be5';
    ctx.fillRect(top.x - w / 2 - 1, top.y - 1, w + 2, 5);
    ctx.fillStyle = tone;
    ctx.fillRect(top.x - w / 2, top.y, (w * unit.hp) / unit.maxHp, 3);
    if (named) this.label({ ...top, y: top.y - 5 }, unit.name, selected ? '#fff2bf' : tone);
    if (selected) {
      ctx.fillStyle = '#ffe0a0';
      ctx.beginPath();
      ctx.moveTo(top.x - 5, top.y - 26);
      ctx.lineTo(top.x + 5, top.y - 26);
      ctx.lineTo(top.x, top.y - 20);
      ctx.closePath();
      ctx.fill();
    }
    this.picks.push({
      x: top.x,
      top: top.y - 18,
      bottom: foot.y + 8,
      width: Math.max(12, w * 0.59),
      target: unit,
    });
  }

  private effect(effect: Effect, time: number) {
    if (
      drawCombatArt(
        this.ctx,
        effect,
        time,
        (point, height) => this.project(point, height),
        (point) => this.avatar(point, 39, '#76b8fa', '#284d83', false, false),
      )
    )
      return;
    const point = this.project(effect, effect.amount === undefined ? 17 : 43);
    if (!point) return;
    const ctx = this.ctx,
      color = effects[effect.type];
    const origin = effect.origin && this.project(effect.origin, 26);
    if (origin) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
    } else if (effect.radius) {
      const radius = Math.min(320, (effect.radius * FOCAL) / point.depth);
      ctx.strokeStyle = color + 'a0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, radius, radius * 0.29, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (effect.amount)
      this.label(point, (effect.type === 'heal' ? '+' : '') + effect.amount, color, 14);
  }

  private minimap(world: Match) {
    const ctx = this.map,
      width = ctx.canvas.width,
      height = ctx.canvas.height,
      sx = width / WORLD_WIDTH,
      sy = height / WORLD_HEIGHT;
    const mapPoint = (p: Point) => ({ x: p.x * sx, y: p.y * sy });
    ctx.fillStyle = '#202f25';
    ctx.fillRect(0, 0, width, height);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#68705a';
    for (const path of world.region === 'frontier'
      ? FRONTIER_TRAILS
      : SIEGE_LANES.map((lane) => lane.path)) {
      ctx.beginPath();
      path.forEach((point, i) => {
        const p = mapPoint(point);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
    }
    const dot = (p: Point, color: string, size: number) => {
      const v = mapPoint(p);
      ctx.fillStyle = color;
      ctx.fillRect(v.x - size / 2, v.y - size / 2, size, size);
    };
    if (world.region === 'frontier' && !world.practice) {
      for (const landmark of FRONTIER_LANDMARKS)
        dot(landmark, landmark.kind === 'portal' ? '#89cdeb' : '#e9bd76', 7);
    } else if (world.region === 'skirmish') {
      for (const team of ['ember', 'ash'] as const) dot(TEAM_BASES[team], colors[team], 12);
      for (const lane of SIEGE_LANES) dot(lane.shop, '#dca858', 6);
      for (const unit of world.fighters) {
        if (unit.kind === 'tower') dot(unit, unit.hp > 0 ? colors[unit.side] : '#464b42', 6);
        if (unit.kind === 'hero' && unit.hp > 0 && unit !== world.controlled)
          dot(unit, colors[unit.side], 4);
      }
    }
    if (world.practice) {
      for (const unit of world.fighters) {
        if (unit !== world.controlled && unit.hp > 0)
          dot(unit, dispositionColors[dispositionOf(unit, world.controlled)], 6);
      }
    }
    const hero = mapPoint(world.controlled);
    ctx.save();
    ctx.translate(hero.x, hero.y);
    ctx.rotate(world.controlled.heading);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fillStyle = '#fff5d4';
    ctx.fill();
    ctx.strokeStyle = '#18211a';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  groundAt(event: PointerEvent) {
    const { x, y } = this.pointerPosition(event);
    return pointOnGround(
      (x - VIEW_WIDTH / 2) / FOCAL,
      (VIEW_HEIGHT / 2 - y) / FOCAL,
      this.eye,
      this.sine,
      this.cosine,
      PITCH,
    );
  }

  private pointerPosition(event: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) * VIEW_WIDTH) / rect.width;
    const y = ((event.clientY - rect.top) * VIEW_HEIGHT) / rect.height;
    return { x, y };
  }

  pick(event: PointerEvent) {
    const { x, y } = this.pointerPosition(event);
    for (let i = this.picks.length - 1; i >= 0; i--) {
      const hit = this.picks[i];
      if (Math.abs(hit.x - x) <= hit.width && y >= hit.top && y <= hit.bottom) return hit.target;
    }
    return null;
  }
}
