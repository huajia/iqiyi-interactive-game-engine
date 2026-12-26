import {createRound} from './rules.mjs';
import {partitionTerrain,visibleTerrain} from '../../src/terrain-tiles.mjs';

const stage=document.querySelector('main'), viewport=stage.displayViewport;
const canvas=stage.querySelector('canvas'), ctx=canvas.getContext('2d',{alpha:false});
const rocks=[];
for(let i=-35;i<40;i++){
  const x=i*105,h=56+Math.sin(i*2)*30;
  rocks.push(x-90,0,5,x,0,-h,x+104,0,5);
}
const tiles=partitionTerrain(rocks,{span:200});
let draws=0,visible;
const {round:game,state}=createRound({canvas,ctx,controls:true,draw,audio:{context:()=>new AudioContext()}});
function disk(x,y,r,color){
  ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
}
function label(text,x,y,size=21,color='#fffce3'){
  ctx.fillStyle=color;ctx.textAlign='center';ctx.font='bold '+size+'px system-ui';
  ctx.fillText(text,x,y+size*.33);
}
function draw(g){
  const {layout:ui,ms:time,fx,session}=g;
  draws++;
  const {width:w,height:h}=ui;
  const base=h*.59,camera=state.x*.58;
  const sky=ctx.createLinearGradient(0,0,0,base);
  sky.addColorStop(0,'#193761');sky.addColorStop(.75,'#ed816f');sky.addColorStop(1,'#ffd291');
  ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);disk(w*.72-camera*.15,h*.41,h*.19,'#ffe9a8');
  visible=visibleTerrain(tiles,{x:camera,z:0,width:w,height:h});
  ctx.save();ctx.translate(w/2-camera,base);
  ctx.fillStyle='#704869';
  for(const tile of visible){
    const p=tile.positions;
    for(let i=0;i<p.length;i+=9){
      ctx.beginPath();ctx.moveTo(p[i],p[i+2]);ctx.lineTo(p[i+3],p[i+5]);ctx.lineTo(p[i+6],p[i+8]);ctx.fill();
    }
  }
  ctx.fillStyle='#192840';ctx.fillRect(-w,0,2*w,h);
  ctx.fillStyle='#ffbc7b';ctx.fillRect(-w,0,2*w,3);
  const x=state.x, bob=Math.sin(time/260)*2;
  disk(x,-20,19,'#0a1829');disk(x,-47+bob,20,'#0a1829');
  disk(x+7,-47+bob,10,'#93e5de');disk(x+10,-47+bob,5,'#0a1829');
  ctx.fillStyle='#f04b47';ctx.fillRect(x-17,-33,34,7);ctx.fillRect(x-45,-38-bob,30,7);
  if(!state.gold){
    disk(45,-27,27,'#762945');disk(45,-30,24,'#ffad46');disk(45,-30,18,'#ffdf85');
    label('✦',45,-30,23,'#d9712c');
  }
  for(const f of fx.sample(time,{x:camera,y:28-base})){
    ctx.globalAlpha=f.alpha;
    if(f.kind==='flight')disk(f.x,f.y,f.scale*11,'#ffdb41');
    else label('+1',f.x,f.y-27,23*f.scale);
  }
  ctx.restore();
  label('●  '+state.gold,w/2,28,20,'#ffe68b');
}
window.observePlay=()=>({...state,goal:game.state==='reward'?undefined:game.state,cue:!!game.cue,
  draws,visible:visible?.length,total:tiles.length,sound:game.session.sound.snapshot(),
  held:game.move.x,paused:game.paused,errors:game.session.snapshot().host.errors});
