const cellSize = 2;
export function indexBox(grid,b) {
  for(let x=Math.floor(b.min.x/cellSize);x<=Math.floor(b.max.x/cellSize);x++) for(let z=Math.floor(b.min.z/cellSize);z<=Math.floor(b.max.z/cellSize);z++) {
    const key=x+','+z; if(!grid.has(key)) grid.set(key,[]); grid.get(key).push(b);
  }
}
export function nearby(grid,x,z,r=0) {
  const result=new Set();
  for(let i=Math.floor((x-r)/cellSize);i<=Math.floor((x+r)/cellSize);i++) for(let j=Math.floor((z-r)/cellSize);j<=Math.floor((z+r)/cellSize);j++) for(const b of grid.get(i+','+j)||[]) result.add(b);
  return result;
}
