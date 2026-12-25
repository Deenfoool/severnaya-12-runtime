import * as THREE from 'three';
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
export function makeMaterial(item, textures, cache) {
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
export function makeText(content) {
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
