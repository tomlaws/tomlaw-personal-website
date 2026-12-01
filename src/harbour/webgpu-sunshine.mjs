import {ShadowNodeMaterial,DoubleSide} from 'three/webgpu';
import {Fn,uv,smoothstep,float,reference,uniform,diffuseColor,If,Discard} from 'three/tsl';

class SunlitAirMaterial extends ShadowNodeMaterial{
  setupLightingModel(){
    const model=super.setupLightingModel(),gain=this.userData.sunshineShadowStrength;
    model.finish=({context})=>{
      const visibility=model.shadowNode.sub(float(1).sub(gain)).div(gain.max(.001)).clamp(0,1);
      diffuseColor.a.mulAssign(visibility);context.outgoingLight.rgb.assign(diffuseColor.rgb);
    };
    return model;
  }
}

export function createNodeSunshineMaterial(){
  const material=new SunlitAirMaterial({color:'#fff4db',opacity:0,side:DoubleSide,depthWrite:false,fog:false});
  material.name='Occluded native sunlit air';material.color.multiplyScalar(3);material.forceSinglePass=true;
  material.userData.sunshineShadowStrength=uniform(1);
  material.opacityNode=Fn(()=>{
    const across=smoothstep(.08,.5,uv().x.sub(.5).abs()).oneMinus();
    const along=smoothstep(0,.14,uv().y).mul(smoothstep(.68,1,uv().y).oneMinus());
    const shape=across.mul(across).mul(along);
    If(shape.lessThan(.005),()=>Discard());
    return reference('opacity','float',material).mul(shape);
  })();
  return material;
}
