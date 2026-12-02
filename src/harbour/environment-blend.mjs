import {environmentBalance} from './atmosphere-palette.mjs';
import * as T from 'three';

// Blend prefiltered radiance, keeping every roughness level continuous at dusk.
// Only redraw on slider input; there is no extra per-frame reflection capture.
export function createEnvironmentBlend(renderer,day,night){
  const target=new T.WebGLRenderTarget(day.image.width,day.image.height,{type:T.HalfFloatType,depthBuffer:false});
  target.texture.mapping=day.mapping;
  const uniforms={day:{value:day},night:{value:night},amount:{value:0},balance:{value:new T.Color(1,1,1)},harmony:{value:0}};
  const material=new T.ShaderMaterial({uniforms,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'uniform sampler2D day,night;uniform float amount,harmony;uniform vec3 balance;varying vec2 vUv;void main(){vec4 radiance=mix(texture2D(day,vUv),texture2D(night,vUv),amount);float luminance=dot(radiance.rgb,vec3(.2126,.7152,.0722));radiance.rgb=mix(radiance.rgb,vec3(luminance)*balance,harmony);gl_FragColor=radiance;}'});
  const scene=new T.Scene();scene.add(new T.Mesh(new T.PlaneGeometry(2,2),material));
  const camera=new T.Camera();
  function update(amount,altitude){const tint=environmentBalance(amount,altitude);uniforms.balance.value.copy(tint.colour);uniforms.harmony.value=tint.blend;uniforms.amount.value=amount;const previous=renderer.getRenderTarget();renderer.setRenderTarget(target);renderer.render(scene,camera);renderer.setRenderTarget(previous);}
  update(0);return {texture:target.texture,update,
    dispose(){target.dispose();material.dispose();scene.children[0].geometry.dispose();}};
}
