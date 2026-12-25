import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { decodeFile, extractScene } from './importer.js?v=0.1.3';

const $ = id => document.getElementById(id);
const viewport = $('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#172630');
scene.fog = new THREE.Fog('#172630', 45, 130);
const camera = new THREE.PerspectiveCamera(69, 1, 0.035, 500);
camera.position.set(13, 16, 23);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = .08;
orbit.target.set(5, 0, 5);
orbit.maxDistance = 150;
const hemi = new THREE.HemisphereLight('#cfebf3', '#65594e', 2.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#e4e6d7', 2.6);
sun.position.set(-25, 45, 20);
scene.add(sun);
const testLights = [];
function configureLights(data,center,size) {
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
  $('lights').textContent=String(testLights.length);
}
function updateLighting() {
  const quality=$('shadowQuality').value;
  renderer.shadowMap.enabled=quality!=='off';
  for(const [i,light] of testLights.entries()) {
    light.visible=$('lightToggle').checked && ($('powerToggle').checked || light.userData.group==='emergency');
    light.castShadow=quality!=='off' && i<4;
    const size=quality==='high'?1024:512;
    if(light.shadow.mapSize.x!==size) {
      light.shadow.map?.dispose(); light.shadow.map=null;
      light.shadow.mapSize.set(size,size);
    }
    light.shadow.needsUpdate=true;
  }
  const interior=$('interiorLight').checked;
  hemi.intensity=interior?.22:2;
  sun.intensity=interior?0:2.6;
  modelRoot?.traverse(o=>{if(o.isMesh) o.material.needsUpdate=true;});
}
const ground = new THREE.GridHelper(120, 120, '#395765', '#263e49');
ground.position.y = -.51;
scene.add(ground);

let modelRoot = null, bounds = new THREE.Box3(), model = null, objectCount = 0;
let roofParts = [], labelParts = [], colliders = [], interactables = [];
let mode = 'orbit', yaw = 0, pitch = 0, lastTime = performance.now(), fpsTime = performance.now(), frames = 0;
const held = new Set();
let loading = false;
let floorBoxes = [];
const wallGrid = new Map(), floorGrid = new Map();
const cellSize = 2;
function indexBox(grid,b) {
  for(let x=Math.floor(b.min.x/cellSize);x<=Math.floor(b.max.x/cellSize);x++) for(let z=Math.floor(b.min.z/cellSize);z<=Math.floor(b.max.z/cellSize);z++) {
    const key=x+','+z; if(!grid.has(key)) grid.set(key,[]); grid.get(key).push(b);
  }
}
function nearby(grid,x,z,r=0) {
  const result=new Set();
  for(let i=Math.floor((x-r)/cellSize);i<=Math.floor((x+r)/cellSize);i++) for(let j=Math.floor((z-r)/cellSize);j<=Math.floor((z+r)/cellSize);j++) for(const b of grid.get(i+','+j)||[]) result.add(b);
  return result;
}
const standingHeight = 1.65;
const player = new THREE.Vector3(5, standingHeight, 5);
let toastTimeout = 0;

function toast(message) {
  const box = $('toast');
  box.textContent = message;
  box.classList.add('visible');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => box.classList.remove('visible'), 3500);
}
function setStatus(message, ready = false) {
  $('status').textContent = message;
  $('statusDot').classList.toggle('ready', ready);
}
function setLoading(value, message = '') {
  $('loading').hidden = !value;
  if (message) $('loadingDetail').textContent = message;
}
function resize() {
  const width = Math.max(1, viewport.clientWidth), height = Math.max(1, viewport.clientHeight);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}
