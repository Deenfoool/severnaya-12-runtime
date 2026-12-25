import * as THREE from 'three';
function readMatrix(data) {
  const values = Array.isArray(data) && data.length === 16 && data.every(Number.isFinite) ? data : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  // BDEngine serializes row-major arrays. Three.js Matrix4.set accepts row-major arguments.
  return new THREE.Matrix4().set(...values);
}

export function extractScene(root) {
  const nodes = [], markers = [], doors = new Map(), stats = { blocks: 0, heads: 0, labels: 0 };
  const maxNodes = 100000;
  let visited = 0;
  function properties(node) {
    const p = node.customProperties;
    if (Array.isArray(p)) return Object.fromEntries(p.filter(x => x && (x.key || x.name)).map(x => [x.key || x.name, x.value]));
    return p && typeof p === 'object' ? p : {};
  }
  function walk(node, parent, layer, door, leaf, depth=0) {
    if (!node || typeof node !== 'object') return;
    if (depth > 256) throw new Error('Слишком глубокая иерархия сцены.');
    if (++visited > maxNodes) throw new Error('Превышено ограничение в 100 000 объектов.');
    const matrix = parent.clone().multiply(readMatrix(node.transforms ?? node.defaultTransform));
    if (node.isCollection) {
      const currentLayer = layer;
      const props = properties(node);
      const currentDoor = props.type === 'door' ? String(props.id || node.uuid || node.name) : door;
      if (props.type === 'door') doors.set(currentDoor, { id: currentDoor, name: node.name, properties: props });
      const currentLeaf = props.part === 'leaf' ? { doorId: currentDoor, matrix: matrix.clone() } : leaf;
      for (const child of Array.isArray(node.children) ? node.children : []) walk(child, matrix, currentLayer, currentDoor, currentLeaf, depth+1);
      return;
    }
    if (node.isMarker) {
      // Markers use x/y/z instead of the display-matrix format.
      const p = new THREE.Vector3(+node.x || 0, +node.y || 0, +node.z || 0).applyMatrix4(parent);
      markers.push({ position: p, properties: properties(node), name: node.name });
      return;
    }
    if (node.isItemDisplay) {
      const value = Number(node.paintTexture ?? node.defaultTextureValue?.paintTexture ?? -1);
      nodes.push({ kind: 'head', name: node.objectName || node.name, texture: value, matrix, layer, door, leaf });
      stats.heads++;
    } else if (node.isBlockDisplay) {
      nodes.push({ kind: 'block', name: node.objectName || node.name, block: node.defaultBlockState?.name || node.name, matrix, layer, door, leaf });
      stats.blocks++;
    } else if (node.isTextDisplay) {
      nodes.push({ kind: 'text', name: node.defaultTextState?.text || node.name, matrix, layer, door, leaf });
      stats.labels++;
    }
  }
  const identity = readMatrix(root.transforms ?? root.defaultTransform);
  for (const child of root.children) {
    const layer = child?.name || 'Прочее';
    walk(child, identity, layer, null, null);
  }
  // Markers are sometimes nested inside collections; the scene name stays source-owned.
  return { name: root.name || 'BDEngine level', nodes, markers, doors: [...doors.values()], stats, textures: root.refs?.paintTextures || [] };
}
