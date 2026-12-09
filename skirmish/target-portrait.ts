import type { Disposition, Landmark, Point } from './maps.ts';
import type { Fighter } from './match.ts';

export const dispositionColors: Record<Disposition, string> = {
  friendly: '#8fe8a5',
  neutral: '#f6d26d',
  hostile: '#fa8176',
};

export type SceneTarget = Fighter | Landmark;

export function isCombatant(target: SceneTarget): target is Fighter {
  return 'hp' in target;
}

export function drawTargetPortrait(
  canvas: HTMLCanvasElement,
  target: SceneTarget,
  disposition: Disposition,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const tone = dispositionColors[disposition];
  ctx.setTransform(canvas.width / 80, 0, 0, canvas.height / 80, 0, 0);
  const background = ctx.createRadialGradient(45, 28, 4, 42, 40, 58);
  background.addColorStop(0, '#4a5443');
  background.addColorStop(1, '#131b16');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 80, 80);
  ctx.strokeStyle = tone + '67';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(42, 36, 25, 0, Math.PI * 2);
  ctx.stroke();

  const filled = (color: string, points: readonly Point[]) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    points.forEach((p, i) => {
      if (i) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.fill();
  };
  if (target.kind === 'hero' || target.kind === 'quest') {
    const classId = isCombatant(target) ? target.classId : undefined;
    const robe =
      target.kind === 'quest'
        ? '#777e51'
        : classId === 'healer'
          ? '#4b8276'
          : classId === 'tank'
            ? '#83704c'
            : '#41655b';
    filled(robe, [
      { x: 5, y: 78 },
      { x: 13, y: 63 },
      { x: 27, y: 55 },
      { x: 51, y: 52 },
      { x: 68, y: 62 },
      { x: 77, y: 78 },
    ]);
    filled('#ba9b79', [
      { x: 25, y: 34 },
      { x: 57, y: 33 },
      { x: 55, y: 56 },
      { x: 46, y: 65 },
      { x: 33, y: 59 },
    ]);
    filled('#9a9d89', [
      { x: 20, y: 39 },
      { x: 22, y: 23 },
      { x: 32, y: 14 },
      { x: 50, y: 15 },
      { x: 60, y: 25 },
      { x: 61, y: 38 },
      { x: 43, y: 34 },
    ]);
    ctx.fillStyle = '#29322c';
    ctx.fillRect(35, 43, 5, 2);
    ctx.fillRect(49, 42, 5, 2);
    ctx.fillStyle = tone;
    ctx.fillRect(24, 28, 33, 3);
  } else if (target.kind === 'tower' || target.kind === 'portal' || target.kind === 'stone') {
    filled('#8f9381', [
      { x: 19, y: 68 },
      { x: 23, y: 37 },
      { x: 20, y: 29 },
      { x: 34, y: 15 },
      { x: 52, y: 15 },
      { x: 61, y: 30 },
      { x: 54, y: 40 },
      { x: 59, y: 68 },
    ]);
    filled(tone, [
      { x: 43, y: 24 },
      { x: 53, y: 42 },
      { x: 42, y: 54 },
      { x: 34, y: 41 },
    ]);
  } else {
    const fur =
      disposition === 'friendly' ? '#ab8c69' : target.kind === 'elite' ? '#786045' : '#938068';
    filled('#5c4c3c', [
      { x: 9, y: 76 },
      { x: 19, y: 47 },
      { x: 48, y: 40 },
      { x: 58, y: 59 },
      { x: 66, y: 76 },
    ]);
    filled(fur, [
      { x: 16, y: 43 },
      { x: 18, y: 17 },
      { x: 29, y: 30 },
      { x: 42, y: 26 },
      { x: 49, y: 15 },
      { x: 53, y: 33 },
      { x: 66, y: 48 },
      { x: 70, y: 54 },
      { x: 57, y: 60 },
      { x: 38, y: 56 },
      { x: 27, y: 63 },
    ]);
    ctx.fillStyle = '#2a2a23';
    ctx.fillRect(61, 48, 10, 6);
    ctx.fillStyle = tone;
    ctx.fillRect(49, 41, 6, 3);
  }
}
