// Centres and hit sizes are logical CSS pixels. Painting and touch consume the same records.
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const inks={night:'#14243a',aqua:'#82f6e7',sun:'#ffb23f',light:'#fff5cf'};
export function phoneTargets(layout,{move=false,primary=false,secondary=false,pause=true,buttons=[]}={}){
  const {width:w,height:h}=layout;
  const targets=[];
  const safe=layout.safe??{x:0,y:0,width:w,height:h};
  for(const [id,on,icon] of [['pause',pause,'pause'],['move',move,'move'],['primary',primary,'strike'],['secondary',secondary,'guard']]){
    if(!on)continue;
    const p=layout[id];
    targets.push({id,icon:typeof on==='string'?on:icon,x:p.x,y:p.y,w:p.r*2,h:p.r*2,round:true,main:id==='primary'});
  }
  for(const b of buttons){
    if(!b.id||['move','pause','swipe','primary','secondary'].includes(b.id)||targets.some(t=>t.id===b.id))throw Error('Expected a unique action id');
    const {id,icon='play',label='',main=false,disabled=false,spot=false}=b;
    if(![b.x,b.y].every(Number.isFinite))throw Error('Expected a screen position');
    const length=Array.from(label).length;
    if(length>10)throw Error('Use a short action verb or draw dialogue in the scene');
    const bh=Math.max(48,b.h??(label?58:52)),bw=Math.max(bh,b.w??(label?Math.max(144,76+length*19):bh));
    if(bw+8>safe.width||bh+8>safe.height)throw Error('Phone action exceeds safe area');
    const x=clamp(b.x,safe.x+bw/2+4,safe.x+safe.width-bw/2-4);
    let y=clamp(b.y,safe.y+bh/2+4,safe.y+safe.height-bh/2-4);
    const r=layout.reserved;
    if(r&&x+bw/2>r.x&&x-bw/2<r.x+r.width&&y-bh/2<r.y+r.height&&y+bh/2>r.y){
      y=r.y+r.height+bh/2+4;
      if(y+bh/2>safe.y+safe.height)throw Error('Cannot fit phone action below host menu');
    }
    targets.push({id,icon,label,main,disabled,spot,x,y,w:bw,h:bh,round:!label,face:b.face??'crest'});
  }
  return targets;
}
export function phoneHit(targets,p){
  for(let i=targets.length-1;i>=0;i--){
    const t=targets[i],dx=Math.abs(t.x-p.x),dy=Math.abs(t.y-p.y);
    if(t.round?Math.hypot(dx,dy)<=t.w/2:dx<=t.w/2&&dy<=t.h/2)return t.disabled?'':t.id;
  }
  return null;
}
function disk(c,x,y,r,fill){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);
  if(fill){c.fillStyle=fill;c.fill();}else c.stroke();
}
function polygon(c,pts,fill){
  c.beginPath();c.moveTo(pts[0],pts[1]);
  for(let i=2;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);
  if(fill){c.closePath();c.fillStyle=fill;c.fill();}else c.stroke();
}
function glyph(c,name,ink){
  c.strokeStyle=ink;c.fillStyle=ink;c.lineWidth=2.3;
  if(name==='pause'){c.fillRect(-6,-8,4,16);c.fillRect(2,-8,4,16);}
  else if(name==='play')polygon(c,[-5,-9,9,0,-5,9],ink);
  else if(name==='guard')polygon(c,[-8,-6,0,-9,8,-6,7,2,4,7,0,10,-4,7,-7,2,-8,-6]);
  else if(name==='close'){polygon(c,[-6,-6,6,6]);polygon(c,[-6,6,6,-6]);}
  else if(name==='check')polygon(c,[-8,0,-2,6,8,-6]);
  else if(name==='retry'){c.beginPath();c.arc(0,0,7,-2.8,2.5);c.stroke();polygon(c,[-8,-8,-8,-2,-2,-2]);}
  else if(name==='strike')polygon(c,[-1,-10,8,-10,2,-2,9,-2,-5,11,-2,2,-9,2],ink);
  else if(name==='sound'){polygon(c,[-9,-3,-5,-3,1,-8,1,8,-5,3,-9,3],ink);c.beginPath();c.arc(0,0,8,-.8,.8);c.stroke();}
  else throw Error('Unknown phone icon '+name);
}
function key(c,t,p,pressed,axis,paintIcon){
  const r=t.h/2,k=t.main?p.sun:p.aqua;
  c.save();c.translate(t.x,t.y+(pressed?2:0));
  if(pressed)c.scale(.92,.92);
  if(t.disabled)c.globalAlpha*=.5;
  c.lineWidth=2;
  if(t.icon==='move'){
    disk(c,0,0,r-2,'#10223795');c.strokeStyle='#b1f9eb7d';disk(c,0,0,r-3);
    for(let i=0;i<4;i++){c.rotate(Math.PI/2);polygon(c,[-4,-r+11,0,-r+7,4,-r+11]);}
    c.translate(axis.x*r*.5,axis.y*r*.5);
    disk(c,0,2,r*.42,p.night);disk(c,0,0,r*.39,k);disk(c,-r*.09,-r*.09,r*.21,'#ffffff55');
  }else if(t.spot){
    c.strokeStyle=p.night;c.lineWidth=5;disk(c,0,0,14);c.strokeStyle=p.light;c.lineWidth=2;disk(c,0,0,14);
    disk(c,0,0,pressed?8:4,p.light);
  }else if(t.label&&t.face==='crest'){
    const radius=Math.min(25,r-4),x=-t.w/2+r;
    c.translate(x,0);c.strokeStyle=p.sun;c.lineWidth=1.25;
    disk(c,0,0,radius,p.night);disk(c,0,0,radius-1);disk(c,0,0,radius-5,t.main?p.sun:p.night);
    if(!t.main)disk(c,0,0,radius-5);
    c.beginPath();c.arc(0,0,radius+1,-2.84,-.75);c.stroke();
    polygon(c,[-3,-radius+1,0,-radius-3,3,-radius+1,0,-radius+4],p.light);
    const fg=t.main?p.night:p.light;
    if(!paintIcon?.(c,t,fg))glyph(c,t.icon,fg);
    const start=radius+9,limit=t.w-r-start-6;
    c.font='bold '+Math.min(20,r*.68)+'px serif';c.textAlign='left';c.textBaseline='middle';
    c.lineWidth=3;c.strokeStyle=p.night;c.fillStyle=p.light;
    c.strokeText(t.label,start,0,limit);c.fillText(t.label,start,0,limit);
    const end=start+Math.min(limit,c.measureText(t.label).width);
    const line=c.createLinearGradient(start,0,end,0);line.addColorStop(0,p.sun);line.addColorStop(1,'transparent');
    c.fillStyle=line;c.fillRect(start,15,end-start,1.6);
  }else{
    const w=t.w/2;
    const plate=(s,fill,dy=0)=>{
      if(t.round)return disk(c,0,dy,r-s,fill);
      const a=w-s,b=r-s;
      polygon(c,[-a+b*.45,-b+dy,a-b*.34,-b+dy,a,dy,a-b*.56,b+dy,-a+b*.24,b+dy,-a,dy],fill);
    };
    plate(1,p.night,2);plate(2,k);plate(4,p.night);
    const grad=c.createLinearGradient(0,-r,0,r);
    grad.addColorStop(0,t.main?p.light:'#30506c');grad.addColorStop(.62,t.main?k:p.night);grad.addColorStop(1,t.main?'#ea6829':'#17324a');
    plate(6,grad);
    const fg=t.main?p.night:p.light;
    if(t.label){
      c.font='800 '+Math.min(20,r*.7)+'px system-ui,sans-serif';c.fillStyle=fg;c.textAlign='center';c.textBaseline='middle';
      c.fillText(t.label,13,1,t.w-72);c.translate(-w+32,0);
    }
    const scale=t.label?1:r/18;c.scale(scale,scale);
    if(!paintIcon?.(c,t,fg))glyph(c,t.icon,fg);
  }
  c.restore();
}
export function drawGesture(c,{x,y,kind='tap',dx=0,dy=-62},ms,{reduced=false,palette={}}={}){
  if(![x,y,dx,dy,ms].every(Number.isFinite)||!['tap','hold','swipe','drag'].includes(kind))throw Error('Invalid gesture');
  const p={...inks,...palette},t=reduced ? .36 : (ms%1620)/1620;
  if(t>.83)return;
  const travel=kind==='swipe'||kind==='drag',u=clamp((t-.16)/(kind==='drag'?.49:.28),0,1),v=u*u*(3-2*u);
  c.save();c.lineCap=c.lineJoin='round';c.globalAlpha*=Math.min(1,t*12,(.83-t)*9);
  c.translate(x,y);
  if(travel){
    c.save();c.rotate(Math.atan2(dy,dx));const d=Math.hypot(dx,dy);
    for(const [ink,w] of [[p.night,7],[p.light,3]]){
      c.strokeStyle=ink;c.lineWidth=w;polygon(c,[0,0,d,0]);polygon(c,[d-10,-8,d,0,d-10,8]);
    }
    c.restore();c.translate(dx*v,dy*v);
  }
  c.lineWidth=3;c.strokeStyle=p.light;
  if(kind==='hold'){c.beginPath();c.arc(0,0,19,-Math.PI/2,-Math.PI/2+Math.PI*2*(reduced?.8:Math.min(1,t*1.5)));c.stroke();}
  else disk(c,0,0,9+12*(t*2%1));
  c.rotate(-.34);c.translate(0,reduced?0:Math.max(0,.15-t)*-54);
  c.beginPath();c.moveTo(-4,19);c.lineTo(-4,3);c.bezierCurveTo(-4,-3,4,-3,4,3);
  c.lineTo(4,12);c.quadraticCurveTo(18,12,18,21);c.lineTo(15,35);c.lineTo(0,35);c.lineTo(-13,20);
  c.quadraticCurveTo(-15,13,-9,16);c.closePath();c.fillStyle=p.light;c.fill();c.lineWidth=2.6;c.strokeStyle=p.night;c.stroke();
  c.restore();
}
// Retain small painted faces, never the full screen. Moving controls and
// custom art are drawn live so they cannot freeze a cooldown or a thumb.
export function createPhoneArt(){
  const cache=new Map();
  let paints=0,reuses=0;
  function drop(id){const entry=cache.get(id);if(!entry)return;entry.tile.width=entry.tile.height=0;cache.delete(id);}
  return {paint(c,t,p,pressed,axis){
    const doc=c.canvas.ownerDocument;
    if(!doc||t.icon==='move'||t.w>384||t.h>144)return key(c,t,p,pressed,axis);
    const scale=Math.max(1,Math.min(2,Math.ceil(c.getTransform().a)));
    const code=[t.icon,t.face,t.w,t.h,t.label,t.main,t.disabled,t.spot,p.night,p.aqua,p.light,p.sun,scale].join('|');
    let entry=cache.get(t.id);
    if(!entry||entry.code!==code){
      drop(t.id);
      if(cache.size>=12)drop(cache.keys().next().value);
      const tile=doc.createElement('canvas'),w=Math.ceil(t.w+6),h=Math.ceil(t.h+6);
      tile.width=w*scale;tile.height=h*scale;
      const ctx=tile.getContext('2d');
      if(!ctx)return key(c,t,p,pressed,axis);
      ctx.scale(scale,scale);ctx.lineJoin=ctx.lineCap='round';
      key(ctx,{...t,x:w/2,y:h/2},p,false,axis);
      cache.set(t.id,entry={code,tile,w,h});paints++;
    }else reuses++;
    const {w,h,tile}=entry;
    c.save();c.translate(t.x,t.y+(pressed?2:0));
    if(pressed)c.scale(.92,.92);
    c.drawImage(tile,-w/2,-h/2,w,h);c.restore();
  },snapshot:()=>({paints,reuses,retained:cache.size}),dispose(){for(const id of cache.keys())drop(id);}};
}
export function drawPhoneUI(c,targets,{art,input={x:0,y:0,actions:[]},palette={},gesture,ms=0,reduced=false,paintIcon}={}){
  const colors={...inks,...palette};
  c.save();c.lineCap=c.lineJoin='round';
  for(const t of targets){
    const pressed=input.actions.some(a=>a.role===t.id);
    if(art&&!paintIcon)art.paint(c,t,colors,pressed,input);
    else key(c,t,colors,pressed,input,paintIcon);
  }
  if(gesture)drawGesture(c,gesture,ms,{reduced,palette});
  c.restore();
}