new ResizeObserver(resize).observe(viewport);
resize();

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
const headBox = headGeometry();
const blockBox = new THREE.BoxGeometry(1, 1, 1).translate(.5, .5, .5);
const loader = new THREE.TextureLoader();
const blockColors = {
  stone: '#8b9090', gray_concrete: '#777d80', light_gray_concrete: '#a4a8a2',
  white_concrete: '#dbdad0', oak_planks: '#957858', spruce_planks: '#62523f',
  dark_oak_planks: '#524232', glass: '#8db7bd', white_stained_glass: '#b5cfd4',
  iron_block: '#afb7b7', black_concrete: '#31363a', bricks: '#886453'
};
function colorForBlock(name) {
  const key = String(name).replace(/^minecraft:/, '');
  return blockColors[key] || (key.includes('glass') ? '#9dbec7' : key.includes('wood') ? '#8a745d' : '#858983');
}
function makeMaterial(item, textures, cache) {
  const key = item.kind === 'head' ? 'head:' + item.texture : 'block:' + item.block;
  if (cache.has(key)) return cache.get(key);
  let material;
  if (item.kind === 'head' && textures[item.texture]) {
    const texture = loader.load(textures[item.texture], undefined, undefined, error => console.warn('Texture failed', item.texture, error));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    material = new THREE.MeshStandardMaterial({ map: texture, roughness: .88, metalness: 0, alphaTest: .14, side: THREE.FrontSide });
  } else {
    const name = item.block || '';
    const isGlass = /glass/i.test(name);
    material = new THREE.MeshStandardMaterial({ color: item.kind === 'head' ? '#bcb9a6' : colorForBlock(name), roughness: .9, metalness: 0, transparent: isGlass, opacity: isGlass ? .35 : 1, side: isGlass ? THREE.DoubleSide : THREE.FrontSide });
  }
  cache.set(key, material);
  return material;
}
function makeText(content) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 96);
  ctx.font = 'bold 35px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(content).slice(0, 48), 256, 55);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2.4, .45), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  plane.rotation.x = -Math.PI / 2;
  return plane;
}
function category(name) {
  if (name === 'Крыша') return 'roof';
  if (name === 'Подписи помещений') return 'labels';
  return 'visible';
}
function computeBounds(node) {
  const geometry = node.kind === 'head' ? headBox : blockBox;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return geometry.boundingBox.clone().applyMatrix4(node.matrix);
}
function addScene(data) {
  if (modelRoot) {
    scene.remove(modelRoot);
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
  model = data;
  modelRoot = new THREE.Group();
  scene.add(modelRoot);
  roofParts = []; labelParts = []; colliders = []; interactables = []; floorBoxes = [];
  wallGrid.clear(); floorGrid.clear();
  objectCount = data.nodes.length;
  const cache = new Map(), batches = new Map(), leafGroups = new Map();
  bounds.makeEmpty();
  for (const node of data.nodes) {
    if (node.kind === 'text') {
      const label = makeText(node.name);
      label.position.setFromMatrixPosition(node.matrix);
      label.visible = $('labelsToggle').checked;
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
    instanced.visible = category(batch.layer) === 'roof' ? $('roofToggle').checked : true;
    if (category(batch.layer) === 'roof') roofParts.push(instanced);
    modelRoot.add(instanced);
  }
  for (const b of colliders) indexBox(wallGrid,b);
  for (const b of floorBoxes) indexBox(floorGrid,b);
  for (const door of leafGroups.values()) {
    interactables.push(door);
  }
  modelRoot.userData.materials = [...cache.values()];
  if (bounds.isEmpty()) bounds.set(new THREE.Vector3(-3, -1, -3), new THREE.Vector3(3, 3, 3));
  const size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
  configureLights(data,center,size);
  orbit.target.set(center.x, Math.min(1.7, center.y), center.z);
  camera.position.set(center.x + Math.max(size.x, size.z) * .8, Math.max(8, size.y * 1.6), center.z + Math.max(size.x, size.z) * .8);
  orbit.update();
  // Place player near the center with collision checks when moving.
  spawnPlayer(center);
  $('levelName').textContent = data.name;
  $('levelSummary').textContent = data.stats.blocks + ' блоков · ' + data.stats.heads + ' текстурированных элементов';
  $('objects').textContent = data.nodes.length.toLocaleString('ru-RU');
  $('textures').textContent = cache.size.toLocaleString('ru-RU');
  $('doors').textContent = leafGroups.size;
  $('resetView').disabled = false;
  $('empty').hidden = true;
  updateLighting();
  setStatus('Сцена загружена', true);
  toast('Уровень загружен. Клавиша E открывает ближайшую дверь в режиме ходьбы.');
}
function setMode(next) {
  if(next === 'walk' && !model) { toast('Сначала загрузи уровень'); return; }
  held.clear();
  mode = next;
  orbit.enabled = next === 'orbit';
  $('orbitMode').classList.toggle('selected', next === 'orbit');
  $('walkMode').classList.toggle('selected', next === 'walk');
  $('crosshair').hidden = next !== 'walk';
  $('hint').hidden = next !== 'walk';
  $('modeHelp').textContent = next === 'walk' ? 'WASD ходьба · Shift бег · E дверь · мышь осмотр · ESC выход' : 'ЛКМ вращение · ПКМ перемещение · колесо масштаб';
  if (next === 'walk') {
    camera.position.copy(player);
    camera.rotation.order = 'YXZ';
    yaw = 0; pitch = 0;
    camera.rotation.set(pitch, yaw, 0);
    toast('Нажми по сцене, чтобы управлять камерой мышью.');
  } else {
    if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
    if (model) resetCamera();
  }
}
function resetCamera() {
  if (!model) return;
  const size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
  orbit.target.copy(center);
  camera.position.set(center.x + size.x * .8, Math.max(8, size.y * 1.6), center.z + size.z * .8);
  if (mode === 'orbit') orbit.update();
  spawnPlayer(center);
  if (mode === 'walk') { camera.position.copy(player); camera.rotation.set(pitch,yaw,0,'YXZ'); }
}
function floorAt(x,z) {
  let y = -Infinity;
  for (const b of nearby(floorGrid,x,z)) if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z) y = Math.max(y,b.max.y);
  return Number.isFinite(y) ? y : null;
}
function spawnPlayer(center) {
  resetMotion();
  player.set(center.x, standingHeight, center.z);
  for (let radius = 0; radius <= 5; radius += .25) {
    for (let a = 0; a < 16; a++) {
      const x = center.x + radius * Math.cos(a * Math.PI / 8), z = center.z + radius * Math.sin(a * Math.PI / 8);
      const floor = floorAt(x,z);
      if (floorBoxes.length && floor === null) continue;
      player.y=standingHeight+(floor??0);
      if (!blocked(x,z)) { player.set(x,player.y,z); return; }
    }
  }
}
function blocked(x, z) {
  if (!$('collisionsToggle').checked) return false;
  const r = .22;
  for (const b of nearby(wallGrid,x,z,r)) {
    if (b.max.y < player.y - standingHeight + .15 || b.min.y > player.y + .15) continue;
    if (x + r > b.min.x && x - r < b.max.x && z + r > b.min.z && z - r < b.max.z) return true;
  }
  for (const door of interactables) {
    door.pivot.updateWorldMatrix(true,true);
    for (const mesh of door.spin.children) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const b = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
      if (b.max.y > player.y-standingHeight+.15 && b.min.y < player.y+.15 && x+r>b.min.x && x-r<b.max.x && z+r>b.min.z && z-r<b.max.z) return true;
    }
  }
  return false;
}
function interact() {
  if (mode !== 'walk' || !model || document.pointerLockElement !== renderer.domElement) return;
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(0,0), camera);
  modelRoot.updateMatrixWorld(true);
  const hits = ray.intersectObjects(modelRoot.children,true).filter(hit => {
    for(let o=hit.object;o;o=o.parent) if(!o.visible) return false;
    return !labelParts.includes(hit.object);
  });
  const hit = hits[0];
  const closest = hit && interactables.find(door => {
    for(let o=hit.object;o;o=o.parent) if(o===door.spin) return true;
    return false;
  });
  const range = Number(closest?.info?.properties?.interactionRange ?? 2);
  if (!closest || hit.distance > (Number.isFinite(range) ? range : 2)) { toast('Наведи прицел на дверь'); return; }
  if ([true,'true'].includes(closest.info?.properties?.locked)) { toast('Дверь заперта'); return; }
  closest.open = !closest.open;
  toast(closest.open ? 'Дверь открывается' : 'Дверь закрывается');
}
async function load(file) {
  if (!file || loading) return;
  loading = true;
  held.clear();
  if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
  setLoading(true, 'Распаковка и чтение BDEngine...');
  try {
    await new Promise(resolve => setTimeout(resolve, 40));
    const root = await decodeFile(file);
    $('loadingDetail').textContent = 'Построение геометрии и материалов...';
    await new Promise(resolve => setTimeout(resolve, 40));
    const data = extractScene(root);
    setMode('orbit');
    addScene(data);
  } catch (error) {
    console.error(error);
    setStatus('Ошибка импорта');
    toast(error.message || 'Не удалось прочитать файл');
  } finally { loading = false; setLoading(false); $('fileInput').value = ''; }
}
$('openFile').onclick = $('heroOpen').onclick = () => $('fileInput').click();
$('fileInput').onchange = e => load(e.target.files?.[0]);
$('resetView').onclick = resetCamera;
$('orbitMode').onclick = () => setMode('orbit');
$('walkMode').onclick = () => setMode('walk');
$('roofToggle').onchange = e => roofParts.forEach(obj => obj.visible = e.target.checked);
$('labelsToggle').onchange = e => labelParts.forEach(obj => obj.visible = e.target.checked);
$('lightToggle').onchange = updateLighting;
$('shadowQuality').onchange = updateLighting;
$('interiorLight').onchange = updateLighting;
$('powerToggle').onchange = updateLighting;
window.addEventListener('keydown', e => {
  if (mode !== 'walk' || document.pointerLockElement !== renderer.domElement) return;
  if (/^(Key[WASDE]|ShiftLeft|ShiftRight|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/.test(e.code)) e.preventDefault();
  held.add(e.code);
  if (e.code === 'KeyE' && !e.repeat) interact();
});
window.addEventListener('keyup', e => held.delete(e.code));
window.addEventListener('blur', () => held.clear());
document.addEventListener('pointerlockchange', () => { held.clear(); resetMotion(); });
document.addEventListener('pointerlockerror', () => toast('Не удалось захватить мышь'));
document.addEventListener('visibilitychange', () => { held.clear(); lastTime=performance.now(); });
renderer.domElement.addEventListener('click', () => {
  if (mode === 'walk' && document.pointerLockElement !== renderer.domElement) {
    try { renderer.domElement.requestPointerLock?.()?.catch?.(() => toast('Браузер не разрешил захват мыши')); } catch { toast('Браузер не разрешил захват мыши'); }
  }
});
document.addEventListener('mousemove', e => {
  if (mode !== 'walk' || document.pointerLockElement !== renderer.domElement) return;
  yaw -= e.movementX * .0024;
  pitch = THREE.MathUtils.clamp(pitch - e.movementY * .0024, -1.5, 1.5);
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
});
['dragenter', 'dragover'].forEach(event => viewport.addEventListener(event, e => { e.preventDefault(); viewport.classList.add('dragging'); }));
['dragleave', 'drop'].forEach(event => viewport.addEventListener(event, e => { e.preventDefault(); viewport.classList.remove('dragging'); }));
viewport.addEventListener('drop', e => load(e.dataTransfer?.files?.[0]));
const walkVelocity = new THREE.Vector2();
let bobPhase = 0, bobOffset = 0;
function resetMotion() { walkVelocity.set(0,0); bobOffset=0; }
function updateWalk(dt) {
  if (mode !== 'walk' || document.pointerLockElement !== renderer.domElement) { resetMotion(); return; }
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
  const collision=$('collisionsToggle').checked;
  function canMove(x,z) {
    if (!collision) return true;
    const floor=floorAt(x,z);
    if(floorBoxes.length && (floor===null || floor-player.y+standingHeight>.18)) return false;
    return !blocked(x,z);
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
function animate() {
  requestAnimationFrame(animate);
  const now = performance.now(), dt = Math.min((now - lastTime) / 1000, .05);
  lastTime = now;
  if (mode === 'orbit') orbit.update();
  updateWalk(dt);
  for (const door of interactables) {
    const angle = Number(door.info?.properties?.openAngle ?? 90);
    const ms = Number(door.info?.properties?.durationMs ?? 550);
    const target = door.open ? THREE.MathUtils.degToRad(Number.isFinite(angle) ? angle : 90) : 0;
    const duration = Math.max(.15, Number.isFinite(ms) ? ms / 1000 : .55);
    const step = dt * Math.abs(THREE.MathUtils.degToRad(Number.isFinite(angle) ? angle : 90)) / duration;
    const delta = THREE.MathUtils.clamp(target - door.spin.rotation.y, -step, step);
    door.spin.rotation.y += delta;
  }
  for(const light of testLights) {
    const u=light.userData;
    light.intensity=u.baseIntensity*(u.flicker? .94+.06*Math.sin(now*.043+u.phase)*Math.sin(now*.017+u.phase):1);
  }
  renderer.render(scene, camera);
  frames++;
  if (now - fpsTime > 500) {
    $('fps').textContent = Math.round(frames * 1000 / (now - fpsTime));
    $('drawcalls').textContent = renderer.info.render.calls.toLocaleString('ru-RU');
    fpsTime = now; frames = 0;
  }
}
setMode('orbit');
animate();

async function loadDefaultLevel() {
  setLoading(true,'Загрузка станции V23...');
  loading=true;
  try {
    const response=await fetch(new URL('../levels/Severnaya-12-v23-interactive.bdengine',import.meta.url));
    if(!response.ok) throw new Error('HTTP '+response.status);
    const blob=await response.blob();
    loading=false;
    await load(new File([blob],'Severnaya-12-v23-interactive.bdengine'));
  } catch(error) {
    loading=false;
    setLoading(false);
    setStatus('Не удалось загрузить станцию');
    toast('Автозагрузка не удалась. Выбери файл вручную.');
    console.error(error);
  }
}
loadDefaultLevel();
