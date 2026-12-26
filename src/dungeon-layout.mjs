// Original bounded room graph + corridor generator. Pure data, no rendering or IO.
import {coordinateSeed, seededRandom} from './chunk-stream.mjs';
const directions=[[1,0],[0,1],[-1,0],[0,-1]];
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const point=(p,w,h)=>Array.isArray(p)&&p.length===2&&integer(p[0],0,w-1)&&integer(p[1],0,h-1);
function flood(layout,from,doorOpen){
  const {width:w,height:h,tiles}=layout,dist=new Int32Array(w*h).fill(-1),prev=new Int32Array(w*h).fill(-1),queue=new Int32Array(w*h);
  let head=0,tail=0;const start=from[1]*w+from[0];dist[start]=0;queue[tail++]=start;
  while(head<tail){const at=queue[head++],x=at%w,z=Math.floor(at/w);
    for(const [dx,dz]of directions){const nx=x+dx,nz=z+dz,next=nz*w+nx;
      if(nx<0||nz<0||nx>=w||nz>=h||dist[next]>=0||tiles[next]===0||(!doorOpen&&tiles[next]===2))continue;
      dist[next]=dist[at]+1;prev[next]=at;queue[tail++]=next;
    }
  }return{dist,prev};
}
export function validateDungeon(layout){
  const issues=[],fail=message=>({passed:false,issues:[message]});
  if(!layout||layout.schema!==1||layout.generatorVersion!==1||!integer(layout.width,1,99)||!integer(layout.height,1,99)||!(layout.tiles instanceof Uint8Array)||layout.tiles.length!==layout.width*layout.height)return fail('Invalid layout schema or grid budget');
  const {width:w,height:h,tiles,rooms,start,key,door,exit,chests}=layout;
  if(!Array.isArray(rooms)||rooms.length<3||rooms.length>26||!Array.isArray(chests)||chests.length>24||![start,key,door,exit].every(p=>point(p,w,h)))return fail('Invalid rooms or objective positions');
  if(new Set([start,key,door,exit].map(p=>p.join(','))).size!==4)return fail('Objectives overlap');
  for(let i=0;i<tiles.length;i++){if(tiles[i]>2)return fail('Unknown tile');const x=i%w,z=Math.floor(i/w);if((x===0||z===0||x===w-1||z===h-1)&&tiles[i])return fail('Open boundary');}
  if(tiles.filter(v=>v===2).length!==1||tiles[door[1]*w+door[0]]!==2)return fail('Expected one explicit exit door');
  if(![start,key,exit].every(p=>tiles[p[1]*w+p[0]]===1))return fail('Objective is not on floor');
  const ids=new Set();for(const room of rooms){if(!room||typeof room.id!=='string'||!room.id||ids.has(room.id)||!point(room.center,w,h)||tiles[room.center[1]*w+room.center[0]]!==1)return fail('Invalid room center or id');ids.add(room.id);}
  const chestIds=new Set(),used=new Set([start,key,door,exit].map(p=>p.join(',')));
  for(const chest of chests){if(!chest||typeof chest.id!=='string'||!chest.id||chestIds.has(chest.id)||!point(chest.position,w,h)||tiles[chest.position[1]*w+chest.position[0]]!==1||used.has(chest.position.join(',')))return fail('Invalid or overlapping chest');chestIds.add(chest.id);used.add(chest.position.join(','));}
  const closed=flood(layout,start,false).dist,opened=flood(layout,start,true).dist,index=p=>p[1]*w+p[0];
  if(closed[index(key)]<0)issues.push('Key is locked behind the exit');
  if(closed[index(exit)]>=0)issues.push('Exit bypasses its door');
  if(opened[index(exit)]<0)issues.push('Exit cannot be reached after opening door');
  if(rooms.some(r=>opened[index(r.center)]<0))issues.push('Disconnected room');
  if(chests.some(c=>closed[index(c.position)]<0))issues.push('Chest is outside the unlocked area');
  for(let i=0;i<tiles.length;i++)if(tiles[i]&&opened[i]<0){issues.push('Disconnected floor');break;}
  return{passed:issues.length===0,issues};
}
export function findDungeonPath(layout,from,to,{doorOpen=false}={}){
  const {width:w,height:h,tiles}=layout;
  if(!point(from,w,h)||!point(to,w,h)||!tiles[from[1]*w+from[0]]||!tiles[to[1]*w+to[0]]||(!doorOpen&&(tiles[from[1]*w+from[0]]===2||tiles[to[1]*w+to[0]]===2)))return null;
  const {dist,prev}=flood(layout,from,doorOpen),target=to[1]*w+to[0];if(dist[target]<0)return null;
  const path=[];for(let at=target;at>=0;at=prev[at])path.push([at%w,Math.floor(at/w)]);return path.reverse();
}
export function generateDungeon({seed=1,width=51,height=37,roomColumns=Math.min(5,Math.floor((width-14)/11)),roomRows=Math.min(5,Math.floor((height-4)/10)),loops=.22}={}){
  if(!['number','string'].includes(typeof seed)||(typeof seed==='number'&&!Number.isFinite(seed))||!String(seed).length||String(seed).length>128||!integer(width,41,99)||!integer(height,29,99)||!integer(roomColumns,2,5)||!integer(roomRows,2,5)||!Number.isFinite(loops)||loops<0||loops>1)throw new TypeError('Invalid dungeon seed or budget');
  const coreRight=width-12,slotW=Math.floor((coreRight-2)/roomColumns),slotH=Math.floor((height-4)/roomRows);
  if(slotW<9||slotH<8)throw new RangeError('Room grid exceeds map budget');
  const normalizedSeed=String(seed),random=seededRandom(coordinateSeed(normalizedSeed,0,0)),int=(a,b)=>a+Math.floor(random()*(b-a+1));
  const tiles=new Uint8Array(width*height),rooms=[],edges=[],carve=(x,z)=>{tiles[z*width+x]=1;};
  for(let row=0;row<roomRows;row++)for(let col=0;col<roomColumns;col++){
    const w=int(5,slotW-3),h=int(5,slotH-3),x=2+col*slotW+int(0,slotW-w-2),z=2+row*slotH+int(0,slotH-h-2),cx=x+Math.floor(w/2),cz=z+Math.floor(h/2),shape=['rect','round','cross'][int(0,2)];
    const room={id:`room-${rooms.length}`,x,z,width:w,height:h,center:[cx,cz],shape};rooms.push(room);
    for(let iz=z;iz<z+h;iz++)for(let ix=x;ix<x+w;ix++)if(shape==='rect'||(shape==='round'?((ix-cx)/(w/2))**2+((iz-cz)/(h/2))**2<=1:Math.abs(ix-cx)<=1||Math.abs(iz-cz)<=1))carve(ix,iz);
  }
  const neighbours=id=>{const col=id%roomColumns,row=Math.floor(id/roomColumns);return directions.map(([dx,dz])=>[col+dx,row+dz]).filter(([x,z])=>x>=0&&x<roomColumns&&z>=0&&z<roomRows).map(([x,z])=>z*roomColumns+x);};
  const connected=new Set([0]),stack=[0],edgeKeys=new Set();
  function connect(a,b){const k=[Math.min(a,b),Math.max(a,b)].join(':');if(edgeKeys.has(k))return;edgeKeys.add(k);edges.push([rooms[a].id,rooms[b].id]);
    let [x,z]=rooms[a].center;const [tx,tz]=rooms[b].center;
    const horizontal=()=>{while(x!==tx){carve(x,z);x+=Math.sign(tx-x);}carve(x,z);},vertical=()=>{while(z!==tz){carve(x,z);z+=Math.sign(tz-z);}carve(x,z);};
    if(random()<.5){horizontal();vertical();}else{vertical();horizontal();}
  }
  while(stack.length){const at=stack.at(-1),choices=neighbours(at).filter(id=>!connected.has(id));if(!choices.length){stack.pop();continue;}const next=choices[int(0,choices.length-1)];connect(at,next);connected.add(next);stack.push(next);}
  for(let a=0;a<rooms.length;a++)for(const b of neighbours(a))if(b>a&&random()<loops)connect(a,b);
  const anchor=rooms[Math.floor(roomRows/2)*roomColumns+roomColumns-1],[ax,az]=anchor.center;
  const exitRoom={id:'exit-room',x:width-7,z:az-3,width:5,height:7,center:[width-5,az],shape:'rect'};
  for(let z=exitRoom.z;z<exitRoom.z+7;z++)for(let x=exitRoom.x;x<exitRoom.x+5;x++)carve(x,z);
  for(let x=ax;x<=exitRoom.center[0];x++)carve(x,az);
  const door=[width-9,az];tiles[door[1]*width+door[0]]=2;
  const start=[...rooms[0].center],exit=[...exitRoom.center],closed=flood({width,height,tiles},start,false).dist;
  const ranked=rooms.slice(1).sort((a,b)=>closed[b.center[1]*width+b.center[0]]-closed[a.center[1]*width+a.center[0]]),key=[...ranked[0].center];
  const chests=ranked.slice(1).filter((_,i)=>i%2===0).slice(0,5).map((room,i)=>({id:`chest-${i}`,position:[...room.center]}));
  edges.push([anchor.id,exitRoom.id]);rooms.push(exitRoom);
  const layout={schema:1,generatorVersion:1,seed:normalizedSeed,width,height,tiles,rooms,edges,start,key,door,exit,chests};
  const verdict=validateDungeon(layout);if(!verdict.passed)throw Error('Generated layout failed validation: '+verdict.issues.join('; '));return layout;
}
export function dungeonFingerprint(layout){
  let hash=2166136261;const text=JSON.stringify([layout.generatorVersion,layout.seed,layout.width,layout.height,layout.start,layout.key,layout.door,layout.exit,layout.chests]);
  for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
  for(const byte of layout.tiles)hash=Math.imul(hash^byte,16777619);return(hash>>>0).toString(16).padStart(8,'0');
}
