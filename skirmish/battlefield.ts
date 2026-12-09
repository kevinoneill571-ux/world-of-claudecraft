import { fbm2, Rng } from '../src/sim/rng.ts';
import {
  distance,
  type Effect,
  type Fighter,
  HEIGHT,
  LANE_Y,
  LANES,
  type Match,
  type Point,
  WIDTH,
} from './match.ts';

const colors = { ember: '#7ae1bb', ash: '#f27c69', wild: '#d6af70' };
const effectColor = {
  hit: '#f8ead1',
  crit: '#ffd18a',
  bolt: '#ffac57',
  burst: '#ffc67d',
  step: '#a4cfff',
  ward: '#86e9c7',
  fall: '#ff9274',
  heal: '#9eeeca',
  absorb: '#d6c590',
};

export class Battlefield {
  ctx: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  terrain = document.createElement('canvas');

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    canvas.width = WIDTH * 2;
    canvas.height = HEIGHT * 2;
    this.terrain.width = WIDTH;
    this.terrain.height = HEIGHT;
    this.paintTerrain();
  }

  paintTerrain() {
    const ctx = this.terrain.getContext('2d')!;
    const rng = new Rng(150887);
    const image = ctx.createImageData(WIDTH, HEIGHT);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const shade = fbm2(x / 112, y / 112, 12, 3);
        const edge = Math.min(1, Math.min(x, WIDTH - x, y, HEIGHT - y) / 145);
        const grain = rng.next() * 7;
        const offset = (y * WIDTH + x) * 4;
        image.data[offset] = 12 + shade * 21 + edge * 8 + grain;
        image.data[offset + 1] = 24 + shade * 32 + edge * 11 + grain;
        image.data[offset + 2] = 24 + shade * 23 + edge * 7 + grain;
        image.data[offset + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);

    const water = ctx.createLinearGradient(490, 0, 710, 600);
    water.addColorStop(0, '#2c5554');
    water.addColorStop(0.48, '#203f44');
    water.addColorStop(1, '#1e3b42');
    ctx.beginPath();
    ctx.moveTo(716, -44);
    ctx.bezierCurveTo(747, 125, 573, 179, 588, 334);
    ctx.bezierCurveTo(610, 482, 458, 469, 412, 690);
    ctx.lineWidth = 102;
    ctx.strokeStyle = '#34463f';
    ctx.stroke();
    ctx.lineWidth = 83;
    ctx.strokeStyle = water;
    ctx.stroke();

    for (let i = 0; i < 220; i++) {
      const y = rng.range(0, HEIGHT);
      const riverX = 712 - y * 0.39 + Math.sin(y / 58) * 27;
      const x = riverX + rng.range(-30, 30);
      if (!ctx.isPointInStroke(x, y)) continue;
      ctx.save();
      ctx.fillStyle = rng.chance(0.75) ? '#42717133' : '#75a7a843';
      ctx.translate(x, y);
      ctx.rotate(-0.36);
      ctx.fillRect(-6, 0, rng.range(5, 19), 1);
      ctx.restore();
    }

    const lane = (color: string, width: number) => {
      ctx.beginPath();
      ctx.moveTo(-20, 383);
      ctx.bezierCurveTo(207, 307, 263, 419, 445, 351);
      ctx.bezierCurveTo(622, 289, 746, 364, 871, 339);
      ctx.bezierCurveTo(979, 312, 1055, 365, 1150, 336);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    lane('#1a2928', 132);
    lane('#544e41', 109);
    lane('#756955', 92);
    lane('#625947', 86);

    for (const { y } of LANES) {
      if (y === LANE_Y) continue;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
      ctx.lineWidth = 32;
      ctx.strokeStyle = '#1d332e';
      ctx.stroke();
      ctx.lineWidth = 25;
      ctx.strokeStyle = '#514d39';
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 9]);
      ctx.strokeStyle = '#84795787';
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.lineWidth = 1;
    for (let i = 0; i < 1760; i++) {
      const x = rng.range(0, WIDTH);
      const y = rng.range(0, HEIGHT);
      const onLane = Math.abs(y - (349 + Math.sin(x / 143) * 19)) < 39;
      if (onLane) {
        ctx.fillStyle = rng.chance(0.4) ? '#a494733a' : '#211f1b25';
        ctx.fillRect(x, y, rng.range(1, 7), rng.range(1, 3));
      } else {
        ctx.strokeStyle = rng.chance(0.65) ? '#687c4544' : '#172e2966';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + rng.range(-3, 3), y - rng.range(2, 7));
        ctx.stroke();
      }
    }

    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 15; column++) {
        const x = 526 + 10 * column + (row % 2) * 5;
        const y = 308 + 9 * row;
        ctx.fillStyle = rng.pick(['#777368', '#6c695d', '#868073', '#756f5f', '#817763']);
        ctx.fillRect(x, y, 9, 8);
        ctx.fillStyle = '#a398792e';
        ctx.fillRect(x, y, 9, 1);
      }
    }

    for (const [centerX, centerY] of [
      [410, 143],
      [760, 532],
    ]) {
      this.ring(ctx, centerX, centerY, 95, '#9b8a5234', 1.2, [6, 7]);
      this.ring(ctx, centerX, centerY, 104, '#afa96c21');
      for (let i = 0; i < 6; i++) {
        const angle = (i * Math.PI) / 3 + 0.3;
        this.stone(
          ctx,
          centerX + Math.cos(angle) * 104,
          centerY + Math.sin(angle) * 104,
          9,
          '#766d52',
        );
      }
    }

    const foliage = Array.from({ length: 234 }, () => ({
      x: rng.range(0, WIDTH),
      y: rng.range(0, HEIGHT),
      size: rng.range(10, 32),
    }))
      .filter(({ x, y }) => {
        const riverX = 710 - y * 0.43 + Math.sin(y / 63) * 29;
        return (
          Math.abs(y - LANE_Y) > 87 &&
          LANES.every(
            (route) => Math.abs(y - route.y) > 21 && distance({ x, y }, route.shop) > 31,
          ) &&
          Math.abs(x - riverX) > 48 &&
          distance({ x, y }, { x: 410, y: 143 }) > 113 &&
          distance({ x, y }, { x: 760, y: 532 }) > 113
        );
      })
      .sort((a, b) => a.y - b.y);
    for (const tree of foliage) this.tree(ctx, tree.x, tree.y, tree.size, rng);

    this.shrine(ctx, 114, 352, colors.ember);
    this.shrine(ctx, 998, 349, colors.ash);
    ctx.strokeStyle = '#c6ae7288';
    ctx.lineWidth = 1;
    ctx.strokeRect(11.5, 11.5, WIDTH - 23, HEIGHT - 23);
    const vignette = ctx.createRadialGradient(
      WIDTH / 2,
      HEIGHT / 2,
      140,
      WIDTH / 2,
      HEIGHT / 2,
      660,
    );
    vignette.addColorStop(0, '#080c0c00');
    vignette.addColorStop(1, '#080c0cc0');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    for (const { shop } of LANES) this.shopMarker(ctx, shop.x, shop.y);
    this.mapName(ctx, 'THORNWOOD', 402, 78);
    this.mapName(ctx, 'THE CAUSEWAY', 578, 424);
    this.mapName(ctx, 'THE SUNKEN MIRE', 754, 604);
  }

  shopMarker(ctx: CanvasRenderingContext2D, x: number, y: number) {
    this.ring(ctx, x, y, 19, '#e6be7c9c', 1.4, [4, 4]);
    ctx.fillStyle = '#2a2a21';
    ctx.fillRect(x - 11, y - 7, 22, 15);
    ctx.beginPath();
    ctx.moveTo(x - 14, y - 7);
    ctx.lineTo(x, y - 19);
    ctx.lineTo(x + 14, y - 7);
    ctx.closePath();
    ctx.fillStyle = '#e1b579';
    ctx.fill();
    ctx.fillStyle = '#d6b17a';
    ctx.fillRect(x - 3, y - 3, 6, 10);
    this.mapName(ctx, 'SECRET SHOP', x, y + 30);
  }

  ring(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    color: string,
    width = 1,
    dash: number[] = [],
  ) {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0, radius), 0, Math.PI * 2);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  mapName(ctx: CanvasRenderingContext2D, label: string, x: number, y: number) {
    ctx.font = '600 12px Georgia';
    ctx.letterSpacing = '3px';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#dacb9e9f';
    ctx.shadowColor = '#101c17';
    ctx.shadowBlur = 5;
    ctx.fillText(label, x, y);
    ctx.shadowBlur = 0;
    ctx.letterSpacing = '0px';
  }

  stone(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
    ctx.beginPath();
    ctx.moveTo(x - size, y + size * 0.45);
    ctx.lineTo(x - size * 0.68, y - size * 0.46);
    ctx.lineTo(x + size * 0.1, y - size * 0.66);
    ctx.lineTo(x + size * 0.8, y - size * 0.23);
    ctx.lineTo(x + size, y + size * 0.43);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  tree(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rng: Rng) {
    ctx.fillStyle = '#101d1978';
    ctx.beginPath();
    ctx.ellipse(x + size * 0.3, y + 2, size, size * 0.38, 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4b4333';
    ctx.fillRect(x - 2, y - size * 0.9, 4, size);
    const palette = rng.pick([
      ['#20352d', '#314b39', '#506347'],
      ['#243a32', '#34523f', '#496749'],
      ['#273a30', '#42553a', '#657046'],
    ]);
    for (let row = 0; row < 3; row++) {
      const width = size * (1 - row * 0.2);
      const bottom = y - size * (0.25 + row * 0.42);
      const top = bottom - size * 1.12;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x + width, bottom);
      ctx.quadraticCurveTo(x, bottom + size * 0.28, x - width, bottom);
      ctx.closePath();
      ctx.fillStyle = palette[row];
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x, top + 4);
      ctx.lineTo(x, bottom + size * 0.08);
      ctx.lineTo(x - width, bottom);
      ctx.fillStyle = '#111f1840';
      ctx.fill();
    }
  }

  shrine(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
    this.ring(ctx, x, y, 56, `${color}22`, 1.4, [5, 7]);
    this.ring(ctx, x, y, 44, `${color}66`);
    const glow = ctx.createRadialGradient(x, y, 4, x, y, 46);
    glow.addColorStop(0, `${color}65`);
    glow.addColorStop(1, `${color}00`);
    ctx.fillStyle = glow;
    ctx.fillRect(x - 48, y - 48, 96, 96);
    for (let i = 0; i < 4; i++) {
      const angle = ((i + 0.5) * Math.PI) / 2;
      this.stone(ctx, x + Math.cos(angle) * 32, y + Math.sin(angle) * 32, 8, '#8e806a');
    }
    ctx.fillStyle = `${color}a5`;
    ctx.beginPath();
    ctx.moveTo(x, y - 21);
    ctx.lineTo(x + 8, y);
    ctx.lineTo(x, y + 9);
    ctx.lineTo(x - 8, y);
    ctx.fill();
  }

  draw(match: Match) {
    const ctx = this.ctx;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.drawImage(this.terrain, 0, 0);
    if (match.destination) {
      this.ring(
        ctx,
        match.destination.x,
        match.destination.y,
        12 + 3 * Math.sin(match.time * 7),
        '#a0d6b9a1',
        1.5,
        [5, 4],
      );
    }
    if (match.target && match.target.hp > 0)
      this.ring(ctx, match.target.x, match.target.y + 1, 24, '#f6bd82', 1.6, [5, 3]);
    for (const fighter of [...match.fighters].sort((a, b) => a.y - b.y)) {
      if (fighter.hp > 0) this.fighter(fighter, match);
    }
    for (const effect of match.effects) this.effect(effect, match.time);
  }

  fighter(fighter: Fighter, match: Match) {
    const ctx = this.ctx;
    const { x, y, kind, side } = fighter;
    const hue = colors[side];
    const isHero = kind === 'hero';
    const isPlayer = fighter === match.controlled;
    const selected = match.selection.includes(fighter);
    const tank = isHero && fighter.classId === 'tank';
    const healer = isHero && fighter.classId === 'healer';
    const size = kind === 'elite' ? 19 : isHero ? 13 : kind === 'creep' ? 9 : 12;
    const pulse = Math.sin(match.time * 6 + fighter.id) * 1.1;
    ctx.fillStyle = '#030b0bd0';
    ctx.beginPath();
    ctx.ellipse(x + 2, y + 2, size + 8, size * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
    this.ring(
      ctx,
      x,
      y - 1,
      isPlayer ? 22 : size + 4,
      isPlayer ? '#f0cf86' : selected ? '#9eeeca' : hue + '60',
      selected ? 2 : 1,
    );
    if (fighter.guardUntil > match.time) this.ring(ctx, x, y, size + 9, '#afeed9aa', 1);
    if (fighter.barrier && fighter.barrier.end > match.time)
      this.ring(ctx, x, y, size + 12, '#eacb8b', 2);
    if (fighter.stunUntil > match.time) this.ring(ctx, x, y - 17, size + 3, '#f5da91', 1, [3, 3]);
    ctx.save();
    ctx.translate(x, y - size + pulse);
    ctx.scale(fighter.face, 1);
    ctx.strokeStyle = '#131b18';
    ctx.lineWidth = 2;
    if (isHero) {
      ctx.fillStyle = '#263431';
      ctx.fillRect(-7, 5, 5, 13);
      ctx.fillRect(3, 5, 5, 13);
      ctx.beginPath();
      ctx.moveTo(-7, -10);
      ctx.lineTo(8, -10);
      ctx.lineTo(12, 12);
      ctx.lineTo(-13, 14);
      ctx.closePath();
      ctx.fillStyle = tank
        ? '#7a6942'
        : healer
          ? '#abb9a1'
          : isPlayer
            ? '#3b746c'
            : side === 'ash'
              ? '#7c4240'
              : '#44684e';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = hue;
      ctx.fillRect(-9, -5, 16, 4);
      ctx.fillStyle = '#a4a18a';
      ctx.fillRect(-5, -16, 10, 9);
      ctx.fillStyle = '#f6dbad';
      ctx.fillRect(1, -13, 4, 2);
      ctx.beginPath();
      ctx.moveTo(8, 6);
      ctx.lineTo(healer ? 11 : 20, healer ? -19 : -12);
      ctx.strokeStyle = isPlayer ? '#f2c783' : hue;
      ctx.lineWidth = 2.7;
      ctx.stroke();
      if (tank) {
        ctx.beginPath();
        ctx.moveTo(-16, -8);
        ctx.lineTo(-6, -6);
        ctx.lineTo(-7, 7);
        ctx.lineTo(-13, 12);
        ctx.lineTo(-19, 6);
        ctx.lineTo(-20, -6);
        ctx.closePath();
        ctx.fillStyle = '#90835b';
        ctx.fill();
        ctx.strokeStyle = '#e2c382';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (healer) {
        ctx.beginPath();
        ctx.arc(11, -19, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#b9f4d4';
        ctx.fill();
      }
    } else {
      ctx.fillStyle =
        kind === 'creep'
          ? side === 'ember'
            ? '#629379'
            : '#a85946'
          : kind === 'elite'
            ? '#7c6548'
            : '#877f66';
      ctx.beginPath();
      ctx.moveTo(-size - 5, 8);
      ctx.lineTo(-size, -3);
      ctx.lineTo(-size * 0.4, -9);
      ctx.lineTo(size * 0.45, -7);
      ctx.lineTo(size * 0.67, -13);
      ctx.lineTo(size + 4, 1);
      ctx.lineTo(size * 0.5, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#c6af80';
      ctx.fillRect(-size * 0.57, 4, 3, 10);
      ctx.fillRect(size * 0.31, 4, 3, 10);
      ctx.fillStyle = '#ffc578';
      ctx.fillRect(size * 0.7, -3, 3, 2);
    }
    ctx.restore();

    const barWidth = isHero ? 58 : 47;
    const barY = y - size - 26;
    ctx.fillStyle = '#0b1413';
    ctx.fillRect(x - barWidth / 2 - 1, barY - 1, barWidth + 2, 6);
    ctx.fillStyle = hue;
    ctx.fillRect(x - barWidth / 2, barY, (barWidth * fighter.hp) / fighter.maxHp, 4);
    ctx.textAlign = 'center';
    ctx.font = isPlayer ? '700 11px system-ui' : '600 10px system-ui';
    ctx.shadowBlur = 5;
    ctx.shadowColor = '#060b0b';
    ctx.fillStyle = isPlayer ? '#e9fff4' : '#f4e8d4';
    if (kind !== 'creep' || fighter === match.target) {
      ctx.fillText(
        isHero ? `${fighter.name}  ${fighter.progress.level}` : fighter.name,
        x,
        barY - 5,
      );
    }
    ctx.shadowBlur = 0;
    if (fighter.burnUntil > match.time) {
      ctx.fillStyle = '#ffad5b';
      ctx.fillRect(x + barWidth / 2 + 4, barY, 4, 4);
    }
  }

  effect(effect: Effect, time: number) {
    const ctx = this.ctx;
    const { x, y, type, amount, origin, radius, stacks } = effect;
    const remaining = effect.end - time;
    const color = effectColor[type];
    ctx.save();
    ctx.globalAlpha = Math.min(1, remaining * 3.2);
    if (amount) {
      ctx.textAlign = 'center';
      ctx.font = type === 'crit' ? '800 21px Georgia' : '700 15px system-ui';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#18201b';
      const label =
        type === 'heal'
          ? `+${amount}`
          : type === 'absorb'
            ? `${amount} blocked`
            : type === 'crit'
              ? `${amount}  ×${1 + (stacks ?? 0)}`
              : String(amount);
      const textY = y - 40 - (0.7 - remaining) * 29;
      ctx.strokeText(label, x + 12, textY);
      ctx.fillStyle = color;
      ctx.fillText(label, x + 12, textY);
    }
    if (origin) {
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y - 15);
      ctx.lineTo(x, y - 14);
      ctx.lineCap = 'round';
      ctx.shadowColor = color;
      ctx.shadowBlur = 16;
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, remaining * 13);
      ctx.stroke();
    }
    if (radius || type === 'fall') {
      const size = (radius ?? 33) * (1 - Math.max(0, remaining - 0.08));
      this.ring(ctx, x, y, size, color, 2.4);
      this.ring(ctx, x, y, size * 0.83, `${color}6b`, 1.4, [6, 8]);
      const glow = ctx.createRadialGradient(x, y, 0, x, y, size);
      glow.addColorStop(0, `${color}08`);
      glow.addColorStop(0.83, `${color}36`);
      glow.addColorStop(1, `${color}00`);
      ctx.fillStyle = glow;
      ctx.fillRect(x - size, y - size, size * 2, size * 2);
    }
    ctx.restore();
  }

  point(event: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) * WIDTH) / rect.width,
      y: ((event.clientY - rect.top) * HEIGHT) / rect.height,
    };
  }

  fighterAt(match: Match, point: Point) {
    let picked: Fighter | null = null;
    let closest = 27;
    for (const fighter of match.fighters) {
      if (fighter.hp <= 0) continue;
      const gap = distance({ x: fighter.x, y: fighter.y - 12 }, point);
      if (gap >= closest) continue;
      picked = fighter;
      closest = gap;
    }
    return picked;
  }
}
