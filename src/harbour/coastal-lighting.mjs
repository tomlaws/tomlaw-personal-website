import * as T from 'three';

// Clear summer light: warm highlights and weaker blue fill retain sunny shape.
// Surface colours carry the pastels rather than a flat wash of ambient light.
export const DAYLIGHT = Object.freeze({
  sun: 4.2, sky: .46, rim: .16, environment: .56,
  sunPosition: Object.freeze([-12, 14, -8]),
  sunColour: '#fff1df', skyColour: '#dce8f5', groundColour: '#d4c5b8',
  rimColour: '#ffeedc',
});

export function createCoastalLighting(scene, world) {
  const sky = new T.HemisphereLight(DAYLIGHT.skyColour, DAYLIGHT.groundColour, DAYLIGHT.sky);
  const sun = new T.DirectionalLight(DAYLIGHT.sunColour, DAYLIGHT.sun); sun.position.set(...DAYLIGHT.sunPosition); sun.target.position.set(0, 0, 0); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: .1, far: 45 });
  sun.shadow.normalBias = .003; sun.shadow.bias = -.00004; sun.shadow.radius = 3.5; sun.shadow.blurSamples = 8;
  const rim = new T.DirectionalLight(DAYLIGHT.rimColour, DAYLIGHT.rim); rim.position.set(9, 7, -8);
  scene.add(sky, sun, sun.target, rim);
  const headlamps = world.cars.map(car => { const light = new T.SpotLight('#fff2c3', .35, 2, .45, .8, 2); scene.add(light, light.target); return { car, light }; });
  const from=new T.Vector3(),to=new T.Vector3();
  function update() {
    for (const { car, light } of headlamps) {
      // Keep the renderer's light count constant as traffic enters/leaves the
      // map. Toggling visibility changes every material's shader/pipeline.
      // Zero intensity has the same lighting result without runtime compilation.
      light.intensity=car.g.visible?(light.userData.nightIntensity??.35):0;
      light.position.copy(from.fromArray(car.g.userData.headlightPosition).applyMatrix4(car.g.matrixWorld));
      light.target.position.copy(to.fromArray(car.g.userData.headlightTarget).applyMatrix4(car.g.matrixWorld));
    }
  }
  function setDay(day) { sky.intensity = day ? DAYLIGHT.sky : .45; sun.intensity = day ? DAYLIGHT.sun : .55; sun.color.set(day ? DAYLIGHT.sunColour : '#a2b8df'); rim.intensity = day ? DAYLIGHT.rim : .5; update(); }
  return { sky, sun, rim, headlamps, update, setDay };
}
