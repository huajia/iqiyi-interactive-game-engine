import {chunkKey} from './chunk-stream.mjs';

// Partition non-indexed world-space triangles once at load time. Never split
// bridges at cell edges. Optional attributes follow the same vertex permutation.
export function partitionTerrain(positions,{span=28,attributes={}}={}){
  if(!positions||positions.length%9||!Number.isFinite(span)||span<=0)throw Error('Invalid terrain');
  const channels=Object.entries(attributes);
  for(const [,a] of channels)if(!Number.isInteger(a.size)||a.size<1||a.size>16||
    a.values.length!==positions.length/3*a.size)throw Error('Invalid terrain attribute');
  const tiles=new Map(),order=[];
  for(let i=0;i<positions.length;i+=9){
    const cell=j=>Math.floor((positions[i+j]+positions[i+j+3]+positions[i+j+6])/(3*span));
    const key=chunkKey(cell(0),cell(2));
    let tile=tiles.get(key);
    if(!tile){
      tile={key,count:0,min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
      tiles.set(key,tile);
    }
    tile.count++;order.push(tile);
  }
  for(const tile of tiles.values()){
    tile.positions=new Float32Array(tile.count*9);
    tile.attributes=Object.fromEntries(channels.map(([k,a])=>[k,new Float32Array(tile.count*3*a.size)]));
    tile.count=0;
  }
  for(let i=0;i<order.length;i++){
    const tile=order[i],offset=tile.count++;
    for(let j=0;j<9;j++){
      const value=tile.positions[offset*9+j]=Math.fround(positions[9*i+j]),axis=j%3;
      if(!Number.isFinite(value))throw Error('Invalid terrain coordinate');
      tile.min[axis]=Math.min(value,tile.min[axis]);tile.max[axis]=Math.max(value,tile.max[axis]);
    }
    for(const [key,a] of channels){
      const n=a.size*3;
      for(let j=0;j<n;j++)tile.attributes[key][n*offset+j]=a.values[n*i+j];
    }
  }
  return [...tiles.values()];
}

// Project the full world-space bounds onto two orthographic camera axes.
// The vertical term accounts for elevated scenery and camera pitch.
export function visibleTerrain(tiles,{x,y=0,z,width,height,yaw=0,pitch=Math.PI/2,margin=0}){
  if(![x,y,z,width,height,yaw,pitch,margin].every(Number.isFinite)||width<=0||height<=0||margin<0)throw Error('Invalid view');
  const c=Math.cos(yaw),s=Math.sin(yaw),t=Math.sin(pitch);
  const right=[c,0,s],down=[-s*t,-Math.cos(pitch),c*t],center=[x,y,z];
  return tiles.filter(tile=>{
    function intersects(axis,extent){
      let d=0,r=0;
      for(let i=0;i<3;i++){
        d+=axis[i]*((tile.min[i]+tile.max[i])/2-center[i]);
        r+=Math.abs(axis[i])*(tile.max[i]-tile.min[i])/2;
      }
      return Math.abs(d)<=extent/2+margin+r;
    }
    return intersects(right,width)&&intersects(down,height);
  });
}
