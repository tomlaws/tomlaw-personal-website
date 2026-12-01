import {BufferGeometry,Float32BufferAttribute,Mesh,ShadowMaterial,DoubleSide,Vector3,MathUtils} from 'three';
import {HOME_OFFSET} from './camera-home.mjs';

// Three soft ribbons approximate illuminated harbour air. They use the normal
// scene depth and existing sun atlas, so buildings interrupt the shafts. One
// transparent draw per view; no volume march, light, texture or offscreen pass.
export function createSunshine(scene,lighting,{material=createSunshineMaterial()}={}) {
  const geometry=new BufferGeometry(),positions=new Float32Array(36),uvs=[];
  for(let i=0;i<3;i++)uvs.push(0,0,1,0,0,1,1,1);
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2));
  geometry.setIndex([0,1,2,2,1,3,4,5,6,6,5,7,8,9,10,10,9,11]);
  const mesh=new Mesh(geometry,material);mesh.name='Sunlit harbour air';
  mesh.receiveShadow=true;mesh.castShadow=false;mesh.renderOrder=5;scene.add(mesh);
  const direction=new Vector3(),side=new Vector3(),point=new Vector3();
  const feet=[[-5,.85,9,3.8,17],[2,3.2,-4,3,11],[7,.85,5,2,17]];
  let day=0,strength=1,lastFactor=1;
  function setTime(night){
    day=1-MathUtils.smoothstep(night,.08,.60);mesh.visible=day>0;
    direction.copy(lighting.sun.position).sub(lighting.sun.target.position).normalize();
    side.crossVectors(direction,HOME_OFFSET).normalize();
    let vertex=0;
    for(const[x,y,z,width,length]of feet)for(const[across,along]of[[-.5,0],[.5,0],[-.5,1],[.5,1]]){
      point.set(x,y,z).addScaledVector(direction,along*length).addScaledVector(side,across*width);
      geometry.attributes.position.setXYZ(vertex++,point.x,point.y,point.z);
    }
    geometry.attributes.position.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingSphere();
    update(lastFactor);
  }
  function update(factor=1){
    lastFactor=factor;material.opacity=.095*day*factor*strength;
    mesh.visible=material.opacity>0;
    material.userData.sunshineShadowStrength.value=lighting.sun.shadow.intensity;
  }
  return {mesh,setTime,update,setStrength(value){strength=MathUtils.clamp(value,0,2);update(lastFactor);},
    dispose(){scene.remove(mesh);geometry.dispose();material.dispose();}};
}

export function createSunshineMaterial(){
  const material=new ShadowMaterial({color:'#fff4db',opacity:0,side:DoubleSide,depthWrite:false,fog:false});
  material.name='Occluded sunlit air';material.color.multiplyScalar(3);material.forceSinglePass=true;
  const shadowStrength={value:1};material.userData.sunshineShadowStrength=shadowStrength;
  material.onBeforeCompile=shader=>{
    shader.uniforms.sunshineShadowStrength=shadowStrength;
    shader.vertexShader='varying vec2 vSunshineUV;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvSunshineUV=uv;');
    shader.fragmentShader='varying vec2 vSunshineUV;uniform float sunshineShadowStrength;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );',`
      float across=1.-smoothstep(.08,.5,abs(vSunshineUV.x-.5));
      float along=smoothstep(0.,.14,vSunshineUV.y)*(1.-smoothstep(.68,1.,vSunshineUV.y));
      float shape=across*across*along;
      if(shape<.005)discard;
      float visibility=clamp((getShadowMask()-(1.-sunshineShadowStrength))/max(sunshineShadowStrength,.001),0.,1.);
      gl_FragColor=vec4(color,opacity*shape*visibility);`);
  };
  material.customProgramCacheKey=()=> 'sunlit-air-v1';
  return material;
}
