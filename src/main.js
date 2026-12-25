import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { decodeFile } from './bde/decoder.js';
import { extractScene } from './bde/importer.js';
import {buildScene,disposeScene} from './core/scene-builder.js';
import {createPhysics} from './systems/physics.js';
import {createMovement} from './player/movement.js';
import {toast,setStatus,setLoading} from './ui/status.js';
import { createLighting } from './systems/lighting.js';
import { tickDoors } from './systems/doors.js';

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
const lighting=createLighting(scene,renderer);
function updateLighting() {
  lighting.update({quality:$('shadowQuality').value,enabled:$('lightToggle').checked,power:$('powerToggle').checked,interior:$('interiorLight').checked},modelRoot);
}
const ground = new THREE.GridHelper(120, 120, '#395765', '#263e49');
ground.position.y = -.51;
scene.add(ground);

let modelRoot = null, bounds = new THREE.Box3(), model = null;
let roofParts = [], labelParts = [], interactables = [];
let mode = 'orbit', yaw = 0, pitch = 0, lastTime = performance.now(), fpsTime = performance.now(), frames = 0;
const held = new Set();
let loading = false;
const physics=createPhysics();
const floorAt=physics.floorAt;
const blocked=(x,z)=>physics.blocked(x,z,player.y,standingHeight,$('collisionsToggle').checked);
const standingHeight = 1.65;
const player = new THREE.Vector3(5, standingHeight, 5);
const movement=createMovement({player,camera,held,physics,standingHeight});
const resetMotion=movement.resetMotion;
function resize() {
  const width = Math.max(1, viewport.clientWidth), height = Math.max(1, viewport.clientHeight);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}
new ResizeObserver(resize).observe(viewport);
resize();

function addScene(data) {
  const built=buildScene(data,{roofVisible:$('roofToggle').checked,labelsVisible:$('labelsToggle').checked});
  disposeScene(modelRoot);
  model=data;
  ({modelRoot,bounds,roofParts,labelParts,interactables}=built);
  scene.add(modelRoot);
  physics.setLevel(built);
  const size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
  $('lights').textContent=String(lighting.configure(data,center,size));
  orbit.target.set(center.x, Math.min(1.7, center.y), center.z);
  camera.position.set(center.x + Math.max(size.x, size.z) * .8, Math.max(8, size.y * 1.6), center.z + Math.max(size.x, size.z) * .8);
  orbit.update();
  // Place player near the center with collision checks when moving.
  spawnPlayer(center);
  $('levelName').textContent = data.name;
  $('levelSummary').textContent = data.stats.blocks + ' блоков · ' + data.stats.heads + ' текстурированных элементов';
  $('objects').textContent = data.nodes.length.toLocaleString('ru-RU');
  $('textures').textContent = built.materialCount.toLocaleString('ru-RU');
  $('doors').textContent = interactables.length;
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
function spawnPlayer(center) {
  resetMotion();
  player.set(center.x, standingHeight, center.z);
  for (let radius = 0; radius <= 5; radius += .25) {
    for (let a = 0; a < 16; a++) {
      const x = center.x + radius * Math.cos(a * Math.PI / 8), z = center.z + radius * Math.sin(a * Math.PI / 8);
      const floor = floorAt(x,z);
      if (physics.hasFloor() && floor === null) continue;
      player.y=standingHeight+(floor??0);
      if (!blocked(x,z)) { player.set(x,player.y,z); return; }
    }
  }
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
function animate() {
  requestAnimationFrame(animate);
  const now = performance.now(), dt = Math.min((now - lastTime) / 1000, .05);
  lastTime = now;
  if (mode === 'orbit') orbit.update();
  movement.updateWalk(dt,{active:mode==='walk' && document.pointerLockElement===renderer.domElement,yaw,collision:$('collisionsToggle').checked});
  tickDoors(interactables,dt);
  lighting.tick(now);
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
