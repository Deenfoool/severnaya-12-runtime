import * as THREE from 'three';
function headGeometry() {
  const geometry = new THREE.BoxGeometry(.5, .5, .5);
  geometry.translate(0, -.25, 0);
  const uv = geometry.attributes.uv;
  // Standard Minecraft 64x64 skin: right, left, top, bottom, front, back.
  // BDEngine head front faces local -Z; Three.js box order is +X,-X,+Y,-Y,+Z,-Z.
  const regions = [[0, 8], [16, 8], [8, 0], [16, 0], [24, 8], [8, 8]];
  for (let face = 0; face < 6; face++) {
    const [x, y] = regions[face];
    for (let i = 0; i < 4; i++) {
      const j = face * 4 + i;
      const u = .0625 + uv.getX(j) * .875, v = .0625 + uv.getY(j) * .875;
      uv.setXY(j, (x + u * 8) / 64, (64 - y - 8 + v * 8) / 64);
    }
  }
  uv.needsUpdate = true;
  return geometry;
}
export const headBox = headGeometry();
export const blockBox = new THREE.BoxGeometry(1, 1, 1).translate(.5, .5, .5);
export function computeBounds(node) {
  const geometry = node.kind === 'head' ? headBox : blockBox;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return geometry.boundingBox.clone().applyMatrix4(node.matrix);
}
