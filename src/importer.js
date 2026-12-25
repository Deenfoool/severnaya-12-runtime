import * as THREE from 'three';

const decoder = new TextDecoder();

/**
 * BDEngine PRJ2 stores a JSON scene in a gzip-compressed container.
 * Header: "PRJ2" + file count + "scene.json" + LE32 JSON byte length.
 * The current exporter puts the size at byte offset 21.
 */
export async function decodeFile(file) {
  if (file.size > 80 * 1024 * 1024) throw new Error('Файл больше 80 МБ. Для браузерного прототипа слишком велик.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let raw = bytes;
  if (bytes[0] === 31 && bytes[1] === 139) {
    if (!('DecompressionStream' in window)) throw new Error('Браузер не поддерживает распаковку gzip.');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    raw = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  let json;
  const magic = decoder.decode(raw.subarray(0, 4));
  if (magic === 'PRJ2') {
    if (raw.length < 25) throw new Error('Повреждён заголовок PRJ2.');
    const count = new DataView(raw.buffer, raw.byteOffset, raw.byteLength).getUint32(21, true);
    if (count < 1 || count > raw.length - 25) throw new Error('Неверная длина scene.json.');
    json = decoder.decode(raw.subarray(25, 25 + count));
  } else {
    json = decoder.decode(raw);
  }
  let parsed;
  try { parsed = JSON.parse(json); } catch { throw new Error('Не удалось прочитать JSON внутри BDEngine.'); }
  const root = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!root || !Array.isArray(root.children)) throw new Error('В файле нет дерева объектов BDEngine.');
  return root;
}

function readMatrix(data) {
  const values = Array.isArray(data) && data.length === 16 ? data : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  // BDEngine serializes row-major arrays. Three.js Matrix4.set accepts row-major arguments.
  return new THREE.Matrix4().set(...values);
}

export function extractScene(root) {
  const nodes = [], markers = [], doors = new Map(), stats = { blocks: 0, heads: 0, labels: 0 };
  const maxNodes = 100000;
  function walk(node, parent, layer, door, leaf) {
    if (nodes.length > maxNodes) throw new Error('Превышено ограничение в 100 000 объектов.');
    const matrix = parent.clone().multiply(readMatrix(node.transforms));
    if (node.isCollection) {
      const currentLayer = parent === null ? node.name : layer;
      const props = node.customProperties || {};
      const currentDoor = props.type === 'door' ? String(props.id || node.uuid || node.name) : door;
      if (props.type === 'door') doors.set(currentDoor, { id: currentDoor, name: node.name, properties: props });
      const currentLeaf = props.part === 'leaf' ? { doorId: currentDoor, matrix: matrix.clone() } : leaf;
      for (const child of node.children || []) walk(child, matrix, currentLayer, currentDoor, currentLeaf);
      return;
    }
    if (node.isMarker) {
      // Markers use x/y/z instead of the display-matrix format.
      const p = new THREE.Vector3(+node.x || 0, +node.y || 0, +node.z || 0).applyMatrix4(parent);
      markers.push({ position: p, properties: node.customProperties || {}, name: node.name });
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
  const identity = new THREE.Matrix4();
  for (const child of root.children) {
    const layer = child.name || 'Прочее';
    // Top-level scene collections are exactly the runtime layer boundaries.
    const transform = readMatrix(child.transforms);
    if (child.isCollection) {
      const props = child.customProperties || {};
      for (const item of child.children || []) walk(item, transform, layer, props.id || null, null);
    } else walk(child, identity, layer, null, null);
  }
  // Markers are sometimes nested inside collections; the scene name stays source-owned.
  return { name: root.name || 'BDEngine level', nodes, markers, doors: [...doors.values()], stats, textures: root.refs?.paintTextures || [] };
}
