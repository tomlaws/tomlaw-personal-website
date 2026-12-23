import { CanvasTexture, MeshPhysicalNodeMaterial } from 'three/webgpu';
import { attribute, bumpMap, color, float, mix, normalViewGeometry, normalWorld, positionGeometry, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';

export function createGrainTexture() {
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
    wetEdge, coverage,
  };
}

// The advancing ink replaces the frost and its transparency together. The
// face highlights use the cube's own UVs, with no refraction render pass.
function applyFrost(material, face, coverage, grain) {
  const line = smoothstep(.403, .498, face.x.max(face.y));
  const rim = smoothstep(.04, .53, normalViewGeometry.z.abs()).oneMinus();
  const edge = line.mul(.16).add(rim.mul(.16));
  const shine = uv().x.add(uv().y.mul(.42));
  const bands = smoothstep(.01, .13, shine.sub(.5).abs()).oneMinus()
    .add(smoothstep(.008, .035, shine.sub(.69).abs()).oneMinus().mul(.55));
  const top = normalWorld.y.max(0);
  const frost = mix(color('#dcecf5'), color('#fffefa'), top.mul(.42).add(edge.mul(.45)).clamp())
    .mul(grain.mul(.06).add(.98));
  const opacity = float(.48).add(top.mul(.07)).add(edge).add(bands.mul(.02)).clamp();
  const glint = vec3(.84, .95, 1).mul(edge.mul(.38).add(bands.mul(.03)).add(.065));
  material.transparent = true;
  material.depthWrite = false;
  material.ior = 1.47;
  material.colorNode = mix(frost, material.colorNode, coverage);
  material.opacityNode = mix(opacity, 1, coverage);
  material.roughnessNode = mix(.82, material.roughnessNode, coverage);
  material.specularIntensityNode = mix(.58, material.specularIntensityNode, coverage);
  material.emissiveNode = material.emissiveNode.add(glint.mul(coverage.oneMinus()));
}

export function createCubeMaterial(atlas, grainTexture, { preview, fireLight = vec3(0), arenaColour, frosted = false } = {}) {
  const number = preview?.number ?? attribute('cubeNumber', 'float');
  const mark = texture(atlas, vec2(uv().x.add(number).div(8), uv().y));
  const detail = texture(grainTexture, uv());
  const grain = detail.r.sub(.5);
  const { colour, heat, wetEdge, coverage } = preview ?? inkSurface(grain);
  const material = new MeshPhysicalNodeMaterial({ map: atlas, roughness: .61, metalness: 0, specularIntensity: .32 });
  // Ground the lower edges without adding a screen-space occlusion pass.
  const contact = preview ? float(1) : smoothstep(-.05, .83, positionWorld.y).mul(.26).add(.74);
  const face = uv().sub(.5).abs();
  const edge = smoothstep(.405, .5, face.x.max(face.y));
  const pigment = colour.mul(grain.mul(.13).add(.96)).mul(contact).mul(normalWorld.y.mul(.105).add(.92))
    .mul(float(1).sub(edge.mul(.035)));
  const numeral = float(1).sub(mark.r).mul(1.88).clamp();
  // Hand previews can be dimmed for depth, but that should not change which
  // engraving colour is chosen for the player's actual cube colour.
  const lightness = (preview?.contrastColour ?? colour).dot(vec3(.213, .715, .072));
  const dark = float(1).sub(smoothstep(.065, .18, lightness));
  const engraving = mix(pigment.mul(.31), vec3(.86, .9, .94), dark);
  // The active fire cube keeps its original matte finish under the translucent shell.
  material.colorNode = mix(mix(pigment, engraving, numeral), mark.rgb.mul(colour), heat);
  material.normalNode = bumpMap(mark, float(.035));
  material.roughnessNode = mix(preview ? float(.61) : float(.61).sub(wetEdge.mul(.34)), .93, heat);
  material.specularIntensityNode = mix(.32, .08, heat);
  if (preview) {
    // A little edge light keeps the darkest selectable colours visible against the column.
    const lift = smoothstep(.01, .095, lightness).oneMinus();
    material.emissiveNode = vec3(.12, .13, .16).mul(edge.add(.19)).mul(lift);
  } else {
    material.emissiveNode = fireLight.add(attribute('takeoverGlow', 'vec3').mul(mark.rgb));
    if (arenaColour) {
      // Shade the silhouette only when the cube blends into the surrounding ink.
      const match = smoothstep(.015, .22, colour.sub(uniform(arenaColour)).length()).oneMinus();
      const rim = edge.mul(smoothstep(.12, .74, normalViewGeometry.z.abs()).oneMinus())
        .mul(match).mul(heat.oneMinus());
      material.colorNode = material.colorNode.mul(rim.mul(dark.oneMinus()).mul(.25).oneMinus());
      material.emissiveNode = material.emissiveNode.add(vec3(.13, .14, .19).mul(rim).mul(dark));
    }
    if (frosted) applyFrost(material, face, coverage, grain);
  }
  return material;
}
