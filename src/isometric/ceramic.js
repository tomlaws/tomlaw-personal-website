import { CanvasTexture, MeshPhysicalNodeMaterial } from 'three/webgpu';
import { attribute, bumpMap, float, mix, normalWorld, positionGeometry, positionWorld, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl';

// Pack the porcelain grain, ember halo and hot hairlines into one linear sample.
// Keep the centre of each face clear for the engraved numeral.
export function createGlazeTexture() {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 128;
  const ctx = tile.getContext('2d');
  const grain = ctx.createImageData(128, 128);
  let seed = 392;
  for (let i = 0; i < grain.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    grain.data[i] = seed >>> 24;
    grain.data[i + 3] = 255;
  }
  ctx.putImageData(grain, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = ctx.lineCap = 'round';
  const cracks = new Path2D(
    'M0 30 L17 35 26 24 36 25 49 0 M26 24 L21 13 24 4 M17 35 L24 46 21 61 30 66 ' +
    'M86 0 L79 13 99 26 94 40 105 48 111 64 128 69 M99 26 L117 19 128 30 M105 48 L110 38 ' +
    'M0 69 L13 79 11 90 32 104 42 96 51 111 49 128 M13 79 L26 75 M32 104 L28 116 ' +
    'M86 128 L82 114 100 105 98 88 112 90 128 80 M100 105 L119 113 M98 88 L104 74');
  for (const [width, colour] of [[14, '#001600'], [6, '#004500'], [2.9, '#00cc00'], [1.5, '#0000ff']]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke(cracks);
  }
  return new CanvasTexture(tile);
}

// Extend past both ends so the feathered border clears every corner.
export function stainRadius(progress, origin) {
  if (progress >= 1) return 2;
  const corner = origin ? Math.hypot(.5 + Math.abs(origin.x), .5 + Math.abs(origin.y), .5 + Math.abs(origin.z)) : Math.sqrt(.75);
  return progress * (corner + .4) - .2;
}

// Evaluate the stain in the untransformed cube so it wraps around edges and
// stays attached through rotation. The contact and radius are in cube units.
function inkSurface(grain) {
  const start = attribute('inkStart', 'vec4');
  const finish = attribute('inkFinish', 'vec4');
  const origin = attribute('inkOrigin', 'vec3');
  const p = positionGeometry;
  const wobble = p.dot(vec3(9, 7, -4)).sin().mul(p.dot(vec3(-5, 12, 8)).sin()).mul(.052)
    .add(p.dot(vec3(18, -11, 21)).sin().mul(.021)).add(grain.mul(.09));
  const distance = p.sub(origin).length().add(wobble);
  const front = start.w.sub(distance);
  const coverage = smoothstep(-.066, .066, front);
  const wetEdge = float(1).sub(smoothstep(.005, .095, front.abs()));
  return {
    colour: mix(start.rgb, finish.rgb, coverage).mul(float(1).sub(wetEdge.mul(.23))),
    heat: finish.w.mul(coverage),
    wetEdge,
  };
}

export function ceramicMaterial(atlas, glaze, pulse, preview) {
  const number = preview?.number ?? attribute('cubeNumber', 'float');
  const mark = texture(atlas, vec2(uv().x.add(number).div(8), uv().y));
  const detail = texture(glaze, uv());
  const grain = detail.r.sub(.5);
  const { colour, heat, wetEdge } = preview ?? inkSurface(grain);
  const material = new MeshPhysicalNodeMaterial({ map: atlas, roughness: .61, metalness: 0, specularIntensity: .32 });
  // Ground the lower edges without adding a screen-space occlusion pass.
  const contact = preview ? float(1) : smoothstep(-.05, .83, positionWorld.y).mul(.26).add(.74);
  const face = uv().sub(.5).abs();
  const edge = smoothstep(.405, .5, face.x.max(face.y));
  const pigment = colour.mul(grain.mul(.13).add(.96)).mul(contact).mul(normalWorld.y.mul(.105).add(.92))
    .mul(float(1).sub(edge.mul(.075)));
  const numeral = float(1).sub(mark.r).mul(1.88).clamp();
  const dark = float(1).sub(smoothstep(.065, .18, colour.dot(vec3(.213, .715, .072))));
  const engraving = mix(pigment.mul(.31), vec3(.86, .9, .94), dark);
  const heatMask = heat.mul(float(1).sub(numeral));
  const glow = vec3(1, .095, .003).mul(detail.g).add(vec3(1, .78, .23).mul(detail.b));
  material.colorNode = mix(pigment, engraving, numeral).mul(float(1).sub(detail.g.mul(heatMask).mul(.74)));
  material.normalNode = bumpMap(mark, float(.035));
  material.emissiveNode = glow.mul(heatMask).mul(pulse);
  if (!preview) {
    material.roughnessNode = float(.61).sub(wetEdge.mul(.34));
    material.emissiveNode = material.emissiveNode.add(attribute('takeoverGlow', 'vec3').mul(mark.rgb));
  }
  return material;
}
