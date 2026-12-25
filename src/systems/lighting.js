import * as THREE from 'three';
export function createLighting(scene,renderer) {
const hemi = new THREE.HemisphereLight('#cfebf3', '#65594e', 2.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#e4e6d7', 2.6);
sun.position.set(-25, 45, 20);
scene.add(sun);
const testLights = [];
function configure(data,center,size) {
  for(const light of testLights) {
    scene.remove(light);
    light.shadow.dispose();
    light.dispose();
    if(light.isSpotLight) scene.remove(light.target);
  }
  testLights.length=0;
  const number=(v,fallback,min,max)=>{
    const n=Number(v);
    return v==null||v===''||!Number.isFinite(n)?fallback:THREE.MathUtils.clamp(n,min,max);
  };
  const markers=data.markers.filter(m=>['point','spot','light'].includes(String(m.properties.type).toLowerCase()));
  const specs=markers.length?markers.slice(0,16):[
    {position:new THREE.Vector3(center.x-size.x*.22,2.3,center.z),properties:{color:'#ffd29c',brightness:34,distance:16}},
    {position:new THREE.Vector3(center.x+size.x*.2,2.3,center.z),properties:{color:'#9cd5ee',brightness:27,distance:14}}
  ];
  for(const m of specs) {
    const p=m.properties;
    const color=new THREE.Color('#fff0d5');
    if(typeof p.color==='string' && /^#[0-9a-f]{6}$/i.test(p.color)) color.set(p.color);
    const intensity=number(p.brightness,20,0,500);
    const distance=number(p.distance,8,.2,40);
    const spot=String(p.type).toLowerCase()==='spot';
    const light=spot?new THREE.SpotLight(color,intensity,distance,THREE.MathUtils.degToRad(number(p.angle,90,2,170)/2),.25,2):new THREE.PointLight(color,intensity,distance,2);
    light.position.copy(m.position);
    if(spot) {
      light.target.position.copy(m.position).add(new THREE.Vector3(number(p.dirX,0,-1,1),number(p.dirY,-1,-1,1),number(p.dirZ,0,-1,1)));
      scene.add(light.target);
    }
    light.userData={baseIntensity:intensity,group:String(p.group||'main'),flicker:p.flicker===true||p.flicker==='true',phase:testLights.length*2.37};
    light.shadow.mapSize.set(512,512);
    light.shadow.camera.near=.08;
    light.shadow.camera.far=distance;
    light.shadow.bias=-.00015;
    light.shadow.normalBias=.015;
    scene.add(light);
    testLights.push(light);
  }
  return testLights.length;
}
function update({quality,enabled,power,interior},modelRoot) {
  renderer.shadowMap.enabled=quality!=='off';
  for(const [i,light] of testLights.entries()) {
    light.visible=enabled && (power || light.userData.group==='emergency');
    light.castShadow=quality!=='off' && i<4;
    const size=quality==='high'?1024:512;
    if(light.shadow.mapSize.x!==size) {
      light.shadow.map?.dispose(); light.shadow.map=null;
      light.shadow.mapSize.set(size,size);
    }
    light.shadow.needsUpdate=true;
  }
  hemi.intensity=interior?.22:2;
  sun.intensity=interior?0:2.6;
  modelRoot?.traverse(o=>{if(o.isMesh) o.material.needsUpdate=true;});
}

function tick(now) {
  for(const light of testLights) {
    const u=light.userData;
    light.intensity=u.baseIntensity*(u.flicker? .94+.06*Math.sin(now*.043+u.phase)*Math.sin(now*.017+u.phase):1);
  }
}
return {configure,update,tick};
}
