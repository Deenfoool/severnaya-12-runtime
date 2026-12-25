import * as THREE from 'three';
export function tickDoors(interactables,dt) {
  for (const door of interactables) {
    const angle = Number(door.info?.properties?.openAngle ?? 90);
    const ms = Number(door.info?.properties?.durationMs ?? 550);
    const target = door.open ? THREE.MathUtils.degToRad(Number.isFinite(angle) ? angle : 90) : 0;
    const duration = Math.max(.15, Number.isFinite(ms) ? ms / 1000 : .55);
    const step = dt * Math.abs(THREE.MathUtils.degToRad(Number.isFinite(angle) ? angle : 90)) / duration;
    const delta = THREE.MathUtils.clamp(target - door.spin.rotation.y, -step, step);
    door.spin.rotation.y += delta;
  }
}
