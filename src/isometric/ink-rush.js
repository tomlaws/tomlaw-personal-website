import * as THREE from 'three/webgpu';
import { color, dFdx, dFdy, float, luminance, mix, normalWorld, positionGeometry,
  screenUV, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import { CLIFF_DEPTH, PLATFORM_RADIUS, PLATFORM_SIZE } from './physics.js';

export const COLUMN_COLOUR = '#332f50';
const INK_BASE = '#17152c';
const CHANGE_SECONDS = .48;
const FACE_WIDTH = 1024;
const MASK_HEIGHT = 768;
// Each face has its own run of ink. Entries give the end of the lobe,
// the depth and radius of the drop, and the height of the next arch.
const faces = [
  [[148, 340, 44, 215], [350, 590, 62, 145], [460, 268, 29, 181],
    [718, 455, 88, 287], [863, 554, 41, 160], [1024, 308, 46, 195]],
  [[216, 454, 69, 156], [350, 310, 38, 215], [538, 570, 58, 116],
    [692, 252, 47, 170], [928, 505, 79, 224], [1024, 315, 27, 195]],
  [[122, 280, 35, 164], [385, 520, 90, 242], [518, 389, 37, 130],
    [696, 604, 52, 193], [822, 310, 35, 208], [1024, 421, 63, 195]],
  [[165, 396, 52, 138], [398, 568, 72, 226], [518, 350, 30, 163],
    [798, 442, 96, 276], [1024, 552, 60, 195]],
];

export function territoryShare({ human, computer }) {
  return human + computer ? human / (human + computer) : .5;
}

// Red stores paint, green the highlights, and alpha the coverage.
function dripMask() {
  const canvas = document.createElement('canvas');
  canvas.width = faces.length * 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const width = faces.length * FACE_WIDTH;
  ctx.scale(canvas.width / width, canvas.height / MASK_HEIGHT);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-20, -20);
  ctx.lineTo(-20, 195);
  ctx.lineTo(0, 195);
  const glints = [];
  for (const [side, drops] of faces.entries()) {
    let start = 0, arch = 195;
    for (const [end, tip, radius, nextArch] of drops) {
      const left = side * FACE_WIDTH + start;
      const right = side * FACE_WIDTH + end;
      const x = (left + right) / 2;
      const y = tip - radius;
      // Pinch the neck above each round pool, joining the arches tangentially.
      ctx.bezierCurveTo(x - radius * .6, arch, x - radius, y - Math.min(radius, (y - arch) * .6), x - radius, y);
      ctx.arc(x, y, radius, Math.PI, 0, true);
      ctx.bezierCurveTo(x + radius, y - Math.min(radius, (y - nextArch) * .6), x + radius * .6, nextArch, right, nextArch);
      if (tip > 380) glints.push([x, y, radius]);
      start = end;
      arch = nextArch;
    }
  }
  ctx.lineTo(width + 20, 195);
  ctx.lineTo(width + 20, -20);
  ctx.closePath();
  ctx.fillStyle = '#f00';
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = '#0003';
  ctx.beginPath();
  for (let y = 154; y < 620; y += 23) {
    for (let x = y % 2 ? 12 : 0; x < width; x += 24) {
      const radius = Math.min(7, (y - 130) / 42);
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, Math.PI * 2);
    }
  }
  ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = '#0f08';
  for (const [x, y, radius] of glints) {
    ctx.lineWidth = radius * .21;
    ctx.beginPath();
    ctx.arc(x, y, radius * .63, 2, 2.98);
    ctx.stroke();
  }
  const mask = new THREE.CanvasTexture(canvas);
  mask.anisotropy = 4;
  return mask;
}

