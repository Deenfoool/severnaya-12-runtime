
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
    const reader = stream.getReader(), chunks = [];
    let total = 0;
    try {
      while (true) {
        const {done,value} = await reader.read();
        if(done) break;
        total += value.byteLength;
        if(total > 160*1024*1024) { await reader.cancel(); throw new Error('Распакованная сцена больше 160 МБ.'); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    raw = new Uint8Array(total);
    let offset=0;
    for(const chunk of chunks) { raw.set(chunk,offset); offset+=chunk.byteLength; }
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

