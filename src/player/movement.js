import * as THREE from 'three';
export function createMovement({player,camera,held,physics,standingHeight}) {
const floorAt=physics.floorAt;
const walkVelocity = new THREE.Vector2();
let bobPhase = 0, bobOffset = 0;
function resetMotion() { walkVelocity.set(0,0); bobOffset=0; }
function updateWalk(dt,{active,yaw,collision}) {
  if (!active) { resetMotion(); return; }
  const beforeX=player.x, beforeZ=player.z;
  const side = +(held.has('KeyD') || held.has('ArrowRight')) - +(held.has('KeyA') || held.has('ArrowLeft'));
  const forward = +(held.has('KeyW') || held.has('ArrowUp')) - +(held.has('KeyS') || held.has('ArrowDown'));
  const len = Math.hypot(side, forward);
  const speed = held.has('ShiftLeft') || held.has('ShiftRight') ? 5.2 : 2.7;
  const tx = len ? (Math.cos(yaw)*side-Math.sin(yaw)*forward)/len*speed : 0;
  const tz = len ? (-Math.sin(yaw)*side-Math.cos(yaw)*forward)/len*speed : 0;
  walkVelocity.x=THREE.MathUtils.damp(walkVelocity.x,tx,len?16:22,dt);
  walkVelocity.y=THREE.MathUtils.damp(walkVelocity.y,tz,len?16:22,dt);
  if (!len && walkVelocity.lengthSq()<.0001) walkVelocity.set(0,0);
  const dx=walkVelocity.x*dt,dz=walkVelocity.y*dt;
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.04));
  function canMove(x,z) {
    if (!collision) return true;
    const floor=floorAt(x,z);
    if(physics.hasFloor() && (floor===null || floor-player.y+standingHeight>.18)) return false;
    return !physics.blocked(x,z,player.y,standingHeight,collision);
  }
  for(let i=0;i<steps;i++) {
    if(canMove(player.x+dx/steps,player.z)) player.x+=dx/steps;
    else walkVelocity.x=0;
    if(canMove(player.x,player.z+dz/steps)) player.z+=dz/steps;
    else walkVelocity.y=0;
  }
  const floor=floorAt(player.x,player.z);
  if(floor!==null) player.y=THREE.MathUtils.damp(player.y,floor+standingHeight,20,dt);
  const distance=Math.hypot(player.x-beforeX,player.z-beforeZ);
  bobPhase=(bobPhase+distance*9)%(Math.PI*2);
  bobOffset=THREE.MathUtils.damp(bobOffset,distance>.0001?Math.sin(bobPhase)*.025:0,14,dt);
  camera.position.copy(player);
  camera.position.y+=bobOffset;
}
return {resetMotion,updateWalk};
}
