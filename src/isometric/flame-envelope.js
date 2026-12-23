import { AdditiveBlending, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { float, materialColor, mix, normalView, positionLocal, smoothstep, uniform, vec2, vec3 } from 'three/tsl';

// One translucent, animated shell wraps the cube instead of facing the camera.
function createFlameEnvelope() {
  const time = uniform(0);
  const x = positionLocal.x, y = positionLocal.y, z = positionLocal.z;
  const drift = y.mul(5).sub(time.mul(2.8));
  const waves = x.mul(8).add(drift.sin().mul(1.5)).sin()
    .add(z.mul(8).add(drift.mul(.8).cos().mul(1.5)).sin()).mul(.5);
  const wisps = smoothstep(-.45, .65, waves);
  const rim = float(1).sub(normalView.z.abs()).pow(1.5);
  const material = new MeshBasicNodeMaterial({ color: '#ffffff', transparent: true,
    depthWrite: false, blending: AdditiveBlending });
  // Brighter, slightly pale cores separate the fire from the same-coloured cube.
  material.colorNode = mix(materialColor, vec3(1, 1, 1), float(.12).add(wisps.mul(.2)));
  material.opacityNode = float(.1).add(wisps.mul(.32)).add(rim.mul(.2));

  // Three tapered tips rise from the same shell, with a gently shifting centre.
  const top = smoothstep(.15, .48, y);
  const sway = time.mul(1.7).sin().mul(.045);
  const tip = (centreX, centreZ, radius, height) => {
    const distance = vec2(x.sub(float(centreX).add(sway)), z.sub(centreZ)).length();
    return float(1).sub(smoothstep(0, radius, distance)).pow(1.4).mul(height);
  };
  const crown = tip(-.25, -.13, .38, .48)
    .add(tip(.08, .15, .42, .68))
    .add(tip(.32, -.19, .30, .40)).add(.025);
  material.positionNode = positionLocal.add(vec3(0, top.mul(crown), 0));
  return { material, time };
}

// Reuse the shell geometry and clock across the hand, projectile and receivers.
// A slot keeps its material between shots, even if its previous body fell off.
export function createFlames(scene, geometry) {
  const { material, time } = createFlameEnvelope();
  const shells = [];
  let used = 0;
  function add(position, rotation, colour, scale = 1) {
    let mesh = shells[used];
    if (!mesh) {
      mesh = new Mesh(geometry, used ? material.clone() : material);
      mesh.name = 'fire-shell';
      mesh.frustumCulled = false;
      shells.push(mesh);
      scene.add(mesh);
    }
    used++;
    mesh.visible = true;
    mesh.position.copy(position);
    mesh.quaternion.copy(rotation);
    mesh.scale.setScalar(1.07 * scale);
    mesh.material.color.copy(colour);
  }
  return {
    begin(seconds) {
      time.value = seconds;
      used = 0;
    },
    add,
    preview(mesh, colour) {
      if (mesh.visible) add(mesh.position, mesh.quaternion, colour, mesh.scale.x);
    },
    end() {
      for (let i = used; i < shells.length; i++) shells[i].visible = false;
    },
  };
}
