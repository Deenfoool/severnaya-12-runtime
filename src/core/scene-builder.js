import * as THREE from 'three';
import {headBox,blockBox,computeBounds} from '../bde/geometry.js';
import {makeMaterial,makeText} from '../bde/materials.js';
function category(name) {
  if (name === 'Крыша') return 'roof';
  if (name === 'Подписи помещений') return 'labels';
  return 'visible';
}
export function disposeScene(modelRoot) {
  if (modelRoot) {
    modelRoot.removeFromParent();
    modelRoot.traverse(obj => {
      if (obj.isMesh || obj.isInstancedMesh) {
        if (obj.isInstancedMesh) obj.dispose();
        if (obj.geometry !== blockBox && obj.geometry !== headBox) {
          obj.geometry?.dispose(); obj.material?.map?.dispose(); obj.material?.dispose();
        }
      }
    });
    modelRoot.userData.materials?.forEach(mat => { mat.map?.dispose(); mat.dispose(); });
  }
}
export function buildScene(data,{roofVisible=true,labelsVisible=true}={}) {
  const modelRoot=new THREE.Group(), bounds=new THREE.Box3();
  const roofParts=[], labelParts=[], colliders=[], interactables=[], floorBoxes=[];
  const cache = new Map(), batches = new Map(), leafGroups = new Map();
  for (const node of data.nodes) {
    if (node.kind === 'text') {
      const label = makeText(node.name);
      label.position.setFromMatrixPosition(node.matrix);
      label.visible = labelsVisible;
      modelRoot.add(label);
      labelParts.push(label);
      continue;
    }
    const box = computeBounds(node);
    if (box.isEmpty() || !Number.isFinite(box.min.x)) continue;
    bounds.union(box);
    // Static wall segment AABBs are deliberately an approximation, not final physics.
    if (/фундамент|полы|пол помещения/i.test(node.layer) && box.max.y < 1) floorBoxes.push(box);
    if (!node.leaf && /стены|двери|окна/i.test(node.layer) && box.max.y > .15 && box.min.y < 2.4) colliders.push(box);
    const mat = makeMaterial(node, data.textures, cache);
    const geo = node.kind === 'head' ? headBox : blockBox;
    if (node.leaf && node.leaf.doorId) {
      const key = node.leaf.doorId;
      if (!leafGroups.has(key)) {
        const pivot = new THREE.Group(), spin = new THREE.Group();
        const pos = new THREE.Vector3(), rot = new THREE.Quaternion(), scale = new THREE.Vector3();
        node.leaf.matrix.decompose(pos, rot, scale);
        pivot.position.copy(pos);
        pivot.quaternion.copy(rot);
        pivot.scale.copy(scale);
        pivot.add(spin);
        modelRoot.add(pivot);
        const info = data.doors.find(door => door.id === key);
        leafGroups.set(key, { pivot, spin, matrix: node.leaf.matrix, open: false, progress: 0, info });
      }
      const door = leafGroups.get(key);
      const local = door.matrix.clone().invert().multiply(node.matrix);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(local);
      mesh.castShadow=!mat.transparent;
      mesh.receiveShadow=true;
      door.spin.add(mesh);
      continue;
    }
    const key = [node.layer, node.kind, node.kind === 'head' ? node.texture : node.block].join('|');
    if (!batches.has(key)) batches.set(key, { nodes: [], geometry: geo, material: mat, layer: node.layer });
    batches.get(key).nodes.push(node);
  }
  for (const batch of batches.values()) {
    const instanced = new THREE.InstancedMesh(batch.geometry, batch.material, batch.nodes.length);
    instanced.castShadow=!batch.material.transparent;
    instanced.receiveShadow=true;
    instanced.frustumCulled = true;
    instanced.name = batch.layer;
    batch.nodes.forEach((node, i) => instanced.setMatrixAt(i, node.matrix));
    instanced.instanceMatrix.needsUpdate = true;
    instanced.computeBoundingSphere();
    instanced.visible = category(batch.layer) === 'roof' ? roofVisible : true;
    if (category(batch.layer) === 'roof') roofParts.push(instanced);
    modelRoot.add(instanced);
  }
  for (const door of leafGroups.values()) {
    interactables.push(door);
  }
  modelRoot.userData.materials = [...cache.values()];
  if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-3, -1, -3), new THREE.Vector3(3, 3, 3));
return {modelRoot,bounds,roofParts,labelParts,colliders,interactables,floorBoxes,materialCount:cache.size};
}
