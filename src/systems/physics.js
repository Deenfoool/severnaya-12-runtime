import {indexBox,nearby} from '../core/spatial-grid.js';
export function createPhysics() {
const wallGrid=new Map(),floorGrid=new Map();
let interactables=[],floorBoxes=[];
function setLevel(level){wallGrid.clear();floorGrid.clear();interactables=level.interactables;floorBoxes=level.floorBoxes;for(const b of level.colliders) indexBox(wallGrid,b);for(const b of floorBoxes) indexBox(floorGrid,b);}
function floorAt(x,z) {
  let y = -Infinity;
  for (const b of nearby(floorGrid,x,z)) if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z) y = Math.max(y,b.max.y);
  return Number.isFinite(y) ? y : null;
}
function blocked(x,z,eyeY,standingHeight,enabled=true) {
  if (!enabled) return false;
  const r = .22;
  for (const b of nearby(wallGrid,x,z,r)) {
    if (b.max.y < eyeY - standingHeight + .15 || b.min.y > eyeY + .15) continue;
    if (x + r > b.min.x && x - r < b.max.x && z + r > b.min.z && z - r < b.max.z) return true;
  }
  for (const door of interactables) {
    door.pivot.updateWorldMatrix(true,true);
    for (const mesh of door.spin.children) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const b = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
      if (b.max.y > eyeY-standingHeight+.15 && b.min.y < eyeY+.15 && x+r>b.min.x && x-r<b.max.x && z+r>b.min.z && z-r<b.max.z) return true;
    }
  }
  return false;
}
return {setLevel,floorAt,blocked,hasFloor:()=>floorBoxes.length>0};
}
