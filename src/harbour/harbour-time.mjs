import * as T from 'three';
import {windowScheduleTime,windowIsOn} from './window-occupancy.mjs';
import {WHEEL_LIGHT_COLOUR} from './wheel-uplights.mjs';
import {TRAM_TRACK_LIGHTS,tramTrackLightPose} from './tram-track-mist.mjs';
import {createNightLightBreathing,nightLightGroup} from './night-light-breathing.mjs';
import {cloudSunFactor} from './cloud-sunlight.mjs';
import {DAYLIGHT} from './coastal-lighting.mjs';
import {solarColour} from './solar-colour.mjs';
import {skyTint,nightWaterGain} from './atmosphere-palette.mjs';
import {createSummerPalette,SUMMER_WATER} from './summer-palette.mjs';

export function createHarbourTime(scene,world,lighting){
  const summerPalette=createSummerPalette(world);
  const nightSunPosition=new T.Vector3(-6,4,9);
  let sunBase=lighting.sun.intensity,solarNight=0;
  const occupancyUniform={value:1};
  const scheduledWindows=new Set();
  const night={value:0},windowUniforms=new Map(),breathing=createNightLightBreathing();
  let lastElapsed=0,lastMotion=true;
  const materials=new Set(),softWindows=new Set();
  world.root.traverse(object=>{if(object.isMesh)for(const material of Array.isArray(object.material)?object.material:[object.material]){
    if(material.isMeshStandardMaterial&&object.geometry.attributes.harbourEmission)materials.add(material);
    if(object.geometry.attributes.harbourLightUV)softWindows.add(material);
    if(object.geometry.attributes.harbourOccupancy)scheduledWindows.add(material);
  }});
  for(const material of materials){
    const windowState={value:0};windowUniforms.set(material,windowState);
    const soften=softWindows.has(material);
    const wheelRange=material.userData.wheelUplightRange;
    const scheduled=scheduledWindows.has(material);
    material.onBeforeCompile=shader=>{
      shader.uniforms.harbourNight=windowState;
      shader.vertexShader='attribute vec3 harbourEmission;varying vec3 vHarbourEmission;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        vHarbourEmission=harbourEmission;`);
      shader.fragmentShader='uniform float harbourNight;varying vec3 vHarbourEmission;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        totalEmissiveRadiance+=vHarbourEmission*harbourNight;`);
      if(scheduled){
        shader.uniforms.harbourOccupancyTime=occupancyUniform;
        shader.vertexShader='attribute vec2 harbourOccupancy;uniform float harbourOccupancyTime;\n'+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace('vHarbourEmission=harbourEmission;',
          'vHarbourEmission=harbourEmission;vHarbourEmission*=1.-step(harbourOccupancy.x,harbourOccupancyTime)*(1.-step(harbourOccupancy.y,harbourOccupancyTime));');
      }
      if(soften){
        shader.vertexShader='attribute vec2 harbourLightUV;attribute float harbourRoundWindow;varying vec2 vHarbourLightUV;varying float vHarbourRoundWindow;\n'+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace('vHarbourEmission=harbourEmission;',
          'vHarbourEmission=harbourEmission;vHarbourLightUV=harbourLightUV;vHarbourRoundWindow=harbourRoundWindow;');
        shader.fragmentShader='varying vec2 vHarbourLightUV;varying float vHarbourRoundWindow;\n'+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace('totalEmissiveRadiance+=vHarbourEmission*harbourNight;',`
          vec2 paneEdge=min(vHarbourLightUV,1.-vHarbourLightUV);
          float diffusion=smoothstep(0.,.20,paneEdge.x)*smoothstep(0.,.18,paneEdge.y);
          float roundDiffusion=1.-smoothstep(.34,.50,length(vHarbourLightUV-.5));
          diffusion=mix(diffusion,roundDiffusion,step(.5,vHarbourRoundWindow));
          totalEmissiveRadiance+=vHarbourEmission*harbourNight*diffusion;`);
      }
      if(wheelRange){
        shader.uniforms.harbourWheelRange={value:new T.Vector2(...wheelRange)};
        shader.vertexShader='varying float vWheelWorldY;\n'+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace('vHarbourEmission=harbourEmission;',
          'vHarbourEmission=harbourEmission;vWheelWorldY=(modelMatrix*vec4(transformed,1.)).y;');
        shader.fragmentShader='varying float vWheelWorldY;uniform vec2 harbourWheelRange;\n'+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace('totalEmissiveRadiance+=vHarbourEmission*harbourNight;',
          'totalEmissiveRadiance+=vHarbourEmission*harbourNight*mix(1.,.65,smoothstep(harbourWheelRange.x,harbourWheelRange.y,vWheelWorldY));');
      }
    };
    material.customProgramCacheKey=()=> 'harbour-original-glazing-light-v6-'+soften+'-'+Boolean(wheelRange)+'-'+scheduled;material.needsUpdate=true;
  }
  world.root.traverse(object=>{
    if(!object.isMesh||object.geometry.hasAttribute('harbourOccupancy'))return;
    if((Array.isArray(object.material)?object.material:[object.material]).some(material=>scheduledWindows.has(material)))
      object.geometry.setAttribute('harbourOccupancy',new T.Float32BufferAttribute(new Float32Array(object.geometry.attributes.position.count*2).fill(1),2));
  });
  const lamps=(world.root.userData.streetLamps??[]).map(position=>{
    const light=new T.PointLight('#ffdfb5',0,4.5,2);light.position.copy(position);scene.add(light);return light;
  });
  // The low Jardine House spill burned a bright patch into its base. Keep
  // its circular window emission and the other buildings' existing spill.
  const windowSpillSources=(world.root.userData.windowSpillSources??[]).filter(source=>source.buildingName!=='Jardine House');
  const windowSpill=windowSpillSources.map(({position,colour})=>{
    const light=new T.PointLight(colour,0,2.4,2);light.name='Coloured window spill';light.position.copy(position);scene.add(light);return light;
  });
  const peak=world.buildings.find(building=>building.name==='The Peak Tower');
  const peakEntrance=new T.PointLight('#e5eeff',0,4.5,2);
  peakEntrance.name='Peak Tower entrance light';
  // Stand farther off the facade so the inverse-square falloff washes the
  // entrance evenly instead of blowing out the concrete between the columns.
  peakEntrance.position.copy(peak.group.localToWorld(new T.Vector3(0,1.45,peak.depth/2+.95)));
  scene.add(peakEntrance);
  const peakAtrium=[-.48,.48].map(x=>{
    const light=new T.PointLight('#e2edff',0,3.2,1);
    light.name='Peak Tower atrium wash';
    light.position.copy(peak.group.localToWorld(new T.Vector3(x,1.0,0)));
    scene.add(light);return light;
  });
  const wheelCentre=world.observationWheel.group.getWorldPosition(new T.Vector3());
  const wheelUplights=[-1,1].map(side=>{
    const light=new T.SpotLight(WHEEL_LIGHT_COLOUR,0,6.2,.58,1,1.8);
    light.name='Wheel upward floodlight';
    light.position.copy(wheelCentre).add(new T.Vector3(side*.53,-2.42,.48));
    light.target.position.copy(wheelCentre).add(new T.Vector3(side*1.25,.85,0));
    scene.add(light,light.target);return light;
  });
  // The upward cones miss the low cabin sides. A soft, bounded red bounce
  // above the footing catches their shells as they pass, fading with height.
  const wheelCabinFill=new T.PointLight(WHEEL_LIGHT_COLOUR,0,3.0,0);
  wheelCabinFill.name='Wheel soft red cabin fill';
  wheelCabinFill.position.copy(wheelCentre).add(new T.Vector3(0,-2.1,.75));
  scene.add(wheelCabinFill);
  const trackLights=TRAM_TRACK_LIGHTS.map(lamp=>{
    const {position}=tramTrackLightPose(world.peakTram.route,lamp);
    // Use a broad near-field wash with a smooth range cutoff. Inverse-distance
    // attenuation made these low fixtures burn a small bright spot into the hill.
    // Paired loop lights share their output, keeping the whole loop balanced.
    position.y+=world.land.rise+.34;
    const light=new T.PointLight('#ffe0a6',0,4.4,0);
    light.userData.washGain=lamp.gain;light.name='Peak Tram mountainside wash';light.position.copy(world.root.localToWorld(position));
    scene.add(light);return light;
  });
  const wheelMist=new Set(),trackMist=new Set();world.root.traverse(object=>{
    if(object.isMesh&&object.material.name==='Wheel soft uplight mist')wheelMist.add(object.material);
    if(object.isMesh&&object.material.name==='Peak Tram soft track mist')trackMist.add(object.material);
  });
  // A small, shadowless ceiling wash follows each carriage, keeping the light
  // even along the train as the articulated bodies follow different grades.
  const tramInteriors=world.peakTram.cars.flatMap(car=>car.cabins.map(({body})=>{
    let light=body.getObjectByName('Peak Tram interior ceiling wash');
    if(!light){
      light=new T.PointLight('#ffdfa1',0,1.35,1.5);
      light.name='Peak Tram interior ceiling wash';light.position.set(0,.82,0);body.add(light);
    }
    return light;
  }));
  const localLights=[...lamps,...windowSpill,peakEntrance,...peakAtrium,...wheelUplights,wheelCabinFill,...trackLights,...tramInteriors];
  // Shared batches retain their materials. Modulate their existing per-material
  // night uniform and emission gain, keeping daytime/reflected sky/water steady.
  const excluded=new Set([world.materials.sea,world.ocean.sides.material,world.ocean.upper.material]);
  for(const {g} of [...world.cars,...world.boats])g.traverse(object=>{
    for(const material of Array.isArray(object.material)?object.material:[object.material])if(material)excluded.add(material);
  });
  const finishes=new Set();world.root.traverse(object=>{
    if(object.isMesh)for(const material of Array.isArray(object.material)?object.material:[object.material])if(material)finishes.add(material);
  });
  for(const material of finishes){
    // The warm finish is shared by street lenses and a small ferry trim.
    // Keep one finish/batch; passenger glazing and vehicle lights stay separate.
    if(excluded.has(material)&&material!==world.materials.warm)continue;
    const group=material===world.materials.warm?'street':
      [world.materials.teal,world.materials.pink].includes(material)?'neon':nightLightGroup(material.name);
    if(windowUniforms.has(material))breathing.bind(windowUniforms.get(material),'value',group);
    if(material.emissive?.toArray().some(value=>value>0))breathing.bind(material,'emissiveIntensity',group);
  }
  for(const light of lamps)breathing.bind(light,'intensity','street');
  for(let i=0;i<windowSpill.length;i++){
    const source=windowSpillSources[i];
    breathing.bind(windowSpill[i],'intensity',nightLightGroup(source.buildingName));
  }
  for(const light of [peakEntrance,...peakAtrium])breathing.bind(light,'intensity','peak');
  for(const light of [...wheelUplights,wheelCabinFill])breathing.bind(light,'intensity','wheel');
  for(const light of [...trackLights,...tramInteriors])breathing.bind(light,'intensity','tram');
  for(const material of wheelMist)breathing.bind(material,'opacity','wheel');
  for(const material of trackMist)breathing.bind(material,'opacity','tram');
  const waterBase=world.materials.sea.emissiveIntensity,waterSideBase=world.ocean.sides.material.emissiveIntensity;
  const waterMaterials=[world.materials.sea,world.ocean.sides.material,world.ocean.upper.material];
  const waterDayColours=SUMMER_WATER.map(colour=>new T.Color(colour));
  const waterNightColours=['#35677c','#35677c','#528fa7'].map(colour=>new T.Color(colour));
  function set(amount,altitude){
    breathing.restore();
    const t=T.MathUtils.clamp(amount,0,1);
    summerPalette.set(t);
    const atmosphere=skyTint(t,altitude);
    const windows=T.MathUtils.smoothstep(t,.30,.85);night.value=windows;
    for(const state of windowUniforms.values())state.value=windows;
    world.materials.warm.emissiveIntensity=T.MathUtils.lerp(.55,2.4,t);
    world.materials.teal.emissiveIntensity=T.MathUtils.lerp(.60,1.3,t);
    world.materials.pink.emissiveIntensity=T.MathUtils.lerp(.55,1.5,t);
    lighting.sky.intensity=T.MathUtils.lerp(DAYLIGHT.sky,.23,t);
    lighting.sky.color.set(DAYLIGHT.skyColour).lerp(new T.Color('#647dab'),t).lerp(atmosphere.colour,atmosphere.warmth*.32);
    lighting.sky.groundColor.set(DAYLIGHT.groundColour).lerp(new T.Color('#31384c'),t).lerp(atmosphere.colour,atmosphere.warmth*.15);
    sunBase=T.MathUtils.lerp(DAYLIGHT.sun,.23,t);solarNight=t;
    lighting.sun.intensity=sunBase;
    solarColour(t,altitude,lighting.sun.color);
    lighting.sun.position.set(...DAYLIGHT.sunPosition).lerp(nightSunPosition,t);
    lighting.sun.shadow.intensity=T.MathUtils.lerp(DAYLIGHT.shadowIntensity,1,t);
    // Rotate the existing sky radiance with the key light, reusing the packed
    // environment rather than generating another texture. Night returns to 0.
    scene.environmentRotation.y=Math.atan2(lighting.sun.position.x,lighting.sun.position.z)-Math.atan2(-6,9);
    lighting.rim.intensity=T.MathUtils.lerp(DAYLIGHT.rim,.30,t);
    lighting.rim.color.set(DAYLIGHT.rimColour).lerp(new T.Color('#c8e7f3'),t);
    lamps.forEach(light=>light.intensity=windows*5);
    windowSpill.forEach(light=>light.intensity=windows*2.8);
    peakEntrance.intensity=windows*2;
    peakAtrium.forEach(light=>light.intensity=windows*1.6);
    wheelUplights.forEach(light=>light.intensity=windows*5);
    wheelCabinFill.intensity=windows*1.5;
    wheelMist.forEach(material=>material.opacity=windows*.075);
    trackLights.forEach(light=>light.intensity=windows*1.75*light.userData.washGain);
    trackMist.forEach(material=>material.opacity=windows*.065*material.userData.trackMistGain);
    tramInteriors.forEach(light=>light.intensity=windows*.55);
    // These are wholly inactive in daylight. Keep traffic lights stable as
    // cars move, but remove zero-output night lights from the daylight shader.
    // This switches only at dawn/dusk, never on individual animation frames.
    localLights.forEach(light=>light.visible=light.intensity>0);
    for(const [key,gain] of Object.entries({tramWindow:.26,tramInteriorWood:.20,tramInteriorFloor:.25,
      tramCeilingLight:1.8,tramGuideLight:.7,tramBallast:0,tramRail:0,tramSleeper:0})){
      world.materials[key].emissiveIntensity=windows*gain;
    }
    lighting.headlamps.forEach(({light})=>light.userData.nightIntensity=.10+windows*1.6);
    lighting.update();
    world.cars.forEach(car=>car.g.userData.setNight(t));
    world.boats.forEach(boat=>boat.g.userData.setNight?.(windows));
    world.materials.hkcecGlass.emissiveIntensity=0;
    world.materials.bocFrame.emissiveIntensity=windows*2;
    world.materials.bocMast.emissiveIntensity=windows*2.5;
    world.materials.peakFascia.emissiveIntensity=0;
    const waterGain=nightWaterGain(t);
    world.materials.sea.emissiveIntensity=waterBase*(1-t*.8)*waterGain;
    world.ocean.sides.material.emissiveIntensity=waterSideBase*waterGain;
    const waterSky=atmosphere;
    waterMaterials.forEach((material,index)=>material.color.copy(waterDayColours[index]).lerp(waterNightColours[index],t)
      .lerp(waterSky.colour,waterSky.warmth*[.10,.07,.32][index]).multiplyScalar(waterGain));
    breathing.capture(t);updateNight(lastElapsed,lastMotion);
  }
  function updateSun(elapsed,motion=true){
    const factor=cloudSunFactor(elapsed,solarNight,motion);
    lighting.sun.intensity=sunBase*factor;
    return factor;
  }
  function updateNight(elapsed,motion=true){
    lastElapsed=elapsed;lastMotion=motion;breathing.update(elapsed,motion);
    windowSpill.forEach((light,i)=>{if(!windowIsOn(windowSpillSources[i].schedule,occupancyUniform.value))light.intensity=0;});
  }
  function setClock(clock){
    const next=windowScheduleTime(clock);if(next===occupancyUniform.value)return false;
    occupancyUniform.value=next;updateNight(lastElapsed,lastMotion);return true;
  }
  return {set,setClock,occupancyUniform,updateSun,updateNight,setProject(group,elapsed){breathing.setProject(group,elapsed);updateNight(elapsed,lastMotion);},windowUniform:night,windowUniforms,lamps,wheelUplights,wheelCabinFill,tramInteriors,trackLights};
}