export function createInkColumn({ columnColour }) {
  const material = new THREE.MeshPhysicalNodeMaterial({ roughness: .81, metalness: 0, specularIntensity: .23 });
  const mask = dripMask();
  const maskHeight = uniform(1);
  const handY = uniform(.9);
  const leader = uniform(columnColour);

  const depth = float(CLIFF_DEPTH / 2).sub(positionGeometry.y);
  // Anchor the fade to the hand, even as the column turns or the safe area
  // changes. Keep the deck and the rounded lip in the leader's colour.
  const upper = mix(leader.mul(.48), color(COLUMN_COLOUR), .12);
  const fade = smoothstep(handY.sub(.30), handY.add(.04), screenUV.y).mul(smoothstep(.6, 1.6, depth));
  const tint = mix(color('#252334'), upper, fade.oneMinus().pow2());

  // Unwrap the four walls in order. Both axes use local geometry, so turning
  // the camera cannot stretch a drop or shift it to another part of the wall.
  const { x, z } = positionGeometry;
  const halfWidth = x.abs().max(z.abs()).max(PLATFORM_SIZE / 2 - PLATFORM_RADIUS);
  const across = x.sub(z).div(halfWidth.mul(2));
  const front = x.add(z).greaterThanEqual(0);
  const u = front.select(across.add(1), float(3).sub(across)).mul(.25);
  const v = depth.div(maskHeight).oneMinus();
  // Filter with continuous coordinates across the wrap to avoid a mip seam.
  const localUV = vec2(across.mul(.25), v);
  const direction = vec2(front.select(1, -1), 1);
  const stamp = texture(mask, vec2(u, v)).grad(dFdx(localUV).mul(direction), dFdy(localUV).mul(direction));

  // Keep dark player colours readable without washing out brighter ones.
  const lift = smoothstep(.025, .28, luminance(leader)).oneMinus();
  const ink = leader.mul(lift.mul(.65).add(1.32)).add(lift.mul(.09));
  const paint = color(INK_BASE).add(ink.mul(stamp.r)).add(color('#fff5c4').mul(stamp.g));
  // Balance the overhead light across the rounded lip while keeping cast shadows.
  const exposure = normalWorld.y.max(0).mul(1.22).add(1);
  const behindHand = smoothstep(handY.sub(.13), handY.sub(.025), screenUV.y);
  const coverage = stamp.a.mul(behindHand.mul(.96).oneMinus());
  material.colorNode = mix(tint, paint, coverage).div(exposure);
  material.emissiveNode = paint.mul(.16).mul(coverage);

  return {
    material, mask,
    resize(wallHeight, handScreenY) {
      // Size the principal drops to reach at least 3/7 of a face at rest.
      maskHeight.value = wallHeight * (3 / 7) * MASK_HEIGHT / 450;
      handY.value = handScreenY;
    },
  };
}

function droplets(side) {
  return `<div class="ink-droplets ${side}">
    <svg viewBox="-130 -130 260 260" fill="currentColor" stroke="#ffffffcc" stroke-width="2.1">
      <circle cx="104" cy="-55" r="7"/><circle cx="88" cy="28" r="5"/><circle cx="86" cy="88" r="11"/>
      <circle cx="113" cy="71" r="4"/><circle cx="56" cy="-84" r="4"/>
    </svg>
  </div>`;
}

export function createInkRush() {
  const root = document.createElement('div');
  root.className = 'ink-rush';
  root.setAttribute('aria-hidden', 'true');
  const stars = [[32, 38.6, 9], [72, 22.4, 15], [66, 24.4, 5], [6.4, 47.3, 6],
    [88, 49, 8], [44, 22.8, 6], [12.7, 83.7, 10], [93, 77.5, 15]];
  root.innerHTML = `<div class="ink-light human"></div><div class="ink-light computer"></div>
    <div class="ink-rays"></div>` + droplets('human') + droplets('computer') + stars.map(([x, y, size]) =>
    `<svg class="ink-star" viewBox="-14 -14 28 28" style="left:${x}%;top:${y}%;width:${size * 2.8}px;
      --period:${5 + Math.random() * 5}s;--phase:${-Math.random() * 10}s">
      <path fill="#fffbe1" stroke="#ffffff80" d="M0 -13 Q.75 -1.3 10 0 Q.75 1.3 0 13 Q-.75 1.3 -10 0 Q-.75 -1.3 0 -13Z"/>
    </svg>`).join('');
  document.body.prepend(root);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const columnColour = new THREE.Color(COLUMN_COLOUR);
  const from = columnColour.clone(), target = columnColour.clone();
  let colours, share = .5, elapsed = CHANGE_SECONDS;
  let leader = null;
  return {
    columnColour,
    start(players) {
      colours = players;
      const { human, computer } = players;
      root.style.setProperty('--left-ink', human);
      root.style.setProperty('--right-ink', computer);
    },
    score(scores) {
      const ratio = territoryShare(scores);
      if (ratio === share) return;
      share = ratio;
      root.style.setProperty('--share', ratio);
      const next = ratio === .5 ? null : ratio > .5 ? 'human' : 'computer';
      if (next === leader) return;
      leader = next;
      root.dataset.leader = leader ?? '';
      from.copy(columnColour);
      target.set(leader ? colours[leader] : COLUMN_COLOUR);
      elapsed = 0;
    },
    advance(delta) {
      if (elapsed >= CHANGE_SECONDS) return false;
      elapsed = motion.matches ? CHANGE_SECONDS : Math.min(CHANGE_SECONDS, elapsed + Math.min(delta, .1));
      const t = elapsed / CHANGE_SECONDS;
      const progress = t * t * (3 - 2 * t);
      columnColour.lerpColors(from, target, progress);
      return true;
    },
    dispose() { root.remove(); },
  };
}
